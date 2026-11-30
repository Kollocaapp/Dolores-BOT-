"""Notifications push (Web Push, clés VAPID) vers les appareils abonnés depuis le panel.

Les clés et les points d'accès ne sont jamais journalisés en entier : seul l'hôte du service
de notification apparaît, au besoin.
"""

from __future__ import annotations

import base64
import json
import logging
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from typing import Any, Protocol
from urllib.parse import urlparse

from nexus_engine.monitoring.notifier import Notifier

log = logging.getLogger("nexus_engine.push")
GONE_STATUSES = (404, 410)  # abonnement expiré ou supprimé côté navigateur
TTL_SECONDS = 3600
PANEL_PATH = "/etat"


@dataclass(frozen=True)
class PushSubscription:
    endpoint: str
    p256dh: str
    auth: str


class SubscriptionStore(Protocol):
    def load_push_subscriptions(self) -> list[PushSubscription]: ...

    def delete_push_subscription(self, endpoint: str) -> None: ...


class WebPushError(Exception):
    def __init__(self, status: int | None) -> None:
        super().__init__(f"web push : {status}")
        self.status = status


Sender = Callable[[PushSubscription, str], None]


def make_sender(private_key: str, subject: str) -> Sender:
    """Sender réel, basé sur pywebpush. Importé à la demande : dépendance facultative."""
    from pywebpush import WebPushException, webpush

    def send(subscription: PushSubscription, payload: str) -> None:
        try:
            webpush(
                subscription_info={
                    "endpoint": subscription.endpoint,
                    "keys": {"p256dh": subscription.p256dh, "auth": subscription.auth},
                },
                data=payload,
                vapid_private_key=private_key,
                vapid_claims={"sub": subject},
                ttl=TTL_SECONDS,
                timeout=10,
            )
        except WebPushException as exc:
            status = getattr(getattr(exc, "response", None), "status_code", None)
            raise WebPushError(status) from None

    return send


class WebPushNotifier:
    def __init__(self, store: SubscriptionStore, sender: Sender) -> None:
        self.store = store
        self.sender = sender

    def __repr__(self) -> str:
        return "WebPushNotifier(***)"

    def send(self, text: str) -> bool:
        subscriptions = self.store.load_push_subscriptions()
        if not subscriptions:
            return False
        payload = json.dumps(
            {"title": "NEXUS", "body": text[:300], "url": PANEL_PATH}, ensure_ascii=False
        )
        delivered = 0
        for subscription in subscriptions:
            host = urlparse(subscription.endpoint).hostname or "inconnu"
            try:
                self.sender(subscription, payload)
                delivered += 1
            except WebPushError as exc:
                if exc.status in GONE_STATUSES:
                    self.store.delete_push_subscription(subscription.endpoint)
                    log.info("abonnement expiré supprimé", extra={"fields": {"service": host}})
                else:
                    log.warning(
                        "notification push refusée",
                        extra={"fields": {"service": host, "status": exc.status}},
                    )
            except Exception as exc:
                log.warning(
                    "notification push non envoyée",
                    extra={"fields": {"service": host, "error": type(exc).__name__}},
                )
        return delivered > 0


class CompositeNotifier:
    """Envoie sur tous les canaux ; une panne d'un canal n'empêche pas les autres."""

    def __init__(self, notifiers: Sequence[Notifier]) -> None:
        self.notifiers = list(notifiers)

    def send(self, text: str) -> bool:
        delivered = False
        for notifier in self.notifiers:
            try:
                delivered = notifier.send(text) or delivered
            except Exception as exc:
                log.warning(
                    "canal de notification en erreur",
                    extra={"fields": {"error": type(exc).__name__}},
                )
        return delivered


def generate_vapid_keys() -> tuple[str, str]:
    """(clé publique, clé privée) au format base64url, prêtes pour le panel et le moteur."""
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import ec

    key = ec.generate_private_key(ec.SECP256R1())
    private = key.private_numbers().private_value.to_bytes(32, "big")
    public = key.public_key().public_bytes(
        serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint
    )

    def encode(raw: bytes) -> str:
        return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()

    return encode(public), encode(private)


def check_vapid_private_key(private_key: str) -> Any:
    """Valide une clé privée (lève ValueError si elle est invalide)."""
    from py_vapid import Vapid

    try:
        return Vapid.from_string(private_key)
    except Exception as exc:
        raise ValueError("clé VAPID privée invalide") from exc
