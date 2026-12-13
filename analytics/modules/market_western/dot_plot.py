"""
美联储利率预测点阵图（FOMC Summary of Economic Projections - Figure 2）

数据来源：
- 美联储官网 FOMC 日历自动发现最新两期经济预测材料页面（fomcprojtablYYYYMMDD.htm），
  解析 Figure 2 表格中各年份及长期中性利率（Longer run）的委员分布点数，
  并计算各期中位数路径与上次议息会议中位数对比。
"""

import html as html_mod
import re
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Dict, List, Optional, Tuple

from ...core.cache import cached
from ...core.logger import logger
from ...core.utils import get_beijing_time

FOMC_CALENDARS_URL = "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm"
FED_SEP_BASE_URL = "https://www.federalreserve.gov/monetarypolicy/"


def _format_yyyymmdd(raw: str) -> str:
    return f"{raw[:4]}-{raw[4:6]}-{raw[6:8]}"


def _fetch_url(url: str, timeout: int = 10) -> Optional[str]:
    try:
        from curl_cffi import requests as curl_requests

        resp = curl_requests.get(url, impersonate="chrome120", timeout=timeout)
        if resp.status_code == 200 and resp.text:
            return resp.text
        logger.warning(f"[DotPlot] HTTP {resp.status_code}: {url}")
    except Exception as exc:
        logger.warning(f"[DotPlot] 请求失败 {url}: {exc}")
    return None


def _discover_sep_pages(calendars_html: str) -> List[Tuple[str, str]]:
    """从 FOMC 日历页提取按日期降序排列的 SEP 预测页 (YYYY-MM-DD, url)"""
    dates = sorted(set(re.findall(r"fomcprojtabl(\d{8})\.htm", calendars_html)), reverse=True)
    return [(_format_yyyymmdd(d), f"{FED_SEP_BASE_URL}fomcprojtabl{d}.htm") for d in dates]


def _strip_tags(fragment: str) -> str:
    return re.sub(r"\s+", " ", html_mod.unescape(re.sub(r"<[^>]+>", "", fragment))).strip()


def _calc_median(values: List[float]) -> Optional[float]:
    if not values:
        return None
    s = sorted(values)
    n = len(s)
    mid = n // 2
    if n % 2 == 1:
        return round(s[mid], 4)
    return round((s[mid - 1] + s[mid]) / 2.0, 4)


def _parse_dot_plot_html(html_text: str, meeting_date: str) -> Optional[Dict[str, Any]]:
    """解析 SEP 页面中 Figure 2 点阵图分布表"""
    fig_match = re.search(r"Figure 2\..*?<table[^>]*>(.*?)</table>", html_text, re.S | re.I)
    if not fig_match:
        return None

    table_html = fig_match.group(1)
    thead_match = re.search(r"<thead>(.*?)</thead>", table_html, re.S | re.I)
    tbody_match = re.search(r"<tbody>(.*?)</tbody>", table_html, re.S | re.I)
    if not thead_match or not tbody_match:
        return None

    headers = [_strip_tags(th) for th in re.findall(r"<th[^>]*>(.*?)</th>", thead_match.group(1), re.S | re.I)]
    if len(headers) < 2:
        return None

    columns = headers[1:]
    points_by_col: Dict[str, List[float]] = {col: [] for col in columns}
    dots: List[Dict[str, Any]] = []

    for tr in re.findall(r"<tr>(.*?)</tr>", tbody_match.group(1), re.S | re.I):
        rate_match = re.search(r"<th[^>]*>(.*?)</th>", tr, re.S | re.I)
        if not rate_match:
            continue
        try:
            rate_val = float(_strip_tags(rate_match.group(1)))
        except ValueError:
            continue

        tds = re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S | re.I)
        for idx, td in enumerate(tds):
            if idx >= len(columns):
                break
            cell_text = _strip_tags(td)
            if cell_text.isdigit():
                count = int(cell_text)
                if count > 0:
                    col = columns[idx]
                    points_by_col[col].extend([rate_val] * count)
                    dots.append({"year": col, "rate": rate_val, "count": count})

    if not dots:
        return None

    medians: Dict[str, Optional[float]] = {}
    ranges: Dict[str, Dict[str, Any]] = {}
    for col in columns:
        vals = sorted(points_by_col[col])
        medians[col] = _calc_median(vals)
        ranges[col] = {
            "min": vals[0] if vals else None,
            "max": vals[-1] if vals else None,
            "participants": len(vals),
        }

    return {
        "meeting_date": meeting_date,
        "columns": columns,
        "dots": dots,
        "medians": medians,
        "ranges": ranges,
    }


class DotPlot:
    """美联储 FOMC 点阵图服务"""

    @staticmethod
    @cached(
        "market_us:dot_plot_v1",
        ttl=43200,
        stale_ttl=86400 * 7,
        sync_on_cold=True,
    )
    def get_dot_plot() -> Dict[str, Any]:
        calendars_html = _fetch_url(FOMC_CALENDARS_URL, timeout=10)
        if not calendars_html:
            return {"error": "无法连接美联储官网获取 SEP 日历"}

        pages = _discover_sep_pages(calendars_html)
        if not pages:
            return {"error": "未在美联储日历中发现 SEP 点阵图数据"}

        latest_date, latest_url = pages[0]
        prev_date, prev_url = pages[1] if len(pages) > 1 else (None, None)

        with ThreadPoolExecutor(max_workers=2, thread_name_prefix="dot-plot") as pool:
            latest_future = pool.submit(_fetch_url, latest_url, 10)
            prev_future = pool.submit(_fetch_url, prev_url, 10) if prev_url else None

            latest_html = latest_future.result()
            prev_html = prev_future.result() if prev_future else None

        if not latest_html:
            return {"error": f"无法拉取最新 FOMC 点阵图页面 ({latest_date})"}

        parsed = _parse_dot_plot_html(latest_html, latest_date)
        if not parsed:
            return {"error": f"无法解析 FOMC 点阵图表格 ({latest_date})"}

        prev_parsed = _parse_dot_plot_html(prev_html, prev_date) if (prev_html and prev_date) else None

        return {
            "meeting_date": parsed["meeting_date"],
            "previous_meeting_date": prev_parsed["meeting_date"] if prev_parsed else None,
            "columns": parsed["columns"],
            "dots": parsed["dots"],
            "medians": parsed["medians"],
            "previous_medians": prev_parsed["medians"] if prev_parsed else {},
            "ranges": parsed["ranges"],
            "source": "Federal Reserve · FOMC SEP (Figure 2)",
            "source_url": latest_url,
            "updated_at": get_beijing_time().strftime("%Y-%m-%d %H:%M:%S"),
        }
