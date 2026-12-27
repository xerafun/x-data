"""
四大云巨头（MSFT / AMZN / GOOGL / META）季度资本开支（CapEx）与自由现金流（FCF）自动采集服务

数据来源：
- 官方免费免 Key：SEC EDGAR CompanyFacts XBRL API (`https://data.sec.gov/api/xbrl/companyfacts/CIK{cik}.json`)
- 自动处理 10-Q / 10-K 累计口径拆解：
  - 若财报直接提供单季（75~105 天）值则直接使用；
  - 若仅提供累计（YTD / FY）值则按相同 start 日期的相邻期末做差（如 9M - 6M 得 Q3，FY - 9M 得 Q4）。
- 缓存与降级：24 小时热缓存 + 30 天过期兜底；异常时直连失败自动尝试 Worker 代理，全失败则回退到已核验快照。
"""

import time
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple

import requests

from ...core.cache import cached
from ...core.config import settings
from ...core.logger import logger
from ...core.utils import get_beijing_time

SEC_COMPANYFACTS_URL = "https://data.sec.gov/api/xbrl/companyfacts/CIK{cik}.json"
SEC_HEADERS = {
    "User-Agent": "XDataAnalytics contact@xerafun.com",
    "Accept-Encoding": "gzip, deflate",
}

HYPERSCALERS: List[Dict[str, Any]] = [
    {
        "symbol": "MSFT",
        "key": "msft_quarterly_capex_b",
        "name_zh": "微软 (Azure)",
        "name_en": "Microsoft (Azure)",
        "cik": "0000789019",
        "capex_tags": ["PaymentsToAcquirePropertyPlantAndEquipment"],
        "ocf_tags": ["NetCashProvidedByUsedInOperatingActivities"],
    },
    {
        "symbol": "AMZN",
        "key": "amzn_quarterly_capex_b",
        "name_zh": "亚马逊 (AWS)",
        "name_en": "Amazon (AWS)",
        "cik": "0001018724",
        "capex_tags": [
            "PaymentsToAcquireProductiveAssets",
            "PaymentsToAcquirePropertyPlantAndEquipment",
        ],
        "ocf_tags": ["NetCashProvidedByUsedInOperatingActivities"],
    },
    {
        "symbol": "GOOGL",
        "key": "googl_quarterly_capex_b",
        "name_zh": "谷歌 (GCP)",
        "name_en": "Alphabet (GCP)",
        "cik": "0001652044",
        "capex_tags": ["PaymentsToAcquirePropertyPlantAndEquipment"],
        "ocf_tags": ["NetCashProvidedByUsedInOperatingActivities"],
    },
    {
        "symbol": "META",
        "key": "meta_quarterly_capex_b",
        "name_zh": "Meta (自建集群)",
        "name_en": "Meta Platforms",
        "cik": "0001326801",
        "capex_tags": ["PaymentsToAcquirePropertyPlantAndEquipment"],
        "ocf_tags": ["NetCashProvidedByUsedInOperatingActivities"],
    },
]


def _parse_date(date_str: str) -> Optional[datetime]:
    try:
        return datetime.strptime(date_str, "%Y-%m-%d")
    except Exception:
        return None


def _date_to_calendar_quarter(end_date: str) -> str:
    dt = _parse_date(end_date)
    if dt is None:
        return end_date
    q = (dt.month - 1) // 3 + 1
    return f"{dt.year}Q{q}"


