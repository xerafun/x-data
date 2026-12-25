"""
全球主要经济体央行政策利率与国债收益率

覆盖 6 个经济体（均对接官方免费公开数据源，免 API Key）：
- EU 欧元区：欧洲央行 ECB Data Portal API（存款机制利率 DFR + AAA 欧元区国债曲线 2Y/5Y/10Y/30Y）
- JP 日本：日本财务省 MOF 日频国债 CSV（1Y~30Y）+ FRED 隔夜拆借利率（IRSTCI01JPM156N，月频）
- UK 英国：英国央行 BoE IADB CSV（Bank Rate IUDBEDR + 5Y/10Y Gilts）
- AU 澳大利亚：澳联储 RBA 官方 CSV（F1 Cash Rate Target + F2 2Y/3Y/5Y/10Y 国债收益率）
- CA 加拿大：加拿大央行 BoC Valet JSON API（V39079 隔夜目标利率 + 2Y/5Y/10Y/30Y GoC 国债收益率）
- KR 韩国：FRED / OECD 官方月频序列（IRSTCI01KRM156N 隔夜拆借利率 + IRLTLT01KRM156N 10Y KTB）
"""

import csv
import io
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from typing import Any, Callable, Dict, List, Optional, Tuple

from ...core.cache import cached
from ...core.logger import logger
from ...core.utils import get_beijing_time

COUNTRY_ORDER = ["EU", "JP", "UK", "AU", "CA", "KR"]

_HEADERS = {"User-Agent": "Mozilla/5.0 (compatible; X-Data/1.0)"}


def _http_get_text(url: str, timeout: int = 10) -> str:
    from curl_cffi import requests as curl_requests

    resp = curl_requests.get(url, impersonate="chrome120", headers=_HEADERS, timeout=timeout)
    if resp.status_code != 200 or not resp.text:
        raise RuntimeError(f"HTTP {resp.status_code} for {url}")
    return resp.text


def _http_get_json(url: str, timeout: int = 10) -> Dict[str, Any]:
    from curl_cffi import requests as curl_requests

    resp = curl_requests.get(url, impersonate="chrome120", headers=_HEADERS, timeout=timeout)
    if resp.status_code != 200:
        raise RuntimeError(f"HTTP {resp.status_code} for {url}")
    return resp.json()


def _safe_num(raw: Any) -> Optional[float]:
    if raw is None:
        return None
    s = str(raw).strip().replace(",", "")
    if not s or s in (".", "-", "--", "n.a.", "N/A", "nan", "NaN"):
        return None
    try:
        return float(s)
    except ValueError:
        return None


def _compute_last_step_change(series: List[Tuple[str, float]]) -> Tuple[Optional[int], Optional[str]]:
    """从按时间升序的 (date, value) 序列中找出最近一次利率阶梯变动。"""
    if len(series) < 2:
        return 0, series[-1][0] if series else None
    last_val = series[-1][1]
    for i in range(len(series) - 2, -1, -1):
        prev_val = series[i][1]
        if abs(last_val - prev_val) > 1e-6:
            return round((last_val - prev_val) * 100), series[i + 1][0]
    return 0, series[0][0]


def _parse_dmy_date(text: str) -> Optional[str]:
    """将 '23 Dec 2026' 或 '23-Dec-2026' 转为 '2026-12-23'。"""
    s = text.strip()
    for fmt in ("%d %b %Y", "%d-%b-%Y", "%Y/%m/%d", "%Y-%m-%d"):
        try:
            return datetime.strptime(s, fmt).strftime("%Y-%m-%d")
        except ValueError:
            continue
    return None


def _fetch_fred_monthly(series_id: str) -> List[Tuple[str, float]]:
    url = f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={series_id}"
    text = _http_get_text(url, timeout=10)
    out: List[Tuple[str, float]] = []
    for line in text.splitlines()[1:]:
        parts = line.split(",")
        if len(parts) < 2:
            continue
        val = _safe_num(parts[1])
        if val is None:
            continue
        out.append((parts[0].strip()[:10], val))
    if not out:
        raise RuntimeError(f"FRED {series_id} returned no valid points")
    return out


