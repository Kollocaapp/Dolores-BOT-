import json
import logging
import threading

from nexus_engine.config import Settings
from nexus_engine.logging_setup import JsonFormatter
from nexus_engine.main import EXIT_CONFIG, EXIT_OK, EXIT_UNHEALTHY, main, run

SETTINGS = Settings(env="test", database_url="postgresql://u:secret-pw@h/db", iteration_seconds=10)


def ok_db(_url: str) -> None:
    return None


def failing_db(_url: str) -> None:
    raise ConnectionError("refused for postgresql://u:secret-pw@h/db")


def test_once_healthy_returns_ok():
    assert run(SETTINGS, once=True, check_db=ok_db) == EXIT_OK


def test_once_unhealthy_returns_error():
    assert run(SETTINGS, once=True, check_db=failing_db) == EXIT_UNHEALTHY


def test_loop_stops_when_event_set():
    calls = []
    stop = threading.Event()

    def counting_db(url: str) -> None:
        calls.append(url)
        stop.set()  # demande l'arrêt dès la première itération

    assert run(SETTINGS, check_db=counting_db, stop=stop) == EXIT_OK
    assert len(calls) == 1


def test_db_error_does_not_leak_secret(caplog):
    caplog.set_level(logging.ERROR)
    run(SETTINGS, once=True, check_db=failing_db)
    formatted = [JsonFormatter().format(r) for r in caplog.records]
    assert formatted
    assert all("secret-pw" not in line for line in formatted)


def test_main_returns_config_error_without_database_url(monkeypatch):
    monkeypatch.delenv("NEXUS_DATABASE_URL", raising=False)
    assert main(["--once"]) == EXIT_CONFIG


def test_main_refuses_real_trading(monkeypatch):
    monkeypatch.setenv("NEXUS_DATABASE_URL", "postgresql://u:p@h/db")
    monkeypatch.setenv("NEXUS_SIMULATION_ONLY", "false")
    assert main(["--once"]) == EXIT_CONFIG


def test_json_formatter_includes_fields():
    record = logging.LogRecord("t", logging.INFO, __file__, 1, "bonjour", None, None)
    record.fields = {"pair": "BTC/EUR"}
    payload = json.loads(JsonFormatter().format(record))
    assert payload["msg"] == "bonjour"
    assert payload["pair"] == "BTC/EUR"
    assert payload["level"] == "INFO"


def test_collect_called_each_iteration():
    calls = []
    assert run(SETTINGS, once=True, check_db=ok_db, collect=lambda: calls.append(1)) == EXIT_OK
    assert calls == [1]


def test_collect_failure_reported_but_never_crashes():
    def boom():
        raise RuntimeError("source down")

    assert run(SETTINGS, once=True, check_db=ok_db, collect=boom) == EXIT_UNHEALTHY


def test_collect_skipped_when_database_down():
    calls = []
    run(SETTINGS, once=True, check_db=failing_db, collect=lambda: calls.append(1))
    assert calls == []


def test_backtest_invalid_params_return_config_error(monkeypatch):
    monkeypatch.setenv("NEXUS_DATABASE_URL", "postgresql://u:p@h/db")
    assert main(["backtest", "--stop-loss", "0"]) == EXIT_CONFIG


def test_period_uses_hours_when_given_and_aligns_end():
    from argparse import Namespace
    from datetime import UTC, datetime, timedelta

    from nexus_engine.main import _period

    now = datetime(2026, 11, 30, 20, 17, 42, tzinfo=UTC)
    start, end = _period(Namespace(interval=60, days=90, hours=3), now)
    assert end == datetime(2026, 11, 30, 20, 17, tzinfo=UTC)
    assert end - start == timedelta(hours=3)
    start, end = _period(Namespace(interval=3600, days=2, hours=None), now)
    assert end == datetime(2026, 11, 30, 20, tzinfo=UTC)
    assert end - start == timedelta(days=2)


def test_engine_parameters_never_contain_secrets():
    from nexus_engine.main import engine_parameters

    s = Settings(
        env="test",
        database_url="postgresql://u:secret-pw@h/db",
        coingecko_api_key="cg-secret",
    )
    values = engine_parameters(s)
    assert values["param.capital"] == "1000"
    assert values["param.sma"] == "20/50"
    assert all("secret" not in v for v in values.values())
