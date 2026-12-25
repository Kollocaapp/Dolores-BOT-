"""NEXUS Core : coordonne les agents et l'ordre des étapes d'une itération.

Pour chaque portefeuille :
1. exécution des ordres arrivés à échéance : Risk Agent (revérification) puis Portfolio Agent ;
2. stop-loss sur les positions ouvertes (Portfolio Agent) ;
3. valorisation, début de journée, pause si perte journalière (Risk Agent) ;
4. signaux (Market Agent) → propositions (Buy, Sell) → examen (Risk Agent) → enregistrement
   (Portfolio Agent).
Puis, une fois par heure, la comparaison du Strategy Agent.
"""

from __future__ import annotations

import logging
from collections.abc import Callable, Sequence
from dataclasses import asdict, dataclass
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Protocol

from nexus_engine.agents.market import MarketAgent, MarketSignal
from nexus_engine.agents.orders import BuyAgent, SellAgent
from nexus_engine.agents.portfolio_agent import PortfolioAgent
from nexus_engine.agents.risk import MAX_DATA_AGE_S, RiskAgent, RiskContext
from nexus_engine.agents.strategy import StrategyAgent
from nexus_engine.backtest.simulation import BUY, HOLD, SimulationParams
from nexus_engine.market.aggregate import MarketView, build_view, floor_hour, floor_minute
from nexus_engine.market.models import Candle
from nexus_engine.portfolio.ledger import equity_of
from nexus_engine.portfolio.model import (
    AgentMessage,
    JournalEntry,
    Log,
    Op,
    Order,
    Portfolio,
    Position,
    Publish,
)

log = logging.getLogger("nexus_engine.core")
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
    vetoes: int = 0
    deferred: int = 0
    cancelled: int = 0
    pauses: int = 0
    conflicts: int = 0
    errors: int = 0

    def as_dict(self) -> dict[str, int]:
        return asdict(self)


def _prices(views: dict[str, MarketView]) -> dict[str, Decimal]:
    return {pair: view.price for pair, view in views.items() if view.price is not None}


