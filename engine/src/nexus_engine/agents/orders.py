"""Buy Agent et Sell Agent : transforment un signal en proposition d'ordre.

Une proposition n'est jamais exécutée telle quelle : elle passe par le Risk Agent.
"""

from __future__ import annotations

from collections.abc import Collection
from dataclasses import dataclass
from datetime import datetime, timedelta

from nexus_engine.agents.market import MarketSignal
from nexus_engine.backtest.simulation import BUY, SELL

HOUR = timedelta(hours=1)


@dataclass(frozen=True)
class OrderProposal:
    agent: str  # buy ou sell
    portfolio_id: str
    pair: str
    side: str
    decided_at: datetime  # heure terminée qui a produit le signal
    execute_at: datetime  # ouverture de l'heure suivante
    signal: MarketSignal

    @property
    def order_key(self) -> str:
        return f"{self.portfolio_id}|{self.pair}|{self.side}|{self.decided_at.isoformat()}"

    @property
    def reason(self) -> str:
        action = "Signal d'achat" if self.side == BUY else "Signal de vente"
        return (
            f"{action} {self.pair} (confiance {self.signal.confidence}) : {self.signal.explanation}"
        )

    def payload(self) -> dict[str, str]:
        return {
            "order_key": self.order_key,
            "side": self.side,
            "decided_at": self.decided_at.isoformat(),
            "execute_at": self.execute_at.isoformat(),
            "reason": self.reason,
        }


def _proposal(agent: str, portfolio_id: str, signal: MarketSignal, side: str) -> OrderProposal:
    if signal.hour is None:
        raise ValueError("signal sans heure analysée")
    return OrderProposal(
        agent=agent,
        portfolio_id=portfolio_id,
        pair=signal.pair,
        side=side,
        decided_at=signal.hour,
        execute_at=signal.hour + HOUR,
        signal=signal,
    )


class BuyAgent:
    name = "buy"

    def propose(
        self,
        portfolio_id: str,
        signal: MarketSignal,
        holds_pair: bool,
        pending_sides: Collection[str],
    ) -> OrderProposal | None:
        """Propose un achat sur signal haussier, s'il n'y a ni position ni achat en attente."""
        if signal.signal != BUY or holds_pair or BUY in pending_sides:
            return None
        return _proposal(self.name, portfolio_id, signal, BUY)


class SellAgent:
    name = "sell"

    def propose(
        self,
        portfolio_id: str,
        signal: MarketSignal,
        holds_pair: bool,
        pending_sides: Collection[str],
    ) -> OrderProposal | None:
        """Propose une vente sur signal baissier, avec une position et sans vente en attente."""
        if signal.signal != SELL or not holds_pair or SELL in pending_sides:
            return None
        return _proposal(self.name, portfolio_id, signal, SELL)
