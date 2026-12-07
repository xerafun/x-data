#!/usr/bin/env python
# -*- coding:utf-8 -*-
"""
美元指数 (DXY) 与黄金 (COMEX / XAU) 联动分析模块
核心逻辑：
1. 并发获取东方财富 COMEX 黄金 (101.GC00Y) 与美元指数 (100.UDI) 历史日线
2. 对齐共同交易日（最多 800 条，覆盖 3 年周期）
3. 计算 20日 / 60日 / 1年 / 3年 四个维度的累计涨跌幅、金/美元比值变化、日收益率滚动相关系数 r 及四象限联动定性
"""

from concurrent.futures import ThreadPoolExecutor
from typing import Any, Dict, List, Optional
import akshare as ak
import pandas as pd

from ...core.cache import cached
from ...core.logger import logger
from ...core.utils import akshare_call_with_retry
from ..chart.indices_comparison import fetch_eastmoney_index_kline


def _fetch_gold_df() -> Optional[pd.DataFrame]:
    """优先拉取东方财富 COMEX 黄金 (101.GC00Y)，失败兜底 XAU"""
    df = fetch_eastmoney_index_kline("101.GC00Y")
    if df is not None and not df.empty:
        return df
    try:
        fallback_df = akshare_call_with_retry(
            ak.futures_foreign_hist, symbol="XAU", max_retries=2, use_throttle=False
        )
        if fallback_df is not None and not fallback_df.empty:
            if "date" not in fallback_df.columns and "trade_date" in fallback_df.columns:
                fallback_df = fallback_df.rename(columns={"trade_date": "date"})
            return fallback_df[["date", "close"]].copy()
    except Exception as e:
        logger.warning(f"[GoldDxy] XAU 兜底拉取失败: {e}")
    return None


def _clean_series(df: Optional[pd.DataFrame], value_col: str) -> pd.DataFrame:
    """统一清洗为 [date, value_col] 正数升序序列"""
    if df is None or df.empty:
        return pd.DataFrame(columns=["date", value_col])
    out = pd.DataFrame({
        "date": df["date"].astype(str).str[:10],
        value_col: pd.to_numeric(df["close"], errors="coerce"),
    })
    out = out.dropna(subset=["date", value_col])
    out = out[out[value_col] > 0].drop_duplicates(subset=["date"], keep="last")
    return out.sort_values("date").reset_index(drop=True)


def _classify_regime(gold_ret: float, dxy_ret: float) -> Dict[str, str]:
    """四象限联动定性"""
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


def _calc_period_metrics(df_slice: pd.DataFrame) -> Dict[str, Any]:
    """基于切片区间计算收益率、比值变化、日收益率 Pearson 相关系数与象限"""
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

    if corr_val is None:
        corr_label = "样本不足"
    elif corr_val <= -0.35:
        corr_label = "经典负相关"
    elif corr_val >= 0.25:
        corr_label = "脱锚正相关"
    else:
        corr_label = "弱相关过渡"

    return {
        "points": int(len(df_slice)),
        "start_date": str(df_slice["date"].iloc[0]),
        "end_date": str(df_slice["date"].iloc[-1]),
        "gold_ret": gold_ret,
        "dxy_ret": dxy_ret,
        "ratio_ret": ratio_ret,
        "correlation": corr_val,
        "corr_label": corr_label,
        "regime": _classify_regime(gold_ret, dxy_ret),
    }


class GoldDxyCorrelation:
    """美元指数与黄金联动分析"""

    @staticmethod
    @cached("metals:gold_dxy_v1", ttl=1800, stale_ttl=86400, sync_on_cold=True)
    def get_gold_dxy_relation() -> Dict[str, Any]:
        with ThreadPoolExecutor(max_workers=2) as executor:
            fut_gold = executor.submit(_fetch_gold_df)
            fut_dxy = executor.submit(fetch_eastmoney_index_kline, "100.UDI")
            raw_gold = fut_gold.result()
            raw_dxy = fut_dxy.result()

        df_gold = _clean_series(raw_gold, "gold")
        df_dxy = _clean_series(raw_dxy, "dxy")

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

        period_lengths = {
            "20d": 21,
            "60d": 61,
            "1y": 253,
            "3y": 757,
        }
        periods: Dict[str, Any] = {}
        for key, n_pts in period_lengths.items():
            sub = merged.tail(min(n_pts, len(merged)))
            periods[key] = _calc_period_metrics(sub)

        history: List[List[Any]] = [
            [str(row["date"]), round(float(row["gold"]), 2), round(float(row["dxy"]), 2)]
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
            },
            "periods": periods,
            "history": history,
        }