def _build_spread(items: List[Dict[str, Any]], long_tenor: str, short_tenor: str) -> Optional[Dict[str, Any]]:
    by_tenor = {it["tenor"]: it["yield"] for it in items if it.get("yield") is not None}
    if long_tenor in by_tenor and short_tenor in by_tenor:
        return {
            "label": f"{long_tenor}–{short_tenor}",
            "value": round(by_tenor[long_tenor] - by_tenor[short_tenor], 3),
        }
    return None


def _fetch_eu() -> Dict[str, Any]:
    policy_rate: Optional[Dict[str, Any]] = None
    bonds: Optional[Dict[str, Any]] = None

    # 1. Policy Rate (ECB Deposit Facility Rate)
    try:
        url = "https://data-api.ecb.europa.eu/service/data/FM/D.U2.EUR.4F.KR.DFR.LEV?lastNObservations=400&format=csvdata"
        text = _http_get_text(url)
        reader = csv.DictReader(io.StringIO(text))
        series: List[Tuple[str, float]] = []
        for row in reader:
            dt = (row.get("TIME_PERIOD") or "").strip()[:10]
            val = _safe_num(row.get("OBS_VALUE"))
            if dt and val is not None:
                series.append((dt, val))
        series.sort(key=lambda x: x[0])
        if series:
            change_bp, eff_date = _compute_last_step_change(series)
            policy_rate = {
                "label_zh": "存款机制利率 (DFR)",
                "label_en": "Deposit Facility Rate (DFR)",
                "value": round(series[-1][1], 2),
                "change_bp": change_bp,
                "effective_date": eff_date,
                "as_of": series[-1][0],
                "cadence": "daily",
                "source": "ECB Data Portal",
            }
    except Exception as e:
        logger.warning(f"[GlobalRates] ECB DFR failed, falling back to FRED: {e}")

    if policy_rate is None:
        try:
            series = _fetch_fred_monthly("ECBDFR")
            change_bp, eff_date = _compute_last_step_change(series[-400:])
            policy_rate = {
                "label_zh": "存款机制利率 (DFR)",
                "label_en": "Deposit Facility Rate (DFR)",
                "value": round(series[-1][1], 2),
                "change_bp": change_bp,
                "effective_date": eff_date,
                "as_of": series[-1][0],
                "cadence": "daily",
                "source": "FRED (ECB)",
            }
        except Exception as e:
            logger.warning(f"[GlobalRates] EU policy rate fallback failed: {e}")

    # 2. AAA Euro Area Sovereign Yield Curve (2Y, 5Y, 10Y, 30Y)
    try:
        url = "https://data-api.ecb.europa.eu/service/data/YC/B.U2.EUR.4F.G_N_A.SV_C_YM.SR_2Y+SR_5Y+SR_10Y+SR_30Y?lastNObservations=5&format=csvdata"
        text = _http_get_text(url)
        reader = csv.DictReader(io.StringIO(text))
        grouped: Dict[str, List[Tuple[str, float]]] = {}
        for row in reader:
            code = (row.get("DATA_TYPE_FM") or "").strip()
            dt = (row.get("TIME_PERIOD") or "").strip()[:10]
            val = _safe_num(row.get("OBS_VALUE"))
            if code and dt and val is not None:
                grouped.setdefault(code, []).append((dt, val))

        tenor_map = [("SR_2Y", "2Y"), ("SR_5Y", "5Y"), ("SR_10Y", "10Y"), ("SR_30Y", "30Y")]
        items: List[Dict[str, Any]] = []
        as_of: Optional[str] = None
        for code, tenor in tenor_map:
            pts = sorted(grouped.get(code, []), key=lambda x: x[0])
            if not pts:
                continue
            latest_dt, latest_val = pts[-1]
            prev_val = pts[-2][1] if len(pts) >= 2 else latest_val
            if as_of is None or latest_dt > as_of:
                as_of = latest_dt
            items.append({
                "tenor": tenor,
                "yield": round(latest_val, 3),
                "change_bp": round((latest_val - prev_val) * 100, 1),
            })

        if items:
            y10 = next((it["yield"] for it in items if it["tenor"] == "10Y"), None)
            bonds = {
                "title_zh": "欧元区 AAA 国债收益率",
                "title_en": "Euro Area AAA Gov. Bond Yields",
                "as_of": as_of,
                "cadence": "daily",
                "source": "ECB Data Portal",
                "items": items,
                "spread": _build_spread(items, "10Y", "2Y"),
                "y10": y10,
            }
    except Exception as e:
        logger.warning(f"[GlobalRates] ECB yield curve failed: {e}")

    return {
        "code": "EU",
        "flag": "🇪🇺",
        "name_zh": "欧元区",
        "name_en": "Eurozone",
        "short_zh": "欧元区",
        "short_en": "EU",
        "central_bank_zh": "欧洲央行 (ECB)",
        "central_bank_en": "European Central Bank (ECB)",
        "policy_rate": policy_rate,
        "bonds": bonds,
    }


