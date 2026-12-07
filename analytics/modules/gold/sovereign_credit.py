#!/usr/bin/env python
# -*- coding:utf-8 -*-
"""
主权债务、信用锚与黄金联动分析模块
核心逻辑：
1. 实际利率锚 vs 主权信用锚（金价 vs 10Y TIPS DFII10 & ACM 10Y 期限溢价 THREEFYTP10）
2. 美国财政压力（债务利息支出 / 财政税收收入 20% 警戒线）
3. 美债买家结构与央行储备翘翘板（美国财政部 TIC 中国美债持仓 vs 中国央行黄金储备，及开曼对冲基金接盘动向）
4. G4 vs 中国长债收益率共振雷达（美/英/法/日/中）
"""

from concurrent.futures import ThreadPoolExecutor
from typing import Any, Dict, List, Optional, Tuple
import akshare as ak
import pandas as pd
import requests

from ...core.cache import cached
from ...core.logger import logger
from ...core.utils import akshare_call_with_retry, fetch_url_via_proxy


FRED_SERIES_URL = "https://fred.stlouisfed.org/graph/fredgraph.csv?id={series_id}&cosd=2019-01-01"
TIC_TABLE5_URL = "https://ticdata.treasury.gov/resource-center/data-chart-center/tic/Documents/slt_table5.txt"


def _fetch_text_resilient(url: str, timeout: int = 8) -> Optional[str]:
    """优先直连抓取；若直连超时/被墙/限流，自动回退 Cloudflare Worker 代理中继"""
    try:
        resp = requests.get(url, timeout=timeout, headers={"User-Agent": "Mozilla/5.0"})
        if resp.status_code == 200 and resp.text:
            return resp.text
    except Exception:
        pass
    proxy_resp = fetch_url_via_proxy(url, timeout=12)
    if proxy_resp is not None and proxy_resp.status_code == 200 and proxy_resp.text:
        return proxy_resp.text
    return None


def _fetch_fred_history(series_id: str, timeout: int = 8) -> List[Tuple[str, float]]:
    """抓取 FRED 指定序列的时间序列 [(YYYY-MM-DD, float_val), ...]"""
    try:
        text = _fetch_text_resilient(FRED_SERIES_URL.format(series_id=series_id), timeout=timeout)
        if not text:
            return []
        rows: List[Tuple[str, float]] = []
        for line in text.strip().splitlines()[1:]:
            parts = line.split(",")
            if len(parts) < 2:
                continue
            d_str, val_str = parts[0].strip(), parts[1].strip()
            if not val_str or val_str == ".":
                continue
            try:
                rows.append((d_str, float(val_str)))
            except ValueError:
                continue
        return rows
    except Exception as e:
        logger.warning(f"[SovereignCredit] FRED {series_id} 抓取失败: {e}")
        return []


def _fetch_gold_history(timeout: int = 10) -> List[Tuple[str, float]]:
    """抓取伦敦金 (XAU) 日线历史收盘价 [(YYYY-MM-DD, price), ...]"""
    df: Optional[pd.DataFrame] = None
    try:
        df = akshare_call_with_retry(ak.futures_foreign_hist, symbol="XAU", max_retries=2, use_throttle=False)
    except Exception as e:
        logger.warning(f"[SovereignCredit] XAU 抓取失败，尝试 GC: {e}")
    if df is None or df.empty:
        try:
            df = akshare_call_with_retry(ak.futures_foreign_hist, symbol="GC", max_retries=2, use_throttle=False)
        except Exception:
            df = None
    if df is None or df.empty:
        return []

    if "date" not in df.columns and "trade_date" in df.columns:
        df = df.rename(columns={"trade_date": "date"})
    df["date_str"] = df["date"].astype(str).str[:10]
    df["close_val"] = pd.to_numeric(df["close"], errors="coerce")
    df = df.dropna(subset=["date_str", "close_val"])
    df = df[df["close_val"] > 0].sort_values("date_str")
    return list(zip(df["date_str"].tolist(), df["close_val"].astype(float).tolist()))


def _fetch_tic_major_holders(timeout: int = 8) -> Dict[str, Any]:
    """解析美国财政部 TIC Table 5 (主要外国美债持有者，单位：十亿美元)"""
    try:
        text = _fetch_text_resilient(TIC_TABLE5_URL, timeout=timeout)
        if not text:
            return {}
        lines = [l.rstrip("\r\n") for l in text.splitlines() if l.strip()]
        header_idx = None
        dates: List[str] = []
        for idx, line in enumerate(lines):
            if line.startswith("Country\t"):
                cols = line.split("\t")
                # 原始列为倒序 (最新月份在最前)，转为正序供图表绘制
                dates = [c.strip() for c in cols[1:] if c.strip()]
                header_idx = idx
                break
        if header_idx is None or not dates:
            return {}

        targets = {
            "China, Mainland": "china",
            "Japan": "japan",
            "United Kingdom": "uk",
            "Cayman Islands": "cayman",
            "Grand Total": "grand_total",
            "Of which: For. Official": "foreign_official",
        }
        parsed: Dict[str, List[Optional[float]]] = {}
        for line in lines[header_idx + 1:]:
            cols = line.split("\t")
            name = cols[0].strip()
            if name in targets:
                key = targets[name]
                vals: List[Optional[float]] = []
                for v in cols[1 : 1 + len(dates)]:
                    try:
                        vals.append(round(float(v.strip()), 1))
                    except (ValueError, TypeError):
                        vals.append(None)
                # 反转为时间正序
                parsed[key] = list(reversed(vals))

        return {
            "dates": list(reversed(dates)),
            "series": parsed,
        }
    except Exception as e:
        logger.warning(f"[SovereignCredit] TIC Table 5 解析失败: {e}")
        return {}


