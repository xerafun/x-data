"""全球主权储备对照（各国黄金储备 + 美国财政部 TIC 美债持有）单元测试"""

from unittest.mock import patch

from analytics.modules.gold.reserves import GoldFundFlows, parse_tic_table5


SAMPLE_TIC_TEXT = "\n".join([
    "Table 5: Major Foreign Holders of Treasury Securities",
    "Holdings at end of time period",
    "Billions of dollars",
    "Link: https://ticdata.treasury.gov/resource-center/data-chart-center/tic/Documents/slt_table5.txt",
    "",
    "Country\t2026-09\t2026-08\t2026-07\t2026-06\t2026-05\t2026-04\t2026-03\t2026-02\t2026-01\t2025-12\t2025-11\t2025-10\t2025-09",
    "Japan\t1063.1\t1068.3\t1103.9\t1116.7\t1143.1\t1209.9\t1191.6\t1239.3\t1225.3\t1185.5\t1202.7\t1200.0\t1189.3",
    "United Kingdom\t985.8\t994.5\t998.3\t939.9\t948.6\t937.5\t927.1\t897.3\t879.8\t863.2\t879.8\t875.4\t862.5",
    "China, Mainland\t563.9\t590.7\t618.0\t633.4\t659.3\t651.1\t653.3\t694.2\t695.3\t684.4\t683.9\t687.7\t699.2",
    "Belgium\t507.9\t490.5\t470.7\t482.5\t472.0\t459.9\t454.0\t454.7\t451.0\t477.3\t481.0\t465.5\t463.6",
    "All Other\t1200.0\t1200.0\t1200.0\t1200.0\t1200.0\t1200.0\t1200.0\t1200.0\t1200.0\t1200.0\t1200.0\t1200.0\t1200.0",
    "Grand Total\t9241.2\t9316.7\t9248.4\t9298.5\t9368.5\t9350.1\t9352.4\t9487.3\t9289.1\t9270.5\t9350.4\t9231.3\t9238.2",
    "Of Which: Foreign Official\t3674.7\t3755.6\t3773.1\t3778.1\t3845.9\t3904.5\t3903.0\t4009.6\t3941.8\t3877.7\t3912.3\t3866.4\t3872.6",
    "",
    "Notes:",
    "The data in this table are collected primarily from U.S.-based custodians.",
])


def test_parse_tic_table5_extracts_top_holders_deltas_and_total():
    res = parse_tic_table5(SAMPLE_TIC_TEXT, top_n=3)
    assert res["date"] == "2026-09"
    assert res["prev_date"] == "2026-08"
    assert res["yoy_date"] == "2025-09"
    assert res["foreign_total_b"] == 9241.2
    assert res["foreign_total_mom_b"] == -75.5
    assert res["foreign_total_yoy_b"] == 3.0

    items = res["items"]
    assert [x["country"] for x in items] == ["日本", "英国", "中国内地"]
    assert items[0]["rank"] == 1
    assert items[0]["holdings_b"] == 1063.1
    assert items[0]["mom_b"] == -5.2
    assert items[0]["yoy_b"] == -126.2
    assert items[2]["is_china"] is True
    assert items[2]["mom_b"] == -26.8
    assert items[2]["yoy_b"] == -135.3


def test_get_sovereign_reserves_overrides_china_and_reranks():
    cached_china_payload = {
        "status": "ok",
        "data": {
            "date": "2026-11",
            "current_tonnes": 2440.5,
            "net_change_tonnes": 5.6,
            "monthly_history": [{"date": f"2026-{i:02d}", "net_change_tonnes": 4.0} for i in range(1, 13)],
        },
    }
    with (
        patch.object(GoldFundFlows, "get_china_gold_reserves", return_value=cached_china_payload),
        patch("analytics.modules.gold.reserves._fetch_tic_table5_text", return_value=SAMPLE_TIC_TEXT),
    ):
        res = GoldFundFlows.get_sovereign_reserves.__wrapped__()

    gold_items = res["gold_reserves"]["items"]
    assert len(gold_items) == 10
    assert res["gold_reserves"]["china_live_date"] == "2026-11"
    ranks = {x["code"]: x["rank"] for x in gold_items}
    china = next(x for x in gold_items if x["code"] == "CN")
    assert china["tonnes"] == 2440.5
    assert china["is_live"] is True
    assert china["mom_tonnes"] == 5.6
    assert china["yoy_tonnes"] == 48.0
    # 2440.5t surpasses France (2437.0t), taking rank 4
    assert ranks["CN"] == 4
    assert ranks["FR"] == 5
    assert len(res["us_treasury"]["items"]) == 4
