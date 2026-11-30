"""Exécution des portefeuilles fictifs à chaque itération.

Déroulement par portefeuille, dans cet ordre :
1. exécution des ordres en attente dont l'heure est arrivée, à l'ouverture de l'heure ;
2. stop-loss sur les positions ouvertes, minute par minute ;
3. perte journalière, pause éventuelle, instantané d'équité ;
4. nouvelles décisions sur la dernière heure terminée.

Règles (cahier, sections 3, 6 et 10) :
- une décision porte sur une heure terminée et s'exécute à l'ouverture de l'heure suivante ;
- chaque décision a une clé unique : relancer une itération ne crée jamais de doublon ;
- une pause bloque les achats, mais les sorties (vente, stop-loss) restent autorisées ;
- la pause due à la perte journalière ne se lève que manuellement.
"""

from __future__ import annotations

import logging
from collections.abc import Sequence
from dataclasses import asdict, dataclass
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Protocol

from nexus_engine.backtest.simulation import BUY, HOLD, SELL, SimulationParams
from nexus_engine.backtest.strategies import SmaCrossover
from nexus_engine.market.aggregate import MarketView, build_view, floor_hour, floor_minute
from nexus_engine.market.models import Candle
from nexus_engine.portfolio.ledger import equity_of, plan_buy, settle_sell, settle_stop
from nexus_engine.portfolio.model import (
    REASON_SIGNAL,
    REASON_STOP,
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
    Portfolio,
    Position,
    UpdatePortfolio,
)

log = logging.getLogger("nexus_engine.portfolio")
HOUR = timedelta(hours=1)
MINUTE = timedelta(minutes=1)


class PortfolioStore(Protocol):
    def load_portfolios(self) -> list[Portfolio]: ...

    def get_portfolio(self, portfolio_id: str) -> Portfolio: ...

    def load_positions(
        self, portfolio_id: str | None = None, open_only: bool = False
    ) -> list[Position]: ...

    def load_pending_orders(self, portfolio_id: str) -> list[Order]: ...

    def order_exists(self, order_key: str) -> bool: ...

    def load_minutes(
        self, source: str, pair: str, start: datetime, end: datetime
    ) -> list[Candle]: ...

    def commit(self, ops: Sequence[Op]) -> bool: ...

    def insert_snapshot(
        self, portfolio_id: str, at: datetime, cash: Decimal, equity: Decimal
    ) -> None: ...


@dataclass
class StepReport:
    fills: int = 0
    stops: int = 0
    decisions: int = 0
    cancelled: int = 0
    pauses: int = 0
    conflicts: int = 0
    errors: int = 0

    def as_dict(self) -> dict[str, int]:
        return asdict(self)


def _money(value: Decimal) -> str:
    return f"{value.quantize(Decimal('0.01'))}"


def _units(value: Decimal) -> str:
    return f"{value.quantize(Decimal('0.00000001'))}"


def _prices(views: dict[str, MarketView]) -> dict[str, Decimal]:
    return {pair: view.price for pair, view in views.items() if view.price is not None}


