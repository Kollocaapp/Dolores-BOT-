"""Risk Agent : autorise ou refuse chaque ordre, avec le motif de chaque vérification.

Deux sortes de refus :
- définitif (portefeuille en pause, capital insuffisant, position déjà ouverte…) : la
  proposition est enregistrée comme rejetée, avec son motif ;
- passager (données trop anciennes) : rien n'est enregistré, la proposition sera
  réexaminée à l'itération suivante.

Seul le Risk Agent peut produire une approbation valide : elle porte un sceau que le
Portfolio Agent vérifie avant toute exécution.
"""

from __future__ import annotations

import decimal
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from datetime import datetime
from decimal import Decimal

from nexus_engine.agents.orders import OrderProposal
from nexus_engine.backtest.simulation import BUY, DECIMAL_CONTEXT, SimulationParams
from nexus_engine.portfolio.ledger import MIN_NOTIONAL, plan_buy
from nexus_engine.portfolio.model import Order, Portfolio, Position

MAX_DATA_AGE_S = 60  # cahier, section 3


@dataclass(frozen=True)
class Check:
    name: str
    passed: bool
    detail: str
    retryable: bool = False


@dataclass(frozen=True)
class RiskDecision:
    approved: bool
    retryable: bool
    checks: tuple[Check, ...]

    @property
    def summary(self) -> str:
        if self.approved:
            return "toutes les vérifications de risque sont passées"
        return "; ".join(c.detail for c in self.checks if not c.passed)

    def payload(self) -> dict[str, object]:
        return {
            "approved": self.approved,
            "retryable": self.retryable,
            "checks": [
                {"name": c.name, "passed": c.passed, "detail": c.detail} for c in self.checks
            ],
        }


@dataclass(frozen=True)
class RiskApproval:
    order_key: str
    issued_at: datetime
    seal: object = field(repr=False, compare=False)


@dataclass(frozen=True)
class RiskContext:
    portfolio: Portfolio
    positions: tuple[Position, ...]
    prices: Mapping[str, Decimal]
    data_age_s: Mapping[str, float | None]
    equity: Decimal
    now: datetime


