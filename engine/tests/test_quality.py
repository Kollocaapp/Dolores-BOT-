from dataclasses import replace
from datetime import timedelta
from decimal import Decimal

import pytest

from factories import T0, candle
from nexus_engine.market.quality import (
    QualityIssue,
    candle_defect,
    check_candles,
    closed_only,
    deviation_pct,
    is_fresh,
)


def test_valid_candle_has_no_defect():
    assert candle_defect(candle(o=100, h=110, low=90, c=105)) is None


@pytest.mark.parametrize(
    ("kwargs", "reason"),
    [
        ({"o": 100, "h": 99, "low": 90, "c": 95}, "incohérent"),  # plus haut < ouverture
        ({"o": 100, "h": 110, "low": 101, "c": 105}, "incohérent"),  # plus bas > ouverture
        ({"o": 0, "h": 1, "low": 0, "c": 1}, "nul ou négatif"),
        ({"o": 1, "v": -1}, "volume négatif"),
    ],
)
def test_defects_detected(kwargs, reason):
    assert reason in candle_defect(candle(**kwargs))


def test_non_finite_value_rejected():
    assert "non finie" in candle_defect(replace(candle(), close=Decimal("NaN")))


def test_misaligned_time_rejected():
    bad = candle(start=T0 + timedelta(seconds=7))
    assert "aligné" in candle_defect(bad)


def test_check_candles_sorts_and_reports_invalid_and_duplicates():
    good0, good1 = candle(0, o=100), candle(1, o=101)
    invalid = candle(2, o=100, h=50, low=40, c=45)
    valid, issues = check_candles([good1, invalid, good0, good0])
    assert valid == [good0, good1]
    reasons = sorted(i.detail["reason"] for i in issues)
    assert reasons == ["doublon", "plus haut ou plus bas incohérent"]
    assert all(i.kind == "invalid_candle" for i in issues)


def test_outlier_excluded_and_never_used():
    series = [candle(0, o=100), candle(1, o=100, c=150), candle(2, o=101)]
    valid, issues = check_candles(series)
    assert [c.open_time for c in valid] == [series[0].open_time, series[2].open_time]
    assert issues[0].kind == "outlier"
    assert issues[0].detail["jump_pct"] == "50.00"


def test_gap_reported_but_candles_kept():
    valid, issues = check_candles([candle(0), candle(3)])
    assert len(valid) == 2
    assert issues[0].kind == "gap"
    assert issues[0].detail["missing_candles"] == 2


def test_closed_only_drops_running_candle():
    running = candle(0, interval_s=60)
    assert closed_only([running], T0 + timedelta(seconds=59)) == []
    assert closed_only([running], T0 + timedelta(seconds=60)) == [running]


def test_freshness_rule_60_seconds():
    c = candle(0, interval_s=60)  # se termine à T0 + 60 s
    assert is_fresh(c, T0 + timedelta(seconds=120))  # 60 s d'âge : utilisable
    assert not is_fresh(c, T0 + timedelta(seconds=121))  # 61 s : jamais pour une décision
    assert not is_fresh(c, T0 + timedelta(seconds=30))  # bougie pas encore terminée


def test_deviation_pct():
    assert deviation_pct(Decimal("101"), Decimal("99")) == Decimal("2")
    with pytest.raises(ValueError):
        deviation_pct(Decimal("0"), Decimal("1"))


def test_unknown_issue_kind_rejected():
    with pytest.raises(ValueError):
        QualityIssue("whatever", None, None)
