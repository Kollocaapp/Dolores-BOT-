"""Trace en direct : les messages « scan » et « cycle » reflètent les vraies valeurs du moment."""

from datetime import timedelta
from decimal import Decimal

from fakes import FakeStore
from nexus_engine.agents.core import NexusCore
from nexus_engine.market.collector import CollectReport
from nexus_engine.market.quality import QualityIssue
from nexus_engine.monitoring.trace import scan_payload
from test_agents import NOW, PAIR, PARAMS, flat_hours


def test_scan_reports_each_source_price_age_and_failures():
    report = CollectReport(
        latest_close={f"coinbase:{PAIR}": "110.5", f"kraken:{PAIR}": "110.4"},
        latest_at={
            f"coinbase:{PAIR}": (NOW - timedelta(seconds=20)).isoformat(),
            f"kraken:{PAIR}": (NOW - timedelta(seconds=75)).isoformat(),
        },
        reference_prices={PAIR: "110.45"},
        reference_name="coingecko",
        issues=[QualityIssue("source_error", "kraken", PAIR, {"error": "délai dépassé"})],
    )
    payload = scan_payload(report, NOW)
    assert payload["quotes"][PAIR]["coinbase"] == {"price": "110.5", "age_s": 20.0}
    assert payload["quotes"][PAIR]["kraken"]["age_s"] == 75.0
    assert payload["failed_sources"] == ["kraken"]
    assert payload["reference"] == {"name": "coingecko", "prices": {PAIR: "110.45"}}
    assert payload["issues"] == {"source_error": 1}


def test_core_publishes_one_cycle_message_with_real_values():
    store = FakeStore()
    store.candles = []
    for candle in flat_hours([100] * 10 + [110, 110]):
        store.candles.append(candle)
    core = NexusCore(
        store, pairs=[PAIR], params=PARAMS, fast=3, slow=6, daily_loss_pct=Decimal("5")
    )
    core.step(NOW)
    cycles = [m for m in store.messages if m.kind == "cycle"]
    assert len(cycles) == 1
    message = cycles[0]
    assert message.agent == "core"
    info = message.payload["pairs"][PAIR]
    assert info["signal"] in ("buy", "sell", "hold")
    assert info["price"] is not None and info["age_s"] is not None
    portfolio = message.payload["portfolios"]["u1"]
    assert Decimal(portfolio["equity"]) > 0 and portfolio["paused"] is False
    assert message.payload["buying_allowed"] is True
    assert set(message.payload["counts"]) >= {"fills", "stops", "decisions", "vetoes"}
