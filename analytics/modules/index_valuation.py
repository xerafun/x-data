"""
指数估值模块
获取沪深300、恒生科技、纳斯达克100、标普500等指数的历史 PE 和收盘价，并计算当前估值百分位及评估等级。
"""

from concurrent.futures import ThreadPoolExecutor
from typing import Dict, Any, List, Optional, Tuple
import time
import requests
import numpy as np
import pandas as pd
import akshare as ak
from datetime import datetime, timedelta
import pytz

from ..core.cache import cache, cached, make_cache_key
from ..core.utils import safe_float, akshare_call_with_retry
from ..core.logger import logger

_KRX_COOLDOWN_SECONDS = 21600  # 6 hours
_KRX_COOLDOWN_UNTIL = 0.0

INDEX_MAPPING = {
    "SH000300": {
        "name": "沪深300",
        "dj_code": "SH000300",
        "price_symbol": "sh000300"
    },
    "HSI": {
        "name": "恒生指数",
        "dj_code": "HKHSI",
        "price_symbol": "HSI"
    },
    "NDX": {
        "name": "纳斯达克100",
        "dj_code": "NDX",
        "price_symbol": ".NDX"
    },
    "SP500": {
        "name": "标普500",
        "dj_code": "SP500",
        "price_symbol": ".INX"
    },
    "SH000015": {
        "name": "中证红利",
        "dj_code": "SH000015",
        "price_symbol": "sh000015"
    },
    "SH000932": {
        "name": "中证消费",
        "dj_code": "SH000932",
        "price_symbol": "sh000932"
    },
    "KOSPI": {
        "name": "韩国综合",
        "source": "krx",
        "krx_ind_tp": "1",
        "krx_ind_tp2": "001",
    },
    "HSTECH": {
        "name": "恒生科技",
        "dj_code": "HKHSTECH",
        "price_type": "hk",
        "price_symbol": "HSTECH"
    }
}


def _load_previous_krx_history(index_code: str) -> Dict[str, Tuple[float, float]]:
    """读取上次健康的 KRX 历史序列（兼容位置参数与历史关键字参数缓存键）。"""
    from ..core.snapshot import load_snapshot

    keys = [
        make_cache_key("index_valuation:v6", index_code),
        make_cache_key("index_valuation:v6", index_code=index_code),
    ]
    best: Dict[str, Tuple[float, float]] = {}

    for key in keys:
        sources = []
        try:
            sources.append(cache.get(key))
        except Exception as exc:
            logger.debug(f"[IndexValuation] 读取旧缓存跳过 [{key}]: {exc}")
        try:
            sources.append(load_snapshot(key))
        except Exception as exc:
            logger.debug(f"[IndexValuation] 读取旧快照跳过 [{key}]: {exc}")

        for raw in sources:
            if not isinstance(raw, dict):
                continue
            payload = raw.get("data") if isinstance(raw.get("data"), dict) else raw
            pe_series = payload.get("pe_series") or []
            price_series = payload.get("price_series") or []
            if not isinstance(pe_series, list) or not isinstance(price_series, list):
                continue
            price_map = {}
            for item in price_series:
                if isinstance(item, (list, tuple)) and len(item) >= 2:
                    p_val = safe_float(item[1], default=None)
                    if p_val is not None and p_val > 0:
                        price_map[str(item[0])] = round(p_val, 2)
            cur_map: Dict[str, Tuple[float, float]] = {}
            for item in pe_series:
                if isinstance(item, (list, tuple)) and len(item) >= 2:
                    d_str = str(item[0])
                    pe_val = safe_float(item[1], default=None)
                    close_val = price_map.get(d_str)
                    if pe_val is not None and pe_val > 0 and close_val is not None and close_val > 0:
                        cur_map[d_str] = (round(pe_val, 4), close_val)
            if len(cur_map) > len(best):
                best = cur_map

    return best


