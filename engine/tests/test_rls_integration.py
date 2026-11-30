"""Règles d'accès (RLS) et 2FA, vérifiées sur un vrai PostgreSQL.

Nécessite le shim Supabase (supabase/tests/supabase_shim.sql) et les migrations.
Chaque vérification s'exécute dans sa propre transaction, annulée à la fin, en jouant le
rôle d'un visiteur : anonyme, connecté sans 2FA (aal1), connecté avec 2FA (aal2).
"""

import json
import os
import uuid

import psycopg
import pytest
from psycopg import sql

DB_URL = os.environ.get("NEXUS_TEST_DATABASE_URL")
pytestmark = [
    pytest.mark.integration,
    pytest.mark.skipif(not DB_URL, reason="NEXUS_TEST_DATABASE_URL non défini"),
]

DENIED = psycopg.errors.InsufficientPrivilege


@pytest.fixture
def people():
    """Crée un admin, un utilisateur, un lecteur et un portefeuille ; nettoie à la fin."""
    ids = {name: uuid.uuid4() for name in ("admin", "user", "reader")}
    portfolio = f"rls-{uuid.uuid4().hex[:8]}"
    with psycopg.connect(DB_URL, autocommit=True) as conn:
        conn.execute(
            "insert into public.portfolios (id, initial_capital, cash) values (%s, 1000, 1000)",
            (portfolio,),
        )
        for user_id in ids.values():
            conn.execute("insert into auth.users (id) values (%s)", (user_id,))
        conn.execute(
            "update public.profiles set role = 'admin' where user_id = %s", (ids["admin"],)
        )
        conn.execute(
            "update public.profiles set role = 'user', portfolio_id = %s where user_id = %s",
            (portfolio, ids["user"]),
        )
        # Un compte neuf est « pending » : le lecteur doit être promu explicitement.
        conn.execute(
            "update public.profiles set role = 'readonly' where user_id = %s", (ids["reader"],)
        )
    yield {**ids, "portfolio": portfolio}
    with psycopg.connect(DB_URL, autocommit=True) as conn:
        targets = list(ids.values())
        conn.execute("delete from public.audit_log where target = any(%s)", (targets,))
        conn.execute("delete from auth.users where id = any(%s)", (targets,))  # profils en cascade
        conn.execute("delete from public.portfolios where id = %s", (portfolio,))


def as_visitor(callback, *, sub=None, aal="aal2", role="authenticated"):
    """Exécute callback(conn) avec le rôle et le jeton donnés, puis annule tout."""
    conn = psycopg.connect(DB_URL)
    try:
        conn.execute(sql.SQL("set local role {}").format(sql.Identifier(role)))
        claims = {"role": role, "aal": aal}
        if sub is not None:
            claims["sub"] = str(sub)
        conn.execute("select set_config('request.jwt.claims', %s, true)", (json.dumps(claims),))
        return callback(conn)
    finally:
        conn.rollback()
        conn.close()


def count(table):
    return lambda conn: conn.execute(
        sql.SQL("select count(*) from public.{}").format(sql.Identifier(table))
    ).fetchone()[0]


# --- lecture -----------------------------------------------------------------------------


def test_anonymous_visitor_has_no_access_at_all():
    with pytest.raises(DENIED):
        as_visitor(count("system_info"), role="anon", aal="")
    with pytest.raises(DENIED):
        as_visitor(lambda c: c.execute("select public.app_role()").fetchone(), role="anon")


def test_unknown_account_sees_nothing_even_with_2fa():
    assert as_visitor(count("system_info"), sub=uuid.uuid4()) == 0


def test_2fa_is_required_to_read(people):
    assert as_visitor(count("system_info"), sub=people["reader"], aal="aal1") == 0
    assert as_visitor(count("system_info"), sub=people["reader"], aal="aal2") >= 1


@pytest.mark.parametrize("who", ["admin", "user", "reader"])
def test_every_role_reads_the_same_engine_data(people, who):
    visible = as_visitor(
        lambda c: c.execute(
            "select count(*) from public.portfolios where id = %s", (people["portfolio"],)
        ).fetchone()[0],
        sub=people[who],
    )
    assert visible == 1


# --- écriture ------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "statement",
    [
        "insert into public.system_info (key, value) values ('x', 'y')",
        "update public.portfolios set cash = 0",
        "delete from public.journal",
        "truncate public.candles",
        "insert into public.audit_log (action) values ('faux')",
    ],
)
def test_no_one_can_write_engine_tables(people, statement):
    with pytest.raises(DENIED):
        as_visitor(lambda c: c.execute(statement), sub=people["admin"])


# --- profils et rôles ----------------------------------------------------------------------


def test_user_sees_only_own_profile_and_cannot_promote_self(people):
    def attempt(conn):
        own = conn.execute("select count(*) from public.profiles").fetchone()[0]
        updated = conn.execute(
            "update public.profiles set role = 'admin' where user_id = %s", (people["reader"],)
        ).rowcount
        role = conn.execute("select public.app_role()").fetchone()[0]
        return own, updated, role

    assert as_visitor(attempt, sub=people["reader"]) == (1, 0, "readonly")


