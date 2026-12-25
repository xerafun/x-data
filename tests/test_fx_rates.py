"""全球主要外汇实时汇率单元测试"""

from unittest.mock import patch

from analytics.modules.market_western.fx_rates import FXRates, parse_sina_fx_response


SAMPLE_SINA_FX = "\n".join([
    'var hq_str_DINIW="10:58:40,106.1409,106.1409,106.1171,943,106.1335,106.1844,106.0901,106.1409,美元指数,2026-12-25";',
    'var hq_str_fx_susdcny="10:58:08,6.681800,6.681900,6.678500,53,6.677000,6.682300,6.677000,6.681800,美元兑人民币即期汇率,0.05,0.0033,0.001,2026-12-25";',
    'var hq_str_fx_susdeur="10:58:26,0.9343,0.9349,0.934100,13,0.934100,0.934800,0.933500,0.9343,美元兑欧元即期汇率,0.02,0.0002,0.0013,2026-12-25";',
    'var hq_str_fx_susdjpy="10:58:33,161.900000,161.930000,161.940000,1600,161.910000,162.000000,161.840000,161.900000,美元兑日元即期汇率,-0.02,-0.04,0.0015,2026-12-25";',
    'var hq_str_fx_susdgbp="10:57:06,0.782473,0.782473,0.781861,20.8,0.782044,0.783392,0.781311,0.782473,美元兑英镑即期汇率,0.08,0.0006,0.002,2026-12-25";',
    'var hq_str_fx_susdaud="10:57:37,1.534684,1.534684,1.535155,23.5,1.535155,1.536098,1.533742,1.534684,美元兑澳元即期汇率,-0.03,-0.0005,0.0015,2026-12-25";',
    'var hq_str_fx_susdcad="10:38:34,1.433500,1.433700,1.434100,18,1.434200,1.434200,1.432400,1.433500,美元兑加元即期汇率,-0.04,-0.0006,0.0012,2026-12-25";',
    'var hq_str_fx_susdkrw="10:55:33,1333.16,1333.52,1333.450000,23600,1333.520000,1334.800000,1332.440000,1333.16,美元兑韩元即期汇率,-0.02,-0.29,0.0017,2026-12-25";',
    'var hq_str_broken="bad";',
])


def test_parse_sina_fx_response_orders_scales_and_computes_pct():
    items = parse_sina_fx_response(SAMPLE_SINA_FX)
    assert [x["pair"] for x in items] == [
        "DXY", "USD/CNY", "USD/EUR", "USD/JPY",
        "USD/GBP", "USD/AUD", "USD/CAD", "USD/KRW",
    ]

    dxy = items[0]
    assert dxy["price"] == 106.14
    assert dxy["decimals"] == 2
    assert dxy["change"] == 0.02
    assert dxy["change_pct"] == 0.02
    assert dxy["quote_time"] == "10:58:40"
    assert dxy["quote_date"] == "2026-12-25"

    cny = items[1]
    assert cny["price"] == 6.6818
    assert cny["decimals"] == 4
    assert cny["change"] == 0.0033
    assert cny["change_pct"] == 0.05

    eur = items[2]
    assert eur["price"] == 0.9343
    assert eur["decimals"] == 4
    assert eur["change"] == 0.0002
    assert eur["change_pct"] == 0.02

    jpy = items[3]
    assert jpy["price"] == 161.9
    assert jpy["decimals"] == 2
    assert jpy["change"] == -0.04
    assert jpy["change_pct"] == -0.02

    gbp = items[4]
    assert gbp["price"] == 0.7825
    assert gbp["prev_close"] == 0.7819
    assert gbp["decimals"] == 4
    assert gbp["change_pct"] == 0.08

    aud = items[5]
    assert aud["price"] == 1.5347
    assert aud["decimals"] == 4
    assert aud["change_pct"] == -0.03

    cad = items[6]
    assert cad["price"] == 1.4335
    assert cad["decimals"] == 4
    assert cad["change"] == -0.0006
    assert cad["change_pct"] == -0.04

    krw = items[7]
    assert krw["price"] == 1333.16
    assert krw["prev_close"] == 1333.45
    assert krw["high"] == 1334.8
    assert krw["low"] == 1332.44
    assert krw["decimals"] == 2
    assert krw["change"] == -0.29
    assert krw["change_pct"] == -0.02


def test_get_fx_rates_returns_parsed_payload():
    with patch("analytics.modules.market_western.fx_rates._fetch_sina_fx_text", return_value=SAMPLE_SINA_FX):
        res = FXRates.get_fx_rates.__wrapped__()

    assert res["source"] == "新浪外汇"
    assert len(res["items"]) == 8
    assert "updated_at" in res
