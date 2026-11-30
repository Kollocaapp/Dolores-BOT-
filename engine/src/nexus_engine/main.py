"""Point d'entrée du moteur.

Commandes :
- run (par défaut) : boucle d'itérations. Chaque itération contrôle la base, collecte les
  bougies, fait évoluer les portefeuilles fictifs et écrit un battement de cœur.
  Aucun ordre réel : la V1 est en simulation uniquement.
- backfill : charge l'historique d'une paire pour le backtest.
- backtest : exécute un backtest reproductible et l'enregistre en base.
"""

from __future__ import annotations

import argparse
import json
import logging
import signal
import sys
import threading
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from decimal import Decimal, InvalidOperation

import psycopg

from nexus_engine import __version__
from nexus_engine.config import ConfigError, Settings
from nexus_engine.db import CONNECT_TIMEOUT_SECONDS, check_database
from nexus_engine.logging_setup import configure_logging

log = logging.getLogger("nexus_engine")

EXIT_OK = 0
EXIT_UNHEALTHY = 1
EXIT_CONFIG = 2


def run_iteration(
    settings: Settings,
    check_db: Callable[[str], None],
    collect: Callable[[], object] | None = None,
) -> bool:
    """Exécute une itération. Retourne True si la base est saine et la collecte terminée."""
    try:
        check_db(settings.database_url)
    except Exception as exc:
        log.error("base inaccessible", extra={"fields": {"error": type(exc).__name__}})
        return False
    if collect is not None:
        try:
            collect()
        except Exception as exc:
            # Une collecte en échec ne doit jamais arrêter la boucle.
            log.error("collecte en échec", extra={"fields": {"error": type(exc).__name__}})
            return False
    log.info("itération terminée", extra={"fields": {"database": "ok"}})
    return True


def run(
    settings: Settings,
    *,
    once: bool = False,
    check_db: Callable[[str], None] = check_database,
    collect: Callable[[], object] | None = None,
    stop: threading.Event | None = None,
) -> int:
    stop = stop or threading.Event()
    log.info(
        "démarrage du moteur",
        extra={
            "fields": {
                "version": __version__,
                "env": settings.env,
                "iteration_seconds": settings.iteration_seconds,
                "simulation_only": settings.simulation_only,
                "pairs": list(settings.pairs),
            }
        },
    )

    healthy = run_iteration(settings, check_db, collect)
    if once:
        return EXIT_OK if healthy else EXIT_UNHEALTHY

    while not stop.wait(settings.iteration_seconds):
        run_iteration(settings, check_db, collect)

    log.info("arrêt du moteur")
    return EXIT_OK


def engine_parameters(settings: Settings) -> dict[str, str]:
    """Paramètres publiés dans system_info pour le panel. Aucun secret."""
    return {
        "engine.version": __version__,
        "param.pairs": ",".join(settings.pairs),
        "param.portfolios": ",".join(settings.portfolios),
        "param.iteration_seconds": str(settings.iteration_seconds),
        "param.capital": str(settings.capital),
        "param.fee_pct": str(settings.fee_pct),
        "param.slippage_pct": str(settings.slippage_pct),
        "param.position_pct": str(settings.position_pct),
        "param.stop_loss_pct": str(settings.stop_loss_pct),
        "param.daily_loss_pct": str(settings.daily_loss_pct),
        "param.sma": f"{settings.sma_fast}/{settings.sma_slow}",
        "param.price_deviation_pct": str(settings.price_deviation_pct),
    }


