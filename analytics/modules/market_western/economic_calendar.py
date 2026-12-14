"""
全球宏观财经日历（类金十日历：今日已公布 + 未来一周重要宏观数据排期）

数据来源与防风控策略：
1. 主源：百度股市通财经日历（finance.pae.baidu.com/sapi/v1/financecalendar），
   通过单次区间请求（今天至未来 6 天）一次拉取整周全中文事件与公布值/预期/前值/星级，
   避免按天循环触发百度 HTTP 403 限流。
2. 兜底：ForexFactory 公开周度 JSON (nfs.faireconomy.media/ff_calendar_thisweek.json)，
   自动转换为北京时间 (UTC+8) 并做核心指标中文映射。
"""

import json
import math
import re
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional
from zoneinfo import ZoneInfo

from ...core.cache import cached
from ...core.logger import logger
from ...core.utils import get_beijing_time

BEIJING_TZ = ZoneInfo("Asia/Shanghai")
BAIDU_CALENDAR_URL = "https://finance.pae.baidu.com/sapi/v1/financecalendar"
FF_THISWEEK_URL = "https://nfs.faireconomy.media/ff_calendar_thisweek.json"

CURRENCY_REGION_MAP = {
    "USD": "美国",
    "CNY": "中国",
    "EUR": "欧元区",
    "JPY": "日本",
    "GBP": "英国",
    "AUD": "澳大利亚",
    "CAD": "加拿大",
    "CHF": "瑞士",
    "NZD": "新西兰",
}

IMPACT_MAP = {
    "High": 3,
    "Medium": 2,
    "Low": 1,
}

# ForexFactory 常见核心宏观指标中英文映射（用于英文兜底）
TITLE_CN_KEYWORDS = (
    ("Non-Farm Employment Change", "美国非农就业人数变动"),
    ("Unemployment Rate", "失业率"),
    ("Core CPI m/m", "核心 CPI 月率"),
    ("Core CPI y/y", "核心 CPI 年率"),
    ("CPI m/m", "CPI 月率"),
    ("CPI y/y", "CPI 年率"),
    ("Core PPI m/m", "核心 PPI 月率"),
    ("PPI m/m", "PPI 月率"),
    ("Core PCE Price Index m/m", "核心 PCE 物价指数月率"),
    ("Federal Funds Rate", "美联储利率决议"),
    ("FOMC Statement", "美联储 FOMC 声明"),
    ("FOMC Press Conference", "美联储主席新闻发布会"),
    ("FOMC Economic Projections", "美联储 FOMC 经济预测 (SEP)"),
    ("FOMC Meeting Minutes", "美联储 FOMC 会议纪要"),
    ("Retail Sales m/m", "零售销售月率"),
    ("Core Retail Sales m/m", "核心零售销售月率"),
    ("Unemployment Claims", "初请失业金人数"),
    ("GDP q/q", "GDP 季率"),
    ("Flash Manufacturing PMI", "制造业 PMI 初值"),
    ("Flash Services PMI", "服务业 PMI 初值"),
    ("ISM Manufacturing PMI", "ISM 制造业 PMI"),
    ("ISM Services PMI", "ISM 非制造业 PMI"),
    ("Monetary Policy Statement", "央行货币政策声明"),
    ("Official Cash Rate", "官方现金利率"),
    ("BOJ Policy Rate", "日本央行政策利率"),
    ("Main Refinancing Rate", "欧洲央行主要再融资利率"),
)


def _clean_val(val: Any) -> Optional[str]:
    if val is None:
        return None
    if isinstance(val, float) and (math.isnan(val) or math.isinf(val)):
        return None
    s = str(val).strip()
    if not s or s.lower() in ("nan", "none", "null", "--") or s in ("未公布", "待公布"):
        return None
    # 清理百度接口返回的冗余小数尾零，如 "51.500000" -> "51.5"
    if re.fullmatch(r"-?\d+\.\d+0+", s):
        s = s.rstrip("0").rstrip(".")
    return s


def _translate_ff_title(title: str, region: str) -> str:
    for eng, cn in TITLE_CN_KEYWORDS:
        if eng.lower() in title.lower():
            return f"{region}{cn}" if not cn.startswith(region) else cn
    return title


