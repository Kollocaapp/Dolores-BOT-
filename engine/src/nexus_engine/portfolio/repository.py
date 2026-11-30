"""Stockage PostgreSQL de la simulation.

Chaque action du moteur est appliquée en une transaction (méthode commit). Si une condition
n'est plus vraie (ordre déjà exécuté, position déjà fermée), la transaction est annulée
entièrement et commit retourne False : aucune écriture partielle n'est possible.
"""

from __future__ import annotations

from collections.abc import Sequence
from datetime import datetime
from decimal import Decimal
from typing import Any

import psycopg
from psycopg import sql
from psycopg.types.json import Jsonb

from nexus_engine.db import CONNECT_TIMEOUT_SECONDS
from nexus_engine.market.models import Candle
from nexus_engine.portfolio.model import (
    PORTFOLIO_FIELDS,
    CancelOrder,
    CancelPending,
    CloseStop,
    Exit,
    FillBuy,
    FillSell,
    InsertOrder,
    JournalEntry,
    Log,
    Op,
    Order,
    Portfolio,
    Position,
    Publish,
    UpdatePortfolio,
)
from nexus_engine.repository import PostgresStore, load_candles

ENGINE_ID = "nexus-engine"


class CommitConflict(Exception):
    """Une condition de l'action n'est plus vraie : la transaction est annulée."""


def _require(cursor: psycopg.Cursor[Any]) -> None:
    if cursor.rowcount != 1:
        raise CommitConflict


class PostgresPortfolioStore(PostgresStore):
    """Stockage complet : bougies, anomalies (collecteur) et portefeuilles (trader)."""

    def _connect(self) -> psycopg.Connection[Any]:
        return psycopg.connect(self._database_url, connect_timeout=CONNECT_TIMEOUT_SECONDS)

    # --- lectures ---------------------------------------------------------------------------

    def load_portfolios(self) -> list[Portfolio]:
        with self._connect() as conn, conn.cursor() as cur:
            cur.execute(_PORTFOLIO_SELECT + " order by id")
            return [_portfolio(row) for row in cur.fetchall()]

    def get_portfolio(self, portfolio_id: str) -> Portfolio:
        with self._connect() as conn, conn.cursor() as cur:
            cur.execute(_PORTFOLIO_SELECT + " where id = %s", (portfolio_id,))
            row = cur.fetchone()
        if row is None:
            raise LookupError(f"portefeuille inconnu : {portfolio_id}")
        return _portfolio(row)

    def load_positions(
        self, portfolio_id: str | None = None, open_only: bool = False
    ) -> list[Position]:
        clauses, params = [], []
        if portfolio_id is not None:
            clauses.append("portfolio_id = %s")
            params.append(portfolio_id)
        if open_only:
            clauses.append("status = 'open'")
        where = f" where {' and '.join(clauses)}" if clauses else ""
        with self._connect() as conn, conn.cursor() as cur:
            cur.execute(_POSITION_SELECT + where + " order by id", params)
            return [_position(row) for row in cur.fetchall()]

    def load_pending_orders(self, portfolio_id: str) -> list[Order]:
        with self._connect() as conn, conn.cursor() as cur:
            cur.execute(
                "select order_key, portfolio_id, pair, side, decided_at, execute_at, reason "
                "from public.orders where portfolio_id = %s and status = 'pending' "
                "order by execute_at, order_key",
                (portfolio_id,),
            )
            return [
                Order(
                    order_key=r[0],
                    portfolio_id=r[1],
                    pair=r[2],
                    side=r[3],
                    decided_at=r[4],
                    execute_at=r[5],
                    reason=r[6],
                )
                for r in cur.fetchall()
            ]

    def order_exists(self, order_key: str) -> bool:
        with self._connect() as conn, conn.cursor() as cur:
            cur.execute("select 1 from public.orders where order_key = %s", (order_key,))
            return cur.fetchone() is not None

    def load_minutes(self, source: str, pair: str, start: datetime, end: datetime) -> list[Candle]:
        with self._connect() as conn:
            return load_candles(conn, source, pair, 60, start, end)

    # --- écritures ----------------------------------------------------------------------------

    def price_at(self, source: str, pair: str, at: datetime) -> Decimal | None:
        """Clôture de la dernière minute ouverte au plus tard à « at »."""
        with self._connect() as conn, conn.cursor() as cur:
            cur.execute(
                "select close from public.candles where source = %s and pair = %s "
                "and interval_s = 60 and open_time <= %s order by open_time desc limit 1",
                (source, pair, at),
            )
            row = cur.fetchone()
        return row[0] if row else None

    def ensure_portfolios(self, ids: Sequence[str], capital: Decimal) -> None:
        with self._connect() as conn, conn.cursor() as cur:
            for portfolio_id in ids:
                cur.execute(
                    "insert into public.portfolios (id, initial_capital, cash) "
                    "values (%s, %s, %s) on conflict (id) do nothing",
                    (portfolio_id, capital, capital),
                )

    def commit(self, ops: Sequence[Op]) -> bool:
        try:
            with self._connect() as conn:
                for op in ops:
                    _apply(conn, op)
        except CommitConflict:
            return False
        return True

    def insert_snapshot(
        self, portfolio_id: str, at: datetime, cash: Decimal, equity: Decimal
    ) -> None:
        with self._connect() as conn, conn.cursor() as cur:
            cur.execute(
                "insert into public.equity_snapshots (portfolio_id, at, cash, equity) "
                "values (%s, %s, %s, %s)",
                (portfolio_id, at, cash, equity),
            )

    def publish_parameters(self, values: dict[str, str]) -> None:
        """Expose les paramètres réellement utilisés par le moteur (lus par le panel)."""
        with self._connect() as conn, conn.cursor() as cur:
            for key, value in sorted(values.items()):
                cur.execute(
                    "insert into public.system_info (key, value) values (%s, %s) "
                    "on conflict (key) do update set value = excluded.value, updated_at = now()",
                    (key, value),
                )

    def heartbeat(self, iterations: int, status: str, error: str | None = None) -> None:
        with self._connect() as conn, conn.cursor() as cur:
            cur.execute(
                """
                insert into public.heartbeats
                  (engine_id, last_seen, iterations, last_status, last_error)
                values (%s, now(), %s, %s, %s)
                on conflict (engine_id) do update set
                  last_seen = excluded.last_seen,
                  iterations = excluded.iterations,
                  last_status = excluded.last_status,
                  last_error = excluded.last_error
                """,
                (ENGINE_ID, iterations, status, error),
            )