def _extract_series_for_tag(node: Dict[str, Any]) -> List[Tuple[str, str, float]]:
    """从单个 XBRL us-gaap 科目中提取并去重单季序列 [(start, end, val_usd), ...]"""
    items = ((node or {}).get("units") or {}).get("USD") or []
    if not items:
        return []

    dedup: Dict[Tuple[str, str], Tuple[float, str, int]] = {}
    for it in items:
        if not isinstance(it, dict):
            continue
        if it.get("form") not in ("10-Q", "10-K"):
            continue
        s = str(it.get("start") or "").strip()[:10]
        e = str(it.get("end") or "").strip()[:10]
        val = it.get("val")
        if not s or not e or val is None:
            continue
        ds = _parse_date(s)
        de = _parse_date(e)
        if ds is None or de is None:
            continue
        days = (de - ds).days
        if days < 75 or days > 385:
            continue
        filed = str(it.get("filed") or "")
        key = (s, e)
        if key not in dedup or filed >= dedup[key][1]:
            dedup[key] = (float(val), filed, days)

    if not dedup:
        return []

    quarters_by_end: Dict[str, Tuple[str, str, float]] = {}
    cumulative_by_start: Dict[str, List[Tuple[str, float, datetime]]] = {}

    for (s, e), (val, _filed, days) in dedup.items():
        de = _parse_date(e)
        if de is None:
            continue
        if 75 <= days <= 105:
            quarters_by_end[e] = (s, e, val)
        else:
            cumulative_by_start.setdefault(s, []).append((e, val, de))

    # 对累计值（6M / 9M / FY）按相同 start 日期做相邻期末差值，反推独立单季值
    for s, rows in cumulative_by_start.items():
        # 将直接单季值（Q1）也加入参考点，以便 6M - Q1 = Q2
        ref_points: List[Tuple[str, float, datetime]] = list(rows)
        for q_start, q_end, q_val in quarters_by_end.values():
            if q_start == s:
                dq = _parse_date(q_end)
                if dq is not None:
                    ref_points.append((q_end, q_val, dq))

        # 去重同一期末
        ref_map: Dict[str, Tuple[float, datetime]] = {}
        for e, val, de in ref_points:
            ref_map[e] = (val, de)
        sorted_refs = sorted(ref_map.items(), key=lambda x: x[1][1])

        for e, val, de in sorted(rows, key=lambda x: x[2]):
            if e in quarters_by_end:
                continue
            for prev_e, (prev_val, prev_de) in reversed(sorted_refs):
                gap = (de - prev_de).days
                if 75 <= gap <= 105:
                    quarters_by_end[e] = (prev_e, e, val - prev_val)
                    break

    return sorted(quarters_by_end.values(), key=lambda x: x[1])


def extract_quarterly_series(us_gaap: Dict[str, Any], tags: List[str]) -> List[Tuple[str, str, float]]:
    """在候选 XBRL 科目中选择数据日期最新的一组单季现金流序列"""
    if not us_gaap or not tags:
        return []
    best_series: List[Tuple[str, str, float]] = []
    best_end = ""
    for tag in tags:
        node = us_gaap.get(tag)
        if not isinstance(node, dict):
            continue
        series = _extract_series_for_tag(node)
        if not series:
            continue
        latest_end = series[-1][1]
        if latest_end > best_end:
            best_end = latest_end
            best_series = series
    return best_series


def _find_yoy_base(series: List[Tuple[str, str, float]], target_end: str) -> Optional[float]:
    dt = _parse_date(target_end)
    if dt is None:
        return None
    for _s, e, val in reversed(series):
        de = _parse_date(e)
        if de is None:
            continue
        diff = (dt - de).days
        if 350 <= diff <= 380:
            return val
    return None


def _fetch_companyfacts(cik: str) -> Optional[Dict[str, Any]]:
    url = SEC_COMPANYFACTS_URL.format(cik=cik)
    try:
        resp = requests.get(url, headers=SEC_HEADERS, timeout=12)
        if resp.status_code == 200:
            return resp.json()
        logger.warning(f"[CapEx] SEC EDGAR 直连 HTTP {resp.status_code} (CIK={cik})")
    except Exception as exc:
        logger.warning(f"[CapEx] SEC EDGAR 直连异常 (CIK={cik}): {exc}")

    proxy_url = (getattr(settings, "CF_WORKER_PROXY_URL", "") or "").strip()
    secret = (getattr(settings, "CF_WORKER_SECRET_KEY", "") or "").strip()
    if not proxy_url:
        return None

    headers: Dict[str, str] = {"X-Target-URL": url, **SEC_HEADERS}
    if secret:
        headers["X-Proxy-Secret"] = secret
    try:
        resp = requests.get(proxy_url, headers=headers, timeout=15)
        if resp.status_code == 200:
            return resp.json()
        logger.warning(f"[CapEx] SEC EDGAR Worker 中继 HTTP {resp.status_code} (CIK={cik})")
    except Exception as exc:
        logger.warning(f"[CapEx] SEC EDGAR Worker 中继异常 (CIK={cik}): {exc}")
    return None