def _fetch_jp() -> Dict[str, Any]:
    policy_rate: Optional[Dict[str, Any]] = None
    bonds: Optional[Dict[str, Any]] = None

    # 1. Policy / Overnight Call Rate (FRED OECD monthly)
    try:
        series = _fetch_fred_monthly("IRSTCI01JPM156N")
        latest_dt, latest_val = series[-1]
        prev_val = series[-2][1] if len(series) >= 2 else latest_val
        policy_rate = {
            "label_zh": "隔夜无担保拆借利率 (月均)",
            "label_en": "Overnight Call Rate (Monthly)",
            "value": round(latest_val, 2),
            "change_bp": round((latest_val - prev_val) * 100, 1),
            "effective_date": latest_dt[:7],
            "as_of": latest_dt[:7],
            "cadence": "monthly",
            "source": "FRED / OECD (BOJ)",
        }
    except Exception as e:
        logger.warning(f"[GlobalRates] JP policy rate failed: {e}")

    # 2. Japan MOF JGB Yield Curve CSV
    try:
        url = "https://www.mof.go.jp/english/policy/jgbs/reference/interest_rate/jgbcme.csv"
        text = _http_get_text(url)
        lines = text.splitlines()
        header: List[str] = []
        data_rows: List[Tuple[str, Dict[str, float]]] = []
        for line in lines:
            if not line.strip():
                continue
            parts = [p.strip() for p in line.split(",")]
            if not header and parts[0].lower() == "date":
                header = parts
                continue
            if header and re.match(r"^\d{4}/\d{1,2}/\d{1,2}$", parts[0]):
                dt = _parse_dmy_date(parts[0])
                if not dt:
                    continue
                vals: Dict[str, float] = {}
                for idx in range(1, min(len(header), len(parts))):
                    v = _safe_num(parts[idx])
                    if v is not None:
                        vals[header[idx].upper()] = v
                if vals:
                    data_rows.append((dt, vals))

        if data_rows:
            data_rows.sort(key=lambda x: x[0])
            latest_dt, latest_map = data_rows[-1]
            prev_map = data_rows[-2][1] if len(data_rows) >= 2 else latest_map
            target_tenors = ["1Y", "2Y", "5Y", "10Y", "20Y", "30Y"]
            items: List[Dict[str, Any]] = []
            for t in target_tenors:
                if t not in latest_map:
                    continue
                lv = latest_map[t]
                pv = prev_map.get(t, lv)
                items.append({
                    "tenor": t,
                    "yield": round(lv, 3),
                    "change_bp": round((lv - pv) * 100, 1),
                })
            if items:
                y10 = next((it["yield"] for it in items if it["tenor"] == "10Y"), None)
                bonds = {
                    "title_zh": "日本国债收益率 (JGB)",
                    "title_en": "Japan Gov. Bond Yields (JGB)",
                    "as_of": latest_dt,
                    "cadence": "daily",
                    "source": "Japan Ministry of Finance",
                    "items": items,
                    "spread": _build_spread(items, "10Y", "2Y"),
                    "y10": y10,
                }
    except Exception as e:
        logger.warning(f"[GlobalRates] JP MOF JGB failed: {e}")

    return {
        "code": "JP",
        "flag": "🇯🇵",
        "name_zh": "日本",
        "name_en": "Japan",
        "short_zh": "日本",
        "short_en": "JP",
        "central_bank_zh": "日本央行 (BOJ)",
        "central_bank_en": "Bank of Japan (BOJ)",
        "policy_rate": policy_rate,
        "bonds": bonds,
    }


