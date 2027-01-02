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
import time
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional
from zoneinfo import ZoneInfo

from ...core.cache import cached
from ...core.logger import logger
from ...core.utils import get_beijing_time

BEIJING_TZ = ZoneInfo("Asia/Shanghai")
BAIDU_CALENDAR_URL = "https://finance.pae.baidu.com/sapi/v1/financecalendar"
FF_THISWEEK_URL = "https://nfs.faireconomy.media/ff_calendar_thisweek.json"

_BAIDU_FAIL_STREAK = 0
_BAIDU_COOLDOWN_UNTIL = 0.0
_BAIDU_COOLDOWN_SECONDS = 1800
_BAIDU_FAIL_THRESHOLD = 2


def _reset_baidu_cooldown() -> None:
    """重置百度日历冷却状态（供测试使用）"""
    global _BAIDU_FAIL_STREAK, _BAIDU_COOLDOWN_UNTIL
    _BAIDU_FAIL_STREAK = 0
    _BAIDU_COOLDOWN_UNTIL = 0.0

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

# ForexFactory 常见核心宏观指标中英文映射（更具体的前缀放前面，避免被通用词抢先匹配）
TITLE_CN_KEYWORDS = (
    ("Non-Farm Employment Change", "美国非农就业人数变动"),
    ("Employment Change", "就业人数变动"),
    ("Unemployment Rate", "失业率"),
    ("Median CPI y/y", "中位数 CPI 年率"),
    ("Trimmed CPI y/y", "截尾均值 CPI 年率"),
    ("Core CPI m/m", "核心 CPI 月率"),
    ("Core CPI y/y", "核心 CPI 年率"),
    ("CPI m/m", "CPI 月率"),
    ("CPI y/y", "CPI 年率"),
    ("Core PPI m/m", "核心 PPI 月率"),
    ("Core PPI y/y", "核心 PPI 年率"),
    ("PPI m/m", "PPI 月率"),
    ("PPI y/y", "PPI 年率"),
    ("Core PCE Price Index m/m", "核心 PCE 物价指数月率"),
    ("Core PCE Price Index y/y", "核心 PCE 物价指数年率"),
    ("Federal Funds Rate", "美联储利率决议"),
    ("FOMC Statement", "美联储 FOMC 声明"),
    ("FOMC Press Conference", "美联储主席新闻发布会"),
    ("FOMC Economic Projections", "美联储 FOMC 经济预测 (SEP)"),
    ("FOMC Meeting Minutes", "美联储 FOMC 会议纪要"),
    ("Core Retail Sales m/m", "核心零售销售月率"),
    ("Retail Sales m/m", "零售销售月率"),
    ("Unemployment Claims", "初请失业金人数"),
    ("GDP q/q", "GDP 季率"),
    ("GDP y/y", "GDP 年率"),
    ("Flash Manufacturing PMI", "制造业 PMI 初值"),
    ("Flash Services PMI", "服务业 PMI 初值"),
    ("ISM Manufacturing PMI", "ISM 制造业 PMI"),
    ("ISM Services PMI", "ISM 非制造业 PMI"),
    ("MPC Official Bank Rate Votes", "央行利率决议投票比"),
    ("Official Bank Rate", "央行利率决议"),
    ("Monetary Policy Summary", "央行货币政策摘要"),
    ("Monetary Policy Statement", "央行货币政策声明"),
    ("ECB Press Conference", "欧洲央行新闻发布会"),
    ("BOJ Press Conference", "日本央行新闻发布会"),
    ("Official Cash Rate", "官方现金利率"),
    ("BOJ Policy Rate", "日本央行政策利率"),
    ("Main Refinancing Rate", "欧洲央行主要再融资利率"),
)

MAJOR_CN_KEYWORDS = (
    "CPI",
    "PPI",
    "GDP",
    "PMI",
    "LPR",
    "贷款市场报价利率",
    "社会融资",
    "社融",
    "M2",
    "社会消费品零售",
    "规模以上工业增加值",
    "贸易帐",
    "进出口",
)

CORE_EVENT_KEYWORDS = ("利率", "FOMC", "CPI", "非农", "PCE", "GDP")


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
            if cn.startswith(region) or cn.startswith(("欧洲央行", "日本央行")):
                return cn
            return f"{region}{cn}"
    return title


def _is_major_cn_event(title: str) -> bool:
    upper = str(title or "").upper()
    return any(kw.upper() in upper for kw in MAJOR_CN_KEYWORDS)


