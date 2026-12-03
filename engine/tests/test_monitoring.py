"""Surveillance : 5 scénarios de pause, commandes, arrêt d'urgence, alertes, watchdog."""

import logging
import threading
import time
from dataclasses import replace
from datetime import timedelta
from decimal import Decimal

import httpx
import pytest

from fakes import FakeEngineStore
from nexus_engine.agents.core import StepReport
from nexus_engine.config import ConfigError, Settings
from nexus_engine.market.collector import CollectReport
from nexus_engine.market.quality import QualityIssue
from nexus_engine.monitoring.control import PAUSED, RUNNING, STOPPED, EngineControl
from nexus_engine.monitoring.notifier import NullNotifier, TelegramNotifier, make_notifier
from nexus_engine.monitoring.supervisor import SecurityAgent, Supervisor
from nexus_engine.monitoring.system_agent import SystemAgent
from nexus_engine.monitoring.watchdog import run_watchdog, silence_message
from nexus_engine.portfolio.model import Order, Portfolio
from test_portfolio import PAIR, T0, stop_scenario_store, trader_for

D = Decimal
NOW = T0 + timedelta(hours=12)
SOURCES = ("coinbase", "kraken")


class RecordingNotifier:
    def __init__(self):
        self.sent = []

    def send(self, text):
        self.sent.append(text)
        return True


class FakeCollector:
    def __init__(self, issues=(), error=None):
        self.issues = list(issues)
        self.error = error

    def collect_once(self):
        if self.error:
            raise self.error
        report = CollectReport()
        report.issues.extend(self.issues)
        return report


class FakeCore:
    def __init__(self):
        self.steps = 0

    def step(self, now):
        self.steps += 1
        return StepReport()


def fresh(store, age_s=30):
    """Dernière minute Coinbase close il y a age_s secondes."""
    for s in SOURCES:
        store.latest[(s, PAIR)] = NOW - timedelta(seconds=60 + age_s)


def supervisor(store, collector, notifier=None):
    control = EngineControl(store, notifier or RecordingNotifier(), clock=lambda: NOW)
    return Supervisor(
        store=store,
        collector=collector,
        core=FakeCore(),
        control=control,
        system=SystemAgent([PAIR], SOURCES),
        security=SecurityAgent(store),
        clock=lambda: NOW,
    )


# --- les 5 scénarios de pause automatique (critère de passage) ------------------------------


def deviation():
    return QualityIssue(
        "price_deviation",
        None,
        PAIR,
        {"sources": ["coinbase", "kraken"], "deviation_pct": "1.800"},
    )


def test_scenario_1_inconsistent_prices_pause_engine():
    store = FakeEngineStore()
    fresh(store)
    sup = supervisor(store, FakeCollector([deviation()]))
    sup.iterate()
    sup.iterate()
    assert store.engine_state[0] == RUNNING  # deux minutes d'écart : pas encore de pause
    sup.iterate()
    assert store.engine_state[0] == PAUSED  # troisième cycle consécutif : pause
    assert "cours incohérents" in store.engine_state[1]
    assert "3 cycles consécutifs" in store.engine_state[1]


def test_ecart_ponctuel_pendant_une_chute_ne_met_pas_en_pause():
    store = FakeEngineStore()
    fresh(store)
    sup = supervisor(store, FakeCollector([deviation()]))
    sup.iterate()
    sup.iterate()
    sup.collector = FakeCollector()  # les sources se remettent d'accord
    sup.iterate()
    sup.collector = FakeCollector([deviation()])
    sup.iterate()
    sup.iterate()
    assert store.engine_state[0] == RUNNING  # le compteur est reparti de zéro


def test_scenario_2_repeated_errors_pause_engine_after_five():
    store = FakeEngineStore()
    fresh(store)
    sup = supervisor(store, FakeCollector(error=RuntimeError("panne")))
    for attempt in range(1, 6):
        with pytest.raises(RuntimeError):
            sup.iterate()
        expected = PAUSED if attempt == 5 else RUNNING
        assert store.engine_state[0] == expected, attempt
    assert "5 itérations consécutives" in store.engine_state[1]
    assert store.heartbeats[-1] == (0, "erreur", "RuntimeError")


def test_scenario_3_daily_loss_pauses_portfolio():
    store, t = stop_scenario_store()
    store.portfolios["u1"] = Portfolio(
        id="u1",
        initial_capital=D("1000"),
        cash=D("1000"),
        day_start_date=t["decide"].date(),
        day_start_equity=D("2000"),
    )
    trader_for(store).step(t["decide"])
    assert store.portfolios["u1"].paused
    assert "perte journalière" in store.portfolios["u1"].pause_reason


