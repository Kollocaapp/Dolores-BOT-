import json
from datetime import UTC, datetime, timedelta
from decimal import Decimal

import httpx
import pytest

from nexus_engine.market.sources import (
    CoinbaseClient,
    CoinGeckoClient,
    KrakenClient,
    SourceError,
    make_http_client,
)

START = datetime(2026, 11, 30, 12, 0, tzinfo=UTC)
END = START + timedelta(minutes=10)
TS = int(START.timestamp())


def client(handler) -> httpx.Client:
    return make_http_client(httpx.MockTransport(handler))


def json_response(payload, status=200):
    return lambda request: httpx.Response(status, text=json.dumps(payload))


# --- Coinbase -------------------------------------------------------------------------------

COINBASE_ROWS = [  # format réel : [heure, bas, haut, ouv., clôt., volume], du plus récent
    [TS + 60, 53191.45, 53211.98, 53204.99, 53211.98, 0.00281214],
    [TS, 53179.2, 53243.99, 53207.3, 53191.28, 1.40595161],
]


def test_coinbase_parses_and_sorts_with_exact_decimals():
    candles = CoinbaseClient(client(json_response(COINBASE_ROWS))).fetch_candles(
        "BTC/EUR", 60, START, END
    )
    assert [c.open_time for c in candles] == [START, START + timedelta(minutes=1)]
    first = candles[0]
    assert (first.open, first.high, first.low, first.close) == (
        Decimal("53207.3"),
        Decimal("53243.99"),
        Decimal("53179.2"),
        Decimal("53191.28"),
    )
    assert first.volume == Decimal("1.40595161")  # aucune perte de précision flottante
    assert first.source == "coinbase" and first.pair == "BTC/EUR"


def test_coinbase_sends_expected_request():
    seen = {}

    def handler(request):
        seen["url"] = request.url
        seen["ua"] = request.headers["user-agent"]
        return httpx.Response(200, text="[]")

    CoinbaseClient(client(handler)).fetch_candles("ETH/EUR", 60, START, END)
    assert seen["url"].path == "/products/ETH-EUR/candles"
    assert seen["url"].params["granularity"] == "60"
    assert seen["ua"].startswith("nexus-engine/")


@pytest.mark.parametrize(
    "handler",
    [
        json_response({"message": "NotFound"}, status=404),
        json_response({"message": "oops"}),  # objet au lieu d'une liste
        json_response([[TS, "x", 1, 1, 1, 1]]),  # valeur non numérique
        json_response([[TS, 1, 1, 1]]),  # colonnes manquantes
        lambda request: httpx.Response(200, text="pas du json"),
    ],
)
def test_coinbase_rejects_bad_responses(handler):
    with pytest.raises(SourceError, match="coinbase"):
        CoinbaseClient(client(handler)).fetch_candles("BTC/EUR", 60, START, END)


def test_coinbase_network_error_is_source_error():
    def handler(request):
        raise httpx.ConnectTimeout("timeout")

    with pytest.raises(SourceError, match="réseau"):
        CoinbaseClient(client(handler)).fetch_candles("BTC/EUR", 60, START, END)


def test_coinbase_rejects_window_too_large_and_bad_interval():
    cb = CoinbaseClient(client(json_response([])))
    with pytest.raises(SourceError, match="fenêtre"):
        cb.fetch_candles("BTC/EUR", 60, START, START + timedelta(minutes=301))
    with pytest.raises(SourceError, match="intervalle"):
        cb.fetch_candles("BTC/EUR", 120, START, END)


def test_unknown_pair_rejected():
    with pytest.raises(SourceError, match="paire"):
        CoinbaseClient(client(json_response([]))).fetch_candles("DOGE/EUR", 60, START, END)


# --- Kraken ---------------------------------------------------------------------------------

KRAKEN_OK = {
    "error": [],
    "result": {
        "XXBTZEUR": [  # [heure, ouv., haut, bas, clôt., vwap, volume, nb] en texte
            [TS - 60, "1", "1", "1", "1", "1", "1", 1],  # avant la fenêtre : filtrée
            [TS, "53373.7", "53373.7", "53342.0", "53342.4", "53353.2", "0.15385510", 29],
            [TS + 60, "53337.4", "53345.3", "53313.1", "53323.1", "53328.8", "0.06134916", 16],
        ],
        "last": TS,
    },
}


def test_kraken_parses_and_filters_window():
    seen = {}

    def handler(request):
        seen["params"] = dict(request.url.params)
        return httpx.Response(200, text=json.dumps(KRAKEN_OK))

    candles = KrakenClient(client(handler)).fetch_candles("BTC/EUR", 60, START, END)
    assert [c.open_time for c in candles] == [START, START + timedelta(minutes=1)]
    assert candles[0].open == Decimal("53373.7")
    assert candles[0].low == Decimal("53342.0")
    assert candles[0].volume == Decimal("0.15385510")
    assert seen["params"] == {"pair": "XBTEUR", "interval": "1", "since": str(TS - 60)}


@pytest.mark.parametrize(
    "payload",
    [
        {"error": ["EQuery:Unknown asset pair"]},
        {"error": [], "result": {"last": TS}},
        {"error": [], "result": {"A": [], "B": [], "last": TS}},
        {"error": [], "result": {"XXBTZEUR": [[TS, "1", "1", "1", "nan?", "1", "1", 1]]}},
    ],
)
def test_kraken_rejects_bad_responses(payload):
    with pytest.raises(SourceError, match="kraken"):
        KrakenClient(client(json_response(payload))).fetch_candles("BTC/EUR", 60, START, END)


def test_kraken_rejects_unsupported_interval():
    with pytest.raises(SourceError, match="intervalle"):
        KrakenClient(client(json_response(KRAKEN_OK))).fetch_candles("BTC/EUR", 90, START, END)


# --- CoinGecko ------------------------------------------------------------------------------

GECKO_OK = {
    "bitcoin": {"eur": 53242, "last_updated_at": TS},
    "ethereum": {"eur": 1487.74, "last_updated_at": TS},
}


def test_coingecko_parses_prices_without_key():
    seen = {}

    def handler(request):
        seen["headers"] = request.headers
        seen["params"] = dict(request.url.params)
        return httpx.Response(200, text=json.dumps(GECKO_OK))

    prices = CoinGeckoClient(client(handler)).fetch_prices(["BTC/EUR", "ETH/EUR"])
    assert prices["BTC/EUR"] == (Decimal("53242"), START)
    assert prices["ETH/EUR"][0] == Decimal("1487.74")
    assert "x-cg-demo-api-key" not in seen["headers"]
    assert seen["params"]["ids"] == "bitcoin,ethereum"
    assert seen["params"]["vs_currencies"] == "eur"


def test_coingecko_sends_key_when_configured():
    seen = {}

    def handler(request):
        seen["key"] = request.headers.get("x-cg-demo-api-key")
        return httpx.Response(200, text=json.dumps(GECKO_OK))

    CoinGeckoClient(client(handler), api_key="demo-key").fetch_prices(["BTC/EUR"])
    assert seen["key"] == "demo-key"


def test_coingecko_missing_price_is_error():
    with pytest.raises(SourceError, match="ETH/EUR"):
        CoinGeckoClient(client(json_response({"bitcoin": GECKO_OK["bitcoin"]}))).fetch_prices(
            ["BTC/EUR", "ETH/EUR"]
        )
