"""Point d'entrée du moteur.

Phase 0 : la boucle ne fait qu'un contrôle de santé de la base à chaque itération.
Aucune logique de marché ni de décision ici (phases 1 et suivantes).
"""

from __future__ import annotations

import argparse
import logging
import signal
import threading
from collections.abc import Callable

from nexus_engine import __version__
from nexus_engine.config import ConfigError, Settings
from nexus_engine.db import check_database
from nexus_engine.logging_setup import configure_logging

log = logging.getLogger("nexus_engine")

EXIT_OK = 0
EXIT_UNHEALTHY = 1
EXIT_CONFIG = 2


def run_iteration(settings: Settings, check_db: Callable[[str], None]) -> bool:
    """Exécute une itération. Retourne True si la base est saine."""
    try:
        check_db(settings.database_url)
    except Exception as exc:
        log.error("base inaccessible", extra={"fields": {"error": type(exc).__name__}})
        return False
    log.info("itération terminée", extra={"fields": {"database": "ok"}})
    return True


def run(
    settings: Settings,
    *,
    once: bool = False,
    check_db: Callable[[str], None] = check_database,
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
            }
        },
    )

    healthy = run_iteration(settings, check_db)
    if once:
        return EXIT_OK if healthy else EXIT_UNHEALTHY

    while not stop.wait(settings.iteration_seconds):
        run_iteration(settings, check_db)

    log.info("arrêt du moteur")
    return EXIT_OK


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="nexus-engine", description="Moteur NEXUS (simulation)")
    parser.add_argument("--once", action="store_true", help="une seule itération, puis sortie")
    args = parser.parse_args(argv)

    try:
        settings = Settings.from_env()
    except ConfigError as exc:
        configure_logging("INFO")
        log.error("configuration invalide", extra={"fields": {"error": str(exc)}})
        return EXIT_CONFIG

    configure_logging(settings.log_level)

    stop = threading.Event()

    def _handle_signal(signum: int, _frame: object) -> None:
        log.info("signal reçu", extra={"fields": {"signal": signal.Signals(signum).name}})
        stop.set()

    signal.signal(signal.SIGTERM, _handle_signal)
    signal.signal(signal.SIGINT, _handle_signal)

    return run(settings, once=args.once, stop=stop)
