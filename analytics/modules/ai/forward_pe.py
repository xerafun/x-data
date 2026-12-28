"""
AI 产业链远期市盈率（PE-NTM / Forward PE）聚合服务

数据来源与缓存策略：
1. 美股 AI（L0~L5）：Yahoo Finance v7 quote 批量接口，单次请求拉取全量美股 AI 标的 forwardPE。
   若境内节点直连被 403 拦截，自动通过 CF_WORKER_PROXY_URL 代理转发三步会话。
2. A 股 AI（L6）：AKShare 同花顺一致盈利预测（stock_profit_forecast_ths），
   提取当年与明年机构一致预测动态市盈率，按当年剩余自然日占比计算日历化 NTM PE（调和时间加权）。
3. 缓存与降级：12 小时热缓存 + 7 天过期兜底 + 后台预热；异常时静默降级返回空映射，不阻塞主概览。
"""

import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple

from ...core.cache import cache, cached
from ...core.config import settings
from ...core.logger import logger
from ...core.utils import get_beijing_time, safe_float

US_YAHOO_FC_URL = "https://fc.yahoo.com"
US_YAHOO_CRUMB_URL = "https://query1.finance.yahoo.com/v1/test/getcrumb"
US_YAHOO_QUOTE_URL = "https://query1.finance.yahoo.com/v7/finance/quote"


def compute_calendarized_ntm_pe(
    pe_cur: Optional[float],
    pe_next: Optional[float],
    now: Optional[datetime] = None,
) -> Optional[float]:
    """按当年剩余日历天数对当年/明年预测 PE 做日历化时间加权（收益倒数调和平均）"""
    valid_cur = pe_cur is not None and 0 < pe_cur < 500
    valid_next = pe_next is not None and 0 < pe_next < 500

    if not valid_cur and not valid_next:
        return None
    if valid_cur and not valid_next:
        return round(float(pe_cur), 1)
    if valid_next and not valid_cur:
        return round(float(pe_next), 1)

    dt = now or get_beijing_time()
    year_start = dt.replace(month=1, day=1, hour=0, minute=0, second=0, microsecond=0)
    next_year_start = year_start.replace(year=dt.year + 1)
    days_in_year = max(365, (next_year_start - year_start).days)
    remaining_days = max(0, (next_year_start - dt.replace(hour=0, minute=0, second=0, microsecond=0)).days)
    w = min(1.0, max(0.0, remaining_days / float(days_in_year)))

    earnings_yield = (w / float(pe_cur)) + ((1.0 - w) / float(pe_next))
    if earnings_yield <= 0:
        return None
    ntm = 1.0 / earnings_yield
    if not (0 < ntm < 500):
        return None
    return round(ntm, 1)


def _extract_yahoo_quotes(payload: Dict[str, Any]) -> Dict[str, float]:
    out: Dict[str, float] = {}
    items = (payload.get("quoteResponse") or {}).get("result") or []
    for q in items:
        if not isinstance(q, dict):
            continue
        sym = str(q.get("symbol") or "").upper()
        fwd = safe_float(q.get("forwardPE"))
        if sym and fwd is not None and 0 < fwd < 500:
            out[sym] = round(float(fwd), 1)
    return out


def _fetch_us_direct(symbols: List[str]) -> Dict[str, float]:
    from curl_cffi import requests as curl_requests

    s = curl_requests.Session(impersonate="chrome120")
    s.get(US_YAHOO_FC_URL, timeout=6)
    crumb_resp = s.get(US_YAHOO_CRUMB_URL, timeout=6)
    if crumb_resp.status_code != 200 or not crumb_resp.text:
        return {}
    crumb = crumb_resp.text.strip()
    if len(crumb) > 64 or "<html" in crumb.lower():
        return {}

    resp = s.get(
        US_YAHOO_QUOTE_URL,
        params={"symbols": ",".join(symbols), "crumb": crumb},
        timeout=8,
    )
    if resp.status_code != 200:
        logger.warning(f"[ForwardPE] Yahoo 直连 HTTP {resp.status_code}")
        return {}
    return _extract_yahoo_quotes(resp.json())


def _fetch_us_via_worker(symbols: List[str]) -> Dict[str, float]:
    proxy_url = (getattr(settings, "CF_WORKER_PROXY_URL", "") or "").strip()
    secret = (getattr(settings, "CF_WORKER_SECRET_KEY", "") or "").strip()
    if not proxy_url:
        return {}

    from urllib.parse import urlencode
    from curl_cffi import requests as curl_requests

    base_headers: Dict[str, str] = {}
    if secret:
        base_headers["X-Proxy-Secret"] = secret

    s = curl_requests.Session(impersonate="chrome120")
    fc_resp = s.get(proxy_url, headers={**base_headers, "X-Target-URL": US_YAHOO_FC_URL}, timeout=10)
    cookie_parts = [f"{k}={v}" for k, v in fc_resp.cookies.items()]
    cookie_header = "; ".join(cookie_parts)

    crumb_headers = {**base_headers, "X-Target-URL": US_YAHOO_CRUMB_URL}
    if cookie_header:
        crumb_headers["Cookie"] = cookie_header
    crumb_resp = s.get(proxy_url, headers=crumb_headers, timeout=10)
    if crumb_resp.status_code != 200 or not crumb_resp.text:
        return {}
    crumb = crumb_resp.text.strip()
    if len(crumb) > 64 or "<html" in crumb.lower():
        return {}

    query_str = urlencode({"symbols": ",".join(symbols), "crumb": crumb})
    target_quote = f"{US_YAHOO_QUOTE_URL}?{query_str}"
    quote_headers = {**base_headers, "X-Target-URL": target_quote}
    if cookie_header:
        quote_headers["Cookie"] = cookie_header

    resp = s.get(proxy_url, headers=quote_headers, timeout=12)
    if resp.status_code != 200:
        logger.warning(f"[ForwardPE] Yahoo Worker 中继 HTTP {resp.status_code}")
        return {}
    return _extract_yahoo_quotes(resp.json())