def _is_core_event(region: str, title: str) -> bool:
    return region in ("美国", "中国") or any(kw in str(title or "") for kw in CORE_EVENT_KEYWORDS)


def _is_fallback_major_event(item: Dict[str, Any]) -> bool:
    region = str(item.get("region") or "")
    title = str(item.get("title") or "")
    if region == "中国" and _is_major_cn_event(title):
        return True
    if int(item.get("importance") or 0) >= 3:
        return True
    if region in ("美国", "中国", "欧元区", "英国", "日本"):
        upper = title.upper()
        return any(kw in upper for kw in ("CPI", "PPI", "GDP", "PMI", "利率", "非农", "零售", "失业率", "PCE", "LPR", "FOMC"))
    return False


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
        if imp < 3:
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
            "title_en": title,
            "actual": _clean_val(raw.get("actual")),
            "forecast": _clean_val(raw.get("forecast")),
            "previous": _clean_val(raw.get("previous")),
            "importance": imp,
            "source": "forexfactory",
        })
    return items


def _normalize_calendar_title(title: str, region: str) -> str:
    text = (title or "").strip()
    if region and text.startswith(region):
        text = text[len(region):]
    text = re.sub(r"第[一二三四]季度|\d+月|Q[1-4]|季调后|生产法|未季调", "", text)
    text = re.sub(r"[()\（\）%\s\-_/·]+", "", text)
    return text.upper()


def _match_baidu_score(ff_title: str, bd_title: str, region: str) -> int:
    ff_norm = _normalize_calendar_title(ff_title, region)
    bd_norm = _normalize_calendar_title(bd_title, region)
    if not ff_norm or not bd_norm:
        return -1

    for pt in ("季率", "年率", "月率"):
        if pt in ff_norm:
            other_pts = [p for p in ("季率", "年率", "月率") if p != pt]
            if any(op in bd_norm for op in other_pts) and pt not in bd_norm:
                return -1

    score = 0
    keywords = (
        ("非农", 6), ("失业率", 6), ("初请", 6), ("PCE", 6),
        ("GDP", 5), ("CPI", 5), ("PPI", 5), ("PMI", 5),
        ("零售", 5), ("利率决议", 5), ("就业", 5), ("利率", 4),
        ("贸易", 4), ("耐用品", 4), ("通胀", 4), ("核心", 3),
        ("季率", 3), ("年率", 3), ("月率", 3), ("消费", 3), ("央行", 3),
    )
    for kw, w in keywords:
        if kw in ff_norm and kw in bd_norm:
            score += w

    overlap = len(set(ff_norm) & set(bd_norm))
    score += overlap
    return score if (score >= 4 and overlap >= 2) else -1


def _format_baidu_actual(raw_actual: str, bd_title: str, ref_val: Optional[str]) -> str:
    val = str(raw_actual or "").strip()
    if not val:
        return val
    ref = str(ref_val or "").strip()
    if ref.endswith("%") and not val.endswith("%"):
        return f"{val}%"
    if ref.upper().endswith("K") and "万人" in (bd_title or "") and re.fullmatch(r"[+-]?\d+(?:\.\d+)?", val):
        k_val = float(val) * 10.0
        k_str = f"{k_val:.1f}".rstrip("0").rstrip(".")
        return f"{k_str}K"
    return val


def _backfill_actuals_from_baidu(
    events_by_date: Dict[str, List[Dict[str, Any]]],
    baidu_by_date: Dict[str, List[Dict[str, Any]]],
) -> bool:
    """将百度日历已公布的 actual 值按 (date, time, region, 标题相似度) 回填到 ForexFactory 事件"""
    backfilled = False
    for d, events in events_by_date.items():
        bd_items = [x for x in baidu_by_date.get(d, []) if x.get("actual") is not None]
        if not bd_items:
            continue
        used_indices = set()
        for ev in events:
            if ev.get("actual") is not None:
                continue
            best_idx = None
            best_score = -1
            for idx, bd in enumerate(bd_items):
                if idx in used_indices:
                    continue
                if bd.get("region") != ev.get("region") or bd.get("time") != ev.get("time"):
                    continue
                sc = _match_baidu_score(ev.get("title", ""), bd.get("title", ""), ev.get("region", ""))
                if sc > best_score:
                    best_score = sc
                    best_idx = idx
            if best_idx is not None and best_score >= 4:
                used_indices.add(best_idx)
                matched = bd_items[best_idx]
                ev["actual"] = _format_baidu_actual(
                    matched["actual"],
                    matched.get("title", ""),
                    ev.get("forecast") or ev.get("previous"),
                )
                backfilled = True
    return backfilled