def _build_fallback_capex() -> Dict[str, Any]:
    """已核验的 SEC 10-Q (2026Q3) 兜底快照，仅在 SEC EDGAR 全量不可达时启用"""
    companies = [
        {
            "symbol": "AMZN",
            "name_zh": "亚马逊 (AWS)",
            "name_en": "Amazon (AWS)",
            "period_end": "2026-09-30",
            "quarter": "2026Q3",
            "capex_b": 77.26,
            "ocf_b": 42.42,
            "fcf_b": -34.84,
            "capex_to_ocf_pct": 182.1,
            "yoy_pct": None,
        },
        {
            "symbol": "GOOGL",
            "name_zh": "谷歌 (GCP)",
            "name_en": "Alphabet (GCP)",
            "period_end": "2026-09-30",
            "quarter": "2026Q3",
            "capex_b": 51.35,
            "ocf_b": 42.29,
            "fcf_b": -9.06,
            "capex_to_ocf_pct": 121.4,
            "yoy_pct": None,
        },
        {
            "symbol": "MSFT",
            "name_zh": "微软 (Azure)",
            "name_en": "Microsoft (Azure)",
            "period_end": "2026-09-30",
            "quarter": "2026Q3",
            "capex_b": 39.37,
            "ocf_b": 58.0,
            "fcf_b": 18.63,
            "capex_to_ocf_pct": 67.9,
            "yoy_pct": 103.0,
        },
        {
            "symbol": "META",
            "name_zh": "Meta (自建集群)",
            "name_en": "Meta Platforms",
            "period_end": "2026-09-30",
            "quarter": "2026Q3",
            "capex_b": 33.95,
            "ocf_b": 32.78,
            "fcf_b": -1.17,
            "capex_to_ocf_pct": 103.6,
            "yoy_pct": None,
        },
    ]
    q_capex = round(sum(c["capex_b"] for c in companies), 2)
    q_ocf = round(sum(c["ocf_b"] for c in companies), 2)
    q_fcf = round(q_ocf - q_capex, 2)
    return {
        "annual_run_rate_b": round(q_capex * 4, 1),
        "quarterly_total_b": q_capex,
        "quarterly_ocf_total_b": q_ocf,
        "quarterly_fcf_total_b": q_fcf,
        "capex_to_ocf_pct": round(q_capex / q_ocf * 100, 1) if q_ocf > 0 else None,
        "yoy_growth_pct": None,
        "status": "FCF 转负 · 举债扩张" if q_fcf < 0 else "现金流覆盖 · 高强度扩张",
        "basis": "SEC EDGAR 公开季报 (10-Q/10-K XBRL)",
        "source_type": "sec_edgar_xbrl",
        "benchmark_period": "SEC 10-Q · 2026Q3",
        "latest_quarter": "2026Q3",
        "is_live_sec": False,
        "msft_quarterly_capex_b": 39.37,
        "amzn_quarterly_capex_b": 77.26,
        "googl_quarterly_capex_b": 51.35,
        "meta_quarterly_capex_b": 33.95,
        "companies": companies,
        "updated_at": get_beijing_time().strftime("%Y-%m-%d %H:%M:%S"),
    }


