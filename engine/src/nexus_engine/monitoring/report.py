"""Rapport de validation (cahier, section 15) : mesure ce qui peut l'être automatiquement.

Le moteur écrit un instantané d'équité par portefeuille et par minute : leur présence
mesure la disponibilité. Les critères qui ne se mesurent pas dans la base (restauration,
secrets, 2FA des deux utilisateurs, scénarios de pause) sont rappelés comme vérifications
manuelles ou automatiques de la CI : le rapport ne les déclare jamais réussis.
"""

from __future__ import annotations

import itertools
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta
from decimal import Decimal
from typing import Protocol

MIN_CONTINUOUS_DAYS = 7
MIN_AVAILABILITY_PCT = Decimal("99")
MIN_COMPARISON_DAYS = 14  # décision du 1er décembre 2026 : 2 semaines (voir docs/phases/phase-labo.md)
MAX_DATA_LAG_S = 60
LIVE_LAG_WINDOW_S = 300  # au-delà, la bougie vient d'un chargement d'historique, pas du direct

OK, KO, MANUAL = "atteint", "non atteint", "à vérifier"


@dataclass(frozen=True)
class Criterion:
    name: str
    status: str
    detail: str


class ReportStore(Protocol):
    def snapshot_minutes(self, since: datetime) -> list[datetime]: ...

    def live_candle_lags(self, since: datetime) -> list[float]: ...

    def orders_without_explanation(self) -> int: ...

    def total_orders(self) -> int: ...

    def inconsistent_backtests(self) -> int: ...


def longest_continuous(
    minutes: Sequence[datetime], max_gap: timedelta = timedelta(minutes=5)
) -> tuple[datetime, datetime] | None:
    """Plus longue période sans trou supérieur à max_gap entre deux instantanés."""
    if not minutes:
        return None
    ordered = sorted(minutes)
    best = (ordered[0], ordered[0])
    start = ordered[0]
    for previous, current in itertools.pairwise(ordered):
        if current - previous > max_gap:
            start = current
        if current - start > best[1] - best[0]:
            best = (start, current)
    return best


def availability_pct(minutes: Sequence[datetime], start: datetime, end: datetime) -> Decimal:
    """Part des minutes de [start, end[ qui ont au moins un instantané."""
    total = int((end - start).total_seconds() // 60)
    if total <= 0:
        return Decimal("0")
    present = {m.replace(second=0, microsecond=0) for m in minutes if start <= m < end}
    return Decimal(len(present)) / Decimal(total) * 100


def percentile(values: Sequence[float], pct: int) -> float | None:
    if not values:
        return None
    ordered = sorted(values)
    rank = max(1, -(-pct * len(ordered) // 100))
    return ordered[rank - 1]


def build_report(store: ReportStore, now: datetime, days: int) -> list[Criterion]:
    since = now - timedelta(days=days)
    minutes = store.snapshot_minutes(since)
    criteria: list[Criterion] = []

    run = longest_continuous(minutes)
    if run is None:
        criteria.append(Criterion("7 jours consécutifs sans intervention", KO, "aucun instantané"))
    else:
        length = run[1] - run[0]
        status = OK if length >= timedelta(days=MIN_CONTINUOUS_DAYS) else KO
        criteria.append(
            Criterion(
                "7 jours consécutifs sans intervention",
                status,
                f"plus longue période continue : {length.days} j {length.seconds // 3600} h "
                f"(trous de plus de 5 min exclus)",
            )
        )

    if minutes:
        start = max(since, min(minutes))
        pct = availability_pct(minutes, start, now)
        criteria.append(
            Criterion(
                "Disponibilité de 99 % sur le mois",
                OK if pct >= MIN_AVAILABILITY_PCT and days >= 30 else KO,
                f"{pct.quantize(Decimal('0.01'))} % sur {(now - start).days} j"
                + ("" if days >= 30 else " (fenêtre inférieure à 30 jours : indicatif)"),
            )
        )
    else:
        criteria.append(Criterion("Disponibilité de 99 % sur le mois", KO, "aucun instantané"))

    total = store.total_orders()
    missing = store.orders_without_explanation()
    criteria.append(
        Criterion(
            "100 % des décisions expliquées et journalisées",
            OK if total > 0 and missing == 0 else (MANUAL if total == 0 else KO),
            f"{total - missing}/{total} ordres avec explication"
            if total
            else "aucun ordre pour l'instant : rien à contrôler",
        )
    )

    bad = store.inconsistent_backtests()
    criteria.append(
        Criterion(
            "Backtest reproductible",
            OK if bad == 0 else KO,
            "mêmes données et paramètres, mêmes résultats" if bad == 0 else f"{bad} écarts",
        )
    )

    span = (max(minutes) - min(minutes)).days if minutes else 0
    criteria.append(
        Criterion(
            "Comparaison à buy & hold et au hasard sur 2 semaines",
            OK if span >= MIN_COMPARISON_DAYS else KO,
            f"{span} jours de simulation sur {MIN_COMPARISON_DAYS} requis",
        )
    )

    lags = store.live_candle_lags(since)
    p95 = percentile(lags, 95)
    if p95 is None:
        criteria.append(Criterion("Données utilisées en moins de 60 s", MANUAL, "pas de mesure"))
    else:
        within = sum(1 for lag in lags if lag <= MAX_DATA_LAG_S) / len(lags) * 100
        criteria.append(
            Criterion(
                "Données utilisées en moins de 60 s",
                OK if p95 <= MAX_DATA_LAG_S else KO,
                f"95 % des bougies reçues en {p95:.0f} s ou moins ; {within:.1f} % sous 60 s "
                f"({len(lags)} mesures directes)",
            )
        )

    for name, detail in (
        ("Pause automatique dans les 5 scénarios", "testé à chaque pull request (CI)"),
        ("Restauration d'une sauvegarde", "test mensuel : workflow « Test de restauration »"),
        ("Aucun secret dans le dépôt", "gitleaks à chaque pull request (CI)"),
        ("Les deux utilisateurs se connectent avec 2FA", "à vérifier sur le panel, à la main"),
    ):
        criteria.append(Criterion(name, MANUAL, detail))
    return criteria


def render(criteria: Sequence[Criterion], now: datetime, days: int) -> str:
    lines = [
        f"# Rapport de validation NEXUS : fenêtre de {days} jours au {now:%d/%m/%Y %H:%M} UTC",
        "",
        "| Critère | État | Détail |",
        "|---|---|---|",
    ]
    lines += [f"| {c.name} | **{c.status}** | {c.detail} |" for c in criteria]
    measured = [c for c in criteria if c.status != MANUAL]
    reached = sum(1 for c in measured if c.status == OK)
    lines += [
        "",
        f"{reached} critère(s) atteint(s) sur {len(measured)} mesuré(s) automatiquement ; "
        f"{len(criteria) - len(measured)} à vérifier autrement.",
        "Aucun critère ne porte sur la rentabilité. Résultats simulés : aucune garantie.",
    ]
    return "\n".join(lines)
