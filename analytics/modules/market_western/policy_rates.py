"""
美国政策利率（联邦基金目标区间）

数据来源：
1. 美联储官方 FOMC 声明（货币政策 RSS 的最新一条）：决议公布当天即可取到目标区间。
2. FRED 官方序列 DFEDTARU / DFEDTARL（日频）：通常晚 1~2 个交易日才反映新决议，用于历史序列与交叉核对。
两者按生效日期取较新的一份，避免 FRED 滞后期间显示加息前的旧区间。
3. 备源：金十数据美联储利率决议报告（经 AKShare），"今值"为区间上限。
"""

import html
import re
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from email.utils import parsedate_to_datetime
from typing import Any, Dict, List, Optional, Tuple
from zoneinfo import ZoneInfo

import pandas as pd

from ...core.cache import cached
from ...core.config import settings
from ...core.logger import logger
from ...core.utils import akshare_call_with_retry, get_beijing_time, safe_float

STALE_DAYS = 45
FOMC_RSS_URL = "https://www.federalreserve.gov/feeds/press_monetary.xml"

RATE_TOKEN = r"(\d+(?:-\d+/\d+)?|\d+/\d+)"
FRACTION_MAP = {"1/2": 0.5, "1/4": 0.25, "3/4": 0.75, "1/8": 0.125}


def _parse_rate_token(token: str) -> Optional[float]:
    """把 FOMC 声明中的英文分数利率解析为百分比数值，如 4-1/4 -> 4.25"""
    try:
        if "-" in token:
            whole, fraction = token.split("-", 1)
            return float(whole) + FRACTION_MAP[fraction]
        if "/" in token:
            return FRACTION_MAP[token]
        return float(token)
    except (KeyError, ValueError):
        return None


def _parse_fomc_statement(text: str) -> Optional[Dict[str, Any]]:
    """从 FOMC 声明正文中解析目标区间、调整方向与幅度"""
    plain = html.unescape(re.sub(r"<[^>]+>", " ", text))
    plain = re.sub(r"\s+", " ", plain)
    match = re.search(
        r"decided to (raise|lower) the target range for the federal funds rate"
        r" by (1/2|1/4|3/4) percentage point to "
        rf"{RATE_TOKEN} to {RATE_TOKEN} percent"
        r"|decided to maintain the target range for the federal funds rate"
        rf" at {RATE_TOKEN} to {RATE_TOKEN} percent",
        plain,
        re.IGNORECASE,
    )
    if not match:
        return None

    groups = match.groups()
    if groups[0]:
        action, size, lower_token, upper_token = groups[:4]
    else:
        action, size, lower_token, upper_token = "maintain", None, groups[4], groups[5]
    lower = _parse_rate_token(lower_token)
    upper = _parse_rate_token(upper_token)
    if lower is None or upper is None or upper < lower:
        return None

    if action == "raise":
        change_bp = round(FRACTION_MAP[size] * 100)
    elif action == "lower":
        change_bp = -round(FRACTION_MAP[size] * 100)
    else:
        change_bp = 0

    return {
        "target_lower": round(lower, 2),
        "target_upper": round(upper, 2),
        "change_bp": change_bp,
    }


def _fetch_fomc_statement() -> Optional[Dict[str, Any]]:
    """读取美联储官方 RSS 中最新一条 FOMC 声明并解析目标区间"""
    try:
        from curl_cffi import requests as curl_requests

        resp = curl_requests.get(FOMC_RSS_URL, impersonate="chrome120", timeout=8)
        if resp.status_code != 200 or not resp.text:
            return None

        root = ET.fromstring(resp.text)
        link: Optional[str] = None
        published: Optional[datetime] = None
        for item in root.iter():
            if item.tag != "item":
                continue
            fields = {child.tag: (child.text or "").strip() for child in item}
            if fields.get("title") != "Federal Reserve issues FOMC statement":
                continue
            link = fields.get("link")
            published_raw = fields.get("pubDate")
            if published_raw:
                try:
                    published = parsedate_to_datetime(published_raw)
                except (TypeError, ValueError):
                    published = None
            break
        if not link:
            return None

        page = curl_requests.get(link, impersonate="chrome120", timeout=8)
        if page.status_code != 200 or not page.text:
            return None
        parsed = _parse_fomc_statement(page.text)
        if not parsed:
            return None

        effective_date = (
            published.astimezone(ZoneInfo("America/New_York")).strftime("%Y-%m-%d")
            if published
            else link.rsplit("monetary", 1)[-1][:8]
        )
        if len(effective_date) == 8 and effective_date.isdigit():
            effective_date = f"{effective_date[:4]}-{effective_date[4:6]}-{effective_date[6:]}"

        return {
            **parsed,
            "effective_date": effective_date,
            "latest_observation_date": effective_date,
            "source": "美联储 FOMC 声明",
            "history": [],
        }
    except Exception as e:
        logger.debug(f"[PolicyRates] FOMC 声明拉取跳过: {e}")
        return None


