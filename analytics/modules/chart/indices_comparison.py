"""
全球主要国家与地区市场指数对比模块
支持各国家与地区核心大盘指数的历史日线收盘价获取、多周期收益率计算、百分比归一化对比
"""

from typing import Dict, Any, List, Optional
from datetime import datetime, timedelta
import re
import threading
import time
import pytz
import numpy as np
import pandas as pd
import akshare as ak
import requests

from ...core.cache import cached
from ...core.utils import safe_float, akshare_call_with_retry
from ...core.logger import logger

_EM_KLINE_LOCK = threading.Lock()
_EM_KLINE_COOLDOWN_UNTIL = 0.0
_EM_KLINE_COOLDOWN_SECONDS = 1800

# 17 大核心指数与资产元数据配置
INDEX_CONFIGS = [
    {
        "code": "NDX",
        "name": "纳指100",
        "full_name": "纳斯达克100",
        "region": "US",
        "flag": "",
        "color": "#2563EB",  # 美股-科技蓝 (QDII tag-us 蓝)
        "default_selected": True,
        "type": "us",
        "symbol": ".NDX",
    },
    {
        "code": "SP500",
        "name": "标普500",
        "full_name": "标普500",
        "region": "US",
        "flag": "",
        "color": "#3B82F6",  # 美股-明蓝
        "default_selected": False,
        "type": "us",
        "symbol": ".INX",
    },
    {
        "code": "DJI",
        "name": "道琼斯",
        "full_name": "道琼斯工业平均指数",
        "region": "US",
        "flag": "",
        "color": "#6366F1",  # 美股-靛青蓝
        "default_selected": False,
        "type": "us",
        "symbol": ".DJI",
    },
    {
        "code": "SH000300",
        "name": "沪深300",
        "full_name": "沪深300指数",
        "region": "CN",
        "flag": "",
        "color": "#DE2910",  # A股-中国红 (QDII tag-cn 红)
        "default_selected": False,
        "type": "cn",
        "symbol": "sh000300",
    },
    {
        "code": "SH000001",
        "name": "上证指数",
        "full_name": "上证综合指数",
        "region": "CN",
        "flag": "",
        "color": "#EF4444",  # A股-朱红
        "default_selected": True,
        "type": "cn",
        "symbol": "sh000001",
    },
    {
        "code": "SH000688",
        "name": "科创50",
        "full_name": "科创50指数",
        "region": "CN",
        "flag": "",
        "color": "#F43F5E",  # A股-玫瑰红
        "default_selected": False,
        "type": "cn",
        "symbol": "sh000688",
    },
    {
        "code": "TWII",
        "name": "中国台湾加权",
        "full_name": "中国台湾加权指数",
        "region": "TW",
        "flag": "",
        "color": "#E11D48",  # 台湾-宝石红 (红色系高对比度)
        "default_selected": False,
        "type": "global",
        "symbol": "中国台湾加权指数",
    },
    {
        "code": "HSI",
        "name": "恒生指数",
        "full_name": "香港恒生指数",
        "region": "HK",
        "flag": "",
        "color": "#9333EA",  # 港股-经典紫 (QDII tag-hk 紫)
        "default_selected": False,
        "type": "hk",
        "symbol": "HSI",
    },
    {
        "code": "HSTECH",
        "name": "恒生科技",
        "full_name": "恒生科技指数",
        "region": "HK",
        "flag": "",
        "color": "#A855F7",  # 港股-科技亮紫
        "default_selected": True,
        "type": "hk",
        "symbol": "HSTECH",
    },
    {
        "code": "XAU",
        "name": "黄金",
        "full_name": "现货黄金 (伦敦金)",
        "region": "GLOBAL",
        "flag": "",
        "color": "#EAB308",  # 黄金-经典金黄 (大类资产高对比度)
        "default_selected": True,
        "type": "gold",
        "symbol": "XAU",
    },
    {
        "code": "N225",
        "name": "日经225",
        "full_name": "日经225指数",
        "region": "JP",
        "flag": "",
        "color": "#F97316",  # 亚太-暖橙 (QDII tag-other 橙)
        "default_selected": False,
        "type": "global",
        "symbol": "日经225指数",
    },
    {
        "code": "KOSPI",
        "name": "韩国综合",
        "full_name": "首尔综合指数",
        "region": "KR",
        "flag": "",
        "color": "#EA580C",  # 亚太-深橙红 (日韩系高对比度)
        "default_selected": False,
        "type": "global",
        "symbol": "首尔综合指数",
    },
    {
        "code": "DAX",
        "name": "德国DAX",
        "full_name": "德国DAX30指数",
        "region": "DE",
        "flag": "",
        "color": "#0284C7",  # 欧洲-天青蓝
        "default_selected": False,
        "type": "global",
        "symbol": "德国DAX 30种股价指数",
    },
    {
        "code": "FTSE",
        "name": "英国富时",
        "full_name": "英国富时100指数",
        "region": "UK",
        "flag": "",
        "color": "#0D9488",  # 欧洲-松石青
        "default_selected": False,
        "type": "global",
        "symbol": "英国富时100指数",
    },
    {
        "code": "CAC",
        "name": "法国CAC",
        "full_name": "法国CAC40指数",
        "region": "FR",
        "flag": "",
        "color": "#0891B2",  # 欧洲-海青
        "default_selected": False,
        "type": "global",
        "symbol": "法CAC40指数",
    },
    {
        "code": "SENSEX",
        "name": "印度SENSEX",
        "full_name": "印度孟买SENSEX指数",
        "region": "IN",
        "flag": "",
        "color": "#D97706",  # 新兴-琥珀金
        "default_selected": False,
        "type": "global",
        "symbol": "印度孟买SENSEX指数",
    },
    {
        "code": "VNINDEX",
        "name": "越南胡志明",
        "full_name": "越南胡志明综合指数",
        "region": "VN",
        "flag": "",
        "color": "#10B981",  # 新兴东盟-翡翠绿
        "default_selected": False,
        "type": "em",
        "symbol": "100.VNINDEX",
    },
]