def _serialize_krx_history(
    by_date: Dict[str, Tuple[float, float]],
    start_bound_str: Optional[str] = None,
) -> Tuple[List[List[Any]], List[List[Any]]]:
    sorted_dates = sorted(
        d for d in by_date.keys() if not start_bound_str or d >= start_bound_str
    )
    pe_series = [[d, by_date[d][0]] for d in sorted_dates]
    price_series = [[d, by_date[d][1]] for d in sorted_dates]
    return pe_series, price_series


def _fetch_krx_index_valuation(
    ind_tp: str = "1",
    ind_tp2: str = "001",
    years: int = 10,
    index_code: str = "KOSPI",
) -> Tuple[List[List[Any]], List[List[Any]]]:
    """从 KRX 韩国交易所官方接口抓取指数收盘价与加权 PER（支持增量续拼与 6h 冷却兜底）"""
    global _KRX_COOLDOWN_UNTIL
    from curl_cffi import requests as curl_requests

    beijing_tz = pytz.timezone("Asia/Shanghai")
    end_date = datetime.now(beijing_tz).date()
    start_bound = end_date - timedelta(days=365 * years)
    start_bound_str = start_bound.strftime("%Y-%m-%d")

    by_date = _load_previous_krx_history(index_code)
    has_prev = len(by_date) >= 200

    if has_prev and time.time() < _KRX_COOLDOWN_UNTIL:
        logger.debug(
            f"[IndexValuation] KRX 冷却中，直接沿用历史快照 ({len(by_date)} 条)"
        )
        return _serialize_krx_history(by_date, start_bound_str)

    windows: List[Tuple[str, str]] = []
    if has_prev:
        latest_cached_str = max(by_date.keys())
        latest_cached_date = datetime.strptime(latest_cached_str, "%Y-%m-%d").date()
        inc_start = max(start_bound, latest_cached_date - timedelta(days=10))
        windows.append((inc_start.strftime("%Y%m%d"), end_date.strftime("%Y%m%d")))
    else:
        cur_end = end_date
        while cur_end > start_bound:
            cur_start = max(start_bound, cur_end - timedelta(days=719))
            windows.append((cur_start.strftime("%Y%m%d"), cur_end.strftime("%Y%m%d")))
            cur_end = cur_start - timedelta(days=1)

    krx_url = "https://data.krx.co.kr/comm/bldAttendant/getJsonData.cmd"
    krx_headers = {
        "Referer": "https://data.krx.co.kr/contents/MDC/MDI/mdiLoader/index.cmd?menuId=MDC0201010107",
    }

    def _fetch_window(win: Tuple[str, str]) -> List[Dict[str, Any]]:
        s_dd, e_dd = win
        payload = {
            "bld": "dbms/MDC/STAT/standard/MDCSTAT00702",
            "locale": "en_US",
            "searchType": "A",
            "idxIndMidclssCd": "02",
            "trdDd": e_dd,
            "tboxindTpCd_finder_equidx0_0": "KOSPI",
            "indTpCd": ind_tp,
            "indTpCd2": ind_tp2,
            "strtDd": s_dd,
            "endDd": e_dd,
        }
        resp = curl_requests.post(
            krx_url,
            data=payload,
            headers=krx_headers,
            impersonate="chrome120",
            timeout=12,
        )
        resp.raise_for_status()
        data = resp.json()
        return data.get("output", []) if isinstance(data, dict) else []

    mode = "incremental" if has_prev else "full"
    logger.info(
        f"Fetching KRX index valuation ({len(windows)} {mode} window(s), indTp={ind_tp}/{ind_tp2})"
    )
    try:
        if len(windows) == 1:
            results = [_fetch_window(windows[0])]
        else:
            with ThreadPoolExecutor(max_workers=2) as ex:
                results = list(ex.map(_fetch_window, windows))
    except Exception as exc:
        _KRX_COOLDOWN_UNTIL = time.time() + _KRX_COOLDOWN_SECONDS
        if has_prev:
            logger.warning(
                f"[IndexValuation] KRX 接口暂不可达 ({exc})，进入 6 小时冷却并沿用历史快照 ({len(by_date)} 条)"
            )
            return _serialize_krx_history(by_date, start_bound_str)
        raise

    for rows in results:
        for row in rows:
            date_str = str(row.get("TRD_DD", "")).replace("/", "-").strip()
            if len(date_str) != 10:
                continue
            close_raw = str(row.get("CLSPRC_IDX", "")).replace(",", "").strip()
            pe_raw = str(row.get("WT_PER", "")).replace(",", "").strip()
            close_val = safe_float(close_raw, default=None)
            pe_val = safe_float(pe_raw, default=None)
            if close_val is None or close_val <= 0 or pe_val is None or pe_val <= 0:
                continue
            by_date[date_str] = (round(pe_val, 4), round(close_val, 2))

    pe_series, price_series = _serialize_krx_history(by_date, start_bound_str)
    if len(pe_series) < 200:
        raise RuntimeError(f"KRX returned insufficient rows ({len(pe_series)})")

    return pe_series, price_series