def _build_iteration(settings: Settings) -> Callable[[], None]:  # pragma: no cover - assemblage
    """Assemble une itération : collecte, décisions des portefeuilles, battement de cœur."""
    from nexus_engine.agents.core import NexusCore
    from nexus_engine.market.aggregate import floor_hour
    from nexus_engine.market.collector import Collector, backfill
    from nexus_engine.market.sources import (
        CoinbaseClient,
        CoinGeckoClient,
        KrakenClient,
        make_http_client,
    )
    from nexus_engine.portfolio.model import JournalEntry, Log
    from nexus_engine.portfolio.repository import PostgresPortfolioStore

    http = make_http_client()
    store = PostgresPortfolioStore(settings.database_url)
    store.ensure_portfolios(settings.portfolios, settings.capital)
    store.publish_parameters(engine_parameters(settings))

    # Préchauffage : il faut assez de minutes pour calculer les heures des moyennes.
    now = datetime.now(UTC)
    warmup_start = floor_hour(now) - timedelta(hours=settings.sma_slow + 3)
    for pair in settings.pairs:
        inserted, _ = backfill(CoinbaseClient(http), store, pair, 60, warmup_start, now)
        log.info("préchauffage", extra={"fields": {"pair": pair, "inserted": inserted}})

    collector = Collector(
        [CoinbaseClient(http), KrakenClient(http)],
        store,
        settings.pairs,
        reference=CoinGeckoClient(http, settings.coingecko_api_key),
        deviation_threshold_pct=settings.price_deviation_pct,
    )
    trader = NexusCore(
        store,
        pairs=settings.pairs,
        params=settings.simulation_params(),
        fast=settings.sma_fast,
        slow=settings.sma_slow,
        daily_loss_pct=settings.daily_loss_pct,
    )
    store.commit(
        [
            Log(
                JournalEntry(
                    now,
                    "start",
                    f"Moteur démarré : portefeuilles {', '.join(settings.portfolios)}, "
                    f"paires {', '.join(settings.pairs)}, moyennes {settings.sma_fast}/"
                    f"{settings.sma_slow} heures, capital {settings.capital} €.",
                )
            )
        ]
    )

    iterations = 0

    def iterate() -> None:
        nonlocal iterations
        try:
            collector.collect_once()
            report = trader.step(datetime.now(UTC))
        except Exception as exc:
            store.heartbeat(iterations, "erreur", type(exc).__name__)
            raise
        iterations += 1
        store.heartbeat(iterations, "ok")
        log.info("portefeuilles", extra={"fields": report.as_dict()})

    return iterate


def _decimal_arg(text: str) -> Decimal:
    try:
        value = Decimal(text)
    except InvalidOperation:
        raise argparse.ArgumentTypeError(f"nombre invalide : {text!r}") from None
    if not value.is_finite():
        raise argparse.ArgumentTypeError(f"nombre invalide : {text!r}")
    return value


def _period(args: argparse.Namespace, now: datetime) -> tuple[datetime, datetime]:
    """Période la plus récente, terminée à la dernière limite d'intervalle."""
    end_epoch = int(now.timestamp()) // args.interval * args.interval
    end = datetime.fromtimestamp(end_epoch, tz=UTC)
    depth = timedelta(hours=args.hours) if args.hours else timedelta(days=args.days)
    return end - depth, end


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="nexus-engine", description="Moteur NEXUS (simulation)")
    parser.add_argument("--once", action="store_true", help="une seule itération, puis sortie")
    sub = parser.add_subparsers(dest="command")

    run_p = sub.add_parser("run", help="boucle d'itérations (par défaut)")
    run_p.add_argument("--once", action="store_true", help="une seule itération, puis sortie")

    def series_args(p: argparse.ArgumentParser) -> None:
        p.add_argument("--pair", default="BTC/EUR")
        p.add_argument("--interval", type=int, default=3600, help="secondes (défaut : 3600)")
        p.add_argument("--days", type=int, default=90, help="profondeur d'historique en jours")
        p.add_argument("--hours", type=int, default=None, help="profondeur en heures (prioritaire)")

    backfill_p = sub.add_parser("backfill", help="charger l'historique (Coinbase)")
    series_args(backfill_p)

    bt = sub.add_parser("backtest", help="backtest reproductible")
    series_args(bt)
    bt.add_argument("--source", default="coinbase", choices=["coinbase", "kraken"])
    bt.add_argument("--fast", type=int, default=20)
    bt.add_argument("--slow", type=int, default=50)
    bt.add_argument("--seeds", type=int, default=100, help="graines de la référence aléatoire")
    bt.add_argument("--capital", type=_decimal_arg, default=Decimal("1000"))
    bt.add_argument("--fee", type=_decimal_arg, default=Decimal("0.006"))
    bt.add_argument("--slippage", type=_decimal_arg, default=Decimal("0.001"))
    bt.add_argument("--position", type=_decimal_arg, default=Decimal("0.20"))
    bt.add_argument("--stop-loss", type=_decimal_arg, default=Decimal("0.05"))
    bt.add_argument("--no-save", action="store_true", help="ne pas enregistrer en base")
    return parser


