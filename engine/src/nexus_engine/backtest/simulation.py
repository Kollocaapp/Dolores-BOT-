"""Simulation d'une stratégie sur une série de bougies (une position longue à la fois).

Règles (cahier, section 6) :
- un signal est calculé à la clôture d'une bougie et exécuté à l'OUVERTURE de la
  bougie suivante, jamais au prix qui l'a déclenché (pas de biais d'anticipation) ;
- frais appliqués à chaque ordre, glissement défavorable à l'achat comme à la vente ;
- taille de position limitée à une fraction du capital ;
- stop-loss obligatoire, posé dès l'entrée ; s'il est franchi, sortie au stop, ou à
  l'ouverture si le marché ouvre déjà en dessous ;
- la position restante est liquidée à la dernière clôture, frais compris.

Tous les calculs sont faits en Decimal dans un contexte fixe : mêmes données et mêmes
paramètres donnent exactement le même résultat.
"""

from __future__ import annotations

import decimal
import itertools
from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import datetime
from decimal import Decimal
from typing import Protocol

from nexus_engine.market.models import Candle

DECIMAL_CONTEXT = decimal.Context(prec=28, rounding=decimal.ROUND_HALF_EVEN)

BUY, SELL, HOLD = "buy", "sell", "hold"


class Strategy(Protocol):
    name: str

    def signal(self, index: int, in_position: bool) -> str: ...


@dataclass(frozen=True)
class SimulationParams:
    initial_capital: Decimal = Decimal("1000")
    fee_rate: Decimal = Decimal("0.006")
    slippage_rate: Decimal = Decimal("0.001")
    position_fraction: Decimal = Decimal("0.20")
    stop_loss_pct: Decimal = Decimal("0.05")

    def __post_init__(self) -> None:
        if self.initial_capital <= 0:
            raise ValueError("le capital initial doit être positif")
        if not Decimal("0") <= self.fee_rate < 1 or not Decimal("0") <= self.slippage_rate < 1:
            raise ValueError("frais et glissement doivent être entre 0 et 1")
        if not Decimal("0") < self.position_fraction <= 1:
            raise ValueError("la fraction de position doit être entre 0 (exclu) et 1")
        if not Decimal("0") < self.stop_loss_pct < 1:
            raise ValueError("le stop-loss est obligatoire et doit être entre 0 et 1 (exclus)")

    def as_dict(self) -> dict[str, str]:
        return {
            "initial_capital": str(self.initial_capital),
            "fee_rate": str(self.fee_rate),
            "slippage_rate": str(self.slippage_rate),
            "position_fraction": str(self.position_fraction),
            "stop_loss_pct": str(self.stop_loss_pct),
        }


@dataclass
class Trade:
    entry_time: datetime
    entry_price: Decimal
    quantity: Decimal
    cost: Decimal  # montant engagé, frais d'entrée inclus
    entry_fee: Decimal
    stop_price: Decimal
    exit_time: datetime | None = None
    exit_price: Decimal | None = None
    exit_fee: Decimal = Decimal("0")
    exit_reason: str | None = None
    pnl: Decimal | None = None


@dataclass
class SimulationResult:
    final_equity: Decimal
    trades: list[Trade] = field(default_factory=list)
    equity_curve: list[Decimal] = field(default_factory=list)
    fees_paid: Decimal = Decimal("0")
    candles_in_position: int = 0
    candle_count: int = 0


class _Book:
    """Trésorerie et position ouverte."""

    def __init__(self, params: SimulationParams) -> None:
        self.params = params
        self.cash = params.initial_capital
        self.position: Trade | None = None
        self.trades: list[Trade] = []
        self.fees = Decimal("0")

    def buy(
        self,
        when: datetime,
        market_price: Decimal,
        fraction: Decimal,
        stop_pct: Decimal | None = None,
    ) -> None:
        price = market_price * (1 + self.params.slippage_rate)
        cost = self.cash * fraction
        fee = cost * self.params.fee_rate
        quantity = (cost - fee) / price
        self.cash -= cost
        self.fees += fee
        self.position = Trade(
            entry_time=when,
            entry_price=price,
            quantity=quantity,
            cost=cost,
            entry_fee=fee,
            stop_price=price * (1 - (stop_pct or self.params.stop_loss_pct)),
        )

    def sell(self, when: datetime, market_price: Decimal, reason: str) -> None:
        trade = self.position
        if trade is None:
            return
        price = market_price * (1 - self.params.slippage_rate)
        proceeds = trade.quantity * price
        fee = proceeds * self.params.fee_rate
        self.cash += proceeds - fee
        self.fees += fee
        trade.exit_time = when
        trade.exit_price = price
        trade.exit_fee = fee
        trade.exit_reason = reason
        trade.pnl = proceeds - fee - trade.cost
        self.trades.append(trade)
        self.position = None

    def equity(self, mark_price: Decimal) -> Decimal:
        if self.position is None:
            return self.cash
        return self.cash + self.position.quantity * mark_price


