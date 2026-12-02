"""Évaluation des stratégies candidates.

Méthode (aucun paramètre n'est ajusté après coup) :
- période d'apprentissage : les 90 jours qui précèdent les 90 derniers ;
- période jamais vue (« hors échantillon ») : les 90 derniers jours, en 3 tranches de 30 jours ;
- essai en avant : depuis le démarrage du laboratoire, sur des données qui n'existaient pas encore.
Un signal n'utilise jamais que le passé ; l'exécution se fait à l'ouverture de la bougie suivante,
avec frais et glissement, comme dans le backtest.
"""

from __future__ import annotations

import decimal
from collections.abc import Sequence
from dataclasses import dataclass, field, replace
from datetime import datetime
from decimal import Decimal
from typing import Any

from nexus_engine.backtest.report import metrics
from nexus_engine.backtest.simulation import (
    DECIMAL_CONTEXT,
    SimulationParams,
    SimulationResult,
    buy_and_hold,
    simulate,
)
from nexus_engine.backtest.strategies import RandomStrategy
from nexus_engine.lab.variants import CHAMPION_ID, VARIANTS, Variant
from nexus_engine.market.models import Candle

HOURS_PER_DAY = 24
FOLD_DAYS = 30
FOLDS = 3
WINDOW_DAYS = 2 * FOLDS * FOLD_DAYS  # 180
MIN_FORWARD_DAYS = 14
CURVE_POINTS = 60
RANDOM_SEEDS = 100  # assez de tirages pour dire si un résultat dépasse la chance
SIGNIFICANCE_PCT = 90  # il faut battre au moins 90 % des tirages au hasard
REGIME_THRESHOLD_PCT = 5.0  # au-delà de ±5 % sur 30 jours : marché en hausse ou en baisse


@dataclass
class VariantResult:
    variant: str
    label: str
    family: str
    explanation: str
    params: dict[str, Any]
    is_champion: bool
    window_days: int = WINDOW_DAYS
    in_sample_pct: float | None = None
    out_of_sample_pct: float | None = None
    fold_pcts: list[float] = field(default_factory=list)
    forward_pct: float | None = None
    forward_days: float | None = None
    drawdown_pct: float | None = None
    trades: int = 0
    fees: float = 0.0
    win_rate_pct: float | None = None
    score: float | None = None
    curve: list[float] = field(default_factory=list)
    random_beaten_pct: float | None = None  # part des tirages au hasard battus (période jamais vue)
    cost_stress_pct: float | None = None  # rendement par 30 j avec frais et glissement doublés
    regimes: list[dict[str, Any]] = field(default_factory=list)


def _segment_return(
    candles: Sequence[Candle], variant: Variant, params: SimulationParams, a: int, b: int
) -> tuple[SimulationResult, float]:
    """Simule sur [a, b) avec les bougies qui précèdent a comme simple chauffe d'indicateurs."""
    start = max(0, a - variant.warmup)
    segment = candles[start:b]
    strategy = variant.build([c.close for c in segment])
    sim = simulate(segment, strategy, params, trade_from=a - start)
    pct = (sim.final_equity - params.initial_capital) / params.initial_capital * 100
    return sim, float(pct)


def _downsample(values: Sequence[float], points: int = CURVE_POINTS) -> list[float]:
    if len(values) <= points:
        return [round(v, 3) for v in values]
    step = (len(values) - 1) / (points - 1)
    return [round(values[round(i * step)], 3) for i in range(points)]


def _curve_pct(sim: SimulationResult, params: SimulationParams) -> list[float]:
    base = params.initial_capital
    return [float((e - base) / base * 100) for e in sim.equity_curve]


def _pct(sim: SimulationResult, params: SimulationParams) -> float:
    return float((sim.final_equity - params.initial_capital) / params.initial_capital * 100)


def _random_returns(
    segment: Sequence[Candle], params: SimulationParams, trades: int
) -> list[float]:
    """Rendements (en %) de RANDOM_SEEDS stratégies au hasard, au même rythme que le champion."""
    with decimal.localcontext(DECIMAL_CONTEXT):
        probability = Decimal(max(trades, 1)) / Decimal(len(segment))
        return sorted(
            _pct(simulate(segment, RandomStrategy(seed, probability), params), params)
            for seed in range(RANDOM_SEEDS)
        )