def _cmd_backfill(settings: Settings, args: argparse.Namespace) -> int:
    from nexus_engine.market.collector import backfill
    from nexus_engine.market.sources import CoinbaseClient, SourceError, make_http_client
    from nexus_engine.repository import PostgresStore

    start, end = _period(args, datetime.now(UTC))
    with make_http_client() as http:
        try:
            inserted, issues = backfill(
                CoinbaseClient(http),
                PostgresStore(settings.database_url),
                args.pair,
                args.interval,
                start,
                end,
            )
        except SourceError as exc:
            log.error("historique en échec", extra={"fields": {"error": str(exc)}})
            return EXIT_UNHEALTHY
    log.info(
        "historique chargé",
        extra={"fields": {"pair": args.pair, "inserted": inserted, "issues": len(issues)}},
    )
    return EXIT_OK


def _cmd_backtest(settings: Settings, args: argparse.Namespace) -> int:
    from nexus_engine.backtest.report import run_backtest
    from nexus_engine.backtest.simulation import SimulationParams
    from nexus_engine.repository import insert_backtest_run, load_candles

    try:
        params = SimulationParams(
            initial_capital=args.capital,
            fee_rate=args.fee,
            slippage_rate=args.slippage,
            position_fraction=args.position,
            stop_loss_pct=args.stop_loss,
        )
    except ValueError as exc:
        log.error("paramètres invalides", extra={"fields": {"error": str(exc)}})
        return EXIT_CONFIG

    start, end = _period(args, datetime.now(UTC))
    with psycopg.connect(settings.database_url, connect_timeout=CONNECT_TIMEOUT_SECONDS) as conn:
        candles = load_candles(conn, args.source, args.pair, args.interval, start, end)
        try:
            report = run_backtest(
                candles, fast=args.fast, slow=args.slow, params=params, random_seeds=args.seeds
            )
        except ValueError as exc:
            log.error("backtest impossible", extra={"fields": {"error": str(exc)}})
            return EXIT_UNHEALTHY
        if not args.no_save:
            report["id"] = insert_backtest_run(conn, report)

    print(json.dumps(report, indent=2, ensure_ascii=False))
    return EXIT_OK


def main(argv: list[str] | None = None) -> int:
    args = _build_parser().parse_args(argv)
    command = args.command or "run"

    try:
        settings = Settings.from_env()
    except ConfigError as exc:
        configure_logging("INFO")
        log.error("configuration invalide", extra={"fields": {"error": str(exc)}})
        return EXIT_CONFIG

    # Commandes ponctuelles : journaux sur stderr, rapport seul sur stdout.
    configure_logging(settings.log_level, stream=sys.stdout if command == "run" else sys.stderr)

    if command == "backfill":
        return _cmd_backfill(settings, args)
    if command == "backtest":
        return _cmd_backtest(settings, args)

    stop = threading.Event()

    def _handle_signal(signum: int, _frame: object) -> None:
        log.info("signal reçu", extra={"fields": {"signal": signal.Signals(signum).name}})
        stop.set()

    signal.signal(signal.SIGTERM, _handle_signal)
    signal.signal(signal.SIGINT, _handle_signal)

    iterate = _build_iteration(settings)
    return run(settings, once=args.once, collect=iterate, stop=stop)
