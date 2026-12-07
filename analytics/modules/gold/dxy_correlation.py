#!/usr/bin/env python
# -*- coding:utf-8 -*-
"""
美元指数 (DXY) / 10Y 美债收益率 (US10Y) 与黄金 (COMEX / XAU) 双基准联动分析模块
核心逻辑：
1. 三路并发获取 COMEX 黄金、美元指数 (DXY) 与 10Y 美债收益率（海外优先 Yahoo Finance 4s 快切，国内自动兜底东方财富 / AKShare）
2. 对齐共同交易日（最多 800 条，覆盖 3 年周期）
3. 计算 20日 / 60日 / 1年 / 3年 四个维度的 DXY 与 US10Y 联动指标、相关系数 r 与四象限定性
"""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
import akshare as ak
import pandas as pd
import requests

from ...core.cache import cached
from ...core.logger import logger
from ...core.utils import akshare_call_with_retry
from ..chart.indices_comparison import fetch_eastmoney_index_kline


def _clean_series(df: Optional[pd.DataFrame], value_col: str) -> pd.DataFrame:
    """统一清洗为 [date, value_col] 正数升序序列"""
    if df is None or df.empty:
        return pd.DataFrame(columns=["date", value_col])
    src_col = value_col if value_col in df.columns else "close"
    if "date" not in df.columns or src_col not in df.columns:
        return pd.DataFrame(columns=["date", value_col])
    out = pd.DataFrame({
        "date": df["date"].astype(str).str[:10],
        value_col: pd.to_numeric(df[src_col], errors="coerce"),
    })
    out = out.dropna(subset=["date", value_col])
    out = out[out[value_col] > 0].drop_duplicates(subset=["date"], keep="last")
    return out.sort_values("date").reset_index(drop=True)


def _fetch_yahoo_chart_df(symbol: str, value_col: str, timeout: int = 4) -> pd.DataFrame:
    """抓取 Yahoo Finance 4 年日线收盘数据 [date, value_col]"""
    try:
        url = f"https://query1.finance.yahoo.com/v8/finance/chart/{symbol}?range=4y&interval=1d"
        resp = requests.get(url, headers={"User-Agent": "Mozilla/5.0"}, timeout=timeout)
        if resp.status_code != 200:
            return pd.DataFrame(columns=["date", value_col])
        payload = resp.json()
        result_list = (payload.get("chart") or {}).get("result") or []
        if not result_list:
            return pd.DataFrame(columns=["date", value_col])
        res = result_list[0]
        timestamps = res.get("timestamp") or []
        quote_list = (res.get("indicators") or {}).get("quote") or []
        closes = (quote_list[0].get("close") if quote_list else None) or []
        rows = []
        for ts, val in zip(timestamps, closes):
            if ts is None or val is None:
                continue
            try:
                fval = float(val)
                if fval > 0:
                    d_str = datetime.fromtimestamp(int(ts), tz=timezone.utc).strftime("%Y-%m-%d")
                    rows.append((d_str, fval))
            except (ValueError, TypeError):
                continue
        if not rows:
            return pd.DataFrame(columns=["date", value_col])
        df = pd.DataFrame(rows, columns=["date", value_col])
        return _clean_series(df, value_col)
    except Exception as e:
        logger.debug(f"[GoldDxy] Yahoo {symbol} 抓取跳过: {e}")
        return pd.DataFrame(columns=["date", value_col])


def _fetch_gold_df() -> pd.DataFrame:
    """优先 Yahoo GC=F，失败兜底东方财富 101.GC00Y / AKShare XAU"""
    df_yf = _fetch_yahoo_chart_df("GC=F", "gold", timeout=4)
    if not df_yf.empty and len(df_yf) >= 200:
        return df_yf

    df_em = _clean_series(fetch_eastmoney_index_kline("101.GC00Y"), "gold")
    if not df_em.empty:
        return df_em

    try:
        fallback_df = akshare_call_with_retry(
            ak.futures_foreign_hist, symbol="XAU", max_retries=2, use_throttle=False
        )
        if fallback_df is not None and not fallback_df.empty:
            if "date" not in fallback_df.columns and "trade_date" in fallback_df.columns:
                fallback_df = fallback_df.rename(columns={"trade_date": "date"})
            return _clean_series(fallback_df, "gold")
    except Exception as e:
        logger.warning(f"[GoldDxy] XAU 兜底拉取失败: {e}")
    return pd.DataFrame(columns=["date", "gold"])


