"""Chargement et validation de la configuration depuis l'environnement.

Les secrets (URL de base, clé CoinGecko) ne sont jamais affichés : ils sont exclus du repr.
"""

from __future__ import annotations

import os
import re
from collections.abc import Mapping
from dataclasses import dataclass, field
from decimal import Decimal, InvalidOperation

from nexus_engine.backtest.simulation import SimulationParams
from nexus_engine.market.models import SUPPORTED_PAIRS

ENVIRONMENTS = ("local", "test", "production")
LOG_LEVELS = ("DEBUG", "INFO", "WARNING", "ERROR")
MIN_ITERATION_SECONDS = 10
MAX_ITERATION_SECONDS = 3600
MAX_PAIRS = 6
DEFAULT_PAIRS = ("BTC/EUR", "ETH/EUR")
DEFAULT_PORTFOLIOS = ("utilisateur-1",)
MAX_PORTFOLIOS = 5
PORTFOLIO_ID = re.compile(r"^[a-z0-9-]{3,40}$")


class ConfigError(ValueError):
    """Configuration absente ou invalide."""


@dataclass(frozen=True)
class Settings:
    env: str
    database_url: str = field(repr=False)
    iteration_seconds: int = 60
    log_level: str = "INFO"
    simulation_only: bool = True
    pairs: tuple[str, ...] = DEFAULT_PAIRS
    price_deviation_pct: Decimal = Decimal("1")
    coingecko_api_key: str | None = field(default=None, repr=False)
    portfolios: tuple[str, ...] = DEFAULT_PORTFOLIOS
    capital: Decimal = Decimal("1000")
    fee_pct: Decimal = Decimal("0.6")
    slippage_pct: Decimal = Decimal("0.1")
    position_pct: Decimal = Decimal("20")
    stop_loss_pct: Decimal = Decimal("5")
    daily_loss_pct: Decimal = Decimal("5")
    sma_fast: int = 20
    sma_slow: int = 50
    sma_trend: int = 200
    strategy: str = "cassure"  # « cassure » (Turtle 20 j) ou « moyennes » (20/50 + filtre)
    breakout_entry: int = 480
    breakout_exit: int = 240
    telegram_bot_token: str | None = field(default=None, repr=False)
    telegram_chat_id: str | None = field(default=None, repr=False)
    vapid_private_key: str | None = field(default=None, repr=False)
    panel_url: str = "https://nexus-panel-kolloca.vercel.app"

    def simulation_params(self) -> SimulationParams:
        return SimulationParams(
            initial_capital=self.capital,
            fee_rate=self.fee_pct / 100,
            slippage_rate=self.slippage_pct / 100,
            position_fraction=self.position_pct / 100,
            stop_loss_pct=self.stop_loss_pct / 100,
        )

    @classmethod
    def from_env(cls, environ: Mapping[str, str] | None = None) -> Settings:
        environ = os.environ if environ is None else environ

        env = environ.get("NEXUS_ENV", "local").strip().lower()
        if env not in ENVIRONMENTS:
            raise ConfigError(f"NEXUS_ENV doit valoir {', '.join(ENVIRONMENTS)} (reçu : {env!r})")

        database_url = environ.get("NEXUS_DATABASE_URL", "").strip()
        if not database_url:
            raise ConfigError("NEXUS_DATABASE_URL est obligatoire")
        if not database_url.startswith(("postgresql://", "postgres://")):
            raise ConfigError("NEXUS_DATABASE_URL doit commencer par postgresql://")

        raw_interval = environ.get("NEXUS_ITERATION_SECONDS", "60").strip()
        try:
            iteration_seconds = int(raw_interval)
        except ValueError:
            raise ConfigError(
                f"NEXUS_ITERATION_SECONDS doit être un entier (reçu : {raw_interval!r})"
            ) from None
        if not MIN_ITERATION_SECONDS <= iteration_seconds <= MAX_ITERATION_SECONDS:
            raise ConfigError(
                f"NEXUS_ITERATION_SECONDS doit être entre {MIN_ITERATION_SECONDS} "
                f"et {MAX_ITERATION_SECONDS} (reçu : {iteration_seconds})"
            )

        log_level = environ.get("NEXUS_LOG_LEVEL", "INFO").strip().upper()
        if log_level not in LOG_LEVELS:
            raise ConfigError(f"NEXUS_LOG_LEVEL doit valoir {', '.join(LOG_LEVELS)}")

        # Garde-fou : la V1 est en simulation uniquement. Toute autre valeur bloque.
        simulation_only = environ.get("NEXUS_SIMULATION_ONLY", "true").strip().lower()
        if simulation_only != "true":
            raise ConfigError(
                "NEXUS_SIMULATION_ONLY doit valoir true : le trading réel est hors périmètre"
            )

        pairs = _parse_pairs(environ.get("NEXUS_PAIRS", ",".join(DEFAULT_PAIRS)))

        raw_dev = environ.get("NEXUS_PRICE_DEVIATION_PCT", "1").strip()
        try:
            price_deviation_pct = Decimal(raw_dev)
        except InvalidOperation:
            raise ConfigError("NEXUS_PRICE_DEVIATION_PCT doit être un nombre") from None
        if not price_deviation_pct.is_finite() or not Decimal("0") < price_deviation_pct <= 50:
            raise ConfigError("NEXUS_PRICE_DEVIATION_PCT doit être entre 0 (exclu) et 50")

        coingecko_api_key = environ.get("NEXUS_COINGECKO_API_KEY", "").strip() or None

        portfolios = _parse_portfolios(
            environ.get("NEXUS_PORTFOLIOS", ",".join(DEFAULT_PORTFOLIOS))
        )
        capital = _number(environ, "NEXUS_CAPITAL", "1000", Decimal("1"), Decimal("1000000000"))
        fee_pct = _number(environ, "NEXUS_FEE_PCT", "0.6", Decimal("0"), Decimal("5"))
        slippage_pct = _number(environ, "NEXUS_SLIPPAGE_PCT", "0.1", Decimal("0"), Decimal("5"))
        position_pct = _number(environ, "NEXUS_POSITION_PCT", "20", Decimal("0.1"), Decimal("100"))
        stop_loss_pct = _number(environ, "NEXUS_STOP_LOSS_PCT", "5", Decimal("0.1"), Decimal("50"))
        daily_loss_pct = _number(
            environ, "NEXUS_DAILY_LOSS_PCT", "5", Decimal("0.1"), Decimal("50")
        )
        sma_fast = _integer(environ, "NEXUS_SMA_FAST", "20", 1, 500)
        sma_slow = _integer(environ, "NEXUS_SMA_SLOW", "50", 2, 1000)
        if sma_fast >= sma_slow:
            raise ConfigError("NEXUS_SMA_FAST doit être inférieur à NEXUS_SMA_SLOW")
        sma_trend = _integer(environ, "NEXUS_SMA_TREND", "200", 3, 2000)
        if sma_trend <= sma_slow:
            raise ConfigError("NEXUS_SMA_TREND doit être supérieur à NEXUS_SMA_SLOW")

        telegram_bot_token = environ.get("NEXUS_TELEGRAM_BOT_TOKEN", "").strip() or None
        telegram_chat_id = environ.get("NEXUS_TELEGRAM_CHAT_ID", "").strip() or None
        if bool(telegram_bot_token) != bool(telegram_chat_id):
            raise ConfigError(
                "NEXUS_TELEGRAM_BOT_TOKEN et NEXUS_TELEGRAM_CHAT_ID vont ensemble : "
                "renseigner les deux, ou aucun"
            )

        vapid_private_key = environ.get("NEXUS_VAPID_PRIVATE_KEY", "").strip() or None
        panel_url = environ.get("NEXUS_PANEL_URL", "https://nexus-panel-kolloca.vercel.app").strip()
        if not panel_url.startswith("https://"):
            raise ConfigError("NEXUS_PANEL_URL doit commencer par https://")

        strategy = environ.get("NEXUS_STRATEGY", "cassure").strip() or "cassure"
        if strategy not in ("cassure", "moyennes"):
            raise ConfigError("NEXUS_STRATEGY doit valoir « cassure » ou « moyennes »")
        breakout_entry = _integer(environ, "NEXUS_BREAKOUT_ENTRY", "480", 2, 2000)
        breakout_exit = _integer(environ, "NEXUS_BREAKOUT_EXIT", "240", 2, 2000)
        if breakout_exit > breakout_entry:
            raise ConfigError("NEXUS_BREAKOUT_EXIT ne doit pas dépasser NEXUS_BREAKOUT_ENTRY")

        return cls(
            env=env,
            database_url=database_url,
            iteration_seconds=iteration_seconds,
            log_level=log_level,
            simulation_only=True,
            pairs=pairs,
            price_deviation_pct=price_deviation_pct,
            coingecko_api_key=coingecko_api_key,
            portfolios=portfolios,
            capital=capital,
            fee_pct=fee_pct,
            slippage_pct=slippage_pct,
            position_pct=position_pct,
            stop_loss_pct=stop_loss_pct,
            daily_loss_pct=daily_loss_pct,
            sma_fast=sma_fast,
            sma_slow=sma_slow,
            sma_trend=sma_trend,
            strategy=strategy,
            breakout_entry=breakout_entry,
            breakout_exit=breakout_exit,
            telegram_bot_token=telegram_bot_token,
            telegram_chat_id=telegram_chat_id,
            vapid_private_key=vapid_private_key,
            panel_url=panel_url,
        )


