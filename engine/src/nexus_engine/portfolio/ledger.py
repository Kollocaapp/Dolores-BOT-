"""Calculs de simulation : achats, ventes, sorties au stop-loss, équité.

Fonctions pures, en Decimal dans le contexte fixe du backtest : mêmes données, mêmes
résultats. Les règles reprennent celles du backtest (cahier, section 6).
"""

from __future__ import annotations

import decimal
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from decimal import Decimal

from nexus_engine.backtest.simulation import DECIMAL_CONTEXT, SimulationParams
from nexus_engine.portfolio.model import Position

# Montant minimum d'un achat simulé. En dessous, l'ordre est annulé (frais disproportionnés).
MIN_NOTIONAL = Decimal("10")


@dataclass(frozen=True)
class BuyPlan:
    notional: Decimal  # montant débité du solde, frais inclus
    quantity: Decimal
    fee: Decimal
    fill_price: Decimal
    stop_price: Decimal


@dataclass(frozen=True)
class Settlement:
    price: Decimal  # prix d'exécution, glissement inclus
    proceeds: Decimal  # montant brut reçu
    fee: Decimal
    pnl: Decimal  # gain ou perte net, frais d'entrée et de sortie inclus

    @property
    def net(self) -> Decimal:
        return self.proceeds - self.fee


def plan_buy(
    cash: Decimal, equity: Decimal, open_price: Decimal, params: SimulationParams
) -> BuyPlan | None:
    """Dimensionne un achat au prix d'ouverture. None si le montant est trop faible."""
    with decimal.localcontext(DECIMAL_CONTEXT):
        notional = min(cash, equity * params.position_fraction)
        if notional < MIN_NOTIONAL:
            return None
        fill = open_price * (1 + params.slippage_rate)
        fee = notional * params.fee_rate
        return BuyPlan(
            notional=notional,
            quantity=(notional - fee) / fill,
            fee=fee,
            fill_price=fill,
            stop_price=fill * (1 - params.stop_loss_pct),
        )


def settle_sell(
    quantity: Decimal, price: Decimal, cost: Decimal, params: SimulationParams
) -> Settlement:
    """Vend au prix donné, glissement défavorable et frais compris."""
    with decimal.localcontext(DECIMAL_CONTEXT):
        fill = price * (1 - params.slippage_rate)
        proceeds = quantity * fill
        fee = proceeds * params.fee_rate
        return Settlement(price=fill, proceeds=proceeds, fee=fee, pnl=proceeds - fee - cost)


def settle_stop(
    quantity: Decimal,
    stop_price: Decimal,
    minute_open: Decimal,
    cost: Decimal,
    params: SimulationParams,
) -> Settlement:
    """Sortie au stop : au stop, ou à l'ouverture si le marché a déjà ouvert en dessous."""
    with decimal.localcontext(DECIMAL_CONTEXT):
        return settle_sell(quantity, min(stop_price, minute_open), cost, params)


def equity_of(
    cash: Decimal, positions: Sequence[Position], prices: Mapping[str, Decimal]
) -> Decimal:
    """Valeur totale : solde plus positions valorisées au dernier cours."""
    with decimal.localcontext(DECIMAL_CONTEXT):
        total = cash
        for position in positions:
            if position.pair not in prices:
                raise KeyError(f"pas de cours disponible pour {position.pair}")
            total += position.quantity * prices[position.pair]
        return total
