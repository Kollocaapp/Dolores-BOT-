"""Collecte des bougies et contrôles croisés.

Chaque itération récupère les bougies récentes de chaque source et de chaque paire,
garde uniquement les bougies terminées et valides, les stocke sans doublon, puis
compare les sources entre elles et au prix de référence CoinGecko.

Les deux sources sont stockées : la bascule vers la source de secours se fait à la
lecture (phase 2), sans perte de données si l'une tombe.
"""

from __future__ import annotations

import logging
import time
from collections.abc import Callable, Mapping, Sequence
from concurrent.futures import Future, ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Protocol

from nexus_engine.market.models import Candle
from nexus_engine.market.quality import (
    QualityIssue,
    check_candles,
    closed_only,
    data_age_s,
    deviation_pct,
)
from nexus_engine.market.sources import SourceError

log = logging.getLogger("nexus_engine.collector")

COLLECT_INTERVAL_S = 60
LOOKBACK_CANDLES = 10
# Une source dont la dernière bougie terminée date de plus de 2 intervalles est en retard.
STALE_AFTER_INTERVALS = 2


class CandleSource(Protocol):
    name: str

    def fetch_candles(
        self, pair: str, interval_s: int, start: datetime, end: datetime
    ) -> list[Candle]: ...


class ReferencePriceSource(Protocol):
    name: str

    def fetch_prices(self, pairs: list[str]) -> dict[str, tuple[Decimal, datetime]]: ...


class Store(Protocol):
    def insert_candles(self, candles: Sequence[Candle]) -> int: ...

    def record_issues(self, issues: Sequence[QualityIssue]) -> int: ...


class CollectionStore(Store, Protocol):
    def save_collection(
        self, batches: Mapping[str, Sequence[Candle]], issues: Sequence[QualityIssue]
    ) -> dict[str, int]: ...


@dataclass
class CollectReport:
    inserted: dict[str, int] = field(default_factory=dict)
    latest_close: dict[str, str] = field(default_factory=dict)
    latest_at: dict[str, str] = field(default_factory=dict)  # fin de la dernière bougie
    reference_prices: dict[str, str] = field(default_factory=dict)  # pair -> cours de référence
    reference_name: str | None = None
    issues: list[QualityIssue] = field(default_factory=list)

    def summary(self) -> dict[str, object]:
        kinds: dict[str, int] = {}
        for issue in self.issues:
            kinds[issue.kind] = kinds.get(issue.kind, 0) + 1
        return {"inserted": self.inserted, "latest_close": self.latest_close, "issues": kinds}


def _utc_now() -> datetime:
    return datetime.now(UTC)