def _fetch_boe_csv(series_code: str, days_back: int) -> List[Tuple[str, float]]:
    now = datetime.utcnow()
    dt_from = (now - timedelta(days=days_back)).strftime("%d/%b/%Y")
    dt_to = (now + timedelta(days=1)).strftime("%d/%b/%Y")
    url = (
        "https://www.bankofengland.co.uk/boeapps/database/_iadb-fromshowcolumns.asp"
        f"?csv.x=yes&Datefrom={dt_from}&Dateto={dt_to}&SeriesCodes={series_code}"
        "&CSVF=TN&UsingCodes=Y&VPD=Y&VFD=N"
    )
    text = _http_get_text(url, timeout=10)
    if "<html" in text[:200].lower():
        raise RuntimeError(f"BoE {series_code} returned HTML instead of CSV")
    out: List[Tuple[str, float]] = []
    for line in text.splitlines()[1:]:
        parts = [p.strip() for p in line.split(",")]
        if len(parts) < 2:
            continue
        dt = _parse_dmy_date(parts[0])
        val = _safe_num(parts[1])
        if dt and val is not None:
            out.append((dt, val))
    out.sort(key=lambda x: x[0])
    if not out:
        raise RuntimeError(f"BoE {series_code} returned no valid points")
    return out


def _fetch_uk() -> Dict[str, Any]:
    policy_rate: Optional[Dict[str, Any]] = None
    bonds: Optional[Dict[str, Any]] = None

    # 1. Bank Rate (IUDBEDR)
    try:
        series = _fetch_boe_csv("IUDBEDR", days_back=550)
        change_bp, eff_date = _compute_last_step_change(series)
        policy_rate = {
            "label_zh": "基准利率 (Bank Rate)",
            "label_en": "Bank Rate",
            "value": round(series[-1][1], 2),
            "change_bp": change_bp,
            "effective_date": eff_date,
            "as_of": series[-1][0],
            "cadence": "daily",
            "source": "Bank of England",
        }
    except Exception as e:
        logger.warning(f"[GlobalRates] UK Bank Rate failed: {e}")

    # 2. UK Gilts (5Y = IUDMNPY, 10Y = IUDMNZC)
    try:
        items: List[Dict[str, Any]] = []
        as_of: Optional[str] = None
        for code, tenor in [("IUDMNPY", "5Y"), ("IUDMNZC", "10Y")]:
            try:
                pts = _fetch_boe_csv(code, days_back=45)
                latest_dt, latest_val = pts[-1]
                prev_val = pts[-2][1] if len(pts) >= 2 else latest_val
                if as_of is None or latest_dt > as_of:
                    as_of = latest_dt
                items.append({
                    "tenor": tenor,
                    "yield": round(latest_val, 3),
                    "change_bp": round((latest_val - prev_val) * 100, 1),
                })
            except Exception as inner_e:
                logger.debug(f"[GlobalRates] BoE Gilt {tenor} ({code}) skipped: {inner_e}")

        if items:
            y10 = next((it["yield"] for it in items if it["tenor"] == "10Y"), None)
            bonds = {
                "title_zh": "英国国债收益率 (Gilts)",
                "title_en": "UK Gilt Yields",
                "as_of": as_of,
                "cadence": "daily",
                "source": "Bank of England",
                "items": items,
                "spread": _build_spread(items, "10Y", "5Y"),
                "y10": y10,
            }
    except Exception as e:
        logger.warning(f"[GlobalRates] UK Gilts failed: {e}")

    return {
        "code": "UK",
        "flag": "🇬🇧",
        "name_zh": "英国",
        "name_en": "United Kingdom",
        "short_zh": "英国",
        "short_en": "UK",
        "central_bank_zh": "英国央行 (BOE)",
        "central_bank_en": "Bank of England (BOE)",
        "policy_rate": policy_rate,
        "bonds": bonds,
    }


