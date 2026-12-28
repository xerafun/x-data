"""
AI 产业链 7 层历史走势对比与多周期收益聚合服务

数据来源：
- 腾讯前复权日线接口（ifzq.gtimg.cn）：
  - 美股（L0~L5 + QQQ 基准）：usfqkline
  - A 股（L6 核心龙头）：fqkline
- 缓存策略：1 小时热缓存 + 7 天过期兜底，避免页面切换重复打上游。
"""

import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional, Tuple

import requests

from ...core.cache import cached
from ...core.logger import logger
from ...core.utils import get_beijing_time, safe_float

US_KLINE_URL = "https://web.ifzq.gtimg.cn/appstock/app/usfqkline/get"
CN_KLINE_URL = "https://web.ifzq.gtimg.cn/appstock/app/fqkline/get"

AI_LAYER_DEFS: List[Dict[str, Any]] = [
    {
        "code": "L0",
        "name": "L0 能源电力",
        "name_en": "L0 Power",
        "color": "#10b981",
        "is_benchmark": False,
        "tickers": [("GEV", "usGEV.N"), ("CEG", "usCEG.OQ"), ("VST", "usVST.N"), ("ETN", "usETN.N")],
    },
    {
        "code": "L1",
        "name": "L1 算力芯片",
        "name_en": "L1 Compute",
        "color": "#2563eb",
        "is_benchmark": False,
        "tickers": [
            ("NVDA", "usNVDA.OQ"),
            ("AMD", "usAMD.OQ"),
            ("AVGO", "usAVGO.OQ"),
            ("ARM", "usARM.OQ"),
            ("MRVL", "usMRVL.OQ"),
            ("SMH", "usSMH.OQ"),
            ("SOXX", "usSOXX.OQ"),
        ],
    },
    {
        "code": "L2",
        "name": "L2 存储代工",
        "name_en": "L2 Memory/Foundry",
        "color": "#0ea5e9",
        "is_benchmark": False,
        "tickers": [
            ("MU", "usMU.OQ"),
            ("TSM", "usTSM.N"),
            ("ASML", "usASML.OQ"),
            ("ANET", "usANET.N"),
            ("000660.KS", "kr:000660"),
            ("005930.KS", "kr:005930"),
            ("285A.T", "jp:285A.T"),
            ("SNDK", "usSNDK.OQ"),
        ],
    },
    {
        "code": "L3",
        "name": "L3 服务器液冷",
        "name_en": "L3 Servers/Cooling",
        "color": "#f59e0b",
        "is_benchmark": False,
        "tickers": [("SMCI", "usSMCI.OQ"), ("VRT", "usVRT.N"), ("DELL", "usDELL.N")],
    },
    {
        "code": "L4",
        "name": "L4 云计算与超算",
        "name_en": "L4 Cloud & Hyperscale",
        "color": "#6366f1",
        "is_benchmark": False,
        "tickers": [
            ("MSFT", "usMSFT.OQ"),
            ("GOOGL", "usGOOGL.OQ"),
            ("AMZN", "usAMZN.OQ"),
            ("META", "usMETA.OQ"),
            ("ORCL", "usORCL.N"),
            ("SPCX", "usSPCX.OQ"),
        ],
    },
    {
        "code": "L5",
        "name": "L5 模型与软件",
        "name_en": "L5 Models & Software",
        "color": "#a855f7",
        "is_benchmark": False,
        "tickers": [
            ("ANT", "usANT.OQ"),
            ("PLTR", "usPLTR.OQ"),
            ("NOW", "usNOW.N"),
            ("CRM", "usCRM.N"),
        ],
    },
    {
        "code": "L6",
        "name": "L6 A股核心",
        "name_en": "L6 CN Core",
        "color": "#ef4444",
        "is_benchmark": False,
        "tickers": [
            ("688256", "sh688256"),
            ("688041", "sh688041"),
            ("300308", "sz300308"),
            ("300502", "sz300502"),
            ("601138", "sh601138"),
            ("000977", "sz000977"),
            ("300476", "sz300476"),
            ("002230", "sz002230"),
            ("688825", "sh688825"),
        ],
    },
    {
        "code": "QQQ",
        "name": "纳指100 (QQQ)",
        "name_en": "Nasdaq 100 (QQQ)",
        "color": "#64748b",
        "is_benchmark": True,
        "tickers": [("QQQ", "usQQQ.OQ")],
    },
]

REQUEST_HEADERS = {
    "User-Agent": "Mozilla/5.0 (compatible; DataXeraFun/1.0)",
    "Referer": "https://gu.qq.com/",
}


