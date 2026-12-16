"""Gestion du risque (laboratoire), statistiques face au hasard, frais doublés, types de marché."""

from datetime import timedelta
from decimal import Decimal

from factories import candle
from nexus_engine.backtest.simulation import BUY, HOLD, SimulationParams, simulate
from nexus_engine.backtest.strategies import (
    ConfirmedSma,
    SmaCrossover,
    TrendFilteredSma,
    VolatilitySized,
    VolatilityStop,
)
from nexus_engine.lab.runner import SIGNIFICANCE_PCT, evaluate_pair, regime, verdict
from test_lab import PARAMS, wave

D = Decimal


def closes(values):
    return [D(str(v)) for v in values]


class AlwaysBuyOnce:
    """Achète à l'index 1, garde jusqu'au bout : pour vérifier taille et stop."""

    name = "test"

    def __init__(self, fraction=None, stop=None):
        self._fraction, self._stop = fraction, stop

    def signal(self, index, in_position):
        return BUY if index == 1 and not in_position else HOLD


def test_le_simulateur_respecte_la_taille_et_le_stop_fournis_par_la_strategie():
    candles = [candle(i, o="100") for i in range(5)]
    sized = AlwaysBuyOnce()
    sized.position_fraction = lambda index: D("0.10")
    sim = simulate(candles, sized, SimulationParams())
    assert sim.trades[0].cost == D("100")  # 10 % de 1 000 €, et non 20 %
    stopped = AlwaysBuyOnce()
    stopped.stop_pct = lambda index: D("0.02")
    sim = simulate(candles, stopped, SimulationParams())
    entry = sim.trades[0].entry_price
    assert sim.trades[0].stop_price == entry * (1 - D("0.02"))


def test_par_defaut_le_simulateur_ne_change_pas():
    candles = [candle(i, o="100") for i in range(5)]
    sim = simulate(candles, AlwaysBuyOnce(), SimulationParams())
    assert sim.trades[0].cost == D("200")
    assert sim.trades[0].stop_price == sim.trades[0].entry_price * (1 - D("0.05"))


def test_filtre_de_tendance_bloque_les_achats_sous_la_moyenne_longue():
    # Longue baisse puis petit rebond : le croisement haussier arrive sous la moyenne 200 h.
    series = list(range(400, 150, -1)) + [150 + i * 2 for i in range(40)]
    plain = SmaCrossover(closes(series), fast=5, slow=20)
    filtered = TrendFilteredSma(closes(series), fast=5, slow=20, trend=200)
    buys_plain = [i for i in range(len(series)) if plain.signal(i, False) == BUY]
    buys_filtered = [i for i in range(len(series)) if filtered.signal(i, False) == BUY]
    assert buys_plain and not buys_filtered


def test_taille_reduite_quand_le_marche_est_agite_jamais_augmentee():
    calm = [100 + (i % 2) * 0.01 for i in range(200)]
    wild = [100 * (1.05 if i % 2 else 0.95) for i in range(200)]
    for series, expect_reduced in ((calm, False), (wild, True)):
        sized = VolatilitySized(SmaCrossover(closes(series), 5, 20), closes(series))
        fraction = sized.position_fraction(150)
        assert D("0.05") <= fraction <= D("0.20")
        assert (fraction < D("0.20")) is expect_reduced


def test_stop_selon_la_volatilite_reste_entre_2_et_10_pourcent():
    calm = [100 + (i % 2) * 0.01 for i in range(100)]
    wild = [100 * (1.08 if i % 2 else 0.92) for i in range(100)]
    calm_stop = VolatilityStop(SmaCrossover(closes(calm), 5, 20), closes(calm)).stop_pct(50)
    wild_stop = VolatilityStop(SmaCrossover(closes(wild), 5, 20), closes(wild)).stop_pct(50)
    assert calm_stop == D("0.02") and wild_stop == D("0.10")


def test_types_de_marche():
    assert regime(8.0) == "hausse" and regime(-6.0) == "baisse" and regime(1.0) == "plat"


def test_laboratoire_mesure_le_hasard_les_frais_doubles_et_les_types_de_marche():
    candles = wave()
    rows = evaluate_pair(candles, PARAMS, lab_start=candles[-1].open_time - timedelta(days=20))
    strategies = [r for r in rows if r.family != "reference"]
    for r in strategies:
        assert 0 <= r.random_beaten_pct <= 100
        assert len(r.regimes) == 3 and {x["regime"] for x in r.regimes} <= {
            "hausse",
            "baisse",
            "plat",
        }
        if r.trades:
            assert r.cost_stress_pct <= r.out_of_sample_pct  # plus de frais, jamais mieux


def test_pas_de_promotion_sans_battre_nettement_le_hasard():
    candles = wave()
    rows = evaluate_pair(candles, PARAMS, lab_start=candles[0].open_time)  # essai en avant long
    best = max((r for r in rows if r.family != "reference"), key=lambda r: r.score or 0)
    best.random_beaten_pct = SIGNIFICANCE_PCT - 1
    _, payload = verdict("BTC/EUR", rows, forward_days=60.0)
    assert payload["promotion_candidate"] is False


def test_achat_confirme_est_un_sous_ensemble_des_achats_filtres_et_attend_l_ecart():
    # Hausse lente, creux, puis reprise : le croisement arrive avec un écart quasi nul.
    series = [100 + i * 0.1 for i in range(260)] + [126 - i * 0.15 for i in range(40)]
    series += [120 + i * 0.2 for i in range(80)]
    c = closes(series)
    plain = TrendFilteredSma(c, fast=5, slow=20, trend=200)
    strict = ConfirmedSma(c, fast=5, slow=20, trend=200, min_gap_pct=D("0.25"), window=24)
    loose = ConfirmedSma(c, fast=5, slow=20, trend=200, min_gap_pct=D("0"), window=24)
    buys = lambda s: [i for i in range(len(series)) if s.signal(i, False) == BUY]  # noqa: E731
    assert buys(plain) and buys(strict)
    # écart exigé nul : on achète dès le croisement, même résultat que le filtre de tendance
    assert buys(loose)[0] == buys(plain)[0]
    # écart exigé > 0 : jamais avant le croisement, et pas plus tôt qu'un achat non confirmé
    assert buys(strict)[0] >= buys(plain)[0]


def test_achat_confirme_ne_vend_qu_au_croisement_inverse_et_n_achete_pas_en_position():
    series = [100 + i * 0.5 for i in range(260)] + [230 - i for i in range(60)]
    c = closes(series)
    strategy = ConfirmedSma(c, fast=5, slow=20, trend=200)
    assert all(strategy.signal(i, True) != BUY for i in range(len(series)))
    assert any(strategy.signal(i, True) == "sell" for i in range(len(series)))


def test_le_champion_du_laboratoire_est_la_strategie_reellement_utilisee():
    # Le moteur applique le filtre de tendance (NEXUS_SMA_TREND, 200 par défaut) : le champion
    # du laboratoire doit être cette variante, sinon le classement compare le mauvais robot.
    from nexus_engine.config import Settings
    from nexus_engine.lab.variants import BY_ID, CHAMPION_ID

    champion = BY_ID[CHAMPION_ID]
    live = {"fast": Settings.sma_fast, "slow": Settings.sma_slow, "trend": Settings.sma_trend}
    assert champion.params == live