def _fetch_au() -> Dict[str, Any]:
    policy_rate: Optional[Dict[str, Any]] = None
    bonds: Optional[Dict[str, Any]] = None
    row_re = re.compile(r"^\d{1,2}-[A-Za-z]{3}-\d{4},")

    # 1. RBA F1 Cash Rate Target
    try:
        text = _http_get_text("https://www.rba.gov.au/statistics/tables/csv/f1-data.csv")
        latest_val: Optional[float] = None
        latest_dt: Optional[str] = None
        last_chg_bp: Optional[int] = 0
        eff_date: Optional[str] = None
        for line in text.splitlines():
            if not row_re.match(line):
                continue
            parts = line.split(",")
            dt = _parse_dmy_date(parts[0])
            if not dt:
                continue
            target = _safe_num(parts[1]) if len(parts) > 1 else None
            chg = _safe_num(parts[2]) if len(parts) > 2 else None
            if target is not None:
                latest_val = target
                latest_dt = dt
            if chg is not None and abs(chg) > 1e-6:
                last_chg_bp = round(chg * 100)
                eff_date = dt
        if latest_val is not None and latest_dt:
            policy_rate = {
                "label_zh": "现金利率目标 (Cash Rate)",
                "label_en": "Cash Rate Target",
                "value": round(latest_val, 2),
                "change_bp": last_chg_bp,
                "effective_date": eff_date or latest_dt,
                "as_of": latest_dt,
                "cadence": "daily",
                "source": "Reserve Bank of Australia",
            }
    except Exception as e:
        logger.warning(f"[GlobalRates] AU RBA F1 failed: {e}")

    # 2. RBA F2 Government Bond Yields (2Y, 3Y, 5Y, 10Y)
    try:
        text = _http_get_text("https://www.rba.gov.au/statistics/tables/csv/f2-data.csv")
        rows: List[Tuple[str, List[Optional[float]]]] = []
        for line in text.splitlines():
            if not row_re.match(line):
                continue
            parts = line.split(",")
            dt = _parse_dmy_date(parts[0])
            if not dt or len(parts) < 5:
                continue
            vals = [_safe_num(parts[i]) for i in (1, 2, 3, 4)]
            if any(v is not None for v in vals):
                rows.append((dt, vals))

        if rows:
            latest_dt, latest_vals = rows[-1]
            prev_vals = rows[-2][1] if len(rows) >= 2 else latest_vals
            tenors = ["2Y", "3Y", "5Y", "10Y"]
            items: List[Dict[str, Any]] = []
            for idx, tenor in enumerate(tenors):
                lv = latest_vals[idx]
                if lv is None:
                    continue
                pv = prev_vals[idx] if prev_vals[idx] is not None else lv
                items.append({
                    "tenor": tenor,
                    "yield": round(lv, 3),
                    "change_bp": round((lv - pv) * 100, 1),
                })
            if items:
                y10 = next((it["yield"] for it in items if it["tenor"] == "10Y"), None)
                bonds = {
                    "title_zh": "澳大利亚国债收益率",
                    "title_en": "Australian Gov. Bond Yields",
                    "as_of": latest_dt,
                    "cadence": "daily",
                    "source": "Reserve Bank of Australia",
                    "items": items,
                    "spread": _build_spread(items, "10Y", "2Y"),
                    "y10": y10,
                }
    except Exception as e:
        logger.warning(f"[GlobalRates] AU RBA F2 failed: {e}")

    return {
        "code": "AU",
        "flag": "🇦🇺",
        "name_zh": "澳大利亚",
        "name_en": "Australia",
        "short_zh": "澳大利亚",
        "short_en": "AU",
        "central_bank_zh": "澳洲联储 (RBA)",
        "central_bank_en": "Reserve Bank of Australia (RBA)",
        "policy_rate": policy_rate,
        "bonds": bonds,
    }


