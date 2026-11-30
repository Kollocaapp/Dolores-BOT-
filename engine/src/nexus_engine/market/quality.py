"""Contrôle de qualité des données de marché (cahier, sections 3 et 5).

Règle : une valeur aberrante, manquante ou incohérente n'est jamais utilisée.
Les bougies rejetées sont signalées, jamais corrigées silencieusement.
"""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from decimal import Decimal
from typing import Any

from nexus_engine.market.models import Candle

# Variation maximale admise entre deux clôtures consécutives avant rejet (en %).
DEFAULT_MAX_JUMP_PCT = Decimal("20")
# Âge maximal d'une donnée utilisable pour une décision (cahier, section 3).
MAX_DECISION_AGE_S = 60

ISSUE_KINDS = (
    "invalid_candle",
    "outlier",
    "gap",
    "stale",
    "price_deviation",
    "source_error",
)


@dataclass(frozen=True)
class QualityIssue:
    kind: str
    source: str | None
    pair: str | None
    detail: dict[str, Any] = field(default_factory=dict)

    def __post_init__(self) -> None:
        if self.kind not in ISSUE_KINDS:
            raise ValueError(f"type d'anomalie inconnu : {self.kind}")


def candle_defect(candle: Candle) -> str | None:
    """Retourne la raison du rejet d'une bougie, ou None si elle est cohérente."""
    prices = (candle.open, candle.high, candle.low, candle.close)
    if not all(p.is_finite() for p in (*prices, candle.volume)):
        return "valeur non finie"
    if candle.low <= 0:
        return "prix nul ou négatif"
    if candle.volume < 0:
        return "volume négatif"
    if candle.high < max(candle.open, candle.close) or candle.low > min(candle.open, candle.close):
        return "plus haut ou plus bas incohérent"
    if candle.interval_s <= 0 or int(candle.open_time.timestamp()) % candle.interval_s:
        return "horodatage non aligné sur l'intervalle"
    return None


def check_candles(
    candles: Iterable[Candle], max_jump_pct: Decimal = DEFAULT_MAX_JUMP_PCT
) -> tuple[list[Candle], list[QualityIssue]]:
    """Filtre une série d'une même source et d'une même paire.

    Retourne les bougies valides (triées) et les anomalies détectées. Les trous sont
    signalés mais n'invalident pas les bougies présentes.
    """
    valid: list[Candle] = []
    issues: list[QualityIssue] = []
    seen: set[datetime] = set()

    for candle in sorted(candles, key=lambda c: c.open_time):
        defect = candle_defect(candle)
        if defect is None and candle.open_time in seen:
            defect = "doublon"
        if defect:
            issues.append(
                QualityIssue(
                    "invalid_candle",
                    candle.source,
                    candle.pair,
                    {"open_time": candle.open_time.isoformat(), "reason": defect},
                )
            )
            continue

        if valid:
            previous = valid[-1]
            jump = abs(candle.close - previous.close) / previous.close * 100
            if jump > max_jump_pct:
                issues.append(
                    QualityIssue(
                        "outlier",
                        candle.source,
                        candle.pair,
                        {
                            "open_time": candle.open_time.isoformat(),
                            "jump_pct": str(jump.quantize(Decimal("0.01"))),
                        },
                    )
                )
                continue
            expected = previous.open_time + timedelta(seconds=candle.interval_s)
            if candle.open_time > expected:
                missing = int((candle.open_time - expected).total_seconds()) // candle.interval_s
                issues.append(
                    QualityIssue(
                        "gap",
                        candle.source,
                        candle.pair,
                        {"after": previous.open_time.isoformat(), "missing_candles": missing},
                    )
                )

        seen.add(candle.open_time)
        valid.append(candle)

    return valid, issues


def closed_only(candles: Iterable[Candle], now: datetime) -> list[Candle]:
    """Garde uniquement les bougies terminées : une bougie en cours change encore."""
    return [c for c in candles if c.close_time <= now]


def data_age_s(candle: Candle, now: datetime) -> float:
    return (now - candle.close_time).total_seconds()


def is_fresh(candle: Candle, now: datetime, max_age_s: int = MAX_DECISION_AGE_S) -> bool:
    """Une donnée plus vieille que max_age_s n'est jamais utilisée pour une décision."""
    return 0 <= data_age_s(candle, now) <= max_age_s


def deviation_pct(a: Decimal, b: Decimal) -> Decimal:
    """Écart relatif entre deux prix, en % de leur moyenne."""
    if a <= 0 or b <= 0:
        raise ValueError("les prix doivent être strictement positifs")
    return abs(a - b) / ((a + b) / 2) * 100
