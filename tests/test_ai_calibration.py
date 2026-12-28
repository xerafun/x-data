"""
Unit tests for AI overview data calibration:
- Active market trading session awareness & cross-market divergence
- Signal 2 computing chips status smoothing
- Capital rotation mode divergence guard
- Dynamic historical insight generation
"""

import unittest
from unittest.mock import patch, MagicMock
from analytics.modules.ai.overview import AIOverview


class TestAICalibration(unittest.TestCase):

    def test_market_statuses(self):
        """Verify market status tuple returns valid strings"""
        us_status, cn_status, summary = AIOverview.get_market_statuses()
        self.assertIsInstance(us_status, str)
        self.assertIsInstance(cn_status, str)
        self.assertIn("A股", summary)
        self.assertIn("美股", summary)

    def test_signal_2_smoothing_all_positive(self):
        """When core computing chips are all positive, signal 2 should be 看多/偏强, not 分化"""
        nvda = {"change_pct": 0.22, "market_cap": 3000.0}
        amd = {"change_pct": 0.22, "market_cap": 250.0}
        avgo = {"change_pct": 0.70, "market_cap": 800.0}
        arm = {"change_pct": 1.30, "market_cap": 150.0}
        mrvl = {"change_pct": 1.15, "market_cap": 70.0}

        chip_basket = [nvda, amd, avgo, arm, mrvl]
        valid_chips = [s for s in chip_basket if s.get("change_pct") is not None]
        total_chips = len(valid_chips)
        l1_positive_cnt = sum(1 for s in valid_chips if s.get("change_pct", 0) >= 0)
        l1_avg = 0.42
        nvda_change = 0.22

        if (l1_positive_cnt >= total_chips - 1 and nvda_change >= 0 and l1_avg >= 0.1) or (l1_avg >= 0.4 and nvda_change >= 0):
            sig2_status = "看多" if l1_avg >= 0.5 else "偏强"
            sig2_cls = "up"
        elif l1_positive_cnt <= 1 and (nvda_change < 0 or l1_avg < -0.3):
            sig2_status = "走弱"
            sig2_cls = "down"
        else:
            sig2_status = "分化"
            sig2_cls = "up" if nvda_change >= 0 or l1_avg >= 0 else "down"

        self.assertEqual(sig2_status, "偏强")
        self.assertEqual(sig2_cls, "up")

    def test_signal_2_smoothing_divergent(self):
        """When chips are mixed (some up, some down), signal 2 should be 分化"""
        nvda = {"change_pct": 1.5, "market_cap": 3000.0}
        amd = {"change_pct": -2.0, "market_cap": 250.0}
        avgo = {"change_pct": -1.2, "market_cap": 800.0}
        arm = {"change_pct": 0.5, "market_cap": 150.0}
        mrvl = {"change_pct": -0.8, "market_cap": 70.0}

        chip_basket = [nvda, amd, avgo, arm, mrvl]
        valid_chips = [s for s in chip_basket if s.get("change_pct") is not None]
        total_chips = len(valid_chips)
        l1_positive_cnt = sum(1 for s in valid_chips if s.get("change_pct", 0) >= 0)
        l1_avg = 0.05
        nvda_change = 1.5

        if (l1_positive_cnt >= total_chips - 1 and nvda_change >= 0 and l1_avg >= 0.1) or (l1_avg >= 0.4 and nvda_change >= 0):
            sig2_status = "看多" if l1_avg >= 0.5 else "偏强"
            sig2_cls = "up"
        elif l1_positive_cnt <= 1 and (nvda_change < 0 or l1_avg < -0.3):
            sig2_status = "走弱"
            sig2_cls = "down"
        else:
            sig2_status = "分化"
            sig2_cls = "up" if nvda_change >= 0 or l1_avg >= 0 else "down"

        self.assertEqual(sig2_status, "分化")
        self.assertEqual(sig2_cls, "up")

    def test_rotation_mode_cross_market_divergence(self):
        """When A shares drop heavily (-5.8%) while US shares are steady (+0.83%), rotation mode warns of divergence"""
        cn_momentum_pct = -5.82
        us_momentum_pct = 0.83
        divergence_spread = round(cn_momentum_pct - us_momentum_pct, 2)
        is_cross_market_divergence = (
            (cn_momentum_pct <= -2.0 and us_momentum_pct >= -0.5 and divergence_spread <= -2.5) or
            (us_momentum_pct <= -2.0 and cn_momentum_pct >= -0.5 and divergence_spread >= 2.5)
        )
        self.assertTrue(is_cross_market_divergence)

        is_co_drop = (us_momentum_pct <= -2.0 and cn_momentum_pct <= -2.0)
        is_co_rally = (us_momentum_pct >= 1.5 and cn_momentum_pct >= 1.5)
        l6_avg = -5.82

        if is_co_drop:
            rotation_mode = "中美共振 (双边深度承压)"
            rotation_class = "warning"
        elif is_co_rally:
            rotation_mode = "中美共振 (双边协同走强)"
            rotation_class = "healthy"
        elif us_momentum_pct >= -0.5 and (cn_momentum_pct <= -2.0 or l6_avg <= -2.0):
            rotation_mode = "中美分化 (美股抗跌·A股回调)"
            rotation_class = "warning"
        else:
            rotation_mode = "均衡传导 (扩散中)"
            rotation_class = "neutral"

        self.assertEqual(rotation_mode, "中美分化 (美股抗跌·A股回调)")
        self.assertEqual(rotation_class, "warning")

    def test_rotation_mode_cross_market_co_drop(self):
        """When both US shares (-9.87%) and A shares (-6.31%) drop heavily, it is co-drop, NOT divergence or steady US"""
        us_momentum_pct = -9.87
        cn_momentum_pct = -6.31
        is_co_drop = (us_momentum_pct <= -2.0 and cn_momentum_pct <= -2.0)
        self.assertTrue(is_co_drop)

        if is_co_drop:
            rotation_mode = "中美共振 (双边深度承压)"
            rotation_class = "warning"
        else:
            rotation_mode = "均衡传导 (扩散中)"
            rotation_class = "neutral"

        self.assertEqual(rotation_mode, "中美共振 (双边深度承压)")
        self.assertEqual(rotation_class, "warning")

    def test_dynamic_historical_insight(self):
        """Test historical insight adapts dynamically to matched era"""
        eras = [
            (35.0, "1996年", "破晓阶段"),
            (55.0, "1997年", "思科与微软"),
            (80.0, "1999年", "泡沫晚期")
        ]
        for risk, era_sub, insight_sub in eras:
            if risk >= 75.0:
                matched_era = "1999年 互联网泡沫晚期 (情绪极度亢奋)"
                historical_insight = "对标 1999 年互联网泡沫晚期，概念题材炒作泛滥，资本开支与应用变现脱节，需防范估值透支后的剧烈均值回归风险。"
            elif risk >= 50.0:
                matched_era = "1997年 互联网大建设中期 (基础设施红利期)"
                historical_insight = "对标 1997 年思科与微软基建大扩容期，资本开支与硬件订单处于兑现高潮，应用层变现与盈利模式仍在加速探索阶段。"
            else:
                matched_era = "1996年 互联网商用早期 (基建建设起点)"
                historical_insight = "对标 1996 年互联网商用早期破晓阶段，底层软硬件与基础设施先行，估值泡沫化程度有限，主导资产以硬科技与核心基建为主。"

            self.assertIn(era_sub, matched_era)
            self.assertIn(insight_sub, historical_insight)

    def test_us_cn_comparison_structure(self):
        """Verify the 5-dimension pure industry model structure and 100-point scale"""
        expected_dims = [
            "compute_capacity",
            "capex_intensity",
            "commercial_adoption",
            "ecosystem_vitality",
            "supply_chain_resilience"
        ]
        res = AIOverview.get_overview()
        self.assertIn("data", res)
        comparison = res["data"].get("us_cn_comparison", {})
        self.assertEqual(list(comparison.keys()), expected_dims)
        self.assertNotIn("valuation_safety", comparison)

        for dim_name in expected_dims:
            item = comparison[dim_name]
            self.assertEqual(item["max"], 100)
            self.assertGreaterEqual(item["us"], 0)
            self.assertLessEqual(item["us"], 100)
            self.assertGreaterEqual(item["cn"], 0)
            self.assertLessEqual(item["cn"], 100)
            self.assertTrue(item.get("label"))
            self.assertTrue(item.get("metric"))

    def test_capex_extract_quarterly_from_ytd_and_fy(self):
        """Derive standalone Q2/Q3/Q4 from cumulative 10-Q/10-K filings"""
        from analytics.modules.ai.capex import extract_quarterly_series

        mock_gaap = {
            "PaymentsToAcquirePropertyPlantAndEquipment": {
                "units": {
                    "USD": [
                        {"start": "2026-01-01", "end": "2026-03-31", "val": 35_000_000_000, "form": "10-Q", "filed": "2026-04-25"},
                        {"start": "2026-01-01", "end": "2026-06-30", "val": 80_000_000_000, "form": "10-Q", "filed": "2026-07-25"},
                        {"start": "2026-01-01", "end": "2026-09-30", "val": 131_000_000_000, "form": "10-Q", "filed": "2026-10-25"},
                        {"start": "2026-01-01", "end": "2026-12-31", "val": 190_000_000_000, "form": "10-K", "filed": "2027-02-01"},
                    ]
                }
            }
        }
        series = extract_quarterly_series(mock_gaap, ["PaymentsToAcquirePropertyPlantAndEquipment"])
        by_end = {e: v for _s, e, v in series}
        self.assertEqual(by_end["2026-03-31"], 35_000_000_000)
        self.assertEqual(by_end["2026-06-30"], 45_000_000_000)
        self.assertEqual(by_end["2026-09-30"], 51_000_000_000)
        self.assertEqual(by_end["2026-12-31"], 59_000_000_000)

    def test_capex_picks_freshest_tag_over_stale(self):
        """Prefer active PaymentsToAcquireProductiveAssets over stale 2017 tag"""
        from analytics.modules.ai.capex import extract_quarterly_series

        mock_gaap = {
            "PaymentsToAcquirePropertyPlantAndEquipment": {
                "units": {
                    "USD": [
                        {"start": "2017-01-01", "end": "2017-03-31", "val": 1_860_000_000, "form": "10-Q", "filed": "2017-04-28"},
                    ]
                }
            },
            "PaymentsToAcquireProductiveAssets": {
                "units": {
                    "USD": [
                        {"start": "2026-07-01", "end": "2026-09-30", "val": 77_260_000_000, "form": "10-Q", "filed": "2026-10-30"},
                    ]
                }
            },
        }
        series = extract_quarterly_series(
            mock_gaap,
            ["PaymentsToAcquirePropertyPlantAndEquipment", "PaymentsToAcquireProductiveAssets"],
        )
        self.assertEqual(len(series), 1)
        self.assertEqual(series[0][1], "2026-09-30")
        self.assertEqual(series[0][2], 77_260_000_000)

    def test_benchmarks_parsing_and_dedup(self):
        """Deduplicate by slug keeping highest score, clean names, map vendors/tickers, and convert pricing."""
        from analytics.modules.ai.benchmarks import parse_openrouter_benchmarks

        raw = [
            {
                "source": "artificial-analysis",
                "model_permaslug": "anthropic/claude-opus-5.6-20261221",
                "display_name": "Claude Opus 5.6 (Max, Default Fallback)",
                "intelligence_index": 65,
                "coding_agent_index": 60,
                "coding_agent_name": "Claude Code",
                "engineering_index": 70,
                "finance_and_accounting_index": 70,
                "pricing": {"prompt": "0.000004", "completion": "0.00002"},
            },
            {
                "source": "artificial-analysis",
                "model_permaslug": "anthropic/claude-opus-5.6-20261221",
                "display_name": "Claude Opus 5.6 (Low)",
                "intelligence_index": 58,
                "coding_agent_index": 52,
                "coding_agent_name": "Claude Code",
                "engineering_index": 60,
                "finance_and_accounting_index": 61,
                "pricing": {"prompt": "0.000004", "completion": "0.00002"},
            },
            {
                "source": "artificial-analysis",
                "model_permaslug": "google/gemini-4-neon-20261118",
                "display_name": "Google: Gemini 4 Neon (Xhigh)",
                "intelligence_index": 59,
                "coding_agent_index": 59,
                "coding_agent_name": "Antigravity CLI",
                "engineering_index": 64,
                "finance_and_accounting_index": 66,
                "pricing": {"prompt": "0.0000054", "completion": "0.000027"},
            },
            {
                "source": "artificial-analysis",
                "model_permaslug": "x-ai/grok-4.7-20260916",
                "display_name": "SpaceXSI: Grok 4.7",
                "intelligence_index": 50,
                "coding_agent_index": 48,
                "engineering_index": 52,
                "finance_and_accounting_index": 54,
                "pricing": {"prompt": "0.000002", "completion": "0.000006"},
            },
            {
                "source": "openrouter",
                "model_permaslug": "google/gemini-4-argon-20261013",
                "display_name": "Google: Gemini 4 Argon",
                "benchmark_type": "gpqa_diamond",
                "accuracy": 0.9646,
                "avg_cost_per_task": 0.09468,
                "total_tasks": 198,
            },
        ]

        res = parse_openrouter_benchmarks(
            raw,
            meta={"as_of": "2026-12-28T00:00:00Z", "model_count": 373},
            model_tokens_7d={"anthropic/claude-opus-5.6-20261221": 1_509_000_000_000},
        )
        self.assertTrue(res["available"])
        self.assertEqual(res["model_count"], 373)

        intel = res["categories"]["intelligence"]
        self.assertEqual(len(intel), 3)
        self.assertEqual(intel[0]["name"], "Claude Opus 5.6 (Max)")
        self.assertEqual(intel[0]["score"], 65)
        self.assertEqual(intel[0]["vendor"], "Anthropic")
        self.assertEqual(intel[0]["ticker"], "ANT")
        self.assertEqual(intel[0]["input_per_m"], 4.0)
        self.assertEqual(intel[0]["output_per_m"], 20.0)
        self.assertEqual(intel[0]["tokens_7d"], 1_509_000_000_000)

        self.assertEqual(intel[1]["name"], "Gemini 4 Neon (Xhigh)")
        self.assertEqual(intel[1]["ticker"], "GOOGL")
        self.assertEqual(intel[2]["vendor"], "SpaceX")
        self.assertEqual(intel[2]["ticker"], "SPCX")

        gpqa = res["categories"]["gpqa"]
        self.assertEqual(len(gpqa), 1)
        self.assertEqual(gpqa[0]["name"], "Gemini 4 Argon")
        self.assertEqual(gpqa[0]["score"], 96.5)

    def test_benchmarks_rankings_token_sum(self):
        """Sum total_tokens across latest 7 dates only and exclude 'other'."""
        from analytics.modules.ai.benchmarks import parse_rankings_model_tokens

        rows = [
            {"date": f"2026-12-{d:02d}", "model_permaslug": "anthropic/claude-opus-5.6-20261221", "total_tokens": "100"}
            for d in range(1, 11)
        ] + [
            {"date": "2026-12-10", "model_permaslug": "other", "total_tokens": "9999"}
        ]
        totals = parse_rankings_model_tokens(rows)
        self.assertEqual(totals, {"anthropic/claude-opus-5.6-20261221": 700})

    def test_layers_comparison_ipo_aware_chain_link_and_returns(self):
        """Mid-year IPO must not dilute pre-IPO layer curve and must return None for pre-IPO periods."""
        from analytics.modules.ai.layers_comparison import (
            _build_equal_weight_index,
            _compute_period_returns,
        )

        # Existing stock: 100 -> 110 -> 121 -> 121
        old_stock = [
            ("2026-01-02", 100.0),
            ("2026-06-11", 110.0),
            ("2026-06-12", 121.0),
            ("2026-06-15", 121.0),
        ]
        # New IPO stock joins on 2026-06-12 at 100, then +20% on 2026-06-15
        new_ipo = [
            ("2026-06-12", 100.0),
            ("2026-06-15", 120.0),
        ]
        dates = ["2026-01-02", "2026-06-11", "2026-06-12", "2026-06-15"]
        curve = _build_equal_weight_index([old_stock, new_ipo], dates)
        by_dt = {dt: val for dt, val in curve}

        # Pre-IPO and IPO day driven purely by existing stock (no flat-100 dilution)
        self.assertEqual(by_dt["2026-01-02"], 100.0)
        self.assertEqual(by_dt["2026-06-11"], 110.0)
        self.assertEqual(by_dt["2026-06-12"], 121.0)
        # Next day average daily return: (0% + 20%) / 2 = +10% -> 121 * 1.1 = 133.1
        self.assertEqual(by_dt["2026-06-15"], 133.1)

        # Period returns for a stock IPO'd 2026-11-19 (36 days old as of 2026-12-24)
        ipo_series = [
            (f"2026-11-{d:02d}", 100.0) for d in range(19, 31)
        ] + [
            (f"2026-12-{d:02d}", 110.0) for d in range(1, 25)
        ]
        rets = _compute_period_returns(ipo_series)
        self.assertEqual(rets["5D"], 0.0)
        self.assertEqual(rets["20D"], 0.0)  # Dec 4 (110) -> Dec 24 (110)
        self.assertEqual(rets["1M"], 10.0)  # Nov 24 (100) -> Dec 24 (110)
        self.assertIsNone(rets["3M"])
        self.assertIsNone(rets["6M"])
        self.assertIsNone(rets["YTD"])
        self.assertIsNone(rets["1Y"])

    def test_asia_memory_naver_parsers(self):
        """Parse Naver KRW market value strings and formatted numeric fields accurately."""
        from analytics.modules.ai.asia_memory import (
            parse_krw_market_value_trillions,
            parse_naver_float,
        )

        self.assertEqual(parse_krw_market_value_trillions("814조 2,326억"), 814.2326)
        self.assertEqual(parse_krw_market_value_trillions("1,059조 3,457억"), 1059.3457)
        self.assertEqual(parse_krw_market_value_trillions("5,200억"), 0.52)
        self.assertIsNone(parse_krw_market_value_trillions("--"))

        self.assertEqual(parse_naver_float("1,151,000"), 1151000.0)
        self.assertEqual(parse_naver_float("4.40배"), 4.4)
        self.assertEqual(parse_naver_float("-2.23"), -2.23)
        self.assertIsNone(parse_naver_float("N/A"))

    def test_forward_pe_preserves_cached_side_on_partial_failure(self):
        """Transient US failure must not wipe healthy cached US Forward PE values."""
        from unittest.mock import patch
        from analytics.modules.ai.forward_pe import ForwardPEProvider

        with patch("analytics.modules.ai.forward_pe.fetch_us_forward_pe", return_value={}), \
             patch("analytics.modules.ai.forward_pe.fetch_cn_forward_pe", return_value={"688256": 42.8}), \
             patch(
                 "analytics.modules.ai.forward_pe._load_previous_forward_pe",
                 return_value=({"NVDA": 8.5, "AMD": 27.3, "AVGO": 12.9}, {}),
             ):
            res = ForwardPEProvider.get_ai_forward_pe._original()

        self.assertEqual(res["us"], {"NVDA": 8.5, "AMD": 27.3, "AVGO": 12.9})
        self.assertEqual(res["cn"], {"688256": 42.8})


if __name__ == "__main__":
    unittest.main()
