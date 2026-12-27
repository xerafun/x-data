"""
全球主要外汇实时汇率服务
数据源：新浪外汇批量实时接口 (hq.sinajs.cn)，失败回退 CF Worker 代理。
"""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
import os
import re
import time
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import quote

from ...core.cache import cached
from ...core.config import settings
from ...core.logger import logger
from ...core.utils import get_beijing_time

FX_PAIRS: List[Dict[str, Any]] = [
    {"sina": "DINIW", "pair": "DXY", "name": "美元指数", "decimals": 2, "scale": 1.0, "yahoo": "DX-Y.NYB"},
    {"sina": "fx_susdcny", "pair": "USD/CNY", "name": "美元 / 人民币", "decimals": 4, "scale": 1.0, "yahoo": "CNY=X"},
    {"sina": "fx_susdeur", "pair": "USD/EUR", "name": "美元 / 欧元", "decimals": 4, "scale": 1.0, "yahoo": "EUR=X"},
    {"sina": "fx_susdjpy", "pair": "USD/JPY", "name": "美元 / 日元", "decimals": 2, "scale": 1.0, "yahoo": "JPY=X"},
    {"sina": "fx_susdgbp", "pair": "USD/GBP", "name": "美元 / 英镑", "decimals": 4, "scale": 1.0, "yahoo": "GBP=X"},
    {"sina": "fx_susdaud", "pair": "USD/AUD", "name": "美元 / 澳元", "decimals": 4, "scale": 1.0, "yahoo": "AUD=X"},
    {"sina": "fx_susdcad", "pair": "USD/CAD", "name": "美元 / 加元", "decimals": 4, "scale": 1.0, "yahoo": "CAD=X"},
    {"sina": "fx_susdkrw", "pair": "USD/KRW", "name": "美元 / 韩元", "decimals": 2, "scale": 1.0, "yahoo": "KRW=X"},
]

_FX_BY_PAIR: Dict[str, Dict[str, Any]] = {cfg["pair"]: cfg for cfg in FX_PAIRS}

_SINA_LINE_RE = re.compile(r'var\s+hq_str_([A-Za-z0-9_]+)\s*=\s*"([^"]*)";?')
_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def _safe_num(raw: Any) -> Optional[float]:
    try:
        val = float(str(raw).strip())
    except (TypeError, ValueError):
        return None
    if val != val or val in (float("inf"), float("-inf")):
        return None
    return val


def parse_sina_fx_response(raw_text: str) -> List[Dict[str, Any]]:
    """解析新浪财经外汇批量行情响应文本，按 FX_PAIRS 固定顺序返回"""
    by_code: Dict[str, str] = {}
    for line in str(raw_text or "").splitlines():
        m = _SINA_LINE_RE.search(line.strip())
        if m:
            by_code[m.group(1)] = m.group(2)

    items: List[Dict[str, Any]] = []
    for cfg in FX_PAIRS:
        payload = by_code.get(cfg["sina"])
        if not payload:
            continue
        parts = payload.split(",")
        if len(parts) < 8:
            continue

        raw_price = _safe_num(parts[1])
        if raw_price is None or raw_price <= 0:
            continue

        raw_prev = _safe_num(parts[3])
        raw_high = _safe_num(parts[6])
        raw_low = _safe_num(parts[7])
        scale = float(cfg.get("scale", 1.0))
        decimals = int(cfg.get("decimals", 4))

        price = round(raw_price * scale, decimals)
        prev_close = round(raw_prev * scale, decimals) if raw_prev and raw_prev > 0 else None
        high = round(raw_high * scale, decimals) if raw_high and raw_high > 0 else None
        low = round(raw_low * scale, decimals) if raw_low and raw_low > 0 else None

        change = round(price - prev_close, decimals) if prev_close is not None else None
        change_pct = (
            round(((raw_price - raw_prev) / raw_prev) * 100, 2)
            if raw_prev and raw_prev > 0
            else None
        )

        quote_date = None
        for col in reversed(parts):
            c = col.strip()
            if _DATE_RE.match(c):
                quote_date = c
                break

        quote_time = parts[0].strip() or None

        items.append({
            "pair": cfg["pair"],
            "name": cfg["name"],
            "price": price,
            "prev_close": prev_close,
            "high": high,
            "low": low,
            "change": change,
            "change_pct": change_pct,
            "decimals": decimals,
            "quote_time": quote_time,
            "quote_date": quote_date,
        })

    return items