def _fetch_china_gold_monthly_tonnes() -> Dict[str, float]:
    """获取中国央行月度黄金储备存量 (吨) 映射 {YYYY-MM: tonnes}"""
    try:
        df = akshare_call_with_retry(ak.macro_china_foreign_exchange_gold)
        if df is None or df.empty:
            return {}
        out: Dict[str, float] = {}
        for _, row in df.iterrows():
            parts = str(row["统计时间"]).split(".")
            if len(parts) >= 2:
                ym = f"{parts[0]}-{int(parts[1]):02d}"
                val = pd.to_numeric(row["黄金储备"], errors="coerce")
                if pd.notna(val):
                    out[ym] = round(float(val) * 0.311035, 1)
        return out
    except Exception as e:
        logger.warning(f"[SovereignCredit] 中国央行黄金储备历史映射失败: {e}")
        return {}


def _fetch_cn_bond_yields() -> Dict[str, Any]:
    """复用现有 CNBonds 获取中国 10Y / 30Y 国债收益率"""
    try:
        from ..market_asia.bonds import CNBonds

        data = CNBonds.get_treasury_yields()
        payload = data.get("data", data) if isinstance(data, dict) else {}
        curve = payload.get("yield_curve", {})
        key_rates = payload.get("key_rates", {})
        update_time = str(payload.get("update_time") or payload.get("date") or "")
        return {
            "y10": curve.get("10y") if curve.get("10y") is not None else key_rates.get("10y"),
            "y30": curve.get("30y"),
            "date": update_time[:10] if update_time else None,
        }
    except Exception as e:
        logger.warning(f"[SovereignCredit] 中国国债收益率读取失败: {e}")
        return {}


class SovereignCreditAnalysis:
    """主权债务压力、信用锚与黄金背离监控"""

    @staticmethod
    @cached("metals:sovereign_credit_v3", ttl=3600 * 4, stale_ttl=86400 * 2, sync_on_cold=True)
    def get_sovereign_credit_overview() -> Dict[str, Any]:
        tasks = {}
        with ThreadPoolExecutor(max_workers=4) as executor:
            tasks["TIC"] = executor.submit(_fetch_tic_major_holders)
            tasks["CN_GOLD"] = executor.submit(_fetch_china_gold_monthly_tonnes)
            tasks["CN_BOND"] = executor.submit(_fetch_cn_bond_yields)

            results = {k: fut.result() for k, fut in tasks.items()}

        tic_data = results["TIC"]
        cn_gold_map = results["CN_GOLD"]
        cn_bond = results["CN_BOND"]

        # 1. 核心图表: 中国央行黄金储备 vs 持有美债规模（翘翘板）+ 开曼杠杆买方变化
        reserves_seesaw: Dict[str, Any] = {
            "dates": [],
            "china_ust_b": [],
            "china_gold_tonnes": [],
            "cayman_ust_b": [],
            "kpis": {},
        }
        if tic_data and tic_data.get("dates"):
            tic_dates = tic_data["dates"]
            tic_series = tic_data["series"]
            china_ust = tic_series.get("china", [])
            cayman_ust = tic_series.get("cayman", [])
            japan_ust = tic_series.get("japan", [])
            gt_ust = tic_series.get("grand_total", [])
            fo_ust = tic_series.get("foreign_official", [])

            gold_tonnes_aligned: List[Optional[float]] = [cn_gold_map.get(d) for d in tic_dates]
            latest_tic_date = tic_dates[-1]

            def _latest_and_yoy(arr: List[Optional[float]]) -> Tuple[Optional[float], Optional[float]]:
                if not arr:
                    return None, None
                cur = arr[-1]
                prev = arr[0] if len(arr) >= 12 else None
                delta = round(cur - prev, 1) if (cur is not None and prev is not None) else None
                return cur, delta

            cn_cur, cn_yoy = _latest_and_yoy(china_ust)
            cy_cur, cy_yoy = _latest_and_yoy(cayman_ust)
            jp_cur, jp_yoy = _latest_and_yoy(japan_ust)

            official_share_pct = None
            if gt_ust and fo_ust and gt_ust[-1] and fo_ust[-1]:
                official_share_pct = round(fo_ust[-1] / gt_ust[-1] * 100, 1)

            reserves_seesaw = {
                "dates": tic_dates,
                "china_ust_b": china_ust,
                "china_gold_tonnes": gold_tonnes_aligned,
                "cayman_ust_b": cayman_ust,
                "kpis": {
                    "date": latest_tic_date,
                    "china_b": cn_cur,
                    "china_yoy_b": cn_yoy,
                    "cayman_b": cy_cur,
                    "cayman_yoy_b": cy_yoy,
                    "japan_b": jp_cur,
                    "japan_yoy_b": jp_yoy,
                    "official_share_pct": official_share_pct,
                },
            }

        return {
            "status": "ok",
            "kpis": {
                "tic_buyers": reserves_seesaw.get("kpis", {}),
                "cn_bond": cn_bond,
            },
            "reserves_seesaw": reserves_seesaw,
        }