class HyperscalerCapExProvider:
    """SEC EDGAR 四大云巨头 CapEx & FCF 自动聚合器"""

    @staticmethod
    def get_fallback_capex() -> Dict[str, Any]:
        return _build_fallback_capex()

    @staticmethod
    @cached(
        "ai:hyperscaler_capex_v1",
        ttl=86400,
        stale_ttl=86400 * 30,
        sync_on_cold=True,
    )
    def get_hyperscaler_capex() -> Dict[str, Any]:
        companies: List[Dict[str, Any]] = []
        legacy_fields: Dict[str, Optional[float]] = {}
        yoy_cur_sum = 0.0
        yoy_prev_sum = 0.0
        latest_quarter = ""

        for idx, cfg in enumerate(HYPERSCALERS):
            if idx > 0:
                time.sleep(0.15)
            payload = _fetch_companyfacts(cfg["cik"])
            if not payload:
                continue
            us_gaap = (payload.get("facts") or {}).get("us-gaap") or {}
            capex_series = extract_quarterly_series(us_gaap, cfg["capex_tags"])
            ocf_series = extract_quarterly_series(us_gaap, cfg["ocf_tags"])
            if not capex_series:
                continue

            _cs, latest_end, latest_capex_raw = capex_series[-1]
            # 对齐 OCF 期末；若未精确匹配则取最新一条
            ocf_map = {e: v for _s, e, v in ocf_series}
            latest_ocf_raw = ocf_map.get(latest_end)
            if latest_ocf_raw is None and ocf_series:
                latest_ocf_raw = ocf_series[-1][2]

            capex_b = round(latest_capex_raw / 1e9, 2)
            ocf_b = round(latest_ocf_raw / 1e9, 2) if latest_ocf_raw is not None else None
            fcf_b = round(ocf_b - capex_b, 2) if ocf_b is not None else None
            ratio_pct = round(capex_b / ocf_b * 100.0, 1) if (ocf_b is not None and ocf_b > 0) else None

            prev_capex_raw = _find_yoy_base(capex_series, latest_end)
            yoy_pct: Optional[float] = None
            if prev_capex_raw is not None and prev_capex_raw > 0:
                yoy_pct = round((latest_capex_raw - prev_capex_raw) / prev_capex_raw * 100.0, 1)
                yoy_cur_sum += latest_capex_raw
                yoy_prev_sum += prev_capex_raw

            q_label = _date_to_calendar_quarter(latest_end)
            if q_label > latest_quarter:
                latest_quarter = q_label

            legacy_fields[cfg["key"]] = capex_b
            companies.append(
                {
                    "symbol": cfg["symbol"],
                    "name_zh": cfg["name_zh"],
                    "name_en": cfg["name_en"],
                    "period_end": latest_end,
                    "quarter": q_label,
                    "capex_b": capex_b,
                    "ocf_b": ocf_b,
                    "fcf_b": fcf_b,
                    "capex_to_ocf_pct": ratio_pct,
                    "yoy_pct": yoy_pct,
                }
            )

        if len(companies) < 4:
            logger.warning(f"[CapEx] SEC EDGAR 仅获取到 {len(companies)}/4 家巨头，回退至兜底快照")
            return _build_fallback_capex()

        # 按单季 CapEx 降序展示，最烧钱的巨头排最前
        companies.sort(key=lambda c: c.get("capex_b") or 0.0, reverse=True)

        q_capex_total = round(sum(c["capex_b"] for c in companies if c.get("capex_b") is not None), 2)
        q_ocf_total = round(sum(c["ocf_b"] for c in companies if c.get("ocf_b") is not None), 2)
        q_fcf_total = round(q_ocf_total - q_capex_total, 2)
        agg_ratio = round(q_capex_total / q_ocf_total * 100.0, 1) if q_ocf_total > 0 else None
        agg_yoy = round((yoy_cur_sum - yoy_prev_sum) / yoy_prev_sum * 100.0, 1) if yoy_prev_sum > 0 else None

        status = "FCF 转负 · 举债扩张" if q_fcf_total < 0 else "现金流覆盖 · 高强度扩张"
        bench_period = f"SEC 10-Q · {latest_quarter}" if latest_quarter else "SEC EDGAR XBRL"

        return {
            "annual_run_rate_b": round(q_capex_total * 4.0, 1),
            "quarterly_total_b": q_capex_total,
            "quarterly_ocf_total_b": q_ocf_total,
            "quarterly_fcf_total_b": q_fcf_total,
            "capex_to_ocf_pct": agg_ratio,
            "yoy_growth_pct": agg_yoy,
            "status": status,
            "basis": "SEC EDGAR 公开季报 (10-Q/10-K XBRL)",
            "source_type": "sec_edgar_xbrl",
            "benchmark_period": bench_period,
            "latest_quarter": latest_quarter,
            "is_live_sec": True,
            "msft_quarterly_capex_b": legacy_fields.get("msft_quarterly_capex_b"),
            "amzn_quarterly_capex_b": legacy_fields.get("amzn_quarterly_capex_b"),
            "googl_quarterly_capex_b": legacy_fields.get("googl_quarterly_capex_b"),
            "meta_quarterly_capex_b": legacy_fields.get("meta_quarterly_capex_b"),
            "companies": companies,
            "updated_at": get_beijing_time().strftime("%Y-%m-%d %H:%M:%S"),
        }
