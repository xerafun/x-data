"""
Unit tests for SAFE QDII approval quota parser and annual series builder
"""

import unittest
from pathlib import Path
from unittest.mock import patch

from analytics.modules.qdii_quota import (
    SAFE_QDII_PAGE_URL,
    build_annual_series,
    download_safe_pdf,
    extract_safe_pdf_url,
    parse_safe_qdii_pdf,
)

SAMPLE_TEXT = """
合格境内机构投资者（QDII）投资额度审批情况表
截至日期：2026年12月末 单位：亿美元
序号 机构名称 最新批准日期 累计批准额度
1 中国银行股份有限公司 2026.08.26 309.90
银行类合计 309.90
2 易方达基金管理有限公司 2026.08.26 1010.00
证券基金类合计 1010.00
3 中国平安保险（集团）股份有限公司 2026.08.26 420.03
保险类合计 420.03
4 华宝信托有限责任公司 2020.11.30 90.16
信托类合计 90.16
总    计 1830.09
"""


class _FakePage:
    def __init__(self, text: str):
        self._text = text

    def extract_text(self) -> str:
        return self._text


class _FakeReader:
    def __init__(self, text: str):
        self.pages = [_FakePage(text)]


class TestQDIIQuotaModule(unittest.TestCase):

    def test_extract_safe_pdf_url_whitelist(self):
        valid_html = '<a href="/safe/file/file/20261231/test123.pdf">表</a>'
        self.assertEqual(
            extract_safe_pdf_url(valid_html),
            "https://www.safe.gov.cn/safe/file/file/20261231/test123.pdf",
        )
        # Reject external host & non-PDF files
        evil_html = '<a href="https://evil.example.com/safe/file/a.pdf">evil</a>'
        self.assertIsNone(extract_safe_pdf_url(evil_html))
        non_pdf_html = '<a href="/safe/file/file/20261231/test123.exe">exe</a>'
        self.assertIsNone(extract_safe_pdf_url(non_pdf_html))

    def test_download_safe_pdf_rejects_non_whitelist(self):
        with self.assertRaises(ValueError):
            download_safe_pdf("https://evil.example.com/a.pdf")
        with self.assertRaises(ValueError):
            download_safe_pdf("http://www.safe.gov.cn/safe/file/a.pdf")

    def test_parse_safe_qdii_pdf_valid(self):
        with patch("analytics.modules.qdii_quota.PdfReader", return_value=_FakeReader(SAMPLE_TEXT)):
            parsed = parse_safe_qdii_pdf(b"%PDF-1.7 fake")
        self.assertEqual(parsed["as_of"], "2026-12")
        self.assertEqual(parsed["year"], 2026)
        self.assertEqual(parsed["month"], 12)
        self.assertEqual(parsed["total_usd_b"], 1830.09)
        self.assertEqual(parsed["institution_count"], 4)
        self.assertEqual(parsed["latest_approval_date"], "2026-08-26")
        self.assertEqual(parsed["major_batch_date"], "2026-08-26")
        cat_sum = round(sum(c["amount_usd_b"] for c in parsed["categories"]), 2)
        self.assertEqual(cat_sum, 1830.09)
        self.assertEqual(parsed["categories"][0]["key"], "securities")

    def test_parse_safe_qdii_pdf_rejects_mismatch_and_bounds(self):
        bad_sum_text = SAMPLE_TEXT.replace("1830.09", "1900.00")
        with patch("analytics.modules.qdii_quota.PdfReader", return_value=_FakeReader(bad_sum_text)):
            with self.assertRaises(ValueError):
                parse_safe_qdii_pdf(b"%PDF-1.7 fake")

        out_of_bounds = SAMPLE_TEXT.replace("1830.09", "500.00")
        with patch("analytics.modules.qdii_quota.PdfReader", return_value=_FakeReader(out_of_bounds)):
            with self.assertRaises(ValueError):
                parse_safe_qdii_pdf(b"%PDF-1.7 fake")

    def test_parse_real_safe_pdf_if_present(self):
        import os

        sample_path = os.environ.get("SAFE_QDII_SAMPLE_PDF", "")
        if not sample_path or not Path(sample_path).exists():
            self.skipTest("SAFE_QDII_SAMPLE_PDF not set")
        parsed = parse_safe_qdii_pdf(Path(sample_path).read_bytes())
        self.assertEqual(parsed["total_usd_b"], 1830.09)
        self.assertEqual(parsed["institution_count"], 195)
        self.assertEqual(parsed["latest_approval_date"], "2026-11-11")
        self.assertEqual(parsed["major_batch_date"], "2026-08-26")
        cat_sum = round(sum(c["amount_usd_b"] for c in parsed["categories"]), 2)
        self.assertEqual(cat_sum, 1830.09)

    def test_build_annual_series_baseline_and_future_year(self):
        series = build_annual_series(None)
        by_year = {item["year"]: item for item in series}
        self.assertEqual(by_year[2016]["net_add_usd_b"], 0.0)
        self.assertEqual(by_year[2021]["net_add_usd_b"], 408.2)
        self.assertEqual(by_year[2026]["net_add_usd_b"], 121.4)

        series_2027 = build_annual_series({"year": 2027, "as_of": "2027-03", "total_usd_b": 1950.09})
        self.assertEqual(series_2027[-1]["year"], 2027)
        self.assertEqual(series_2027[-1]["net_add_usd_b"], 120.0)
        self.assertEqual(SAFE_QDII_PAGE_URL, "https://www.safe.gov.cn/safe/2018/0425/16849.html")


if __name__ == "__main__":
    unittest.main()