def test_admin_with_2fa_changes_roles_and_it_is_audited(people):
    def promote(conn):
        seen = conn.execute("select count(*) from public.profiles").fetchone()[0]
        updated = conn.execute(
            "update public.profiles set role = 'user' where user_id = %s", (people["reader"],)
        ).rowcount
        audit = conn.execute(
            "select actor, action, detail from public.audit_log where target = %s and actor = %s",
            (people["reader"], people["admin"]),
        ).fetchall()
        return seen, updated, audit

    seen, updated, audit = as_visitor(promote, sub=people["admin"])
    assert seen >= 3
    assert updated == 1
    assert audit == [
        (
            people["admin"],
            "profile_update",
            {"role": ["readonly", "user"], "portfolio_id": [None, None]},
        )
    ]


def test_admin_without_2fa_has_no_power(people):
    def attempt(conn):
        updated = conn.execute(
            "update public.profiles set role = 'admin' where user_id = %s", (people["reader"],)
        ).rowcount
        audit = conn.execute("select count(*) from public.audit_log").fetchone()[0]
        return updated, audit

    assert as_visitor(attempt, sub=people["admin"], aal="aal1") == (0, 0)


def test_only_role_and_portfolio_columns_are_editable(people):
    with pytest.raises(DENIED):
        as_visitor(
            lambda c: c.execute(
                "update public.profiles set user_id = %s where user_id = %s",
                (uuid.uuid4(), people["reader"]),
            ),
            sub=people["admin"],
        )


def test_new_account_is_pending_and_sees_nothing():
    user_id = uuid.uuid4()
    with psycopg.connect(DB_URL, autocommit=True) as conn:
        conn.execute("insert into auth.users (id) values (%s)", (user_id,))
    try:
        with psycopg.connect(DB_URL, autocommit=True) as conn:
            row = conn.execute(
                "select role, portfolio_id from public.profiles where user_id = %s", (user_id,)
            ).fetchone()
        assert row == ("pending", None)
        # Même avec la 2FA validée : aucune donnée, pas même son propre profil.
        assert as_visitor(count("system_info"), sub=user_id) == 0
        assert as_visitor(count("profiles"), sub=user_id) == 0
        with pytest.raises(DENIED):
            as_visitor(insert_command("emergency_stop"), sub=user_id)
    finally:
        with psycopg.connect(DB_URL, autocommit=True) as conn:
            conn.execute("delete from auth.users where id = %s", (user_id,))


def test_admin_promotes_pending_account_and_it_can_then_read(people):
    pending = uuid.uuid4()
    with psycopg.connect(DB_URL, autocommit=True) as conn:
        conn.execute("insert into auth.users (id) values (%s)", (pending,))
    try:
        assert as_visitor(count("system_info"), sub=pending) == 0
        updated = as_visitor(
            lambda c: (
                c.execute(
                    "update public.profiles set role = 'readonly' where user_id = %s", (pending,)
                ).rowcount
            ),
            sub=people["admin"],
        )
        assert updated == 1
        with psycopg.connect(DB_URL, autocommit=True) as conn:
            conn.execute(
                "update public.profiles set role = 'readonly' where user_id = %s", (pending,)
            )
        assert as_visitor(count("system_info"), sub=pending) >= 1
    finally:
        with psycopg.connect(DB_URL, autocommit=True) as conn:
            conn.execute("delete from public.audit_log where target = %s", (pending,))
            conn.execute("delete from auth.users where id = %s", (pending,))


# --- commandes du moteur (phase 6) -----------------------------------------------------------


def insert_command(command, portfolio_id=None):
    return lambda c: c.execute(
        "insert into public.commands (command, portfolio_id) values (%s, %s) returning created_by",
        (command, portfolio_id),
    ).fetchone()[0]


def test_admin_can_send_any_command(people):
    assert as_visitor(insert_command("resume_engine"), sub=people["admin"]) == people["admin"]
    assert as_visitor(insert_command("pause_engine"), sub=people["admin"]) == people["admin"]


def test_user_can_stop_and_control_own_portfolio_only(people):
    assert as_visitor(insert_command("emergency_stop"), sub=people["user"]) == people["user"]
    assert as_visitor(insert_command("pause_portfolio", people["portfolio"]), sub=people["user"])
    with pytest.raises(DENIED):
        as_visitor(insert_command("resume_engine"), sub=people["user"])


def test_user_cannot_pause_someone_elses_portfolio(people):
    other = f"rls-autre-{uuid.uuid4().hex[:6]}"
    with psycopg.connect(DB_URL, autocommit=True) as conn:
        conn.execute(
            "insert into public.portfolios (id, initial_capital, cash) values (%s, 1, 1)", (other,)
        )
    try:
        with pytest.raises(DENIED):
            as_visitor(insert_command("pause_portfolio", other), sub=people["user"])
    finally:
        with psycopg.connect(DB_URL, autocommit=True) as conn:
            conn.execute("delete from public.portfolios where id = %s", (other,))


