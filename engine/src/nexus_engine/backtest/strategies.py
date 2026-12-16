"""Stratégies simples pour la phase 1. Elles ne produisent que des signaux."""

from __future__ import annotations

import decimal
import random
from collections.abc import Sequence
from decimal import Decimal

from nexus_engine.backtest.simulation import BUY, DECIMAL_CONTEXT, HOLD, SELL, Strategy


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


class Momentum:
    """Momentum de série temporelle : en position tant que la clôture est au-dessus de celle
    d'il y a `lookback` heures (rendement positif), hors position sinon."""

    name = "momentum"

    def __init__(self, closes: Sequence[Decimal], lookback: int = 720) -> None:
        if lookback < 2:
            raise ValueError("lookback >= 2")
        self.closes, self.lookback = list(closes), lookback

    def signal(self, index: int, in_position: bool) -> str:
        if index < self.lookback:
            return HOLD
        rising = self.closes[index] > self.closes[index - self.lookback]
        if rising and not in_position:
            return BUY
        if not rising and in_position:
            return SELL
        return HOLD


class PriceAboveSma:
    """Filtre de régime : en position tant que la clôture est au-dessus de sa moyenne de
    `period` heures, hors position sinon."""

    name = "price_above_sma"

    def __init__(self, closes: Sequence[Decimal], period: int = 1440) -> None:
        if period < 2:
            raise ValueError("period >= 2")
        self.closes, self.period = list(closes), period
        self.avg = _sma(closes, period)

    def signal(self, index: int, in_position: bool) -> str:
        avg = self.avg[index]
        if avg is None:
            return HOLD
        above = self.closes[index] > avg
        if above and not in_position:
            return BUY
        if not above and in_position:
            return SELL
        return HOLD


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


class MacdCrossover:
    """MACD (Appel, années 1970) : écart entre deux moyennes exponentielles, comparé à sa propre
    moyenne (ligne de signal). Achat quand le MACD passe au-dessus de sa ligne de signal, vente
    quand il repasse en dessous. Les périodes classiques sont 12, 26 et 9."""

    name = "macd_crossover"

    def __init__(
        self, closes: Sequence[Decimal], fast: int = 12, slow: int = 26, signal: int = 9
    ) -> None:
        if not 1 <= fast < slow or signal < 1:
            raise ValueError("il faut 1 <= fast < slow et signal >= 1")
        self.warmup = slow + signal
        fast_ema, slow_ema = _ema(closes, fast), _ema(closes, slow)
        with decimal.localcontext(DECIMAL_CONTEXT):
            self.macd = [f - s for f, s in zip(fast_ema, slow_ema, strict=True)]
        self.signal_line = _ema(self.macd, signal)

    def signal(self, index: int, in_position: bool) -> str:
        if index < self.warmup:
            return HOLD
        now, before = self.macd[index] - self.signal_line[index], None
        before = self.macd[index - 1] - self.signal_line[index - 1]
        if before <= 0 < now:
            return BUY
        if before >= 0 > now:
            return SELL
        return HOLD


class BollingerReversion:
    """Bandes de Bollinger (années 1980) : retour à la moyenne. Achat quand la clôture passe sous
    la bande basse (moyenne moins `width` écarts-types), vente quand elle revient à la moyenne."""

    name = "bollinger_reversion"

    def __init__(self, closes: Sequence[Decimal], period: int = 20, width: int = 2) -> None:
        if period < 2 or width < 1:
            raise ValueError("période >= 2 et largeur >= 1")
        self.period = period
        self.closes = list(closes)
        self.mean: list[Decimal | None] = _sma(closes, period)
        self.lower: list[Decimal | None] = [None] * len(closes)
        with decimal.localcontext(DECIMAL_CONTEXT):
            for i, mean in enumerate(self.mean):
                if mean is None:
                    continue
                window = self.closes[i - period + 1 : i + 1]
                variance = sum(((c - mean) ** 2 for c in window), Decimal("0")) / period
                self.lower[i] = mean - width * variance.sqrt()

    def signal(self, index: int, in_position: bool) -> str:
        mean, lower = self.mean[index], self.lower[index]
        if mean is None or lower is None:
            return HOLD
        close = self.closes[index]
        if not in_position and close < lower:
            return BUY
        if in_position and close >= mean:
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