class NexusCore:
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
        max_data_age_s: int = MAX_DATA_AGE_S,
        trading_allowed: Callable[[], bool] | None = None,
        trend: int | None = None,
        breakout: tuple[int, int] | None = None,
    ) -> None:
        if not Decimal("0") < daily_loss_pct < 100:
            raise ValueError("la perte journalière maximale doit être entre 0 et 100 %")
        self.store = store
        self.pairs = tuple(pairs)
        self.params = params
        self.slow = slow
        self.source = source
        self.trend = trend
        self.breakout = breakout
        self.market = MarketAgent(fast, slow, trend, breakout)
        self.buy = BuyAgent()
        self.sell = SellAgent()
        self.risk = RiskAgent(params, daily_loss_pct, max_data_age_s)
        self.portfolio = PortfolioAgent(store, params, self.risk)
        # Moteur en pause ou arrêté : aucun achat. Vérifié avant chaque achat, pour qu'un
        # arrêt d'urgence prenne effet même au milieu d'une itération.
        self._trading_allowed = trading_allowed or (lambda: True)
        self.strategy = StrategyAgent(store if hasattr(store, "price_at") else None, source)  # type: ignore[arg-type]

    # --- itération ------------------------------------------------------------------------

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
        signals = {
            pair: self.market.analyze(pair, views[pair], self._trend_closes(pair, end, views[pair]))
            for pair in self.pairs
        }

        equities: dict[str, Decimal] = {}
        for portfolio in portfolios:
            try:
                equities[portfolio.id] = self._run_portfolio(
                    portfolio.id, now, views, signals, report
                )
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

        comparison = self.strategy.compare(
            now, self.store.load_portfolios(), equities, _prices(views)
        )
        if comparison is not None:
            self.store.commit([Publish(comparison)])
        self._trace(now, views, signals, equities, report)
        return report

    def _run_portfolio(
        self,
        portfolio_id: str,
        now: datetime,
        views: dict[str, MarketView],
        signals: dict[str, MarketSignal],
        report: StepReport,
    ) -> Decimal:
        # 1. Ordres arrivés à échéance : revérification par le Risk Agent, puis exécution.
        for order in self.store.load_pending_orders(portfolio_id):
            view = views.get(order.pair)
            if view is None:
                self._count(
                    report, "cancelled", self.portfolio.cancel(order, "paire non suivie", now)
                )
            elif order.execute_at in view.hour_open:
                if order.side == BUY and not self._trading_allowed():
                    report.deferred += 1  # achat suspendu : moteur en pause ou arrêté
                    continue
                ctx = self._context(portfolio_id, views, now)
                open_price = view.hour_open[order.execute_at]
                decision, approval = self.risk.review_execution(order, ctx, open_price)
                if approval is not None:
                    self._count(
                        report,
                        "fills",
                        self.portfolio.execute(order, approval, open_price, ctx, now),
                    )
                elif decision.retryable:
                    report.deferred += 1
                else:
                    self._count(
                        report,
                        "cancelled",
                        self.portfolio.cancel(order, decision.summary, now, "risk"),
                    )
            elif order.execute_at + HOUR <= now:
                self._count(
                    report,
                    "cancelled",
                    self.portfolio.cancel(order, "prix d'ouverture indisponible", now),
                )

        # 2. Stop-loss.
        for position in self.store.load_positions(portfolio_id, open_only=True):
            view = views.get(position.pair)
            if view is None:
                continue
            cash = self.store.get_portfolio(portfolio_id).cash
            result = self.portfolio.check_stop(position, view, cash, now)
            if result is not None:
                self._count(report, "stops", result)

        # 3. Valorisation, début de journée, pause (avant les décisions : une pause bloque l'achat).
        ctx = self._context(portfolio_id, views, now)
        today = now.astimezone(UTC).date()
        if ctx.portfolio.day_start_date != today:
            self.portfolio.start_day(portfolio_id, today, ctx.equity)
            ctx = self._context(portfolio_id, views, now)
        reason = self.risk.daily_loss_breach(ctx.portfolio, ctx.equity)
        if reason and not ctx.portfolio.paused:
            self._count(report, "pauses", self.portfolio.pause(portfolio_id, reason, now))
            ctx = self._context(portfolio_id, views, now)
        self.portfolio.snapshot(portfolio_id, now, ctx.portfolio.cash, ctx.equity)

        # 4. Signaux → propositions → Risk Agent → enregistrement.
        pending = self.store.load_pending_orders(portfolio_id)
        # Dernière sortie par stop-loss, par paire : on ne rachète pas dans la même tendance.
        last_stop: dict[str, datetime] = {}
        for p in self.store.load_positions(portfolio_id):
            if p.exit_reason == "stop_loss" and p.closed_at is not None:
                last_stop[p.pair] = max(p.closed_at, last_stop.get(p.pair, p.closed_at))
        for pair in self.pairs:
            signal = signals[pair]
            if signal.signal == HOLD:
                continue
            holds_pair = any(p.pair == pair for p in ctx.positions)
            sides = {o.side for o in pending if o.pair == pair}
            proposal = self.buy.propose(
                portfolio_id, signal, holds_pair, sides
            ) or self.sell.propose(portfolio_id, signal, holds_pair, sides)
            if proposal is None or self.store.order_exists(proposal.order_key):
                continue  # rien à proposer, ou déjà examiné pour cette heure
            if proposal.side == BUY:
                stopped = last_stop.get(pair)
                if stopped is not None and (signal.since is None or stopped >= signal.since):
                    continue  # stop-loss dans cette tendance : attendre une nouvelle tendance
            if proposal.side == BUY and not self._trading_allowed():
                report.deferred += 1  # moteur en pause ou arrêté : aucun nouvel achat
                continue
            decision, approval = self.risk.review_proposal(proposal, ctx)
            if approval is None and decision.retryable:
                report.deferred += 1  # refus passager : réexaminé à l'itération suivante
                continue
            committed = self.portfolio.record_decision(proposal, decision, approval, now)
            self._count(report, "decisions" if approval else "vetoes", committed)

        return ctx.equity

    def _trace(
        self,
        now: datetime,
        views: dict[str, MarketView],
        signals: dict[str, MarketSignal],
        equities: dict[str, Decimal],
        report: StepReport,
    ) -> None:
        """Photographie du cycle pour le panel : ce que chaque agent vient de constater."""
        try:
            pairs = {}
            for pair, signal in signals.items():
                view = views[pair]
                age = (now - view.minutes[-1].close_time).total_seconds() if view.minutes else None
                pairs[pair] = {
                    **signal.payload(),
                    "price": None if view.price is None else str(view.price),
                    "age_s": None if age is None else round(age, 1),
                }
            portfolios = {}
            for portfolio in self.store.load_portfolios():
                positions = self.store.load_positions(portfolio.id, open_only=True)
                portfolios[portfolio.id] = {
                    "equity": str(equities.get(portfolio.id, portfolio.cash)),
                    "cash": str(portfolio.cash),
                    "open_positions": len(positions),
                    "paused": portfolio.paused,
                }
            payload = {
                "pairs": pairs,
                "portfolios": portfolios,
                "counts": report.as_dict(),
                "buying_allowed": bool(self._trading_allowed()),
            }
            self.store.commit([Publish(AgentMessage(now, "core", "cycle", payload))])
        except Exception as exc:  # la trace ne doit jamais interrompre un cycle
            log.warning(
                "trace du cycle impossible", extra={"fields": {"error": type(exc).__name__}}
            )

    def _trend_closes(self, pair: str, end: datetime, view: MarketView) -> list[Decimal] | None:
        """Clôtures horaires pour la moyenne de tendance ou le canal de cassure, lues dans la
        table horaire (tenue à jour par le laboratoire). None si le stockage ne la fournit pas.
        En mode cassure, les heures récentes viennent des minutes (la table peut retarder)."""
        needed = self.breakout[0] if self.breakout else self.trend
        if needed is None or not hasattr(self.store, "lab_candles"):
            return None
        try:
            stop = floor_hour(end)
            rows = self.store.lab_candles(pair, stop - (needed + 6) * HOUR, stop)
        except Exception as exc:  # la lecture échoue : rien de calculable, donc pas d'achat
            log.warning("tendance indisponible", extra={"fields": {"error": type(exc).__name__}})
            return []
        if self.breakout is None or not view.hours:
            return [c.close for c in rows]
        # Bougies horaires de la table, complétées par les heures reconstruites des minutes
        # (plus récentes). La série s'arrête à l'heure analysée.
        last = view.hours[-1].open_time
        series = {c.open_time: c.close for c in rows if c.open_time <= last}
        series.update({h.open_time: h.close for h in view.hours})
        window = [t for t in series if t > last - (needed + 1) * HOUR]
        if len(window) < needed * 0.97:
            log.warning("historique horaire incomplet", extra={"fields": {"pair": pair}})
            return [h.close for h in view.hours]  # trop court pour le canal : aucun achat
        return [series[t] for t in sorted(series)]

    # --- utilitaires ----------------------------------------------------------------------

    def _context(
        self, portfolio_id: str, views: dict[str, MarketView], now: datetime
    ) -> RiskContext:
        portfolio = self.store.get_portfolio(portfolio_id)
        positions = tuple(self.store.load_positions(portfolio_id, open_only=True))
        prices = _prices(views)
        ages = {
            pair: (now - view.minutes[-1].close_time).total_seconds() if view.minutes else None
            for pair, view in views.items()
        }
        return RiskContext(
            portfolio=portfolio,
            positions=positions,
            prices=prices,
            data_age_s=ages,
            equity=equity_of(portfolio.cash, positions, prices),
            now=now,
        )

    @staticmethod
    def _count(report: StepReport, counter: str, committed: bool) -> None:
        if committed:
            setattr(report, counter, getattr(report, counter) + 1)
        else:
            report.conflicts += 1
