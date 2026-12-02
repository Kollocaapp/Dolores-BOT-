"""Un cycle du laboratoire : historique à jour, évaluation, résultats, verdict."""

from __future__ import annotations

import logging
from datetime import UTC, datetime, timedelta
from typing import Any

from nexus_engine.backtest.simulation import SimulationParams
from nexus_engine.lab.runner import (
    HOURS_PER_DAY,
    RANDOM_SEEDS,
    WINDOW_DAYS,
    evaluate_pair,
    verdict,
)
from nexus_engine.lab.variants import VARIANTS
from nexus_engine.market.aggregate import floor_hour
from nexus_engine.market.collector import backfill
from nexus_engine.portfolio.model import AgentMessage, Publish

log = logging.getLogger("nexus.lab")

HISTORY_MARGIN_H = 6
HISTORY_TOLERANCE_H = 24  # une journée de bougies manquantes est tolérée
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
            text, payload = verdict(pair, rows, forward_days=forward_days)
            key = f"lab.verdict.{pair}"
            if self.store.lab_info(key) != text:  # un verdict identique n'est pas répété
                self.store.commit(
                    [Publish(AgentMessage(now, "learning", "lab_verdict", payload, pair=pair))]
                )
                self.store.lab_set_info({key: text})
            sims += len(VARIANTS) * 10 + RANDOM_SEEDS + 2
            done += 1
        cycles = int(self.store.lab_info("lab.cycles") or 0) + 1
        total = int(self.store.lab_info("lab.sims") or 0) + sims
        self.store.lab_set_info(
            {"lab.cycles": str(cycles), "lab.sims": str(total), "lab.last_run": now.isoformat()}
        )
        return {"pairs": done, "simulations": sims}

    def _refresh_history(self, pair: str, end: datetime) -> None:
        """Garantit 180 jours d'historique horaire.

        Si la fenêtre complète n'est pas là (ce qui arrivait : seules les heures récentes étaient
        ajoutées), on recharge toute la fenêtre. Sinon, on ne complète que les heures récentes.
        """
        wanted = end - timedelta(days=WINDOW_DAYS + 1)
        needed = WINDOW_DAYS * HOURS_PER_DAY
        present = len(self.store.lab_candles(pair, wanted, end))
        if present >= needed - HISTORY_TOLERANCE_H:
            latest = self.store.lab_latest_hour(pair)
            begin = latest - timedelta(hours=HISTORY_MARGIN_H) if latest else wanted
            if (end - begin).total_seconds() < 3600:
                return
        else:
            begin = wanted
        backfill(self.source, self.store, pair, 3600, begin, end)


__all__ = ["HOURS_PER_DAY", "LabCycle"]
