"""Watchdog externe (cahier, section 11) : sans battement de cœur pendant 10 minutes, alerte.

Lancé par GitHub Actions, indépendamment du serveur du moteur. Une alerte n'est émise
qu'une fois par heure tant que le moteur reste silencieux.
"""

from __future__ import annotations

from datetime import datetime
from typing import Protocol

from nexus_engine.monitoring.notifier import Notifier

SILENCE_LIMIT_S = 600
REPEAT_AFTER_S = 3600


class WatchdogStore(Protocol):
    def get_heartbeat(self) -> datetime | None: ...

    def recent_alert(self, source: str, within_s: int) -> bool: ...

    def insert_alert(self, level: str, source: str, message: str, notified: bool) -> None: ...


def silence_message(last_seen: datetime | None, now: datetime) -> str | None:
    """Message d'alerte si le moteur est silencieux, sinon None."""
    if last_seen is None:
        return "Watchdog : le moteur n'a jamais écrit de battement de cœur."
    age = (now - last_seen).total_seconds()
    if age <= SILENCE_LIMIT_S:
        return None
    return f"Watchdog : aucun signal du moteur depuis {int(age // 60)} minutes (limite 10)."


def run_watchdog(store: WatchdogStore, notifier: Notifier, now: datetime) -> tuple[bool, str]:
    """Retourne (nouvelle_alerte, message). Pas de répétition dans l'heure."""
    message = silence_message(store.get_heartbeat(), now)
    if message is None:
        return False, "moteur actif"
    if store.recent_alert("watchdog", REPEAT_AFTER_S):
        return False, f"{message} (déjà signalé dans l'heure)"
    notified = notifier.send(f"NEXUS · {message}")
    store.insert_alert("critical", "watchdog", message, notified)
    return True, message
