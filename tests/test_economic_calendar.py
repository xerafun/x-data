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
    assert _translate_ff_title("Core Retail Sales m/m", "美国") == "美国核心零售销售月率"
    assert _translate_ff_title("Retail Sales m/m", "美国") == "美国零售销售月率"
    assert _translate_ff_title("Median CPI y/y", "加拿大") == "加拿大中位数 CPI 年率"
    assert _translate_ff_title("ECB Press Conference", "欧元区") == "欧洲央行新闻发布会"
    assert _translate_ff_title("BOJ Press Conference", "日本") == "日本央行新闻发布会"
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
        {"title": "Crude Oil Inventories", "country": "USD", "date": "2026-12-15T10:30:00-05:00", "impact": "Medium", "forecast": "", "previous": "1.0M"},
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


def test_get_calendar_curates_ff_high_and_china_tier1_events():
    fake_now = datetime(2026, 12, 14, 9, 0, tzinfo=ZoneInfo("Asia/Shanghai"))
    ff_events = [
        {"date": "2026-12-15", "time": "21:30", "region": "美国", "title": "美国零售销售月率", "actual": None, "forecast": "0.4%", "previous": "0.2%", "importance": 3, "source": "forexfactory"},
        {"date": "2026-12-15", "time": "21:30", "region": "美国", "title": "美国零售销售月率", "actual": None, "forecast": "0.4%", "previous": "0.2%", "importance": 3, "source": "forexfactory"},
        {"date": "2026-12-16", "time": "15:00", "region": "英国", "title": "英国失业率", "actual": None, "forecast": "4.6%", "previous": "4.6%", "importance": 3, "source": "forexfactory"},
    ]
    baidu_by_date = {
        "2026-12-14": [
            {"date": "2026-12-14", "time": "07:50", "region": "日本", "title": "日本第四季度央行短观大型制造业指数", "actual": "27", "forecast": "26", "previous": "24", "importance": 2, "source": "baidu"},
            {"date": "2026-12-14", "time": "11:40", "region": "中国", "title": "中国11月全社会用电量-每月(亿千瓦时)", "actual": None, "forecast": None, "previous": "8709", "importance": 2, "source": "baidu"},
            {"date": "2026-12-14", "time": "09:30", "region": "中国", "title": "中国11月CPI年率", "actual": None, "forecast": "0.5%", "previous": "0.3%", "importance": 2, "source": "baidu"},
        ],
    }
    with (
        patch("analytics.modules.market_western.economic_calendar.get_beijing_time", return_value=fake_now),
        patch("analytics.modules.market_western.economic_calendar._fetch_forexfactory_week", return_value=ff_events),
        patch("analytics.modules.market_western.economic_calendar._fetch_baidu_range", return_value=baidu_by_date),
    ):
        res = EconomicCalendar.get_calendar.__wrapped__()
    titles = [e["title"] for e in res["events"]]
    assert titles == ["中国11月CPI年率", "美国零售销售月率", "英国失业率"]
    by_title = {e["title"]: e for e in res["events"]}
    assert by_title["中国11月CPI年率"]["is_core"] is True
    assert by_title["美国零售销售月率"]["is_core"] is True
    assert by_title["英国失业率"]["is_core"] is False
    assert res["sources"] == ["ForexFactory", "百度财经日历"]


def test_get_calendar_falls_back_to_baidu_major_when_ff_empty():
    fake_now = datetime(2026, 12, 14, 9, 0, tzinfo=ZoneInfo("Asia/Shanghai"))
    baidu_by_date = {
        "2026-12-14": [
            {"date": "2026-12-14", "time": "11:40", "region": "中国", "title": "中国11月全社会用电量-每月(亿千瓦时)", "actual": None, "forecast": None, "previous": "8709", "importance": 2, "source": "baidu"},
            {"date": "2026-12-15", "time": "21:30", "region": "美国", "title": "美国11月零售销售月率", "actual": None, "forecast": "0.4%", "previous": "0.2%", "importance": 2, "source": "baidu"},
        ],
    }
    with (
        patch("analytics.modules.market_western.economic_calendar.get_beijing_time", return_value=fake_now),
        patch("analytics.modules.market_western.economic_calendar._fetch_forexfactory_week", return_value=[]),
        patch("analytics.modules.market_western.economic_calendar._fetch_baidu_range", return_value=baidu_by_date),
    ):
        res = EconomicCalendar.get_calendar.__wrapped__()
    assert [e["title"] for e in res["events"]] == ["美国11月零售销售月率"]
    assert res["sources"] == ["百度财经日历"]


