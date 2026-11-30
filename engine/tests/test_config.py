import pytest

from nexus_engine.config import ConfigError, Settings

VALID = {"NEXUS_DATABASE_URL": "postgresql://u:secret-pw@localhost:5432/nexus"}


def test_defaults():
    s = Settings.from_env(VALID)
    assert s.env == "local"
    assert s.iteration_seconds == 60
    assert s.log_level == "INFO"
    assert s.simulation_only is True


def test_database_url_required():
    with pytest.raises(ConfigError, match="NEXUS_DATABASE_URL"):
        Settings.from_env({})


def test_database_url_scheme_checked():
    with pytest.raises(ConfigError, match="postgresql://"):
        Settings.from_env({"NEXUS_DATABASE_URL": "mysql://x"})


@pytest.mark.parametrize("value", ["false", "0", "no", "", "TRUE-ish"])
def test_simulation_only_guard_blocks_anything_but_true(value):
    with pytest.raises(ConfigError, match="NEXUS_SIMULATION_ONLY"):
        Settings.from_env({**VALID, "NEXUS_SIMULATION_ONLY": value})


@pytest.mark.parametrize("value", ["true", "TRUE", " True "])
def test_simulation_only_accepts_true(value):
    assert Settings.from_env({**VALID, "NEXUS_SIMULATION_ONLY": value}).simulation_only


@pytest.mark.parametrize("value", ["9", "3601", "abc", "1.5"])
def test_iteration_seconds_invalid(value):
    with pytest.raises(ConfigError, match="NEXUS_ITERATION_SECONDS"):
        Settings.from_env({**VALID, "NEXUS_ITERATION_SECONDS": value})


def test_unknown_env_rejected():
    with pytest.raises(ConfigError, match="NEXUS_ENV"):
        Settings.from_env({**VALID, "NEXUS_ENV": "staging"})


def test_unknown_log_level_rejected():
    with pytest.raises(ConfigError, match="NEXUS_LOG_LEVEL"):
        Settings.from_env({**VALID, "NEXUS_LOG_LEVEL": "VERBOSE"})


def test_repr_never_exposes_database_url():
    s = Settings.from_env(VALID)
    assert "secret-pw" not in repr(s)
    assert "database_url" not in repr(s)
