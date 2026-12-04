import threading
import time
from datetime import timedelta
from decimal import Decimal

import pytest

from factories import T0, candle
from nexus_engine.market.collector import Collector, backfill
from nexus_engine.market.sources import SourceError

NOW = T0 + timedelta(minutes=10)


class FakeSource:
    def __init__(self, name, candles=None, error=None):
        self.name = name
        self.candles = candles or []
        self.error = error
        self.calls = []

    def fetch_candles(self, pair, interval_s, start, end):
        self.calls.append((pair, interval_s, start, end))
        if self.error:
            raise SourceError(self.name, self.error)
        return [c for c in self.candles if c.pair == pair and start <= c.open_time <= end]


class FakeReference:
    name = "coingecko"

    def __init__(self, prices=None, error=None):
        self.prices = prices or {}
        self.error = error

    def fetch_prices(self, pairs):
        if self.error:
            raise SourceError(self.name, self.error)
        return {p: (Decimal(v), NOW) for p, v in self.prices.items() if p in pairs}


class FakeStore:
    def __init__(self):
        self.rows = {}
        self.issues = []

    def insert_candles(self, candles):
        before = len(self.rows)
        for c in candles:
            self.rows.setdefault((c.source, c.pair, c.interval_s, c.open_time), c)
        return len(self.rows) - before

    def record_issues(self, issues):
        self.issues.extend(issues)
        return len(issues)

    def save_collection(self, batches, issues):
        self.saves = getattr(self, "saves", 0) + 1
        counts = {key: self.insert_candles(batch) for key, batch in batches.items()}
        if issues:
            self.record_issues(issues)
        return counts


def minute_candles(source, closes, pair="BTC/EUR"):
    """Bougies d'une minute ; la dernière est en cours à NOW (index 10)."""
    return [candle(i, o=c, source=source, pair=pair, interval_s=60) for i, c in enumerate(closes)]


def kinds(issues):
    return sorted(i.kind for i in issues)


def make(sources, store, reference=None):
    return Collector(
        sources, store, ["BTC/EUR"], reference=reference, clock=lambda: NOW, interval_s=60
    )


def test_collects_only_closed_candles_from_both_sources():
    closes = [100] * 11  # index 10 : bougie en cours à NOW, jamais stockée
    store = FakeStore()
    report = make(
        [
            FakeSource("coinbase", minute_candles("coinbase", closes)),
            FakeSource("kraken", minute_candles("kraken", closes)),
        ],
        store,
    ).collect_once()
    assert report.inserted == {"coinbase:BTC/EUR": 10, "kraken:BTC/EUR": 10}
    assert report.issues == []
    assert max(k[3] for k in store.rows) == T0 + timedelta(minutes=9)


def test_second_run_inserts_nothing_new():
    store = FakeStore()
    sources = [FakeSource("coinbase", minute_candles("coinbase", [100] * 11))]
    make(sources, store).collect_once()
    assert make(sources, store).collect_once().inserted == {"coinbase:BTC/EUR": 0}


def test_source_error_recorded_and_other_source_still_collected():
    store = FakeStore()
    report = make(
        [
            FakeSource("coinbase", error="HTTP 503"),
            FakeSource("kraken", minute_candles("kraken", [100] * 11)),
        ],
        store,
    ).collect_once()
    assert report.inserted == {"kraken:BTC/EUR": 10}
    assert kinds(store.issues) == ["source_error"]
    assert store.issues[0].source == "coinbase"


def test_price_deviation_between_sources_detected():
    store = FakeStore()
    make(
        [
            FakeSource("coinbase", minute_candles("coinbase", [100] * 11)),
            FakeSource("kraken", minute_candles("kraken", [100] * 9 + [102, 102])),
        ],
        store,
    ).collect_once()
    deviations = [i for i in store.issues if i.kind == "price_deviation"]
    assert len(deviations) == 1
    assert deviations[0].detail["sources"] == ["coinbase", "kraken"]


def test_small_deviation_tolerated():
    store = FakeStore()
    make(
        [
            FakeSource("coinbase", minute_candles("coinbase", [100] * 11)),
            FakeSource("kraken", minute_candles("kraken", [100] * 9 + [100.5, 100.5])),
        ],
        store,
    ).collect_once()
    assert store.issues == []


def test_reference_price_deviation_and_reference_error():
    store = FakeStore()
    source = FakeSource("coinbase", minute_candles("coinbase", [100] * 11))
    make([source], store, FakeReference({"BTC/EUR": "103"})).collect_once()
    assert kinds(store.issues) == ["price_deviation"]
    assert store.issues[0].detail["reference"] == "coingecko"

    store = FakeStore()
    make([source], store, FakeReference(error="HTTP 429")).collect_once()
    assert kinds(store.issues) == ["source_error"]


def test_stale_source_reported():
    store = FakeStore()
    stale = minute_candles("coinbase", [100] * 5)  # dernière bougie close à T0 + 5 min
    make([FakeSource("coinbase", stale)], store).collect_once()
    assert kinds(store.issues) == ["stale"]
    assert store.issues[0].detail["age_s"] == 300


def test_empty_source_reported_as_stale():
    store = FakeStore()
    make([FakeSource("coinbase", [])], store).collect_once()
    assert kinds(store.issues) == ["stale"]


