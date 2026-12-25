"""Agents décisionnels : signaux, examen du risque, chaîne Risk → Portfolio, journalisation."""

from dataclasses import replace
from datetime import timedelta
from decimal import Decimal

import pytest

from factories import candle
from fakes import FakeStore
from nexus_engine.agents.market import MarketAgent
from nexus_engine.agents.orders import BuyAgent, SellAgent
from nexus_engine.agents.portfolio_agent import PortfolioAgent
from nexus_engine.agents.risk import RiskAgent, RiskApproval, RiskContext
from nexus_engine.agents.strategy import StrategyAgent
from nexus_engine.market.aggregate import MarketView, build_view
from nexus_engine.portfolio.model import FILLED, PENDING, Order, Portfolio, Position
from test_portfolio import PAIR, PARAMS, T0, flat_hours, stop_scenario_store, trader_for

D = Decimal
BUY, SELL, HOLD = "buy", "sell", "hold"
NOW = T0 + timedelta(hours=11, minutes=1)


def buy_signal():
    # Croisement haussier sur la dernière heure terminée (heure 10).
    view = build_view(flat_hours([100] * 10 + [110]))
    return MarketAgent(3, 6).analyze(PAIR, view)


PRICE = D("110")


def context(portfolio=None, positions=(), age=0.0, price=PRICE):
    portfolio = portfolio or Portfolio(id="u1", initial_capital=D("1000"), cash=D("1000"))
    return RiskContext(
        portfolio=portfolio,
        positions=tuple(positions),
        prices={PAIR: price},
        data_age_s={PAIR: age},
        equity=portfolio.cash,
        now=NOW,
    )


def position():
    return Position(
        portfolio_id="u1",
        pair=PAIR,
        quantity=D("1"),
        entry_price=D("100"),
        cost=D("100"),
        entry_fee=D("0.6"),
        stop_price=D("95"),
        opened_at=T0,
        id=1,
    )


# --- Market Agent --------------------------------------------------------------------------


def test_market_agent_needs_enough_history():
    signal = MarketAgent(3, 6).analyze(PAIR, build_view(flat_hours([100] * 5)))
    assert signal.signal == "hold"
    assert signal.confidence == D("0")
    assert "Historique insuffisant" in signal.explanation


def test_market_agent_explains_crossover_with_confidence():
    signal = buy_signal()
    assert signal.signal == "buy"
    assert signal.hour == T0 + timedelta(hours=10)
    assert D("0") < signal.confidence <= D("1")
    assert "croisement haussier" in signal.explanation
    assert "écart" in signal.explanation
    assert signal.payload()["confidence"] == str(signal.confidence)


# --- Buy et Sell Agents --------------------------------------------------------------------


def test_buy_and_sell_agents_propose_only_when_relevant():
    signal = buy_signal()
    proposal = BuyAgent().propose("u1", signal, holds_pair=False, pending_sides=set())
    assert proposal is not None
    assert proposal.execute_at == signal.hour + timedelta(hours=1)
    assert proposal.order_key == f"u1|{PAIR}|buy|{signal.hour.isoformat()}"
    assert BuyAgent().propose("u1", signal, holds_pair=True, pending_sides=set()) is None
    assert BuyAgent().propose("u1", signal, holds_pair=False, pending_sides={"buy"}) is None
    assert SellAgent().propose("u1", signal, holds_pair=True, pending_sides=set()) is None


# --- Risk Agent ----------------------------------------------------------------------------


def risk():
    return RiskAgent(PARAMS, D("5"))


def proposal():
    return BuyAgent().propose("u1", buy_signal(), holds_pair=False, pending_sides=set())


def test_risk_approves_a_sound_buy():
    decision, approval = risk().review_proposal(proposal(), context())
    assert decision.approved and approval is not None
    assert all(c.passed for c in decision.checks)
    names = {c.name for c in decision.checks}
    assert {"donnees_fraiches", "stop_loss_obligatoire", "portefeuille_actif"} <= names


def test_risk_vetoes_paused_portfolio_definitively():
    paused = Portfolio(
        id="u1", initial_capital=D("1000"), cash=D("1000"), paused=True, pause_reason="x"
    )
    decision, approval = risk().review_proposal(proposal(), context(paused))
    assert approval is None and not decision.retryable
    assert "portefeuille en pause" in decision.summary


def test_risk_defers_on_stale_data():
    decision, approval = risk().review_proposal(proposal(), context(age=61))
    assert approval is None and decision.retryable
    assert "trop anciennes" in decision.summary


def test_risk_vetoes_insufficient_capital_and_daily_loss():
    poor = Portfolio(id="u1", initial_capital=D("1000"), cash=D("5"))
    decision, _ = risk().review_proposal(proposal(), context(poor))
    assert "capital insuffisant" in decision.summary and not decision.retryable

    losing = Portfolio(
        id="u1", initial_capital=D("1000"), cash=D("900"), day_start_equity=D("1000")
    )
    decision, _ = risk().review_proposal(proposal(), context(losing))
    assert "perte journalière" in decision.summary


