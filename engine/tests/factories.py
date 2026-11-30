"""Fabriques de données de test."""

from datetime import UTC, datetime, timedelta
from decimal import Decimal

from nexus_engine.market.models import Candle

T0 = datetime(2026, 11, 1, tzinfo=UTC)


def candle(
    i: int = 0,
    *,
    o="100",
    h=None,
    low=None,
    c=None,
    v="1",
    source="coinbase",
    pair="BTC/EUR",
    interval_s=3600,
    start=T0,
) -> Candle:
    o, c = Decimal(str(o)), Decimal(str(c if c is not None else o))
    h = Decimal(str(h)) if h is not None else max(o, c)
    low = Decimal(str(low)) if low is not None else min(o, c)
    return Candle(
        source=source,
        pair=pair,
        interval_s=interval_s,
        open_time=start + timedelta(seconds=interval_s * i),
        open=o,
        high=h,
        low=low,
        close=c,
        volume=Decimal(str(v)),
    )


def series(closes, **kwargs) -> list[Candle]:
    """Série où chaque bougie ouvre à la clôture précédente."""
    out = []
    previous = Decimal(str(closes[0]))
    for i, close in enumerate(closes):
        out.append(candle(i, o=previous, c=close, **kwargs))
        previous = Decimal(str(close))
    return out