def _pick_fresher_result(
    fomc: Optional[Dict[str, Any]], fred: Optional[Dict[str, Any]]
) -> Optional[Dict[str, Any]]:
    """按生效日期在 FOMC 声明与 FRED 序列之间取较新的一份，同日优先保留含历史序列的 FRED"""
    if fomc and fred:
        if str(fred["effective_date"]) >= str(fomc["effective_date"]):
            return fred
        return fomc
    return fomc or fred


def _fetch_fred_series(series_id: str) -> Optional[pd.DataFrame]:
    """拉取并清洗单条 FRED 日频序列"""
    try:
        from curl_cffi import requests as curl_requests
        import io

        url = f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={series_id}"
        resp = curl_requests.get(url, impersonate="chrome120", timeout=8)
        if resp.status_code != 200 or not resp.text:
            return None
        frame = pd.read_csv(io.StringIO(resp.text))
        if frame.shape[1] < 2:
            return None
        frame.columns = ["date", "value"]
        frame["value"] = pd.to_numeric(frame["value"], errors="coerce")
        frame = frame.dropna(subset=["date", "value"])
        frame = frame[frame["value"] >= 0]
        if frame.empty:
            return None
        return frame.reset_index(drop=True)
    except Exception as e:
        logger.debug(f"[PolicyRates] FRED {series_id} 拉取跳过: {e}")
        return None


def _fetch_fred_target_bounds() -> Optional[Dict[str, Any]]:
    """从 FRED 拉取联邦基金目标区间上下限及最近一次调整"""
    try:
        with ThreadPoolExecutor(max_workers=2, thread_name_prefix="fred-target") as pool:
            upper_future = pool.submit(_fetch_fred_series, "DFEDTARU")
            lower_future = pool.submit(_fetch_fred_series, "DFEDTARL")
            upper_frame = upper_future.result(timeout=20)
            lower_frame = lower_future.result(timeout=20)

        if upper_frame is None or lower_frame is None:
            return None

        latest_date = str(upper_frame.iloc[-1]["date"])[:10]
        upper = float(upper_frame.iloc[-1]["value"])
        lower_match = lower_frame[lower_frame["date"].astype(str).str[:10] == latest_date]
        if lower_match.empty:
            return None
        lower = float(lower_match.iloc[-1]["value"])

        # 最近一次上限变动，即为最近一次议息会议的实际生效调整
        changed = upper_frame[upper_frame["value"] != upper_frame["value"].shift(1)]
        if len(changed) >= 2:
            current_row = changed.iloc[-1]
            previous_row = changed.iloc[-2]
            change_bp = round((float(current_row["value"]) - float(previous_row["value"])) * 100)
            effective_date = str(current_row["date"])[:10]
        else:
            change_bp = 0
            effective_date = latest_date

        history: List[Dict[str, Any]] = []
        lower_by_date = lower_frame.set_index(lower_frame["date"].astype(str).str[:10])["value"]
        for _, row in changed.tail(6).iloc[::-1].iterrows():
            row_upper = float(row["value"])
            row_date = str(row["date"])[:10]
            row_lower = lower_by_date.get(row_date)
            history.append(
                {
                    "date": row_date,
                    "upper": row_upper,
                    "lower": round(float(row_lower), 2) if row_lower is not None else None,
                }
            )

        return {
            "target_upper": round(upper, 2),
            "target_lower": round(lower, 2),
            "change_bp": change_bp,
            "effective_date": effective_date,
            "latest_observation_date": latest_date,
            "source": "FRED · DFEDTARU / DFEDTARL",
            "is_snapshot": False,
            "history": history,
        }
    except Exception as e:
        logger.debug(f"[PolicyRates] FRED 目标区间拉取跳过: {e}")
        return None


