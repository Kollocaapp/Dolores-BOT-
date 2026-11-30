"""System Agent : détecte les anomalies qui imposent la pause du moteur.

Scénarios de pause automatique (cahier, section 10.3) :
1. cours incohérents : écart supérieur au seuil entre deux places de marché ;
2. erreurs répétées : 5 itérations consécutives en échec (compté par le superviseur) ;
3. perte journalière maximale : traité par le Risk Agent, portefeuille par portefeuille ;
4. données obsolètes : dernière minute de la source principale vieille de plus de 5 minutes ;
5. source principale et source de secours indisponibles en même temps.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta

from nexus_engine.market.quality import QualityIssue

STALE_LIMIT_S = 300
MAX_CONSECUTIVE_ERRORS = 5


@dataclass(frozen=True)
class Finding:
    scenario: str
    reason: str


class SystemAgent:
    name = "system"

    def __init__(
        self,
        pairs: Sequence[str],
        sources: Sequence[str],
        primary: str = "coinbase",
        stale_limit_s: int = STALE_LIMIT_S,
        max_errors: int = MAX_CONSECUTIVE_ERRORS,
    ) -> None:
        self.pairs = tuple(pairs)
        self.sources = tuple(sources)
        self.primary = primary
        self.stale_limit_s = stale_limit_s
        self.max_errors = max_errors

    def evaluate(
        self,
        issues: Sequence[QualityIssue],
        latest_minutes: Mapping[tuple[str, str], datetime | None],
        now: datetime,
    ) -> list[Finding]:
        findings: list[Finding] = []

        for issue in issues:
            sources = issue.detail.get("sources")
            if issue.kind == "price_deviation" and isinstance(sources, list) and len(sources) == 2:
                findings.append(
                    Finding(
                        "cours_incoherents",
                        f"cours incohérents sur {issue.pair} : écart de "
                        f"{issue.detail.get('deviation_pct')} % entre {sources[0]} et {sources[1]}",
                    )
                )

        for pair in self.pairs:
            failed = {i.source for i in issues if i.kind == "source_error" and i.pair == pair}
            if self.sources and set(self.sources) <= failed:
                findings.append(
                    Finding(
                        "sources_indisponibles",
                        f"toutes les sources sont indisponibles pour {pair} "
                        f"({', '.join(self.sources)})",
                    )
                )

            last_open = latest_minutes.get((self.primary, pair))
            if last_open is None:
                findings.append(
                    Finding("donnees_obsoletes", f"aucune donnée {self.primary} pour {pair}")
                )
                continue
            age = (now - (last_open + timedelta(minutes=1))).total_seconds()
            if age > self.stale_limit_s:
                findings.append(
                    Finding(
                        "donnees_obsoletes",
                        f"données {self.primary} {pair} obsolètes ({int(age)} s, "
                        f"limite {self.stale_limit_s} s)",
                    )
                )
        return findings

    def repeated_errors(self, consecutive_errors: int) -> Finding | None:
        if consecutive_errors < self.max_errors:
            return None
        return Finding(
            "erreurs_repetees",
            f"{consecutive_errors} itérations consécutives en erreur (limite {self.max_errors})",
        )