def _fetch_sina_fx_text() -> str:
    """批量拉取新浪外汇行情文本（失败回退 CF Worker 代理）"""
    import requests

    codes = ",".join(cfg["sina"] for cfg in FX_PAIRS)
    target_url = f"https://hq.sinajs.cn/list={codes}"
    headers = {"Referer": "https://finance.sina.com.cn"}

    try:
        resp = requests.get(target_url, headers=headers, timeout=8)
        if resp.status_code == 200 and "hq_str_" in resp.text:
            return resp.content.decode("gbk", errors="replace")
        logger.warning(f"[FX] 新浪外汇直连返回异常 HTTP {resp.status_code}")
    except Exception as exc:
        logger.warning(f"[FX] 新浪外汇直连失败: {exc}")

    proxy_base = getattr(settings, "CF_WORKER_PROXY_URL", None) or os.getenv("CF_WORKER_PROXY_URL")
    if proxy_base:
        proxy_url = f"{proxy_base.rstrip('/')}?url={quote(target_url, safe='')}"
        resp = requests.get(proxy_url, headers=headers, timeout=10)
        if resp.status_code == 200 and b"hq_str_" in resp.content:
            return resp.content.decode("gbk", errors="replace")

    raise RuntimeError("无法获取全球主要外汇汇率数据")


def _parse_sina_forex_day_kline(raw_text: str) -> List[Tuple[str, float]]:
    """解析新浪外汇日线 JSONP 为按日期升序的 [(date, close), ...]"""
    m = re.search(r'"([^"]+)"', str(raw_text or ""))
    if not m:
        return []
    by_date: Dict[str, float] = {}
    for entry in m.group(1).split("|"):
        parts = entry.strip().split(",")
        if len(parts) < 5:
            continue
        date_str = parts[0].strip()[:10]
        if not _DATE_RE.match(date_str):
            continue
        close_val = _safe_num(parts[4])
        if close_val is not None and close_val > 0:
            by_date[date_str] = close_val
    return sorted(by_date.items(), key=lambda x: x[0])


def _fetch_sina_forex_day_kline_series(sina_code: str) -> List[Tuple[str, float]]:
    """拉取单一货币对新浪外汇完整日线序列 [(date, close), ...]（失败回退 CF Worker 代理）"""
    from curl_cffi import requests as curl_requests

    target_url = (
        "https://vip.stock.finance.sina.com.cn/forex/api/jsonp.php/"
        f"var%20_x=/NewForexService.getDayKLine?symbol={sina_code}"
    )
    raw_text = ""
    try:
        resp = curl_requests.get(target_url, impersonate="chrome120", timeout=8)
        if resp.status_code == 200 and resp.text:
            raw_text = resp.text
    except Exception as exc:
        logger.warning(f"[FX] 日线直连失败 ({sina_code}): {exc}")

    if not raw_text:
        proxy_base = getattr(settings, "CF_WORKER_PROXY_URL", None) or os.getenv("CF_WORKER_PROXY_URL")
        if proxy_base:
            try:
                proxy_url = f"{proxy_base.rstrip('/')}?url={quote(target_url, safe='')}"
                resp = curl_requests.get(proxy_url, impersonate="chrome120", timeout=10)
                if resp.status_code == 200 and resp.text:
                    raw_text = resp.text
            except Exception as exc:
                logger.warning(f"[FX] 日线代理失败 ({sina_code}): {exc}")

    return _parse_sina_forex_day_kline(raw_text)


def _fetch_single_fx_trend(sina_code: str) -> Optional[Dict[str, Any]]:
    """拉取单一货币对新浪外汇日线并提取近 20 日 / 近 1 年 / 年初基准收盘价"""
    series = _fetch_sina_forex_day_kline_series(sina_code)
    if not series:
        time.sleep(0.4)
        series = _fetch_sina_forex_day_kline_series(sina_code)
    if not series:
        return None

    latest_date = series[-1][0]
    latest_year = int(latest_date[:4])
    idx_20 = -21 if len(series) >= 21 else 0
    base_20d_date, base_20d = series[idx_20]

    cutoff_1y = (datetime.strptime(latest_date, "%Y-%m-%d") - timedelta(days=365)).strftime("%Y-%m-%d")
    base_1y_date, base_1y = series[0]
    for d, c in series:
        if d >= cutoff_1y:
            base_1y_date, base_1y = d, c
            break

    base_ytd_date = None
    base_ytd = None
    for d, c in reversed(series):
        if int(d[:4]) < latest_year:
            base_ytd_date, base_ytd = d, c
            break

    return {
        "base_20d": base_20d,
        "base_20d_date": base_20d_date,
        "base_1y": base_1y,
        "base_1y_date": base_1y_date,
        "base_ytd": base_ytd,
        "base_ytd_date": base_ytd_date,
    }


def _compute_vs_usd_trend(
    pair: str,
    price: float,
    base_price: Optional[float],
    flat_threshold: float = 0.3,
) -> Tuple[Optional[float], Optional[str]]:
    """计算相对美元的涨跌幅与强弱趋势 (正值=该货币走强；DXY 正值=美元走强)"""
    if price is None or price <= 0 or base_price is None or base_price <= 0:
        return None, None
    if pair == "DXY":
        pct = round(((price - base_price) / base_price) * 100.0, 2)
    else:
        # USD/XXX 上涨表示本币贬值，按本币兑美元 (1/rate) 计算相对强弱
        pct = round(((base_price / price) - 1.0) * 100.0, 2)
    if pct >= flat_threshold:
        trend = "strong"
    elif pct <= -flat_threshold:
        trend = "weak"
    else:
        trend = "flat"
    return pct, trend


