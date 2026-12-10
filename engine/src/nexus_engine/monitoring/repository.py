"""Stockage complet du moteur : marché, portefeuilles, et surveillance (commandes, alertes,
état du moteur, battement de cœur)."""

from __future__ import annotations

from collections.abc import Sequence
from datetime import datetime
from typing import Any

from nexus_engine.lab.repository import LabStoreMixin
from nexus_engine.monitoring.control import Command
from nexus_engine.monitoring.push import PushSubscription
from nexus_engine.monitoring.trace import TRACE_KINDS, TRACE_RETENTION_DAYS
from nexus_engine.portfolio.repository import PostgresPortfolioStore

STATE_KEY = "engine.state"
REASON_KEY = "engine.state_reason"
AUTO_KEY = "engine.auto_resume"  # « auto » : pause due aux données, relance automatique permise


class PostgresEngineStore(LabStoreMixin, PostgresPortfolioStore):
    # --- état du moteur ---------------------------------------------------------------------

    def get_engine_state(self) -> tuple[str, str | None]:
        with self._read() as conn, conn.cursor() as cur:
            cur.execute(
                "select key, value from public.system_info where key in (%s, %s)",
                (STATE_KEY, REASON_KEY),
            )
            values = dict(cur.fetchall())
        reason = values.get(REASON_KEY) or None
        return values.get(STATE_KEY, "running"), reason

    def get_auto_resume(self) -> str | None:
        with self._read() as conn, conn.cursor() as cur:
            cur.execute("select value from public.system_info where key = %s", (AUTO_KEY,))
            row = cur.fetchone()
        return (row[0] or None) if row else None

    def set_engine_state(
        self, state: str, reason: str | None, auto_resume: str | None = None
    ) -> None:
        # État, motif et marqueur de reprise automatique : une seule transaction.
        with self._connect() as conn, conn.cursor() as cur:
            rows = (
                (STATE_KEY, state),
                (REASON_KEY, reason or ""),
                (AUTO_KEY, auto_resume or ""),
            )
            for key, value in rows:
                cur.execute(
                    "insert into public.system_info (key, value) values (%s, %s) "
                    "on conflict (key) do update set value = excluded.value, updated_at = now()",
                    (key, value),
                )

    def prune_traces(self) -> int:
        """Supprime les traces d'animation anciennes (jamais les vrais événements)."""
        with self._connect() as conn, conn.cursor() as cur:
            cur.execute(
                "delete from public.agent_messages where kind = any(%s) "
                "and occurred_at < now() - make_interval(days => %s)",
                (list(TRACE_KINDS), TRACE_RETENTION_DAYS),
            )
            return cur.rowcount

    def daily_stats(self, start: datetime, end: datetime, pairs: Sequence[str]) -> dict[str, Any]:
        """Chiffres d'une période [start, end) pour le bilan quotidien. Rien n'est estimé."""
        with self._connect() as conn, conn.cursor() as cur:
            cur.execute(
                """
                select
                  count(*) filter (where opened_at >= %(s)s and opened_at < %(e)s),
                  count(*) filter (where closed_at >= %(s)s and closed_at < %(e)s),
                  count(*) filter (where closed_at >= %(s)s and closed_at < %(e)s and pnl > 0),
                  count(*) filter (where closed_at >= %(s)s and closed_at < %(e)s and pnl < 0),
                  count(*) filter (where closed_at >= %(s)s and closed_at < %(e)s
                                   and exit_reason = 'stop_loss'),
                  coalesce(sum(pnl) filter (where closed_at >= %(s)s and closed_at < %(e)s), 0)
                from public.positions
                """,
                {"s": start, "e": end},
            )
            buys, closed, wins, losses, stops, pnl = cur.fetchone()
            cur.execute(
                "select kind, count(*) from public.journal "
                "where occurred_at >= %s and occurred_at < %s and kind in ('pause','veto','error') "
                "group by kind",
                (start, end),
            )
            kinds = dict(cur.fetchall())
            cur.execute(
                """
                select
                  (select sum(equity) from (select distinct on (portfolio_id) equity
                     from public.equity_snapshots where at >= %(s)s and at < %(e)s
                     order by portfolio_id, at asc) a),
                  (select sum(equity) from (select distinct on (portfolio_id) equity
                     from public.equity_snapshots where at >= %(s)s and at < %(e)s
                     order by portfolio_id, at desc) b)
                """,
                {"s": start, "e": end},
            )
            equity_start, equity_end = cur.fetchone()
            market: dict[str, float] = {}
            for pair in pairs:
                cur.execute(
                    "select (array_agg(open order by open_time asc))[1], "
                    "(array_agg(close order by open_time desc))[1] "
                    "from public.candles where source = 'coinbase' and pair = %s "
                    "and interval_s = 3600 and open_time >= %s and open_time < %s",
                    (pair, start, end),
                )
                first, last = cur.fetchone()
                if first and last:
                    market[pair] = float((last / first - 1) * 100)
        return {
            "buys": int(buys),
            "closed": int(closed),
            "wins": int(wins),
            "losses": int(losses),
            "stop_loss": int(stops),
            "pnl": float(pnl),
            "pauses": int(kinds.get("pause", 0)),
            "vetoes": int(kinds.get("veto", 0)),
            "errors": int(kinds.get("error", 0)),
            "equity_start": None if equity_start is None else float(equity_start),
            "equity_end": None if equity_end is None else float(equity_end),
            "market": market,
        }

    # --- commandes ----------------------------------------------------------------------------

    def load_pending_commands(self) -> list[Command]:
        with self._read() as conn, conn.cursor() as cur:
            cur.execute(
                "select id, command, portfolio_id, created_by from public.commands "
                "where status = 'pending' order by created_at, id"
            )
            return [
                Command(
                    id=r[0], command=r[1], portfolio_id=r[2], created_by=str(r[3]) if r[3] else None
                )
                for r in cur.fetchall()
            ]

    def complete_command(self, command_id: int, status: str, result: str) -> None:
        with self._connect() as conn, conn.cursor() as cur:
            cur.execute(
                "update public.commands set status = %s, result = %s, processed_at = now() "
                "where id = %s and status = 'pending'",
                (status, result, command_id),
            )

    def insert_command(self, command: str, portfolio_id: str | None = None) -> int:
        """Commande locale (serveur) : passe par la même file que le panel."""
        with self._connect() as conn, conn.cursor() as cur:
            cur.execute(
                "insert into public.commands (command, portfolio_id) values (%s, %s) returning id",
                (command, portfolio_id),
            )
            row = cur.fetchone()
        if row is None:
            raise RuntimeError("commande non enregistrée")
        return int(row[0])

    def command_status(self, command_id: int) -> tuple[str, str | None]:
        with self._read() as conn, conn.cursor() as cur:
            cur.execute("select status, result from public.commands where id = %s", (command_id,))
            row = cur.fetchone()
        return (row[0], row[1]) if row else ("absent", None)

    # --- abonnements push ---------------------------------------------------------------------

    def load_push_subscriptions(self) -> list[PushSubscription]:
        with self._read() as conn, conn.cursor() as cur:
            cur.execute("select endpoint, p256dh, auth from public.push_subscriptions order by id")
            return [PushSubscription(*row) for row in cur.fetchall()]

    def delete_push_subscription(self, endpoint: str) -> None:
        with self._connect() as conn, conn.cursor() as cur:
            cur.execute("delete from public.push_subscriptions where endpoint = %s", (endpoint,))

    # --- rapport de validation -----------------------------------------------------------------

    def snapshot_minutes(self, since: datetime) -> list[datetime]:
        with self._read() as conn, conn.cursor() as cur:
            cur.execute(
                "select date_trunc('minute', at) from public.equity_snapshots "
                "where at >= %s group by 1 order by 1",
                (since,),
            )
            return [row[0] for row in cur.fetchall()]

    def live_candle_lags(self, since: datetime) -> list[float]:
        """Délai entre la fin d'une minute et son enregistrement (bougies reçues en direct)."""
        with self._read() as conn, conn.cursor() as cur:
            cur.execute(
                "select extract(epoch from fetched_at - (open_time + interval '60 seconds')) "
                "from public.candles where source = 'coinbase' and interval_s = 60 "
                "and fetched_at >= %s "
                "and fetched_at - (open_time + interval '60 seconds') between interval '0' "
                "and make_interval(secs => %s)",
                (since, 300),
            )
            return [float(row[0]) for row in cur.fetchall()]

    def total_orders(self) -> int:
        with self._read() as conn, conn.cursor() as cur:
            cur.execute("select count(*) from public.orders")
            return int(cur.fetchone()[0])

    def orders_without_explanation(self) -> int:
        with self._read() as conn, conn.cursor() as cur:
            cur.execute(
                "select count(*) from public.orders o where not exists ("
                "select 1 from public.journal j where j.detail ->> 'order_key' = o.order_key)"
            )
            return int(cur.fetchone()[0])

    def inconsistent_backtests(self) -> int:
        with self._read() as conn, conn.cursor() as cur:
            cur.execute(
                "select count(*) from (select 1 from public.backtest_runs "
                "group by data_hash, params having count(distinct result_hash) > 1) t"
            )
            return int(cur.fetchone()[0])

    # --- alertes ---------------------------------------------------------------------------

    def insert_alert(self, level: str, source: str, message: str, notified: bool) -> None:
        with self._connect() as conn, conn.cursor() as cur:
            cur.execute(
                "insert into public.alerts (level, source, message, notified) "
                "values (%s, %s, %s, %s)",
                (level, source, message, notified),
            )

    def recent_alert(self, source: str, within_s: int) -> bool:
        with self._read() as conn, conn.cursor() as cur:
            cur.execute(
                "select 1 from public.alerts where source = %s "
                "and occurred_at > now() - make_interval(secs => %s) limit 1",
                (source, within_s),
            )
            return cur.fetchone() is not None

    # --- surveillance ----------------------------------------------------------------------

    def latest_minute_times(
        self, sources: Sequence[str], pairs: Sequence[str]
    ) -> dict[tuple[str, str], datetime | None]:
        # Une sous-requête par série : max(open_time) sur la clé primaire (source, pair,
        # interval_s, open_time) se lit en une seule entrée d'index, quelle que soit la taille
        # de la table. Un « group by » sur toute la table relirait chaque minute stockée.
        with self._read() as conn, conn.cursor() as cur:
            cur.execute(
                "select s.source, p.pair, (select max(c.open_time) from public.candles c "
                "where c.source = s.source and c.pair = p.pair and c.interval_s = 60) "
                "from unnest(%s::text[]) as s(source) cross join unnest(%s::text[]) as p(pair)",
                (list(sources), list(pairs)),
            )
            found = {(r[0], r[1]): r[2] for r in cur.fetchall()}
        return {(s, p): found.get((s, p)) for s in sources for p in pairs}

    def get_heartbeat(self) -> datetime | None:
        with self._read() as conn, conn.cursor() as cur:
            cur.execute("select last_seen from public.heartbeats where engine_id = 'nexus-engine'")
            row = cur.fetchone()
        return row[0] if row else None

    def max_audit_id(self) -> int:
        with self._read() as conn, conn.cursor() as cur:
            cur.execute("select coalesce(max(id), 0) from public.audit_log")
            row = cur.fetchone()
        return int(row[0]) if row else 0

    def load_audit_since(self, last_id: int) -> list[tuple[int, str, dict[str, Any]]]:
        with self._read() as conn, conn.cursor() as cur:
            cur.execute(
                "select id, coalesce(target::text, ''), detail from public.audit_log "
                "where id > %s order by id",
                (last_id,),
            )
            return [(int(r[0]), r[1], r[2]) for r in cur.fetchall()]
