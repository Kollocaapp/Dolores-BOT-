"""Market Agent : analyse technique, un signal par paire avec un score de confiance.

Règle (décision d'Andreas, 2 décembre 2026) : le signal suit la TENDANCE des moyennes, pas
seulement l'instant du croisement. Moyenne 20 h au-dessus de la 50 h : achat ; en dessous : vente.
Le robot ne rate ainsi plus une tendance déjà commencée (au démarrage, après une pause). Les
positions détenues sont les mêmes qu'avec la règle du croisement, sauf au démarrage.

Filtre de tendance (décision d'Andreas, 3 décembre 2026) : un achat n'est autorisé que si le
dernier cours est au-dessus de la moyenne des `trend` dernières heures (200 h par défaut). Sans
assez d'historique pour la calculer, aucun achat. Les ventes ne sont pas filtrées.
"""

from __future__ import annotations

import decimal
from collections.abc import Sequence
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
    since: datetime | None = None  # début de la tendance en cours (None : avant l'historique)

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
            "since": self.since.isoformat() if self.since else None,
        }


class MarketAgent:
    name = "market"

    def __init__(self, fast: int, slow: int, trend: int | None = None) -> None:
        if not 1 <= fast < slow:
            raise ValueError("il faut 1 <= fast < slow")
        if trend is not None and trend <= slow:
            raise ValueError("la moyenne de tendance doit être plus longue que la lente")
        self.fast = fast
        self.slow = slow
        self.trend = trend

    def analyze(
        self, pair: str, view: MarketView, trend_closes: Sequence[Decimal] | None = None
    ) -> MarketSignal:
        """`trend_closes` : clôtures horaires plus longues (table horaire), pour la moyenne de
        tendance ; à défaut, les heures reconstruites à partir des minutes."""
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
        crossing = strategy.signal(index, False)  # croisement pendant cette heure-ci ?
        fast_value = strategy.fast[index]
        slow_value = strategy.slow[index]
        if fast_value is None or slow_value is None:  # impossible si l'historique suffit
            raise RuntimeError("moyennes mobiles indisponibles")

        # Tendance : signe de l'écart entre les moyennes, et heure où elle a commencé.
        above = fast_value > slow_value
        signal = HOLD if fast_value == slow_value else (BUY if above else SELL)
        since = None
        j = index
        while j > 0:
            f, s_ = strategy.fast[j - 1], strategy.slow[j - 1]
            if f is None or s_ is None:
                break  # début de la tendance antérieur à l'historique disponible
            if (f > s_) != above or f == s_:
                since = hours[j].open_time
                break
            j -= 1

        with decimal.localcontext(DECIMAL_CONTEXT):
            spread = (fast_value - slow_value) / slow_value * 100
            confidence = min(Decimal("1"), abs(spread) / CONFIDENCE_FULL_SPREAD_PCT)
            confidence = confidence.quantize(Decimal("0.01"))

        last = hours[-1]
        averages = (
            f"moyenne {self.fast} h à {fast_value:.2f}, moyenne {self.slow} h à "
            f"{slow_value:.2f}, écart {spread:.2f} %"
        )
        start = f" depuis {since:%d/%m %H:%M} UTC" if since else ""
        if crossing == BUY:
            explanation = f"croisement haussier à {last.open_time:%H:%M} UTC ({averages})."
        elif crossing == SELL:
            explanation = f"croisement baissier à {last.open_time:%H:%M} UTC ({averages})."
        elif signal == BUY:
            explanation = f"tendance haussière{start} ({averages})."
        elif signal == SELL:
            explanation = f"tendance baissière{start} ({averages})."
        else:
            explanation = f"moyennes égales à {last.open_time:%H:%M} UTC ({averages})."

        trend_value = None
        if self.trend is not None and signal == BUY:
            series = list(trend_closes) if trend_closes else closes
            if len(series) >= self.trend:
                with decimal.localcontext(DECIMAL_CONTEXT):
                    trend_value = sum(series[-self.trend :], Decimal("0")) / self.trend
            if trend_value is None:
                signal = HOLD
                explanation += f" Achat bloqué : moins de {self.trend} heures d'historique."
            elif last.close <= trend_value:
                signal = HOLD
                explanation += (
                    f" Achat bloqué par le filtre : cours {last.close:.2f} sous la moyenne "
                    f"{self.trend} h ({trend_value:.2f})."
                )

        return MarketSignal(
            pair=pair,
            signal=signal,
            confidence=confidence,
            hour=last.open_time,
            last_close=last.close,
            fast_sma=fast_value,
            slow_sma=slow_value,
            explanation=explanation,
            since=since,
        )
