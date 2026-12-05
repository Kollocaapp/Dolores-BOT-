"""Verdict non répété, bilan quotidien, alerte de source muette, MACD et Bollinger."""

from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest

from fakes import FakeEngineStore
from nexus_engine.backtest.simulation import BUY, HOLD, SELL
from nexus_engine.backtest.strategies import BollingerReversion, MacdCrossover
from nexus_engine.lab.cycle import LabCycle
from nexus_engine.lab.variants import VARIANTS
from nexus_engine.market.quality import QualityIssue
from nexus_engine.monitoring.control import EngineControl
from nexus_engine.monitoring.daily import DailyReporter, build_text
from nexus_engine.monitoring.supervisor import SOURCE_ALERT_AFTER, SecurityAgent, Supervisor
from nexus_engine.monitoring.system_agent import SystemAgent
from test_lab import PARAMS, FakeLabStore, NoSource, wave
from test_monitoring import NOW, PAIR, SOURCES, FakeCollector, FakeCore, RecordingNotifier, fresh

D = Decimal


def closes(values):
    return [D(str(v)) for v in values]


# --- verdict : publié seulement quand il change --------------------------------------------


def test_verdict_identique_nest_pas_republie():
    candles = wave()
    store = FakeLabStore(candles)
    now = candles[-1].open_time + timedelta(hours=1)
    cycle = LabCycle(store, NoSource(), ["BTC/EUR"], PARAMS)
    cycle.run(now)
    cycle.run(now + timedelta(hours=1))
    assert len(store.ops) == 1  # un seul message pour deux cycles au verdict identique


# --- méthodes documentées ------------------------------------------------------------------


def test_macd_achete_au_croisement_haussier_et_vend_au_baissier():
    series = [100] * 40 + list(range(100, 60, -1)) + list(range(60, 120)) + list(range(120, 60, -1))
    strategy = MacdCrossover(closes(series))
    signals = [strategy.signal(i, False) for i in range(len(series))]
    assert BUY in signals and SELL in signals
    assert all(s == HOLD for s in signals[: strategy.warmup])
    with pytest.raises(ValueError):
        MacdCrossover(closes(series), fast=30, slow=26)


def test_bollinger_achete_sous_la_bande_basse_et_vend_au_retour_a_la_moyenne():
    series = [100] * 25 + [80, 80, 100, 100]
    strategy = BollingerReversion(closes(series), period=20, width=2)
    assert strategy.signal(25, False) == BUY  # chute brutale sous la bande basse
    assert strategy.signal(27, True) == SELL  # retour au-dessus de la moyenne
    assert strategy.signal(5, False) == HOLD  # pas assez d'historique
    with pytest.raises(ValueError):
        BollingerReversion(closes(series), period=1)


def test_toutes_les_variantes_ont_un_identifiant_unique_et_une_explication():
    ids = [v.id for v in VARIANTS]
    assert len(ids) == len(set(ids)) == 29
    assert all(v.explanation and v.warmup > 0 for v in VARIANTS)


# --- bilan quotidien -----------------------------------------------------------------------


def stats(**over):
    base = {
        "buys": 0,
        "closed": 0,
        "wins": 0,
        "losses": 0,
        "stop_loss": 0,
        "pnl": 0.0,
        "pauses": 0,
        "vetoes": 0,
        "errors": 0,
        "equity_start": 1000.0,
        "equity_end": 1000.0,
        "market": {"BTC/EUR": 1.5, "ETH/EUR": -0.5},
    }
    return {**base, **over}


def test_bilan_sans_ordre_est_honnete():
    text = build_text(datetime(2026, 12, 1).date(), stats())
    assert "Aucun ordre" in text and "Rien à signaler" in text
    assert "BTC/EUR +1,50 %" in text and "ETH/EUR -0,50 %" in text


def test_bilan_avec_trades_et_semaine_compare_a_acheter_et_garder():
    day = datetime(2026, 12, 7).date()
    s = stats(buys=1, closed=2, wins=1, losses=1, stop_loss=1, pnl=-3.2, pauses=1)
    week = stats(equity_start=1000.0, equity_end=990.0, market={"A": 2.0, "B": 4.0})
    text = build_text(day, s, week)
    assert "1 achat(s), 2 vente(s) (1 gagnante(s), 1 perdante(s), dont 1 stop-loss)" in text
    assert "-3,20 €" in text and "1 pause(s)" in text
    assert "Semaine : le portefeuille fait -1,00 %" in text and "+3,00 %" in text


class StubStore(FakeEngineStore):
    def __init__(self):
        super().__init__()
        self.info = {}

    def lab_info(self, key):
        return self.info.get(key)

    def lab_set_info(self, values):
        self.info.update(values)

    def daily_stats(self, start, end, pairs):
        self.last_window = (start, end)
        return stats()