# --- application des opérations (dans la transaction de commit) ------------------------------


def _apply(conn: psycopg.Connection[Any], op: Op) -> None:
    match op:
        case InsertOrder(order=o):
            conn.execute(
                """
                insert into public.orders
                  (order_key, portfolio_id, pair, side, decided_at, execute_at, status, reason,
                   risk_approved_at)
                values (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                on conflict (order_key) do nothing
                """,
                (
                    o.order_key,
                    o.portfolio_id,
                    o.pair,
                    o.side,
                    o.decided_at,
                    o.execute_at,
                    o.status,
                    o.reason,
                    o.risk_approved_at,
                ),
            )
        case CancelOrder(order_key=key, reason=reason):
            conn.execute(
                "update public.orders set status = 'cancelled', reason = %s, updated_at = now() "
                "where order_key = %s and status = 'pending'",
                (reason, key),
            )
        case CancelPending(portfolio_id=pid, reason=reason, side=side):
            conn.execute(
                "update public.orders set status = 'cancelled', reason = %s, updated_at = now() "
                "where portfolio_id = %s and status = 'pending' "
                "and (%s::text is null or side = %s)",
                (reason, pid, side, side),
            )
        case FillBuy(order_key=key, position=p, cash_after=cash):
            _require_pending(conn, key)  # vérifié avant l'insertion : pas d'erreur parasite
            position_id = _insert_position(conn, p)
            _require(
                conn.execute(
                    "update public.orders set status = 'filled', position_id = %s, quantity = %s, "
                    "fill_price = %s, fee = %s, filled_at = %s, updated_at = now() "
                    "where order_key = %s and status = 'pending'",
                    (position_id, p.quantity, p.entry_price, p.entry_fee, p.opened_at, key),
                )
            )
            _set_cash(conn, p.portfolio_id, cash)
        case FillSell(order_key=key, position_id=pos_id, quantity=qty, exit=e, cash_after=cash):
            _require_pending(conn, key)
            _require(
                conn.execute(
                    "update public.orders set status = 'filled', position_id = %s, quantity = %s, "
                    "fill_price = %s, fee = %s, filled_at = %s, updated_at = now() "
                    "where order_key = %s and status = 'pending'",
                    (pos_id, qty, e.price, e.fee, e.closed_at, key),
                )
            )
            _close_position(conn, pos_id, e, cash)
        case CloseStop(position_id=pos_id, exit=e, cash_after=cash):
            _close_position(conn, pos_id, e, cash)
        case UpdatePortfolio(portfolio_id=pid, fields=fields):
            _update_portfolio(conn, pid, fields)
        case Log(entry=entry):
            _insert_journal(conn, entry)
        case Publish(message=m):
            conn.execute(
                "insert into public.agent_messages "
                "(occurred_at, agent, kind, portfolio_id, pair, payload) "
                "values (%s, %s, %s, %s, %s, %s)",
                (m.occurred_at, m.agent, m.kind, m.portfolio_id, m.pair, Jsonb(m.payload)),
            )
        case _:
            raise TypeError(f"opération inconnue : {type(op).__name__}")