def _fetch_ca() -> Dict[str, Any]:
    policy_rate: Optional[Dict[str, Any]] = None
    bonds: Optional[Dict[str, Any]] = None

    # 1. BoC Overnight Target Rate (V39079)
    try:
        data = _http_get_json("https://www.bankofcanada.ca/valet/observations/V39079/json?recent=400")
        obs = data.get("observations") or []
        series: List[Tuple[str, float]] = []
        for row in obs:
            dt = str(row.get("d") or "").strip()[:10]
            val = _safe_num((row.get("V39079") or {}).get("v"))
            if dt and val is not None:
                series.append((dt, val))
        series.sort(key=lambda x: x[0])
        if series:
            change_bp, eff_date = _compute_last_step_change(series)
            policy_rate = {
                "label_zh": "隔夜目标利率",
                "label_en": "Overnight Target Rate",
                "value": round(series[-1][1], 2),
                "change_bp": change_bp,
                "effective_date": eff_date,
                "as_of": series[-1][0],
                "cadence": "daily",
                "source": "Bank of Canada",
            }
    except Exception as e:
        logger.warning(f"[GlobalRates] CA BoC policy rate failed: {e}")

    # 2. GoC Bond Yields (2Y, 5Y, 10Y, LONG/30Y)
    try:
        codes = "BD.CDN.2YR.DQ.YLD,BD.CDN.5YR.DQ.YLD,BD.CDN.10YR.DQ.YLD,BD.CDN.LONG.DQ.YLD"
        data = _http_get_json(f"https://www.bankofcanada.ca/valet/observations/{codes}/json?recent=5")
        obs = sorted(data.get("observations") or [], key=lambda x: str(x.get("d") or ""))
        if obs:
            tenor_map = [
                ("BD.CDN.2YR.DQ.YLD", "2Y"),
                ("BD.CDN.5YR.DQ.YLD", "5Y"),
                ("BD.CDN.10YR.DQ.YLD", "10Y"),
                ("BD.CDN.LONG.DQ.YLD", "30Y"),
            ]
            items: List[Dict[str, Any]] = []
            as_of: Optional[str] = None
            for code, tenor in tenor_map:
                pts: List[Tuple[str, float]] = []
                for row in obs:
                    dt = str(row.get("d") or "").strip()[:10]
                    val = _safe_num((row.get(code) or {}).get("v"))
                    if dt and val is not None:
                        pts.append((dt, val))
                if not pts:
                    continue
                latest_dt, latest_val = pts[-1]
                prev_val = pts[-2][1] if len(pts) >= 2 else latest_val
                if as_of is None or latest_dt > as_of:
                    as_of = latest_dt
                items.append({
                    "tenor": tenor,
                    "yield": round(latest_val, 3),
                    "change_bp": round((latest_val - prev_val) * 100, 1),
                })
            if items:
                y10 = next((it["yield"] for it in items if it["tenor"] == "10Y"), None)
                bonds = {
                    "title_zh": "加拿大国债收益率 (GoC)",
                    "title_en": "Canada Gov. Bond Yields (GoC)",
                    "as_of": as_of,
                    "cadence": "daily",
                    "source": "Bank of Canada",
                    "items": items,
                    "spread": _build_spread(items, "10Y", "2Y"),
                    "y10": y10,
                }
    except Exception as e:
        logger.warning(f"[GlobalRates] CA BoC bonds failed: {e}")

    return {
        "code": "CA",
        "flag": "🇨🇦",
        "name_zh": "加拿大",
        "name_en": "Canada",
        "short_zh": "加拿大",
        "short_en": "CA",
        "central_bank_zh": "加拿大央行 (BOC)",
        "central_bank_en": "Bank of Canada (BOC)",
        "policy_rate": policy_rate,
        "bonds": bonds,
    }


