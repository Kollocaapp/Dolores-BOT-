"""Clients des API publiques de marché. Aucune clé de trading, lecture seule.

Chaque client lève SourceError pour toute réponse inattendue : une donnée douteuse
n'est jamais transmise au reste du moteur.
"""

from __future__ import annotations

import json
from datetime import datetime
from decimal import Decimal, InvalidOperation
from typing import Any

import httpx

from nexus_engine import __version__
from nexus_engine.market.models import SUPPORTED_PAIRS, Candle, utc_from_epoch

USER_AGENT = f"nexus-engine/{__version__}"
DEFAULT_TIMEOUT = httpx.Timeout(10.0)


class SourceError(Exception):
    """Source indisponible ou réponse invalide."""

    def __init__(self, source: str, message: str) -> None:
        super().__init__(f"{source} : {message}")
        self.source = source


def make_http_client(transport: httpx.BaseTransport | None = None) -> httpx.Client:
    return httpx.Client(
        timeout=DEFAULT_TIMEOUT,
        headers={"User-Agent": USER_AGENT, "Accept": "application/json"},
        transport=transport,
    )


def _symbol(pair: str, source: str) -> str:
    try:
        return SUPPORTED_PAIRS[pair][source]
    except KeyError:
        raise SourceError(source, f"paire non prise en charge : {pair}") from None


def _get_json(http: httpx.Client, source: str, url: str, **kwargs: Any) -> Any:
    try:
        response = http.get(url, **kwargs)
    except httpx.HTTPError as exc:
        raise SourceError(source, f"erreur réseau ({type(exc).__name__})") from exc
    if response.status_code != 200:
        raise SourceError(source, f"HTTP {response.status_code}")
    try:
        # Les nombres JSON deviennent des Decimal, sans passer par des flottants.
        return json.loads(response.text, parse_float=Decimal)
    except ValueError as exc:
        raise SourceError(source, "réponse JSON invalide") from exc


def _dec(value: Any) -> Decimal:
    if isinstance(value, bool):
        raise InvalidOperation
    result = Decimal(str(value)) if isinstance(value, int | str) else value
    if not isinstance(result, Decimal) or not result.is_finite():
        raise InvalidOperation
    return result


class CoinbaseClient:
    """Coinbase Exchange, données publiques. Bougies : [heure, bas, haut, ouv., clôt., volume]."""

    name = "coinbase"
    base_url = "https://api.exchange.coinbase.com"
    granularities = frozenset({60, 300, 900, 3600, 21600, 86400})
    max_candles = 300

    def __init__(self, http: httpx.Client) -> None:
        self.http = http

    def fetch_candles(
        self, pair: str, interval_s: int, start: datetime, end: datetime
    ) -> list[Candle]:
        if interval_s not in self.granularities:
            raise SourceError(self.name, f"intervalle non pris en charge : {interval_s}")
        if (end - start).total_seconds() / interval_s > self.max_candles:
            raise SourceError(self.name, f"fenêtre trop large (max {self.max_candles} bougies)")
        data = _get_json(
            self.http,
            self.name,
            f"{self.base_url}/products/{_symbol(pair, self.name)}/candles",
            params={
                "granularity": interval_s,
                "start": start.isoformat(),
                "end": end.isoformat(),
            },
        )
        if not isinstance(data, list):
            raise SourceError(self.name, "format inattendu (liste attendue)")
        candles = []
        for row in data:
            try:
                ts, low, high, open_, close, volume = row
                if not isinstance(ts, int) or isinstance(ts, bool):
                    raise InvalidOperation
                candles.append(
                    Candle(
                        source=self.name,
                        pair=pair,
                        interval_s=interval_s,
                        open_time=utc_from_epoch(ts),
                        open=_dec(open_),
                        high=_dec(high),
                        low=_dec(low),
                        close=_dec(close),
                        volume=_dec(volume),
                    )
                )
            except (ValueError, TypeError, InvalidOperation):
                raise SourceError(self.name, "bougie mal formée") from None
        candles.sort(key=lambda c: c.open_time)
        return [c for c in candles if start <= c.open_time <= end]


