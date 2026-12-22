"""Superviseur : une itération complète du moteur, et la lecture des commandes.

Itération (toutes les 60 s) : collecte → System Agent (pause si anomalie) → NEXUS Core
(achats seulement si le moteur est en marche) → Security Agent → battement de cœur.
Commandes (toutes les 5 s) : lues et appliquées par EngineControl.
"""

from __future__ import annotations

import logging
import time
from collections.abc import Callable, Mapping, Sequence
from datetime import UTC, datetime, timedelta
from typing import Any, Protocol

from nexus_engine.monitoring.control import EngineControl
from nexus_engine.monitoring.system_agent import Finding, SystemAgent
from nexus_engine.monitoring.trace import scan_message

SOURCE_ALERT_AFTER = 5  # cycles d'échec avant l'alerte
# Pauses qui se lèvent seules : elles viennent de données absentes, pas d'un problème de fond.
AUTO_RESUMABLE = frozenset({"sources_indisponibles", "donnees_obsoletes"})
AUTO_RESUME_AFTER = 5  # cycles sains consécutifs (≈ 5 min) avant la relance
AUTO_RESUME_MAX_PER_DAY = 3  # au-delà, seule une relance par un administrateur


def _auto_marker(findings: Sequence[Finding]) -> str | None:
    """« auto » seulement si toutes les causes sont des données absentes."""
    return "auto" if findings and all(f.scenario in AUTO_RESUMABLE for f in findings) else None


LAB_ALERT_AFTER = 2  # cycles horaires du laboratoire en échec avant l'alerte
log = logging.getLogger("nexus_engine.supervisor")
SLOW_ITERATION_S = 45  # au-delà, la cadence de 60 s n'est plus tenue de façon sûre


class SupervisorStore(Protocol):
    def latest_minute_times(
        self, sources: Sequence[str], pairs: Sequence[str]
    ) -> Mapping[tuple[str, str], datetime | None]: ...

    def heartbeat(self, iterations: int, status: str, error: str | None = None) -> None: ...

    def load_audit_since(self, last_id: int) -> list[tuple[int, str, dict[str, Any]]]: ...

    def max_audit_id(self) -> int: ...


def _utc_now() -> datetime:
    return datetime.now(UTC)


class SecurityAgent:
    """Security Agent (basique) : signale chaque changement de rôle ou de portefeuille."""

    name = "security"

    def __init__(self, store: SupervisorStore) -> None:
        self.store = store
        self.last_id = store.max_audit_id()  # pas d'alerte pour l'historique existant

    def scan(self) -> list[str]:
        messages = []
        for audit_id, target, detail in self.store.load_audit_since(self.last_id):
            self.last_id = max(self.last_id, audit_id)
            role = detail.get("role", [None, None])
            messages.append(
                f"Changement de profil pour le compte {target[:8]} : rôle {role[0]} → {role[1]}."
            )
        return messages


