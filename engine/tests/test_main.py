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
