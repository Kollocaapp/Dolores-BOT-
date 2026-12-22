"""Reprise automatique : une pause due à des données absentes se lève seule, une autre non."""

from datetime import timedelta

from fakes import FakeEngineStore
from nexus_engine.market.quality import QualityIssue
from nexus_engine.monitoring.control import PAUSED, RUNNING, EngineControl
from nexus_engine.monitoring.supervisor import (
    AUTO_RESUME_AFTER,
    AUTO_RESUME_MAX_PER_DAY,
    SecurityAgent,
    Supervisor,
)
from nexus_engine.monitoring.system_agent import SystemAgent
from test_monitoring import (
    NOW,
    PAIR,
    SOURCES,
    FakeCollector,
    FakeCore,
    RecordingNotifier,
    deviation,
)


def all_sources_down():
    return [QualityIssue("source_error", s, PAIR, {"error": "HTTP 503"}) for s in SOURCES]


class Rig:
    """Un moteur pas à pas : chaque cycle dure une minute, l'horloge est pilotée par le test."""

    def __init__(self):
        self.store = FakeEngineStore()
        self.clock = [NOW]
        self.control = EngineControl(self.store, RecordingNotifier(), clock=lambda: self.clock[0])
        self.sup = Supervisor(
            store=self.store,
            collector=FakeCollector(),
            core=FakeCore(),
            control=self.control,
            system=SystemAgent([PAIR], SOURCES),
            security=SecurityAgent(self.store),
            clock=lambda: self.clock[0],
        )

    def cycle(self, issues=(), fresh_data=True):
        """Un cycle. Sans données fraîches, les bougies vieillissent : cas d'une panne réelle."""
        self.clock[0] += timedelta(minutes=1)
        if fresh_data:
            for s in SOURCES:
                self.store.latest[(s, PAIR)] = self.clock[0] - timedelta(seconds=90)
        self.sup.collector = FakeCollector(issues)
        self.sup.iterate()

    def outage(self):
        self.cycle(all_sources_down(), fresh_data=False)

    def recover(self, cycles=AUTO_RESUME_AFTER):
        for _ in range(cycles):
            self.cycle()

    @property
    def state(self):
        return self.store.engine_state[0]

    def messages(self):
        return [a[2] for a in self.store.alerts]


def test_pause_sources_puis_relance_apres_cycles_sains():
    rig = Rig()
    rig.cycle()
    rig.outage()
    assert rig.state == PAUSED and rig.store.auto_resume == "auto"
    rig.recover(AUTO_RESUME_AFTER - 1)
    assert rig.state == PAUSED  # un cycle sain de moins : pas encore
    rig.cycle()
    assert rig.state == RUNNING and rig.store.auto_resume is None
    assert any("Moteur relancé : données revenues" in m for m in rig.messages())


def test_une_source_encore_en_erreur_retarde_la_relance():
    rig = Rig()
    rig.outage()
    rig.recover(AUTO_RESUME_AFTER - 1)
    rig.cycle([QualityIssue("source_error", "kraken", PAIR, {"error": "HTTP 503"})])
    rig.recover(AUTO_RESUME_AFTER - 1)  # la série repart de zéro
    assert rig.state == PAUSED
    rig.cycle()
    assert rig.state == RUNNING


def test_pause_manuelle_jamais_relancee_automatiquement():
    rig = Rig()
    rig.control.halt("paused", "pause manuelle demandée depuis le panel", "control")
    assert rig.store.auto_resume is None
    rig.recover(3 * AUTO_RESUME_AFTER)
    assert rig.state == PAUSED


def test_ecart_de_prix_jamais_relance_automatiquement():
    rig = Rig()
    for _ in range(3):  # trois cycles consécutifs : pause pour cours incohérents
        rig.cycle([deviation()])
    assert rig.state == PAUSED and rig.store.auto_resume is None
    rig.recover(3 * AUTO_RESUME_AFTER)
    assert rig.state == PAUSED


def test_cause_non_automatique_qui_s_ajoute_rend_la_pause_manuelle():
    rig = Rig()
    rig.outage()
    assert rig.store.auto_resume == "auto"
    for _ in range(3):
        rig.cycle([deviation()])
    assert rig.state == PAUSED and rig.store.auto_resume is None
    rig.recover(3 * AUTO_RESUME_AFTER)
    assert rig.state == PAUSED


def test_pause_devenue_manuelle_est_signalee_une_seule_fois():
    rig = Rig()
    rig.outage()
    for _ in range(6):
        rig.cycle([deviation()])
    notices = [m for m in rig.messages() if "devient manuelle" in m]
    assert len(notices) == 1 and "administrateur" in notices[0]


def test_plafond_de_reprises_par_24_heures_puis_relance_manuelle():
    rig = Rig()
    for _ in range(AUTO_RESUME_MAX_PER_DAY):
        rig.outage()
        rig.recover()
        assert rig.state == RUNNING
    rig.outage()
    rig.recover(3 * AUTO_RESUME_AFTER)
    assert rig.state == PAUSED
    capped = [m for m in rig.messages() if "Reprise automatique suspendue" in m]
    assert len(capped) == 1  # une seule alerte, pas une par cycle
    rig.clock[0] += timedelta(hours=25)  # la fenêtre de 24 heures est passée
    rig.recover()
    assert rig.state == RUNNING


def test_relance_par_un_administrateur_efface_le_marqueur():
    rig = Rig()
    rig.outage()
    rig.control.resume("reprise demandée par un administrateur")
    assert rig.state == RUNNING and rig.store.auto_resume is None