def _fetch_dxy_df() -> pd.DataFrame:
    """优先 Yahoo DX-Y.NYB，失败兜底东方财富 100.UDI"""
    df_yf = _fetch_yahoo_chart_df("DX-Y.NYB", "dxy", timeout=4)
    if not df_yf.empty and len(df_yf) >= 200:
        return df_yf
    return _clean_series(fetch_eastmoney_index_kline("100.UDI"), "dxy")


def _fetch_us10y_df() -> pd.DataFrame:
    """优先 Yahoo ^TNX，失败兜底 AKShare ak.bond_zh_us_rate"""
    df_yf = _fetch_yahoo_chart_df("^TNX", "us10y", timeout=4)
    if not df_yf.empty and len(df_yf) >= 200:
        return df_yf
    try:
        df = akshare_call_with_retry(
            ak.bond_zh_us_rate, start_date="20230101", max_retries=2, use_throttle=False
        )
        if df is None or df.empty or "美国国债收益率10年" not in df.columns:
            return pd.DataFrame(columns=["date", "us10y"])
        out = pd.DataFrame({
            "date": df["日期"].astype(str).str[:10],
            "us10y": pd.to_numeric(df["美国国债收益率10年"], errors="coerce"),
        })
        return _clean_series(out, "us10y")
    except Exception as e:
        logger.warning(f"[GoldDxy] 10Y 美债收益率拉取失败: {e}")
        return pd.DataFrame(columns=["date", "us10y"])


def _corr_label(corr_val: Optional[float]) -> str:
    if corr_val is None:
        return "样本不足"
    if corr_val <= -0.35:
        return "经典负相关"
    if corr_val >= 0.25:
        return "脱锚正相关"
    return "弱相关过渡"


def _classify_regime(gold_ret: float, dxy_ret: float) -> Dict[str, str]:
    """DXY 四象限联动定性"""
    if dxy_ret <= 0 and gold_ret > 0:
        return {
            "code": "classic_tailwind",
            "badge": "经典顺风 · 弱美元助推",
            "badge_class": "regime-success",
            "title": "美元走弱 · 经典跷跷板顺风",
            "desc": "美元指数回落释放汇率与流动性顺风，黄金按传统定价逻辑稳步走强",
        }
    if dxy_ret > 0 and gold_ret > 0:
        return {
            "code": "decoupled_rally",
            "badge": "脱锚同涨 · 避险共振",
            "badge_class": "regime-warning",
            "title": "金元同涨 · 主权避险脱锚",
            "desc": "打破传统负相关规律，强美元环境下黄金依然上行，反映避险与去美元化买盘强劲",
        }
    if dxy_ret > 0 and gold_ret <= 0:
        return {
            "code": "dxy_headwind",
            "badge": "美元虹吸 · 强美元压制",
            "badge_class": "regime-danger",
            "title": "强美元压制 · 流动性虹吸",
            "desc": "美元走强推高持有无息黄金的机会成本，黄金短期面临计价与资金分流压制",
        }
    return {
        "code": "dual_pullback",
        "badge": "双双承压 · 资金轮动",
        "badge_class": "regime-info",
        "title": "金元同弱 · 资金转向风险资产",
        "desc": "避险需求降温，资金同时撤离美元与黄金，流向权益或其他高弹性资产",
    }