def test_reader_and_missing_2fa_cannot_send_commands(people):
    with pytest.raises(DENIED):
        as_visitor(insert_command("emergency_stop"), sub=people["reader"])
    with pytest.raises(DENIED):
        as_visitor(insert_command("emergency_stop"), sub=people["admin"], aal="aal1")


def test_command_status_and_author_cannot_be_forged(people):
    with pytest.raises(DENIED):
        as_visitor(
            lambda c: c.execute(
                "insert into public.commands (command, status) values ('emergency_stop', 'done')"
            ),
            sub=people["admin"],
        )
    with pytest.raises(DENIED):
        as_visitor(
            lambda c: c.execute(
                "insert into public.commands (command, created_by) values ('emergency_stop', %s)",
                (people["user"],),
            ),
            sub=people["admin"],
        )


# --- notifications push (phase 9) ------------------------------------------------------------

SUBSCRIPTION = ("https://push.example.com/abc", "p" * 87, "a" * 22)


def subscribe(endpoint=SUBSCRIPTION[0]):
    return lambda c: c.execute(
        "insert into public.push_subscriptions (endpoint, p256dh, auth) values (%s, %s, %s) "
        "returning user_id",
        (endpoint, SUBSCRIPTION[1], SUBSCRIPTION[2]),
    ).fetchone()[0]


def purge_subscriptions():
    with psycopg.connect(DB_URL, autocommit=True) as conn:
        conn.execute(
            "delete from public.push_subscriptions where endpoint like 'https://push.example.com/%'"
        )


def test_reader_can_subscribe_and_sees_only_own_subscriptions(people):
    purge_subscriptions()
    try:
        who = as_visitor(subscribe("https://push.example.com/1"), sub=people["reader"])
        assert who == people["reader"]  # l'abonnement est rattaché à l'utilisateur connecté
        with psycopg.connect(DB_URL, autocommit=True) as conn:
            conn.execute(
                "insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) "
                "values (%s, 'https://push.example.com/2', %s, %s)",
                (people["user"], SUBSCRIPTION[1], SUBSCRIPTION[2]),
            )
            conn.execute(
                "insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) "
                "values (%s, 'https://push.example.com/3', %s, %s)",
                (people["reader"], SUBSCRIPTION[1], SUBSCRIPTION[2]),
            )
        assert as_visitor(count("push_subscriptions"), sub=people["reader"]) == 1
        assert as_visitor(count("push_subscriptions"), sub=people["user"]) == 1
    finally:
        purge_subscriptions()


def test_subscription_cannot_be_forged_for_someone_else_or_without_2fa(people):
    with pytest.raises(DENIED):
        as_visitor(
            lambda c: c.execute(
                "insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) "
                "values (%s, 'https://push.example.com/x', %s, %s)",
                (people["user"], SUBSCRIPTION[1], SUBSCRIPTION[2]),
            ),
            sub=people["reader"],
        )
    with pytest.raises(DENIED):
        as_visitor(subscribe("https://push.example.com/y"), sub=people["reader"], aal="aal1")


def test_pending_account_cannot_subscribe_and_bad_endpoint_is_refused(people):
    pending = uuid.uuid4()
    with psycopg.connect(DB_URL, autocommit=True) as conn:
        conn.execute("insert into auth.users (id) values (%s)", (pending,))
    try:
        with pytest.raises(DENIED):
            as_visitor(subscribe("https://push.example.com/p"), sub=pending)
    finally:
        with psycopg.connect(DB_URL, autocommit=True) as conn:
            conn.execute("delete from auth.users where id = %s", (pending,))
    with pytest.raises(psycopg.errors.CheckViolation):
        as_visitor(subscribe("http://insecure.example.com/z"), sub=people["reader"])


def test_user_deletes_only_own_subscription_and_cannot_edit(people):
    purge_subscriptions()
    try:
        with psycopg.connect(DB_URL, autocommit=True) as conn:
            conn.execute(
                "insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values "
                "(%s, 'https://push.example.com/mine', %s, %s), "
                "(%s, 'https://push.example.com/theirs', %s, %s)",
                (
                    people["reader"],
                    SUBSCRIPTION[1],
                    SUBSCRIPTION[2],
                    people["user"],
                    SUBSCRIPTION[1],
                    SUBSCRIPTION[2],
                ),
            )
        deleted = as_visitor(
            lambda c: c.execute("delete from public.push_subscriptions").rowcount,
            sub=people["reader"],
        )
        assert deleted == 1  # seulement la sienne
        with pytest.raises(DENIED):
            as_visitor(
                lambda c: c.execute(
                    "update public.push_subscriptions set endpoint = 'https://x.example.com/'"
                ),
                sub=people["user"],
            )
    finally:
        purge_subscriptions()