def test_bilan_publie_une_fois_par_jour_apres_7h_utc():
    store = StubStore()
    notifier = RecordingNotifier()
    reporter = DailyReporter(store, EngineControl(store, notifier, clock=lambda: NOW), ["BTC/EUR"])
    early = datetime(2026, 12, 2, 6, 0, tzinfo=UTC)
    assert reporter.maybe_report(early) is False
    morning = datetime(2026, 12, 2, 7, 5, tzinfo=UTC)
    assert reporter.maybe_report(morning) is True
    assert reporter.maybe_report(morning + timedelta(hours=3)) is False  # déjà publié
    assert store.last_window[0] == datetime(2026, 12, 1, tzinfo=UTC)  # bilan de la veille
    assert [m.kind for m in store.messages] == ["daily_report"]
    assert len(notifier.sent) == 1 and "Bilan du 01/12/2026" in notifier.sent[0]
    assert reporter.maybe_report(morning + timedelta(days=1)) is True  # le lendemain


def test_une_panne_du_bilan_ne_gene_pas_le_moteur():
    class Broken:
        def maybe_report(self, now):
            raise RuntimeError("base indisponible")

    store = FakeEngineStore()
    fresh(store)
    control = EngineControl(store, RecordingNotifier(), clock=lambda: NOW)
    sup = Supervisor(
        store=store,
        collector=FakeCollector(),
        core=FakeCore(),
        control=control,
        system=SystemAgent([PAIR], SOURCES),
        security=SecurityAgent(store),
        daily=Broken(),
        clock=lambda: NOW,
    )
    sup.iterate()
    assert sup.iterations == 1 and store.engine_state[0] == "running"


# --- source muette -------------------------------------------------------------------------


def test_source_muette_alerte_une_fois_puis_signale_son_retour():
    store = FakeEngineStore()
    fresh(store)
    notifier = RecordingNotifier()
    control = EngineControl(store, notifier, clock=lambda: NOW)
    down = FakeCollector([QualityIssue("source_error", "kraken", PAIR, {"error": "délai"})])
    sup = Supervisor(
        store=store,
        collector=down,
        core=FakeCore(),
        control=control,
        system=SystemAgent([PAIR], SOURCES),
        security=SecurityAgent(store),
        clock=lambda: NOW,
    )
    for _ in range(SOURCE_ALERT_AFTER + 3):
        sup.iterate()
    warnings = [a for a in store.alerts if a[0] == "warning" and "kraken" in a[2]]
    assert len(warnings) == 1  # une seule alerte, pas une par cycle
    assert store.engine_state[0] == "running"  # une source seule ne met pas en pause
    sup.collector = FakeCollector()
    sup.iterate()
    assert any(a[0] == "info" and "répond de nouveau" in a[2] for a in store.alerts)


# --- panne du laboratoire : alerte visible, jamais bloquante ------------------------------


def test_panne_du_laboratoire_alerte_une_fois_puis_signale_son_retour():
    from nexus_engine.monitoring.supervisor import LAB_ALERT_AFTER

    class Lab:
        broken = True

        def run(self, now):
            if self.broken:
                raise RuntimeError("contrainte violée")
            return {"sims": 1}

    store = FakeEngineStore()
    fresh(store)
    clock = [NOW]
    lab = Lab()
    sup = Supervisor(
        store=store,
        collector=FakeCollector(),
        core=FakeCore(),
        control=EngineControl(store, RecordingNotifier(), clock=lambda: clock[0]),
        system=SystemAgent([PAIR], SOURCES),
        security=SecurityAgent(store),
        lab=lab,
        clock=lambda: clock[0],
    )
    lab_alerts = lambda: [a for a in store.alerts if a[1] == "lab"]  # noqa: E731
    for hour in range(LAB_ALERT_AFTER + 2):
        clock[0] = NOW + timedelta(hours=hour)
        sup._run_lab()  # un cycle par heure ; une panne ne remonte jamais
        expected = 0 if hour + 1 < LAB_ALERT_AFTER else 1
        assert len(lab_alerts()) == expected  # une seule alerte, pas une par heure
    assert lab_alerts()[0][0] == "warning" and "RuntimeError" in lab_alerts()[0][2]
    lab.broken = False
    clock[0] += timedelta(hours=1)
    sup._run_lab()
    assert lab_alerts()[-1][0] == "info" and "de nouveau" in lab_alerts()[-1][2]
    clock[0] += timedelta(hours=1)
    sup._run_lab()
    assert len(lab_alerts()) == 2  # pas de nouvelle alerte quand tout va bien


def test_une_alerte_impossible_ne_gene_pas_le_moteur():
    class Lab:
        def run(self, now):
            raise RuntimeError("panne")

    class BrokenControl(EngineControl):
        def alert(self, level, source, message):
            raise RuntimeError("base indisponible")

    store = FakeEngineStore()
    clock = [NOW]
    sup = Supervisor(
        store=store,
        collector=FakeCollector(),
        core=FakeCore(),
        control=BrokenControl(store, RecordingNotifier(), clock=lambda: clock[0]),
        system=SystemAgent([PAIR], SOURCES),
        lab=Lab(),
        clock=lambda: clock[0],
    )
    for hour in range(4):
        clock[0] = NOW + timedelta(hours=hour)
        sup._run_lab()  # aucune exception
