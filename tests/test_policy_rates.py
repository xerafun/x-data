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
from analytics.modules.market_asia.deposit_rates import (
    FALLBACK_EFFECTIVE_DATE,
    FALLBACK_LISTED_RATES,
    DepositRates,
    _extract_latest_boc_link,
    _parse_boc_deposit_page,
)
from analytics.modules.market_western.policy_rates import (
    PolicyRates,
    _fetch_fred_target_bounds,
    _fetch_us_lending_rates,
    _parse_fomc_statement,
    _pick_fresher_result,
)


def _make_frame(values):
    dates = pd.date_range("2026-01-01", periods=len(values), freq="D")
    return pd.DataFrame({"date": dates.strftime("%Y-%m-%d"), "value": values})


def _raw(method=PolicyRates.get_us_policy_rate):
    func = method
    while hasattr(func, "__wrapped__"):
        func = func.__wrapped__
    return func


def test_extract_latest_boc_link():
    """从中国银行目录页提取最新一期人民币存款利率表链接与日期"""
    index_html = """
    <a href="./202410/t20241018_25175416.html">人民币存款利率表2024-10-18</a>
    <a href="./202505/t20250520_25356440.html">人民币存款利率表2025-05-20</a>
    """
    url, eff_date = _extract_latest_boc_link(index_html)
    assert url == "https://www.boc.cn/fimarkets/lilv/fd31/202505/t20250520_25356440.html"
    assert eff_date == "2025-05-20"


def test_parse_boc_deposit_page_ignores_zero_cun_subtable():
    """仅解析活期与整存整取，不被零存整取的同名期限覆盖"""
    page_html = """
    <table>
        <tr><td>一、城乡居民及单位存款</td><td>&nbsp;</td></tr>
        <tr><td>（一）活期</td><td>0.05&nbsp;</td></tr>
        <tr><td>（二）定期</td><td>&nbsp;</td></tr>
        <tr><td>1.整存整取</td><td>&nbsp;</td></tr>
        <tr><td>三个月</td><td>0.65&nbsp;</td></tr>
        <tr><td>半年</td><td>0.85&nbsp;</td></tr>
        <tr><td>一年</td><td>0.95&nbsp;</td></tr>
        <tr><td>二年</td><td>1.05&nbsp;</td></tr>
        <tr><td>三年</td><td>1.25&nbsp;</td></tr>
        <tr><td>五年</td><td>1.30&nbsp;</td></tr>
        <tr><td>2.零存整取、整存零取、存本取息</td><td>&nbsp;</td></tr>
        <tr><td>一年</td><td>0.65&nbsp;</td></tr>
        <tr><td>三年</td><td>0.85&nbsp;</td></tr>
    </table>
    """
    items = _parse_boc_deposit_page(page_html, "2025-05-20")
    by_tenor = {item["tenor"]: item for item in items}
    assert by_tenor["活期"]["rate"] == 0.05
    assert by_tenor["3个月"]["rate"] == 0.65
    assert by_tenor["6个月"]["rate"] == 0.85
    assert by_tenor["1年"]["rate"] == 0.95
    assert by_tenor["2年"]["rate"] == 1.05
    assert by_tenor["3年"]["rate"] == 1.25
    assert all(item["effective_date"] == "2025-05-20" for item in items)


@patch("analytics.modules.market_asia.deposit_rates._fetch_boc_deposit_rates")
def test_cn_deposit_listed_rates_live_and_fallback(mock_fetch):
    """中国银行官网可达时返回实时挂牌利率，不可达时兜底并缩短 TTL"""
    mock_fetch.return_value = {
        "items": [dict(item) for item in FALLBACK_LISTED_RATES],
        "effective_date": "2025-05-20",
        "source": "中国银行官网",
        "is_fallback": False,
    }
    live_res = _raw(DepositRates.get_cn_deposit_rates)()
    assert live_res["source"] == "中国银行官网"
    assert live_res["is_fallback"] is False
    assert live_res["effective_date"] == "2025-05-20"
    assert "_cache_ttl" not in live_res

    mock_fetch.return_value = None
    fallback_res = _raw(DepositRates.get_cn_deposit_rates)()
    assert fallback_res["is_fallback"] is True
    assert fallback_res["_cache_ttl"] == 300
    assert fallback_res["effective_date"] == FALLBACK_EFFECTIVE_DATE
    items = {item["tenor"]: item for item in fallback_res["items"]}
    assert items["1年"]["rate"] == 0.95
    assert items["3年"]["rate"] == 1.25
    # 返回副本，调用方修改不会污染模块级配置
    fallback_res["items"][0]["rate"] = 99
    assert FALLBACK_LISTED_RATES[0]["rate"] == 0.05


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


