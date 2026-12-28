"""
亚洲存储巨头（SK海力士 / 三星电子 / 铠侠）免费免 Key 行情与日线数据提供者

数据来源：
- 韩国 KRX（000660.KS / 005930.KS）：Naver Stock 公开接口
- 日本 TSE（285A.T）：Naver World Stock 公开接口
- 市值统一通过 FXRates 提供的最新 USD/KRW 汇率换算为亿美元（与腾讯美股 market_cap 量纲对齐）。
"""

import re
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional, Tuple

import requests

from ...core.logger import logger

NAVER_HEADERS = {
    "User-Agent": "Mozilla/5.0",
    "Accept-Encoding": "gzip, deflate",
}

KR_MEMORY_SPECS: List[Tuple[str, str, str]] = [
    ("000660", "000660.KS", "SK海力士"),
    ("005930", "005930.KS", "三星电子"),
]

JP_MEMORY_SPECS: List[Tuple[str, str, str]] = [
    ("285A.T", "285A.T", "铠侠"),
]

DEFAULT_USD_KRW = 1380.0


def parse_naver_float(raw: Any) -> Optional[float]:
    """Parse numeric values from Naver formatted strings like '1,151,000', '4.40배', '-2.23'."""
    if raw is None:
        return None
    if isinstance(raw, (int, float)) and not isinstance(raw, bool):
        return float(raw)
    text = str(raw).strip()
    if not text or text in ("--", "-", "N/A"):
        return None
    cleaned = re.sub(r"[,배원엔%¥₩\s]", "", text)
    if not cleaned:
        return None
    try:
        return float(cleaned)
    except ValueError:
        return None


def parse_krw_market_value_trillions(raw: Any) -> Optional[float]:
    """Parse Korean market cap strings like '814조 2,326억' -> 814.2326 (trillion KRW)."""
    if raw is None:
        return None
    text = str(raw).replace(",", "").strip()
    if not text:
        return None
    jo_match = re.search(r"(\d+(?:\.\d+)?)\s*조", text)
    eok_match = re.search(r"(\d+(?:\.\d+)?)\s*억", text)
    if not jo_match and not eok_match:
        return None
    total_trillions = 0.0
    if jo_match:
        total_trillions += float(jo_match.group(1))
    if eok_match:
        total_trillions += float(eok_match.group(1)) / 10000.0
    return round(total_trillions, 4) if total_trillions > 0 else None


def _get_usd_krw_rate() -> float:
    """Read live USD/KRW rate from FXRates module, falling back to DEFAULT_USD_KRW."""
    try:
        from ..market_western.fx_rates import FXRates

        res = FXRates.get_fx_rates()
        payload = res.get("data") if isinstance(res, dict) and isinstance(res.get("data"), dict) else res
        if isinstance(payload, dict):
            rates = payload.get("rates") or payload.get("items") or []
            if isinstance(rates, list):
                for item in rates:
                    if not isinstance(item, dict):
                        continue
                    pair = str(item.get("pair") or item.get("code") or item.get("symbol") or "").upper()
                    if pair in ("USD/KRW", "USDKRW"):
                        val = parse_naver_float(item.get("rate") or item.get("price") or item.get("value"))
                        if val and 800.0 <= val <= 2500.0:
                            return val
    except Exception as exc:
        logger.debug(f"[AsiaMemory] USD/KRW 读取失败，使用默认汇率: {exc}")
    return DEFAULT_USD_KRW


def _fallback_item(symbol: str, name: str, currency: str) -> Dict[str, Any]:
    return {
        "symbol": symbol,
        "name": name,
        "price": None,
        "change_pct": None,
        "pe": None,
        "pe_ntm": None,
        "market_cap": None,
        "currency": currency,
        "is_sector": False,
    }


def fetch_naver_kr_spot(kr_code: str, symbol: str, name: str, usd_krw: float) -> Dict[str, Any]:
    """Fetch KRX stock spot, valuation, and USD-converted market cap (100M USD)."""
    item = _fallback_item(symbol, name, "KRW")
    try:
        r_basic = requests.get(
            f"https://m.stock.naver.com/api/stock/{kr_code}/basic",
            headers=NAVER_HEADERS,
            timeout=6,
        )
        if r_basic.status_code == 200:
            basic = r_basic.json()
            item["price"] = parse_naver_float(basic.get("closePrice"))
            item["change_pct"] = parse_naver_float(basic.get("fluctuationsRatio"))
    except Exception as exc:
        logger.warning(f"[AsiaMemory] Naver KR basic 失败 [{kr_code}]: {exc}")

    try:
        r_int = requests.get(
            f"https://m.stock.naver.com/api/stock/{kr_code}/integration",
            headers=NAVER_HEADERS,
            timeout=6,
        )
        if r_int.status_code == 200:
            integ = r_int.json()
            infos = {
                str(x.get("code") or ""): x.get("value")
                for x in (integ.get("totalInfos") or [])
                if isinstance(x, dict)
            }
            item["pe"] = parse_naver_float(infos.get("per"))
            item["pe_ntm"] = parse_naver_float(infos.get("cnsPer"))
            krw_t = parse_krw_market_value_trillions(infos.get("marketValue"))
            if krw_t is not None and usd_krw > 0:
                # 1 trillion KRW = 1e12 KRW; divide by USD/KRW -> USD; divide by 1e8 -> 100M USD
                item["market_cap"] = round(krw_t * 10000.0 / usd_krw, 2)
    except Exception as exc:
        logger.warning(f"[AsiaMemory] Naver KR integration 失败 [{kr_code}]: {exc}")

    return item


