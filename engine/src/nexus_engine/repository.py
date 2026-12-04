"""Accès à la base pour les données de marché et les backtests.

Les fonctions prennent une connexion et ne valident jamais la transaction elles-mêmes :
l'appelant décide (PostgresStore valide, les tests annulent).
"""

from __future__ import annotations

import threading
import time
from collections.abc import Iterator, Mapping, Sequence
from contextlib import contextmanager, suppress
from datetime import datetime
from typing import Any

import psycopg
from psycopg.types.json import Jsonb

from nexus_engine.db import CONNECT_TIMEOUT_SECONDS
from nexus_engine.market.models import Candle
from nexus_engine.market.quality import QualityIssue

_INSERT_CANDLES = """
insert into public.candles
  (source, pair, interval_s, open_time, open, high, low, close, volume)
select * from unnest(
  %s::text[], %s::text[], %s::int[], %s::timestamptz[],
  %s::numeric[], %s::numeric[], %s::numeric[], %s::numeric[], %s::numeric[]
)
on conflict do nothing
"""


def insert_candles(conn: psycopg.Connection, candles: Sequence[Candle]) -> int:
    """Insère les bougies absentes. Retourne le nombre de lignes réellement ajoutées."""
    if not candles:
        return 0
    columns = (
        [c.source for c in candles],
        [c.pair for c in candles],
        [c.interval_s for c in candles],
        [c.open_time for c in candles],
        [c.open for c in candles],
        [c.high for c in candles],
        [c.low for c in candles],
        [c.close for c in candles],
        [c.volume for c in candles],
    )
    with conn.cursor() as cur:
        cur.execute(_INSERT_CANDLES, columns)
        return cur.rowcount


def insert_candle_batches(
    conn: psycopg.Connection, batches: Mapping[str, Sequence[Candle]]
) -> dict[str, int]:
    """Insère plusieurs séries en une seule instruction. Retourne, par clé, le nombre de bougies
    réellement ajoutées (identique à un appel d'insert_candles par série)."""
    candles = [c for batch in batches.values() for c in batch]
    added: set[tuple[str, str, int, datetime]] = set()
    if candles:
        columns = (
            [c.source for c in candles],
            [c.pair for c in candles],
            [c.interval_s for c in candles],
            [c.open_time for c in candles],
            [c.open for c in candles],
            [c.high for c in candles],
            [c.low for c in candles],
            [c.close for c in candles],
            [c.volume for c in candles],
        )
        with conn.cursor() as cur:
            cur.execute(_INSERT_CANDLES + " returning source, pair, interval_s, open_time", columns)
            added = {(r[0], r[1], r[2], r[3]) for r in cur.fetchall()}
    return {
        key: len({(c.source, c.pair, c.interval_s, c.open_time) for c in batch} & added)
        for key, batch in batches.items()
    }


def load_candles(
    conn: psycopg.Connection,
    source: str,
    pair: str,
    interval_s: int,
    start: datetime,
    end: datetime,
) -> list[Candle]:
    """Bougies d'une série entre start (inclus) et end (exclu), triées par heure."""
    with conn.cursor() as cur:
        cur.execute(
            """
            select source, pair, interval_s, open_time, open, high, low, close, volume
            from public.candles
            where source = %s and pair = %s and interval_s = %s
              and open_time >= %s and open_time < %s
            order by open_time
            """,
            (source, pair, interval_s, start, end),
        )
        return [Candle(*row) for row in cur.fetchall()]


# Anomalies liées à UNE bougie précise : la même anomalie relue ne s'enregistre qu'une fois.
# Les autres (source en erreur, écart de prix, retard) se répètent légitimement et restent tracées.
CANDLE_BOUND_KINDS = ("gap", "invalid_candle", "outlier")


def insert_quality_events(conn: psycopg.Connection, issues: Sequence[QualityIssue]) -> int:
    """Enregistre les anomalies. Retourne le nombre de lignes réellement ajoutées."""
    added = 0
    with conn.cursor() as cur:
        for issue in issues:
            values = (issue.source, issue.pair, issue.kind, Jsonb(issue.detail))
            if issue.kind in CANDLE_BOUND_KINDS:
                cur.execute(
                    "insert into public.data_quality_events (source, pair, kind, detail) "
                    "select %s, %s, %s, %s where not exists ("
                    "select 1 from public.data_quality_events "
                    "where kind = %s and source is not distinct from %s "
                    "and pair is not distinct from %s and detail = %s)",
                    (*values, issue.kind, issue.source, issue.pair, Jsonb(issue.detail)),
                )
            else:
                cur.execute(
                    "insert into public.data_quality_events (source, pair, kind, detail) "
                    "values (%s, %s, %s, %s)",
                    values,
                )
            added += cur.rowcount
    return added