def test_scenario_4_stale_data_pause_engine():
    store = FakeEngineStore()
    fresh(store, age_s=301)
    supervisor(store, FakeCollector()).iterate()
    assert store.engine_state[0] == PAUSED
    assert "obsolètes" in store.engine_state[1]


def test_scenario_5_all_sources_down_pause_engine():
    store = FakeEngineStore()
    fresh(store)
    issues = [QualityIssue("source_error", s, PAIR, {"error": "HTTP 503"}) for s in SOURCES]
    supervisor(store, FakeCollector(issues)).iterate()
    assert store.engine_state[0] == PAUSED
    assert "toutes les sources" in store.engine_state[1]


# --- pas de fausse alerte ------------------------------------------------------------------


def test_healthy_iteration_does_not_pause():
    store = FakeEngineStore()
    fresh(store)
    reference_gap = QualityIssue(
        "price_deviation", "coinbase", PAIR, {"reference": "coingecko", "deviation_pct": "1.2"}
    )
    one_source_down = QualityIssue("source_error", "kraken", PAIR, {"error": "HTTP 503"})
    sup = supervisor(store, FakeCollector([reference_gap, one_source_down]))
    sup.iterate()
    assert store.engine_state == (RUNNING, None)
    assert store.heartbeats[-1] == (1, "ok", None)
    assert store.alerts == []


def test_pause_is_alerted_once_and_notified():
    store = FakeEngineStore()
    fresh(store)
    notifier = RecordingNotifier()
    sup = supervisor(store, FakeCollector([deviation()]), notifier)
    for _ in range(5):  # pause au 3e cycle, puis plus aucune répétition
        sup.iterate()
    assert len(store.alerts) == 1
    level, source, message, notified = store.alerts[0]
    assert (level, source, notified) == ("critical", "system", True)
    assert notifier.sent == [f"NEXUS · {message}"]
    assert [e.kind for e in store.journal] == ["pause"]


# --- commandes et arrêt d'urgence ----------------------------------------------------------


def control_for(store):
    return EngineControl(store, NullNotifier(), clock=lambda: NOW)


def pending(key, side):
    return Order(
        order_key=key,
        portfolio_id="u1",
        pair=PAIR,
        side=side,
        decided_at=T0,
        execute_at=T0 + timedelta(hours=1),
        reason="test",
        risk_approved_at=T0,
    )


def test_emergency_stop_halts_and_cancels_pending_buys():
    store = FakeEngineStore()
    store.orders = {"b": pending("b", "buy"), "s": pending("s", "sell")}
    store.add_command("emergency_stop")
    start = time.monotonic()
    assert control_for(store).process_commands() == 1
    assert time.monotonic() - start < 1
    assert store.engine_state[0] == STOPPED
    assert store.orders["b"].status == "cancelled"
    assert store.orders["s"].status == "pending"  # la sortie reste possible
    assert store.commands[0]["status"] == "done"
    # Un arrêt n'est pas rétrogradé en simple pause.
    store.add_command("pause_engine")
    control_for(store).process_commands()
    assert store.engine_state[0] == STOPPED


def test_resume_engine():
    store = FakeEngineStore()
    store.engine_state = (STOPPED, "arrêt d'urgence demandé")
    store.add_command("resume_engine")
    control_for(store).process_commands()
    assert store.engine_state == (RUNNING, None)
    assert [e.kind for e in store.journal] == ["start"]


def test_portfolio_pause_and_resume_resets_day_reference():
    store = FakeEngineStore()
    store.portfolios["u1"] = replace(
        store.portfolios["u1"], day_start_date=T0.date(), day_start_equity=D("1000")
    )
    store.add_command("pause_portfolio", "u1")
    store.add_command("resume_portfolio", "u1")
    store.add_command("pause_portfolio", "inconnu")
    control_for(store).process_commands()
    pf = store.portfolios["u1"]
    assert not pf.paused and pf.pause_reason is None and pf.day_start_date is None
    assert [c["status"] for c in store.commands] == ["done", "done", "rejected"]


def test_command_error_is_rejected_not_crashing():
    store = FakeEngineStore()
    store.add_command("pause_portfolio", "u1")

    def broken(ops):
        raise RuntimeError("base indisponible")

    store.commit = broken
    control_for(store).process_commands()
    assert store.commands[0]["status"] == "rejected"
    assert "RuntimeError" in store.commands[0]["result"]


