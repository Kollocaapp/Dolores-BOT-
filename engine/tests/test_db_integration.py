"""Tests sur une vraie base PostgreSQL, avec les migrations appliquées.

Ignorés si NEXUS_TEST_DATABASE_URL n'est pas défini. Ne jamais pointer vers la production.
"""

import os

import psycopg
import pytest

from nexus_engine.db import check_database

DB_URL = os.environ.get("NEXUS_TEST_DATABASE_URL")

pytestmark = [
    pytest.mark.integration,
    pytest.mark.skipif(not DB_URL, reason="NEXUS_TEST_DATABASE_URL non défini"),
]


def test_check_database_succeeds():
    check_database(DB_URL)


def test_check_database_fails_on_wrong_credentials():
    bad = psycopg.conninfo.make_conninfo(DB_URL, password="definitely-wrong", connect_timeout=2)
    with pytest.raises(psycopg.OperationalError):
        check_database(bad)


def test_migrations_applied_and_rls_enabled():
    with psycopg.connect(DB_URL) as conn, conn.cursor() as cur:
        cur.execute("select count(*) from nexus_meta.applied_migrations")
        assert cur.fetchone()[0] >= 1
        cur.execute(
            "select c.relrowsecurity from pg_class c "
            "join pg_namespace n on n.oid = c.relnamespace "
            "where n.nspname = 'public' and c.relname = 'system_info'"
        )
        assert cur.fetchone() == (True,)
