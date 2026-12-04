from decimal import Decimal as D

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


def test_default_pairs():
    assert Settings.from_env(VALID).pairs == ("BTC/EUR", "ETH/EUR")


def test_pairs_parsed_normalized_and_deduplicated():
    s = Settings.from_env({**VALID, "NEXUS_PAIRS": " eth/eur, BTC/EUR ,ETH/EUR"})
    assert s.pairs == ("ETH/EUR", "BTC/EUR")


@pytest.mark.parametrize("value", ["", "DOGE/EUR", "BTC/EUR,ETH/EUR,BTC/USD,ETH/USD"])
def test_invalid_pairs_rejected(value):
    with pytest.raises(ConfigError, match="NEXUS_PAIRS"):
        Settings.from_env({**VALID, "NEXUS_PAIRS": value})


@pytest.mark.parametrize("value", ["0", "-1", "abc", "51", "NaN"])
def test_invalid_deviation_threshold_rejected(value):
    with pytest.raises(ConfigError, match="NEXUS_PRICE_DEVIATION_PCT"):
        Settings.from_env({**VALID, "NEXUS_PRICE_DEVIATION_PCT": value})


def test_coingecko_key_optional_and_hidden():
    assert Settings.from_env(VALID).coingecko_api_key is None
    s = Settings.from_env({**VALID, "NEXUS_COINGECKO_API_KEY": "cg-secret-123"})
    assert s.coingecko_api_key == "cg-secret-123"
    assert "cg-secret-123" not in repr(s)


def test_simulation_defaults_match_cahier():
    s = Settings.from_env(VALID)
    assert s.portfolios == ("utilisateur-1",)
    assert s.capital == D("1000")
    params = s.simulation_params()
    assert params.fee_rate == D("0.006")
    assert params.slippage_rate == D("0.001")
    assert params.position_fraction == D("0.20")
    assert params.stop_loss_pct == D("0.05")
    assert (s.sma_fast, s.sma_slow, s.daily_loss_pct) == (20, 50, D("5"))


def test_portfolio_ids_normalized_and_validated():
    s = Settings.from_env({**VALID, "NEXUS_PORTFOLIOS": " Andreas, partenaire ,andreas"})
    assert s.portfolios == ("andreas", "partenaire")
    for bad in ("", "a", "trop-long-" + "x" * 40, "espace ici", "a,b,c,d,e,f"):
        with pytest.raises(ConfigError, match="NEXUS_PORTFOLIOS"):
            Settings.from_env({**VALID, "NEXUS_PORTFOLIOS": bad})


@pytest.mark.parametrize(
    ("name", "value"),
    [
        ("NEXUS_CAPITAL", "0"),
        ("NEXUS_FEE_PCT", "9"),
        ("NEXUS_POSITION_PCT", "150"),
        ("NEXUS_STOP_LOSS_PCT", "0"),
        ("NEXUS_DAILY_LOSS_PCT", "NaN"),
        ("NEXUS_SMA_FAST", "0"),
    ],
)
def test_simulation_bounds_enforced(name, value):
    with pytest.raises(ConfigError, match=name):
        Settings.from_env({**VALID, name: value})


def test_sma_fast_must_be_below_slow():
    with pytest.raises(ConfigError, match="NEXUS_SMA_FAST"):
        Settings.from_env({**VALID, "NEXUS_SMA_FAST": "50", "NEXUS_SMA_SLOW": "50"})


def test_filtre_de_tendance_configure():
    assert Settings.from_env(VALID).sma_trend == 200
    with pytest.raises(ConfigError, match="NEXUS_SMA_TREND"):
        Settings.from_env({**VALID, "NEXUS_SMA_TREND": "40"})


def test_nouvelles_paires_prises_en_charge_dans_la_limite():
    from nexus_engine.config import MAX_PAIRS, _parse_pairs

    assert _parse_pairs("BTC/EUR,ETH/EUR,SOL/EUR") == ("BTC/EUR", "ETH/EUR", "SOL/EUR")
    for pair in ("XRP/EUR", "ADA/EUR", "LINK/EUR"):
        assert _parse_pairs(pair) == (pair,)
    assert len(_parse_pairs("BTC/EUR,ETH/EUR,SOL/EUR,XRP/EUR,ADA/EUR,LINK/EUR")) == MAX_PAIRS