def _classify_us10y_regime(gold_ret: float, change_bp: float) -> Dict[str, str]:
    """US10Y 四象限联动定性"""
    if change_bp <= 0 and gold_ret > 0:
        return {
            "code": "rate_tailwind",
            "badge": "降息顺风 · 利率下行助推",
            "badge_class": "regime-success",
            "title": "美债利率回落 · 机会成本下降",
            "desc": "10Y 美债收益率下行降低持有无息黄金的机会成本，黄金按传统利率锚顺风走强",
        }
    if change_bp > 0 and gold_ret > 0:
        return {
            "code": "credit_decoupling",
            "badge": "脱锚同涨 · 信用重定价",
            "badge_class": "regime-warning",
            "title": "金债同涨 · 主权信用脱锚",
            "desc": "美债收益率上行却压不住金价，市场正在定价主权债务压力、通胀黏性或央行去美元化",
        }
    if change_bp > 0 and gold_ret <= 0:
        return {
            "code": "rate_headwind",
            "badge": "高息压制 · 贴现率抽水",
            "badge_class": "regime-danger",
            "title": "美债利率走高 · 高息压制金价",
            "desc": "无风险美债收益率上行抬升黄金持有机会成本，资金阶段性偏向高息固收资产",
        }
    return {
        "code": "dual_pullback",
        "badge": "双双回落 · 避险降温",
        "badge_class": "regime-info",
        "title": "利率与金价同落 · 避险降温",
        "desc": "长端利率与金价同步回落，避险情绪与通胀预期阶段性降温",
    }


def _calc_period_metrics(df_slice: pd.DataFrame) -> Dict[str, Any]:
    """基于切片区间计算 DXY 基准指标"""
    g0 = float(df_slice["gold"].iloc[0])
    g1 = float(df_slice["gold"].iloc[-1])
    d0 = float(df_slice["dxy"].iloc[0])
    d1 = float(df_slice["dxy"].iloc[-1])

    gold_ret = round((g1 - g0) / g0 * 100, 2)
    dxy_ret = round((d1 - d0) / d0 * 100, 2)

    r0 = g0 / d0
    r1 = g1 / d1
    ratio_ret = round((r1 - r0) / r0 * 100, 2)

    ret_df = df_slice[["gold", "dxy"]].pct_change().dropna()
    corr_val: Optional[float] = None
    if len(ret_df) >= 5 and ret_df["gold"].std() > 0 and ret_df["dxy"].std() > 0:
        raw_corr = ret_df["gold"].corr(ret_df["dxy"])
        if pd.notna(raw_corr):
            corr_val = round(float(raw_corr), 2)

    return {
        "points": int(len(df_slice)),
        "start_date": str(df_slice["date"].iloc[0]),
        "end_date": str(df_slice["date"].iloc[-1]),
        "gold_ret": gold_ret,
        "dxy_ret": dxy_ret,
        "ratio_ret": ratio_ret,
        "correlation": corr_val,
        "corr_label": _corr_label(corr_val),
        "regime": _classify_regime(gold_ret, dxy_ret),
    }


def _calc_us10y_period_metrics(df_slice: pd.DataFrame) -> Dict[str, Any]:
    """基于切片区间计算 10Y 美债收益率基准指标"""
    valid = df_slice.dropna(subset=["us10y"]).copy()
    if len(valid) < 5:
        return {
            "points": int(len(valid)),
            "start_date": None,
            "end_date": None,
            "gold_ret": None,
            "us10y_start": None,
            "us10y_end": None,
            "us10y_change_bp": None,
            "us10y_ret": None,
            "correlation": None,
            "corr_label": "样本不足",
            "regime": {
                "code": "insufficient",
                "badge": "样本不足",
                "badge_class": "regime-info",
                "title": "样本不足",
                "desc": "当前周期 10Y 美债数据样本不足",
            },
        }

    g0 = float(valid["gold"].iloc[0])
    g1 = float(valid["gold"].iloc[-1])
    y0 = float(valid["us10y"].iloc[0])
    y1 = float(valid["us10y"].iloc[-1])

    gold_ret = round((g1 - g0) / g0 * 100, 2)
    change_bp = round((y1 - y0) * 100, 0)
    us10y_ret = round((y1 - y0) / y0 * 100, 2) if y0 > 0 else 0.0

    gold_pct = valid["gold"].pct_change()
    y_diff = valid["us10y"].diff()
    pair = pd.DataFrame({"g": gold_pct, "y": y_diff}).dropna()
    corr_val: Optional[float] = None
    if len(pair) >= 5 and pair["g"].std() > 0 and pair["y"].std() > 0:
        raw_corr = pair["g"].corr(pair["y"])
        if pd.notna(raw_corr):
            corr_val = round(float(raw_corr), 2)

    return {
        "points": int(len(valid)),
        "start_date": str(valid["date"].iloc[0]),
        "end_date": str(valid["date"].iloc[-1]),
        "gold_ret": gold_ret,
        "us10y_start": round(y0, 2),
        "us10y_end": round(y1, 2),
        "us10y_change_bp": change_bp,
        "us10y_ret": us10y_ret,
        "correlation": corr_val,
        "corr_label": _corr_label(corr_val),
        "regime": _classify_us10y_regime(gold_ret, change_bp),
    }


