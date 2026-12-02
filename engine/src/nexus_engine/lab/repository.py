"""Accès base du laboratoire : historique horaire, résultats, compteurs."""

from __future__ import annotations

from collections.abc import Sequence
from datetime import datetime
from typing import Any

from psycopg.types.json import Jsonb

from nexus_engine.lab.runner import VariantResult
from nexus_engine.market.models import Candle
from nexus_engine.repository import load_candles

HOURLY_SOURCE = "coinbase"
HOURLY = 3600


class LabStoreMixin:
    """Méthodes ajoutées au stockage du moteur (nécessite _connect)."""

    def lab_candles(self, pair: str, start: datetime, end: datetime) -> list[Candle]:
        with self._connect() as conn:  # type: ignore[attr-defined]
            return load_candles(conn, HOURLY_SOURCE, pair, HOURLY, start, end)

    def lab_latest_hour(self, pair: str) -> datetime | None:
        with self._connect() as conn, conn.cursor() as cur:  # type: ignore[attr-defined]
            cur.execute(
                "select max(open_time) from public.candles "
                "where source = %s and pair = %s and interval_s = %s",
                (HOURLY_SOURCE, pair, HOURLY),
            )
            row = cur.fetchone()
        return row[0] if row else None

    def lab_info(self, key: str) -> str | None:
        with self._connect() as conn, conn.cursor() as cur:  # type: ignore[attr-defined]
            cur.execute("select value from public.system_info where key = %s", (key,))
            row = cur.fetchone()
        return row[0] if row else None

    def lab_set_info(self, values: dict[str, str]) -> None:
        with self._connect() as conn, conn.cursor() as cur:  # type: ignore[attr-defined]
            for key, value in values.items():
                cur.execute(
                    "insert into public.system_info (key, value) values (%s, %s) "
                    "on conflict (key) do update set value = excluded.value, updated_at = now()",
                    (key, value),
                )

    def lab_save(self, pair: str, now: datetime, rows: Sequence[VariantResult]) -> None:
        """Remplace atomiquement les résultats d'une paire."""
        with self._connect() as conn, conn.cursor() as cur:  # type: ignore[attr-defined]
            for r in rows:
                cur.execute(_UPSERT, _args(pair, now, r))


_UPSERT = """
insert into public.lab_results
  (pair, variant, label, family, explanation, params, is_champion, computed_at, window_days,
   in_sample_pct, out_of_sample_pct, fold_pcts, forward_pct, forward_days, drawdown_pct,
   trades, fees, win_rate_pct, score, curve, random_beaten_pct, cost_stress_pct, regimes)
values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
        %s, %s, %s)
on conflict (pair, variant) do update set
  label = excluded.label, family = excluded.family, explanation = excluded.explanation,
  params = excluded.params, is_champion = excluded.is_champion,
  computed_at = excluded.computed_at, window_days = excluded.window_days,
  in_sample_pct = excluded.in_sample_pct, out_of_sample_pct = excluded.out_of_sample_pct,
  fold_pcts = excluded.fold_pcts, forward_pct = excluded.forward_pct,
  forward_days = excluded.forward_days, drawdown_pct = excluded.drawdown_pct,
  trades = excluded.trades, fees = excluded.fees, win_rate_pct = excluded.win_rate_pct,
  score = excluded.score, curve = excluded.curve,
  random_beaten_pct = excluded.random_beaten_pct, cost_stress_pct = excluded.cost_stress_pct,
  regimes = excluded.regimes
"""


def _args(pair: str, now: datetime, r: VariantResult) -> tuple[Any, ...]:
    return (
        pair,
        r.variant,
        r.label,
        r.family,
        r.explanation,
        Jsonb(r.params),
        r.is_champion,
        now,
        r.window_days,
        r.in_sample_pct,
        r.out_of_sample_pct,
        Jsonb(r.fold_pcts),
        r.forward_pct,
        r.forward_days,
        r.drawdown_pct,
        r.trades,
        r.fees,
        r.win_rate_pct,
        r.score,
        Jsonb(r.curve),
        r.random_beaten_pct,
        r.cost_stress_pct,
        Jsonb(r.regimes),
    )
