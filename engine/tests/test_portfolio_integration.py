"""Couche portefeuille sur un vrai PostgreSQL, avec les migrations appliquées.

Ignoré si NEXUS_TEST_DATABASE_URL n'est pas défini. Chaque test utilise une paire et des
portefeuilles dédiés aux tests, et nettoie ses lignes à la fin.
"""

import os
import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal

import psycopg
import pytest

from nexus_engine.portfolio.model import (
    AgentMessage,
    CancelPending,
    CloseStop,
    Exit,
    FillBuy,
    InsertOrder,
    JournalEntry,
    Log,
    Order,
    Position,
    Publish,
    UpdatePortfolio,
)
from nexus_engine.portfolio.repository import PostgresPortfolioStore

DB_URL = os.environ.get("NEXUS_TEST_DATABASE_URL")
pytestmark = [
    pytest.mark.integration,
    pytest.mark.skipif(not DB_URL, reason="NEXUS_TEST_DATABASE_URL non défini"),
]

D = Decimal
T0 = datetime(2026, 11, 1, 10, 0, tzinfo=UTC)
PAIR = "ZZTEST/EUR"  # paire réservée aux tests


@pytest.fixture
def store():
    s = PostgresPortfolioStore(DB_URL)
    pid = f"test-{uuid.uuid4().hex[:8]}"
    s.ensure_portfolios([pid], D("1000"))
    yield s, pid
    with psycopg.connect(DB_URL) as conn:
        conn.execute("delete from public.journal where portfolio_id = %s", (pid,))
        conn.execute("delete from public.agent_messages where portfolio_id = %s", (pid,))
        conn.execute("delete from public.equity_snapshots where portfolio_id = %s", (pid,))
        conn.execute("delete from public.orders where portfolio_id = %s", (pid,))
        conn.execute("delete from public.positions where portfolio_id = %s", (pid,))
        conn.execute("delete from public.portfolios where id = %s", (pid,))


def _order(pid, key="k-1", side="buy"):
    return Order(
        order_key=key,
        portfolio_id=pid,
        pair=PAIR,
        side=side,
        decided_at=T0,
        execute_at=T0 + timedelta(hours=1),
        reason="test",
        risk_approved_at=T0,
    )


def _position(pid, **overrides):
    base = dict(
        portfolio_id=pid,
        pair=PAIR,
        quantity=D("2"),
        entry_price=D("100.1"),
        cost=D("200"),
        entry_fee=D("1.2"),
        stop_price=D("95.1"),
        opened_at=T0 + timedelta(hours=1),
    )
    base.update(overrides)
    return Position(**base)


def test_order_insert_is_idempotent(store):
    s, pid = store
    assert s.commit([InsertOrder(_order(pid))])
    assert s.commit([InsertOrder(_order(pid))])  # même clé : ignoré sans erreur
    assert s.order_exists("k-1")
    assert len(s.load_pending_orders(pid)) == 1


def test_fill_buy_is_atomic_and_moves_cash(store):
    s, pid = store
    s.commit([InsertOrder(_order(pid))])
    assert s.commit([FillBuy("k-1", _position(pid), cash_after=D("800"))])
    assert s.get_portfolio(pid).cash == D("800")
    (position,) = s.load_positions(pid, open_only=True)
    assert position.id is not None and position.status == "open"
    assert s.load_pending_orders(pid) == []


def test_second_fill_of_same_order_is_refused_and_leaves_no_trace(store):
    s, pid = store
    s.commit([InsertOrder(_order(pid))])
    assert s.commit([FillBuy("k-1", _position(pid), cash_after=D("800"))])
    before = (len(s.load_positions(pid)), s.get_portfolio(pid).cash)
    assert not s.commit([FillBuy("k-1", _position(pid), cash_after=D("600"))])
    assert (len(s.load_positions(pid)), s.get_portfolio(pid).cash) == before


def test_one_open_position_per_pair_is_enforced_by_database(store):
    s, pid = store
    s.commit([InsertOrder(_order(pid, "k-1")), InsertOrder(_order(pid, "k-2"))])
    assert s.commit([FillBuy("k-1", _position(pid), cash_after=D("800"))])
    with pytest.raises(psycopg.errors.UniqueViolation):
        s.commit([FillBuy("k-2", _position(pid), cash_after=D("600"))])


