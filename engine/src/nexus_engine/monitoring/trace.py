"""Trace en direct de ce que font les agents, lue par le panel pour animer le robot.

Deux messages par cycle, avec les vraies valeurs du moment (rien n'est inventé ni rejoué) :
- « scan » (agent marché) : prix reçus de chaque source, âge de la donnée, écarts et anomalies ;
- « cycle » (cœur) : signal et moyennes par paire, décisions, refus, exécutions, valeur
  du portefeuille.
Les messages de trace sont purgés après quelques jours : ils servent à voir, pas à auditer.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any

from nexus_engine.portfolio.model import AgentMessage, Publish

TRACE_KINDS = ("scan", "cycle")
TRACE_RETENTION_DAYS = 3


def scan_payload(report: Any, now: datetime) -> dict[str, Any]:
    """Résume une collecte : par source et par paire, prix reçu et âge en secondes."""
    quotes: dict[str, dict[str, Any]] = {}
    for key, price in report.latest_close.items():
        source, pair = key.split(":", 1)
        at = report.latest_at.get(key)
        age = None
        if at:
            age = round((now - datetime.fromisoformat(at)).total_seconds(), 1)
        quotes.setdefault(pair, {})[source] = {"price": price, "age_s": age}
    issues: dict[str, int] = {}
    failed: list[str] = []
    for issue in report.issues:
        issues[issue.kind] = issues.get(issue.kind, 0) + 1
        if issue.kind == "source_error":
            failed.append(issue.source)
    return {
        "quotes": quotes,
        "reference": {"name": report.reference_name, "prices": report.reference_prices},
        "failed_sources": sorted(set(failed)),
        "issues": issues,
    }


def scan_message(report: Any, now: datetime) -> Publish:
    return Publish(AgentMessage(now, "market", "scan", scan_payload(report, now)))