def fetch_naver_jp_spot(jp_code: str, symbol: str, name: str) -> Dict[str, Any]:
    """Fetch TSE stock spot price and daily change % from Naver World Stock API."""
    item = _fallback_item(symbol, name, "JPY")
    try:
        resp = requests.get(
            f"https://api.stock.naver.com/stock/{jp_code}/basic",
            headers=NAVER_HEADERS,
            timeout=6,
        )
        if resp.status_code == 200:
            basic = resp.json()
            item["price"] = parse_naver_float(basic.get("closePrice"))
            item["change_pct"] = parse_naver_float(basic.get("fluctuationsRatio"))
    except Exception as exc:
        logger.warning(f"[AsiaMemory] Naver JP basic 失败 [{jp_code}]: {exc}")
    return item


def get_asia_memory_spots() -> Dict[str, Dict[str, Any]]:
    """Concurrently fetch SK Hynix, Samsung Electronics, and Kioxia spots."""
    usd_krw = _get_usd_krw_rate()
    results: Dict[str, Dict[str, Any]] = {}

    with ThreadPoolExecutor(max_workers=3, thread_name_prefix="asia-mem") as pool:
        futures = {}
        for kr_code, sym, name in KR_MEMORY_SPECS:
            futures[sym] = (
                name,
                "KRW",
                pool.submit(fetch_naver_kr_spot, kr_code, sym, name, usd_krw),
            )
        for jp_code, sym, name in JP_MEMORY_SPECS:
            futures[sym] = (
                name,
                "JPY",
                pool.submit(fetch_naver_jp_spot, jp_code, sym, name),
            )

        for sym, (name, currency, fut) in futures.items():
            try:
                results[sym] = fut.result()
            except Exception as exc:
                logger.warning(f"[AsiaMemory] 任务异常 [{sym}]: {exc}")
                results[sym] = _fallback_item(sym, name, currency)

    return results


def fetch_naver_daily_kline(code: str, is_kr: bool, days: int = 395) -> List[Tuple[str, float]]:
    """Fetch daily closing prices from Naver domestic (KR) or foreign (JP) chart API."""
    end_dt = datetime.now() + timedelta(days=1)
    start_dt = end_dt - timedelta(days=days)
    s_str = start_dt.strftime("%Y%m%d0000")
    e_str = end_dt.strftime("%Y%m%d0000")

    if is_kr:
        url = (
            f"https://api.stock.naver.com/chart/domestic/item/{code}/day"
            f"?startDateTime={s_str}&endDateTime={e_str}"
        )
    else:
        url = (
            f"https://api.stock.naver.com/chart/foreign/item/{code}/day"
            f"?startDateTime={s_str}&endDateTime={e_str}"
        )

    try:
        # 显式指定 Referer/Origin，避免全局 patch.py 因 URL 含 "item" 误匹配 "em" 而注入东方财富 Referer
        referer = "https://m.stock.naver.com/" if is_kr else "https://stock.naver.com/"
        origin = "https://m.stock.naver.com" if is_kr else "https://stock.naver.com"
        req_headers = {**NAVER_HEADERS, "Referer": referer, "Origin": origin}
        resp = requests.get(url, headers=req_headers, timeout=8)
        if resp.status_code != 200:
            logger.warning(f"[AsiaMemory] Naver kline HTTP {resp.status_code} [{code}]")
            return []
        rows = resp.json()
        if not isinstance(rows, list):
            return []
        dedup: Dict[str, float] = {}
        for row in rows:
            if not isinstance(row, dict):
                continue
            raw_dt = str(row.get("localDate") or "").strip()
            close = parse_naver_float(row.get("closePrice"))
            if len(raw_dt) == 8 and close is not None and close > 0:
                iso_dt = f"{raw_dt[:4]}-{raw_dt[4:6]}-{raw_dt[6:8]}"
                dedup[iso_dt] = close
        return sorted(dedup.items(), key=lambda x: x[0])
    except Exception as exc:
        logger.warning(f"[AsiaMemory] Naver kline 异常 [{code}]: {exc}")
        return []
