"""Accès base sur un vrai PostgreSQL avec les migrations appliquées.

Chaque test s'exécute dans une transaction annulée à la fin : la base reste propre.
"""

import os
from dataclasses import replace
from datetime import timedelta
from decimal import Decimal

import psycopg
import pytest

from factories import T0, candle, series
from nexus_engine.backtest.report import data_hash, run_backtest
from nexus_engine.market.quality import QualityIssue
from nexus_engine.repository import (
    insert_backtest_run,
    insert_candle_batches,
    insert_candles,
    insert_quality_events,
    load_candles,
)

DB_URL = os.environ.get("NEXUS_TEST_DATABASE_URL")
# Paire réservée aux tests : aucune collision possible avec des données réelles.
P = "ZZTEST/EUR"

pytestmark = [
    pytest.mark.integration,
    pytest.mark.skipif(not DB_URL, reason="NEXUS_TEST_DATABASE_URL non défini"),
]


@pytest.fixture
def conn():
    connection = psycopg.connect(DB_URL)
    try:
        yield connection
    finally:
        connection.rollback()
        connection.close()


def test_insert_is_idempotent_and_load_round_trips_exactly(conn):
    candles = [
        candle(i, pair=P, o=Decimal("53191.45"), c=Decimal("53204.99"), v="0.00281214")
        for i in range(5)
    ]
    assert insert_candles(conn, candles) == 5
    assert insert_candles(conn, candles) == 0  # relancer ne crée aucun doublon
    loaded = load_candles(conn, "coinbase", P, 3600, T0, T0 + timedelta(days=1))
    assert loaded == candles
    assert data_hash(loaded) == data_hash(candles)


def test_load_filters_series_and_period(conn):
    insert_candles(
        conn,
        [
            candle(0, pair=P),
            candle(1, pair=P),
            candle(2, pair=P),
            candle(0, pair=P, source="kraken"),
        ],
    )
    loaded = load_candles(
        conn, "coinbase", P, 3600, T0 + timedelta(hours=1), T0 + timedelta(hours=2)
    )
    assert [c.open_time for c in loaded] == [T0 + timedelta(hours=1)]


@pytest.mark.parametrize(
    "bad",
    [
        candle(0, pair=P, o=100, h=50, low=40, c=45),  # prix incohérents
        replace(candle(0, pair=P), open_time=T0 + timedelta(seconds=7)),  # heure non alignée
        replace(candle(0, pair=P), source="binance"),  # source non autorisée
        replace(candle(0, pair=P), volume=Decimal("-1")),
    ],
)
def test_database_rejects_invalid_candles(conn, bad):
    with pytest.raises(psycopg.errors.CheckViolation):
        insert_candles(conn, [bad])


def test_quality_events_stored(conn):
    issues = [QualityIssue("gap", "coinbase", P, {"missing_candles": 2})]
    assert insert_quality_events(conn, issues) == 1
    with conn.cursor() as cur:
        cur.execute("select kind, detail from public.data_quality_events order by id desc limit 1")
        assert cur.fetchone() == ("gap", {"missing_candles": 2})


def test_backtest_from_database_is_reproducible_and_stored(conn):
    import math

    closes = [round(100 + 15 * math.sin(i / 12), 2) for i in range(200)]
    insert_candles(conn, series(closes, pair=P))
    loaded = load_candles(conn, "coinbase", P, 3600, T0, T0 + timedelta(days=30))
    report_a = run_backtest(loaded, fast=10, slow=30, random_seeds=10)
    report_b = run_backtest(
        load_candles(conn, "coinbase", P, 3600, T0, T0 + timedelta(days=30)),
        fast=10,
        slow=30,
        random_seeds=10,
    )
    assert report_a["result_hash"] == report_b["result_hash"]

    run_id = insert_backtest_run(conn, report_a)
    with conn.cursor() as cur:
        cur.execute(
            "select data_hash, result_hash, result from public.backtest_runs where id = %s",
            (run_id,),
        )
        stored = cur.fetchone()
    assert stored[0] == report_a["data_hash"]
    assert stored[1] == report_a["result_hash"]
    assert stored[2] == report_a["result"]


def test_candle_bound_anomalies_are_recorded_once_but_repeating_ones_every_time(conn):
    gap = QualityIssue("gap", "coinbase", P, {"after": "2026-11-01T10:00:00+00:00", "missing": 2})
    other_gap = QualityIssue(
        "gap", "coinbase", P, {"after": "2026-11-01T11:00:00+00:00", "missing": 1}
    )
    assert insert_quality_events(conn, [gap, gap, other_gap]) == 2  # doublon dans le lot ignoré
    assert insert_quality_events(conn, [gap]) == 0  # relue à l'itération suivante : ignorée
    down = QualityIssue("source_error", "kraken", P, {"error": "HTTP 503"})
    assert insert_quality_events(conn, [down]) == 1
    assert insert_quality_events(conn, [down]) == 1  # une panne qui dure reste tracée
    with conn.cursor() as cur:
        cur.execute("select count(*) from public.data_quality_events where pair = %s", (P,))
        assert cur.fetchone()[0] == 4


def test_batched_insert_counts_like_one_insert_per_series(conn):
    """Une instruction pour toutes les séries : mêmes lignes, mêmes comptes qu'en série."""
    a = [candle(i, pair=P, source="coinbase") for i in range(4)]
    b = [candle(i, pair=P, source="kraken") for i in range(3)]
    assert insert_candles(conn, a[:2]) == 2  # déjà présentes : non comptées
    counts = insert_candle_batches(conn, {"coinbase:x": a, "kraken:x": b, "vide": []})
    assert counts == {"coinbase:x": 2, "kraken:x": 3, "vide": 0}
    assert insert_candle_batches(conn, {"coinbase:x": a, "kraken:x": b}) == {
        "coinbase:x": 0,
        "kraken:x": 0,
    }
    end = T0 + timedelta(days=1)
    assert load_candles(conn, "coinbase", P, 3600, T0, end) == a
    assert load_candles(conn, "kraken", P, 3600, T0, end) == b
