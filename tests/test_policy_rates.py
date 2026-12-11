#!/usr/bin/env python
# -*- coding:utf-8 -*-
"""
单元测试: 美国联邦基金目标区间与中国存款基准利率
"""

from datetime import timedelta
from unittest.mock import patch

import pandas as pd
import pytest

from analytics.core.utils import get_beijing_time
from analytics.modules.market_asia.deposit_rates import DEPOSIT_BENCHMARK_RATES, DepositRates
from analytics.modules.market_western.policy_rates import (
    PolicyRates,
    _fetch_fred_target_bounds,
    _parse_fomc_statement,
    _pick_fresher_result,
)


def _make_frame(values):
    dates = pd.date_range("2026-01-01", periods=len(values), freq="D")
    return pd.DataFrame({"date": dates.strftime("%Y-%m-%d"), "value": values})


def _raw():
    func = PolicyRates.get_us_policy_rate
    while hasattr(func, "__wrapped__"):
        func = func.__wrapped__
    return func


def test_cn_deposit_benchmark_rates():
    """存款基准利率为 2015-10-24 起执行的公告利率"""
    result = DepositRates.get_cn_deposit_rates()

    items = {item["tenor"]: item for item in result["items"]}
    assert items["活期"]["rate"] == 0.35
    assert items["1年"]["rate"] == 1.50
    assert items["3年"]["rate"] == 2.75
    assert all(item["effective_date"] == "2015-10-24" for item in result["items"])
    # 返回副本，调用方修改不会污染模块级配置
    result["items"][0]["rate"] = 99
    assert DEPOSIT_BENCHMARK_RATES[0]["rate"] == 0.35


@pytest.mark.parametrize(
    "text,expected",
    [
        (
            "decided to raise the target range for the federal funds rate by 1/4 percentage point "
            "to 4 to 4-1/4 percent, in support of the Federal Reserve's dual mandate.",
            {"target_lower": 4.00, "target_upper": 4.25, "change_bp": 25},
        ),
        (
            "decided to lower the target range for the federal funds rate by 1/2 percentage point "
            "to 3-3/4 to 4 percent.",
            {"target_lower": 3.75, "target_upper": 4.00, "change_bp": -50},
        ),
        (
            "decided to maintain the target range for the federal funds rate at 3-1/4 to 3-1/2 percent.",
            {"target_lower": 3.25, "target_upper": 3.50, "change_bp": 0},
        ),
        (
            "decided to maintain the target range for the federal funds rate at 0 to 1/4 percent.",
            {"target_lower": 0.00, "target_upper": 0.25, "change_bp": 0},
        ),
    ],
)
def test_parse_fomc_statement(text, expected):
    """解析 FOMC 声明中的目标区间与调整幅度"""
    assert _parse_fomc_statement(text) == expected


def test_parse_fomc_statement_rejects_invalid_text():
    """上下限颠倒或无法识别的表述不产出数据"""
    assert _parse_fomc_statement(
        "decided to raise the target range for the federal funds rate to 9 to 4 percent."
    ) is None
    assert _parse_fomc_statement("no target range in this text") is None


def test_pick_fresher_result():
    """FRED 滞后时取 FOMC 声明，日期相同时优先保留含历史序列的 FRED"""
    fomc = {"effective_date": "2026-12-09", "target_upper": 4.25}
    stale_fred = {"effective_date": "2026-09-17", "target_upper": 4.00}
    same_day_fred = {"effective_date": "2026-12-09", "target_upper": 4.25, "history": [1]}

    assert _pick_fresher_result(fomc, None) is fomc
    assert _pick_fresher_result(None, stale_fred) is stale_fred
    assert _pick_fresher_result(None, None) is None
    assert _pick_fresher_result(fomc, stale_fred) is fomc
    assert _pick_fresher_result(fomc, same_day_fred) is same_day_fred


@patch("analytics.modules.market_western.policy_rates._fetch_fred_series")
def test_fred_target_bounds_uses_real_lower_bound(mock_fetch):
    """目标区间上下限均取自 FRED 序列，调整幅度取自上限变动"""
    upper = _make_frame([4.25, 4.25, 4.25, 4.00, 4.00])
    lower = _make_frame([4.00, 4.00, 4.00, 3.75, 3.75])
    mock_fetch.side_effect = [upper, lower]

    result = _fetch_fred_target_bounds()

    assert result["target_upper"] == 4.00
    assert result["target_lower"] == 3.75
    assert result["change_bp"] == -25
    assert result["effective_date"] == "2026-01-04"
    assert result["latest_observation_date"] == "2026-01-05"
    assert result["history"][0] == {"date": "2026-01-04", "upper": 4.00, "lower": 3.75}
    assert result["history"][1] == {"date": "2026-01-01", "upper": 4.25, "lower": 4.00}