class KrakenClient:
    """Kraken, données publiques. Bougies : [heure, ouv., haut, bas, clôt., vwap, volume, nb].

    Kraken ne renvoie que les 720 bougies les plus récentes : utilisé comme source de
    secours et de contrôle croisé, pas pour l'historique long.
    """

    name = "kraken"
    base_url = "https://api.kraken.com/0/public"
    intervals_min = frozenset({1, 5, 15, 30, 60, 240, 1440, 10080})

    def __init__(self, http: httpx.Client) -> None:
        self.http = http

    def fetch_candles(
        self, pair: str, interval_s: int, start: datetime, end: datetime
    ) -> list[Candle]:
        if interval_s % 60 or interval_s // 60 not in self.intervals_min:
            raise SourceError(self.name, f"intervalle non pris en charge : {interval_s}")
        data = _get_json(
            self.http,
            self.name,
            f"{self.base_url}/OHLC",
            params={
                "pair": _symbol(pair, self.name),
                "interval": interval_s // 60,
                "since": int(start.timestamp()) - interval_s,
            },
        )
        if not isinstance(data, dict):
            raise SourceError(self.name, "format inattendu (objet attendu)")
        if data.get("error"):
            raise SourceError(self.name, f"erreur API : {data['error']}")
        result = data.get("result")
        series = [v for k, v in result.items() if k != "last"] if isinstance(result, dict) else []
        if len(series) != 1 or not isinstance(series[0], list):
            raise SourceError(self.name, "format inattendu (série OHLC)")
        candles = []
        for row in series[0]:
            try:
                ts, open_, high, low, close, _vwap, volume, _count = row
                if not isinstance(ts, int) or isinstance(ts, bool):
                    raise InvalidOperation
                candles.append(
                    Candle(
                        source=self.name,
                        pair=pair,
                        interval_s=interval_s,
                        open_time=utc_from_epoch(ts),
                        open=_dec(open_),
                        high=_dec(high),
                        low=_dec(low),
                        close=_dec(close),
                        volume=_dec(volume),
                    )
                )
            except (ValueError, TypeError, InvalidOperation):
                raise SourceError(self.name, "bougie mal formée") from None
        candles.sort(key=lambda c: c.open_time)
        return [c for c in candles if start <= c.open_time <= end]


class CoinGeckoClient:
    """CoinGecko : prix agrégé de référence, pour le contrôle croisé uniquement."""

    name = "coingecko"
    base_url = "https://api.coingecko.com/api/v3"

    def __init__(self, http: httpx.Client, api_key: str | None = None) -> None:
        self.http = http
        self.api_key = api_key

    def fetch_prices(self, pairs: list[str]) -> dict[str, tuple[Decimal, datetime]]:
        ids = {pair: _symbol(pair, self.name) for pair in pairs}
        currencies = sorted({pair.split("/")[1].lower() for pair in pairs})
        headers = {"x-cg-demo-api-key": self.api_key} if self.api_key else {}
        data = _get_json(
            self.http,
            self.name,
            f"{self.base_url}/simple/price",
            params={
                "ids": ",".join(sorted(set(ids.values()))),
                "vs_currencies": ",".join(currencies),
                "include_last_updated_at": "true",
            },
            headers=headers,
        )
        if not isinstance(data, dict):
            raise SourceError(self.name, "format inattendu (objet attendu)")
        prices = {}
        for pair, coin_id in ids.items():
            quote = pair.split("/")[1].lower()
            try:
                entry = data[coin_id]
                price = _dec(entry[quote])
                updated = entry["last_updated_at"]
                if not isinstance(updated, int) or isinstance(updated, bool):
                    raise InvalidOperation
                prices[pair] = (price, utc_from_epoch(updated))
            except (KeyError, TypeError, InvalidOperation):
                raise SourceError(self.name, f"prix manquant pour {pair}") from None
        return prices
