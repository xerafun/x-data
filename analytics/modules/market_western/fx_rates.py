"""
全球主要外汇实时汇率服务
数据源：新浪外汇批量实时接口 (hq.sinajs.cn)，失败回退 CF Worker 代理。
"""

import os
import re
from typing import Any, Dict, List, Optional
from urllib.parse import quote

from ...core.cache import cached
from ...core.config import settings
from ...core.logger import logger
from ...core.utils import get_beijing_time

FX_PAIRS: List[Dict[str, Any]] = [
    {"sina": "DINIW", "pair": "DXY", "name": "美元指数", "decimals": 2, "scale": 1.0, "yahoo": "DX-Y.NYB"},
    {"sina": "fx_susdcnh", "pair": "USD/CNH", "name": "离岸人民币", "decimals": 4, "scale": 1.0, "yahoo": "CNH=X"},
    {"sina": "fx_susdcny", "pair": "USD/CNY", "name": "在岸人民币", "decimals": 4, "scale": 1.0, "yahoo": "CNY=X"},
    {"sina": "fx_susdjpy", "pair": "USD/JPY", "name": "美元 / 日元", "decimals": 2, "scale": 1.0, "yahoo": "JPY=X"},
    {"sina": "fx_seurusd", "pair": "EUR/USD", "name": "欧元 / 美元", "decimals": 4, "scale": 1.0, "yahoo": "EURUSD=X"},
    {"sina": "fx_sgbpusd", "pair": "GBP/USD", "name": "英镑 / 美元", "decimals": 4, "scale": 1.0, "yahoo": "GBPUSD=X"},
    {"sina": "fx_shkdcny", "pair": "HKD/CNY", "name": "港元 / 人民币", "decimals": 4, "scale": 1.0, "yahoo": "HKDCNY=X"},
    {"sina": "fx_sjpycny", "pair": "100JPY/CNY", "name": "100日元 / 人民币", "decimals": 4, "scale": 100.0, "yahoo": "JPYCNY=X"},
]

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


class FXRates:
    """全球主要外汇汇率服务"""

    @staticmethod
    @cached(
        "market_us:fx_rates_v1",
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
            return {
                "items": items,
                "source": "新浪外汇",
                "updated_at": get_beijing_time().strftime("%Y-%m-%d %H:%M:%S"),
            }
        except Exception as exc:
            logger.error(f"❌ 获取全球主要外汇汇率失败: {exc}")
            return {"error": str(exc), "items": []}
