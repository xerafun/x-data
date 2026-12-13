"""FOMC 点阵图解析与接口单元测试"""

from unittest.mock import patch

from analytics.modules.market_western.dot_plot import (
    DotPlot,
    _calc_median,
    _discover_sep_pages,
    _parse_dot_plot_html,
)

SAMPLE_CALENDAR_HTML = """
<a href="/monetarypolicy/fomcprojtabl20260916.htm">SEP Sep</a>
<a href="/monetarypolicy/fomcprojtabl20261209.htm">SEP Dec</a>
<a href="/monetarypolicy/fomcprojtabl20261209.pdf">PDF</a>
"""

SAMPLE_SEP_HTML = """
<h4>Figure 2. FOMC participants' assessments of appropriate monetary policy: Midpoint of target range or target level for the federal funds rate</h4>
<table>
  <thead>
    <tr>
      <th>Midpoint of target range or target level (Percent)</th>
      <th>2026</th>
      <th>2027</th>
      <th>Longer run</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <th>4.875</th>
      <td>&nbsp;</td>
      <td>3</td>
      <td>&nbsp;</td>
    </tr>
    <tr>
      <th>4.625</th>
      <td>&nbsp;</td>
      <td>2</td>
      <td>&nbsp;</td>
    </tr>
    <tr>
      <th>4.125</th>
      <td>5</td>
      <td>&nbsp;</td>
      <td>1</td>
    </tr>
    <tr>
      <th>3.375</th>
      <td>&nbsp;</td>
      <td>&nbsp;</td>
      <td>3</td>
    </tr>
  </tbody>
</table>
"""


def test_discover_sep_pages_sorted_desc():
    pages = _discover_sep_pages(SAMPLE_CALENDAR_HTML)
    assert pages == [
        ("2026-12-09", "https://www.federalreserve.gov/monetarypolicy/fomcprojtabl20261209.htm"),
        ("2026-09-16", "https://www.federalreserve.gov/monetarypolicy/fomcprojtabl20260916.htm"),
    ]


def test_calc_median_odd_and_even():
    assert _calc_median([4.125, 4.625, 4.875]) == 4.625
    assert _calc_median([3.25, 3.5]) == 3.375
    assert _calc_median([]) is None


def test_parse_dot_plot_html():
    parsed = _parse_dot_plot_html(SAMPLE_SEP_HTML, "2026-12-09")
    assert parsed is not None
    assert parsed["columns"] == ["2026", "2027", "Longer run"]
    assert parsed["medians"]["2026"] == 4.125
    assert parsed["medians"]["2027"] == 4.875
    assert parsed["medians"]["Longer run"] == 3.375
    assert parsed["ranges"]["2027"] == {"min": 4.625, "max": 4.875, "participants": 5}
    assert {"year": "2026", "rate": 4.125, "count": 5} in parsed["dots"]


def test_get_dot_plot_aggregates_latest_and_previous():
    def fake_fetch(url, timeout=10):
        if "fomccalendars" in url:
            return SAMPLE_CALENDAR_HTML
        if "20261209" in url:
            return SAMPLE_SEP_HTML
        if "20260916" in url:
            return SAMPLE_SEP_HTML.replace("<td>3</td>\n      <td>&nbsp;</td>", "<td>1</td>\n      <td>&nbsp;</td>")
        return None

    with patch("analytics.modules.market_western.dot_plot._fetch_url", side_effect=fake_fetch):
        res = DotPlot.get_dot_plot.__wrapped__()

    assert res["meeting_date"] == "2026-12-09"
    assert res["previous_meeting_date"] == "2026-09-16"
    assert res["medians"]["2027"] == 4.875
    assert res["previous_medians"]["2027"] == 4.625
    assert "Figure 2" in res["source"]
