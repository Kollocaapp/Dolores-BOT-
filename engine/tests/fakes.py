"""Magasin en mémoire qui reproduit les règles de PostgresPortfolioStore.

Sert aux tests du trader : mêmes conditions (ordre en attente, position ouverte), même
annulation complète d'une action en cas de conflit.
"""

from __future__ import annotations

import copy
from collections.abc import Sequence
from dataclasses import replace
from datetime import datetime
from decimal import Decimal
from typing import Any

from nexus_engine.market.models import Candle
from nexus_engine.portfolio.model import (
    CANCELLED,
    CLOSED,
    FILLED,
    OPEN,
    PENDING,
    CancelOrder,
    CancelPending,
    CloseStop,
    Exit,
    FillBuy,
    FillSell,
    InsertOrder,
    Log,
    Op,
    Order,
    Portfolio,
    Position,
    Publish,
    UpdatePortfolio,
)


class _Conflict(Exception):
    pass


class FakeStore:
    def __init__(self, ids: Sequence[str] = ("u1",), capital: Decimal = Decimal("1000")):
        self.portfolios: dict[str, Portfolio] = {
            i: Portfolio(id=i, initial_capital=capital, cash=capital) for i in ids
        }
        self.positions: list[Position] = []
        self.orders: dict[str, Order] = {}
        self.journal: list[Any] = []
        self.snapshots: list[tuple[str, datetime, Decimal, Decimal]] = []
        self.candles: list[Candle] = []
        self.issues: list[Any] = []
        self.messages: list[Any] = []
        self._next_id = 1

    # --- collecteur ---------------------------------------------------------------------

    def insert_candles(self, candles: Sequence[Candle]) -> int:
        known = {(c.source, c.pair, c.interval_s, c.open_time) for c in self.candles}
        added = [c for c in candles if (c.source, c.pair, c.interval_s, c.open_time) not in known]
        self.candles.extend(added)
        return len(added)

    def record_issues(self, issues: Sequence[Any]) -> int:
        self.issues.extend(issues)
        return len(issues)

    def save_collection(
        self, batches: dict[str, Sequence[Candle]], issues: Sequence[Any]
    ) -> dict[str, int]:
        counts = {key: self.insert_candles(batch) for key, batch in batches.items()}
        if issues:
            self.record_issues(issues)
        return counts

    # --- lectures du trader -------------------------------------------------------------

    def load_portfolios(self) -> list[Portfolio]:
        return sorted(self.portfolios.values(), key=lambda p: p.id)

    def get_portfolio(self, portfolio_id: str) -> Portfolio:
        return self.portfolios[portfolio_id]

    def load_positions(
        self, portfolio_id: str | None = None, open_only: bool = False
    ) -> list[Position]:
        return [
            p
            for p in self.positions
            if (portfolio_id is None or p.portfolio_id == portfolio_id)
            and (not open_only or p.status == OPEN)
        ]

    def load_pending_orders(self, portfolio_id: str) -> list[Order]:
        pending = [
            o
            for o in self.orders.values()
            if o.portfolio_id == portfolio_id and o.status == PENDING
        ]
        return sorted(pending, key=lambda o: (o.execute_at, o.order_key))

    def order_exists(self, order_key: str) -> bool:
        return order_key in self.orders

    def load_minutes(self, source: str, pair: str, start: datetime, end: datetime) -> list[Candle]:
        return sorted(
            (
                c
                for c in self.candles
                if c.source == source
                and c.pair == pair
                and c.interval_s == 60
                and start <= c.open_time < end
            ),
            key=lambda c: c.open_time,
        )

    def insert_snapshot(
        self, portfolio_id: str, at: datetime, cash: Decimal, equity: Decimal
    ) -> None:
        self.snapshots.append((portfolio_id, at, cash, equity))

    # --- écritures atomiques ------------------------------------------------------------

    def commit(self, ops: Sequence[Op]) -> bool:
        saved = copy.deepcopy(
            (
                self.portfolios,
                self.positions,
                self.orders,
                self.journal,
                self.messages,
                self._next_id,
            )
        )
        try:
            for op in ops:
                self._apply(op)
        except _Conflict:
            (
                self.portfolios,
                self.positions,
                self.orders,
                self.journal,
                self.messages,
                self._next_id,
            ) = saved
            return False
        return True

    def _require(self, condition: bool) -> None:
        if not condition:
            raise _Conflict

    def _apply(self, op: Op) -> None:
        match op:
            case InsertOrder(order=o):
                self.orders.setdefault(o.order_key, o)
            case CancelOrder(order_key=key, reason=reason):
                order = self.orders.get(key)
                if order is not None and order.status == PENDING:
                    self.orders[key] = replace(order, status=CANCELLED, reason=reason)
            case CancelPending(portfolio_id=pid, reason=reason, side=side):
                for key, order in list(self.orders.items()):
                    if (
                        order.portfolio_id == pid
                        and order.status == PENDING
                        and (side is None or order.side == side)
                    ):
                        self.orders[key] = replace(order, status=CANCELLED, reason=reason)
            case FillBuy(order_key=key, position=p, cash_after=cash):
                order = self.orders.get(key)
                self._require(order is not None and order.status == PENDING)
                position = replace(p, id=self._next_id)
                self._next_id += 1
                self.positions.append(position)
                self.orders[key] = replace(order, status=FILLED)
                self._set_cash(p.portfolio_id, cash)
            case FillSell(order_key=key, position_id=pid_, exit=e, cash_after=cash):
                order = self.orders.get(key)
                self._require(order is not None and order.status == PENDING)
                self.orders[key] = replace(order, status=FILLED)
                self._close(pid_, e, cash)
            case CloseStop(position_id=pid_, exit=e, cash_after=cash):
                self._close(pid_, e, cash)
            case UpdatePortfolio(portfolio_id=pid, fields=fields):
                self._require(pid in self.portfolios)
                self.portfolios[pid] = replace(self.portfolios[pid], **fields)
            case Log(entry=entry):
                self.journal.append(entry)
            case Publish(message=m):
                self.messages.append(m)
            case _:
                raise TypeError(f"opération inconnue : {type(op).__name__}")

    def _set_cash(self, portfolio_id: str, cash: Decimal) -> None:
        self._require(portfolio_id in self.portfolios)
        self.portfolios[portfolio_id] = replace(self.portfolios[portfolio_id], cash=cash)

    def _close(self, position_id: int | None, e: Exit, cash_after: Decimal) -> None:
        index = next((i for i, p in enumerate(self.positions) if p.id == position_id), None)
        self._require(index is not None and self.positions[index].status == OPEN)
        position = self.positions[index]
        self.positions[index] = replace(
            position,
            status=CLOSED,
            exit_price=e.price,
            exit_fee=e.fee,
            exit_reason=e.reason,
            closed_at=e.closed_at,
            pnl=e.pnl,
        )
        self._set_cash(position.portfolio_id, cash_after)