class RiskAgent:
    name = "risk"

    def __init__(
        self,
        params: SimulationParams,
        daily_loss_pct: Decimal,
        max_data_age_s: int = MAX_DATA_AGE_S,
    ) -> None:
        self.params = params
        self.daily_loss_pct = daily_loss_pct
        self.max_data_age_s = max_data_age_s
        self._seal = object()  # jamais exposé : rend toute approbation forgée invalide

    # --- examens ------------------------------------------------------------------------

    def review_proposal(
        self, proposal: OrderProposal, ctx: RiskContext
    ) -> tuple[RiskDecision, RiskApproval | None]:
        checks: list[Check] = [self._fresh_data(proposal.pair, ctx), self._stop_loss_set()]
        if proposal.side == BUY:
            price = ctx.prices.get(proposal.pair)
            checks += [
                self._active(ctx.portfolio),
                self._no_open_position(proposal.pair, ctx.positions),
                self._capital(ctx, price),
                self._daily_loss_ok(ctx.portfolio, ctx.equity),
            ]
        else:
            checks.append(self._has_position(proposal.pair, ctx.positions))
        return self._decide(proposal.order_key, checks, ctx.now)

    def review_execution(
        self, order: Order, ctx: RiskContext, open_price: Decimal
    ) -> tuple[RiskDecision, RiskApproval | None]:
        """Revérifie au moment d'exécuter : la situation a pu changer depuis la décision."""
        if order.side == BUY:
            checks = [
                self._fresh_data(order.pair, ctx),
                self._active(ctx.portfolio),
                self._no_open_position(order.pair, ctx.positions),
                self._capital(ctx, open_price),
            ]
        else:
            # Une sortie réduit le risque : elle n'attend pas des données fraîches.
            checks = [self._has_position(order.pair, ctx.positions)]
        return self._decide(order.order_key, checks, ctx.now)

    def daily_loss_breach(self, portfolio: Portfolio, equity: Decimal) -> str | None:
        """Motif de pause si la perte de la journée atteint la limite, sinon None."""
        start = portfolio.day_start_equity
        if start is None or start <= 0:
            return None
        with decimal.localcontext(DECIMAL_CONTEXT):
            if equity > start * (1 - self.daily_loss_pct / 100):
                return None
            loss = (start - equity) / start * 100
        return f"perte journalière de {loss:.2f} % (limite {self.daily_loss_pct} %) atteinte"

    def verify(self, approval: RiskApproval, order_key: str) -> bool:
        return approval.seal is self._seal and approval.order_key == order_key

    # --- vérifications --------------------------------------------------------------------

    def _decide(
        self, order_key: str, checks: Sequence[Check], now: datetime
    ) -> tuple[RiskDecision, RiskApproval | None]:
        failed = [c for c in checks if not c.passed]
        decision = RiskDecision(
            approved=not failed,
            retryable=bool(failed) and all(c.retryable for c in failed),
            checks=tuple(checks),
        )
        approval = RiskApproval(order_key, now, self._seal) if decision.approved else None
        return decision, approval

    def _fresh_data(self, pair: str, ctx: RiskContext) -> Check:
        age = ctx.data_age_s.get(pair)
        if age is None:
            return Check("donnees_fraiches", False, f"aucune donnée récente pour {pair}", True)
        if not 0 <= age <= self.max_data_age_s:
            return Check(
                "donnees_fraiches",
                False,
                f"données {pair} trop anciennes ({age:.0f} s, limite {self.max_data_age_s} s)",
                True,
            )
        return Check("donnees_fraiches", True, f"données {pair} de {age:.0f} s")

    def _stop_loss_set(self) -> Check:
        ok = self.params.stop_loss_pct > 0
        return Check(
            "stop_loss_obligatoire",
            ok,
            f"stop-loss à {self.params.stop_loss_pct * 100} % sous l'entrée"
            if ok
            else "aucun stop-loss configuré",
        )

    def _active(self, portfolio: Portfolio) -> Check:
        if portfolio.paused:
            return Check(
                "portefeuille_actif", False, f"portefeuille en pause ({portfolio.pause_reason})"
            )
        return Check("portefeuille_actif", True, "portefeuille actif")

    def _no_open_position(self, pair: str, positions: Sequence[Position]) -> Check:
        if any(p.pair == pair for p in positions):
            return Check("une_position_par_paire", False, f"position déjà ouverte sur {pair}")
        return Check("une_position_par_paire", True, f"aucune position ouverte sur {pair}")

    def _has_position(self, pair: str, positions: Sequence[Position]) -> Check:
        if any(p.pair == pair for p in positions):
            return Check("position_a_vendre", True, f"position ouverte sur {pair}")
        return Check("position_a_vendre", False, f"aucune position ouverte à vendre sur {pair}")

    def _capital(self, ctx: RiskContext, price: Decimal | None) -> Check:
        if price is None:
            return Check("capital_suffisant", False, "aucun cours pour dimensionner l'achat", True)
        plan = plan_buy(ctx.portfolio.cash, ctx.equity, price, self.params)
        if plan is None:
            return Check(
                "capital_suffisant",
                False,
                f"capital insuffisant (solde {ctx.portfolio.cash.quantize(Decimal('0.01'))} €, "
                f"minimum {MIN_NOTIONAL} € par ordre)",
            )
        position_pct = self.params.position_fraction * 100
        return Check(
            "capital_suffisant",
            True,
            f"{plan.notional.quantize(Decimal('0.01'))} € engagés, "
            f"au plus {position_pct} % de l'équité",
        )

    def _daily_loss_ok(self, portfolio: Portfolio, equity: Decimal) -> Check:
        reason = self.daily_loss_breach(portfolio, equity)
        if reason:
            return Check("perte_journaliere", False, reason)
        return Check("perte_journaliere", True, "perte journalière sous la limite")
