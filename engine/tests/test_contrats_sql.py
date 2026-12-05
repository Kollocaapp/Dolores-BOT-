"""Contrat entre le code et la base.

Chaque valeur que le moteur écrit dans une colonne contrainte (``check (col in (...))``) doit être
autorisée par la dernière définition de cette contrainte dans ``supabase/migrations``. Sinon
l'écriture échoue en production, souvent sans bruit : c'est ainsi que le laboratoire s'est arrêté
le 4 décembre 2026 (famille « momentum ») et que les bilans quotidiens n'étaient plus enregistrés
dans les alertes (source « report »).
"""

from __future__ import annotations

import re
from functools import cache
from pathlib import Path

from nexus_engine.lab.variants import VARIANTS

ROOT = Path(__file__).resolve().parents[2]
MIGRATIONS = ROOT / "supabase" / "migrations"
SRC = ROOT / "engine" / "src" / "nexus_engine"

# create table public.t ( ... ); avec, dans le bloc, « col text ... check (col in ('a', 'b')) »
TABLE = re.compile(r"create table (?:if not exists )?public\.(\w+)\s*\((.*?)\n\);", re.S | re.I)
INLINE = re.compile(r"^\s*(\w+)\s+text\b[^,]*?\bcheck\s*\(\s*\1\s+in\s*\(([^)]*)\)", re.M | re.I)
ADD = re.compile(
    r"alter table public\.\w+\s+add constraint (\w+)\s+check\s*\(\s*\w+\s+in\s*\(([^)]*)\)",
    re.S | re.I,
)
DROP = re.compile(r"alter table public\.\w+\s+drop constraint (?:if exists )?(\w+)", re.I)


def _values(sql_list: str) -> frozenset[str]:
    return frozenset(re.findall(r"'([^']*)'", sql_list))


@cache
def constraints() -> dict[str, frozenset[str]]:
    """Dernière définition de chaque contrainte « in (...) », migrations rejouées dans l'ordre."""
    defined: dict[str, frozenset[str]] = {}
    for path in sorted(MIGRATIONS.glob("*.sql")):
        sql = path.read_text(encoding="utf-8")
        events: list[tuple[int, str, frozenset[str] | None]] = []
        for table in TABLE.finditer(sql):
            for col in INLINE.finditer(table.group(2)):
                name = f"{table.group(1)}_{col.group(1)}_check"
                events.append((table.start(), name, _values(col.group(2))))
        events += [(m.start(), m.group(1), None) for m in DROP.finditer(sql)]
        events += [(m.start(), m.group(1), _values(m.group(2))) for m in ADD.finditer(sql)]
        for _, name, values in sorted(events, key=lambda e: e[0]):
            if values is None:
                defined.pop(name, None)
            else:
                defined[name] = values
    return defined


def allowed(name: str) -> frozenset[str]:
    found = constraints()
    assert name in found, f"contrainte {name} introuvable dans les migrations"
    return found[name]


def literals(pattern: str, flags: int = re.S) -> set[str]:
    out: set[str] = set()
    for path in SRC.rglob("*.py"):
        out.update(re.findall(pattern, path.read_text(encoding="utf-8"), flags))
    return out


def test_familles_du_laboratoire_autorisees():
    families = {v.family for v in VARIANTS} | {"reference"}
    assert families <= allowed("lab_results_family_check")


def test_niveaux_et_sources_des_alertes_autorises():
    pairs = re.findall
    calls = set()
    for path in SRC.rglob("*.py"):
        calls.update(pairs(r"\balert\(\s*\"(\w+)\",\s*\"(\w+)\"", path.read_text(encoding="utf-8")))
    levels = {level for level, _ in calls}
    sources = {source for _, source in calls}
    sources |= literals(r"\bhalt\(.*,\s*\"(\w+)\"\)", flags=0)  # halt(état, raison, source)
    assert {"info", "warning", "critical"} >= levels and "system" in sources  # le motif trouve bien
    assert levels <= allowed("alerts_level_check")
    assert sources <= allowed("alerts_source_check")


def test_agents_des_messages_autorises():
    agents = literals(r"AgentMessage\(\s*[^,]+?,\s*\"(\w+)\"")
    assert {"core", "market"} <= agents
    assert agents <= allowed("agent_messages_agent_check")


def test_types_du_journal_autorises():
    kinds = literals(r"JournalEntry\(\s*[^,]+?,\s*\"(\w+)\"")
    assert {"pause", "start"} <= kinds
    assert kinds <= allowed("journal_kind_check")


def test_types_des_evenements_de_qualite_autorises():
    kinds = literals(r"QualityIssue\(\s*\"(\w+)\"")
    assert "price_deviation" in kinds
    assert kinds <= allowed("data_quality_events_kind_check")
