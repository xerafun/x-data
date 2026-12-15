"""全球主要外汇实时汇率单元测试"""

from unittest.mock import patch

from analytics.modules.market_western.fx_rates import FXRates, parse_sina_fx_response


SAMPLE_SINA_FX = "\n".join([
    'var hq_str_DINIW="10:10:29,105.9400,105.9400,105.9211,865,105.9194,105.9760,105.8895,105.9400,美元指数,2026-12-15";',
    'var hq_str_fx_susdcnh="10:10:25,6.697000,6.697400,6.698000,68,6.698300,6.698600,6.691800,6.697000,离岸人民币（香港）,-0.010000,-0.001000,0.001015,,6.995700,6.642700,,2026-12-15";',
    'var hq_str_fx_susdjpy="10:10:24,161.800000,161.840000,161.830000,2500,161.840000,161.950000,161.700000,161.800000,美元兑日元即期汇率,-0.020000,-0.030000,0.001545,,163.980000,152.100000,,2026-12-15";',
    'var hq_str_fx_sjpycny="10:09:59,0.0413720631,0.0413720631,0.0413766851,0.8009720000,0.0413766851,0.0414100966,0.0413299994,0.0413720631,日元兑人民币,-0.0112,-0.0000,0.0001,此行情由新浪财经计算得出,0.0000,0.0000,,2026-12-15";',
    'var hq_str_broken="bad";',
])


def test_parse_sina_fx_response_orders_scales_and_computes_pct():
    items = parse_sina_fx_response(SAMPLE_SINA_FX)
    assert [x["pair"] for x in items] == ["DXY", "USD/CNH", "USD/JPY", "100JPY/CNY"]

    dxy = items[0]
    assert dxy["price"] == 105.94
    assert dxy["change_pct"] == 0.02
    assert dxy["quote_time"] == "10:10:29"
    assert dxy["quote_date"] == "2026-12-15"

    cnh = items[1]
    assert cnh["price"] == 6.697
    assert cnh["change"] == -0.001
    assert cnh["change_pct"] == -0.01

    jpycny = items[3]
    assert jpycny["price"] == 4.1372
    assert jpycny["prev_close"] == 4.1377
    assert jpycny["high"] == 4.141
    assert jpycny["low"] == 4.133
    assert jpycny["change_pct"] == -0.01


def test_get_fx_rates_returns_parsed_payload():
    with patch("analytics.modules.market_western.fx_rates._fetch_sina_fx_text", return_value=SAMPLE_SINA_FX):
        res = FXRates.get_fx_rates.__wrapped__()

    assert res["source"] == "新浪外汇"
    assert len(res["items"]) == 4
    assert "updated_at" in res
