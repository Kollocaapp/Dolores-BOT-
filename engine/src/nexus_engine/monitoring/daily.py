"""Bilan quotidien du robot, publié chaque matin (UTC) pour la veille.

Le texte est construit uniquement à partir des chiffres lus en base : aucun résultat n'est
embelli. Le lundi, le bilan ajoute la comparaison de la semaine avec « acheter et garder ».
"""

from __future__ import annotations

import logging
from datetime import date, datetime, timedelta
from typing import Any

from nexus_engine.portfolio.model import AgentMessage, Publish

log = logging.getLogger("nexus_engine.daily")

REPORT_HOUR_UTC = 7  # le bilan arrive le matin, jamais au milieu de la nuit
LAST_DAY_KEY = "report.last_day"


def _signed(value: float | None, unit: str = "") -> str:
    return "—" if value is None else f"{value:+.2f}{unit}".replace(".", ",")


def build_text(day: date, stats: dict[str, Any], week: dict[str, Any] | None = None) -> str:
    """Texte du bilan d'une journée. `stats` vient de daily_stats."""
    parts = [f"Bilan du {day:%d/%m/%Y} (UTC)."]
    buys, closed = stats["buys"], stats["closed"]
    if buys == 0 and closed == 0:
        parts.append("Aucun ordre : pas de croisement de moyennes qui justifie d'agir.")
    else:
        parts.append(
            f"{buys} achat(s), {closed} vente(s) ({stats['wins']} gagnante(s), "
            f"{stats['losses']} perdante(s), dont {stats['stop_loss']} stop-loss), "
            f"résultat {_signed(stats['pnl'], ' €')}."
        )
    start, end = stats["equity_start"], stats["equity_end"]
    if start and end:
        parts.append(
            f"Valeur du portefeuille : {f'{end:.2f}'.replace('.', ',')} € "
            f"({_signed((end / start - 1) * 100, ' %')})."
        )
    market = ", ".join(f"{p} {_signed(c, ' %')}" for p, c in sorted(stats["market"].items()))
    if market:
        parts.append(f"Marché sur la journée : {market}.")
    trouble = []
    if stats["pauses"]:
        trouble.append(f"{stats['pauses']} pause(s)")
    if stats["vetoes"]:
        trouble.append(f"{stats['vetoes']} refus du risque")
    if stats["errors"]:
        trouble.append(f"{stats['errors']} erreur(s)")
    parts.append(("À noter : " + ", ".join(trouble) + ".") if trouble else "Rien à signaler.")
    if week is not None:
        wstart, wend = week["equity_start"], week["equity_end"]
        market_week = list(week["market"].values())
        if wstart and wend and market_week:
            hold = sum(market_week) / len(market_week)
            robot = (wend / wstart - 1) * 100
            parts.append(
                f"Semaine : le portefeuille fait {_signed(robot, ' %')}, "
                f"acheter et garder ferait {_signed(hold, ' %')} (moyenne des paires)."
            )
    return " ".join(parts)


class DailyReporter:
    """Publie le bilan de la veille, une fois par jour, après REPORT_HOUR_UTC."""

    def __init__(self, store: Any, control: Any, pairs: list[str]) -> None:
        self.store, self.control, self.pairs = store, control, pairs

    def maybe_report(self, now: datetime) -> bool:
        if now.hour < REPORT_HOUR_UTC:
            return False
        today = now.date()
        if self.store.lab_info(LAST_DAY_KEY) == today.isoformat():
            return False
        end = datetime.combine(today, datetime.min.time(), tzinfo=now.tzinfo)
        day = today - timedelta(days=1)
        stats = self.store.daily_stats(end - timedelta(days=1), end, self.pairs)
        week = (
            self.store.daily_stats(end - timedelta(days=7), end, self.pairs)
            if today.weekday() == 0
            else None
        )
        text = build_text(day, stats, week)
        payload = {"day": day.isoformat(), "summary_fr": text, "stats": stats}
        self.store.commit([Publish(AgentMessage(now, "core", "daily_report", payload))])
        self.store.lab_set_info({LAST_DAY_KEY: today.isoformat()})
        self.control.alert("info", "report", text)
        return True