def test_stop_close_is_refused_once_closed(store):
    s, pid = store
    s.commit([InsertOrder(_order(pid))])
    s.commit([FillBuy("k-1", _position(pid), cash_after=D("800"))])
    (position,) = s.load_positions(pid, open_only=True)
    exit_ = Exit(
        price=D("95"),
        fee=D("1"),
        reason="stop_loss",
        closed_at=T0 + timedelta(hours=2),
        pnl=D("-12"),
    )
    assert s.commit([CloseStop(position.id, exit_, cash_after=D("788"))])
    assert not s.commit([CloseStop(position.id, exit_, cash_after=D("700"))])
    assert s.get_portfolio(pid).cash == D("788")


def test_database_rejects_stop_above_entry(store):
    s, pid = store
    s.commit([InsertOrder(_order(pid))])
    with pytest.raises(psycopg.errors.CheckViolation):
        s.commit([FillBuy("k-1", _position(pid, stop_price=D("101")), cash_after=D("800"))])


def test_cancel_pending_by_side_and_journal_and_pause(store):
    s, pid = store
    s.commit([InsertOrder(_order(pid, "k-buy", "buy")), InsertOrder(_order(pid, "k-sell", "sell"))])
    assert s.commit(
        [
            CancelPending(pid, "pause", side="buy"),
            UpdatePortfolio(pid, {"paused": True, "pause_reason": "test"}),
            Log(JournalEntry(T0, "pause", "test de pause", pid)),
        ]
    )
    pending = s.load_pending_orders(pid)
    assert [o.side for o in pending] == ["sell"]
    assert s.get_portfolio(pid).paused


def test_update_portfolio_rejects_unknown_field():
    with pytest.raises(ValueError):
        UpdatePortfolio("x", {"initial_capital": D("1")})


def test_load_portfolios_and_snapshots(store):
    s, pid = store
    assert pid in [p.id for p in s.load_portfolios()]
    s.insert_snapshot(pid, T0, D("1000"), D("1000"))
    with psycopg.connect(DB_URL) as conn:
        (count,) = conn.execute(
            "select count(*) from public.equity_snapshots where portfolio_id = %s", (pid,)
        ).fetchone()
    assert count == 1


def test_heartbeat_upserts_single_row():
    s = PostgresPortfolioStore(DB_URL)
    s.heartbeat(1, "ok")
    s.heartbeat(2, "erreur", "OperationalError")
    with psycopg.connect(DB_URL) as conn:
        row = conn.execute(
            "select iterations, last_status, last_error from public.heartbeats "
            "where engine_id = 'nexus-engine'"
        ).fetchone()
    assert row == (2, "erreur", "OperationalError")


def test_publish_parameters_upserts_system_info():
    s = PostgresPortfolioStore(DB_URL)
    s.publish_parameters({"param.test_key": "1"})
    s.publish_parameters({"param.test_key": "2"})
    with psycopg.connect(DB_URL, autocommit=True) as conn:
        (value,) = conn.execute(
            "select value from public.system_info where key = 'param.test_key'"
        ).fetchone()
        conn.execute("delete from public.system_info where key = 'param.test_key'")
    assert value == "2"


def test_database_refuses_pending_order_without_risk_approval(store):
    s, pid = store
    from dataclasses import replace

    unapproved = replace(_order(pid), risk_approved_at=None)
    with pytest.raises(psycopg.errors.CheckViolation):
        s.commit([InsertOrder(unapproved)])
    # Un refus du Risk Agent s'enregistre sans approbation, avec le statut « rejected ».
    rejected = replace(_order(pid, "k-rejected"), risk_approved_at=None, status="rejected")
    assert s.commit([InsertOrder(rejected)])
    assert s.order_exists("k-rejected")
    assert s.load_pending_orders(pid) == []


def test_agent_messages_are_journaled_as_json(store):
    s, pid = store
    message = AgentMessage(T0, "risk", "review", {"approved": False, "checks": []}, pid, PAIR)
    assert s.commit([Publish(message)])
    with psycopg.connect(DB_URL, autocommit=True) as conn:
        row = conn.execute(
            "select agent, kind, payload from public.agent_messages where portfolio_id = %s",
            (pid,),
        ).fetchone()
        conn.execute("delete from public.agent_messages where portfolio_id = %s", (pid,))
    assert row == ("risk", "review", {"approved": False, "checks": []})


def test_veto_is_a_valid_journal_kind(store):
    s, pid = store
    assert s.commit([Log(JournalEntry(T0, "veto", "refus de test", pid))])
