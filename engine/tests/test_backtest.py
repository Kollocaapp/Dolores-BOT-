import math
from dataclasses import replace
from decimal import Decimal

import pytest

from factories import candle, series
from nexus_engine.backtest.report import data_hash, run_backtest
from nexus_engine.backtest.simulation import (
    BUY,
    HOLD,
    SELL,
    SimulationParams,
    buy_and_hold,
    simulate,
)
from nexus_engine.backtest.strategies import RandomStrategy, SmaCrossover

PARAMS = SimulationParams()  # 1000 €, frais 0,6 %, glissement 0,1 %, 20 %, stop 5 %
D = Decimal


class Scripted:
    """Stratégie de test : signaux imposés par index."""

    name = "scripted"

    def __init__(self, signals):
        self.signals = signals

    def signal(self, index, in_position):
        return self.signals.get(index, HOLD)


def test_order_executed_at_next_candle_open_with_fees_and_slippage():
    candles = [
        candle(0, o=100, c=100),
        candle(1, o=110, c=110),
        candle(2, o=120, c=120),
        candle(3, o=130, c=130),
    ]
    result = simulate(candles, Scripted({0: BUY, 2: SELL}), PARAMS)

    (trade,) = result.trades
    # Signal à la clôture de la bougie 0 -> achat à l'ouverture de la bougie 1, pas à 100.
    assert trade.entry_time == candles[1].open_time
    assert trade.entry_price == D("110") * D("1.001")
    assert trade.entry_fee == D("200") * D("0.006")
    # Signal à la clôture de la bougie 2 -> vente à l'ouverture de la bougie 3.
    assert trade.exit_time == candles[3].open_time
    assert trade.exit_price == D("130") * D("0.999")
    assert trade.exit_reason == "signal"

    quantity = (D("200") - D("1.2")) / D("110.11")
    proceeds = quantity * D("129.87")
    assert trade.quantity == quantity
    assert result.final_equity == D("800") + proceeds - proceeds * D("0.006")
    assert result.fees_paid == D("1.2") + proceeds * D("0.006")


def test_signal_on_last_candle_is_never_executed():
    candles = [candle(0, o=100), candle(1, o=100)]
    result = simulate(candles, Scripted({1: BUY}), PARAMS)
    assert result.trades == []
    assert result.final_equity == D("1000")


def test_stop_loss_exit_at_stop_price():
    candles = [
        candle(0, o=100),
        candle(1, o=100, c=100),
        candle(2, o=100, h=100, low=90, c=95),
        candle(3, o=95),
    ]
    result = simulate(candles, Scripted({0: BUY}), PARAMS)
    (trade,) = result.trades
    stop = D("100.1") * D("0.95")
    assert trade.stop_price == stop
    assert trade.exit_reason == "stop_loss"
    assert trade.exit_time == candles[2].open_time
    assert trade.exit_price == stop * D("0.999")


def test_stop_loss_gap_down_fills_at_open():
    candles = [candle(0, o=100), candle(1, o=100), candle(2, o=80, c=82), candle(3, o=82)]
    (trade,) = simulate(candles, Scripted({0: BUY}), PARAMS).trades
    assert trade.exit_price == D("80") * D("0.999")  # pas au prix du stop, jamais atteint


def test_open_position_liquidated_at_end_with_fees():
    candles = [candle(0, o=100), candle(1, o=100), candle(2, o=100, c=110)]
    result = simulate(candles, Scripted({0: BUY}), PARAMS)
    (trade,) = result.trades
    assert trade.exit_reason == "end_of_data"
    assert trade.exit_price == D("110") * D("0.999")


def test_buy_and_hold_reference():
    candles = series([100, 105, 110, 120])
    result = buy_and_hold(candles, PARAMS)
    quantity = (D("1000") - D("6")) / D("100.1")
    proceeds = quantity * (D("120") * D("0.999"))  # même ordre de calcul que le moteur
    assert result.final_equity == proceeds - proceeds * D("0.006")
    assert result.candles_in_position == 4


def test_sma_crossover_signals_never_use_future_data():
    closes = [D(str(100 + 10 * math.sin(i / 5))) for i in range(120)]
    reference = SmaCrossover(closes, fast=5, slow=20)
    altered = closes[:60] + [D("1")] * 60  # on change radicalement le futur
    changed = SmaCrossover(altered, fast=5, slow=20)
    for i in range(60):
        assert reference.signal(i, False) == changed.signal(i, False)


def test_sma_crossover_generates_buy_then_sell():
    closes = [D("100")] * 30 + [D("110")] * 10 + [D("90")] * 10
    strategy = SmaCrossover(closes, fast=3, slow=10)
    signals = [strategy.signal(i, False) for i in range(len(closes))]
    assert signals.index(BUY) == 30
    assert signals.index(SELL) == 40


def test_random_strategy_is_reproducible():
    a = RandomStrategy(seed=7, probability=D("0.3"))
    b = RandomStrategy(seed=7, probability=D("0.3"))
    assert [a.signal(i, i % 2 == 0) for i in range(200)] == [
        b.signal(i, i % 2 == 0) for i in range(200)
    ]


def wave(n=400):
    closes = [round(100 + 15 * math.sin(i / 12) + 5 * math.sin(i / 3), 2) for i in range(n)]
    return series(closes)


def test_backtest_is_reproducible_and_complete():
    candles = wave()
    first = run_backtest(candles, fast=10, slow=30, random_seeds=20)
    second = run_backtest(list(candles), fast=10, slow=30, random_seeds=20)
    assert first == second
    assert first["result_hash"] == second["result_hash"]
    assert first["candle_count"] == 400
    result = first["result"]
    assert set(result) == {"strategy", "buy_and_hold", "random", "verdict", "summary_fr"}
    assert result["strategy"]["trades"] > 0
    assert result["random"]["seeds"] == 20
    assert "buy & hold" in result["summary_fr"]
    assert "0.6 %" in result["summary_fr"]


def test_data_hash_changes_with_any_value_and_ignores_trailing_zeros():
    candles = wave(50)
    modified = [*candles[:-1], replace(candles[-1], volume=candles[-1].volume + D("0.00000001"))]
    assert data_hash(candles) != data_hash(modified)
    padded = [replace(c, close=D(f"{c.close:.8f}")) for c in candles]
    assert data_hash(candles) == data_hash(padded)


def test_backtest_requires_enough_candles():
    with pytest.raises(ValueError, match="bougies"):
        run_backtest(wave(30), fast=10, slow=30)


@pytest.mark.parametrize(
    "kwargs",
    [
        {"stop_loss_pct": D("0")},
        {"position_fraction": D("1.5")},
        {"fee_rate": D("-0.01")},
        {"initial_capital": D("0")},
    ],
)
def test_invalid_params_rejected(kwargs):
    with pytest.raises(ValueError):
        SimulationParams(**kwargs)


def test_mixed_or_unsorted_series_rejected():
    with pytest.raises(ValueError, match="série"):
        simulate([candle(0), candle(1, source="kraken")], Scripted({}), PARAMS)
    with pytest.raises(ValueError, match="triées"):
        simulate([candle(1), candle(0)], Scripted({}), PARAMS)