def fetch_us_forward_pe(symbols: List[str]) -> Dict[str, float]:
    """批量获取美股 AI 标的 Forward PE (NTM)"""
    if not symbols:
        return {}
    clean_syms = [s.strip().upper() for s in symbols if s and isinstance(s, str)]
    if not clean_syms:
        return {}

    try:
        direct = _fetch_us_direct(clean_syms)
        if direct:
            return direct
    except Exception as exc:
        logger.warning(f"[ForwardPE] Yahoo 直连异常: {exc}")

    for attempt in range(2):
        try:
            worker_res = _fetch_us_via_worker(clean_syms)
            if worker_res:
                return worker_res
        except Exception as exc:
            logger.warning(f"[ForwardPE] Yahoo Worker 兜底异常 (attempt {attempt + 1}/2): {exc}")
        if attempt == 0:
            time.sleep(1.0)
    return {}


def fetch_cn_forward_pe(codes: List[str]) -> Dict[str, float]:
    """获取 A 股 AI 核心龙头日历化一致预期 NTM PE"""
    if not codes:
        return {}
    import akshare as ak

    now = get_beijing_time()
    col_cur = f"预测{now.year}-平均"
    col_next = f"预测{now.year + 1}-平均"
    out: Dict[str, float] = {}

    for idx, raw_code in enumerate(codes):
        code = str(raw_code).strip()
        if not code:
            continue
        try:
            if idx > 0:
                time.sleep(0.3)
            df = ak.stock_profit_forecast_ths(symbol=code, indicator="业绩预测详表-详细指标预测")
            if df is None or df.empty or "预测指标" not in df.columns:
                continue
            pe_rows = df[df["预测指标"].astype(str).str.contains("市盈率", na=False)]
            if pe_rows.empty:
                continue
            row = pe_rows.iloc[0]
            pe_cur = safe_float(row.get(col_cur)) if col_cur in df.columns else None
            pe_next = safe_float(row.get(col_next)) if col_next in df.columns else None
            ntm = compute_calendarized_ntm_pe(pe_cur, pe_next, now=now)
            if ntm is not None:
                out[code] = ntm
        except Exception as exc:
            logger.debug(f"[ForwardPE] A股 {code} 盈利预测跳过: {exc}")

    return out


def _load_previous_forward_pe() -> Tuple[Dict[str, float], Dict[str, float]]:
    """读取上次健康的 Forward PE 缓存/快照，防止单侧临时失败污染共享缓存。"""
    raw = None
    try:
        raw = cache.get("ai:forward_pe_v1")
    except Exception as exc:
        logger.debug(f"[ForwardPE] 读取旧缓存跳过: {exc}")

    if raw is None:
        try:
            from ...core.snapshot import load_snapshot
            raw = load_snapshot("ai:forward_pe_v1")
        except Exception as exc:
            logger.debug(f"[ForwardPE] 读取旧快照跳过: {exc}")

    if not isinstance(raw, dict):
        return {}, {}

    payload = raw.get("data") if isinstance(raw.get("data"), dict) else raw
    prev_us = payload.get("us") if isinstance(payload.get("us"), dict) else {}
    prev_cn = payload.get("cn") if isinstance(payload.get("cn"), dict) else {}
    return dict(prev_us), dict(prev_cn)


class ForwardPEProvider:
    """AI 板块一致预期远期 PE (NTM) 聚合器"""

    @staticmethod
    @cached(
        "ai:forward_pe_v1",
        ttl=43200,
        stale_ttl=86400 * 7,
        sync_on_cold=True,
    )
    def get_ai_forward_pe() -> Dict[str, Any]:
        from .overview import AIOverview

        us_symbols = list(AIOverview.US_AI_SYMBOLS)
        cn_codes = [x[1] for x in AIOverview.CN_AI_LEADERS_MAPPING]
        prev_us, prev_cn = _load_previous_forward_pe()

        with ThreadPoolExecutor(max_workers=2, thread_name_prefix="ai-fwd-pe") as pool:
            us_fut = pool.submit(fetch_us_forward_pe, us_symbols)
            cn_fut = pool.submit(fetch_cn_forward_pe, cn_codes)
            us_map = us_fut.result() or {}
            cn_map = cn_fut.result() or {}

        if prev_us and (not us_map or len(us_map) < max(3, len(prev_us) // 2)):
            logger.warning(
                f"[ForwardPE] 美股 Forward PE 本次仅获取到 {len(us_map)}/{len(prev_us)} 只，保留上次有效缓存"
            )
            us_map = {**prev_us, **us_map}

        if prev_cn and (not cn_map or len(cn_map) < max(2, len(prev_cn) // 2)):
            logger.warning(
                f"[ForwardPE] A股 Forward PE 本次仅获取到 {len(cn_map)}/{len(prev_cn)} 只，保留上次有效缓存"
            )
            cn_map = {**prev_cn, **cn_map}

        if not us_map and not cn_map:
            return {"error": "暂未获取到一致预期 Forward PE 数据"}

        return {
            "us": us_map,
            "cn": cn_map,
            "updated_at": get_beijing_time().strftime("%Y-%m-%d %H:%M:%S"),
        }
