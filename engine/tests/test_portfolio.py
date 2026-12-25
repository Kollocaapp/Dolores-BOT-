from dataclasses import replace
from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest

from fakes import FakeStore
from nexus_engine.backtest.simulation import SimulationParams
from nexus_engine.market.aggregate import build_view
from nexus_engine.market.models import Candle
from nexus_engine.portfolio.ledger import (
    MIN_NOTIONAL,
    equity_of,
    plan_buy,
    settle_sell,
    settle_stop,
)
from nexus_engine.portfolio.model import (
    CANCELLED,
    FILLED,
    REJECTED,
    Exit,
    FillBuy,
    InsertOrder,
    Order,
    Portfolio,
    Position,
)
from nexus_engine.portfolio.trader import Trader

D = Decimal
T0 = datetime(2026, 11, 1, tzinfo=UTC)  # début d'une heure
PARAMS = SimulationParams()  # 1000 €, frais 0,6 %, glissement 0,1 %, 20 %, stop 5 %
PAIR = "BTC/EUR"


def minute(hour: int, minute_: int, value, *, low=None, pair=PAIR) -> Candle:
    price = D(str(value))
    return Candle(
        source="coinbase",
        pair=pair,
        interval_s=60,
        open_time=T0 + timedelta(hours=hour, minutes=minute_),
        open=price,
        high=price,
        low=D(str(low)) if low is not None else price,
        close=price,
        volume=D("1"),
    )


def flat_hours(values: list, pair=PAIR) -> list[Candle]:
    """Chaque heure vaut une valeur constante : ouverture, plus haut, plus bas, clôture."""
    return [minute(h, m, v, pair=pair) for h, v in enumerate(values) for m in range(60)]


def replace_minute(candles: list[Candle], hour: int, minute_: int, **changes) -> list[Candle]:
    target = T0 + timedelta(hours=hour, minutes=minute_)
    return [replace(c, **changes) if c.open_time == target else c for c in candles]


DAILY_LIMIT = D("5")


def trader_for(store: FakeStore, daily_loss_pct: Decimal = DAILY_LIMIT) -> Trader:
    return Trader(
        store,
        pairs=(PAIR,),
        params=PARAMS,
        fast=3,
        slow=6,
        daily_loss_pct=daily_loss_pct,
    )


def kinds(store: FakeStore) -> list[str]:
    return [e.kind for e in store.journal]


# --- calculs purs -----------------------------------------------------------------------------


def test_buy_plan_matches_backtest_rules():
    plan = plan_buy(D("1000"), D("1000"), D("100"), PARAMS)
    assert plan.notional == D("200")  # 20 % de l'équité
    assert plan.fill_price == D("100.1")  # glissement défavorable à l'achat
    assert plan.fee == D("1.2")
    assert plan.quantity == (D("200") - D("1.2")) / D("100.1")
    assert plan.stop_price == D("100.1") * D("0.95")


def test_buy_limited_by_available_cash_and_minimum():
    plan = plan_buy(D("15"), D("1000"), D("100"), PARAMS)
    assert plan.notional == D("15")
    assert plan_buy(D("9"), D("1000"), D("100"), PARAMS) is None
    assert D("10") == MIN_NOTIONAL


def test_sell_and_stop_settlements():
    cost = D("200")
    sell = settle_sell(D("2"), D("110"), cost, PARAMS)
    assert sell.price == D("110") * D("0.999")
    assert sell.net == sell.proceeds - sell.fee
    assert sell.pnl == sell.proceeds - sell.fee - cost

    stop = settle_stop(D("2"), D("100"), D("95"), cost, PARAMS)  # ouverture sous le stop
    assert stop.price == D("95") * D("0.999")
    gap_free = settle_stop(D("2"), D("100"), D("101"), cost, PARAMS)
    assert gap_free.price == D("100") * D("0.999")