class Collector:
    def __init__(
        self,
        sources: Sequence[CandleSource],
        store: CollectionStore,
        pairs: Sequence[str],
        *,
        reference: ReferencePriceSource | None = None,
        deviation_threshold_pct: Decimal = Decimal("1"),
        interval_s: int = COLLECT_INTERVAL_S,
        clock: Callable[[], datetime] = _utc_now,
    ) -> None:
        self.sources = list(sources)
        self.store = store
        self.pairs = list(pairs)
        self.reference = reference
        self.deviation_threshold_pct = deviation_threshold_pct
        self.interval_s = interval_s
        self.clock = clock

    def collect_once(self) -> CollectReport:
        now = self.clock()
        start = now - timedelta(seconds=self.interval_s * LOOKBACK_CANDLES)
        report = CollectReport()
        latest: dict[tuple[str, str], Candle] = {}
        batches: dict[str, list[Candle]] = {}

        # Les appels réseau partent en parallèle : un fil par source (ses paires l'une après
        # l'autre, comme avant, pour ne pas solliciter une plateforme deux fois à la fois), plus
        # un pour la référence. Les réponses sont ensuite traitées dans l'ordre d'origine : mêmes
        # données, mêmes contrôles, même rapport ; seule l'attente réseau se chevauche.
        with ThreadPoolExecutor(max_workers=len(self.sources) + 1) as pool:
            fetches = {
                source.name: pool.submit(self._fetch_source, source, start, now)
                for source in self.sources
            }
            reference = (
                pool.submit(self.reference.fetch_prices, self.pairs)
                if self.reference is not None
                else None
            )
            for pair in self.pairs:
                for source in self.sources:
                    key = f"{source.name}:{pair}"
                    fetched = fetches[source.name].result()[pair]
                    if isinstance(fetched, SourceError):
                        error = str(fetched)
                        log.warning(
                            "source en erreur", extra={"fields": {"key": key, "error": error}}
                        )
                        report.issues.append(
                            QualityIssue("source_error", source.name, pair, {"error": error})
                        )
                        continue

                    valid, issues = check_candles(closed_only(fetched, now))
                    report.issues.extend(issues)
                    batches[key] = valid
                    self._inspect_series(key, source.name, pair, valid, now, latest, report)

                self._cross_check_sources(pair, latest, report)

            self._check_reference(latest, report, reference)

        # Une seule transaction : toutes les bougies, puis les anomalies.
        report.inserted = self.store.save_collection(batches, report.issues)
        log.info("collecte terminée", extra={"fields": report.summary()})
        return report

    def _fetch_source(
        self, source: CandleSource, start: datetime, now: datetime
    ) -> dict[str, list[Candle] | SourceError]:
        """Bougies de chaque paire d'une source, dans l'ordre. Une SourceError est rendue comme
        résultat (traitée ensuite comme avant) ; toute autre exception remonte telle quelle."""
        out: dict[str, list[Candle] | SourceError] = {}
        for pair in self.pairs:
            try:
                out[pair] = source.fetch_candles(pair, self.interval_s, start, now)
            except SourceError as exc:
                out[pair] = exc
        return out

    def _inspect_series(
        self,
        key: str,
        source_name: str,
        pair: str,
        valid: list[Candle],
        now: datetime,
        latest: dict[tuple[str, str], Candle],
        report: CollectReport,
    ) -> None:
        """Dernière bougie et retard d'une série (contrôles inchangés)."""
        if not valid:
            report.issues.append(
                QualityIssue("stale", source_name, pair, {"reason": "aucune bougie"})
            )
            return
        last = valid[-1]
        latest[(source_name, pair)] = last
        report.latest_close[key] = str(last.close)
        report.latest_at[key] = last.close_time.isoformat()
        age = data_age_s(last, now)
        if age > self.interval_s * STALE_AFTER_INTERVALS:
            report.issues.append(QualityIssue("stale", source_name, pair, {"age_s": int(age)}))

    def _cross_check_sources(
        self, pair: str, latest: dict[tuple[str, str], Candle], report: CollectReport
    ) -> None:
        """Compare la dernière bougie commune des sources deux à deux."""
        candles = [latest[(s.name, pair)] for s in self.sources if (s.name, pair) in latest]
        for i, a in enumerate(candles):
            for b in candles[i + 1 :]:
                if a.open_time != b.open_time:
                    continue
                dev = deviation_pct(a.close, b.close)
                if dev > self.deviation_threshold_pct:
                    report.issues.append(
                        QualityIssue(
                            "price_deviation",
                            None,
                            pair,
                            {
                                "sources": [a.source, b.source],
                                "closes": [str(a.close), str(b.close)],
                                "deviation_pct": str(dev.quantize(Decimal("0.001"))),
                            },
                        )
                    )

    def _check_reference(
        self,
        latest: dict[tuple[str, str], Candle],
        report: CollectReport,
        fetch: Future[dict[str, tuple[Decimal, datetime]]] | None,
    ) -> None:
        if self.reference is None or fetch is None:
            return
        try:
            prices = fetch.result()
        except SourceError as exc:
            report.issues.append(
                QualityIssue("source_error", self.reference.name, None, {"error": str(exc)})
            )
            return
        report.reference_name = self.reference.name
        for pair, (ref_price, _updated) in prices.items():
            report.reference_prices[pair] = str(ref_price)
            for source in self.sources:
                candle = latest.get((source.name, pair))
                if candle is None:
                    continue
                dev = deviation_pct(candle.close, ref_price)
                if dev > self.deviation_threshold_pct:
                    report.issues.append(
                        QualityIssue(
                            "price_deviation",
                            source.name,
                            pair,
                            {
                                "reference": self.reference.name,
                                "close": str(candle.close),
                                "reference_price": str(ref_price),
                                "deviation_pct": str(dev.quantize(Decimal("0.001"))),
                            },
                        )
                    )


def backfill(
    source: CandleSource,
    store: Store,
    pair: str,
    interval_s: int,
    start: datetime,
    end: datetime,
    *,
    window_candles: int = 300,
    pause_s: float = 0.25,
    sleep: Callable[[float], None] = time.sleep,
    clock: Callable[[], datetime] = _utc_now,
) -> tuple[int, list[QualityIssue]]:
    """Charge l'historique par fenêtres successives. Idempotent : relançable sans doublon."""
    now = clock()
    end = min(end, now)
    inserted = 0
    issues: list[QualityIssue] = []
    window = timedelta(seconds=interval_s * (window_candles - 1))
    cursor = start
    while cursor < end:
        window_end = min(cursor + window, end)
        fetched = source.fetch_candles(pair, interval_s, cursor, window_end)
        valid, found = check_candles(closed_only(fetched, now))
        issues.extend(found)
        inserted += store.insert_candles(valid)
        cursor = window_end + timedelta(seconds=interval_s)
        if cursor < end:
            sleep(pause_s)
    if issues:
        store.record_issues(issues)
    return inserted, issues