def test_no_buy_while_stopped_but_stop_loss_still_protects():
    store, t = stop_scenario_store()
    allowed = {"value": False}
    core = trader_for(store)
    core._trading_allowed = lambda: allowed["value"]
    core.step(t["decide"])
    assert store.orders == {}  # aucun achat décidé moteur arrêté

    allowed["value"] = True
    core.step(t["decide"])
    core.step(t["fill"])
    assert len(store.positions) == 1

    allowed["value"] = False
    core.step(t["stop"])
    (position,) = store.positions
    assert position.exit_reason == "stop_loss"  # la protection continue


def test_command_poller_runs_every_few_seconds():
    from nexus_engine.main import _poll_loop

    calls = []
    stop = threading.Event()
    thread = threading.Thread(target=_poll_loop, args=(lambda: calls.append(1), stop, 0.05))
    thread.start()
    time.sleep(0.3)
    stop.set()
    thread.join(timeout=1)
    assert len(calls) >= 3


# --- Security Agent ------------------------------------------------------------------------


def test_security_agent_alerts_on_new_role_changes_only():
    store = FakeEngineStore()
    store.audit = [(1, "aaaaaaaa-old", {"role": ["readonly", "user"]})]
    fresh(store)
    sup = supervisor(store, FakeCollector())
    sup.iterate()
    assert store.alerts == []  # l'historique existant ne déclenche rien
    store.audit.append((2, "bbbbbbbb-new", {"role": ["readonly", "admin"]}))
    sup.iterate()
    assert len(store.alerts) == 1
    assert "readonly → admin" in store.alerts[0][2]


# --- notifications et watchdog -------------------------------------------------------------


def test_telegram_notifier_never_logs_the_token(caplog):
    seen = {}

    def handler(request):
        seen["url"] = str(request.url)
        raise httpx.ConnectError("échec vers " + str(request.url))

    notifier = TelegramNotifier(
        httpx.Client(transport=httpx.MockTransport(handler)), "SECRET-TOKEN", "42"
    )
    caplog.set_level(logging.DEBUG)
    assert notifier.send("test") is False
    assert "SECRET-TOKEN" in seen["url"]
    assert all(
        "SECRET-TOKEN" not in r.getMessage() and "SECRET-TOKEN" not in str(r.__dict__)
        for r in caplog.records
    )
    assert "SECRET-TOKEN" not in repr(notifier)


def test_telegram_notifier_success_and_null_notifier():
    def handler(request):
        return httpx.Response(200, json={"ok": True})

    http = httpx.Client(transport=httpx.MockTransport(handler))
    assert make_notifier(http, "t", "c").send("ok") is True
    assert isinstance(make_notifier(http, None, None), NullNotifier)


def test_watchdog_alerts_after_ten_minutes_once_per_hour():
    assert silence_message(NOW - timedelta(minutes=9), NOW) is None
    assert "11 minutes" in silence_message(NOW - timedelta(minutes=11), NOW)

    class Store(FakeEngineStore):
        def get_heartbeat(self):
            return NOW - timedelta(minutes=30)

    store = Store()
    notifier = RecordingNotifier()
    assert run_watchdog(store, notifier, NOW)[0] is True
    assert run_watchdog(store, notifier, NOW)[0] is False  # pas de répétition
    assert len(notifier.sent) == 1


def test_telegram_settings_go_together():
    base = {"NEXUS_DATABASE_URL": "postgresql://u:p@h/db"}
    with pytest.raises(ConfigError, match="TELEGRAM"):
        Settings.from_env({**base, "NEXUS_TELEGRAM_BOT_TOKEN": "x"})
    s = Settings.from_env(
        {**base, "NEXUS_TELEGRAM_BOT_TOKEN": "tok-secret", "NEXUS_TELEGRAM_CHAT_ID": "1"}
    )
    assert "tok-secret" not in repr(s)


def test_iteration_duration_is_logged_and_slow_ones_warn(caplog, monkeypatch):
    import nexus_engine.monitoring.supervisor as sup_module

    store = FakeEngineStore()
    fresh(store)
    sup = supervisor(store, FakeCollector())
    caplog.set_level(logging.INFO)
    sup.iterate()
    record = next(r for r in caplog.records if r.getMessage() == "itération du superviseur")
    assert "duration_s" in record.fields and record.fields["duration_s"] < 5
    assert not any(r.getMessage() == "itération lente" for r in caplog.records)

    monkeypatch.setattr(sup_module, "SLOW_ITERATION_S", -1)
    sup.iterate()
    assert any(r.getMessage() == "itération lente" for r in caplog.records)
