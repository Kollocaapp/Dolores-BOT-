"""Market Agent : analyse technique, un signal par paire avec un score de confiance."""

from __future__ import annotations

import decimal
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal

from nexus_engine.backtest.simulation import BUY, DECIMAL_CONTEXT, HOLD, SELL
from nexus_engine.backtest.strategies import SmaCrossover
from nexus_engine.market.aggregate import MarketView

# Écart entre moyennes (en %) qui donne une confiance maximale de 1.
CONFIDENCE_FULL_SPREAD_PCT = Decimal("0.5")


@dataclass(frozen=True)
class MarketSignal:
    pair: str
    signal: str  # buy, sell ou hold
    confidence: Decimal  # 0 à 1
    hour: datetime | None  # heure terminée analysée
    last_close: Decimal | None
    fast_sma: Decimal | None
    slow_sma: Decimal | None
    explanation: str

    def payload(self) -> dict[str, str | None]:
        def text(value: object) -> str | None:
            return None if value is None else str(value)

        return {
            "signal": self.signal,
            "confidence": str(self.confidence),
            "hour": self.hour.isoformat() if self.hour else None,
            "last_close": text(self.last_close),
            "fast_sma": text(self.fast_sma),
            "slow_sma": text(self.slow_sma),
            "explanation": self.explanation,
        }


class MarketAgent:
    name = "market"

    def __init__(self, fast: int, slow: int) -> None:
        if not 1 <= fast < slow:
            raise ValueError("il faut 1 <= fast < slow")
        self.fast = fast
        self.slow = slow

    def analyze(self, pair: str, view: MarketView) -> MarketSignal:
        hours = view.hours
        needed = self.slow + 1
        if len(hours) < needed:
            return MarketSignal(
                pair=pair,
                signal=HOLD,
                confidence=Decimal("0"),
                hour=hours[-1].open_time if hours else None,
                last_close=hours[-1].close if hours else None,
                fast_sma=None,
                slow_sma=None,
                explanation=(
                    f"Historique insuffisant : {len(hours)} heures complètes sur {needed} "
                    "nécessaires. Aucune décision possible."
                ),
            )

        closes = [h.close for h in hours]
        strategy = SmaCrossover(closes, fast=self.fast, slow=self.slow)
        index = len(closes) - 1
        signal = strategy.signal(index, False)
        fast_value = strategy.fast[index]
        slow_value = strategy.slow[index]
        if fast_value is None or slow_value is None:  # impossible si l'historique suffit
            raise RuntimeError("moyennes mobiles indisponibles")

        with decimal.localcontext(DECIMAL_CONTEXT):
            spread = (fast_value - slow_value) / slow_value * 100
            confidence = min(Decimal("1"), abs(spread) / CONFIDENCE_FULL_SPREAD_PCT)
            confidence = confidence.quantize(Decimal("0.01"))

        last = hours[-1]
        averages = (
            f"moyenne {self.fast} h à {fast_value:.2f}, moyenne {self.slow} h à "
            f"{slow_value:.2f}, écart {spread:.2f} %"
        )
        if signal == BUY:
            explanation = f"croisement haussier à {last.open_time:%H:%M} UTC ({averages})."
        elif signal == SELL:
            explanation = f"croisement baissier à {last.open_time:%H:%M} UTC ({averages})."
        else:
            explanation = f"pas de croisement à {last.open_time:%H:%M} UTC ({averages})."

        return MarketSignal(
            pair=pair,
            signal=signal,
            confidence=confidence,
            hour=last.open_time,
            last_close=last.close,
            fast_sma=fast_value,
            slow_sma=slow_value,
            explanation=explanation,
        )