def test_invalid_candles_never_stored():
    bad = candle(3, o=100, h=50, low=40, c=45, interval_s=60)
    good = [c for c in minute_candles("coinbase", [100] * 11) if c.open_time != bad.open_time]
    store = FakeStore()
    make([FakeSource("coinbase", [*good, bad])], store).collect_once()
    assert (bad.source, bad.pair, 60, bad.open_time) not in store.rows
    assert "invalid_candle" in kinds(store.issues)


def test_backfill_uses_windows_and_is_idempotent():
    history = [candle(i, o=100 + i % 3) for i in range(700)]  # bougies d'une heure
    source = FakeSource("coinbase", history)
    store = FakeStore()
    pauses = []
    end = T0 + timedelta(hours=700)

    inserted, issues = backfill(
        source, store, "BTC/EUR", 3600, T0, end, sleep=pauses.append, clock=lambda: end
    )
    assert inserted == 700
    assert issues == []
    assert len(source.calls) == 3  # 300 + 300 + 100 bougies
    assert len(pauses) == 2
    assert all(
        (call_end - call_start) <= timedelta(hours=299)
        for _, _, call_start, call_end in source.calls
    )

    again, _ = backfill(
        source, store, "BTC/EUR", 3600, T0, end, sleep=pauses.append, clock=lambda: end
    )
    assert again == 0


# --- collecte en parallèle, écriture unique (mêmes résultats qu'en séquentiel) ----------------


class SlowSource(FakeSource):
    """Source qui attend avant de répondre et mesure les appels simultanés."""

    def __init__(self, name, candles, delay, tracker):
        super().__init__(name, candles)
        self.delay, self.tracker = delay, tracker
        self.active = self.max_active = 0
        self.lock = threading.Lock()

    def fetch_candles(self, pair, interval_s, start, end):
        with self.lock:
            self.active += 1
            self.max_active = max(self.max_active, self.active)
        self.tracker.enter()
        try:
            time.sleep(self.delay)
            return super().fetch_candles(pair, interval_s, start, end)
        finally:
            self.tracker.leave()
            with self.lock:
                self.active -= 1


class Tracker:
    def __init__(self):
        self.lock = threading.Lock()
        self.active = self.max_active = 0

    def enter(self):
        with self.lock:
            self.active += 1
            self.max_active = max(self.max_active, self.active)

    def leave(self):
        with self.lock:
            self.active -= 1


PAIRS = ["BTC/EUR", "ETH/EUR"]


def two_pair_candles(source):
    return minute_candles(source, [100] * 11) + minute_candles(source, [50] * 11, pair="ETH/EUR")


def test_sources_are_fetched_in_parallel_but_one_request_at_a_time_per_source():
    tracker = Tracker()
    sources = [
        SlowSource(name, two_pair_candles(name), 0.1, tracker) for name in ("coinbase", "kraken")
    ]
    collector = Collector(sources, FakeStore(), PAIRS, clock=lambda: NOW, interval_s=60)
    started = time.monotonic()
    report = collector.collect_once()
    elapsed = time.monotonic() - started

    assert tracker.max_active == 2  # les deux sources en même temps
    assert all(s.max_active == 1 for s in sources)  # jamais deux appels à la même source
    assert [c[0] for c in sources[0].calls] == PAIRS  # paires dans l'ordre, comme avant
    assert elapsed < 0.35  # séquentiel : 4 x 0,1 s
    assert report.inserted == {
        "coinbase:BTC/EUR": 10,
        "kraken:BTC/EUR": 10,
        "coinbase:ETH/EUR": 10,
        "kraken:ETH/EUR": 10,
    }


def test_collection_is_written_once_with_issues_in_original_order():
    store = FakeStore()
    sources = [
        FakeSource("coinbase", error="HTTP 503"),
        FakeSource("kraken", minute_candles("kraken", [100] * 5)),  # en retard
    ]
    collector = Collector(
        sources,
        store,
        PAIRS,
        reference=FakeReference(error="HTTP 429"),
        clock=lambda: NOW,
        interval_s=60,
    )
    report = collector.collect_once()
    assert store.saves == 1
    # Ordre d'origine : paire par paire, source par source, puis la référence.
    assert [(i.kind, i.source, i.pair) for i in store.issues] == [
        ("source_error", "coinbase", "BTC/EUR"),
        ("stale", "kraken", "BTC/EUR"),
        ("source_error", "coinbase", "ETH/EUR"),
        ("stale", "kraken", "ETH/EUR"),
        ("source_error", "coingecko", None),
    ]
    assert report.issues == store.issues
    assert report.inserted == {"kraken:BTC/EUR": 5, "kraken:ETH/EUR": 0}


def test_unexpected_source_failure_propagates_and_writes_nothing():
    class Broken(FakeSource):
        def fetch_candles(self, pair, interval_s, start, end):
            raise RuntimeError("bug")

    store = FakeStore()
    collector = Collector(
        [FakeSource("coinbase", minute_candles("coinbase", [100] * 11)), Broken("kraken")],
        store,
        ["BTC/EUR"],
        clock=lambda: NOW,
        interval_s=60,
    )
    with pytest.raises(RuntimeError):
        collector.collect_once()
    assert store.rows == {} and store.issues == []  # relu sans perte à l'itération suivante
