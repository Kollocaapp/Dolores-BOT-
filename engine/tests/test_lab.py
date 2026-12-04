import math
from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest

from factories import T0, candle
from nexus_engine.backtest.simulation import HOLD, SimulationParams, simulate
from nexus_engine.backtest.strategies import DonchianBreakout, RsiReversion
from nexus_engine.lab.cycle import LabCycle
from nexus_engine.lab.runner import FOLDS, evaluate_pair, verdict
from nexus_engine.lab.variants import CHAMPION_ID, VARIANTS
from nexus_engine.portfolio.model import AgentMessage

PARAMS = SimulationParams()
HOURS = 180 * 24 + 10


def wave(n: int = HOURS) -> list:
    """Marché synthétique : tendance lente + oscillations, déterministe."""
    out = []
    for i in range(n):
        price = 100 + i * 0.01 + 8 * math.sin(i / 20) + 3 * math.sin(i / 5)
        out.append(candle(i, o=f"{price:.4f}"))
    return out


def test_signaux_donchian_et_rsi_sans_anticipation():
    closes = [Decimal(str(100 + (i % 7))) for i in range(60)]
    d = DonchianBreakout(closes, entry=10, exit_=5)
    assert d.signal(5, False) == HOLD  # pas assez d'historique
    rsi = RsiReversion(closes, period=14)
    assert rsi.signal(0, False) == HOLD
    with pytest.raises(ValueError):
        DonchianBreakout(closes, entry=3, exit_=10)


def test_trade_from_bloque_les_signaux_de_chauffe():
    candles = wave(400)
    strat = VARIANTS[0].build([c.close for c in candles])
    sim = simulate(candles, strat, PARAMS, trade_from=len(candles))
    assert sim.trades == [] and sim.final_equity == PARAMS.initial_capital


def test_evaluation_complete_et_deterministe():
    candles = wave()
    lab_start = candles[-1].open_time - timedelta(days=20)
    a = evaluate_pair(candles, PARAMS, lab_start=lab_start)
    b = evaluate_pair(candles, PARAMS, lab_start=lab_start)
    assert a == b
    ids = [r.variant for r in a]
    assert CHAMPION_ID in ids and "buy_and_hold" in ids and "random_median" in ids
    strategy_rows = [r for r in a if r.family != "reference"]
    assert len(strategy_rows) == len(VARIANTS)
    for r in strategy_rows:
        assert len(r.fold_pcts) == FOLDS
        assert r.forward_pct is not None and 20.0 <= r.forward_days < 20.1
        assert len(r.curve) <= 60 and r.score is not None


def test_historique_trop_court_refuse():
    with pytest.raises(ValueError, match="insuffisant"):
        evaluate_pair(wave(500), PARAMS, lab_start=T0)


def test_jamais_de_promotion_sans_essai_en_avant():
    candles = wave()
    rows = evaluate_pair(candles, PARAMS, lab_start=candles[-1].open_time)  # essai de 0 jour
    text, payload = verdict("BTC/EUR", rows, forward_days=0.0)
    assert payload["promotion_candidate"] is False
    assert "BTC/EUR" in text


class FakeLabStore:
    def __init__(self, candles):
        self.candles, self.info, self.saved, self.ops = candles, {}, {}, []

    def lab_info(self, key):
        return self.info.get(key)

    def lab_set_info(self, values):
        self.info.update(values)

    def lab_latest_hour(self, pair):
        return self.candles[-1].open_time

    def lab_candles(self, pair, start, end):
        return self.candles

    def lab_save(self, pair, now, rows):
        self.saved[pair] = rows

    def commit(self, ops):
        self.ops.extend(ops)

    def insert_candles(self, candles):
        return 0

    def record_issues(self, issues):
        return 0


class NoSource:
    def fetch_candles(self, *args):
        return []


def test_cycle_publie_resultats_verdict_et_compteurs():
    candles = wave()
    store = FakeLabStore(candles)
    now = candles[-1].open_time + timedelta(hours=1)
    summary = LabCycle(store, NoSource(), ["BTC/EUR"], PARAMS).run(now)
    assert summary["pairs"] == 1 and "BTC/EUR" in store.saved
    assert store.info["lab.cycles"] == "1" and "lab.start" in store.info
    message = store.ops[0].message
    assert isinstance(message, AgentMessage) and message.agent == "learning"
    assert message.payload["promotion_candidate"] is False
    LabCycle(store, NoSource(), ["BTC/EUR"], PARAMS).run(now + timedelta(hours=1))
    assert store.info["lab.cycles"] == "2"
    assert datetime.fromisoformat(store.info["lab.start"]) <= now.astimezone(UTC)


class RecordingSource:
    name = "coinbase"

    def __init__(self):
        self.calls = []

    def fetch_candles(self, pair, interval_s, start, end):
        self.calls.append((start, end))
        return []


def test_historique_incomplet_est_recharge_sur_toute_la_fenetre():
    """Régression : seules les heures récentes étaient ajoutées, la fenêtre restait incomplète."""
    candles = wave(200)  # bien moins que 180 jours
    store = FakeLabStore(candles)
    source = RecordingSource()
    end = candles[-1].open_time + timedelta(hours=1)
    LabCycle(store, source, ["BTC/EUR"], PARAMS).run(end)
    assert source.calls, "le rechargement de l'historique aurait dû être déclenché"
    start, _ = source.calls[0]
    assert start <= end - timedelta(days=180)


def test_historique_complet_ne_retelecharge_que_les_heures_recentes():
    candles = wave(HOURS)
    store = FakeLabStore(candles)
    source = RecordingSource()
    end = candles[-1].open_time + timedelta(hours=1)
    LabCycle(store, source, ["BTC/EUR"], PARAMS).run(end)
    for start, _ in source.calls:
        assert start >= candles[-1].open_time - timedelta(hours=10)


def test_momentum_et_regime_ne_regardent_que_le_passe():
    from decimal import Decimal as D

    from nexus_engine.backtest.simulation import BUY, HOLD, SELL
    from nexus_engine.backtest.strategies import Momentum, PriceAboveSma

    up = [D(100 + i) for i in range(40)]
    m = Momentum(up, lookback=10)
    assert m.signal(5, False) == HOLD and m.signal(20, False) == BUY and m.signal(20, True) == HOLD
    down = [D(200 - i) for i in range(40)]
    assert Momentum(down, lookback=10).signal(20, True) == SELL
    r = PriceAboveSma(up, period=10)
    assert r.signal(3, False) == HOLD and r.signal(20, False) == BUY
    assert PriceAboveSma(down, period=10).signal(20, True) == SELL
    # le signal à l'index i ne change pas si l'avenir change
    assert Momentum(up + [D(1)] * 5, lookback=10).signal(20, False) == BUY
