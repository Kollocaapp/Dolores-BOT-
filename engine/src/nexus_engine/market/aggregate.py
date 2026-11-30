"""Agrégation des bougies d'une minute en bougies d'une heure.

Le moteur décide sur les bougies d'une heure (comme le backtest) mais reçoit les cours
minute par minute. Une heure n'est « complète » que si ses 60 minutes sont présentes.
Le prix d'ouverture d'une heure est celui de sa première minute, et seulement si cette
minute est bien la première de l'heure.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime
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


def build_view(minutes: Sequence[Candle]) -> MarketView:
    ordered = sorted(minutes, key=lambda c: c.open_time)
    groups: dict[datetime, list[Candle]] = {}
    for candle in ordered:
        groups.setdefault(floor_hour(candle.open_time), []).append(candle)

    hour_open: dict[datetime, Decimal] = {}
    hours: list[Candle] = []
    for start, group in sorted(groups.items()):
        if group[0].open_time == start:
            hour_open[start] = group[0].open
        if len(group) == 60:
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
