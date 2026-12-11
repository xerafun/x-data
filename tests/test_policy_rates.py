#!/usr/bin/env python
# -*- coding:utf-8 -*-
"""
单元测试: 美国联邦基金目标区间与中国存款基准利率
"""

from datetime import timedelta
from unittest.mock import patch

import pandas as pd

from analytics.core.utils import get_beijing_time
from analytics.modules.market_asia.deposit_rates import DEPOSIT_BENCHMARK_RATES, DepositRates
from analytics.modules.market_western.policy_rates import PolicyRates, _fetch_fred_target_bounds


def _make_frame(values):
    dates = pd.date_range("2026-01-01", periods=len(values), freq="D")
    return pd.DataFrame({"date": dates.strftime("%Y-%m-%d"), "value": values})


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


@patch("analytics.modules.market_western.policy_rates._fetch_fred_target_bounds")
@patch("analytics.modules.market_western.policy_rates._fetch_jin10_decision")
def test_policy_rate_falls_back_to_jin10(mock_jin10, mock_fred):
    """FRED 不可用时回退到金十决议数据"""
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

    func = PolicyRates.get_us_policy_rate
    while hasattr(func, "__wrapped__"):
        func = func.__wrapped__
    result = func()

    assert result["source"] == "金十数据 · 美联储利率决议"
    assert result["target_upper"] == 4.00
    assert result["is_stale"] is False


@patch("analytics.modules.market_western.policy_rates._fetch_fred_target_bounds")
def test_policy_rate_marks_stale_data(mock_fred):
    """数据超过 45 天未更新时标记过期"""
    old_date = (get_beijing_time().date() - timedelta(days=60)).isoformat()
    mock_fred.return_value = {
        "target_upper": 4.00,
        "target_lower": 3.75,
        "change_bp": 0,
        "effective_date": old_date,
        "latest_observation_date": old_date,
        "source": "FRED · DFEDTARU / DFEDTARL",
        "history": [],
    }

    func = PolicyRates.get_us_policy_rate
    while hasattr(func, "__wrapped__"):
        func = func.__wrapped__
    result = func()

    assert result["is_stale"] is True


@patch("analytics.modules.market_western.policy_rates._fetch_fred_target_bounds")
@patch("analytics.modules.market_western.policy_rates._fetch_jin10_decision")
def test_policy_rate_returns_error_when_all_sources_fail(mock_jin10, mock_fred):
    """所有数据源失败时返回错误而非过期的编造值"""
    mock_fred.return_value = None
    mock_jin10.return_value = None

    func = PolicyRates.get_us_policy_rate
    while hasattr(func, "__wrapped__"):
        func = func.__wrapped__
    result = func()

    assert "error" in result
