"""Contrôle du moteur : état (en marche, en pause, arrêté), commandes et alertes.

États :
- running : fonctionnement normal ;
- paused  : pause automatique (System Agent) ou manuelle ;
- stopped : arrêt d'urgence.
En pause ou arrêté, aucun achat n'est décidé ni exécuté ; les sorties (ventes, stop-loss)
continuent, car elles réduisent le risque. Un admin relance le moteur (resume_engine).
Exception : une pause « auto » (sources indisponibles, données obsolètes) est levée par le
superviseur dès que les données sont revenues, voir Supervisor. Toute autre cause la rend manuelle.
"""

from __future__ import annotations

import logging
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Protocol

from nexus_engine.backtest.simulation import BUY
from nexus_engine.monitoring.notifier import Notifier
from nexus_engine.portfolio.model import (
    CancelPending,
    JournalEntry,
    Log,
    Op,
    Portfolio,
    UpdatePortfolio,
)

log = logging.getLogger("nexus_engine.control")

RUNNING, PAUSED, STOPPED = "running", "paused", "stopped"
STATE_LABELS = {RUNNING: "en marche", PAUSED: "en pause", STOPPED: "arrêté"}


@dataclass(frozen=True)
class Command:
    id: int
    command: str
    portfolio_id: str | None
    created_by: str | None


class ControlStore(Protocol):
    def get_engine_state(self) -> tuple[str, str | None]: ...

    def get_auto_resume(self) -> str | None: ...

    def set_engine_state(
        self, state: str, reason: str | None, auto_resume: str | None = None
    ) -> None: ...

    def load_pending_commands(self) -> list[Command]: ...

    def complete_command(self, command_id: int, status: str, result: str) -> None: ...

    def insert_alert(self, level: str, source: str, message: str, notified: bool) -> None: ...

    def load_portfolios(self) -> list[Portfolio]: ...

    def commit(self, ops: Sequence[Op]) -> bool: ...


def _utc_now() -> datetime:
    return datetime.now(UTC)


class EngineControl:
    def __init__(
        self,
        store: ControlStore,
        notifier: Notifier,
        clock: Callable[[], datetime] = _utc_now,
    ) -> None:
        self.store = store
        self.notifier = notifier
        self.clock = clock

    # --- état -----------------------------------------------------------------------------

    def state(self) -> str:
        return self.store.get_engine_state()[0]

    def trading_allowed(self) -> bool:
        return self.state() == RUNNING

    def auto_resumable(self) -> bool:
        """Vrai si la pause en cours peut être levée par le superviseur (et non par un admin)."""
        return self.state() == PAUSED and self.store.get_auto_resume() is not None

    def alert(self, level: str, source: str, message: str) -> None:
        notified = self.notifier.send(f"NEXUS · {message}")
        self.store.insert_alert(level, source, message, notified)
        log.warning("alerte", extra={"fields": {"level": level, "source": source, "msg": message}})

    def halt(self, state: str, reason: str, source: str, auto_resume: str | None = None) -> bool:
        """Met le moteur en pause ou à l'arrêt. False s'il l'était déjà (aucune répétition).

        `auto_resume` : « auto » si le superviseur peut relancer seul (données revenues). Une
        pause déjà en cours perd ce droit dès qu'une cause non automatique s'y ajoute.
        """
        current, _ = self.store.get_engine_state()
        if current == state or (current == STOPPED and state == PAUSED):
            if (
                current == PAUSED
                and state == PAUSED
                and self.store.get_auto_resume()
                and not auto_resume
            ):
                self.store.set_engine_state(PAUSED, reason, None)
                # La reprise automatique annoncée n'aura pas lieu : il faut le dire.
                message = (
                    f"La pause devient manuelle : {reason}. Elle ne sera plus levée "
                    "automatiquement. Reprise par un administrateur."
                )
                self.store.commit([Log(JournalEntry(self.clock(), "pause", message))])
                self.alert("critical", source, message)
            return False
        self.store.set_engine_state(state, reason, auto_resume)
        verb = "arrêté" if state == STOPPED else "mis en pause"
        suite = (
            "Reprise automatique dès le retour des données, sinon par un administrateur."
            if auto_resume
            else "Reprise par un administrateur."
        )
        message = (
            f"Moteur {verb} : {reason}. Plus aucun achat ; ventes et stop-loss maintenus. {suite}"
        )
        self.store.commit([Log(JournalEntry(self.clock(), "pause", message))])
        self.alert("critical", source, message)
        return True

    def resume(self, reason: str) -> bool:
        current, _ = self.store.get_engine_state()
        if current == RUNNING:
            return False
        self.store.set_engine_state(RUNNING, None)
        message = f"Moteur relancé : {reason}."
        self.store.commit([Log(JournalEntry(self.clock(), "start", message))])
        self.alert("info", "control", message)
        return True

    # --- commandes ------------------------------------------------------------------------

    def process_commands(self) -> int:
        """Applique les commandes en attente. Appelé toutes les 5 secondes."""
        processed = 0
        for command in self.store.load_pending_commands():
            try:
                status, result = self._apply(command)
            except Exception as exc:
                status, result = "rejected", f"erreur : {type(exc).__name__}"
            self.store.complete_command(command.id, status, result)
            processed += 1
        return processed

    def _apply(self, command: Command) -> tuple[str, str]:
        now = self.clock()
        match command.command:
            case "emergency_stop":
                self.halt(STOPPED, "arrêt d'urgence demandé", "control")
                for portfolio in self.store.load_portfolios():
                    self.store.commit([CancelPending(portfolio.id, "arrêt d'urgence", side=BUY)])
                return "done", "moteur arrêté, achats en attente annulés"
            case "pause_engine":
                changed = self.halt(PAUSED, "pause manuelle demandée depuis le panel", "control")
                return "done", "moteur en pause" if changed else "déjà en pause ou arrêté"
            case "resume_engine":
                changed = self.resume("reprise demandée par un administrateur")
                return "done", "moteur relancé" if changed else "déjà en marche"
            case "pause_portfolio" | "resume_portfolio":
                return self._portfolio_command(command, now)
            case _:
                return "rejected", f"commande inconnue : {command.command}"

    def _portfolio_command(self, command: Command, now: datetime) -> tuple[str, str]:
        pid = command.portfolio_id
        if pid is None or pid not in {p.id for p in self.store.load_portfolios()}:
            return "rejected", "portefeuille inconnu"
        if command.command == "pause_portfolio":
            reason = "pause manuelle demandée depuis le panel"
            ok = self.store.commit(
                [
                    UpdatePortfolio(pid, {"paused": True, "pause_reason": reason}),
                    CancelPending(pid, "portefeuille en pause", side=BUY),
                    Log(JournalEntry(now, "pause", f"Portefeuille mis en pause : {reason}.", pid)),
                ]
            )
            self.alert("warning", "control", f"Portefeuille {pid} mis en pause manuellement.")
            return ("done", "portefeuille en pause") if ok else ("rejected", "conflit")
        # Reprise : nouvelle référence de journée, sinon la perte de la veille re-déclencherait
        # aussitôt la pause.
        ok = self.store.commit(
            [
                UpdatePortfolio(
                    pid, {"paused": False, "pause_reason": None, "day_start_date": None}
                ),
                Log(JournalEntry(now, "start", "Portefeuille repris manuellement.", pid)),
            ]
        )
        self.alert("info", "control", f"Portefeuille {pid} repris manuellement.")
        return ("done", "portefeuille repris") if ok else ("rejected", "conflit")