def _calc_return_pct(current_val: float, base_val: float) -> Optional[float]:
    """计算百分比涨跌幅"""
    if base_val is None or base_val <= 0:
        return None
    return round((current_val - base_val) / base_val * 100, 2)


def fetch_eastmoney_index_kline(secid: str = "100.VNINDEX") -> Optional[pd.DataFrame]:
    """
    抓取东方财富全球大盘指数历史日线收盘价数据 (支持 VNINDEX 等)，含 30 分钟模块级冷却保护
    """
    global _EM_KLINE_COOLDOWN_UNTIL
    with _EM_KLINE_LOCK:
        if time.time() < _EM_KLINE_COOLDOWN_UNTIL:
            logger.debug(f"[IndicesComparison] 东方财富 K 线冷却中，跳过 {secid}")
            return None

    subdomains = ["push2his", "17.push2his", "82.push2his"]
    for sub in subdomains:
        url = f"https://{sub}.eastmoney.com/api/qt/stock/kline/get"
        params = {
            "secid": secid,
            "klt": "101",
            "fqt": "1",
            "lmt": "1500",  # 抓取近 5-6 年历史数据，充裕满足 3Y 计算
            "end": "20500000",
            "iscca": "1",
            "fields1": "f1,f2,f3,f4,f5,f6,f7,f8",
            "fields2": "f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61,f62,f63,f64",
            "ut": "f057cbcbce2a86e2866ab8877db1d059",
            "forcect": "1",
        }
        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            "Referer": "https://quote.eastmoney.com/",
        }
        try:
            r = requests.get(url, params=params, headers=headers, timeout=10)
            if r.status_code == 200:
                data = r.json()
                if data and data.get("data") and data["data"].get("klines"):
                    rows = []
                    for item in data["data"]["klines"]:
                        parts = item.split(",")
                        if len(parts) >= 3:
                            rows.append({"date": parts[0], "close": float(parts[2])})
                    if rows:
                        with _EM_KLINE_LOCK:
                            _EM_KLINE_COOLDOWN_UNTIL = 0.0
                        return pd.DataFrame(rows)
        except Exception as e:
            logger.debug(f"[IndicesComparison] 东方财富接口 {sub} 获取 {secid} 失败: {e}")
            continue

    with _EM_KLINE_LOCK:
        _EM_KLINE_COOLDOWN_UNTIL = time.time() + _EM_KLINE_COOLDOWN_SECONDS
    logger.warning(f"[IndicesComparison] 东方财富 K 线接口全部失败 ({secid})，进入 30 分钟冷却")
    return None