def insert_backtest_run(conn: psycopg.Connection, report: dict[str, Any]) -> int:
    with conn.cursor() as cur:
        cur.execute(
            """
            insert into public.backtest_runs
              (strategy, pair, source, interval_s, period_start, period_end,
               candle_count, params, data_hash, result, result_hash)
            values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            returning id
            """,
            (
                report["strategy"],
                report["pair"],
                report["source"],
                report["interval_s"],
                report["period_start"],
                report["period_end"],
                report["candle_count"],
                Jsonb(report["params"]),
                report["data_hash"],
                Jsonb(report["result"]),
                report["result_hash"],
            ),
        )
        row = cur.fetchone()
        if row is None:
            raise RuntimeError("insertion du backtest sans identifiant retourné")
        return int(row[0])


IDLE_PING_AFTER_S = 5


def _close_quietly(conn: psycopg.Connection) -> None:
    with suppress(psycopg.Error):
        conn.close()


class PostgresStore:
    """Stockage utilisé par le collecteur : une transaction validée par appel."""

    def __init__(self, database_url: str) -> None:
        self._database_url = database_url
        # Une connexion par thread, réutilisée : ouvrir une connexion coûte plusieurs allers-retours
        # réseau (TLS, authentification), soit plus d'une seconde à travers l'Atlantique. Chaque
        # thread a la sienne pour que leurs transactions ne se mêlent jamais.
        self._local = threading.local()

    @contextmanager
    def _connect(self) -> Iterator[psycopg.Connection]:
        """Emprunte la connexion du thread. Valide à la sortie, annule en cas d'erreur."""
        if getattr(self._local, "busy", False):
            raise RuntimeError("accès base imbriqué : il mêlerait deux transactions")
        conn = self._acquire()
        self._local.busy = True
        try:
            yield conn
            conn.commit()
        except BaseException:
            self._release_after_error(conn)
            raise
        finally:
            self._local.busy = False
            self._local.last_used = time.monotonic()

    @contextmanager
    def _read(self) -> Iterator[psycopg.Connection]:
        """Emprunte la connexion pour UNE instruction de lecture, en autocommit.

        Une instruction seule, en READ COMMITTED, voit un seul instantané : le résultat est
        identique à celui de BEGIN / SELECT / COMMIT, mais coûte un aller-retour réseau au
        lieu de trois. Réservé aux méthodes qui n'exécutent qu'une instruction et n'écrivent
        rien : plusieurs instructions liées restent dans une transaction (_connect).
        """
        with self._connect() as conn:
            conn.autocommit = True
            try:
                yield conn
            finally:
                if not (conn.closed or conn.broken):
                    with suppress(psycopg.Error):
                        conn.autocommit = False

    def _acquire(self) -> psycopg.Connection:
        conn: psycopg.Connection | None = getattr(self._local, "conn", None)
        if conn is not None and (conn.closed or conn.broken):
            conn = None
        if conn is not None and time.monotonic() - self._local.last_used > IDLE_PING_AFTER_S:
            try:  # connexion restée inactive : le serveur a pu la couper
                # Autocommit le temps du ping : un aller-retour au lieu de trois (BEGIN, COMMIT).
                conn.autocommit = True
                conn.execute("select 1")
                conn.autocommit = False
            except psycopg.Error:
                _close_quietly(conn)
                conn = None
        if conn is None:
            conn = psycopg.connect(self._database_url, connect_timeout=CONNECT_TIMEOUT_SECONDS)
            self._local.conn = conn
        return conn

    def _release_after_error(self, conn: psycopg.Connection) -> None:
        with suppress(psycopg.Error):
            conn.rollback()
        if conn.closed or conn.broken:
            _close_quietly(conn)
            self._local.conn = None

    def close(self) -> None:
        conn = getattr(self._local, "conn", None)
        if conn is not None:
            _close_quietly(conn)
            self._local.conn = None

    def insert_candles(self, candles: Sequence[Candle]) -> int:
        with self._connect() as conn:
            return insert_candles(conn, candles)

    def record_issues(self, issues: Sequence[QualityIssue]) -> int:
        with self._connect() as conn:
            return insert_quality_events(conn, issues)

    def save_collection(
        self, batches: Mapping[str, Sequence[Candle]], issues: Sequence[QualityIssue]
    ) -> dict[str, int]:
        """Écrit une collecte complète (bougies de toutes les séries, puis anomalies) en une
        seule transaction. Retourne, par clé de série, le nombre de bougies réellement ajoutées.

        Même contenu écrit qu'avec insert_candles série par série puis record_issues, dans le
        même ordre ; seulement moins d'allers-retours.
        """
        with self._connect() as conn:
            counts = insert_candle_batches(conn, batches)
            if issues:
                insert_quality_events(conn, issues)
        return counts
