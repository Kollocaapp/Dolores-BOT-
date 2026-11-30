"""Accès minimal à la base : contrôle de santé uniquement en phase 0."""

from __future__ import annotations

import psycopg

CONNECT_TIMEOUT_SECONDS = 5


def check_database(database_url: str) -> None:
    """Vérifie que la base répond. Lève une exception sinon."""
    with (
        psycopg.connect(database_url, connect_timeout=CONNECT_TIMEOUT_SECONDS) as conn,
        conn.cursor() as cur,
    ):
        cur.execute("select 1")
        row = cur.fetchone()
        if row != (1,):
            raise RuntimeError("réponse inattendue de la base")