def _check_series(candles: Sequence[Candle]) -> None:
    if not candles:
        raise ValueError("aucune bougie à simuler")
    first = candles[0]
    for previous, current in itertools.pairwise(candles):
        if current.open_time <= previous.open_time:
            raise ValueError("les bougies doivent être triées et sans doublon")
        if (current.source, current.pair, current.interval_s) != (
            first.source,
            first.pair,
            first.interval_s,
        ):
            raise ValueError("les bougies doivent appartenir à une seule série")


def simulate(
    candles: Sequence[Candle],
    strategy: Strategy,
    params: SimulationParams,
    trade_from: int = 0,
) -> SimulationResult:
    """Simule la stratégie. Avant l'index trade_from, aucun signal n'est pris en compte : les
    premières bougies servent seulement de chauffe aux indicateurs."""
    _check_series(candles)
    with decimal.localcontext(DECIMAL_CONTEXT):
        book = _Book(params)
        curve: list[Decimal] = []
        in_position = 0
        pending: str | None = None
        signal_index = 0
        # Une stratégie peut fixer sa taille de position et son stop (laboratoire uniquement) ;
        # sinon les paramètres communs s'appliquent.
        sizing = getattr(strategy, "position_fraction", None)
        stopping = getattr(strategy, "stop_pct", None)

        for index, candle in enumerate(candles):
            # 1. Ordre décidé à la clôture précédente, exécuté à l'ouverture de celle-ci.
            if pending == BUY and book.position is None:
                fraction = sizing(signal_index) if sizing else params.position_fraction
                stop = stopping(signal_index) if stopping else None
                book.buy(candle.open_time, candle.open, fraction, stop)
            elif pending == SELL and book.position is not None:
                book.sell(candle.open_time, candle.open, "signal")
            pending = None

            # 2. Stop-loss pendant la bougie.
            position = book.position
            if position is not None and candle.low <= position.stop_price:
                fill = min(position.stop_price, candle.open)
                book.sell(candle.open_time, fill, "stop_loss")

            if book.position is not None:
                in_position += 1
            curve.append(book.equity(candle.close))

            # 3. Signal à la clôture, pour la bougie suivante.
            decision = (
                strategy.signal(index, book.position is not None) if index >= trade_from else HOLD
            )
            if decision == BUY and book.position is None:
                pending = BUY
                signal_index = index
            elif decision == SELL and book.position is not None:
                pending = SELL

        last = candles[-1]
        if book.position is not None:
            book.sell(last.close_time, last.close, "end_of_data")
        curve.append(book.cash)

        return SimulationResult(
            final_equity=book.cash,
            trades=book.trades,
            equity_curve=curve,
            fees_paid=book.fees,
            candles_in_position=in_position,
            candle_count=len(candles),
        )


def buy_and_hold(candles: Sequence[Candle], params: SimulationParams) -> SimulationResult:
    """Référence : tout le capital investi à la première ouverture, vendu à la dernière clôture.

    Mêmes frais et même glissement ; pas de stop-loss (c'est le principe du buy & hold).
    """
    _check_series(candles)
    with decimal.localcontext(DECIMAL_CONTEXT):
        book = _Book(params)
        first, last = candles[0], candles[-1]
        book.buy(first.open_time, first.open, Decimal("1"))
        curve = [book.equity(c.close) for c in candles]
        book.sell(last.close_time, last.close, "end_of_data")
        curve.append(book.cash)
        return SimulationResult(
            final_equity=book.cash,
            trades=book.trades,
            equity_curve=curve,
            fees_paid=book.fees,
            candles_in_position=len(candles),
            candle_count=len(candles),
        )