def _fetch_baidu_range(start_iso: str, end_iso: str) -> Dict[str, List[Dict[str, Any]]]:
    """单次区间请求拉取百度财经日历（start_iso ~ end_iso，格式 YYYY-MM-DD）"""
    from curl_cffi import requests as curl_requests
    import akshare.news.news_baidu as nb

    headers = {
        "accept": "application/vnd.finance-web.v1+json",
        "accept-language": "en,zh-CN;q=0.9,zh;q=0.8",
        "origin": "https://finance.baidu.com",
        "referer": "https://finance.baidu.com/",
        "user-agent": (
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
            "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36"
        ),
    }
    headers["cookie"] = nb._get_baidu_cookie(headers.copy())

    resp = curl_requests.get(
        url=BAIDU_CALENDAR_URL,
        params={
            "start_date": start_iso,
            "end_date": end_iso,
            "pn": "0",
            "rn": "100",
            "cate": "economic_data",
            "finClientType": "pc",
        },
        headers=headers,
        impersonate="chrome110",
        timeout=12,
    )
    resp.raise_for_status()
    payload = resp.json()

    calendar_info = (payload.get("Result") or {}).get("calendarInfo") or []
    by_date: Dict[str, List[Dict[str, Any]]] = {}

    for day_block in calendar_info:
        if not isinstance(day_block, dict):
            continue
        fallback_date = _clean_val(day_block.get("date"))
        raw_list = day_block.get("list") or []
        for raw in raw_list:
            if not isinstance(raw, dict):
                continue
            try:
                imp = int(raw.get("star") or 1)
            except (TypeError, ValueError):
                imp = 1
            if imp < 2:
                continue

            title = _clean_val(raw.get("title"))
            date_iso = _clean_val(raw.get("date")) or fallback_date
            if not title or not date_iso:
                continue

            time_str = _clean_val(raw.get("time")) or "--:--"
            region = _clean_val(raw.get("region")) or "全球"

            by_date.setdefault(date_iso, []).append({
                "date": date_iso,
                "time": time_str[:5],
                "region": region,
                "title": title,
                "actual": _clean_val(raw.get("pubVal")),
                "forecast": _clean_val(raw.get("indicateVal")),
                "previous": _clean_val(raw.get("formerVal")),
                "importance": min(3, max(1, imp)),
                "source": "baidu",
            })

    return by_date


def _fetch_forexfactory_week() -> List[Dict[str, Any]]:
    """拉取 ForexFactory 本周公开日历并转换到北京时间 (UTC+8)"""
    try:
        from curl_cffi import requests as curl_requests

        resp = curl_requests.get(FF_THISWEEK_URL, impersonate="chrome120", timeout=10)
        if resp.status_code != 200 or not resp.text:
            logger.warning(f"[Calendar] ForexFactory HTTP {resp.status_code}")
            return []
        payload = json.loads(resp.text)
        if not isinstance(payload, list):
            return []
    except Exception as exc:
        logger.warning(f"[Calendar] ForexFactory 请求失败: {exc}")
        return []

    items: List[Dict[str, Any]] = []
    for raw in payload:
        if not isinstance(raw, dict):
            continue
        imp = IMPACT_MAP.get(str(raw.get("impact", "")), 1)
        if imp < 2:
            continue

        dt_str = _clean_val(raw.get("date"))
        title = _clean_val(raw.get("title"))
        if not dt_str or not title:
            continue

        try:
            dt = datetime.fromisoformat(dt_str).astimezone(BEIJING_TZ)
        except ValueError:
            continue

        ccy = str(raw.get("country") or "").upper()
        region = CURRENCY_REGION_MAP.get(ccy, ccy or "全球")
        items.append({
            "date": dt.strftime("%Y-%m-%d"),
            "time": dt.strftime("%H:%M"),
            "region": region,
            "title": _translate_ff_title(title, region),
            "actual": _clean_val(raw.get("actual")),
            "forecast": _clean_val(raw.get("forecast")),
            "previous": _clean_val(raw.get("previous")),
            "importance": imp,
            "source": "forexfactory",
        })
    return items


class EconomicCalendar:
    """全球宏观财经日历服务"""

    @staticmethod
    @cached(
        "market_us:economic_calendar_v4",
        ttl=1800,
        stale_ttl=86400 * 3,
        sync_on_cold=True,
    )
    def get_calendar() -> Dict[str, Any]:
        now = get_beijing_time()
        today_str = now.strftime("%Y-%m-%d")
        tomorrow_str = (now + timedelta(days=1)).strftime("%Y-%m-%d")
        end_str = (now + timedelta(days=6)).strftime("%Y-%m-%d")

        events_by_date: Dict[str, List[Dict[str, Any]]] = {}
        sources_used: List[str] = []

        # 1. 主源：单次区间请求拉取百度财经日历（今天至未来 6 天，杜绝循环请求触发 403）
        try:
            baidu_by_date = _fetch_baidu_range(today_str, end_str)
            if baidu_by_date:
                events_by_date.update(baidu_by_date)
                sources_used.append("百度财经日历")
        except Exception as exc:
            logger.warning(f"[Calendar] 百度日历区间拉取受限/跳过 ({today_str}~{end_str}): {exc}")

        # 2. 兜底：ForexFactory 周度 JSON 补齐缺失日期（保留同日多条事件，不重复覆盖百度已有日期）
        baidu_dates = set(events_by_date.keys())
        ff_items = _fetch_forexfactory_week()
        if ff_items:
            for item in ff_items:
                d = item["date"]
                if d < today_str:
                    continue
                if d not in baidu_dates:
                    events_by_date.setdefault(d, []).append(item)
            if any(items[0]["source"] == "forexfactory" for items in events_by_date.values() if items):
                sources_used.append("ForexFactory")

        all_events: List[Dict[str, Any]] = []
        for d in sorted(events_by_date.keys()):
            day_list = sorted(events_by_date[d], key=lambda x: (-x["importance"], x["time"]))
            all_events.extend(day_list)

        if not all_events:
            return {"error": "暂未获取到宏观财经日历数据"}

        return {
            "today_date": today_str,
            "tomorrow_date": tomorrow_str,
            "events": all_events,
            "total": len(all_events),
            "sources": sources_used,
            "updated_at": now.strftime("%Y-%m-%d %H:%M:%S"),
        }