def _parse_sina_dxy_payload(text: str) -> Optional[pd.DataFrame]:
    """解析新浪外汇 DINIW 日线 JSONP 返回文本为 [date, close] DataFrame"""
    m = re.search(r'"([^"]+)"', text or "")
    if not m:
        return None
    rows = []
    for entry in m.group(1).split("|"):
        parts = entry.strip().split(",")
        if len(parts) < 5:
            continue
        date_str = parts[0].strip()[:10]
        if len(date_str) != 10:
            continue
        close_val = safe_float(parts[4], default=None)
        if close_val is not None and close_val > 0:
            rows.append({"date": date_str, "close": float(close_val)})
    if not rows:
        return None
    df = pd.DataFrame(rows).drop_duplicates(subset=["date"], keep="last")
    return df.sort_values("date").reset_index(drop=True)


def fetch_sina_dxy_kline() -> Optional[pd.DataFrame]:
    """从新浪外汇接口抓取美元指数 (DINIW) 历史日线"""
    url = "https://vip.stock.finance.sina.com.cn/forex/api/jsonp.php/var%20_x=/NewForexService.getDayKLine?symbol=DINIW"
    try:
        from curl_cffi import requests as curl_requests

        resp = curl_requests.get(url, impersonate="chrome120", timeout=8)
        if resp.status_code != 200 or not resp.content:
            return None
        return _parse_sina_dxy_payload(resp.content.decode("utf-8", errors="ignore"))
    except Exception as e:
        logger.debug(f"[IndicesComparison] 新浪美元指数 DINIW 拉取失败: {e}")
        return None


