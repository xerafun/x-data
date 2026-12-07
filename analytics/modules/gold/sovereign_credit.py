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
    @cached("metals:sovereign_credit_v2", ttl=3600 * 4, stale_ttl=86400 * 2, sync_on_cold=True)
    def get_sovereign_credit_overview() -> Dict[str, Any]:
        tasks = {}
        with ThreadPoolExecutor(max_workers=4) as executor:
            for sid in (
                "DFII10",
                "THREEFYTP10",
                "A091RC1Q027SBEA",
                "W006RC1Q027SBEA",
                "DGS10",
                "DGS30",
                "IRLTLT01JPM156N",
                "IRLTLT01FRM156N",
                "IRLTLT01GBM156N",
            ):
                tasks[sid] = executor.submit(_fetch_fred_history, sid)
            tasks["GOLD"] = executor.submit(_fetch_gold_history)
            tasks["TIC"] = executor.submit(_fetch_tic_major_holders)
            tasks["CN_GOLD"] = executor.submit(_fetch_china_gold_monthly_tonnes)
            tasks["CN_BOND"] = executor.submit(_fetch_cn_bond_yields)

            results = {k: fut.result() for k, fut in tasks.items()}

        dfii10 = results["DFII10"]
        tp10 = results["THREEFYTP10"]
        interest_hist = results["A091RC1Q027SBEA"]
        revenue_hist = results["W006RC1Q027SBEA"]
        dgs10 = results["DGS10"]
        dgs30 = results["DGS30"]
        jp10 = results["IRLTLT01JPM156N"]
        fr10 = results["IRLTLT01FRM156N"]
        uk10 = results["IRLTLT01GBM156N"]
        gold_hist = results["GOLD"]
        tic_data = results["TIC"]
        cn_gold_map = results["CN_GOLD"]
        cn_bond = results["CN_BOND"]

        # 1. KPI: 美国利息支出 / 财政税收比
        interest_kpi: Dict[str, Any] = {"ratio_pct": None, "warning_threshold": 20.0}
        if interest_hist and revenue_hist:
            rev_map = dict(revenue_hist)
            matched = [(d, val, rev_map[d]) for d, val in interest_hist if d in rev_map and rev_map[d] > 0]
            if matched:
                latest_d, int_b, rev_b = matched[-1]
                ratio = round(int_b / rev_b * 100, 1)
                prev_ratio = round(matched[-5][1] / matched[-5][2] * 100, 1) if len(matched) >= 5 else None
                interest_kpi = {
                    "ratio_pct": ratio,
                    "yoy_delta_pct": round(ratio - prev_ratio, 1) if prev_ratio is not None else None,
                    "interest_b": round(int_b, 1),
                    "revenue_b": round(rev_b, 1),
                    "date": latest_d,
                    "warning_threshold": 20.0,
                    "status": "高危预警" if ratio >= 25 else ("突破警戒" if ratio >= 20 else "可控区间"),
                }

        # 2. KPI: ACM 10Y 期限溢价 (THREEFYTP10)
        tp_kpi: Dict[str, Any] = {"value": None}
        if tp10:
            latest_tp_d, latest_tp_v = tp10[-1]
            # 约 20 个交易日前对比
            prev_tp_v = tp10[-21][1] if len(tp10) > 21 else tp10[0][1]
            delta_bp = round((latest_tp_v - prev_tp_v) * 100, 1)
            tp_kpi = {
                "value": round(latest_tp_v, 2),
                "change_1m_bp": delta_bp,
                "date": latest_tp_d,
                "status": "信用重定价" if latest_tp_v > 0.5 else ("温和偏高" if latest_tp_v > 0 else "负溢价宽松"),
            }

        # 3. KPI: 美债 10Y / 30Y 收益率与长短利差
        ust_kpi: Dict[str, Any] = {"y10": None, "y30": None, "spread_bp": None}
        if dgs10 and dgs30:
            d10, v10 = dgs10[-1]
            d30, v30 = dgs30[-1]
            ust_kpi = {
                "y10": round(v10, 2),
                "y30": round(v30, 2),
                "spread_bp": round((v30 - v10) * 100, 0),
                "date": max(d10, d30),
                "status": "长端承压 (>5%)" if v10 >= 5.0 or v30 >= 5.0 else "正常波动",
            }

        # 4. 核心图表 1: 金价 vs 10Y TIPS 实际利率 & ACM 期限溢价（2020年至今按周抽样，保持前端丝滑）
        decoupling_series: Dict[str, Any] = {"dates": [], "gold": [], "tips_10y": [], "term_premium": []}
        if gold_hist and dfii10:
            df_gold = pd.DataFrame(gold_hist, columns=["date", "gold"])
            df_tips = pd.DataFrame(dfii10, columns=["date", "tips"])
            df_m = pd.merge(df_gold, df_tips, on="date", how="inner")
            if tp10:
                df_tp = pd.DataFrame(tp10, columns=["date", "tp"])
                df_m = pd.merge(df_m, df_tp, on="date", how="left")
                df_m["tp"] = df_m["tp"].ffill()
            else:
                df_m["tp"] = None

            df_m = df_m[df_m["date"] >= "2020-01-01"].sort_values("date").reset_index(drop=True)
            # 周频抽样（每 5 个交易日取 1 点 + 严格保留最新交易日）
            if len(df_m) > 280:
                sampled = df_m.iloc[::5].copy()
                if sampled.iloc[-1]["date"] != df_m.iloc[-1]["date"]:
                    sampled = pd.concat([sampled, df_m.iloc[[-1]]], ignore_index=True)
            else:
                sampled = df_m

            decoupling_series = {
                "dates": sampled["date"].tolist(),
                "gold": [round(float(x), 1) for x in sampled["gold"].tolist()],
                "tips_10y": [round(float(x), 2) for x in sampled["tips"].tolist()],
                "term_premium": [
                    round(float(x), 2) if pd.notna(x) else None for x in sampled["tp"].tolist()
                ],
            }

        # 5. 核心图表 2: 中国央行黄金储备 vs 持有美债规模（翘翘板）+ 开曼杠杆买方变化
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

        # 6. 全球长债共振雷达 (美 / 英 / 法 / 日 vs 中国)
        bond_radar: List[Dict[str, Any]] = []
        if dgs10:
            bond_radar.append({
                "country": "美国",
                "code": "US",
                "yield_10y": round(dgs10[-1][1], 2),
                "yield_30y": round(dgs30[-1][1], 2) if dgs30 else None,
                "date": dgs10[-1][0],
                "role": "全球定价锚",
                "status": "长端破 5%" if dgs10[-1][1] >= 5.0 else "高位震荡",
            })
        if uk10:
            bond_radar.append({
                "country": "英国",
                "code": "UK",
                "yield_10y": round(uk10[-1][1], 2),
                "yield_30y": None,
                "date": uk10[-1][0],
                "role": "高赤字/去英镑化",
                "status": "发达市场最高" if uk10[-1][1] >= 5.0 else "高位承压",
            })
        if fr10:
            bond_radar.append({
                "country": "法国",
                "code": "FR",
                "yield_10y": round(fr10[-1][1], 2),
                "yield_30y": None,
                "date": fr10[-1][0],
                "role": "财政僵局焦点",
                "status": "信用溢价走阔" if fr10[-1][1] >= 4.0 else "温和上行",
            })
        if jp10:
            bond_radar.append({
                "country": "日本",
                "code": "JP",
                "yield_10y": round(jp10[-1][1], 2),
                "yield_30y": None,
                "date": jp10[-1][0],
                "role": "日央行缩表外溢",
                "status": "创多年新高" if jp10[-1][1] >= 2.0 else "利率正常化",
            })
        if cn_bond and cn_bond.get("y10") is not None:
            bond_radar.append({
                "country": "中国",
                "code": "CN",
                "yield_10y": round(float(cn_bond["y10"]), 2),
                "yield_30y": round(float(cn_bond["y30"]), 2) if cn_bond.get("y30") is not None else None,
                "date": cn_bond.get("date"),
                "role": "逆周期宽松对照",
                "status": "低利率稳健",
            })

        return {
            "status": "ok",
            "kpis": {
                "interest_to_revenue": interest_kpi,
                "term_premium_10y": tp_kpi,
                "ust_10y_30y": ust_kpi,
                "tic_buyers": reserves_seesaw.get("kpis", {}),
            },
            "decoupling_series": decoupling_series,
            "reserves_seesaw": reserves_seesaw,
            "bond_radar": bond_radar,
        }
