"""Un cycle du laboratoire : historique à jour, évaluation, résultats, verdict."""

from __future__ import annotations

import logging
from datetime import UTC, datetime, timedelta
from typing import Any

from nexus_engine.backtest.simulation import SimulationParams
from nexus_engine.lab.runner import HOURS_PER_DAY, WINDOW_DAYS, evaluate_pair, verdict
from nexus_engine.lab.variants import VARIANTS
from nexus_engine.market.aggregate import floor_hour
from nexus_engine.market.collector import backfill
from nexus_engine.portfolio.model import AgentMessage, Publish

log = logging.getLogger("nexus.lab")

HISTORY_MARGIN_H = 6
LAB_START_KEY = "lab.start"


class LabCycle:
    def __init__(self, store: Any, source: Any, pairs: list[str], params: SimulationParams) -> None:
        self.store, self.source, self.pairs, self.params = store, source, pairs, params

    def run(self, now: datetime | None = None) -> dict[str, int]:
        now = now or datetime.now(UTC)
        start_text = self.store.lab_info(LAB_START_KEY)
        if start_text is None:
            self.store.lab_set_info({LAB_START_KEY: now.isoformat()})
            lab_start = now
        else:
            lab_start = datetime.fromisoformat(start_text)
        end = floor_hour(now)
        sims = 0
        done = 0
        for pair in self.pairs:
            self._refresh_history(pair, end)
            candles = self.store.lab_candles(pair, end - timedelta(days=WINDOW_DAYS, hours=1), end)
            try:
                rows = evaluate_pair(candles, self.params, lab_start=lab_start)
            except ValueError as exc:
                log.warning(
                    "laboratoire : paire ignorée", extra={"fields": {"pair": pair, "why": str(exc)}}
                )
                continue
            self.store.lab_save(pair, now, rows)
            forward_days = next(r.forward_days for r in rows if r.is_champion) or 0.0
            _, payload = verdict(pair, rows, forward_days=forward_days)
            self.store.commit(
                [Publish(AgentMessage(now, "learning", "lab_verdict", payload, pair=pair))]
            )
            sims += len(VARIANTS) * 7 + 22
            done += 1
        cycles = int(self.store.lab_info("lab.cycles") or 0) + 1
        total = int(self.store.lab_info("lab.sims") or 0) + sims
        self.store.lab_set_info(
            {"lab.cycles": str(cycles), "lab.sims": str(total), "lab.last_run": now.isoformat()}
        )
        return {"pairs": done, "simulations": sims}

    def _refresh_history(self, pair: str, end: datetime) -> None:
        """Complète l'historique horaire (180 jours) sans retélécharger ce qui existe."""
        wanted = end - timedelta(days=WINDOW_DAYS + 1)
        latest = self.store.lab_latest_hour(pair)
        begin = (
            wanted if latest is None else max(wanted, latest - timedelta(hours=HISTORY_MARGIN_H))
        )
        if (end - begin).total_seconds() < 3600:
            return
        backfill(self.source, self.store, pair, 3600, begin, end)


__all__ = ["HOURS_PER_DAY", "LabCycle"]