def _fetch_tencent_daily_kline(tencent_code: str, days: int = 265) -> List[Tuple[str, float]]:
    """拉取单个标的的前复权日线收盘价序列 [(YYYY-MM-DD, close), ...]"""
    is_us = tencent_code.startswith("us")
    url = US_KLINE_URL if is_us else CN_KLINE_URL
    params = {"param": f"{tencent_code},day,,,{days},qfq"}

    for attempt in range(2):
        try:
            resp = requests.get(url, params=params, headers=REQUEST_HEADERS, timeout=6)
            if resp.status_code != 200:
                if attempt == 0:
                    time.sleep(0.3)
                    continue
                return []
            payload = resp.json()
            node = (payload.get("data") or {}).get(tencent_code) or {}
            rows = node.get("qfqday") or node.get("day") or []
            out: List[Tuple[str, float]] = []
            for row in rows:
                if not isinstance(row, list) or len(row) < 3:
                    continue
                dt = str(row[0]).strip()[:10]
                close = safe_float(row[2])
                if len(dt) == 10 and close is not None and close > 0:
                    out.append((dt, float(close)))
            if out:
                out.sort(key=lambda x: x[0])
                # 去重同日
                dedup: Dict[str, float] = {}
                for dt, close in out:
                    dedup[dt] = close
                return sorted(dedup.items(), key=lambda x: x[0])
        except Exception as exc:
            if attempt == 0:
                time.sleep(0.3)
                continue
            logger.debug(f"[AILayers] {tencent_code} 日线拉取失败: {exc}")
    return []


def _close_at_or_before(series: List[Tuple[str, float]], target_date: str) -> Optional[float]:
    """返回 target_date 当天或之前最近的收盘价；若序列起点略晚于目标日则取首日收盘价"""
    if not series:
        return None
    chosen: Optional[float] = None
    for dt, val in series:
        if dt <= target_date:
            chosen = val
        else:
            break
    if chosen is None:
        return series[0][1]
    return chosen


def _close_at_or_before_strict(
    series: List[Tuple[str, float]],
    target_date: str,
    max_lag_days: int = 15,
) -> Optional[float]:
    """返回 target_date 当天或之前最近的收盘价；若上市日明显晚于目标日（新股），返回 None"""
    if not series:
        return None
    chosen: Optional[float] = None
    for dt, val in series:
        if dt <= target_date:
            chosen = val
        else:
            break
    if chosen is None:
        try:
            first_dt = datetime.strptime(series[0][0], "%Y-%m-%d")
            target_dt = datetime.strptime(target_date, "%Y-%m-%d")
            if (first_dt - target_dt).days <= max_lag_days:
                return series[0][1]
        except ValueError:
            pass
        return None
    return chosen


def _compute_period_returns(series: List[Tuple[str, float]]) -> Dict[str, Optional[float]]:
    """计算单个收盘/净值序列的多周期涨跌幅 (%)，对新上市标的严格返回 None"""
    empty: Dict[str, Optional[float]] = {
        "5D": None,
        "20D": None,
        "1M": None,
        "3M": None,
        "6M": None,
        "YTD": None,
        "1Y": None,
    }
    if len(series) < 2:
        return empty

    latest_date_str, latest_val = series[-1]
    if latest_val <= 0:
        return empty

    def _pct(base: Optional[float]) -> Optional[float]:
        if base is None or base <= 0:
            return None
        return round((latest_val - base) / base * 100.0, 2)

    try:
        ref_dt = datetime.strptime(latest_date_str, "%Y-%m-%d")
    except ValueError:
        return empty

    base_5d = series[-6][1] if len(series) >= 6 else None
    base_20d = series[-21][1] if len(series) >= 21 else None
    base_1m = _close_at_or_before_strict(series, (ref_dt - timedelta(days=30)).strftime("%Y-%m-%d"))
    base_3m = _close_at_or_before_strict(series, (ref_dt - timedelta(days=90)).strftime("%Y-%m-%d"))
    base_6m = _close_at_or_before_strict(series, (ref_dt - timedelta(days=180)).strftime("%Y-%m-%d"))
    base_ytd = _close_at_or_before_strict(series, f"{ref_dt.year - 1}-12-31")
    base_1y = _close_at_or_before_strict(series, (ref_dt - timedelta(days=365)).strftime("%Y-%m-%d"))

    return {
        "5D": _pct(base_5d),
        "20D": _pct(base_20d),
        "1M": _pct(base_1m),
        "3M": _pct(base_3m),
        "6M": _pct(base_6m),
        "YTD": _pct(base_ytd),
        "1Y": _pct(base_1y),
    }


def _build_equal_weight_index(
    ticker_series_list: List[List[Tuple[str, float]]],
    unified_dates: List[str],
) -> List[List[Any]]:
    """构建层内等权链式日收益净值序列（起点基准 100.0；新股上市前不稀释，上市日起平滑并入）"""
    valid = [s for s in ticker_series_list if len(s) >= 2]
    if not valid or not unified_dates:
        return []

    aligned_closes: List[List[Optional[float]]] = []
    for series in valid:
        first_dt = series[0][0]
        dt_map = {dt: val for dt, val in series}
        last_val: Optional[float] = None
        closes: List[Optional[float]] = []
        for dt in unified_dates:
            if dt < first_dt:
                closes.append(None)
                continue
            if dt in dt_map and dt_map[dt] > 0:
                last_val = dt_map[dt]
            closes.append(last_val)
        aligned_closes.append(closes)

    if not aligned_closes:
        return []

    idx_val = 100.0
    history: List[List[Any]] = [[unified_dates[0], round(idx_val, 3)]]
    for i in range(1, len(unified_dates)):
        daily_rets: List[float] = []
        for closes in aligned_closes:
            prev_c = closes[i - 1]
            curr_c = closes[i]
            if prev_c is not None and curr_c is not None and prev_c > 0 and curr_c > 0:
                daily_rets.append(curr_c / prev_c - 1.0)
        if daily_rets:
            idx_val *= (1.0 + sum(daily_rets) / float(len(daily_rets)))
        history.append([unified_dates[i], round(idx_val, 3)])
    return history


