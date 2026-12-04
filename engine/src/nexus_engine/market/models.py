"""Modèles de données de marché.

Tous les prix et volumes sont des Decimal : aucun arrondi flottant, résultats reproductibles.
Toutes les dates sont en UTC.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from decimal import Decimal

# Correspondance des paires NEXUS vers les symboles de chaque source.
SUPPORTED_PAIRS: dict[str, dict[str, str]] = {
    "BTC/EUR": {"coinbase": "BTC-EUR", "kraken": "XBTEUR", "coingecko": "bitcoin"},
    "ETH/EUR": {"coinbase": "ETH-EUR", "kraken": "ETHEUR", "coingecko": "ethereum"},
    "SOL/EUR": {"coinbase": "SOL-EUR", "kraken": "SOLEUR", "coingecko": "solana"},
    "XRP/EUR": {"coinbase": "XRP-EUR", "kraken": "XRPEUR", "coingecko": "ripple"},
    "ADA/EUR": {"coinbase": "ADA-EUR", "kraken": "ADAEUR", "coingecko": "cardano"},
    "LINK/EUR": {"coinbase": "LINK-EUR", "kraken": "LINKEUR", "coingecko": "chainlink"},
}

CANDLE_SOURCES = ("coinbase", "kraken")


@dataclass(frozen=True, slots=True)
class Candle:
    source: str
    pair: str
    interval_s: int
    open_time: datetime
    open: Decimal
    high: Decimal
    low: Decimal
    close: Decimal
    volume: Decimal

    @property
    def close_time(self) -> datetime:
        return self.open_time + timedelta(seconds=self.interval_s)


def utc_from_epoch(seconds: int) -> datetime:
    return datetime.fromtimestamp(seconds, tz=UTC)


def canonical_decimal(value: Decimal) -> str:
    """Représentation stable d'un Decimal (53200.00 et 53200 donnent '53200')."""
    text = format(value.normalize(), "f")
    return text if text != "-0" else "0"