def _fetch_kr() -> Dict[str, Any]:
    policy_rate: Optional[Dict[str, Any]] = None
    bonds: Optional[Dict[str, Any]] = None

    # 1. South Korea Overnight Call Rate (FRED OECD monthly)
    try:
        series = _fetch_fred_monthly("IRSTCI01KRM156N")
        latest_dt, latest_val = series[-1]
        prev_val = series[-2][1] if len(series) >= 2 else latest_val
        policy_rate = {
            "label_zh": "短期拆借利率 (月均)",
            "label_en": "Overnight Call Rate (Monthly)",
            "value": round(latest_val, 2),
            "change_bp": round((latest_val - prev_val) * 100, 1),
            "effective_date": latest_dt[:7],
            "as_of": latest_dt[:7],
            "cadence": "monthly",
            "source": "FRED / OECD (BOK)",
        }
    except Exception as e:
        logger.warning(f"[GlobalRates] KR short rate failed: {e}")

    # 2. South Korea 10Y Gov Bond Yield (FRED OECD monthly)
    try:
        series = _fetch_fred_monthly("IRLTLT01KRM156N")
        latest_dt, latest_val = series[-1]
        prev_val = series[-2][1] if len(series) >= 2 else latest_val
        bonds = {
            "title_zh": "韩国 10Y 国债收益率 (月度)",
            "title_en": "South Korea 10Y Gov. Bond (Monthly)",
            "as_of": latest_dt[:7],
            "cadence": "monthly",
            "source": "FRED / OECD",
            "items": [
                {
                    "tenor": "10Y",
                    "yield": round(latest_val, 3),
                    "change_bp": round((latest_val - prev_val) * 100, 1),
                }
            ],
            "spread": None,
            "y10": round(latest_val, 3),
        }
    except Exception as e:
        logger.warning(f"[GlobalRates] KR 10Y yield failed: {e}")

    return {
        "code": "KR",
        "flag": "🇰🇷",
        "name_zh": "韩国",
        "name_en": "South Korea",
        "short_zh": "韩国",
        "short_en": "KR",
        "central_bank_zh": "韩国央行 (BOK)",
        "central_bank_en": "Bank of Korea (BOK)",
        "policy_rate": policy_rate,
        "bonds": bonds,
    }


_FETCHERS: List[Tuple[str, Callable[[], Dict[str, Any]]]] = [
    ("EU", _fetch_eu),
    ("JP", _fetch_jp),
    ("UK", _fetch_uk),
    ("AU", _fetch_au),
    ("CA", _fetch_ca),
    ("KR", _fetch_kr),
]


class GlobalRates:
    """全球主要经济体央行利率与国债收益率聚合器"""

    @staticmethod
    @cached("market_western:global_rates_v1", ttl=21600, stale_ttl=86400 * 7)
    def get_global_rates() -> Dict[str, Any]:
        countries: Dict[str, Dict[str, Any]] = {}
        with ThreadPoolExecutor(max_workers=6, thread_name_prefix="global-rates") as pool:
            future_map = {code: pool.submit(fn) for code, fn in _FETCHERS}
            for code, fut in future_map.items():
                try:
                    countries[code] = fut.result(timeout=25)
                except Exception as e:
                    logger.error(f"[GlobalRates] {code} failed: {e}")
                    countries[code] = {"code": code, "error": str(e)}

        return {
            "updated_at": get_beijing_time().strftime("%Y-%m-%d %H:%M:%S"),
            "order": COUNTRY_ORDER,
            "countries": countries,
        }
