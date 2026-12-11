"""
中国国有大行人民币存款挂牌利率

主源：中国银行官网《人民币存款利率表》最新公告页（国有大行活期及整存整取挂牌利率同步）。
兜底：最近一次经核验的国有大行（2025-05-20 起执行）挂牌利率表。
"""

import html
import re
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urljoin

from ...core.cache import cached
from ...core.logger import logger
from ...core.utils import get_beijing_time

BOC_DEPOSIT_INDEX_URL = "https://www.boc.cn/fimarkets/lilv/fd31/index.html"

# 2025-05-20 起五大行同步下调后的普通存款挂牌利率（官网暂不可达时短时兜底）
FALLBACK_EFFECTIVE_DATE = "2025-05-20"
FALLBACK_LISTED_RATES = [
    {"tenor": "活期", "rate": 0.05, "effective_date": FALLBACK_EFFECTIVE_DATE},
    {"tenor": "3个月", "rate": 0.65, "effective_date": FALLBACK_EFFECTIVE_DATE},
    {"tenor": "6个月", "rate": 0.85, "effective_date": FALLBACK_EFFECTIVE_DATE},
    {"tenor": "1年", "rate": 0.95, "effective_date": FALLBACK_EFFECTIVE_DATE},
    {"tenor": "2年", "rate": 1.05, "effective_date": FALLBACK_EFFECTIVE_DATE},
    {"tenor": "3年", "rate": 1.25, "effective_date": FALLBACK_EFFECTIVE_DATE},
]
DEPOSIT_BENCHMARK_RATES = FALLBACK_LISTED_RATES  # 兼容旧引用

_TENOR_ORDER = ("活期", "3个月", "6个月", "1年", "2年", "3年")
_TENOR_ALIAS = {
    "三个月": "3个月",
    "半年": "6个月",
    "一年": "1年",
    "二年": "2年",
    "三年": "3年",
}


def _extract_latest_boc_link(index_html: str) -> Optional[Tuple[str, str]]:
    """从中国银行利率列表页提取最新一期人民币存款利率表链接与生效日期"""
    matches = re.findall(
        r'href=["\']([^"\']*t\d{8}_\d+\.html)["\'][^>]*>[^<]*?(\d{4}-\d{2}-\d{2})',
        index_html,
        re.IGNORECASE,
    )
    if not matches:
        return None
    matches.sort(key=lambda pair: pair[1], reverse=True)
    href, effective_date = matches[0]
    return urljoin(BOC_DEPOSIT_INDEX_URL, href), effective_date


def _parse_boc_deposit_page(page_html: str, effective_date: str) -> Optional[List[Dict[str, Any]]]:
    """解析中国银行人民币存款利率表中的活期与整存整取档位，忽略零存整取等子项"""
    raw_tokens = re.sub(r"<[^>]+>", "\n", page_html)
    tokens: List[str] = []
    for raw in raw_tokens.splitlines():
        cleaned = re.sub(r"\s+", " ", html.unescape(raw)).replace("\xa0", "").strip()
        if cleaned:
            tokens.append(cleaned)

    parsed: Dict[str, float] = {}
    in_time_deposit = False
    for idx, tok in enumerate(tokens):
        # 仅解析“一、城乡居民及单位存款”下的活期与“1.整存整取”，遇到“2.零存整取”或“二、协定存款”即停止
        if "零存整取" in tok or "协定存款" in tok or "通知存款" in tok:
            break

        if "活期" in tok and "活期" not in parsed:
            for nxt in tokens[idx + 1 : idx + 3]:
                if re.fullmatch(r"\d+(?:\.\d+)?", nxt):
                    val = round(float(nxt), 2)
                    if 0 < val < 20:
                        parsed["活期"] = val
                    break
            continue

        if "整存整取" in tok:
            in_time_deposit = True
            continue

        if in_time_deposit and tok in _TENOR_ALIAS:
            tenor = _TENOR_ALIAS[tok]
            if idx + 1 < len(tokens) and re.fullmatch(r"\d+(?:\.\d+)?", tokens[idx + 1]):
                val = round(float(tokens[idx + 1]), 2)
                if 0 < val < 20:
                    parsed[tenor] = val

    if not all(tenor in parsed for tenor in _TENOR_ORDER):
        return None

    return [
        {"tenor": tenor, "rate": parsed[tenor], "effective_date": effective_date}
        for tenor in _TENOR_ORDER
    ]


def _fetch_boc_deposit_rates() -> Optional[Dict[str, Any]]:
    """从中国银行官网拉取最新人民币存款挂牌利率"""
    try:
        from curl_cffi import requests as curl_requests

        index_resp = curl_requests.get(BOC_DEPOSIT_INDEX_URL, impersonate="chrome120", timeout=8)
        if index_resp.status_code != 200 or not index_resp.content:
            return None
        index_html = index_resp.content.decode("utf-8", errors="ignore")

        latest = _extract_latest_boc_link(index_html)
        if not latest:
            return None
        page_url, effective_date = latest

        page_resp = curl_requests.get(page_url, impersonate="chrome120", timeout=8)
        if page_resp.status_code != 200 or not page_resp.content:
            return None
        page_html = page_resp.content.decode("utf-8", errors="ignore")

        items = _parse_boc_deposit_page(page_html, effective_date)
        if not items:
            return None

        return {
            "items": items,
            "effective_date": effective_date,
            "source": "中国银行官网",
            "is_fallback": False,
        }
    except Exception as e:
        logger.debug(f"[DepositRates] 中国银行官网挂牌利率拉取跳过: {e}")
        return None


class DepositRates:
    """中国国有大行人民币存款挂牌利率"""

    @staticmethod
    @cached(
        "market_cn:deposit_rates_v3",
        ttl=86400,
        stale_ttl=86400 * 7,
        sync_on_cold=True,
    )
    def get_cn_deposit_rates() -> Dict[str, Any]:
        """返回国有大行最新人民币存款挂牌利率及生效日期"""
        live = _fetch_boc_deposit_rates()
        now_str = get_beijing_time().strftime("%Y-%m-%d %H:%M:%S")
        if live:
            return {
                **live,
                "note": "中/工/农/建/交普通存款挂牌利率统一口径（来源：中国银行官网）；大额存单或分支行执行利率可能略高。",
                "update_time": now_str,
            }

        return {
            "items": [dict(item) for item in FALLBACK_LISTED_RATES],
            "effective_date": FALLBACK_EFFECTIVE_DATE,
            "source": "中国银行公告（离线兜底）",
            "is_fallback": True,
            "_cache_ttl": 300,
            "note": "中/工/农/建/交普通存款挂牌利率统一口径（大额存单或分支行执行利率可能略高）。",
            "update_time": now_str,
        }