def _require_pending(conn: psycopg.Connection[Any], order_key: str) -> None:
    row = conn.execute(
        "select status from public.orders where order_key = %s for update", (order_key,)
    ).fetchone()
    if row is None or row[0] != "pending":
        raise CommitConflict


def _insert_position(conn: psycopg.Connection[Any], p: Position) -> int:
    row = conn.execute(
        "insert into public.positions (portfolio_id, pair, status, quantity, entry_price, cost, "
        "entry_fee, stop_price, opened_at) values (%s, %s, 'open', %s, %s, %s, %s, %s, %s) "
        "returning id",
        (
            p.portfolio_id,
            p.pair,
            p.quantity,
            p.entry_price,
            p.cost,
            p.entry_fee,
            p.stop_price,
            p.opened_at,
        ),
    ).fetchone()
    if row is None:
        raise CommitConflict
    return int(row[0])


def _close_position(
    conn: psycopg.Connection[Any], position_id: int, e: Exit, cash_after: Decimal
) -> None:
    _require(
        conn.execute(
            "update public.positions set status = 'closed', exit_price = %s, exit_fee = %s, "
            "exit_reason = %s, closed_at = %s, pnl = %s "
            "where id = %s and status = 'open'",
            (e.price, e.fee, e.reason, e.closed_at, e.pnl, position_id),
        )
    )
    conn.execute(
        "update public.portfolios set cash = %s, updated_at = now() "
        "where id = (select portfolio_id from public.positions where id = %s)",
        (cash_after, position_id),
    )


def _set_cash(conn: psycopg.Connection[Any], portfolio_id: str, cash: Decimal) -> None:
    _require(
        conn.execute(
            "update public.portfolios set cash = %s, updated_at = now() where id = %s",
            (cash, portfolio_id),
        )
    )


def _update_portfolio(
    conn: psycopg.Connection[Any], portfolio_id: str, fields: dict[str, Any]
) -> None:
    unknown = set(fields) - PORTFOLIO_FIELDS
    if unknown:
        raise ValueError(f"champs non autorisés : {sorted(unknown)}")
    assignments = sql.SQL(", ").join(
        sql.SQL("{} = %s").format(sql.Identifier(name)) for name in fields
    )
    query = sql.SQL("update public.portfolios set {}, updated_at = now() where id = %s").format(
        assignments
    )
    _require(conn.execute(query, [*fields.values(), portfolio_id]))


def _insert_journal(conn: psycopg.Connection[Any], entry: JournalEntry) -> None:
    conn.execute(
        "insert into public.journal (occurred_at, portfolio_id, pair, kind, message, detail) "
        "values (%s, %s, %s, %s, %s, %s)",
        (
            entry.occurred_at,
            entry.portfolio_id,
            entry.pair,
            entry.kind,
            entry.message,
            Jsonb(entry.detail),
        ),
    )


# --- lignes vers objets --------------------------------------------------------------------

_PORTFOLIO_SELECT = (
    "select id, initial_capital, cash, paused, pause_reason, day_start_date, day_start_equity, "
    "created_at from public.portfolios"
)
_POSITION_SELECT = (
    "select id, portfolio_id, pair, status, quantity, entry_price, cost, entry_fee, stop_price, "
    "opened_at, exit_price, exit_fee, exit_reason, closed_at, pnl from public.positions"
)


def _portfolio(row: Sequence[Any]) -> Portfolio:
    return Portfolio(
        id=row[0],
        initial_capital=row[1],
        cash=row[2],
        paused=row[3],
        pause_reason=row[4],
        day_start_date=row[5],
        day_start_equity=row[6],
        created_at=row[7],
    )


def _position(row: Sequence[Any]) -> Position:
    return Position(
        id=row[0],
        portfolio_id=row[1],
        pair=row[2],
        status=row[3],
        quantity=row[4],
        entry_price=row[5],
        cost=row[6],
        entry_fee=row[7],
        stop_price=row[8],
        opened_at=row[9],
        exit_price=row[10],
        exit_fee=row[11],
        exit_reason=row[12],
        closed_at=row[13],
        pnl=row[14],
    )
