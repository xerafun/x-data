"""AI 远期市盈率（PE-NTM）单元测试"""

from datetime import datetime
from unittest.mock import MagicMock, patch
from zoneinfo import ZoneInfo

import pandas as pd

from analytics.modules.ai.forward_pe import (
    ForwardPEProvider,
    compute_calendarized_ntm_pe,
    fetch_cn_forward_pe,
    fetch_us_forward_pe,
)
from analytics.modules.ai.overview import AIOverview


def test_compute_calendarized_ntm_pe_weights_by_remaining_days():
    # 年中 7月2日 左右，剩余约一半天数
    mid_year = datetime(2026, 7, 2, 12, 0, tzinfo=ZoneInfo("Asia/Shanghai"))
    ntm = compute_calendarized_ntm_pe(20.0, 10.0, now=mid_year)
    # 调和平均 1 / (0.5/20 + 0.5/10) ≈ 13.3
    assert ntm is not None
    assert 13.0 <= ntm <= 13.7

    # 仅有明年值或无效值处理
    assert compute_calendarized_ntm_pe(None, 12.4) == 12.4
    assert compute_calendarized_ntm_pe(-5.0, 12.4) == 12.4
    assert compute_calendarized_ntm_pe(-5.0, 600.0) is None


def test_fetch_us_forward_pe_direct_batch():
    fake_session = MagicMock()
    fc_resp = MagicMock(status_code=200)
    crumb_resp = MagicMock(status_code=200, text="abc123crumb")
    quote_resp = MagicMock(status_code=200)
    quote_resp.json.return_value = {
        "quoteResponse": {
            "result": [
                {"symbol": "NVDA", "forwardPE": 25.43},
                {"symbol": "AVGO", "forwardPE": 18.66},
                {"symbol": "SOXX", "forwardPE": None},
                {"symbol": "BAD", "forwardPE": -10.0},
            ]
        }
    }
    fake_session.get.side_effect = [fc_resp, crumb_resp, quote_resp]

    with patch("curl_cffi.requests.Session", return_value=fake_session):
        res = fetch_us_forward_pe(["NVDA", "AVGO", "SOXX", "BAD"])

    assert res == {"NVDA": 25.4, "AVGO": 18.7}


def test_fetch_cn_forward_pe_parses_ths_table():
    fake_now = datetime(2026, 6, 15, 10, 0, tzinfo=ZoneInfo("Asia/Shanghai"))
    df = pd.DataFrame([
        {"预测指标": "营业收入(元)", "预测2026-平均": "100亿", "预测2027-平均": "150亿"},
        {"预测指标": "市盈率(动态)", "预测2026-平均": "20.0", "预测2027-平均": "12.0"},
    ])
    with (
        patch("analytics.modules.ai.forward_pe.get_beijing_time", return_value=fake_now),
        patch("akshare.stock_profit_forecast_ths", return_value=df),
    ):
        res = fetch_cn_forward_pe(["300308"])

    assert "300308" in res
    assert 14.0 <= res["300308"] <= 16.0


def test_ai_overview_integrates_ntm_harmonic_pe():
    spot_map = {
        sym: {"price": 100.0, "change_pct": 1.5, "pe": 40.0, "market_cap": 1000.0, "date_time": "2026-12-11 16:00:00"}
        for sym in AIOverview.US_AI_SYMBOLS
    }
    cn_lines = ";".join([f'v_{t}="1~{name}~{code}~50.0~' + "~".join(["0"] * 28) + '~1.0~' + "~".join(["0"] * 6) + '~60.0~0~0~0~0~0~1000.0"' for t, code, name in AIOverview.CN_AI_LEADERS_MAPPING])
    mock_cn_resp = MagicMock(text=cn_lines)
    mock_fwd = {
        "status": "ok",
        "data": {
            "us": {sym: 20.0 for sym in AIOverview.US_AI_SYMBOLS},
            "cn": {code: 25.0 for _, code, _ in AIOverview.CN_AI_LEADERS_MAPPING},
        },
    }

    with (
        patch("analytics.modules.ai.overview.get_us_spot_direct", return_value=spot_map),
        patch("analytics.modules.ai.forward_pe.ForwardPEProvider.get_ai_forward_pe", return_value=mock_fwd),
        patch("analytics.modules.ai.overview.requests.get", return_value=mock_cn_resp),
        patch("analytics.modules.market_western.treasury.USTreasury.get_us_bond_yields", return_value={"error": "skip"}),
    ):
        res = AIOverview.get_overview.__wrapped__()

    assert res["us_ai_pe"] == 40.0
    assert res["us_ai_pe_ntm"] == 20.0
    assert res["cn_ai_pe"] == 60.0
    assert res["cn_ai_pe_ntm"] == 25.0
    assert res["bubble_meter"]["us"]["pe_ntm"] == 20.0
    assert res["bubble_meter"]["cn"]["pe_ntm"] == 25.0
    nvda_item = res["layers"][1]["items"][0]
    assert nvda_item["symbol"] == "NVDA"
    assert nvda_item["pe_ntm"] == 20.0