def regime(market_pct: float) -> str:
    """Type de marché d'une tranche de 30 jours, selon la variation du prix."""
    if market_pct > REGIME_THRESHOLD_PCT:
        return "hausse"
    if market_pct < -REGIME_THRESHOLD_PCT:
        return "baisse"
    return "plat"


def evaluate_pair(
    candles: Sequence[Candle],
    params: SimulationParams,
    *,
    lab_start: datetime,
    variants: Sequence[Variant] = VARIANTS,
) -> list[VariantResult]:
    """Évalue toutes les variantes sur une paire. Lève ValueError si l'historique est trop court."""
    fold = FOLD_DAYS * HOURS_PER_DAY
    needed = WINDOW_DAYS * HOURS_PER_DAY
    if len(candles) < needed:
        raise ValueError(f"historique horaire insuffisant : {len(candles)} / {needed} bougies")
    n = len(candles)
    test_start = n - FOLDS * fold
    train_start = test_start - FOLDS * fold
    forward_idx = next((i for i, c in enumerate(candles) if c.open_time >= lab_start), n)
    forward_hours = n - forward_idx
    stressed = replace(params, fee_rate=params.fee_rate * 2, slippage_rate=params.slippage_rate * 2)

    # Référence « hasard » : au rythme du champion, sur toute la période jamais vue.
    champion = next((v for v in variants if v.id == CHAMPION_ID), None)
    champion_trades = 1
    if champion is not None:
        champion_trades = len(_segment_return(candles, champion, params, test_start, n)[0].trades)
    randoms = _random_returns(candles[test_start:], params, champion_trades)

    # Type de marché de chaque tranche jamais vue (hausse, baisse, plat).
    markets = []
    for k in range(FOLDS):
        seg = candles[test_start + k * fold : test_start + (k + 1) * fold]
        markets.append(float((seg[-1].close / seg[0].open - 1) * 100))

    results: list[VariantResult] = []
    for v in variants:
        train = [
            _segment_return(
                candles, v, params, train_start + k * fold, train_start + (k + 1) * fold
            )[1]
            for k in range(FOLDS)
        ]
        folds = [
            _segment_return(candles, v, params, test_start + k * fold, test_start + (k + 1) * fold)[
                1
            ]
            for k in range(FOLDS)
        ]
        folds_stressed = [
            _segment_return(
                candles, v, stressed, test_start + k * fold, test_start + (k + 1) * fold
            )[1]
            for k in range(FOLDS)
        ]
        oos_sim, oos_total = _segment_return(candles, v, params, test_start, n)
        with decimal.localcontext(DECIMAL_CONTEXT):
            m = metrics(oos_sim, params)
        forward_pct = None
        if forward_hours >= HOURS_PER_DAY:
            forward_pct = _segment_return(candles, v, params, forward_idx, n)[1]
        oos_mean = sum(folds) / FOLDS
        drawdown = float(m["max_drawdown_pct"])
        beaten = sum(1 for r in randoms if r < oos_total) / len(randoms) * 100
        results.append(
            VariantResult(
                variant=v.id,
                label=v.label,
                family=v.family,
                explanation=v.explanation,
                params=v.params,
                is_champion=v.id == CHAMPION_ID,
                in_sample_pct=round(sum(train) / FOLDS, 3),
                out_of_sample_pct=round(oos_mean, 3),
                fold_pcts=[round(f, 3) for f in folds],
                forward_pct=None if forward_pct is None else round(forward_pct, 3),
                forward_days=round(forward_hours / HOURS_PER_DAY, 2),
                drawdown_pct=drawdown,
                trades=int(m["trades"]),
                fees=float(m["fees_paid"]),
                win_rate_pct=None if m["win_rate_pct"] is None else float(m["win_rate_pct"]),
                score=round(oos_mean - drawdown / 2, 3),
                curve=_downsample(_curve_pct(oos_sim, params)),
                random_beaten_pct=round(beaten, 1),
                cost_stress_pct=round(sum(folds_stressed) / FOLDS, 3),
                regimes=[
                    {
                        "regime": regime(market),
                        "market_pct": round(market, 2),
                        "strategy_pct": round(result, 3),
                    }
                    for market, result in zip(markets, folds, strict=True)
                ],
            )
        )

    results.extend(_references(candles, params, test_start, randoms))
    return results