@cached("index_valuation:v6", ttl=14400, stale_ttl=86400 * 7, sync_on_cold=True)
def get_index_valuation(index_code: str) -> Dict[str, Any]:
    """
    获取指定指数的估值及价格历史数据
    
    Args:
        index_code: 指数代码 (SH000300, HSI, HSTECH, NDX, SP500, KOSPI, SH000015, SH000932)
        
    Returns:
        包含当前PE、百分位、评级以及历史PE、价格序列的字典
    """
    code_upper = index_code.upper()
    if code_upper not in INDEX_MAPPING:
        raise ValueError(f"Unsupported index code: {index_code}. Supported codes: {list(INDEX_MAPPING.keys())}")
        
    cfg = INDEX_MAPPING[code_upper]
    name = cfg["name"]

    if cfg.get("source") == "krx":
        pe_series, price_series = _fetch_krx_index_valuation(
            ind_tp=cfg.get("krx_ind_tp", "1"),
            ind_tp2=cfg.get("krx_ind_tp2", "001"),
            years=10,
            index_code=code_upper,
        )
    else:
        dj_code = cfg["dj_code"]
        price_symbol = cfg["price_symbol"]
        
        # 1. 抓取 Danjuan 历史 PE TTM 数据
        pe_url = f"https://danjuanfunds.com/djapi/index_eva/pe_history/{dj_code}?day=all"
        headers = {
            "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
        }
        
        try:
            logger.info(f"Fetching Danjuan PE history for {name} ({dj_code})")
            r = requests.get(pe_url, headers=headers, proxies={'http': None, 'https': None}, timeout=15)
            r.raise_for_status()
            res_json = r.json()
        except Exception as e:
            logger.error(f"Failed to fetch Danjuan PE data for {dj_code}: {e}")
            raise RuntimeError(f"Failed to fetch Danjuan PE data for {dj_code}: {e}")
            
        growths = res_json.get("data", {}).get("index_eva_pe_growths", [])
        if not growths:
            logger.error(f"No PE data returned from Danjuan for {dj_code}")
            raise ValueError(f"No PE data returned from Danjuan for {dj_code}")
            
        beijing_tz = pytz.timezone("Asia/Shanghai")
        pe_series: List[List[Any]] = []
        for item in growths:
            pe_val = item.get("pe")
            ts = item.get("ts")
            if pe_val is not None and ts is not None:
                ts_seconds = float(ts) / 1000.0 if float(ts) > 1e11 else float(ts)
                date_str = datetime.fromtimestamp(ts_seconds, beijing_tz).strftime('%Y-%m-%d')
                pe_series.append([date_str, safe_float(pe_val)])
                
        pe_series.sort(key=lambda x: x[0])
        
        # 2. 抓取历史收盘价格序列数据
        price_series: List[List[Any]] = []
        
        try:
            # 沪深A股指数/ETF 从新浪 K 线 API 获取
            price_type = cfg.get("price_type")
            is_china_a = price_type == "cn" or price_symbol.startswith("sh") or price_symbol.startswith("sz")
            if is_china_a:
                logger.info(f"Fetching Sina KLine price data for {name} ({price_symbol})")
                sina_url = f"https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/CN_MarketData.getKLineData?symbol={price_symbol}&scale=240&ma=no&datalen=3000"
                r_price = requests.get(sina_url, headers=headers, proxies={'http': None, 'https': None}, timeout=15)
                r_price.raise_for_status()
                price_data = r_price.json()
                
                for item in price_data:
                    day_val = item.get("day")
                    close_val = item.get("close")
                    if day_val is not None and close_val is not None:
                        # Clean date format
                        date_str = day_val.split()[0]
                        price_series.append([date_str, safe_float(close_val)])
            else:
                # 其他指数使用 akshare
                logger.info(f"Fetching AkShare price data for {name} ({price_symbol})")
                if price_type == "hk" or code_upper in ("HSI", "HSTECH"):
                    df = akshare_call_with_retry(ak.stock_hk_index_daily_sina, symbol=price_symbol)
                elif price_type == "global":
                    df = akshare_call_with_retry(ak.index_global_hist_sina, symbol=price_symbol)
                else: # NDX, SP500
                    df = akshare_call_with_retry(ak.index_us_stock_sina, symbol=price_symbol)
                    
                if df is not None and not df.empty:
                    if "date" not in df.columns and df.index.name == "date":
                        df = df.reset_index()
                    elif "date" not in df.columns and "trade_date" in df.columns:
                        df = df.rename(columns={"trade_date": "date"})
                    
                    if "date" in df.columns:
                        df = df.sort_values("date")
                    
                    for _, row in df.iterrows():
                        d_val = row.get("date")
                        c_val = row.get("close")
                        if d_val is not None and c_val is not None:
                            if hasattr(d_val, "strftime"):
                                date_str = d_val.strftime("%Y-%m-%d")
                            else:
                                date_str = str(d_val)[:10]
                            price_series.append([date_str, safe_float(c_val)])
        except Exception as e:
            logger.error(f"Failed to fetch price data for {code_upper}: {e}")
            raise RuntimeError(f"Failed to fetch price data for {code_upper}: {e}")
            
        price_series.sort(key=lambda x: x[0])
        
        # 限制收盘价点位仅随 PE 更新（不超过 PE 最新数据截止日期）
        if pe_series:
            latest_pe_date = pe_series[-1][0]
            price_series = [item for item in price_series if item[0] <= latest_pe_date]
    
    # 3. 计算估值指标
    pe_list = [val for _, val in pe_series if val is not None]
    if not pe_list:
        raise ValueError(f"No valid PE values found for index {name}")
        
    latest_pe = pe_series[-1][1]
    latest_date_str = pe_series[-1][0]
    
    # 当前百分位：低于或等于当前 PE 的历史天数比例
    current_percentile = sum(1 for pe in pe_list if pe <= latest_pe) / len(pe_list)
    current_percentile = round(current_percentile, 4)
    
    # 计算 20%, 50%, 80% 百分位线
    p20, p50, p80 = np.percentile(pe_list, [20, 50, 80])
    p20_val = round(float(p20), 2)
    p50_val = round(float(p50), 2)
    p80_val = round(float(p80), 2)
    
    # 评级
    if current_percentile < 0.2:
        eval_level = "low"
    elif current_percentile < 0.8:
        eval_level = "medium"
    else:
        eval_level = "high"
        
    return {
        "name": name,
        "index_code": code_upper,
        "current_pe": latest_pe,
        "percentile": current_percentile,
        "eval_level": eval_level,
        "percentile_lines": {
            "p20": p20_val,
            "p50": p50_val,
            "p80": p80_val
        },
        "pe_series": pe_series,
        "price_series": price_series,
        "data_date": latest_date_str
    }
