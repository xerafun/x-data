"""
全球宏观财经日历（类金十日历：今日已公布 + 未来重要宏观数据排期）

数据来源与防风控策略：
1. 主源：AKShare 百度财经日历 (ak.news_economic_baidu)，全中文事件与公布值/预期/前值/星级。
   为避免连续高频请求触发百度 403 限流，仅按日错峰抓取（今天 + 未来 2 天，请求间隔 2.5s），并配合 30 分钟缓存。
2. 兜底/周度扩展：ForexFactory 公开周度 JSON (nfs.faireconomy.media/ff_calendar_thisweek.json)，
   单次请求即可获取整周（周日至周六）全球中高重要度宏观日程，自动转换为北京时间 (UTC+8) 并做核心指标中文映射。
"""

import json
import math
import time
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional
from zoneinfo import ZoneInfo

from ...core.cache import cached
from ...core.logger import logger
from ...core.utils import akshare_call_with_retry, get_beijing_time

BEIJING_TZ = ZoneInfo("Asia/Shanghai")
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

# ForexFactory 常见核心宏观指标中英文映射（用于英文兜底/周度扩展）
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
    if not s or s.lower() in ("nan", "none", "null", "--"):
        return None
    return s


def _translate_ff_title(title: str, region: str) -> str:
    for eng, cn in TITLE_CN_KEYWORDS:
        if eng.lower() in title.lower():
            return f"{region}{cn}" if not cn.startswith(region) else cn
    return title


def _fetch_baidu_day(date_str_compact: str) -> List[Dict[str, Any]]:
    """拉取单日百度财经日历（date_str_compact 格式 YYYYMMDD）"""
    import akshare as ak

    df = akshare_call_with_retry(
        ak.news_economic_baidu,
        date=date_str_compact,
        max_retries=1,
        base_delay=1.0,
    )
    if df is None or df.empty:
        return []

    items: List[Dict[str, Any]] = []
    for _, row in df.iterrows():
        imp_raw = row.get("重要性", 1)
        try:
            imp = int(imp_raw)
        except (TypeError, ValueError):
            imp = 1
        if imp < 2:
            continue

        title = _clean_val(row.get("事件"))
        if not title:
            continue

        raw_date = row.get("日期")
        date_iso = str(raw_date)[:10] if raw_date is not None else f"{date_str_compact[:4]}-{date_str_compact[4:6]}-{date_str_compact[6:8]}"
        time_str = _clean_val(row.get("时间")) or "--:--"
        region = _clean_val(row.get("地区")) or "全球"

        items.append({
            "date": date_iso,
            "time": time_str[:5],
            "region": region,
            "title": title,
            "actual": _clean_val(row.get("公布")),
            "forecast": _clean_val(row.get("预期")),
            "previous": _clean_val(row.get("前值")),
            "importance": min(3, max(1, imp)),
            "source": "baidu",
        })
    return items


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
        "market_us:economic_calendar_v2",
        ttl=1800,
        stale_ttl=86400 * 3,
        sync_on_cold=True,
    )
    def get_calendar() -> Dict[str, Any]:
        now = get_beijing_time()
        today_str = now.strftime("%Y-%m-%d")
        tomorrow_str = (now + timedelta(days=1)).strftime("%Y-%m-%d")

        events_by_date: Dict[str, List[Dict[str, Any]]] = {}
        sources_used: List[str] = []

        # 1. 错峰拉取百度财经日历（今天 + 未来 2 天，每次间隔 2.5s 防止 403）
        baidu_days_ok = 0
        for offset in range(3):
            target_dt = now + timedelta(days=offset)
            compact = target_dt.strftime("%Y%m%d")
            iso_day = target_dt.strftime("%Y-%m-%d")
            try:
                if offset > 0:
                    time.sleep(2.5)
                day_items = _fetch_baidu_day(compact)
                if day_items:
                    events_by_date[iso_day] = day_items
                    baidu_days_ok += 1
            except Exception as exc:
                logger.warning(f"[Calendar] 百度日历 {iso_day} 拉取受限/跳过: {exc}")
                # 若触发 403 立即停止继续请求百度，交由 ForexFactory 兜底
                break

        if baidu_days_ok > 0:
            sources_used.append("百度财经日历")

        # 2. 拉取 ForexFactory 本周 JSON 补齐周内其余日期或兜底
        ff_items = _fetch_forexfactory_week()
        if ff_items:
            sources_used.append("ForexFactory")
            for item in ff_items:
                d = item["date"]
                if d < today_str:
                    continue
                if d not in events_by_date:
                    events_by_date.setdefault(d, []).append(item)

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
