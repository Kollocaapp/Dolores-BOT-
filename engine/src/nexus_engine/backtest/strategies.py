"""Stratégies simples pour la phase 1. Elles ne produisent que des signaux."""

from __future__ import annotations

import decimal
import random
from collections.abc import Sequence
from decimal import Decimal

from nexus_engine.backtest.simulation import BUY, DECIMAL_CONTEXT, HOLD, SELL


class SmaCrossover:
    """Croisement de moyennes mobiles simples sur les clôtures.

    Achat quand la moyenne courte passe au-dessus de la longue, vente quand elle repasse
    en dessous. Le signal de la bougie i n'utilise que les clôtures 0..i.
    """

    name = "sma_crossover"

    def __init__(self, closes: Sequence[Decimal], fast: int = 20, slow: int = 50) -> None:
        if not 1 <= fast < slow:
            raise ValueError("il faut 1 <= fast < slow")
        self.fast_period = fast
        self.slow_period = slow
        self.fast = _sma(closes, fast)
        self.slow = _sma(closes, slow)

    def signal(self, index: int, in_position: bool) -> str:
        if index < self.slow_period:  # il faut deux valeurs de la moyenne longue
            return HOLD
        fast_now, slow_now = self.fast[index], self.slow[index]
        fast_prev, slow_prev = self.fast[index - 1], self.slow[index - 1]
        if fast_prev is None or slow_prev is None or fast_now is None or slow_now is None:
            return HOLD
        if fast_now > slow_now and fast_prev <= slow_prev:
            return BUY
        if fast_now < slow_now and fast_prev >= slow_prev:
            return SELL
        return HOLD

    def explain(self) -> str:
        return (
            f"Achat quand la moyenne des {self.fast_period} dernières clôtures passe au-dessus "
            f"de celle des {self.slow_period} dernières ; vente au croisement inverse."
        )


class RandomStrategy:
    """Référence aléatoire, reproductible grâce à une graine fixe."""

    name = "random"

    def __init__(self, seed: int, probability: Decimal) -> None:
        if not Decimal("0") < probability <= 1:
            raise ValueError("la probabilité doit être entre 0 (exclu) et 1")
        self._rng = random.Random(seed)  # noqa: S311 (référence statistique, pas de sécurité)
        self._threshold = float(probability)

    def signal(self, index: int, in_position: bool) -> str:
        if self._rng.random() < self._threshold:
            return SELL if in_position else BUY
        return HOLD


def _sma(values: Sequence[Decimal], period: int) -> list[Decimal | None]:
    out: list[Decimal | None] = [None] * len(values)
    with decimal.localcontext(DECIMAL_CONTEXT):
        total = Decimal("0")
        for i, value in enumerate(values):
            total += value
            if i >= period:
                total -= values[i - period]
            if i >= period - 1:
                out[i] = total / period
    return out