def _references(
    candles: Sequence[Candle],
    params: SimulationParams,
    test_start: int,
    randoms: Sequence[float],
) -> list[VariantResult]:
    segment = candles[test_start:]
    bh = buy_and_hold(segment, params)
    with decimal.localcontext(DECIMAL_CONTEXT):
        bh_m = metrics(bh, params)
    per30 = FOLDS
    return [
        VariantResult(
            variant="buy_and_hold",
            label="Acheter et garder",
            family="reference",
            explanation=(
                "Référence : tout le capital investi au début de la période, sans jamais vendre."
            ),
            params={},
            is_champion=False,
            out_of_sample_pct=round(float(bh_m["total_return_pct"]) / per30, 3),
            drawdown_pct=float(bh_m["max_drawdown_pct"]),
            trades=1,
            curve=_downsample(_curve_pct(bh, params)),
        ),
        VariantResult(
            variant="random_median",
            label="Hasard (médiane)",
            family="reference",
            explanation=(
                f"Référence : {RANDOM_SEEDS} séries d'achats et de ventes tirés au hasard, au "
                "même rythme que le champion. Une stratégie qui ne bat pas le hasard n'a "
                "rien appris."
            ),
            params={"seeds": RANDOM_SEEDS},
            is_champion=False,
            out_of_sample_pct=round(randoms[len(randoms) // 2] / per30, 3),
        ),
    ]


def verdict(
    pair: str, rows: Sequence[VariantResult], *, forward_days: float
) -> tuple[str, dict[str, Any]]:
    """Verdict de l'agent Learning. Une promotion n'est JAMAIS appliquée automatiquement."""
    candidates = [r for r in rows if r.family != "reference" and r.score is not None]
    best = max(candidates, key=lambda r: r.score or 0.0)
    champion = next(r for r in candidates if r.is_champion)
    beats_all_folds = all(b > c for b, c in zip(best.fold_pcts, champion.fold_pcts, strict=True))
    beats_random = (best.random_beaten_pct or 0) >= SIGNIFICANCE_PCT
    forward_ok = (
        forward_days >= MIN_FORWARD_DAYS
        and best.forward_pct is not None
        and champion.forward_pct is not None
        and best.forward_pct >= champion.forward_pct
    )
    promotion = best.variant != champion.variant and beats_all_folds and beats_random and forward_ok
    gap = (best.in_sample_pct or 0) - (best.out_of_sample_pct or 0)
    if best.variant == champion.variant:
        text = (
            f"{pair} : le champion actuel ({champion.label}) reste le meilleur sur la période "
            "jamais vue. Rien à changer."
        )
    elif promotion:
        text = (
            f"{pair} : « {best.label} » fait mieux que le champion dans les 3 tranches testées, "
            f"bat le hasard et tient depuis {forward_days:.0f} jours en essai réel. "
            "Candidat à une promotion : décision humaine requise."
        )
    else:
        missing = []
        if not beats_all_folds:
            missing.append("ne bat pas le champion sur chaque tranche")
        if not beats_random:
            missing.append(
                f"ne bat pas assez le hasard ({best.random_beaten_pct or 0:.0f} % des tirages "
                f"battus, il en faut {SIGNIFICANCE_PCT} %)"
            )
        if not forward_ok:
            missing.append(
                f"essai en avant insuffisant ({forward_days:.0f} j sur {MIN_FORWARD_DAYS})"
            )
        text = (
            f"{pair} : « {best.label} » est en tête sur la période jamais vue, mais "
            + ", ".join(missing)
            + ". Aucune promotion."
        )
    payload = {
        "pair": pair,
        "best": best.variant,
        "champion": champion.variant,
        "promotion_candidate": promotion,
        "overfit_gap_pct": round(gap, 3),
        "forward_days": forward_days,
        "verdict_fr": text,
    }
    return text, payload