class EconomicCalendar:
    """全球宏观财经日历服务"""

    @staticmethod
    @cached(
        "market_us:economic_calendar_v7",
        ttl=600,
        stale_ttl=86400 * 3,
        sync_on_cold=True,
    )
    def get_calendar() -> Dict[str, Any]:
        now = get_beijing_time()
        today_str = now.strftime("%Y-%m-%d")
        tomorrow_str = (now + timedelta(days=1)).strftime("%Y-%m-%d")
        end_str = (now + timedelta(days=6)).strftime("%Y-%m-%d")

        events_by_date: Dict[str, List[Dict[str, Any]]] = {}
        seen_keys = set()
        sources_used: List[str] = []

        def _append_event(event: Dict[str, Any]) -> None:
            key = (event["date"], event["time"], event["region"], event["title"])
            if key in seen_keys:
                return
            seen_keys.add(key)
            events_by_date.setdefault(event["date"], []).append(event)

        # 1. 主源：ForexFactory 周度高重要度（3 星 High）宏观大事
        ff_items = _fetch_forexfactory_week()
        has_ff_upcoming = False
        for item in ff_items:
            if item["date"] < today_str:
                continue
            has_ff_upcoming = True
            _append_event({
                **item,
                "importance": 3,
                "is_core": _is_core_event(item["region"], item["title"]),
            })
        if has_ff_upcoming:
            sources_used.append("ForexFactory")

        # 2. 百度日历：正常情况下仅补充中国一线宏观指标；若 ForexFactory 无数据则作为重磅大事兜底
        #    增加 2 次连续失败 -> 30 分钟冷却退避，避免海外节点反复 10s 超时刷屏
        global _BAIDU_FAIL_STREAK, _BAIDU_COOLDOWN_UNTIL
        now_ts = time.time()
        if now_ts < _BAIDU_COOLDOWN_UNTIL:
            remaining = int(_BAIDU_COOLDOWN_UNTIL - now_ts)
            logger.debug(f"[Calendar] 百度日历处于冷却退避中（剩余 {remaining}s），跳过请求")
            baidu_by_date = {}
        else:
            try:
                baidu_by_date = _fetch_baidu_range(today_str, end_str)
                _BAIDU_FAIL_STREAK = 0
                _BAIDU_COOLDOWN_UNTIL = 0.0
            except Exception as exc:
                _BAIDU_FAIL_STREAK += 1
                if _BAIDU_FAIL_STREAK >= _BAIDU_FAIL_THRESHOLD:
                    _BAIDU_COOLDOWN_UNTIL = now_ts + _BAIDU_COOLDOWN_SECONDS
                    logger.warning(
                        f"[Calendar] 百度日历连续失败 {_BAIDU_FAIL_STREAK} 次，进入 {_BAIDU_COOLDOWN_SECONDS // 60} 分钟冷却 "
                        f"({today_str}~{end_str}): {exc}"
                    )
                else:
                    logger.warning(f"[Calendar] 百度日历区间拉取受限/跳过 ({today_str}~{end_str}): {exc}")
                baidu_by_date = {}

        baidu_used = False
        for d, day_items in baidu_by_date.items():
            if d < today_str:
                continue
            for raw_item in day_items:
                if has_ff_upcoming:
                    if raw_item.get("region") == "中国" and _is_major_cn_event(raw_item.get("title", "")):
                        _append_event({**raw_item, "importance": 3, "is_core": True})
                        baidu_used = True
                elif _is_fallback_major_event(raw_item):
                    _append_event({
                        **raw_item,
                        "importance": 3,
                        "is_core": _is_core_event(raw_item.get("region", ""), raw_item.get("title", "")),
                    })
                    baidu_used = True

        if _backfill_actuals_from_baidu(events_by_date, baidu_by_date):
            baidu_used = True

        if baidu_used:
            sources_used.append("百度财经日历")

        all_events: List[Dict[str, Any]] = []
        for d in sorted(events_by_date.keys()):
            day_list = sorted(
                events_by_date[d],
                key=lambda x: (x["time"], -int(bool(x.get("is_core"))), x["title"]),
            )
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
