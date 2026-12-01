"""Modèles des portefeuilles fictifs et opérations atomiques vers la base.

Une opération (Op) est une écriture élémentaire. Les opérations d'une même action sont
appliquées dans UNE transaction : tout ou rien. Une condition non remplie (ordre déjà
exécuté, position déjà fermée) annule la transaction entière.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal
from typing import Any

PENDING, FILLED, CANCELLED, REJECTED = "pending", "filled", "cancelled", "rejected"
OPEN, CLOSED = "open", "closed"
BUY, SELL = "buy", "sell"
REASON_SIGNAL, REASON_STOP = "signal", "stop_loss"
JOURNAL_KINDS = ("decision", "fill", "stop", "skip", "pause", "start", "error", "veto")
AGENTS = ("core", "market", "strategy", "risk", "buy", "sell", "portfolio", "learning")
PORTFOLIO_FIELDS = frozenset(
    {"cash", "paused", "pause_reason", "day_start_date", "day_start_equity"}
)


@dataclass(frozen=True)
class Portfolio:
    id: str
    initial_capital: Decimal
    cash: Decimal
    paused: bool = False
    pause_reason: str | None = None
    day_start_date: date | None = None
    day_start_equity: Decimal | None = None
    created_at: datetime | None = None


@dataclass(frozen=True)
class Position:
    portfolio_id: str
    pair: str
    quantity: Decimal
    entry_price: Decimal
    cost: Decimal  # montant engagé à l'achat, frais d'entrée inclus
    entry_fee: Decimal
    stop_price: Decimal
    opened_at: datetime
    status: str = OPEN
    id: int | None = None
    exit_price: Decimal | None = None
    exit_fee: Decimal | None = None
    exit_reason: str | None = None
    closed_at: datetime | None = None
    pnl: Decimal | None = None


@dataclass(frozen=True)
class Order:
    order_key: str
    portfolio_id: str
    pair: str
    side: str
    decided_at: datetime
    execute_at: datetime
    reason: str
    status: str = PENDING
    risk_approved_at: datetime | None = None


@dataclass(frozen=True)
class Exit:
    price: Decimal
    fee: Decimal
    reason: str
    closed_at: datetime
    pnl: Decimal


@dataclass(frozen=True)
class JournalEntry:
    occurred_at: datetime
    kind: str
    message: str
    portfolio_id: str | None = None
    pair: str | None = None
    detail: dict[str, Any] = field(default_factory=dict)

    def __post_init__(self) -> None:
        if self.kind not in JOURNAL_KINDS:
            raise ValueError(f"genre de journal inconnu : {self.kind}")


@dataclass(frozen=True)
class AgentMessage:
    """Message structuré échangé entre agents, journalisé tel quel (JSON)."""

    occurred_at: datetime
    agent: str
    kind: str
    payload: dict[str, Any] = field(default_factory=dict)
    portfolio_id: str | None = None
    pair: str | None = None

    def __post_init__(self) -> None:
        if self.agent not in AGENTS:
            raise ValueError(f"agent inconnu : {self.agent}")


# --- Opérations atomiques ----------------------------------------------------------------


@dataclass(frozen=True)
class InsertOrder:
    order: Order


@dataclass(frozen=True)
class CancelOrder:
    order_key: str
    reason: str


@dataclass(frozen=True)
class CancelPending:
    portfolio_id: str
    reason: str
    side: str | None = None


@dataclass(frozen=True)
class FillBuy:
    order_key: str
    position: Position
    cash_after: Decimal


@dataclass(frozen=True)
class FillSell:
    order_key: str
    position_id: int
    quantity: Decimal
    exit: Exit
    cash_after: Decimal


@dataclass(frozen=True)
class CloseStop:
    position_id: int
    exit: Exit
    cash_after: Decimal


@dataclass(frozen=True)
class UpdatePortfolio:
    portfolio_id: str
    fields: dict[str, Any]

    def __post_init__(self) -> None:
        unknown = set(self.fields) - PORTFOLIO_FIELDS
        if unknown:
            raise ValueError(f"champs de portefeuille non autorisés : {sorted(unknown)}")


@dataclass(frozen=True)
class Log:
    entry: JournalEntry


@dataclass(frozen=True)
class Publish:
    message: AgentMessage


Op = (
    InsertOrder
    | CancelOrder
    | CancelPending
    | FillBuy
    | FillSell
    | CloseStop
    | UpdatePortfolio
    | Log
    | Publish
)