def _fetch_daily_kline(tcode: str, count: int = 265) -> List[Tuple[str, float]]:
    if tcode.startswith("kr:"):
        from .asia_memory import fetch_naver_daily_kline
        return fetch_naver_daily_kline(tcode[3:], is_kr=True, days=395)
    if tcode.startswith("jp:"):
        from .asia_memory import fetch_naver_daily_kline
        return fetch_naver_daily_kline(tcode[3:], is_kr=False, days=395)
    return _fetch_tencent_daily_kline(tcode, count)


class AILayersComparison:
    """AI 产业链 7 层历史走势对比与个股多周期收益聚合器"""

    @staticmethod
    @cached(
        "ai:layers_comparison_v4",
        ttl=3600,
        stale_ttl=86400 * 7,
        sync_on_cold=True,
    )
    def get_layers_comparison() -> Dict[str, Any]:
        # 1. 去重并发拉取全量成分股 + QQQ 日线
        unique_targets: Dict[str, str] = {}
        for layer in AI_LAYER_DEFS:
            for sym, tcode in layer["tickers"]:
                unique_targets[sym] = tcode

        series_map: Dict[str, List[Tuple[str, float]]] = {}
        with ThreadPoolExecutor(max_workers=6, thread_name_prefix="ai-kline") as pool:
            futures = {
                sym: pool.submit(_fetch_daily_kline, tcode, 265)
                for sym, tcode in unique_targets.items()
            }
            for sym, fut in futures.items():
                try:
                    data = fut.result()
                    if data:
                        series_map[sym] = data
                except Exception as exc:
                    logger.debug(f"[AILayers] {sym} 任务异常: {exc}")

        if len(series_map) < 5:
            return {"error": "暂未获取到足够的 AI 产业链历史日线数据"}

        # 2. 统一交易日并集（覆盖中美市场交易日，限制在近一年 ~265 根）
        all_dates = sorted({dt for s in series_map.values() for dt, _ in s})
        if not all_dates:
            return {"error": "AI 产业链历史日线日期为空"}

        # 3. 计算个股多周期收益
        stock_returns: Dict[str, Dict[str, Optional[float]]] = {}
        for sym, s in series_map.items():
            if sym == "QQQ":
                continue
            full_rets = _compute_period_returns(s)
            stock_returns[sym] = {
                "5D": full_rets["5D"],
                "20D": full_rets["20D"],
                "YTD": full_rets["YTD"],
                "1Y": full_rets["1Y"],
            }

        # 4. 计算每一层 + QQQ 的等权归一化净值序列与周期收益
        layers_out: List[Dict[str, Any]] = []
        layer_period_avg: Dict[str, Dict[str, Optional[float]]] = {}
        global_latest_date = ""

        for layer_def in AI_LAYER_DEFS:
            code = layer_def["code"]
            member_syms = [sym for sym, _ in layer_def["tickers"]]
            member_series = [series_map[sym] for sym in member_syms if sym in series_map]
            history = _build_equal_weight_index(member_series, all_dates)
            if not history:
                continue

            hist_tuples = [(row[0], float(row[1])) for row in history]
            rets = _compute_period_returns(hist_tuples)
            latest_dt = max(s[-1][0] for s in member_series) if member_series else history[-1][0]
            if latest_dt > global_latest_date:
                global_latest_date = latest_dt

            layers_out.append(
                {
                    "code": code,
                    "name": layer_def["name"],
                    "name_en": layer_def["name_en"],
                    "color": layer_def["color"],
                    "is_benchmark": bool(layer_def.get("is_benchmark", False)),
                    "latest_date": latest_dt,
                    "returns": rets,
                    "history": history,
                }
            )

            if not layer_def.get("is_benchmark", False):
                avgs: Dict[str, Optional[float]] = {}
                for hkey in ("5D", "20D", "YTD", "1Y"):
                    vals = [
                        stock_returns[sym][hkey]
                        for sym in member_syms
                        if sym in stock_returns and stock_returns[sym].get(hkey) is not None
                    ]
                    avgs[hkey] = round(sum(vals) / len(vals), 2) if vals else None
                layer_period_avg[code] = avgs

        if not layers_out:
            return {"error": "AI 产业链层级走势序列构建失败"}

        return {
            "layers": layers_out,
            "stock_returns": stock_returns,
            "layer_period_avg": layer_period_avg,
            "latest_date": global_latest_date,
            "update_time": get_beijing_time().strftime("%Y-%m-%d %H:%M:%S"),
        }
