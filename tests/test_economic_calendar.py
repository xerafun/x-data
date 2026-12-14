"""宏观财经日历单元测试"""

import json
from datetime import datetime
from unittest.mock import MagicMock, patch
from zoneinfo import ZoneInfo

import pandas as pd

from analytics.modules.market_western.economic_calendar import (
    EconomicCalendar,
    _fetch_baidu_day,
    _fetch_forexfactory_week,
    _translate_ff_title,
)


def test_translate_ff_title():
    assert _translate_ff_title("Core CPI m/m", "美国") == "美国核心 CPI 月率"
    assert _translate_ff_title("Federal Funds Rate", "美国") == "美国美联储利率决议"
    assert _translate_ff_title("Custom Survey", "欧元区") == "Custom Survey"


def test_fetch_baidu_day_filters_low_importance():
    df = pd.DataFrame([
        {"日期": "2026-12-14", "时间": "07:50", "地区": "日本", "事件": "短观制造业指数", "公布": 26.0, "预期": 25.0, "前值": 24.0, "重要性": 2},
        {"日期": "2026-12-14", "时间": "09:00", "地区": "中国", "事件": "次要指标", "公布": float("nan"), "预期": None, "前值": 1.0, "重要性": 1},
    ])
    def fake_baidu(date: str):
        assert date == "20261214"
        return df

    with patch("akshare.news_economic_baidu", side_effect=fake_baidu):
        res = _fetch_baidu_day("20261214")
    assert len(res) == 1
    assert res[0]["region"] == "日本"
    assert res[0]["actual"] == "26.0"
    assert res[0]["importance"] == 2


def test_fetch_forexfactory_week_converts_timezone_and_filters():
    payload = [
        {"title": "Core CPI m/m", "country": "USD", "date": "2026-12-15T08:30:00-05:00", "impact": "High", "forecast": "0.3%", "previous": "0.2%"},
        {"title": "Minor Event", "country": "NZD", "date": "2026-12-15T05:00:00-05:00", "impact": "Low", "forecast": "", "previous": "50"},
    ]
    mock_resp = MagicMock(status_code=200, text=json.dumps(payload))
    with patch("curl_cffi.requests.get", return_value=mock_resp):
        res = _fetch_forexfactory_week()
    assert len(res) == 1
    assert res[0]["region"] == "美国"
    assert res[0]["date"] == "2026-12-15"
    assert res[0]["time"] == "21:30"
    assert res[0]["importance"] == 3
    assert res[0]["title"] == "美国核心 CPI 月率"


def test_get_calendar_falls_back_to_forexfactory_on_403():
    fake_now = datetime(2026, 12, 13, 21, 0, tzinfo=ZoneInfo("Asia/Shanghai"))
    ff_events = [
        {"date": "2026-12-14", "time": "21:30", "region": "美国", "title": "美国零售销售月率", "actual": None, "forecast": "0.4%", "previous": "0.2%", "importance": 3, "source": "forexfactory"},
    ]
    with (
        patch("analytics.modules.market_western.economic_calendar.get_beijing_time", return_value=fake_now),
        patch("analytics.modules.market_western.economic_calendar.time.sleep"),
        patch("analytics.modules.market_western.economic_calendar._fetch_baidu_day", side_effect=RuntimeError("HTTP 403")),
        patch("analytics.modules.market_western.economic_calendar._fetch_forexfactory_week", return_value=ff_events),
    ):
        res = EconomicCalendar.get_calendar.__wrapped__()
    assert res["today_date"] == "2026-12-13"
    assert res["tomorrow_date"] == "2026-12-14"
    assert len(res["events"]) == 1
    assert res["sources"] == ["ForexFactory"]
