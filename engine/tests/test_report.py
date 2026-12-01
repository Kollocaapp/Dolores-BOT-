from datetime import UTC, datetime, timedelta
from decimal import Decimal

from nexus_engine.monitoring.report import (
    KO,
    MANUAL,
    OK,
    availability_pct,
    build_report,
    longest_continuous,
    percentile,
    render,
)

NOW = datetime(2026, 12, 20, 12, 0, tzinfo=UTC)


def minutes(start, count, gap_after=None, gap=timedelta(minutes=30)):
    out, t = [], start
    for i in range(count):
        out.append(t)
        t += gap if gap_after is not None and i == gap_after else timedelta(minutes=1)
    return out


class Store:
    def __init__(self, snaps, lags=(), orders=0, unexplained=0, bad_backtests=0):
        self.snaps, self.lags = list(snaps), list(lags)
        self.orders, self.unexplained, self.bad = orders, unexplained, bad_backtests

    def snapshot_minutes(self, since):
        return [m for m in self.snaps if m >= since]

    def live_candle_lags(self, since):
        return self.lags

    def total_orders(self):
        return self.orders

    def orders_without_explanation(self):
        return self.unexplained

    def inconsistent_backtests(self):
        return self.bad


def test_longest_continuous_period_ignores_small_gaps_and_splits_on_big_ones():
    start = NOW - timedelta(days=1)
    run = longest_continuous(minutes(start, 600))
    assert run == (start, start + timedelta(minutes=599))
    split = longest_continuous(minutes(start, 600, gap_after=100))
    assert split[1] - split[0] == timedelta(minutes=498)  # la partie la plus longue
    assert longest_continuous([]) is None


def test_availability_counts_minutes_with_a_snapshot():
    start = NOW - timedelta(minutes=100)
    snaps = minutes(start, 99)  # une minute manquante sur 100
    assert availability_pct(snaps, start, NOW) == Decimal("99")


def test_percentile_nearest_rank():
    assert percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 95) == 10
    assert percentile([], 95) is None


def test_report_reaches_criteria_on_a_long_healthy_run():
    start = NOW - timedelta(days=100)
    snaps = [start + timedelta(minutes=5 * i) for i in range(100 * 288)]  # un instantané / 5 min
    report = {c.name: c for c in build_report(Store(snaps, lags=[12.0] * 50, orders=4), NOW, 100)}
    assert report["7 jours consécutifs sans intervention"].status == OK
    assert report["Disponibilité de 99 % sur le mois"].status == KO  # 1/5 des minutes seulement
    assert report["Comparaison à buy & hold et au hasard sur 2 semaines"].status == OK
    assert report["100 % des décisions expliquées et journalisées"].status == OK
    assert report["Données utilisées en moins de 60 s"].status == OK


def test_report_never_declares_unmeasurable_criteria_reached():
    report = build_report(Store([]), NOW, 30)
    by_name = {c.name: c for c in report}
    assert by_name["7 jours consécutifs sans intervention"].status == KO
    for name in ("Restauration d'une sauvegarde", "Aucun secret dans le dépôt"):
        assert by_name[name].status == MANUAL
    assert by_name["100 % des décisions expliquées et journalisées"].status == MANUAL  # 0 ordre


def test_unexplained_order_and_inconsistent_backtest_fail():
    snaps = minutes(NOW - timedelta(hours=1), 60)
    report = {
        c.name: c
        for c in build_report(Store(snaps, orders=5, unexplained=1, bad_backtests=2), NOW, 30)
    }
    assert report["100 % des décisions expliquées et journalisées"].status == KO
    assert report["Backtest reproductible"].status == KO


def test_render_is_markdown_and_states_no_profit_criterion():
    text = render(build_report(Store([]), NOW, 30), NOW, 30)
    assert (
        text.startswith("# Rapport de validation NEXUS") and "| Critère | État | Détail |" in text
    )
    assert "rentabilité" in text
