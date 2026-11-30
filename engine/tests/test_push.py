import json
import logging

import pytest

from fakes import FakeEngineStore
from nexus_engine.config import ConfigError, Settings
from nexus_engine.main import main
from nexus_engine.monitoring.control import EngineControl
from nexus_engine.monitoring.push import (
    CompositeNotifier,
    PushSubscription,
    WebPushError,
    WebPushNotifier,
    check_vapid_private_key,
    generate_vapid_keys,
)

FAKE_VALUE = "valeur-factice-de-test"


def sub(n, host="fcm.googleapis.com"):
    return PushSubscription(f"https://{host}/send/{n}", "p" * 87, "a" * 22)


class Store:
    def __init__(self, subscriptions):
        self.subscriptions = list(subscriptions)
        self.deleted = []

    def load_push_subscriptions(self):
        return list(self.subscriptions)

    def delete_push_subscription(self, endpoint):
        self.deleted.append(endpoint)


def test_push_sent_to_every_subscription_with_json_payload():
    sent = []
    store = Store([sub(1), sub(2)])
    notifier = WebPushNotifier(store, lambda s, payload: sent.append((s.endpoint, payload)))
    assert notifier.send("Moteur en pause : test") is True
    assert [e for e, _ in sent] == [s.endpoint for s in store.subscriptions]
    payload = json.loads(sent[0][1])
    assert payload == {"title": "NEXUS", "body": "Moteur en pause : test", "url": "/etat"}


def test_no_subscription_means_nothing_sent():
    called = []
    notifier = WebPushNotifier(Store([]), lambda s, p: called.append(1))
    assert notifier.send("x") is False
    assert called == []


def test_expired_subscription_is_removed_and_others_still_served():
    def sender(subscription, payload):
        if subscription.endpoint.endswith("/1"):
            raise WebPushError(410)

    store = Store([sub(1), sub(2)])
    assert WebPushNotifier(store, sender).send("x") is True
    assert store.deleted == [sub(1).endpoint]


def test_temporary_failure_keeps_subscription_and_reports_not_delivered(caplog):
    def sender(subscription, payload):
        raise WebPushError(500)

    store = Store([sub(1)])
    caplog.set_level(logging.DEBUG)
    assert WebPushNotifier(store, sender).send("x") is False
    assert store.deleted == []


def test_logs_never_contain_endpoint_or_keys(caplog):
    def sender(subscription, payload):
        raise RuntimeError(f"échec {subscription.endpoint} {subscription.auth}")

    store = Store([sub(7)])
    notifier = WebPushNotifier(store, sender)
    caplog.set_level(logging.DEBUG)
    notifier.send("x")
    text = " ".join(f"{r.getMessage()} {r.__dict__}" for r in caplog.records)
    assert "send/7" not in text and "a" * 22 not in text and "p" * 87 not in text
    assert "fcm.googleapis.com" in text  # seul l'hôte du service est journalisé
    assert "***" in repr(notifier)


def test_composite_survives_a_failing_channel():
    class Broken:
        def send(self, text):
            raise RuntimeError("canal en panne")

    class Good:
        def __init__(self):
            self.sent = []

        def send(self, text):
            self.sent.append(text)
            return True

    good = Good()
    assert CompositeNotifier([Broken(), good]).send("alerte") is True
    assert good.sent == ["alerte"]
    assert CompositeNotifier([Broken()]).send("alerte") is False


def test_alert_goes_out_through_the_push_channel():
    sent = []
    store = FakeEngineStore()
    notifier = WebPushNotifier(Store([sub(1)]), lambda s, p: sent.append(p))
    control = EngineControl(store, notifier)
    control.alert("critical", "system", "Moteur arrêté : test")
    assert json.loads(sent[0])["body"] == "NEXUS · Moteur arrêté : test"
    assert store.alerts[0][3] is True  # marquée comme notifiée


def test_generated_vapid_keys_are_valid_and_unique():
    public, private = generate_vapid_keys()
    assert len(public) == 87 and len(private) == 43  # 65 et 32 octets en base64url
    assert "=" not in public + private
    check_vapid_private_key(private)  # ne lève pas
    assert generate_vapid_keys() != (public, private)
    with pytest.raises(ValueError):
        check_vapid_private_key("pas-une-cle")


def test_real_sender_builds_a_valid_signed_request(monkeypatch):
    """pywebpush est appelé avec la clé et les claims attendus (aucun envoi réseau)."""
    import pywebpush

    from nexus_engine.monitoring.push import make_sender

    seen = {}

    def fake_webpush(**kwargs):
        seen.update(kwargs)

    monkeypatch.setattr(pywebpush, "webpush", fake_webpush)
    _, private = generate_vapid_keys()
    make_sender(private, "https://panel.example.com")(sub(1), '{"a":1}')
    assert seen["vapid_private_key"] == private
    assert seen["vapid_claims"] == {"sub": "https://panel.example.com"}
    assert seen["subscription_info"]["keys"] == {"p256dh": "p" * 87, "auth": "a" * 22}
    assert seen["data"] == '{"a":1}' and seen["ttl"] == 3600


def test_vapid_private_key_is_secret_in_settings_and_panel_url_is_https():
    base = {"NEXUS_DATABASE_URL": "postgresql://u:p@h/db"}
    s = Settings.from_env({**base, "NEXUS_VAPID_PRIVATE_KEY": FAKE_VALUE})
    assert s.vapid_private_key == FAKE_VALUE and FAKE_VALUE not in repr(s)
    assert Settings.from_env(base).vapid_private_key is None
    with pytest.raises(ConfigError, match="https"):
        Settings.from_env({**base, "NEXUS_PANEL_URL": "http://insecure.example.com"})


def test_vapid_command_needs_no_database(monkeypatch, capsys):
    monkeypatch.delenv("NEXUS_DATABASE_URL", raising=False)
    assert main(["vapid"]) == 0
    out = capsys.readouterr().out
    assert "NEXT_PUBLIC_VAPID_PUBLIC_KEY" in out and "SECRÈTE" in out