class Supervisor:
    def __init__(
        self,
        *,
        store: SupervisorStore,
        collector: Any,
        core: Any,
        control: EngineControl,
        system: SystemAgent,
        security: SecurityAgent | None = None,
        lab: Any = None,
        daily: Any = None,
        clock: Callable[[], datetime] = _utc_now,
    ) -> None:
        self.store = store
        self.collector = collector
        self.core = core
        self.control = control
        self.system = system
        self.security = security
        self.lab = lab
        self.daily = daily
        self._daily_hour: datetime | None = None
        self._source_failures: dict[str, int] = {}
        self._lab_hour: datetime | None = None
        self._lab_failures = 0
        self._prune_hour: datetime | None = None
        self.clock = clock
        self.iterations = 0
        self._healthy_streak = 0
        self._auto_resumes: list[datetime] = []
        self._auto_capped = False
        self.consecutive_errors = 0

    def iterate(self) -> None:
        started = time.monotonic()
        try:
            report = self.collector.collect_once()
            now = self.clock()
            self._trace_scan(report, now)
            self._watch_sources(report)
            latest = self.store.latest_minute_times(self.system.sources, self.system.pairs)
            findings = self.system.evaluate(report.issues, latest, now)
            if findings:
                self.control.halt(
                    "paused",
                    "; ".join(f.reason for f in findings),
                    "system",
                    auto_resume=_auto_marker(findings),
                )
                self._healthy_streak = 0
            else:
                self._check_auto_resume(report)
            step = self.core.step(now)
            if self.security is not None:
                for message in self.security.scan():
                    self.control.alert("info", "security", message)
        except Exception as exc:
            self.consecutive_errors += 1
            finding = self.system.repeated_errors(self.consecutive_errors)
            if finding is not None:
                try:
                    self.control.halt("paused", finding.reason, "system")
                except Exception:
                    log.error("pause automatique impossible", extra={"fields": {"error": "db"}})
            try:
                self.store.heartbeat(self.iterations, "erreur", type(exc).__name__)
            except Exception:
                log.error("battement de cœur impossible", extra={"fields": {"error": "db"}})
            raise
        self.consecutive_errors = 0
        self._run_lab()
        self._run_daily()
        self.iterations += 1
        self.store.heartbeat(self.iterations, "ok")
        duration = round(time.monotonic() - started, 2)
        log.info(
            "itération du superviseur",
            extra={
                "fields": {"state": self.control.state(), "duration_s": duration, **step.as_dict()}
            },
        )
        if duration > SLOW_ITERATION_S:
            # Une itération trop longue retarde les données : visible dans les journaux.
            log.warning("itération lente", extra={"fields": {"duration_s": duration}})

    def _check_auto_resume(self, report: Any) -> None:
        """Lève une pause « données » quand les sources sont revenues, après plusieurs cycles
        sains d'affilée. Une pause pour écart de prix, erreurs répétées ou arrêt n'est jamais
        levée ici ; un plafond par 24 h évite les allers-retours."""
        healthy = not any(i.kind == "source_error" for i in report.issues)
        if not healthy or not self.control.auto_resumable():
            self._healthy_streak = 0
            return
        self._healthy_streak += 1
        if self._healthy_streak < AUTO_RESUME_AFTER:
            return
        now = self.clock()
        window = now - timedelta(hours=24)
        self._auto_resumes = [t for t in self._auto_resumes if t > window]
        if len(self._auto_resumes) >= AUTO_RESUME_MAX_PER_DAY:
            if not self._auto_capped:  # une seule alerte, pas une par cycle
                self._auto_capped = True
                self._safe_alert(
                    "warning",
                    "system",
                    f"Reprise automatique suspendue : {AUTO_RESUME_MAX_PER_DAY} reprises en "
                    "24 heures. Le moteur reste en pause : reprise par un administrateur.",
                )
            return
        self._auto_capped = False
        self._auto_resumes.append(now)
        self._healthy_streak = 0
        self.control.resume(f"données revenues depuis {AUTO_RESUME_AFTER} cycles sains")

    def _trace_scan(self, report: Any, now: datetime) -> None:
        """Trace en direct pour le panel. Une panne ici ne doit jamais gêner le moteur."""
        commit = getattr(self.store, "commit", None)
        if commit is None:
            return
        try:
            commit([scan_message(report, now)])
            hour = now.replace(minute=0, second=0, microsecond=0)
            if self._prune_hour != hour:
                self._prune_hour = hour
                self.store.prune_traces()
        except Exception as exc:
            log.warning("trace impossible", extra={"fields": {"error": type(exc).__name__}})

    def _watch_sources(self, report: Any) -> None:
        """Une source muette pendant plusieurs cycles déclenche une alerte (une fois), puis une
        autre à son retour. Une seule source en panne ne met pas le moteur en pause."""
        failed = {i.source for i in report.issues if i.kind == "source_error" and i.source}
        for name in self.system.sources:
            if name in failed:
                count = self._source_failures.get(name, 0) + 1
                self._source_failures[name] = count
                if count == SOURCE_ALERT_AFTER:
                    self.control.alert(
                        "warning",
                        "system",
                        f"La source de prix {name} ne répond plus depuis {count} cycles. "
                        "Les autres sources continuent ; le robot se met en pause si les prix "
                        "deviennent incohérents.",
                    )
            elif self._source_failures.pop(name, 0) >= SOURCE_ALERT_AFTER:
                self.control.alert("info", "system", f"La source de prix {name} répond de nouveau.")

    def _run_daily(self) -> None:
        """Bilan de la veille. Une panne ici ne doit jamais gêner le moteur."""
        if self.daily is None:
            return
        hour = self.clock().replace(minute=0, second=0, microsecond=0)
        if self._daily_hour == hour:
            return
        self._daily_hour = hour
        try:
            self.daily.maybe_report(self.clock())
        except Exception as exc:
            log.warning("bilan quotidien en échec", extra={"fields": {"error": type(exc).__name__}})

    def _run_lab(self) -> None:
        """Laboratoire : un cycle par heure. Il ne passe aucun ordre, donc il continue pendant une
        pause (les preuves s'accumulent) ; il s'arrête avec l'arrêt d'urgence. Une panne ici ne
        doit jamais gêner le moteur."""
        if self.lab is None or self.control.state() == "stopped":
            return
        hour = self.clock().replace(minute=0, second=0, microsecond=0)
        if self._lab_hour == hour:
            return
        self._lab_hour = hour
        started = time.monotonic()
        try:
            summary = self.lab.run(self.clock())
        except Exception as exc:
            self._lab_failures += 1
            log.warning("laboratoire en échec", extra={"fields": {"error": type(exc).__name__}})
            if self._lab_failures == LAB_ALERT_AFTER:
                self._safe_alert(
                    "warning",
                    "lab",
                    f"Le laboratoire échoue depuis {self._lab_failures} cycles "
                    f"({type(exc).__name__}). Les décisions du robot n'en dépendent pas : "
                    "il continue normalement.",
                )
            return
        if self._lab_failures >= LAB_ALERT_AFTER:
            self._safe_alert("info", "lab", "Le laboratoire fonctionne de nouveau.")
        self._lab_failures = 0
        duration = round(time.monotonic() - started, 2)
        log.info("cycle du laboratoire", extra={"fields": {"duration_s": duration, **summary}})

    def _safe_alert(self, level: str, source: str, message: str) -> None:
        """Alerte qui ne peut jamais interrompre le moteur (base indisponible, contrainte...)."""
        try:
            self.control.alert(level, source, message)
        except Exception as exc:
            log.error("alerte impossible", extra={"fields": {"error": type(exc).__name__}})

    def poll(self) -> int:
        return self.control.process_commands()