def _ema(values: Sequence[Decimal], period: int) -> list[Decimal]:
    """Moyenne exponentielle (amorcée par la première valeur : les premières valeurs sont peu
    fiables, d'où la période de chauffe imposée aux stratégies qui l'utilisent)."""
    out: list[Decimal] = []
    with decimal.localcontext(DECIMAL_CONTEXT):
        alpha = Decimal(2) / (period + 1)
        for value in values:
            out.append(value if not out else out[-1] + alpha * (value - out[-1]))
    return out


class TrendFilteredSma:
    """Croisement 20/50 filtré par la tendance de fond : un achat n'est pris que si le prix est
    au-dessus de sa moyenne longue (`trend` heures). Évite d'acheter dans un marché qui baisse."""

    name = "sma_trend_filter"

    def __init__(
        self, closes: Sequence[Decimal], fast: int = 20, slow: int = 50, trend: int = 200
    ) -> None:
        if not slow < trend:
            raise ValueError("il faut slow < trend")
        self.closes = list(closes)
        self.base = SmaCrossover(closes, fast=fast, slow=slow)
        self.trend = _sma(closes, trend)

    def signal(self, index: int, in_position: bool) -> str:
        decision = self.base.signal(index, in_position)
        if decision == BUY:
            trend = self.trend[index]
            if trend is None or self.closes[index] <= trend:
                return HOLD
        return decision


class ConfirmedSma:
    """20/50 + filtre de tendance, avec achat confirmé. Au moment exact d'un croisement l'écart
    entre les moyennes est presque nul : c'est du bruit, et l'aller-retour coûte déjà environ
    1,4 % de frais. On n'achète donc que si, dans les `window` heures qui suivent un croisement
    haussier, l'écart atteint `min_gap_pct` % (et que le prix reste au-dessus de la tendance).
    La vente reste le croisement inverse."""

    name = "sma_confirmed"

    def __init__(
        self,
        closes: Sequence[Decimal],
        fast: int = 20,
        slow: int = 50,
        trend: int = 200,
        min_gap_pct: Decimal = Decimal("0.25"),
        window: int = 24,
    ) -> None:
        self.base = TrendFilteredSma(closes, fast=fast, slow=slow, trend=trend)
        self.sma = self.base.base
        self.closes = list(closes)
        self.min_gap_pct = min_gap_pct
        self.window = window

    def signal(self, index: int, in_position: bool) -> str:
        if in_position:
            return SELL if self.sma.signal(index, True) == SELL else HOLD
        fast_now, slow_now = self.sma.fast[index], self.sma.slow[index]
        trend_now = self.base.trend[index]
        if fast_now is None or slow_now is None or trend_now is None:
            return HOLD
        if fast_now <= slow_now or self.closes[index] <= trend_now:
            return HOLD
        with decimal.localcontext(DECIMAL_CONTEXT):
            gap = (fast_now - slow_now) / slow_now * 100
        if gap < self.min_gap_pct:
            return HOLD
        start = max(self.sma.slow_period, index - self.window)
        crossed = any(self.sma.signal(j, False) == BUY for j in range(start, index + 1))
        return BUY if crossed else HOLD


class VolatilitySized:
    """Même signal que la stratégie de base, mais la taille de position diminue quand le marché
    est agité : 20 % du capital au plus, réduit selon la volatilité récente (jamais augmenté)."""

    def __init__(
        self,
        base: Strategy,
        closes: Sequence[Decimal],
        fraction: Decimal = Decimal("0.20"),
        target: Decimal = Decimal("0.006"),
        window: int = 72,
        floor: Decimal = Decimal("0.05"),
    ) -> None:
        self.base, self.fraction, self.target, self.floor = base, fraction, target, floor
        self.name = f"{base.name}_vol"
        self.vol = _volatility(closes, window)

    def signal(self, index: int, in_position: bool) -> str:
        return self.base.signal(index, in_position)

    def position_fraction(self, index: int) -> Decimal:
        vol = self.vol[index]
        if vol is None or vol == 0:
            return self.fraction
        with decimal.localcontext(DECIMAL_CONTEXT):
            return max(self.floor, self.fraction * min(Decimal("1"), self.target / vol))


