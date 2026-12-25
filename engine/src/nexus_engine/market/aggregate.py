"""Agrégation des bougies d'une minute en bougies d'une heure.

Le moteur décide sur les bougies d'une heure (comme le backtest) mais reçoit les cours
minute par minute. Une minute sans échange n'est pas envoyée par la source : une heure est
retenue si elle est terminée, avec au moins 45 minutes dont une dans les 5 dernières.
Le prix d'ouverture est celui du premier échange, s'il a lieu dans les 5 premières minutes.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta
from decimal import Decimal

from nexus_engine.market.models import Candle


@dataclass(frozen=True)
class MarketView:
    minutes: list[Candle]  # minutes terminées, triées
    hours: list[Candle]  # heures complètes et terminées, triées
    hour_open: dict[datetime, Decimal]  # prix d'ouverture des heures commencées
    price: Decimal | None  # dernière clôture d'une minute terminée


def floor_hour(moment: datetime) -> datetime:
    return moment.replace(minute=0, second=0, microsecond=0)


def floor_minute(moment: datetime) -> datetime:
    return moment.replace(second=0, microsecond=0)


OPEN_TOLERANCE = timedelta(minutes=5)
MIN_MINUTES = 45  # en dessous, c'est une panne de collecte, pas une heure calme


def _complete(start: datetime, group: list[Candle], *, last_hour: bool) -> bool:
    """Heure terminée et assez couverte pour que sa clôture soit fiable."""
    tail = group[-1].open_time - start
    if last_hour and tail < timedelta(minutes=59):
        return False  # peut-être encore en cours : on attend la minute suivante
    return len(group) >= MIN_MINUTES and tail >= timedelta(minutes=55)


def build_view(minutes: Sequence[Candle]) -> MarketView:
    ordered = sorted(minutes, key=lambda c: c.open_time)
    groups: dict[datetime, list[Candle]] = {}
    for candle in ordered:
        groups.setdefault(floor_hour(candle.open_time), []).append(candle)

    hour_open: dict[datetime, Decimal] = {}
    hours: list[Candle] = []
    for start, group in sorted(groups.items()):
        # Une minute sans échange n'est pas envoyée par la source : l'ouverture est le premier
        # échange de l'heure, s'il arrive dans les premières minutes.
        if group[0].open_time < start + OPEN_TOLERANCE:
            hour_open[start] = group[0].open
        if _complete(start, group, last_hour=start == floor_hour(ordered[-1].open_time)):
            hours.append(
                Candle(
                    source=group[0].source,
                    pair=group[0].pair,
                    interval_s=3600,
                    open_time=start,
                    open=group[0].open,
                    high=max(c.high for c in group),
                    low=min(c.low for c in group),
                    close=group[-1].close,
                    volume=sum((c.volume for c in group), Decimal("0")),
                )
            )

    price = ordered[-1].close if ordered else None
    return MarketView(minutes=ordered, hours=hours, hour_open=hour_open, price=price)