def test_risk_vetoes_second_position_on_same_pair():
    decision, approval = risk().review_proposal(proposal(), context(positions=[position()]))
    assert approval is None
    assert "position déjà ouverte" in decision.summary


# --- Chaîne Risk → Portfolio (critère de passage) -----------------------------------------


def pending_order():
    p = proposal()
    return Order(
        order_key=p.order_key,
        portfolio_id="u1",
        pair=PAIR,
        side="buy",
        decided_at=p.decided_at,
        execute_at=p.execute_at,
        reason="test",
        risk_approved_at=NOW,
    )


def test_portfolio_agent_refuses_forged_approval():
    store = FakeStore()
    agent = PortfolioAgent(store, PARAMS, risk())
    order = pending_order()
    forged = RiskApproval(order.order_key, NOW, seal=object())
    with pytest.raises(PermissionError):
        agent.execute(order, forged, D("110"), context(), NOW)
    assert store.positions == []


def test_portfolio_agent_refuses_approval_for_another_order():
    store = FakeStore()
    risk_agent = risk()
    agent = PortfolioAgent(store, PARAMS, risk_agent)
    _, approval = risk_agent.review_proposal(proposal(), context())
    other = replace(pending_order(), order_key="autre-ordre")
    with pytest.raises(PermissionError):
        agent.execute(other, approval, D("110"), context(), NOW)


def test_every_order_goes_through_risk_then_portfolio():
    store, t = stop_scenario_store()
    core = trader_for(store)
    core.step(t["decide"])
    core.step(t["fill"])
    core.step(t["stop"])

    # Chaque ordre en attente ou exécuté porte l'approbation du Risk Agent.
    for order in store.orders.values():
        if order.status in (PENDING, FILLED):
            assert order.risk_approved_at is not None

    # Messages structurés, dans l'ordre de la chaîne (hors comparaison horaire).
    chain = [
        (m.agent, m.kind) for m in store.messages if m.agent != "strategy" and m.kind != "cycle"
    ]
    assert chain == [
        ("market", "signal"),
        ("buy", "proposal"),
        ("risk", "review"),
        ("portfolio", "fill"),
        ("portfolio", "stop"),
    ]
    assert any(m.agent == "strategy" for m in store.messages)

    review = next(m for m in store.messages if m.agent == "risk")
    assert review.payload["approved"] is True

    # Chaque décision est expliquée en clair dans le journal.
    decision = next(e for e in store.journal if e.kind == "decision")
    assert "Autorisé par le Risk Agent" in decision.message
    assert "confiance" in decision.message


def test_stale_data_defers_then_decides_when_fresh():
    store = FakeStore()
    candles = flat_hours([100] * 10 + [110] * 2)
    store.candles = candles
    core = trader_for(store)
    # Dernière minute connue : 11:00 ; à 11:03, la donnée a 120 s : trop ancienne.
    late = T0 + timedelta(hours=11, minutes=3)
    store.candles = [c for c in candles if c.open_time <= T0 + timedelta(hours=11)]
    report = core.step(late)
    assert report.deferred == 1
    assert store.orders == {}
    # Les données reviennent : la même heure est examinée et autorisée.
    store.candles = candles
    report = core.step(late)
    assert report.decisions == 1
    assert len(store.orders) == 1


def test_strategy_agent_compares_once_per_hour():
    class History:
        def price_at(self, source, pair, at):
            return D("100")

    agent = StrategyAgent(History())
    portfolios = [
        Portfolio(id="a", initial_capital=D("1000"), cash=D("1000"), created_at=T0),
        Portfolio(id="b", initial_capital=D("1000"), cash=D("1000"), created_at=T0),
    ]
    equities = {"a": D("990"), "b": D("1010")}
    message = agent.compare(NOW, portfolios, equities, {PAIR: D("110")})
    assert message is not None
    ranking = message.payload["ranking"]
    assert [r["portfolio_id"] for r in ranking] == ["b", "a"]
    assert ranking[0]["buy_and_hold_pct"] == {PAIR: "10.00"}
    assert agent.compare(NOW + timedelta(minutes=5), portfolios, equities, {}) is None
    assert agent.compare(NOW + timedelta(hours=1), portfolios, equities, {PAIR: D("110")})


# --- tendance (décision du 2 décembre 2026) ------------------------------------------------


def test_signal_suit_la_tendance_et_pas_seulement_le_croisement():
    # Croisement à l'heure 10, puis la tendance continue : le signal reste à l'achat.
    view = build_view(flat_hours([100] * 10 + [110, 112, 114]))
    s = MarketAgent(3, 6).analyze(PAIR, view)
    assert s.signal == "buy"
    assert "tendance haussière" in s.explanation
    assert s.since is not None and s.since.hour == 10


