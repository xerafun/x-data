import unittest
from datetime import date, timedelta
from unittest.mock import MagicMock, patch


class TestKRXValuationResilience(unittest.TestCase):
    def _build_prior_history(self, count: int = 250):
        start = date(2026, 1, 1)
        return {
            (start + timedelta(days=i)).strftime("%Y-%m-%d"): (7.0 + (i % 5) * 0.1, 2500.0 + i)
            for i in range(count)
        }

    def test_krx_incremental_merge_uses_single_window(self):
        from analytics.modules import index_valuation

        prior = self._build_prior_history(250)
        new_day = (date(2026, 1, 1) + timedelta(days=251)).strftime("%Y-%m-%d")
        fake_resp = MagicMock()
        fake_resp.raise_for_status.return_value = None
        fake_resp.json.return_value = {
            "output": [
                {
                    "TRD_DD": new_day.replace("-", "/"),
                    "CLSPRC_IDX": "2,800.50",
                    "WT_PER": "8.12",
                }
            ]
        }

        index_valuation._KRX_COOLDOWN_UNTIL = 0.0
        with patch.object(index_valuation, "_load_previous_krx_history", return_value=dict(prior)), \
             patch("curl_cffi.requests.post", return_value=fake_resp) as mock_post:
            pe_series, price_series = index_valuation._fetch_krx_index_valuation(
                ind_tp="1", ind_tp2="001", years=10, index_code="KOSPI"
            )

        self.assertEqual(mock_post.call_count, 1)
        self.assertEqual(pe_series[-1], [new_day, 8.12])
        self.assertEqual(price_series[-1], [new_day, 2800.5])
        self.assertEqual(len(pe_series), 251)

    def test_krx_timeout_falls_back_to_snapshot_and_sets_cooldown(self):
        from analytics.modules import index_valuation

        prior = self._build_prior_history(250)
        index_valuation._KRX_COOLDOWN_UNTIL = 0.0
        with patch.object(index_valuation, "_load_previous_krx_history", return_value=dict(prior)), \
             patch("curl_cffi.requests.post", side_effect=TimeoutError("curl (28) timeout")) as mock_post:
            pe1, price1 = index_valuation._fetch_krx_index_valuation(
                ind_tp="1", ind_tp2="001", years=10, index_code="KOSPI"
            )
            pe2, price2 = index_valuation._fetch_krx_index_valuation(
                ind_tp="1", ind_tp2="001", years=10, index_code="KOSPI"
            )

        self.assertEqual(mock_post.call_count, 1)
        self.assertEqual(len(pe1), 250)
        self.assertEqual(pe1, pe2)
        self.assertEqual(price1, price2)
        self.assertGreater(index_valuation._KRX_COOLDOWN_UNTIL, 0.0)
        index_valuation._KRX_COOLDOWN_UNTIL = 0.0


if __name__ == "__main__":
    unittest.main()
