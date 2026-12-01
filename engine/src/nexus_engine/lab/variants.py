"""Stratégies candidates. Chacune est fixée À L'AVANCE : on n'ajuste jamais un paramètre en
regardant la période qui sert à la juger (c'est ce qui fabrique les faux champions)."""

from __future__ import annotations

from collections.abc import Callable, Sequence
from dataclasses import dataclass
from decimal import Decimal

from nexus_engine.backtest.simulation import Strategy
from nexus_engine.backtest.strategies import DonchianBreakout, RsiReversion, SmaCrossover

CHAMPION_ID = "sma_20_50"  # la stratégie qui pilote réellement les portefeuilles fictifs


@dataclass(frozen=True)
class Variant:
    id: str
    label: str
    family: str  # sma, breakout, rsi
    params: dict[str, int]
    explanation: str
    build: Callable[[Sequence[Decimal]], Strategy]
    warmup: int  # bougies nécessaires avant le premier signal fiable


def _sma(fast: int, slow: int) -> Variant:
    return Variant(
        id=f"sma_{fast}_{slow}",
        label=f"Moyennes {fast}/{slow} h",
        family="sma",
        params={"fast": fast, "slow": slow},
        explanation=(
            f"Achète quand la moyenne des {fast} dernières heures passe au-dessus de celle des "
            f"{slow} dernières : le prix accélère. Vend au croisement inverse."
        ),
        build=lambda closes: SmaCrossover(closes, fast=fast, slow=slow),
        warmup=slow + 2,
    )


VARIANTS: tuple[Variant, ...] = (
    _sma(5, 20),
    _sma(10, 30),
    _sma(20, 50),
    _sma(24, 72),
    _sma(50, 150),
    Variant(
        id="breakout_24_12",
        label="Cassure 24/12 h",
        family="breakout",
        params={"entry": 24, "exit": 12},
        explanation=(
            "Achète quand le prix dépasse son plus haut des 24 dernières heures (il sort de sa "
            "plage). Vend s'il tombe sous son plus bas des 12 dernières."
        ),
        build=lambda closes: DonchianBreakout(closes, entry=24, exit_=12),
        warmup=26,
    ),
    Variant(
        id="breakout_72_24",
        label="Cassure 72/24 h",
        family="breakout",
        params={"entry": 72, "exit": 24},
        explanation=(
            "Même idée sur une plage plus longue : moins de signaux, mais plus significatifs."
        ),
        build=lambda closes: DonchianBreakout(closes, entry=72, exit_=24),
        warmup=74,
    ),
    Variant(
        id="rsi_14_30_70",
        label="RSI 14 (30/70)",
        family="rsi",
        params={"period": 14, "low": 30, "high": 70},
        explanation=(
            "Pari inverse : achète après une forte baisse (RSI qui remonte au-dessus de 30), "
            "vend quand le prix a beaucoup monté (RSI au-dessus de 70)."
        ),
        build=lambda closes: RsiReversion(closes, period=14, low=30, high=70),
        warmup=16,
    ),
)

BY_ID = {v.id: v for v in VARIANTS}