class VolatilityStop:
    """Même signal que la stratégie de base, mais le stop-loss s'adapte à l'agitation du marché :
    `mult` fois la variation horaire moyenne récente, borné entre 2 % et 10 % (approximation de
    l'ATR à partir des clôtures)."""

    def __init__(
        self,
        base: Strategy,
        closes: Sequence[Decimal],
        mult: int = 3,
        window: int = 14,
        low: Decimal = Decimal("0.02"),
        high: Decimal = Decimal("0.10"),
    ) -> None:
        self.base, self.low, self.high = base, low, high
        self.name = f"{base.name}_stop"
        self.range: list[Decimal | None] = [None] * len(closes)
        with decimal.localcontext(DECIMAL_CONTEXT):
            for i in range(window, len(closes)):
                moves = [abs(closes[j] / closes[j - 1] - 1) for j in range(i - window + 1, i + 1)]
                self.range[i] = mult * sum(moves, Decimal("0")) / window

    def signal(self, index: int, in_position: bool) -> str:
        return self.base.signal(index, in_position)

    def stop_pct(self, index: int) -> Decimal:
        value = self.range[index]
        if value is None:
            return Decimal("0.05")
        return min(self.high, max(self.low, value))


def _volatility(values: Sequence[Decimal], window: int) -> list[Decimal | None]:
    """Écart-type des variations horaires sur `window` heures."""
    out: list[Decimal | None] = [None] * len(values)
    with decimal.localcontext(DECIMAL_CONTEXT):
        for i in range(window, len(values)):
            moves = [values[j] / values[j - 1] - 1 for j in range(i - window + 1, i + 1)]
            mean = sum(moves, Decimal("0")) / window
            variance = sum(((m - mean) ** 2 for m in moves), Decimal("0")) / window
            out[i] = variance.sqrt()
    return out


class TrendEnsemble:
    """Ensemble de tendances sur plusieurs durées (« time-series momentum » à horizons multiples,
    méthode la mieux étayée par les études sur la crypto). Chaque horizon vote : prix au-dessus de
    sa moyenne sur cet horizon. Achat si au moins `enter` votes sur `len(lookbacks)` sont
    haussiers, vente si moins de `exit_` le sont. La taille de position suit la part de votes."""

    name = "trend_ensemble"

    def __init__(
        self,
        closes: Sequence[Decimal],
        lookbacks: Sequence[int] = (24, 48, 96, 168, 336),
        enter: int = 3,
        exit_: int = 2,
        fraction: Decimal = Decimal("0.20"),
    ) -> None:
        if not 1 <= exit_ <= enter <= len(lookbacks):
            raise ValueError("il faut 1 <= exit_ <= enter <= nombre d'horizons")
        self.closes = list(closes)
        self.enter, self.exit_, self.fraction = enter, exit_, fraction
        self.n = len(lookbacks)
        self.means = [_sma(closes, lb) for lb in lookbacks]

    def votes(self, index: int) -> int | None:
        total = 0
        for mean in self.means:
            m = mean[index]
            if m is None:
                return None
            total += 1 if self.closes[index] > m else 0
        return total

    def signal(self, index: int, in_position: bool) -> str:
        v = self.votes(index)
        if v is None:
            return HOLD
        if not in_position and v >= self.enter:
            return BUY
        if in_position and v < self.exit_:
            return SELL
        return HOLD

    def position_fraction(self, index: int) -> Decimal:
        v = self.votes(index) or 0
        return self.fraction * Decimal(v) / Decimal(self.n)


class ChandelierExit:
    """Sortie « chandelier » : la stratégie de base décide des achats ; la position est vendue si
    le prix retombe sous le plus haut atteint depuis l'achat moins `mult` fois la variation horaire
    moyenne (approximation de l'ATR). Le stop suit le prix à la hausse, jamais à la baisse."""

    def __init__(
        self, base: Strategy, closes: Sequence[Decimal], mult: int = 3, window: int = 24
    ) -> None:
        self.base, self.closes, self.mult = base, list(closes), Decimal(mult)
        self.name = f"{base.name}_chandelier"
        self.range: list[Decimal | None] = [None] * len(closes)
        with decimal.localcontext(DECIMAL_CONTEXT):
            for i in range(window, len(closes)):
                moves = [abs(closes[j] - closes[j - 1]) for j in range(i - window + 1, i + 1)]
                self.range[i] = sum(moves, Decimal("0")) / window
        self._peak: Decimal | None = None

    def signal(self, index: int, in_position: bool) -> str:
        close = self.closes[index]
        if not in_position:
            self._peak = None
            return self.base.signal(index, in_position)
        self._peak = close if self._peak is None else max(self._peak, close)
        atr = self.range[index]
        if atr is not None and close < self._peak - self.mult * atr:
            return SELL
        return self.base.signal(index, in_position)

    def position_fraction(self, index: int) -> Decimal:
        sizing = getattr(self.base, "position_fraction", None)
        return sizing(index) if sizing else Decimal("0.20")