def test_tendance_baissiere_donne_un_signal_de_vente():
    view = build_view(flat_hours([110] * 10 + [100, 98, 97]))
    s = MarketAgent(3, 6).analyze(PAIR, view)
    assert s.signal == "sell"


def test_robot_demarre_en_tendance_haussiere_achete_sans_attendre_un_croisement():
    from nexus_engine.agents.core import NexusCore

    store = FakeStore()
    store.candles = list(flat_hours([100] * 10 + [110, 112, 114]))
    now = T0 + timedelta(hours=13, minutes=1)
    core = NexusCore(store, pairs=[PAIR], params=PARAMS, fast=3, slow=6, daily_loss_pct=D("5"))
    core.step(now)
    assert [o.side for o in store.orders.values()] == ["buy"]


def test_pas_de_rachat_apres_un_stop_loss_dans_la_meme_tendance():
    from nexus_engine.agents.core import NexusCore

    store = FakeStore()
    store.candles = list(flat_hours([100] * 10 + [110, 112, 114]))
    store.positions.append(
        Position(
            portfolio_id="u1",
            pair=PAIR,
            quantity=D("1"),
            entry_price=D("110"),
            cost=D("110"),
            entry_fee=D("0.6"),
            stop_price=D("104.5"),
            opened_at=T0 + timedelta(hours=11),
            status="closed",
            exit_reason="stop_loss",
            closed_at=T0 + timedelta(hours=12),
            id=1,
        )
    )
    now = T0 + timedelta(hours=13, minutes=1)
    NexusCore(store, pairs=[PAIR], params=PARAMS, fast=3, slow=6, daily_loss_pct=D("5")).step(now)
    assert store.orders == {}  # la tendance a commencé avant le stop : pas de rachat


# --- filtre de tendance (décision du 3 décembre 2026) -------------------------------------


def test_filtre_bloque_l_achat_sous_la_moyenne_longue():
    # Croisement haussier, mais le cours (114) reste sous la moyenne 8 h des clôtures fournies.
    view = build_view(flat_hours([100] * 10 + [110, 112, 114]))
    s = MarketAgent(3, 6, trend=8).analyze(PAIR, view, [D("200")] * 8)
    assert s.signal == "hold"
    assert "Achat bloqué par le filtre" in s.explanation


def test_filtre_laisse_passer_l_achat_au_dessus_de_la_moyenne_longue():
    view = build_view(flat_hours([100] * 10 + [110, 112, 114]))
    s = MarketAgent(3, 6, trend=8).analyze(PAIR, view, [D("90")] * 8)
    assert s.signal == "buy"


def test_filtre_sans_historique_suffisant_n_achete_pas():
    view = build_view(flat_hours([100] * 10 + [110, 112, 114]))
    s = MarketAgent(3, 6, trend=500).analyze(PAIR, view)
    assert s.signal == "hold" and "historique" in s.explanation


def test_filtre_ne_bloque_jamais_une_vente():
    view = build_view(flat_hours([110] * 10 + [100, 98, 97]))
    s = MarketAgent(3, 6, trend=8).analyze(PAIR, view, [D("50")] * 8)
    assert s.signal == "sell"


def test_moyenne_de_tendance_plus_longue_que_la_lente():
    with pytest.raises(ValueError):
        MarketAgent(3, 6, trend=5)


def test_cassure_achete_au_dessus_du_plus_haut_et_vend_sous_le_plus_bas():
    agent = MarketAgent(2, 3, breakout=(10, 5))
    flat = [Decimal("100")] * 10
    hours = [candle(i, o="100") for i in range(4)]
    view = MarketView(minutes=[], hours=hours, hour_open={}, price=None)
    assert agent.analyze("BTC/EUR", view, [*flat, Decimal("101")]).signal == BUY
    assert agent.analyze("BTC/EUR", view, [*flat, Decimal("99")]).signal == SELL
    inside = agent.analyze("BTC/EUR", view, [*flat, Decimal("100")])
    assert inside.signal == HOLD and inside.breakout_high == Decimal("100")
    short = agent.analyze("BTC/EUR", view, [Decimal("100")] * 3 + [Decimal("200")])
    assert short.signal == HOLD  # pas assez d'historique : jamais d'achat


def test_heure_calme_retenue_heure_en_cours_ou_trouee_ecartee():
    def minutes(missing, hours=1):
        return [candle(i, interval_s=60) for i in range(60 * hours) if i not in missing]

    calm = build_view(minutes({0, 7, 31, 59, 60, 119}, hours=2))
    assert [h.open_time for h in calm.hours] == [T0]  # la 2e heure attend encore sa fin
    assert T0 in calm.hour_open
    assert build_view(minutes(set(range(10, 30)))).hours == []  # panne : 40 minutes
    assert build_view(minutes(set(range(50, 60)), hours=2)).hours[0].open_time != T0