class GoldDxyCorrelation:
    """美元指数 / 10Y 美债收益率与黄金双基准联动分析"""

    @staticmethod
    @cached("metals:gold_dxy_v3", ttl=1800, stale_ttl=86400, sync_on_cold=True)
    def get_gold_dxy_relation() -> Dict[str, Any]:
        with ThreadPoolExecutor(max_workers=3) as executor:
            fut_gold = executor.submit(_fetch_gold_df)
            fut_dxy = executor.submit(_fetch_dxy_df)
            fut_us10y = executor.submit(_fetch_us10y_df)
            df_gold = fut_gold.result()
            df_dxy = fut_dxy.result()
            df_us10y = fut_us10y.result()

        if df_gold.empty or df_dxy.empty:
            return {
                "error": True,
                "message": "未能获取完整的黄金或美元指数历史日线",
            }

        merged = pd.merge(df_gold, df_dxy, on="date", how="inner")
        merged = merged.sort_values("date").tail(800).reset_index(drop=True)

        if len(merged) < 20:
            return {
                "error": True,
                "message": f"共同交易日样本不足 ({len(merged)} 天)",
            }

        # 对齐 10Y 美债收益率 (left join + 前向填充节假日/1日公布时差)
        if df_us10y is not None and not df_us10y.empty:
            merged = pd.merge(merged, df_us10y, on="date", how="left")
            merged["us10y"] = merged["us10y"].ffill()
            us10y_latest_val = round(float(df_us10y["us10y"].iloc[-1]), 2)
            us10y_latest_date = str(df_us10y["date"].iloc[-1])
        else:
            merged["us10y"] = None
            us10y_latest_val = None
            us10y_latest_date = None

        latest_row = merged.iloc[-1]
        gold_close = round(float(latest_row["gold"]), 2)
        dxy_close = round(float(latest_row["dxy"]), 2)
        gold_dxy_ratio = round(gold_close / dxy_close, 2)

        if dxy_close >= 103.0:
            dxy_level = "高位压制"
        elif dxy_close <= 98.0:
            dxy_level = "弱势区间"
        else:
            dxy_level = "中性震荡"

        if us10y_latest_val is None:
            us10y_level = "数据暂缺"
        elif us10y_latest_val >= 5.0:
            us10y_level = "破5%高压"
        elif us10y_latest_val >= 4.5:
            us10y_level = "高息区间"
        elif us10y_latest_val <= 3.5:
            us10y_level = "宽松舒适"
        else:
            us10y_level = "中性水位"

        period_lengths = {
            "20d": 21,
            "60d": 61,
            "1y": 253,
            "3y": 757,
        }
        periods: Dict[str, Any] = {}
        periods_us10y: Dict[str, Any] = {}
        for key, n_pts in period_lengths.items():
            sub = merged.tail(min(n_pts, len(merged)))
            periods[key] = _calc_period_metrics(sub)
            periods_us10y[key] = _calc_us10y_period_metrics(sub)

        history: List[List[Any]] = [
            [
                str(row["date"]),
                round(float(row["gold"]), 2),
                round(float(row["dxy"]), 2),
                round(float(row["us10y"]), 2) if pd.notna(row["us10y"]) else None,
            ]
            for _, row in merged.iterrows()
        ]

        return {
            "status": "ok",
            "latest": {
                "date": str(latest_row["date"]),
                "gold_close": gold_close,
                "dxy_close": dxy_close,
                "gold_dxy_ratio": gold_dxy_ratio,
                "dxy_level": dxy_level,
                "us10y_close": us10y_latest_val,
                "us10y_date": us10y_latest_date,
                "us10y_level": us10y_level,
            },
            "periods": periods,
            "periods_us10y": periods_us10y,
            "history": history,
        }
