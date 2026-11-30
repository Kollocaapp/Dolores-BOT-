"""Exécution d'un backtest complet et rapport reproductible.

Le rapport compare la stratégie à deux références (cahier, section 6) :
- buy & hold : tout le capital investi au début, vendu à la fin ;
- stratégie aléatoire : même taille de position, mêmes frais, même stop-loss et même
  fréquence d'entrée moyenne, sur plusieurs graines fixes.

data_hash identifie exactement les données ; result_hash identifie le résultat.
Relancer avec les mêmes données et les mêmes paramètres doit redonner le même result_hash.
"""

from __future__ import annotations

import decimal
import hashlib
import json
from collections.abc import Sequence
from decimal import Decimal
from typing import Any

from nexus_engine.backtest.simulation import (
    DECIMAL_CONTEXT,
    SimulationParams,
    SimulationResult,
    buy_and_hold,
    simulate,
)
from nexus_engine.backtest.strategies import RandomStrategy, SmaCrossover
from nexus_engine.market.models import Candle, canonical_decimal

CENT = Decimal("0.01")


def data_hash(candles: Sequence[Candle]) -> str:
    digest = hashlib.sha256()
    for c in candles:
        line = "|".join(
            [
                c.source,
                c.pair,
                str(c.interval_s),
                c.open_time.isoformat(),
                *(canonical_decimal(v) for v in (c.open, c.high, c.low, c.close, c.volume)),
            ]
        )
        digest.update(line.encode() + b"\n")
    return digest.hexdigest()


def result_hash(result: dict[str, Any]) -> str:
    payload = json.dumps(result, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(payload.encode()).hexdigest()


def _pct(part: Decimal, whole: Decimal) -> Decimal:
    return part / whole * 100


def _max_drawdown_pct(curve: Sequence[Decimal]) -> Decimal:
    peak = curve[0]
    worst = Decimal("0")
    for value in curve:
        peak = max(peak, value)
        if peak > 0:
            worst = max(worst, _pct(peak - value, peak))
    return worst


def metrics(sim: SimulationResult, params: SimulationParams) -> dict[str, Any]:
    with decimal.localcontext(DECIMAL_CONTEXT):
        closed = sim.trades
        wins = [t for t in closed if t.pnl is not None and t.pnl > 0]
        total_return = _pct(sim.final_equity - params.initial_capital, params.initial_capital)
        return {
            "final_equity": str(sim.final_equity.quantize(CENT)),
            "total_return_pct": str(total_return.quantize(CENT)),
            "max_drawdown_pct": str(_max_drawdown_pct(sim.equity_curve).quantize(CENT)),
            "trades": len(closed),
            "winning_trades": len(wins),
            "win_rate_pct": (
                str(_pct(Decimal(len(wins)), Decimal(len(closed))).quantize(CENT))
                if closed
                else None
            ),
            "stop_loss_exits": sum(1 for t in closed if t.exit_reason == "stop_loss"),
            "fees_paid": str(sim.fees_paid.quantize(CENT)),
            "exposure_pct": str(
                _pct(Decimal(sim.candles_in_position), Decimal(sim.candle_count)).quantize(CENT)
            ),
        }


def _percentile(sorted_values: Sequence[Decimal], pct: int) -> Decimal:
    """Percentile par rang le plus proche : déterministe, sans interpolation."""
    rank = max(1, -(-pct * len(sorted_values) // 100))
    return sorted_values[rank - 1]


def run_backtest(
    candles: Sequence[Candle],
    *,
    fast: int = 20,
    slow: int = 50,
    params: SimulationParams | None = None,
    random_seeds: int = 100,
) -> dict[str, Any]:
    params = params or SimulationParams()
    if len(candles) <= slow + 1:
        raise ValueError(f"il faut plus de {slow + 1} bougies (reçu : {len(candles)})")
    if random_seeds < 1:
        raise ValueError("il faut au moins une graine aléatoire")

    first, last = candles[0], candles[-1]
    strategy = SmaCrossover([c.close for c in candles], fast=fast, slow=slow)
    strat_sim = simulate(candles, strategy, params)
    bh_sim = buy_and_hold(candles, params)

    with decimal.localcontext(DECIMAL_CONTEXT):
        # Même fréquence d'entrée moyenne que la stratégie testée (au moins une chance).
        probability = Decimal(max(len(strat_sim.trades), 1)) / Decimal(len(candles))
        random_returns = sorted(
            _pct(
                simulate(candles, RandomStrategy(seed, probability), params).final_equity
                - params.initial_capital,
                params.initial_capital,
            )
            for seed in range(random_seeds)
        )
        strat_return = _pct(strat_sim.final_equity - params.initial_capital, params.initial_capital)
        bh_return = _pct(bh_sim.final_equity - params.initial_capital, params.initial_capital)
        beaten = sum(1 for r in random_returns if strat_return > r)
        median = _percentile(random_returns, 50)

        random_summary = {
            "seeds": random_seeds,
            "entry_probability": str(probability.quantize(Decimal("0.000001"))),
            "return_pct_p5": str(_percentile(random_returns, 5).quantize(CENT)),
            "return_pct_median": str(median.quantize(CENT)),
            "return_pct_p95": str(_percentile(random_returns, 95).quantize(CENT)),
            "return_pct_mean": str(
                (sum(random_returns, Decimal("0")) / len(random_returns)).quantize(CENT)
            ),
            "strategy_beats_pct": str(_pct(Decimal(beaten), Decimal(random_seeds)).quantize(CENT)),
        }

        result = {
            "strategy": metrics(strat_sim, params),
            "buy_and_hold": metrics(bh_sim, params),
            "random": random_summary,
            "verdict": {
                "beats_buy_and_hold": strat_return > bh_return,
                "beats_random_median": strat_return > median,
            },
            "summary_fr": _summary(
                strategy, strat_return, bh_return, median, beaten, random_seeds, params
            ),
        }

    return {
        "strategy": strategy.name,
        "pair": first.pair,
        "source": first.source,
        "interval_s": first.interval_s,
        "period_start": first.open_time.isoformat(),
        "period_end": last.close_time.isoformat(),
        "candle_count": len(candles),
        "params": {
            **params.as_dict(),
            "fast": fast,
            "slow": slow,
            "random_seeds": random_seeds,
        },
        "data_hash": data_hash(candles),
        "result": result,
        "result_hash": result_hash(result),
    }


def _summary(
    strategy: SmaCrossover,
    strat_return: Decimal,
    bh_return: Decimal,
    median: Decimal,
    beaten: int,
    seeds: int,
    params: SimulationParams,
) -> str:
    exposure = (params.position_fraction * 100).quantize(Decimal("1"))
    return (
        f"{strategy.explain()} Résultat : {strat_return.quantize(CENT)} % "
        f"contre {bh_return.quantize(CENT)} % en buy & hold et "
        f"{median.quantize(CENT)} % pour la médiane des stratégies aléatoires "
        f"(stratégie meilleure dans {beaten} cas sur {seeds}). "
        f"Frais de {canonical_decimal(params.fee_rate * 100)} % par ordre et glissement de "
        f"{canonical_decimal(params.slippage_rate * 100)} % "
        f"inclus. La stratégie n'engage que {exposure} % du capital par position, "
        "le buy & hold en engage 100 % : comparer aussi les pertes maximales. "
        "Résultat simulé : aucune garantie sur l'avenir."
    )