@patch("analytics.modules.market_western.policy_rates._fetch_fred_series")
def test_fred_target_bounds_rejects_mismatched_dates(mock_fetch):
    """上下限日期不一致时放弃主源，不用上限减 25bp 猜测下限"""
    upper = _make_frame([4.00])
    lower = _make_frame([3.75])
    lower["date"] = pd.to_datetime(lower["date"]) - pd.Timedelta(days=30)
    lower["date"] = lower["date"].dt.strftime("%Y-%m-%d")
    mock_fetch.side_effect = [upper, lower]

    assert _fetch_fred_target_bounds() is None


@patch("analytics.modules.market_western.policy_rates._fetch_fred_series")
def test_fred_series_keeps_zero_rate_periods(mock_fetch):
    """零利率时期的数据不会被过滤"""
    upper = _make_frame([0.25, 0.25, 0.00, 0.00])
    lower = _make_frame([0.00, 0.00, 0.00, 0.00])
    mock_fetch.side_effect = [upper, lower]

    result = _fetch_fred_target_bounds()

    assert result["target_upper"] == 0.00
    assert result["target_lower"] == 0.00
    assert result["change_bp"] == -25


@patch("analytics.modules.market_western.policy_rates._fetch_fomc_statement")
@patch("analytics.modules.market_western.policy_rates._fetch_fred_target_bounds")
def test_policy_rate_uses_fomc_when_fred_lags(mock_fred, mock_fomc):
    """FRED 尚未反映新决议时，采用 FOMC 声明公布的区间"""
    mock_fomc.return_value = {
        "target_upper": 4.25,
        "target_lower": 4.00,
        "change_bp": 25,
        "effective_date": "2026-12-09",
        "latest_observation_date": "2026-12-09",
        "source": "美联储 FOMC 声明",
        "history": [],
    }
    mock_fred.return_value = {
        "target_upper": 4.00,
        "target_lower": 3.75,
        "change_bp": 25,
        "effective_date": "2026-09-17",
        "latest_observation_date": "2026-12-09",
        "source": "FRED · DFEDTARU / DFEDTARL",
        "history": [],
    }

    result = _raw()()

    assert result["source"] == "美联储 FOMC 声明"
    assert result["target_lower"] == 4.00
    assert result["target_upper"] == 4.25
    assert result["change_bp"] == 25
    assert result["effective_date"] == "2026-12-09"
    assert result["is_stale"] is False


@patch("analytics.modules.market_western.policy_rates._fetch_fomc_statement")
@patch("analytics.modules.market_western.policy_rates._fetch_fred_target_bounds")
@patch("analytics.modules.market_western.policy_rates._fetch_jin10_decision")
def test_policy_rate_falls_back_to_jin10(mock_jin10, mock_fred, mock_fomc):
    """FOMC 声明与 FRED 均不可用时回退到金十决议数据"""
    mock_fomc.return_value = None
    mock_fred.return_value = None
    mock_jin10.return_value = {
        "target_upper": 4.00,
        "target_lower": 3.75,
        "change_bp": 0,
        "effective_date": "2026-12-09",
        "latest_observation_date": "2026-12-09",
        "source": "金十数据 · 美联储利率决议",
        "history": [],
    }

    result = _raw()()

    assert result["source"] == "金十数据 · 美联储利率决议"
    assert result["target_upper"] == 4.00
    assert result["is_stale"] is False


@patch("analytics.modules.market_western.policy_rates._fetch_fomc_statement")
@patch("analytics.modules.market_western.policy_rates._fetch_fred_target_bounds")
def test_policy_rate_marks_stale_data(mock_fred, mock_fomc):
    """数据超过 45 天未更新时标记过期"""
    old_date = (get_beijing_time().date() - timedelta(days=60)).isoformat()
    stale = {
        "target_upper": 4.00,
        "target_lower": 3.75,
        "change_bp": 0,
        "effective_date": old_date,
        "latest_observation_date": old_date,
        "source": "FRED · DFEDTARU / DFEDTARL",
        "history": [],
    }
    mock_fomc.return_value = None
    mock_fred.return_value = stale

    result = _raw()()

    assert result["is_stale"] is True


@patch("analytics.modules.market_western.policy_rates._fetch_fomc_statement")
@patch("analytics.modules.market_western.policy_rates._fetch_fred_target_bounds")
@patch("analytics.modules.market_western.policy_rates._fetch_jin10_decision")
def test_policy_rate_returns_error_when_all_sources_fail(mock_jin10, mock_fred, mock_fomc):
    """所有数据源失败时返回错误而非过期的编造值"""
    mock_fomc.return_value = None
    mock_fred.return_value = None
    mock_jin10.return_value = None

    result = _raw()()

    assert "error" in result
