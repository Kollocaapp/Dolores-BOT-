"""Chargement et validation de la configuration depuis l'environnement.

Les secrets (URL de base, clé CoinGecko) ne sont jamais affichés : ils sont exclus du repr.
"""

from __future__ import annotations

import os
from collections.abc import Mapping
from dataclasses import dataclass, field
from decimal import Decimal, InvalidOperation

from nexus_engine.market.models import SUPPORTED_PAIRS

ENVIRONMENTS = ("local", "test", "production")
LOG_LEVELS = ("DEBUG", "INFO", "WARNING", "ERROR")
MIN_ITERATION_SECONDS = 10
MAX_ITERATION_SECONDS = 3600
MAX_PAIRS = 3
DEFAULT_PAIRS = ("BTC/EUR", "ETH/EUR")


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

        return cls(
            env=env,
            database_url=database_url,
            iteration_seconds=iteration_seconds,
            log_level=log_level,
            simulation_only=True,
            pairs=pairs,
            price_deviation_pct=price_deviation_pct,
            coingecko_api_key=coingecko_api_key,
        )


def _parse_pairs(raw: str) -> tuple[str, ...]:
    pairs = tuple(dict.fromkeys(p.strip().upper() for p in raw.split(",") if p.strip()))
    if not pairs:
        raise ConfigError("NEXUS_PAIRS doit contenir au moins une paire")
    if len(pairs) > MAX_PAIRS:
        raise ConfigError(f"NEXUS_PAIRS : {MAX_PAIRS} paires maximum en V1")
    unknown = [p for p in pairs if p not in SUPPORTED_PAIRS]
    if unknown:
        raise ConfigError(
            f"NEXUS_PAIRS : paires non prises en charge {unknown} "
            f"(disponibles : {', '.join(SUPPORTED_PAIRS)})"
        )
    return pairs
