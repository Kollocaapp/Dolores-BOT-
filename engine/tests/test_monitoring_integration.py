"""Stockage de la surveillance sur un vrai PostgreSQL."""

import os
from datetime import UTC, datetime, timedelta

import psycopg
import pytest

from nexus_engine.monitoring.repository import PostgresEngineStore

DB_URL = os.environ.get("NEXUS_TEST_DATABASE_URL")
pytestmark = [
    pytest.mark.integration,
    pytest.mark.skipif(not DB_URL, reason="NEXUS_TEST_DATABASE_URL non défini"),
]


@pytest.fixture
def store():
    s = PostgresEngineStore(DB_URL)
    before = s.get_engine_state()
    yield s
    s.set_engine_state(*before)
    with psycopg.connect(DB_URL, autocommit=True) as conn:
        conn.execute("delete from public.commands where result like 'test%%' or status = 'pending'")
        conn.execute(
            "delete from public.alerts where source = 'watchdog' and message like 'test%%'"
        )


def test_engine_state_round_trip(store):
    store.set_engine_state("stopped", "test d'arrêt")
    assert store.get_engine_state() == ("stopped", "test d'arrêt")
    store.set_engine_state("running", None)
    assert store.get_engine_state() == ("running", None)


def test_auto_resume_marker_round_trip(store):
    store.set_engine_state("paused", "sources indisponibles", "auto")
    assert store.get_auto_resume() == "auto"
    store.set_engine_state("paused", "écart de prix", None)
    assert store.get_auto_resume() is None
    store.set_engine_state("running", None)
    assert store.get_engine_state() == ("running", None)


def test_local_command_goes_through_the_queue(store):
    command_id = store.insert_command("emergency_stop")
    pending = [c for c in store.load_pending_commands() if c.id == command_id]
    assert pending and pending[0].created_by is None  # commande serveur, sans compte
    store.complete_command(command_id, "done", "test terminé")
    store.complete_command(command_id, "rejected", "test ignoré")  # déjà traitée : inchangée
    assert store.command_status(command_id) == ("done", "test terminé")


def test_portfolio_scope_is_enforced_by_database(store):
    with pytest.raises(psycopg.errors.CheckViolation):
        store.insert_command("pause_portfolio", None)


def test_alerts_and_recent_alert(store):
    store.insert_alert("critical", "watchdog", "test de silence", False)
    assert store.recent_alert("watchdog", 60)


def test_latest_minute_times_reports_missing_series(store):
    latest = store.latest_minute_times(["coinbase"], ["ZZNONE/EUR"])
    assert latest == {("coinbase", "ZZNONE/EUR"): None}


def test_heartbeat_and_audit_cursor(store):
    store.heartbeat(7, "ok")
    seen = store.get_heartbeat()
    assert seen is not None and datetime.now(UTC) - seen < timedelta(minutes=1)
    last = store.max_audit_id()
    assert store.load_audit_since(last) == []


def test_push_subscriptions_are_read_and_expired_ones_deleted(store):
    endpoint = "https://push.example.com/engine-test"
    with psycopg.connect(DB_URL, autocommit=True) as conn:
        # Comme le moteur : propriétaire des tables. Un compte temporaire porte l'abonnement.
        import uuid

        uid = uuid.uuid4()
        conn.execute("insert into auth.users (id) values (%s)", (uid,))
        conn.execute(
            "insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) "
            "values (%s, %s, %s, %s)",
            (uid, endpoint, "p" * 87, "a" * 22),
        )
    try:
        found = [s for s in store.load_push_subscriptions() if s.endpoint == endpoint]
        assert found and found[0].p256dh == "p" * 87
        store.delete_push_subscription(endpoint)
        assert not [s for s in store.load_push_subscriptions() if s.endpoint == endpoint]
    finally:
        with psycopg.connect(DB_URL, autocommit=True) as conn:
            conn.execute("delete from auth.users where id = %s", (uid,))


def test_report_queries_run_on_real_database(store):
    now = datetime.now(UTC)
    assert isinstance(store.snapshot_minutes(now - timedelta(days=1)), list)
    assert isinstance(store.live_candle_lags(now - timedelta(days=1)), list)
    assert store.total_orders() >= 0
    assert store.orders_without_explanation() >= 0
    assert store.inconsistent_backtests() >= 0