def _number(
    environ: Mapping[str, str], name: str, default: str, low: Decimal, high: Decimal
) -> Decimal:
    raw = environ.get(name, default).strip()
    try:
        value = Decimal(raw)
    except InvalidOperation:
        raise ConfigError(f"{name} doit être un nombre (reçu : {raw!r})") from None
    if not value.is_finite() or not low <= value <= high:
        raise ConfigError(f"{name} doit être entre {low} et {high} (reçu : {raw})")
    return value


def _integer(environ: Mapping[str, str], name: str, default: str, low: int, high: int) -> int:
    raw = environ.get(name, default).strip()
    try:
        value = int(raw)
    except ValueError:
        raise ConfigError(f"{name} doit être un entier (reçu : {raw!r})") from None
    if not low <= value <= high:
        raise ConfigError(f"{name} doit être entre {low} et {high} (reçu : {value})")
    return value


def _parse_portfolios(raw: str) -> tuple[str, ...]:
    ids = tuple(dict.fromkeys(p.strip().lower() for p in raw.split(",") if p.strip()))
    if not 1 <= len(ids) <= MAX_PORTFOLIOS:
        raise ConfigError(f"NEXUS_PORTFOLIOS : entre 1 et {MAX_PORTFOLIOS} portefeuilles")
    invalid = [i for i in ids if not PORTFOLIO_ID.match(i)]
    if invalid:
        raise ConfigError(
            f"NEXUS_PORTFOLIOS : identifiants invalides {invalid} "
            "(lettres minuscules, chiffres et tirets, 3 à 40 caractères)"
        )
    return ids


def _parse_pairs(raw: str) -> tuple[str, ...]:
    pairs = tuple(dict.fromkeys(p.strip().upper() for p in raw.split(",") if p.strip()))
    if not pairs:
        raise ConfigError("NEXUS_PAIRS doit contenir au moins une paire")
    if len(pairs) > MAX_PAIRS:
        raise ConfigError(f"NEXUS_PAIRS : {MAX_PAIRS} paires maximum")
    unknown = [p for p in pairs if p not in SUPPORTED_PAIRS]
    if unknown:
        raise ConfigError(
            f"NEXUS_PAIRS : paires non prises en charge {unknown} "
            f"(disponibles : {', '.join(SUPPORTED_PAIRS)})"
        )
    return pairs