def test_get_calendar_backfills_actuals_from_baidu_with_unit_alignment():
    fake_now = datetime(2026, 12, 17, 9, 30, tzinfo=ZoneInfo("Asia/Shanghai"))
    ff_events = [
        {"date": "2026-12-17", "time": "05:45", "region": "新西兰", "title": "新西兰GDP 季率", "actual": None, "forecast": "0.5%", "previous": "0.2%", "importance": 3, "source": "forexfactory"},
        {"date": "2026-12-17", "time": "08:30", "region": "澳大利亚", "title": "澳大利亚失业率", "actual": None, "forecast": "4.9%", "previous": "4.9%", "importance": 3, "source": "forexfactory"},
        {"date": "2026-12-17", "time": "08:30", "region": "澳大利亚", "title": "澳大利亚就业人数变动", "actual": None, "forecast": "21.5K", "previous": "-43.5K", "importance": 3, "source": "forexfactory"},
    ]
    baidu_by_date = {
        "2026-12-17": [
            {"date": "2026-12-17", "time": "05:45", "region": "新西兰", "title": "新西兰第三季度GDP季率-生产法季调后(%)", "actual": "0.3", "forecast": "0.5", "previous": "0.2", "importance": 3, "source": "baidu"},
            {"date": "2026-12-17", "time": "05:45", "region": "新西兰", "title": "新西兰第三季度GDP年率-生产法季调后(%)", "actual": "1.7", "forecast": "1.9", "previous": "1.5", "importance": 3, "source": "baidu"},
            {"date": "2026-12-17", "time": "08:30", "region": "澳大利亚", "title": "澳大利亚11月季调后失业率(%)", "actual": "4.8", "forecast": "4.9", "previous": "4.9", "importance": 3, "source": "baidu"},
            {"date": "2026-12-17", "time": "08:30", "region": "澳大利亚", "title": "澳大利亚11月就业人口变动(万人)", "actual": "1.79", "forecast": "2.15", "previous": "-4.35", "importance": 3, "source": "baidu"},
        ],
    }
    with (
        patch("analytics.modules.market_western.economic_calendar.get_beijing_time", return_value=fake_now),
        patch("analytics.modules.market_western.economic_calendar._fetch_forexfactory_week", return_value=ff_events),
        patch("analytics.modules.market_western.economic_calendar._fetch_baidu_range", return_value=baidu_by_date),
    ):
        res = EconomicCalendar.get_calendar.__wrapped__()
    by_title = {e["title"]: e for e in res["events"]}
    assert by_title["新西兰GDP 季率"]["actual"] == "0.3%"
    assert by_title["澳大利亚失业率"]["actual"] == "4.8%"
    assert by_title["澳大利亚就业人数变动"]["actual"] == "17.9K"
    assert res["sources"] == ["ForexFactory", "百度财经日历"]


def test_fetch_forexfactory_week_preserves_title_en():
    fake_resp = MagicMock()
    fake_resp.status_code = 200
    fake_resp.text = json.dumps([
        {
            "title": "Chicago PMI",
            "country": "USD",
            "date": "2026-12-31T09:45:00-05:00",
            "impact": "High",
            "forecast": "55.0",
            "previous": "57.4",
        },
        {
            "title": "Core CPI m/m",
            "country": "USD",
            "date": "2026-12-31T08:30:00-05:00",
            "impact": "High",
            "forecast": "0.3%",
            "previous": "0.2%",
        },
    ])
    with patch("curl_cffi.requests.get", return_value=fake_resp):
        items = _fetch_forexfactory_week()
    assert len(items) == 2
    assert items[0]["title_en"] == "Chicago PMI"
    assert items[1]["title_en"] == "Core CPI m/m"
    assert items[1]["title"] == "美国核心 CPI 月率"


def test_baidu_calendar_cooldown_backoff():
    import analytics.modules.market_western.economic_calendar as cal_mod

    cal_mod._reset_baidu_cooldown()
    fake_ff = [
        {
            "date": "2027-01-04",
            "time": "23:00",
            "region": "美国",
            "title": "美国 ISM 制造业 PMI",
            "title_en": "ISM Manufacturing PMI",
            "actual": None,
            "forecast": "48.0",
            "previous": "48.4",
            "source": "forexfactory",
        }
    ]
    calls = {"count": 0}

    def fail_baidu(*_args, **_kwargs):
        calls["count"] += 1
        raise TimeoutError("connect timeout")

    try:
        with patch.object(cal_mod, "_fetch_forexfactory_week", return_value=fake_ff), \
             patch.object(cal_mod, "_fetch_baidu_range", side_effect=fail_baidu), \
             patch("analytics.core.cache.RedisCache.get", return_value=None), \
             patch("analytics.core.cache.RedisCache.set", return_value=True):
            # 连续失败 2 次触发 30 分钟冷却
            cal_mod.EconomicCalendar.get_calendar.__wrapped__()
            cal_mod.EconomicCalendar.get_calendar.__wrapped__()
            assert calls["count"] == 2
            # 第 3 次应处于冷却期，跳过百度请求
            cal_mod.EconomicCalendar.get_calendar.__wrapped__()
            assert calls["count"] == 2
    finally:
        cal_mod._reset_baidu_cooldown()

