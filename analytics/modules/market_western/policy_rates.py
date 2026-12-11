"""
美国政策利率（联邦基金目标区间）

主源：FRED 官方序列 DFEDTARU / DFEDTARL（联邦基金目标区间上/下限，日频）。
备源：金十数据美联储利率决议报告（经 AKShare），"今值"为区间上限。
"""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

import pandas as pd

from ...core.cache import cached
from ...core.config import settings
from ...core.logger import logger
from ...core.utils import akshare_call_with_retry, get_beijing_time, safe_float

STALE_DAYS = 45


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

class PolicyRates:
    """美国联邦基金目标利率"""

    @staticmethod
    @cached(
        "market_us:policy_rates_v1",
        ttl=settings.CACHE_TTL["market_overview"],
        stale_ttl=86400 * 7,
        sync_on_cold=True,
    )
    def get_us_policy_rate() -> Dict[str, Any]:
        """获取联邦基金目标区间，并校验数据新鲜度"""
        try:
            result = _fetch_fred_target_bounds() or _fetch_jin10_decision()
            if not result:
                raise ValueError("无法获取美联储目标利率数据")

            observed_at = result.get("latest_observation_date") or result.get("effective_date")
            try:
                observed_date = datetime.strptime(str(observed_at)[:10], "%Y-%m-%d").date()
                is_stale = (get_beijing_time().date() - observed_date) > timedelta(days=STALE_DAYS)
            except (TypeError, ValueError):
                is_stale = True

            result["is_stale"] = is_stale
            result["update_time"] = get_beijing_time().strftime("%Y-%m-%d %H:%M:%S")
            return result

        except Exception as e:
            logger.error(f"获取美联储利率决议失败: {e}")
            return {"error": str(e), "update_time": get_beijing_time().strftime("%Y-%m-%d %H:%M:%S")}
