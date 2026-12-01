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


class DonchianBreakout:
    """Cassure de plage : achat si la clôture dépasse le plus haut des `entry` heures précédentes,
    vente si elle passe sous le plus bas des `exit_` heures précédentes."""

    name = "donchian_breakout"

    def __init__(self, closes: Sequence[Decimal], entry: int = 24, exit_: int = 12) -> None:
        if not 2 <= exit_ <= entry:
            raise ValueError("il faut 2 <= exit_ <= entry")
        self.closes, self.entry, self.exit_ = list(closes), entry, exit_

    def signal(self, index: int, in_position: bool) -> str:
        if index < self.entry:
            return HOLD
        close = self.closes[index]
        if not in_position and close > max(self.closes[index - self.entry : index]):
            return BUY
        if in_position and close < min(self.closes[index - self.exit_ : index]):
            return SELL
        return HOLD


class RsiReversion:
    """Retour à la moyenne : achat quand l'indice de force relative (RSI) remonte au-dessus de
    `low` après une survente, vente quand il dépasse `high`."""

    name = "rsi_reversion"

    def __init__(
        self, closes: Sequence[Decimal], period: int = 14, low: int = 30, high: int = 70
    ) -> None:
        if period < 2 or not 0 < low < high < 100:
            raise ValueError("paramètres RSI invalides")
        self.low, self.high = Decimal(low), Decimal(high)
        self.rsi = _rsi(closes, period)

    def signal(self, index: int, in_position: bool) -> str:
        now, before = self.rsi[index], self.rsi[index - 1] if index else None
        if now is None or before is None:
            return HOLD
        if not in_position and before < self.low <= now:
            return BUY
        if in_position and now >= self.high:
            return SELL
        return HOLD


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


def _rsi(values: Sequence[Decimal], period: int) -> list[Decimal | None]:
    """RSI de Wilder, en Decimal : mêmes données, même résultat."""
    out: list[Decimal | None] = [None] * len(values)
    if len(values) <= period:
        return out
    with decimal.localcontext(DECIMAL_CONTEXT):
        gains = losses = Decimal("0")
        for i in range(1, period + 1):
            change = values[i] - values[i - 1]
            gains += max(change, Decimal("0"))
            losses += max(-change, Decimal("0"))
        avg_gain, avg_loss = gains / period, losses / period
        out[period] = _rsi_value(avg_gain, avg_loss)
        for i in range(period + 1, len(values)):
            change = values[i] - values[i - 1]
            avg_gain = (avg_gain * (period - 1) + max(change, Decimal("0"))) / period
            avg_loss = (avg_loss * (period - 1) + max(-change, Decimal("0"))) / period
            out[i] = _rsi_value(avg_gain, avg_loss)
    return out


def _rsi_value(avg_gain: Decimal, avg_loss: Decimal) -> Decimal:
    if avg_loss == 0:
        return Decimal("100")
    return 100 - 100 / (1 + avg_gain / avg_loss)