@patch("analytics.modules.market_western.policy_rates._fetch_us_lending_rates", return_value={})
@patch("analytics.modules.market_western.policy_rates._fetch_fomc_statement")
@patch("analytics.modules.market_western.policy_rates._fetch_fred_target_bounds")
def test_policy_rate_uses_fomc_when_fred_lags(mock_fred, mock_fomc, _mock_lending):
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


@patch("analytics.modules.market_western.policy_rates._fetch_us_lending_rates", return_value={})
@patch("analytics.modules.market_western.policy_rates._fetch_fomc_statement")
@patch("analytics.modules.market_western.policy_rates._fetch_fred_target_bounds")
@patch("analytics.modules.market_western.policy_rates._fetch_jin10_decision")
def test_policy_rate_falls_back_to_jin10(mock_jin10, mock_fred, mock_fomc, _mock_lending):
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


@patch("analytics.modules.market_western.policy_rates._fetch_us_lending_rates", return_value={})
@patch("analytics.modules.market_western.policy_rates._fetch_fomc_statement")
@patch("analytics.modules.market_western.policy_rates._fetch_fred_target_bounds")
def test_policy_rate_marks_stale_data(mock_fred, mock_fomc, _mock_lending):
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


@patch("analytics.modules.market_western.policy_rates._fetch_us_lending_rates", return_value={})
@patch("analytics.modules.market_western.policy_rates._fetch_fomc_statement")
@patch("analytics.modules.market_western.policy_rates._fetch_fred_target_bounds")
@patch("analytics.modules.market_western.policy_rates._fetch_jin10_decision")
def test_policy_rate_returns_error_when_all_sources_fail(mock_jin10, mock_fred, mock_fomc, _mock_lending):
    """所有数据源失败时返回错误而非过期的编造值"""
    mock_fomc.return_value = None
    mock_fred.return_value = None
    mock_jin10.return_value = None

    result = _raw()()

    assert "error" in result


@patch("analytics.modules.market_western.policy_rates._fetch_fred_series")
def test_fetch_us_lending_rates_parses_prime_and_mortgage(mock_fetch):
    """验证 DPRIME 与 MORTGAGE30US 的最新值与 bp 变动计算"""
    def side_effect(series_id):
        if series_id == "DPRIME":
            return _make_frame([7.25, 7.25])
        if series_id == "MORTGAGE30US":
            return _make_frame([7.23, 7.15])
        return None

    mock_fetch.side_effect = side_effect
    lending = _fetch_us_lending_rates()

    assert lending["prime"]["rate"] == 7.25
    assert lending["prime"]["change_bp"] == 0
    assert lending["mortgage_30y"]["rate"] == 7.15
    assert lending["mortgage_30y"]["change_bp"] == -8


@patch("analytics.modules.market_western.policy_rates._fetch_us_lending_rates")
@patch("analytics.modules.market_western.policy_rates._fetch_fomc_statement")
@patch("analytics.modules.market_western.policy_rates._fetch_fred_target_bounds")
def test_policy_rate_includes_lending_rates(mock_fred, mock_fomc, mock_lending):
    """政策利率返回中应附带美国贷款基准利率"""
    today = get_beijing_time().date().isoformat()
    mock_fomc.return_value = None
    mock_fred.return_value = {
        "target_upper": 4.25,
        "target_lower": 4.00,
        "change_bp": -25,
        "effective_date": today,
        "latest_observation_date": today,
        "source": "FRED · DFEDTARU / DFEDTARL",
        "history": [],
    }
    mock_lending.return_value = {
        "prime": {"rate": 7.25, "change_bp": 0, "date": today},
        "mortgage_30y": {"rate": 7.15, "change_bp": -8, "date": today},
    }

    result = _raw()()

    assert result["lending_rates"]["prime"]["rate"] == 7.25
    assert result["lending_rates"]["mortgage_30y"]["change_bp"] == -8
