"""Notifications. Telegram si configuré, sinon aucune (les alertes restent en base).

Le jeton du bot est un secret : il n'apparaît jamais dans les journaux, y compris en cas
d'erreur (seul le type d'erreur est journalisé).
"""

from __future__ import annotations

import logging
from typing import Protocol

import httpx

log = logging.getLogger("nexus_engine.notifier")
MAX_LENGTH = 3500  # limite Telegram : 4096 caractères


class Notifier(Protocol):
    def send(self, text: str) -> bool: ...


class NullNotifier:
    def send(self, text: str) -> bool:
        return False


class TelegramNotifier:
    def __init__(self, http: httpx.Client, token: str, chat_id: str) -> None:
        self._http = http
        self._token = token
        self._chat_id = chat_id

    def __repr__(self) -> str:
        return "TelegramNotifier(***)"

    def send(self, text: str) -> bool:
        try:
            response = self._http.post(
                f"https://api.telegram.org/bot{self._token}/sendMessage",
                json={"chat_id": self._chat_id, "text": text[:MAX_LENGTH]},
            )
        except httpx.HTTPError as exc:
            log.warning("notification non envoyée", extra={"fields": {"error": type(exc).__name__}})
            return False
        if response.status_code != 200:
            log.warning("notification refusée", extra={"fields": {"status": response.status_code}})
            return False
        return True


def make_notifier(http: httpx.Client, token: str | None, chat_id: str | None) -> Notifier:
    if token and chat_id:
        return TelegramNotifier(http, token, chat_id)
    return NullNotifier()