def fetch_single_index(cfg: Dict[str, Any], cutoff_date: str) -> Optional[Dict[str, Any]]:
    """
    抓取单个指数的历史数据并计算多周期收益率
    """
    code = cfg["code"]
    name = cfg["name"]
    source_type = cfg["type"]
    symbol = cfg["symbol"]

    try:
        df: Optional[pd.DataFrame] = None
        if source_type == "us":
            df = akshare_call_with_retry(
                ak.index_us_stock_sina, symbol=symbol, max_retries=2, use_throttle=False
            )
        elif source_type == "hk":
            df = akshare_call_with_retry(
                ak.stock_hk_index_daily_sina, symbol=symbol, max_retries=2, use_throttle=False
            )
        elif source_type == "global":
            df = akshare_call_with_retry(
                ak.index_global_hist_sina, symbol=symbol, max_retries=2, use_throttle=False
            )
        elif source_type == "cn":
            df = akshare_call_with_retry(
                ak.stock_zh_index_daily, symbol=symbol, max_retries=2, use_throttle=False
            )
        elif source_type == "em":
            df = fetch_eastmoney_index_kline(secid=symbol)
        elif source_type == "gold":
            try:
                df = akshare_call_with_retry(
                    ak.futures_foreign_hist, symbol=symbol, max_retries=2, use_throttle=False
                )
            except Exception as e:
                logger.warning(f"[IndicesComparison] 获取黄金 {symbol} 失败，尝试备用数据源: {e}")
                df = None
            if df is None or df.empty:
                df = akshare_call_with_retry(
                    ak.futures_foreign_hist, symbol="GC", max_retries=2, use_throttle=False
                )

        if df is None or df.empty:
            logger.warning(f"[IndicesComparison] 未能获取指数 {name} ({code}) 的数据")
            return None

        # 统一列名与清洗
        if "date" not in df.columns and "trade_date" in df.columns:
            df = df.rename(columns={"trade_date": "date"})

        df["date_str"] = df["date"].astype(str).str[:10]
        df["close_val"] = pd.to_numeric(df["close"], errors="coerce")
        df = df.dropna(subset=["date_str", "close_val"])
        # 核心清洗：指数点位必须为有效正数，剔除节假日休市或接口同步异常导致的 0 或负值点位
        df = df[df["close_val"] > 0]
        df = df.sort_values("date_str").reset_index(drop=True)

        if df.empty:
            return None

        # 过滤 cutoff_date 之后的数据，但需保留足够的数据来计算 1Y/3Y/YTD
        # 因此我们在计算完指标之后再切片 history
        latest_row = df.iloc[-1]
        latest_date = latest_row["date_str"]
        latest_close = float(latest_row["close_val"])

        current_year = int(latest_date[:4])

        def find_base_close(target_date_str: str) -> Optional[float]:
            sub = df[df["date_str"] <= target_date_str]
            if len(sub) == 0:
                return None
            return float(sub.iloc[-1]["close_val"])

        # 1. 计算 1D
        ret_1d = (
            _calc_return_pct(latest_close, float(df.iloc[-2]["close_val"]))
            if len(df) >= 2
            else None
        )

        # 2. 计算各周期收益率
        latest_dt = datetime.strptime(latest_date, "%Y-%m-%d")

        d_1w = (latest_dt - timedelta(days=7)).strftime("%Y-%m-%d")
        ret_1w = _calc_return_pct(latest_close, find_base_close(d_1w))

        d_1m = (latest_dt - timedelta(days=30)).strftime("%Y-%m-%d")
        ret_1m = _calc_return_pct(latest_close, find_base_close(d_1m))

        d_3m = (latest_dt - timedelta(days=90)).strftime("%Y-%m-%d")
        ret_3m = _calc_return_pct(latest_close, find_base_close(d_3m))

        d_6m = (latest_dt - timedelta(days=180)).strftime("%Y-%m-%d")
        ret_6m = _calc_return_pct(latest_close, find_base_close(d_6m))

        # YTD: 上一年最后一个交易日
        d_ytd = f"{current_year - 1}-12-31"
        ret_ytd = _calc_return_pct(latest_close, find_base_close(d_ytd))

        d_1y = (latest_dt - timedelta(days=365)).strftime("%Y-%m-%d")
        ret_1y = _calc_return_pct(latest_close, find_base_close(d_1y))

        d_3y = (latest_dt - timedelta(days=365 * 3)).strftime("%Y-%m-%d")
        ret_3y = _calc_return_pct(latest_close, find_base_close(d_3y))

        # 3. 截取近 3 年历史用于前端动态渲染
        df_history = df[df["date_str"] >= cutoff_date]
        history: List[List[Any]] = [
            [row["date_str"], round(float(row["close_val"]), 2)]
            for _, row in df_history.iterrows()
        ]

        return {
            "code": cfg["code"],
            "name": cfg["name"],
            "full_name": cfg["full_name"],
            "region": cfg["region"],
            "flag": cfg["flag"],
            "color": cfg["color"],
            "default_selected": cfg["default_selected"],
            "latest_date": latest_date,
            "latest_close": round(latest_close, 2),
            "history": history,
            "returns": {
                "1D": ret_1d,
                "1W": ret_1w,
                "1M": ret_1m,
                "3M": ret_3m,
                "6M": ret_6m,
                "YTD": ret_ytd,
                "1Y": ret_1y,
                "3Y": ret_3y,
            },
        }
    except Exception as e:
        logger.error(f"[IndicesComparison] 获取指数 {name} ({code}) 失败: {e}")
        return None


@cached("chart:indices_comparison:v6", ttl=3600, stale_ttl=86400 * 7, sync_on_cold=True)
def get_indices_comparison() -> Dict[str, Any]:
    """
    并发抓取全球 17 大核心指数与大类资产历史数据，并返回归一化比对所需数据源
    """
    # 截取近 3 年多一点 (3年 + 1个月缓冲)
    cutoff_date = (datetime.now() - timedelta(days=365 * 3 + 35)).strftime("%Y-%m-%d")

    ordered_indices: List[Dict[str, Any]] = []

    for cfg in INDEX_CONFIGS:
        try:
            res = fetch_single_index(cfg, cutoff_date)
            if res:
                ordered_indices.append(res)
        except Exception as e:
            logger.error(f"[IndicesComparison] 获取指数异常 {cfg['name']}: {e}")

    beijing_tz = pytz.timezone("Asia/Shanghai")
    now_str = datetime.now(beijing_tz).strftime("%Y-%m-%d %H:%M:%S")

    return {
        "indices": ordered_indices,
        "count": len(ordered_indices),
        "updated_at": now_str,
    }