def test_equity_values_positions_at_last_price():
    position = Position(
        portfolio_id="u1",
        pair=PAIR,
        quantity=D("2"),
        entry_price=D("100"),
        cost=D("200"),
        entry_fee=D("1.2"),
        stop_price=D("95"),
        opened_at=T0,
    )
    assert equity_of(D("800"), [position], {PAIR: D("110")}) == D("1020")
    with pytest.raises(KeyError):
        equity_of(D("800"), [position], {})


def test_aggregate_hours_and_open_price():
    complete = flat_hours([100])
    view = build_view(complete)
    assert len(view.hours) == 1
    assert view.hour_open[T0] == D("100")

    partial = [c for c in complete if c.open_time >= T0 + timedelta(minutes=5)]
    view = build_view(partial)
    assert T0 not in view.hour_open  # pas de prix d'ouverture fiable


# --- scénarios du trader ----------------------------------------------------------------------


def stop_scenario_store() -> tuple[FakeStore, dict[str, datetime]]:
    """Heures 0-9 à 100, heures 10-14 à 110 (achat à 10), heure 13 : mèche sous le stop."""
    store = FakeStore()
    candles = flat_hours([100] * 10 + [110] * 5 + [110] * 3)
    candles = replace_minute(candles, 13, 30, low=100)
    store.candles = candles
    times = {
        "decide": T0 + timedelta(hours=11, minutes=1),
        "fill": T0 + timedelta(hours=11, minutes=2),
        "stop": T0 + timedelta(hours=14, minutes=0),
    }
    return store, times


def test_buy_then_stop_loss_full_cycle():
    store, t = stop_scenario_store()
    trader = trader_for(store)

    trader.step(t["decide"])  # décision sur l'heure 10 (signal haussier)
    assert len(store.orders) == 1
    (order,) = store.orders.values()
    assert order.side == "buy" and order.execute_at == T0 + timedelta(hours=11)
    assert kinds(store) == ["decision"]

    trader.step(t["fill"])  # exécution à l'ouverture de l'heure 11
    (order,) = store.orders.values()
    assert order.status == FILLED
    (position,) = store.positions
    assert position.status == "open"
    assert position.entry_price == D("110") * D("1.001")
    assert store.portfolios["u1"].cash == D("1000") - D("200")

    trader.step(t["stop"])  # la mèche de l'heure 13 touche le stop
    (position,) = store.positions
    assert position.status == "closed"
    assert position.exit_reason == "stop_loss"
    assert position.closed_at == T0 + timedelta(hours=13, minutes=30)
    assert kinds(store) == ["decision", "fill", "stop"]

    # Invariant : le solde final vaut le capital initial plus le résultat de la position.
    assert store.portfolios["u1"].cash == D("1000") + position.pnl
    assert position.pnl < 0


def test_repeating_an_iteration_creates_nothing_twice():
    store, t = stop_scenario_store()
    trader = trader_for(store)
    trader.step(t["decide"])
    trader.step(t["fill"])
    trader.step(t["stop"])
    before = (len(store.orders), len(store.positions), len(store.journal))
    for _ in range(3):
        trader.step(t["stop"])
        trader.step(t["fill"])
        trader.step(t["decide"])
    assert (len(store.orders), len(store.positions), len(store.journal)) == before


def test_sell_signal_closes_the_position():
    store = FakeStore()
    values = [100] * 10 + [110] * 5 + [106] * 2  # la vente se produit après le croisement
    store.candles = flat_hours(values)
    trader = trader_for(store)
    trader.step(T0 + timedelta(hours=11, minutes=1))  # achat décidé
    trader.step(T0 + timedelta(hours=11, minutes=2))  # exécuté
    trader.step(T0 + timedelta(hours=16, minutes=1))  # vente décidée sur l'heure 15
    trader.step(T0 + timedelta(hours=16, minutes=2))  # exécutée à l'ouverture de l'heure 16

    (position,) = store.positions
    assert position.status == "closed" and position.exit_reason == "signal"
    assert kinds(store) == ["decision", "fill", "decision", "fill"]
    assert store.portfolios["u1"].cash == D("1000") + position.pnl


