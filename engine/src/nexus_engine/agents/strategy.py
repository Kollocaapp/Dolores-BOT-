"""Strategy Agent : classe les portefeuilles et les compare au buy & hold, une fois par heure.

Référence buy & hold : variation du cours depuis la création du portefeuille, sans frais.
C'est une comparaison indicative ; la comparaison rigoureuse reste celle du backtest.
"""

from __future__ import annotations

import decimal
from collections.abc import Mapping, Sequence
from datetime import datetime
from decimal import Decimal
from typing import Protocol

from nexus_engine.backtest.simulation import DECIMAL_CONTEXT
from nexus_engine.market.aggregate import floor_hour
from nexus_engine.portfolio.model import AgentMessage, Portfolio


class PriceHistory(Protocol):
    def price_at(self, source: str, pair: str, at: datetime) -> Decimal | None: ...


class StrategyAgent:
    name = "strategy"

    def __init__(self, history: PriceHistory | None, source: str = "coinbase") -> None:
        self.history = history
        self.source = source
        self._last_hour: datetime | None = None

    def compare(
        self,
        now: datetime,
        portfolios: Sequence[Portfolio],
        equities: Mapping[str, Decimal],
        prices: Mapping[str, Decimal],
    ) -> AgentMessage | None:
        hour = floor_hour(now)
        if hour == self._last_hour or not equities:
            return None
        self._last_hour = hour

        rows = []
        with decimal.localcontext(DECIMAL_CONTEXT):
            for portfolio in portfolios:
                equity = equities.get(portfolio.id)
                if equity is None:
                    continue
                result = (equity - portfolio.initial_capital) / portfolio.initial_capital * 100
                buy_and_hold = {}
                if self.history is not None and portfolio.created_at is not None:
                    for pair, price in sorted(prices.items()):
                        start = self.history.price_at(self.source, pair, portfolio.created_at)
                        if start:
                            buy_and_hold[pair] = str(
                                ((price / start - 1) * 100).quantize(Decimal("0.01"))
                            )
                rows.append(
                    {
                        "portfolio_id": portfolio.id,
                        "return_pct": str(result.quantize(Decimal("0.01"))),
                        "buy_and_hold_pct": buy_and_hold,
                    }
                )
        rows.sort(key=lambda r: Decimal(r["return_pct"]), reverse=True)
        for rank, row in enumerate(rows, start=1):
            row["rank"] = rank
        return AgentMessage(
            now,
            self.name,
            "comparison",
            {
                "hour": hour.isoformat(),
                "ranking": rows,
                "note": "rendement depuis la création ; buy & hold sans frais, indicatif",
            },
        )