class Trader:
    def __init__(
        self,
        store: PortfolioStore,
        *,
        pairs: Sequence[str],
        params: SimulationParams,
        fast: int,
        slow: int,
        daily_loss_pct: Decimal,
        source: str = "coinbase",
    ) -> None:
        if not 1 <= fast < slow:
            raise ValueError("il faut 1 <= fast < slow")
        if not Decimal("0") < daily_loss_pct < 100:
            raise ValueError("la perte journalière maximale doit être entre 0 et 100 %")
        self.store = store
        self.pairs = tuple(pairs)
        self.params = params
        self.fast = fast
        self.slow = slow
        self.daily_loss_pct = daily_loss_pct
        self.source = source

    def step(self, now: datetime) -> StepReport:
        report = StepReport()
        portfolios = self.store.load_portfolios()
        if not portfolios:
            return report

        end = floor_minute(now)
        start = floor_hour(end) - timedelta(minutes=(self.slow + 2) * 60)
        open_positions = self.store.load_positions(open_only=True)
        if open_positions:
            start = min(start, min(p.opened_at for p in open_positions) - MINUTE)
        views = {
            pair: build_view(self.store.load_minutes(self.source, pair, start, end))
            for pair in self.pairs
        }

        for portfolio in portfolios:
            try:
                self._run_portfolio(portfolio.id, now, views, report)
            except Exception as exc:
                report.errors += 1
                log.error(
                    "erreur sur un portefeuille",
                    extra={"fields": {"portfolio": portfolio.id, "error": type(exc).__name__}},
                )
                self.store.commit(
                    [
                        Log(
                            JournalEntry(
                                now,
                                "error",
                                "Itération interrompue pour ce portefeuille : "
                                f"{type(exc).__name__}.",
                                portfolio.id,
                            )
                        )
                    ]
                )
        return report

    # --- par portefeuille -----------------------------------------------------------------

    def _run_portfolio(
        self, portfolio_id: str, now: datetime, views: dict[str, MarketView], report: StepReport
    ) -> None:
        for order in self.store.load_pending_orders(portfolio_id):
            view = views.get(order.pair)
            if view is None:
                self._cancel(order, "paire non suivie", now, report)
            elif order.execute_at in view.hour_open:
                if order.side == BUY:
                    self._fill_buy(order, views, now, report)
                else:
                    self._fill_sell(order, view, now, report)
            elif order.execute_at + HOUR <= now:
                self._cancel(order, "prix d'ouverture indisponible", now, report)

        for position in self.store.load_positions(portfolio_id, open_only=True):
            self._check_stop(position, views[position.pair], now, report)

        # Valorisation et pause avant les décisions : une pause bloque aussi l'achat du jour.
        self._valuate(portfolio_id, views, now, report)
        self._decide(portfolio_id, views, now, report)

    # --- exécutions -----------------------------------------------------------------------

    def _fill_buy(
        self, order: Order, views: dict[str, MarketView], now: datetime, report: StepReport
    ) -> None:
        portfolio = self.store.get_portfolio(order.portfolio_id)
        if portfolio.paused:
            return self._cancel(order, "portefeuille en pause", now, report)
        positions = self.store.load_positions(order.portfolio_id, open_only=True)
        if any(p.pair == order.pair for p in positions):
            return self._cancel(order, "position déjà ouverte sur cette paire", now, report)

        equity = equity_of(portfolio.cash, positions, _prices(views))
        open_price = views[order.pair].hour_open[order.execute_at]
        plan = plan_buy(portfolio.cash, equity, open_price, self.params)
        if plan is None:
            return self._cancel(
                order, f"capital insuffisant (solde {_money(portfolio.cash)} €)", now, report
            )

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
        self._commit_action(
            [
                FillBuy(order.order_key, position, cash_after=portfolio.cash - plan.notional),
                Log(
                    JournalEntry(
                        now,
                        "fill",
                        f"{order.reason} {message}",
                        order.portfolio_id,
                        order.pair,
                        {"order_key": order.order_key, "fill_price": str(plan.fill_price)},
                    )
                ),
            ],
            report,
            "fills",
        )

    def _fill_sell(self, order: Order, view: MarketView, now: datetime, report: StepReport) -> None:
        positions = self.store.load_positions(order.portfolio_id, open_only=True)
        position = next((p for p in positions if p.pair == order.pair), None)
        if position is None:
            return self._cancel(order, "aucune position ouverte à vendre", now, report)

        settlement = settle_sell(
            position.quantity, view.hour_open[order.execute_at], position.cost, self.params
        )
        portfolio = self.store.get_portfolio(order.portfolio_id)
        exit_ = Exit(
            price=settlement.price,
            fee=settlement.fee,
            reason=REASON_SIGNAL,
            closed_at=order.execute_at,
            pnl=settlement.pnl,
        )
        message = (
            f"Vente simulée {order.pair} à {_money(settlement.price)} € "
            f"(frais {_money(settlement.fee)} €). Résultat : {_money(settlement.pnl)} €."
        )
        self._commit_action(
            [
                FillSell(
                    order.order_key,
                    position.id,
                    position.quantity,
                    exit_,
                    cash_after=portfolio.cash + settlement.net,
                ),
                Log(
                    JournalEntry(
                        now,
                        "fill",
                        f"{order.reason} {message}",
                        order.portfolio_id,
                        order.pair,
                        {"order_key": order.order_key, "exit_price": str(settlement.price)},
                    )
                ),
            ],
            report,
            "fills",
        )

    def _check_stop(
        self, position: Position, view: MarketView, now: datetime, report: StepReport
    ) -> None:
        for minute in view.minutes:
            if minute.open_time < position.opened_at or minute.low > position.stop_price:
                continue
            settlement = settle_stop(
                position.quantity,
                position.stop_price,
                minute.open,
                position.cost,
                self.params,
            )
            portfolio = self.store.get_portfolio(position.portfolio_id)
            exit_ = Exit(
                price=settlement.price,
                fee=settlement.fee,
                reason=REASON_STOP,
                closed_at=minute.open_time,
                pnl=settlement.pnl,
            )
            message = (
                f"Stop-loss {position.pair} déclenché : position fermée à "
                f"{_money(settlement.price)} € (seuil {_money(position.stop_price)} €). "
                f"Résultat : {_money(settlement.pnl)} €, frais inclus."
            )
            self._commit_action(
                [
                    CloseStop(position.id, exit_, cash_after=portfolio.cash + settlement.net),
                    Log(
                        JournalEntry(
                            now,
                            "stop",
                            message,
                            position.portfolio_id,
                            position.pair,
                            {"position_id": position.id, "stop_price": str(position.stop_price)},
                        )
                    ),
                ],
                report,
                "stops",
            )
            return

    # --- décisions et valorisation --------------------------------------------------------

    def _decide(
        self, portfolio_id: str, views: dict[str, MarketView], now: datetime, report: StepReport
    ) -> None:
        portfolio = self.store.get_portfolio(portfolio_id)
        open_positions = self.store.load_positions(portfolio_id, open_only=True)
        pending = self.store.load_pending_orders(portfolio_id)

        for pair in self.pairs:
            hours = views[pair].hours
            if len(hours) < self.slow + 1:
                continue  # historique insuffisant : aucune décision avant d'avoir assez d'heures
            closes = [h.close for h in hours]
            signal = SmaCrossover(closes, fast=self.fast, slow=self.slow).signal(
                len(closes) - 1, False
            )
            if signal == HOLD:
                continue

            holds_pair = any(p.pair == pair for p in open_positions)
            has_pending = any(o.pair == pair and o.side == signal for o in pending)
            if signal == BUY and (portfolio.paused or holds_pair or has_pending):
                continue
            if signal == SELL and (not holds_pair or has_pending):
                continue

            last = hours[-1]
            order_key = f"{portfolio_id}|{pair}|{signal}|{last.open_time.isoformat()}"
            if self.store.order_exists(order_key):
                continue  # déjà décidé pour cette heure : idempotence

            execute_at = last.open_time + HOUR
            reason = self._explain(signal, pair, last.open_time)
            order = Order(
                order_key=order_key,
                portfolio_id=portfolio_id,
                pair=pair,
                side=signal,
                decided_at=last.open_time,
                execute_at=execute_at,
                reason=reason,
            )
            self._commit_action(
                [
                    InsertOrder(order),
                    Log(
                        JournalEntry(
                            now,
                            "decision",
                            f"{reason} Ordre simulé à l'ouverture de {execute_at:%d/%m %H:%M} UTC.",
                            portfolio_id,
                            pair,
                            {
                                "order_key": order_key,
                                "fast": self.fast,
                                "slow": self.slow,
                                "last_close": str(last.close),
                            },
                        )
                    ),
                ],
                report,
                "decisions",
            )

    def _valuate(
        self, portfolio_id: str, views: dict[str, MarketView], now: datetime, report: StepReport
    ) -> None:
        portfolio = self.store.get_portfolio(portfolio_id)
        positions = self.store.load_positions(portfolio_id, open_only=True)
        equity = equity_of(portfolio.cash, positions, _prices(views))
        today = now.astimezone(UTC).date()

        if portfolio.day_start_date != today:
            self.store.commit(
                [
                    UpdatePortfolio(
                        portfolio_id,
                        {"day_start_date": today, "day_start_equity": equity},
                    )
                ]
            )
            portfolio = self.store.get_portfolio(portfolio_id)

        start = portfolio.day_start_equity
        limit = (start or Decimal("0")) * (1 - self.daily_loss_pct / 100)
        if not portfolio.paused and start is not None and equity <= limit:
            loss = (start - equity) / start * 100
            reason = f"perte journalière de {loss:.2f} % (limite {self.daily_loss_pct} %) atteinte"
            self._commit_action(
                [
                    UpdatePortfolio(portfolio_id, {"paused": True, "pause_reason": reason}),
                    CancelPending(portfolio_id, "portefeuille en pause", side=BUY),
                    Log(
                        JournalEntry(
                            now,
                            "pause",
                            f"Portefeuille mis en pause : {reason}. Achats bloqués, "
                            "sorties maintenues. Reprise manuelle requise.",
                            portfolio_id,
                        )
                    ),
                ],
                report,
                "pauses",
            )

        self.store.insert_snapshot(portfolio_id, now, portfolio.cash, equity)

    # --- utilitaires ----------------------------------------------------------------------

    def _explain(self, signal: str, pair: str, hour: datetime) -> str:
        direction = "haussier" if signal == BUY else "baissier"
        action = "Signal d'achat" if signal == BUY else "Signal de vente"
        return (
            f"{action} {pair} : croisement {direction} des moyennes "
            f"{self.fast}/{self.slow} heures à {hour:%H:%M} UTC."
        )

    def _cancel(self, order: Order, reason: str, now: datetime, report: StepReport) -> None:
        self._commit_action(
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
            ],
            report,
            "cancelled",
        )

    def _commit_action(self, ops: list[Op], report: StepReport, counter: str) -> None:
        if self.store.commit(ops):
            setattr(report, counter, getattr(report, counter) + 1)
        else:
            report.conflicts += 1
            log.warning("action ignorée : état déjà modifié", extra={"fields": {"op": "commit"}})