def test_paused_portfolio_never_buys_and_veto_is_explained():
    store, t = stop_scenario_store()
    store.portfolios["u1"] = Portfolio(
        id="u1",
        initial_capital=D("1000"),
        cash=D("1000"),
        day_start_date=t["decide"].date(),
        day_start_equity=D("2000"),  # 50 % de baisse apparente : limite franchie
    )
    trader = trader_for(store)
    trader.step(t["decide"])
    assert store.portfolios["u1"].paused
    assert kinds(store) == ["pause", "veto"]
    # Le signal d'achat est examiné puis refusé par le Risk Agent, avec son motif.
    (order,) = store.orders.values()
    assert order.status == REJECTED
    assert "portefeuille en pause" in order.reason
    assert store.positions == []
    # Refus définitif enregistré une fois : aucune répétition aux itérations suivantes.
    trader.step(t["decide"] + timedelta(minutes=1))
    assert kinds(store) == ["pause", "veto"]


def test_sells_and_stops_still_allowed_during_pause():
    store, t = stop_scenario_store()
    trader = trader_for(store)
    trader.step(t["decide"])
    trader.step(t["fill"])
    pf = store.portfolios["u1"]
    store.portfolios["u1"] = replace(
        pf,
        paused=True,
        pause_reason="test",
        day_start_date=t["stop"].date(),
        day_start_equity=pf.cash,
    )
    trader.step(t["stop"])
    (position,) = store.positions
    assert position.status == "closed"


def test_pending_buy_cancelled_when_open_price_missing_for_an_hour():
    store = FakeStore()
    values = [100] * 10 + [110] * 5
    candles = flat_hours(values)
    gap = {T0 + timedelta(hours=11, minutes=m) for m in range(5)}  # ouverture absente
    candles = [c for c in candles if c.open_time not in gap]
    store.candles = candles
    trader = trader_for(store)
    trader.step(T0 + timedelta(hours=11, minutes=1))  # décision
    assert len(store.orders) == 1
    trader.step(T0 + timedelta(hours=12, minutes=0))  # l'heure 11 est passée sans prix fiable
    order = min(store.orders.values(), key=lambda o: o.decided_at)
    assert order.status == CANCELLED
    assert "prix d'ouverture indisponible" in order.reason
    assert store.positions == []


def test_insufficient_cash_is_vetoed_by_risk_agent():
    store, t = stop_scenario_store()
    store.portfolios["u1"] = Portfolio(id="u1", initial_capital=D("1000"), cash=D("5"))
    trader = trader_for(store)
    trader.step(t["decide"])
    trader.step(t["fill"])
    (order,) = store.orders.values()
    assert order.status == REJECTED  # refusé dès la proposition par le Risk Agent
    assert "capital insuffisant" in order.reason
    assert store.positions == []
    assert kinds(store) == ["veto"]


def test_commit_is_all_or_nothing():
    store = FakeStore()
    order = Order(
        order_key="k1",
        portfolio_id="u1",
        pair=PAIR,
        side="buy",
        decided_at=T0,
        execute_at=T0 + timedelta(hours=1),
        reason="test",
    )
    assert store.commit([InsertOrder(order)])
    position = Position(
        portfolio_id="u1",
        pair=PAIR,
        quantity=D("1"),
        entry_price=D("100"),
        cost=D("100"),
        entry_fee=D("0.6"),
        stop_price=D("95"),
        opened_at=T0,
    )
    # L'ordre est déjà traité : la position ne doit pas être créée non plus.
    store.orders["k1"] = replace(order, status=FILLED)
    assert not store.commit([FillBuy("k1", position, cash_after=D("900"))])
    assert store.positions == []
    assert store.portfolios["u1"].cash == D("1000")


def test_exit_record_is_consistent():
    exit_ = Exit(
        price=D("100"),
        fee=D("1"),
        reason="stop_loss",
        closed_at=T0,
        pnl=D("-3"),
    )
    assert exit_.pnl == D("-3")


def test_journal_kinds_are_checked():
    from nexus_engine.portfolio.model import JournalEntry

    with pytest.raises(ValueError):
        JournalEntry(T0, "inconnu", "x")