@cached(
    "market_us:fx_history_v1",
    ttl=14400,
    stale_ttl=86400 * 3,
    sync_on_cold=True,
)
def _get_fx_history_cached(pair: str) -> Dict[str, Any]:
    cfg = _FX_BY_PAIR[pair]
    series = _fetch_sina_forex_day_kline_series(cfg["sina"])
    if not series:
        return {"error": f"暂无 {pair} 历史走势数据"}

    latest_date = series[-1][0]
    cutoff = f"{int(latest_date[:4]) - 5}-{latest_date[5:]}"
    trimmed = [item for item in series if item[0] >= cutoff]
    if len(trimmed) < 2:
        trimmed = series

    decimals = int(cfg.get("decimals", 4))
    return {
        "pair": cfg["pair"],
        "name": cfg["name"],
        "decimals": decimals,
        "dates": [d for d, _ in trimmed],
        "values": [round(v, decimals) for _, v in trimmed],
        "start_date": trimmed[0][0],
        "end_date": trimmed[-1][0],
        "source": "新浪外汇",
        "updated_at": get_beijing_time().strftime("%Y-%m-%d %H:%M:%S"),
    }


class FXRates:
    """全球主要外汇汇率服务"""

    @staticmethod
    def get_fx_history(pair: str) -> Dict[str, Any]:
        norm_pair = str(pair or "").strip().upper()
        if norm_pair not in _FX_BY_PAIR:
            raise ValueError(f"Unsupported FX pair: {pair}")
        return _get_fx_history_cached(norm_pair)

    @staticmethod
    @cached(
        "market_us:fx_trends_v3",
        ttl=14400,
        stale_ttl=86400 * 3,
        sync_on_cold=True,
    )
    def get_fx_trends() -> Dict[str, Dict[str, Any]]:
        trends: Dict[str, Dict[str, Any]] = {}
        with ThreadPoolExecutor(max_workers=4) as ex:
            future_map = {
                cfg["pair"]: ex.submit(_fetch_single_fx_trend, cfg["sina"])
                for cfg in FX_PAIRS
            }
            for pair, fut in future_map.items():
                try:
                    res = fut.result(timeout=12)
                    if res:
                        trends[pair] = res
                except Exception as exc:
                    logger.warning(f"[FX] 获取趋势基准失败 ({pair}): {exc}")
        if len(trends) < len(FX_PAIRS):
            trends["_cache_ttl"] = 180
        return trends

    @staticmethod
    @cached(
        "market_us:fx_rates_v6",
        ttl=180,
        stale_ttl=86400 * 3,
        sync_on_cold=True,
    )
    def get_fx_rates() -> Dict[str, Any]:
        try:
            raw_text = _fetch_sina_fx_text()
            items = parse_sina_fx_response(raw_text)
            if not items:
                raise ValueError("解析到的外汇数据为空")

            trends: Dict[str, Dict[str, Any]] = {}
            try:
                raw_trends = FXRates.get_fx_trends() or {}
                if isinstance(raw_trends, dict) and isinstance(raw_trends.get("data"), dict):
                    trends = raw_trends["data"]
                elif isinstance(raw_trends, dict):
                    trends = raw_trends
            except Exception as exc:
                logger.warning(f"[FX] 附加 20D/YTD 强弱趋势失败，降级仅返回实时汇率: {exc}")

            for item in items:
                t_info = trends.get(item["pair"]) or {}
                pct_20d, trend_20d = _compute_vs_usd_trend(
                    item["pair"], item.get("price"), t_info.get("base_20d")
                )
                pct_1y, trend_1y = _compute_vs_usd_trend(
                    item["pair"], item.get("price"), t_info.get("base_1y"), flat_threshold=0.5
                )
                pct_ytd, _ = _compute_vs_usd_trend(
                    item["pair"], item.get("price"), t_info.get("base_ytd")
                )
                item["vs_usd_20d_pct"] = pct_20d
                item["trend_20d"] = trend_20d
                item["vs_usd_1y_pct"] = pct_1y
                item["trend_1y"] = trend_1y
                item["vs_usd_ytd_pct"] = pct_ytd

            return {
                "items": items,
                "source": "新浪外汇",
                "updated_at": get_beijing_time().strftime("%Y-%m-%d %H:%M:%S"),
            }
        except Exception as exc:
            logger.error(f"❌ 获取全球主要外汇汇率失败: {exc}")
            return {"error": str(exc), "items": []}
