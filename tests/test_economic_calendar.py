"""宏观财经日历单元测试"""

import json
from datetime import datetime
from unittest.mock import MagicMock, patch
from zoneinfo import ZoneInfo

from analytics.modules.market_western.economic_calendar import (
    EconomicCalendar,
    _clean_val,
    _fetch_baidu_range,
    _fetch_forexfactory_week,
    _translate_ff_title,
)


def test_translate_ff_title():
    assert _translate_ff_title("Core CPI m/m", "美国") == "美国核心 CPI 月率"
    assert _translate_ff_title("Federal Funds Rate", "美国") == "美国美联储利率决议"
    assert _translate_ff_title("Custom Survey", "欧元区") == "Custom Survey"


def test_clean_val_normalizes_pending_and_trailing_zeros():
    assert _clean_val("未公布") is None
    assert _clean_val("待公布") is None
    assert _clean_val("51.500000") == "51.5"
    assert _clean_val("-0.400") == "-0.4"
    assert _clean_val("11.4") == "11.4"


def test_fetch_baidu_range_parses_multiday_and_filters_low_importance():
    payload = {
        "Result": {
            "calendarInfo": [
                {
                    "date": "2026-12-14",
                    "list": [
                        {"date": "2026-12-14", "time": "07:50", "region": "日本", "title": "短观制造业指数", "pubVal": "27", "indicateVal": "26", "formerVal": "24", "star": "2"},
                        {"date": "2026-12-14", "time": "09:00", "region": "中国", "title": "次要指标", "pubVal": "未公布", "formerVal": "1.0", "star": "1"},
                    ],
                },
                {
                    "date": "2026-12-15",
                    "list": [
                        {"date": "2026-12-15", "time": "21:30", "region": "美国", "title": "美国11月零售销售月率(%)", "pubVal": "未公布", "indicateVal": "0.400", "formerVal": "0.200", "star": "3"},
                    ],
                },
            ]
        }
    }
    mock_resp = MagicMock(status_code=200)
    mock_resp.json.return_value = payload

    with (
        patch("akshare.news.news_baidu._get_baidu_cookie", return_value="BAIDUID=test"),
        patch("curl_cffi.requests.get", return_value=mock_resp),
    ):
        res = _fetch_baidu_range("2026-12-14", "2026-12-20")

    assert sorted(res.keys()) == ["2026-12-14", "2026-12-15"]
    assert len(res["2026-12-14"]) == 1
    assert res["2026-12-14"][0]["actual"] == "27"
    assert res["2026-12-15"][0]["actual"] is None
    assert res["2026-12-15"][0]["forecast"] == "0.4"
    assert res["2026-12-15"][0]["importance"] == 3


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
    fake_now = datetime(2026, 12, 14, 9, 0, tzinfo=ZoneInfo("Asia/Shanghai"))
    ff_events = [
        {"date": "2026-12-15", "time": "21:30", "region": "美国", "title": "美国零售销售月率", "actual": None, "forecast": "0.4%", "previous": "0.2%", "importance": 3, "source": "forexfactory"},
        {"date": "2026-12-15", "time": "22:15", "region": "美国", "title": "美国工业产出月率", "actual": None, "forecast": "0.1%", "previous": "-0.3%", "importance": 2, "source": "forexfactory"},
    ]
    with (
        patch("analytics.modules.market_western.economic_calendar.get_beijing_time", return_value=fake_now),
        patch("analytics.modules.market_western.economic_calendar._fetch_baidu_range", side_effect=RuntimeError("HTTP 403")),
        patch("analytics.modules.market_western.economic_calendar._fetch_forexfactory_week", return_value=ff_events),
    ):
        res = EconomicCalendar.get_calendar.__wrapped__()
    assert res["today_date"] == "2026-12-14"
    assert res["tomorrow_date"] == "2026-12-15"
    assert len(res["events"]) == 2
    assert res["sources"] == ["ForexFactory"]


def test_get_calendar_merges_multiple_ff_events_only_for_missing_dates():
    fake_now = datetime(2026, 12, 14, 9, 0, tzinfo=ZoneInfo("Asia/Shanghai"))
    baidu_by_date = {
        "2026-12-14": [
            {"date": "2026-12-14", "time": "21:30", "region": "加拿大", "title": "加拿大CPI月率", "actual": None, "forecast": "-0.4%", "previous": "0.2%", "importance": 3, "source": "baidu"},
        ],
    }
    ff_events = [
        {"date": "2026-12-14", "time": "21:30", "region": "加拿大", "title": "FF duplicate CPI", "actual": None, "forecast": "-0.4%", "previous": "0.2%", "importance": 3, "source": "forexfactory"},
        {"date": "2026-12-15", "time": "15:00", "region": "英国", "title": "英国失业率", "actual": None, "forecast": "4.6%", "previous": "4.6%", "importance": 3, "source": "forexfactory"},
        {"date": "2026-12-15", "time": "21:30", "region": "美国", "title": "美国零售销售月率", "actual": None, "forecast": "0.4%", "previous": "0.2%", "importance": 3, "source": "forexfactory"},
    ]
    with (
        patch("analytics.modules.market_western.economic_calendar.get_beijing_time", return_value=fake_now),
        patch("analytics.modules.market_western.economic_calendar._fetch_baidu_range", return_value=baidu_by_date),
        patch("analytics.modules.market_western.economic_calendar._fetch_forexfactory_week", return_value=ff_events),
    ):
        res = EconomicCalendar.get_calendar.__wrapped__()
    day14 = [e for e in res["events"] if e["date"] == "2026-12-14"]
    day15 = [e for e in res["events"] if e["date"] == "2026-12-15"]
    assert len(day14) == 1
    assert day14[0]["source"] == "baidu"
    assert len(day15) == 2
    assert all(e["source"] == "forexfactory" for e in day15)
    assert res["sources"] == ["百度财经日历", "ForexFactory"]