class FakeEngineStore(FakeStore):
    """Ajoute l'état du moteur, les commandes, les alertes et l'audit au magasin en mémoire."""

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)
        self.engine_state: tuple[str, str | None] = ("running", None)
        self.auto_resume: str | None = None
        self.commands: list[dict[str, Any]] = []
        self.alerts: list[tuple[str, str, str, bool]] = []
        self.audit: list[tuple[int, str, dict[str, Any]]] = []
        self.heartbeats: list[tuple[int, str, str | None]] = []
        self.latest: dict[tuple[str, str], datetime | None] = {}

    def get_engine_state(self) -> tuple[str, str | None]:
        return self.engine_state

    def get_auto_resume(self) -> str | None:
        return self.auto_resume

    def set_engine_state(
        self, state: str, reason: str | None, auto_resume: str | None = None
    ) -> None:
        self.engine_state = (state, reason)
        self.auto_resume = auto_resume

    def add_command(self, command: str, portfolio_id: str | None = None) -> int:
        command_id = len(self.commands) + 1
        self.commands.append(
            {
                "id": command_id,
                "command": command,
                "portfolio_id": portfolio_id,
                "status": "pending",
                "result": None,
            }
        )
        return command_id

    def load_pending_commands(self) -> list[Any]:
        from nexus_engine.monitoring.control import Command

        return [
            Command(c["id"], c["command"], c["portfolio_id"], None)
            for c in self.commands
            if c["status"] == "pending"
        ]

    def complete_command(self, command_id: int, status: str, result: str) -> None:
        for c in self.commands:
            if c["id"] == command_id and c["status"] == "pending":
                c["status"], c["result"] = status, result

    def insert_alert(self, level: str, source: str, message: str, notified: bool) -> None:
        self.alerts.append((level, source, message, notified))

    def recent_alert(self, source: str, within_s: int) -> bool:
        return any(a[1] == source for a in self.alerts)

    def latest_minute_times(self, sources: Sequence[str], pairs: Sequence[str]) -> dict:
        return {(s, p): self.latest.get((s, p)) for s in sources for p in pairs}

    def heartbeat(self, iterations: int, status: str, error: str | None = None) -> None:
        self.heartbeats.append((iterations, status, error))

    def max_audit_id(self) -> int:
        return max((a[0] for a in self.audit), default=0)

    def load_audit_since(self, last_id: int) -> list[tuple[int, str, dict[str, Any]]]:
        return [a for a in self.audit if a[0] > last_id]
