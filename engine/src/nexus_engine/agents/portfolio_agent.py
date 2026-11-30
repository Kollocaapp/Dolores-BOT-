"""Portfolio Agent : seul agent qui modifie les portefeuilles fictifs.

Il n'exécute un ordre qu'avec une approbation authentique du Risk Agent (sceau vérifié).
La base impose la même règle : un ordre en attente ou exécuté doit porter
l'approbation du risque. Chaque action est une transaction : écriture, journal en clair
et messages JSON des agents, tout ou rien.
"""

from __future__ import annotations

from collections.abc import Sequence
from datetime import date, datetime
from decimal import Decimal
from typing import Protocol

from nexus_engine.agents.orders import OrderProposal
from nexus_engine.agents.risk import RiskAgent, RiskApproval, RiskContext, RiskDecision
from nexus_engine.backtest.simulation import BUY, SimulationParams
from nexus_engine.market.aggregate import MarketView
from nexus_engine.portfolio.ledger import plan_buy, settle_sell, settle_stop
from nexus_engine.portfolio.model import (
    PENDING,
    REASON_SIGNAL,
    REASON_STOP,
    REJECTED,
    AgentMessage,
    CancelOrder,
    CancelPending,
    CloseStop,
    Exit,
    FillBuy,
    FillSell,
    InsertOrder,
    JournalEntry,
    Log,
    Op,
    Order,
    Position,
    Publish,
    UpdatePortfolio,
)


class CommitStore(Protocol):
    def commit(self, ops: Sequence[Op]) -> bool: ...

    def insert_snapshot(
        self, portfolio_id: str, at: datetime, cash: Decimal, equity: Decimal
    ) -> None: ...


def _money(value: Decimal) -> str:
    return f"{value.quantize(Decimal('0.01'))}"


def _units(value: Decimal) -> str:
    return f"{value.quantize(Decimal('0.00000001'))}"