def _fetch_jin10_decision() -> Optional[Dict[str, Any]]:
    """从金十决议报告还原目标区间（今值为上限，标准宽度 25bp）"""
    try:
        import akshare as ak

        df = akshare_call_with_retry(ak.macro_bank_usa_interest_rate, max_retries=3)
        if df is None or df.empty:
            return None
        df = df.dropna(subset=["今值"]).copy()
        if df.empty:
            return None
        df = df.sort_values("日期")

        latest = df.iloc[-1]
        upper = safe_float(latest["今值"], default=None)
        if upper is None:
            return None
        previous_upper = safe_float(df.iloc[-2]["今值"], default=None) if len(df) > 1 else None
        reference = safe_float(latest["前值"], default=None)
        if reference is None:
            reference = previous_upper
        change_bp = round((upper - reference) * 100) if reference is not None else None

        return {
            "target_upper": upper,
            "target_lower": round(upper - 0.25, 2),
            "change_bp": change_bp,
            "effective_date": str(latest["日期"])[:10],
            "latest_observation_date": str(latest["日期"])[:10],
            "source": "金十数据 · 美联储利率决议",
            "history": [],
        }
    except Exception as e:
        logger.debug(f"[PolicyRates] 金十决议兜底跳过: {e}")
        return None

def _extract_latest_rate_point(frame: Optional[pd.DataFrame]) -> Optional[Dict[str, Any]]:
    """提取最新一期利率与较上一期 bp 变动"""
    if frame is None or frame.empty:
        return None
    latest = frame.iloc[-1]
    rate = round(float(latest["value"]), 2)
    date_str = str(latest["date"])[:10]
    change_bp = 0
    if len(frame) >= 2:
        prev_rate = float(frame.iloc[-2]["value"])
        change_bp = round((float(latest["value"]) - prev_rate) * 100)
    return {
        "rate": rate,
        "change_bp": change_bp,
        "date": date_str,
    }


def _fetch_us_lending_rates() -> Dict[str, Any]:
    """从 FRED 并行拉取美国最优惠贷款利率 (DPRIME) 与 30 年固定房贷利率 (MORTGAGE30US)"""
    lending: Dict[str, Any] = {}
    try:
        with ThreadPoolExecutor(max_workers=2, thread_name_prefix="fred-lending") as pool:
            prime_future = pool.submit(_fetch_fred_series, "DPRIME")
            mortgage_future = pool.submit(_fetch_fred_series, "MORTGAGE30US")
            prime_point = _extract_latest_rate_point(prime_future.result(timeout=20))
            mortgage_point = _extract_latest_rate_point(mortgage_future.result(timeout=20))
        if prime_point:
            lending["prime"] = prime_point
        if mortgage_point:
            lending["mortgage_30y"] = mortgage_point
    except Exception as e:
        logger.debug(f"[PolicyRates] 美国贷款基准利率拉取跳过: {e}")
    return lending


class PolicyRates:
    """美国联邦基金目标利率"""

    @staticmethod
    @cached(
        "market_us:policy_rates_v3",
        ttl=settings.CACHE_TTL["market_overview"],
        stale_ttl=86400 * 7,
        sync_on_cold=True,
    )
    def get_us_policy_rate() -> Dict[str, Any]:
        """获取联邦基金目标区间与美国贷款基准利率，并校验数据新鲜度"""
        try:
            with ThreadPoolExecutor(max_workers=3, thread_name_prefix="policy-rate") as pool:
                fomc_future = pool.submit(_fetch_fomc_statement)
                fred_future = pool.submit(_fetch_fred_target_bounds)
                lending_future = pool.submit(_fetch_us_lending_rates)
                fomc_result = fomc_future.result()
                fred_result = fred_future.result()
                try:
                    lending_rates = lending_future.result() or {}
                except Exception:
                    lending_rates = {}
                result = _pick_fresher_result(fomc_result, fred_result)
                if result is fomc_result and fred_result:
                    result["history"] = [
                        {
                            "date": fomc_result["effective_date"],
                            "upper": fomc_result["target_upper"],
                            "lower": fomc_result["target_lower"],
                        }
                    ] + [
                        item
                        for item in fred_result.get("history", [])
                        if str(item["date"]) < str(fomc_result["effective_date"])
                    ]

            if not result:
                result = _fetch_jin10_decision()
            if not result:
                raise ValueError("无法获取美联储目标利率数据")

            observed_at = result.get("latest_observation_date") or result.get("effective_date")
            try:
                observed_date = datetime.strptime(str(observed_at)[:10], "%Y-%m-%d").date()
                is_stale = (get_beijing_time().date() - observed_date) > timedelta(days=STALE_DAYS)
            except (TypeError, ValueError):
                is_stale = True

            result["is_stale"] = is_stale
            result["lending_rates"] = lending_rates
            result["update_time"] = get_beijing_time().strftime("%Y-%m-%d %H:%M:%S")
            return result

        except Exception as e:
            logger.error(f"获取美联储利率决议失败: {e}")
            return {"error": str(e), "update_time": get_beijing_time().strftime("%Y-%m-%d %H:%M:%S")}
