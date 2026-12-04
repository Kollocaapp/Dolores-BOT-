"""Réutilisation des connexions : même connexion entre deux appels, reconnexion après une coupure,
un thread par connexion, et jamais d'accès imbriqué (qui mêlerait deux transactions)."""

import os
import threading
import time

import psycopg
import pytest

import nexus_engine.repository as repository
from nexus_engine.repository import PostgresStore

DB_URL = os.environ.get("NEXUS_TEST_DATABASE_URL")
pytestmark = [
    pytest.mark.integration,
    pytest.mark.skipif(not DB_URL, reason="NEXUS_TEST_DATABASE_URL non défini"),
]


def backend_pid(store):
    with store._connect() as conn:
        return conn.execute("select pg_backend_pid()").fetchone()[0]


def test_same_connection_is_reused_between_calls():
    store = PostgresStore(DB_URL)
    first = backend_pid(store)
    assert all(backend_pid(store) == first for _ in range(5))
    store.close()


def test_each_thread_has_its_own_connection():
    store = PostgresStore(DB_URL)
    pids = {}

    def work(name):
        pids[name] = (backend_pid(store), backend_pid(store))

    threads = [threading.Thread(target=work, args=(n,)) for n in ("a", "b")]
    [t.start() for t in threads]
    [t.join() for t in threads]
    assert pids["a"][0] == pids["a"][1] and pids["b"][0] == pids["b"][1]
    assert pids["a"][0] != pids["b"][0]


def test_error_rolls_back_and_keeps_the_connection_usable():
    store = PostgresStore(DB_URL)
    pid = backend_pid(store)
    with pytest.raises(psycopg.errors.UndefinedTable), store._connect() as conn:
        conn.execute("select * from table_qui_nexiste_pas")
    assert backend_pid(store) == pid  # transaction annulée, même connexion, aucune fuite
    store.close()


def test_connection_cut_by_the_server_is_replaced_transparently(monkeypatch):
    store = PostgresStore(DB_URL)
    pid = backend_pid(store)
    with psycopg.connect(DB_URL, autocommit=True) as admin:
        admin.execute("select pg_terminate_backend(%s)", (pid,))
    time.sleep(0.2)
    monkeypatch.setattr(repository, "IDLE_PING_AFTER_S", -1)  # force la vérification
    assert backend_pid(store) != pid  # nouvelle connexion, sans erreur pour l'appelant
    store.close()


def test_nested_access_is_refused():
    store = PostgresStore(DB_URL)
    with store._connect(), pytest.raises(RuntimeError, match="imbriqué"), store._connect():
        pass
    assert backend_pid(store)  # et le magasin reste utilisable
    store.close()


def test_commit_still_applies_and_rolls_back_atomically_on_reused_connection():
    from datetime import UTC, datetime
    from decimal import Decimal

    from nexus_engine.portfolio.model import FillBuy, InsertOrder, Order, Position
    from nexus_engine.portfolio.repository import PostgresPortfolioStore

    store = PostgresPortfolioStore(DB_URL)
    pid = "reuse-" + str(os.getpid())
    store.ensure_portfolios([pid], Decimal("1000"))
    t0 = datetime(2026, 11, 1, 10, tzinfo=UTC)
    order = Order(
        order_key=f"{pid}|k",
        portfolio_id=pid,
        pair="ZZTEST/EUR",
        side="buy",
        decided_at=t0,
        execute_at=t0.replace(hour=11),
        reason="test",
        risk_approved_at=t0,
    )
    position = Position(
        portfolio_id=pid,
        pair="ZZTEST/EUR",
        quantity=Decimal(1),
        entry_price=Decimal(100),
        cost=Decimal(100),
        entry_fee=Decimal(1),
        stop_price=Decimal(95),
        opened_at=t0,
    )
    try:
        assert store.commit([InsertOrder(order)])
        assert store.commit([FillBuy(order.order_key, position, cash_after=Decimal(900))])
        # Même ordre exécuté deux fois : refusé, et RIEN n'est écrit (connexion réutilisée).
        assert not store.commit([FillBuy(order.order_key, position, cash_after=Decimal(800))])
        assert store.get_portfolio(pid).cash == Decimal(900)
        assert len(store.load_positions(pid)) == 1
    finally:
        with psycopg.connect(DB_URL, autocommit=True) as conn:
            conn.execute("delete from public.orders where portfolio_id = %s", (pid,))
            conn.execute("delete from public.positions where portfolio_id = %s", (pid,))
            conn.execute("delete from public.portfolios where id = %s", (pid,))
        store.close()


# --- lectures en un aller-retour (autocommit) -------------------------------------------------


def test_read_runs_without_transaction_and_restores_transactional_mode():
    store = PostgresStore(DB_URL)
    with store._read() as conn:
        assert conn.execute("select 1").fetchone() == (1,)
        # Aucune transaction ouverte : ni BEGIN avant, ni COMMIT après.
        assert conn.info.transaction_status == psycopg.pq.TransactionStatus.IDLE
    with store._connect() as conn:
        assert conn.autocommit is False  # les écritures restent transactionnelles
        conn.execute("select 1")
        assert conn.info.transaction_status == psycopg.pq.TransactionStatus.INTRANS
    store.close()


def test_read_error_keeps_the_connection_usable_and_transactional():
    store = PostgresStore(DB_URL)
    pid = backend_pid(store)
    with pytest.raises(psycopg.errors.UndefinedTable), store._read() as conn:
        conn.execute("select * from table_qui_nexiste_pas")
    assert backend_pid(store) == pid
    with store._connect() as conn:
        assert conn.autocommit is False
    store.close()


def test_idle_ping_leaves_transactional_mode_and_replaces_a_cut_connection(monkeypatch):
    store = PostgresStore(DB_URL)
    monkeypatch.setattr(repository, "IDLE_PING_AFTER_S", -1)  # ping à chaque emprunt
    pid = backend_pid(store)
    with store._connect() as conn:
        assert conn.autocommit is False
    with psycopg.connect(DB_URL, autocommit=True) as admin:
        admin.execute("select pg_terminate_backend(%s)", (pid,))
    time.sleep(0.2)
    with store._read() as conn:
        assert conn.execute("select pg_backend_pid()").fetchone()[0] != pid
    store.close()