class PortfolioAgent:
    name = "portfolio"

    def __init__(self, store: CommitStore, params: SimulationParams, risk: RiskAgent) -> None:
        self.store = store
        self.params = params
        self.risk = risk

    # --- décisions ------------------------------------------------------------------------

    def record_decision(
        self,
        proposal: OrderProposal,
        decision: RiskDecision,
        approval: RiskApproval | None,
        now: datetime,
    ) -> bool:
        """Enregistre une proposition examinée : ordre en attente si autorisé, rejeté sinon."""
        approved = approval is not None and self.risk.verify(approval, proposal.order_key)
        order = Order(
            order_key=proposal.order_key,
            portfolio_id=proposal.portfolio_id,
            pair=proposal.pair,
            side=proposal.side,
            decided_at=proposal.decided_at,
            execute_at=proposal.execute_at,
            reason=proposal.reason
            if approved
            else f"{proposal.reason} Refusé : {decision.summary}.",
            status=PENDING if approved else REJECTED,
            risk_approved_at=approval.issued_at if approved and approval else None,
        )
        if approved:
            entry = JournalEntry(
                now,
                "decision",
                f"{proposal.reason} Autorisé par le Risk Agent. Ordre simulé à l'ouverture de "
                f"{proposal.execute_at:%d/%m %H:%M} UTC.",
                proposal.portfolio_id,
                proposal.pair,
                {"order_key": proposal.order_key},
            )
        else:
            entry = JournalEntry(
                now,
                "veto",
                f"{proposal.reason} Refusé par le Risk Agent : {decision.summary}.",
                proposal.portfolio_id,
                proposal.pair,
                {"order_key": proposal.order_key},
            )
        ctx = (proposal.portfolio_id, proposal.pair)
        return self.store.commit(
            [
                Publish(AgentMessage(now, "market", "signal", proposal.signal.payload(), *ctx)),
                Publish(AgentMessage(now, proposal.agent, "proposal", proposal.payload(), *ctx)),
                Publish(AgentMessage(now, "risk", "review", decision.payload(), *ctx)),
                InsertOrder(order),
                Log(entry),
            ]
        )

    # --- exécutions -----------------------------------------------------------------------

    def execute(
        self,
        order: Order,
        approval: RiskApproval,
        open_price: Decimal,
        ctx: RiskContext,
        now: datetime,
    ) -> bool:
        if not self.risk.verify(approval, order.order_key):
            raise PermissionError("exécution refusée : aucune approbation valide du Risk Agent")
        if order.side == BUY:
            return self._buy(order, open_price, ctx, now)
        return self._sell(order, open_price, ctx, now)

    def _buy(self, order: Order, open_price: Decimal, ctx: RiskContext, now: datetime) -> bool:
        plan = plan_buy(ctx.portfolio.cash, ctx.equity, open_price, self.params)
        if plan is None:  # déjà vérifié par le Risk Agent ; garde-fou
            return self.cancel(order, "capital insuffisant", now)
        position = Position(
            portfolio_id=order.portfolio_id,
            pair=order.pair,
            quantity=plan.quantity,
            entry_price=plan.fill_price,
            cost=plan.notional,
            entry_fee=plan.fee,
            stop_price=plan.stop_price,
            opened_at=order.execute_at,
        )
        message = (
            f"Achat simulé {order.pair} : {_units(plan.quantity)} unités à "
            f"{_money(plan.fill_price)} € pour {_money(plan.notional)} € "
            f"(frais {_money(plan.fee)} €). Stop-loss à {_money(plan.stop_price)} €."
        )
        payload = {
            "order_key": order.order_key,
            "fill_price": str(plan.fill_price),
            "quantity": str(plan.quantity),
            "fee": str(plan.fee),
            "stop_price": str(plan.stop_price),
        }
        return self.store.commit(
            [
                FillBuy(order.order_key, position, cash_after=ctx.portfolio.cash - plan.notional),
                Log(
                    JournalEntry(
                        now,
                        "fill",
                        f"{order.reason} {message}",
                        order.portfolio_id,
                        order.pair,
                        payload,
                    )
                ),
                Publish(
                    AgentMessage(now, "portfolio", "fill", payload, order.portfolio_id, order.pair)
                ),
            ]
        )

    def _sell(self, order: Order, open_price: Decimal, ctx: RiskContext, now: datetime) -> bool:
        position = next((p for p in ctx.positions if p.pair == order.pair), None)
        if position is None or position.id is None:
            return self.cancel(order, "aucune position ouverte à vendre", now)
        s = settle_sell(position.quantity, open_price, position.cost, self.params)
        exit_ = Exit(s.price, s.fee, REASON_SIGNAL, order.execute_at, s.pnl)
        message = (
            f"Vente simulée {order.pair} à {_money(s.price)} € (frais {_money(s.fee)} €). "
            f"Résultat : {_money(s.pnl)} €."
        )
        payload = {"order_key": order.order_key, "exit_price": str(s.price), "pnl": str(s.pnl)}
        return self.store.commit(
            [
                FillSell(
                    order.order_key,
                    position.id,
                    position.quantity,
                    exit_,
                    cash_after=ctx.portfolio.cash + s.net,
                ),
                Log(
                    JournalEntry(
                        now,
                        "fill",
                        f"{order.reason} {message}",
                        order.portfolio_id,
                        order.pair,
                        payload,
                    )
                ),
                Publish(
                    AgentMessage(now, "portfolio", "fill", payload, order.portfolio_id, order.pair)
                ),
            ]
        )

    def check_stop(
        self, position: Position, view: MarketView, cash: Decimal, now: datetime
    ) -> bool | None:
        """Ferme la position si une minute a touché son stop. None si rien à faire.

        Le stop-loss a été fixé à l'entrée, dans les limites du Risk Agent : il s'exécute
        sans nouvelle approbation, car il ne fait que réduire le risque.
        """
        if position.id is None:
            return None
        for minute in view.minutes:
            if minute.open_time < position.opened_at or minute.low > position.stop_price:
                continue
            s = settle_stop(
                position.quantity, position.stop_price, minute.open, position.cost, self.params
            )
            exit_ = Exit(s.price, s.fee, REASON_STOP, minute.open_time, s.pnl)
            message = (
                f"Stop-loss {position.pair} déclenché : position fermée à {_money(s.price)} € "
                f"(seuil {_money(position.stop_price)} €). "
                f"Résultat : {_money(s.pnl)} €, frais inclus."
            )
            payload = {"position_id": position.id, "exit_price": str(s.price), "pnl": str(s.pnl)}
            return self.store.commit(
                [
                    CloseStop(position.id, exit_, cash_after=cash + s.net),
                    Log(
                        JournalEntry(
                            now, "stop", message, position.portfolio_id, position.pair, payload
                        )
                    ),
                    Publish(
                        AgentMessage(
                            now, "portfolio", "stop", payload, position.portfolio_id, position.pair
                        )
                    ),
                ]
            )
        return None

    # --- gestion ---------------------------------------------------------------------------

    def cancel(self, order: Order, reason: str, now: datetime, agent: str = "portfolio") -> bool:
        return self.store.commit(
            [
                CancelOrder(order.order_key, reason),
                Log(
                    JournalEntry(
                        now,
                        "skip",
                        f"Ordre annulé ({order.side} {order.pair}) : {reason}.",
                        order.portfolio_id,
                        order.pair,
                        {"order_key": order.order_key},
                    )
                ),
                Publish(
                    AgentMessage(
                        now,
                        agent,
                        "cancel",
                        {"order_key": order.order_key, "reason": reason},
                        order.portfolio_id,
                        order.pair,
                    )
                ),
            ]
        )

    def pause(self, portfolio_id: str, reason: str, now: datetime) -> bool:
        return self.store.commit(
            [
                UpdatePortfolio(portfolio_id, {"paused": True, "pause_reason": reason}),
                CancelPending(portfolio_id, "portefeuille en pause", side=BUY),
                Log(
                    JournalEntry(
                        now,
                        "pause",
                        f"Portefeuille mis en pause : {reason}. "
                        "Achats bloqués, sorties maintenues. "
                        "Reprise manuelle requise.",
                        portfolio_id,
                    )
                ),
                Publish(AgentMessage(now, "risk", "pause", {"reason": reason}, portfolio_id)),
            ]
        )

    def start_day(self, portfolio_id: str, today: date, equity: Decimal) -> bool:
        return self.store.commit(
            [UpdatePortfolio(portfolio_id, {"day_start_date": today, "day_start_equity": equity})]
        )

    def snapshot(self, portfolio_id: str, now: datetime, cash: Decimal, equity: Decimal) -> None:
        self.store.insert_snapshot(portfolio_id, now, cash, equity)
