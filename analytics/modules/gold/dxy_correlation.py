#!/usr/bin/env python
# -*- coding:utf-8 -*-
"""
美元指数 (DXY) / 10Y 美债收益率 (US10Y) & CPI 实际利率与黄金联动分析模块
核心逻辑：
1. 四路并发获取 COMEX 黄金、美元指数 (DXY)、10Y 美债收益率与美国月度 CPI 同比（国内兜底 AKShare，海外同步支持 FRED）
2. 对齐共同交易日（最多 800 条，覆盖 3 年周期），按 CPI 公布日期向后匹配（无前视偏差）并计算日频 CPI 口径实际利率 (US10Y - CPI)
3. 计算 20日 / 60日 / 1年 / 3年 四个维度的 DXY 与 US10Y（含实际利率）联动指标、相关系数 r 与四象限定性
"""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import io
from typing import Any, Dict, List, Optional
import akshare as ak
import pandas as pd
import requests

from ...core.cache import cached
from ...core.logger import logger
from ...core.utils import akshare_call_with_retry
from ..chart.indices_comparison import fetch_eastmoney_index_kline, fetch_sina_dxy_kline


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
    """优先 Yahoo DX-Y.NYB，失败依次兜底新浪外汇 DINIW 与东方财富 100.UDI"""
    df_yf = _fetch_yahoo_chart_df("DX-Y.NYB", "dxy", timeout=4)
    if not df_yf.empty and len(df_yf) >= 200:
        return df_yf
    df_sina = _clean_series(fetch_sina_dxy_kline(), "dxy")
    if not df_sina.empty and len(df_sina) >= 200:
        return df_sina
    df_em = _clean_series(fetch_eastmoney_index_kline("100.UDI"), "dxy")
    return df_em if not df_em.empty else df_sina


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


def _fetch_us_cpi_df() -> pd.DataFrame:
    """获取美国未季调 CPI 年率 (YoY) 历史序列：优先 AKShare macro_usa_cpi_yoy（含精确公布日），失败兜底 FRED CPIAUCSL"""
    cols = ["release_date", "obs_month", "cpi_yoy"]
    try:
        df = akshare_call_with_retry(ak.macro_usa_cpi_yoy, max_retries=2, use_throttle=False)
        if df is not None and not df.empty and "发布日期" in df.columns and "现值" in df.columns:
            obs_series = df["时间"] if "时间" in df.columns else df["发布日期"]
            out = pd.DataFrame({
                "release_date": df["发布日期"].astype(str).str[:10],
                "obs_month": obs_series.astype(str).str[:7],
                "cpi_yoy": pd.to_numeric(df["现值"], errors="coerce"),
            })
            out = out.dropna(subset=["release_date", "cpi_yoy"])
            out = out[out["release_date"].str.len() == 10]
            # 过滤跨年度历史修订脏数据（如 2009-01 误标发布日 2025-05-27 导致 0.0% 尖刺）
            obs_dt = pd.to_datetime(out["obs_month"] + "-01", errors="coerce")
            rel_dt = pd.to_datetime(out["release_date"], errors="coerce")
            lag_days = (rel_dt - obs_dt).dt.days
            out = out[(lag_days >= 15) & (lag_days <= 120)]
            out = out.sort_values("release_date").drop_duplicates(subset=["release_date"], keep="last")
            if len(out) >= 12:
                return out.reset_index(drop=True)[cols]
    except Exception as e:
        logger.debug(f"[GoldDxy] AKShare 美国 CPI 拉取跳过: {e}")

    try:
        from curl_cffi import requests as cf_requests

        resp = cf_requests.get(
            "https://fred.stlouisfed.org/graph/fredgraph.csv?id=CPIAUCSL",
            impersonate="chrome120",
            timeout=5,
        )
        if resp.status_code == 200 and resp.text:
            fdf = pd.read_csv(io.StringIO(resp.text))
            if len(fdf.columns) >= 2:
                val_col = fdf.columns[1]
                fdf[val_col] = pd.to_numeric(fdf[val_col], errors="coerce")
                fdf = fdf.dropna(subset=[val_col]).sort_values("observation_date").reset_index(drop=True)
                fdf["cpi_yoy"] = ((fdf[val_col] / fdf[val_col].shift(12)) - 1.0) * 100.0
                fdf = fdf.dropna(subset=["cpi_yoy"])
                if not fdf.empty:
                    obs_dt = pd.to_datetime(fdf["observation_date"], errors="coerce")
                    rel_dt = obs_dt + pd.DateOffset(months=1) + pd.Timedelta(days=11)
                    out = pd.DataFrame({
                        "release_date": rel_dt.dt.strftime("%Y-%m-%d"),
                        "obs_month": fdf["observation_date"].astype(str).str[:7],
                        "cpi_yoy": fdf["cpi_yoy"].round(2),
                    })
                    out = out.dropna(subset=["release_date", "cpi_yoy"])
                    return out.sort_values("release_date").reset_index(drop=True)[cols]
    except Exception as e:
        logger.warning(f"[GoldDxy] 美国 CPI 兜底拉取失败: {e}")

    return pd.DataFrame(columns=cols)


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
            "badge_en": "Classic Tailwind · Weak USD",
            "badge_class": "regime-success",
            "title": "美元走弱 · 经典跷跷板顺风",
            "title_en": "Weak USD · Classic Seesaw Tailwind",
            "desc": "美元指数回落释放汇率与流动性顺风，黄金按传统定价逻辑稳步走强",
            "desc_en": "A softer US Dollar eases FX and liquidity conditions, supporting gold under its classic inverse pricing regime.",
        }
    if dxy_ret > 0 and gold_ret > 0:
        return {
            "code": "decoupled_rally",
            "badge": "脱锚同涨 · 避险共振",
            "badge_en": "Decoupled Rally · Safe-Haven Bid",
            "badge_class": "regime-warning",
            "title": "金元同涨 · 主权避险脱锚",
            "title_en": "Gold & USD Up · Safe-Haven Decoupling",
            "desc": "打破传统负相关规律，强美元环境下黄金依然上行，反映避险与去美元化买盘强劲",
            "desc_en": "Gold rises alongside a stronger USD, signaling sovereign reserve diversification and safe-haven demand.",
        }
    if dxy_ret > 0 and gold_ret <= 0:
        return {
            "code": "dxy_headwind",
            "badge": "美元虹吸 · 强美元压制",
            "badge_en": "USD Headwind · Liquidity Drain",
            "badge_class": "regime-danger",
            "title": "强美元压制 · 流动性虹吸",
            "title_en": "Strong USD · Liquidity Headwind",
            "desc": "美元走强推高持有无息黄金的机会成本，黄金短期面临计价与资金分流压制",
            "desc_en": "Dollar strength raises the opportunity cost of non-yielding gold, weighing on short-term momentum.",
        }
    return {
        "code": "dual_pullback",
        "badge": "双双承压 · 资金轮动",
        "badge_en": "Dual Pullback · Risk Rotation",
        "badge_class": "regime-info",
        "title": "金元同弱 · 资金转向风险资产",
        "title_en": "Gold & USD Down · Rotation to Risk",
        "desc": "避险需求降温，资金同时撤离美元与黄金，流向权益或其他高弹性资产",
        "desc_en": "Defensive demand cools as capital rotates out of both USD and gold toward equities and risk assets.",
    }


def _classify_us10y_regime(
    gold_ret: float,
    change_bp: float,
    real_rate_end: Optional[float] = None,
    cpi_end: Optional[float] = None,
) -> Dict[str, str]:
    """US10Y & CPI 实际利率四象限联动定性"""
    macro_note = ""
    macro_note_en = ""
    if real_rate_end is not None and cpi_end is not None:
        macro_note = f"（CPI {cpi_end:.1f}% / 实际利率 {real_rate_end:+.2f}%）"
        macro_note_en = f" (CPI {cpi_end:.1f}% / Real {real_rate_end:+.2f}%)"
    elif real_rate_end is not None:
        macro_note = f"（实际利率 {real_rate_end:+.2f}%）"
        macro_note_en = f" (Real {real_rate_end:+.2f}%)"

    if change_bp <= 0 and gold_ret > 0:
        return {
            "code": "rate_tailwind",
            "badge": "降息顺风 · 利率下行助推",
            "badge_en": "Rate Tailwind · Falling Yields",
            "badge_class": "regime-success",
            "title": "美债利率回落 · 实际利率走低" if real_rate_end is not None else "美债利率回落 · 机会成本下降",
            "title_en": "Lower Treasury Yields · Easing Real Rates" if real_rate_end is not None else "Lower Treasury Yields · Lower Opportunity Cost",
            "desc": f"10Y 美债回落压低持有黄金的机会成本{macro_note}，黄金按传统利率锚顺风走强",
            "desc_en": f"Falling 10Y yields reduce the opportunity cost of holding gold{macro_note_en}, supporting bullion.",
        }
    if change_bp > 0 and gold_ret > 0:
        return {
            "code": "credit_decoupling",
            "badge": "脱锚同涨 · 抗通胀/信用重定价",
            "badge_en": "Decoupled Rally · Inflation / Fiscal Hedge",
            "badge_class": "regime-warning",
            "title": "金债同涨 · 通胀黏性与信用脱锚",
            "title_en": "Gold & Yields Up · Credit Decoupling",
            "desc": f"名义利率上行仍压不住金价{macro_note}，市场正在定价通胀黏性、主权债务或去美元化买盘",
            "desc_en": f"Gold climbs despite rising nominal yields{macro_note_en}, reflecting sticky inflation and fiscal hedging.",
        }
    if change_bp > 0 and gold_ret <= 0:
        return {
            "code": "rate_headwind",
            "badge": "高息压制 · 正实际利率抽水",
            "badge_en": "Rate Headwind · High Real Yields",
            "badge_class": "regime-danger",
            "title": "实际利率走高 · 固收抽水压制" if (real_rate_end is not None and real_rate_end > 0) else "美债利率走高 · 高息压制金价",
            "title_en": "Higher Real Yields · Fixed-Income Pull" if (real_rate_end is not None and real_rate_end > 0) else "Higher Yields · Gold Headwind",
            "desc": f"美债收益率走高推升无风险持有门槛{macro_note}，资金阶段性偏向高息固收资产",
            "desc_en": f"Rising Treasury yields lift the risk-free hurdle rate{macro_note_en}, favoring fixed income near term.",
        }
    return {
        "code": "dual_pullback",
        "badge": "双双回落 · 避险与通胀降温",
        "badge_en": "Dual Pullback · Cooling Hedge Bid",
        "badge_class": "regime-info",
        "title": "利率与金价同落 · 避险降温",
        "title_en": "Yields & Gold Down · Cooling Risk Hedge",
        "desc": f"长端利率与金价同步回落{macro_note}，避险情绪与再通胀交易阶段性降温",
        "desc_en": f"Long-end yields and gold ease together{macro_note_en} as inflation and safe-haven trades cool.",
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
    """基于切片区间计算 10Y 美债收益率与 CPI 实际利率基准指标"""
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
            "cpi_start": None,
            "cpi_end": None,
            "real_rate_start": None,
            "real_rate_end": None,
            "real_rate_change_bp": None,
            "real_rate_corr": None,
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

    cpi_start: Optional[float] = None
    cpi_end: Optional[float] = None
    real_rate_start: Optional[float] = None
    real_rate_end: Optional[float] = None
    real_rate_change_bp: Optional[float] = None
    real_rate_corr: Optional[float] = None

    if "cpi_yoy" in valid.columns:
        valid_cpi = valid.dropna(subset=["cpi_yoy"])
        if not valid_cpi.empty:
            cpi_start = round(float(valid_cpi["cpi_yoy"].iloc[0]), 2)
            cpi_end = round(float(valid_cpi["cpi_yoy"].iloc[-1]), 2)

    if "real_rate" in valid.columns:
        valid_rr = valid.dropna(subset=["real_rate"])
        if not valid_rr.empty:
            rr0 = float(valid_rr["real_rate"].iloc[0])
            rr1 = float(valid_rr["real_rate"].iloc[-1])
            real_rate_start = round(rr0, 2)
            real_rate_end = round(rr1, 2)
            real_rate_change_bp = round((rr1 - rr0) * 100, 0)
            rr_diff = valid_rr["real_rate"].diff()
            rr_pair = pd.DataFrame({"g": valid_rr["gold"].pct_change(), "rr": rr_diff}).dropna()
            if len(rr_pair) >= 5 and rr_pair["g"].std() > 0 and rr_pair["rr"].std() > 0:
                raw_rr_corr = rr_pair["g"].corr(rr_pair["rr"])
                if pd.notna(raw_rr_corr):
                    real_rate_corr = round(float(raw_rr_corr), 2)

    return {
        "points": int(len(valid)),
        "start_date": str(valid["date"].iloc[0]),
        "end_date": str(valid["date"].iloc[-1]),
        "gold_ret": gold_ret,
        "us10y_start": round(y0, 2),
        "us10y_end": round(y1, 2),
        "us10y_change_bp": change_bp,
        "us10y_ret": us10y_ret,
        "cpi_start": cpi_start,
        "cpi_end": cpi_end,
        "real_rate_start": real_rate_start,
        "real_rate_end": real_rate_end,
        "real_rate_change_bp": real_rate_change_bp,
        "real_rate_corr": real_rate_corr,
        "correlation": corr_val,
        "corr_label": _corr_label(corr_val),
        "regime": _classify_us10y_regime(gold_ret, change_bp, real_rate_end=real_rate_end, cpi_end=cpi_end),
    }


class GoldDxyCorrelation:
    """美元指数 / 10Y 美债收益率 & CPI 实际利率与黄金联动分析"""

    @staticmethod
    @cached("metals:gold_dxy_v5", ttl=3600, stale_ttl=86400 * 7, sync_on_cold=True)
    def get_gold_dxy_relation() -> Dict[str, Any]:
        with ThreadPoolExecutor(max_workers=4) as executor:
            fut_gold = executor.submit(_fetch_gold_df)
            fut_dxy = executor.submit(_fetch_dxy_df)
            fut_us10y = executor.submit(_fetch_us10y_df)
            fut_cpi = executor.submit(_fetch_us_cpi_df)
            df_gold = fut_gold.result()
            df_dxy = fut_dxy.result()
            df_us10y = fut_us10y.result()
            df_cpi = fut_cpi.result()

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

        # 对齐美国月度 CPI 同比（按公布日期 merge_asof backward，杜绝前视偏差）
        cpi_latest_val: Optional[float] = None
        cpi_prev_val: Optional[float] = None
        cpi_change: Optional[float] = None
        cpi_latest_month: Optional[str] = None
        cpi_latest_date: Optional[str] = None
        cpi_events: List[Dict[str, Any]] = []

        if df_cpi is not None and not df_cpi.empty:
            cpi_align = df_cpi[["release_date", "cpi_yoy"]].copy()
            cpi_align["dt"] = pd.to_datetime(cpi_align["release_date"], errors="coerce")
            cpi_align = cpi_align.dropna(subset=["dt"]).sort_values("dt")

            merged = merged.sort_values("date").reset_index(drop=True)
            merged["dt"] = pd.to_datetime(merged["date"], errors="coerce")
            merged = pd.merge_asof(
                merged.sort_values("dt"),
                cpi_align[["dt", "cpi_yoy"]],
                on="dt",
                direction="backward",
            ).drop(columns=["dt"])
            merged["cpi_yoy"] = merged["cpi_yoy"].ffill()

            cpi_latest_val = round(float(df_cpi["cpi_yoy"].iloc[-1]), 2)
            cpi_latest_month = str(df_cpi["obs_month"].iloc[-1])
            cpi_latest_date = str(df_cpi["release_date"].iloc[-1])
            if len(df_cpi) >= 2:
                cpi_prev_val = round(float(df_cpi["cpi_yoy"].iloc[-2]), 2)
                cpi_change = round(cpi_latest_val - cpi_prev_val, 2)

            # 提取落在图表区间内的 CPI 公布日节点并映射至最近交易日
            trade_dates = merged["date"].tolist()
            min_trade_date = trade_dates[0]
            max_trade_dt = pd.to_datetime(trade_dates[-1])
            sub_events = df_cpi[df_cpi["release_date"] >= min_trade_date]
            seen_trade_dates = set()
            for _, erow in sub_events.iterrows():
                rel_date = str(erow["release_date"])
                idx = merged["date"].searchsorted(rel_date)
                if idx < len(trade_dates):
                    mapped_date = trade_dates[idx]
                elif (pd.to_datetime(rel_date) - max_trade_dt).days <= 4:
                    mapped_date = trade_dates[-1]
                else:
                    continue
                if mapped_date in seen_trade_dates:
                    continue
                seen_trade_dates.add(mapped_date)
                cpi_events.append({
                    "trade_date": mapped_date,
                    "release_date": rel_date,
                    "obs_month": str(erow["obs_month"]),
                    "cpi_yoy": round(float(erow["cpi_yoy"]), 2),
                })
        else:
            merged["cpi_yoy"] = None

        # 计算日频 CPI 口径实际利率 (US10Y - CPI)
        merged["real_rate"] = merged.apply(
            lambda r: round(float(r["us10y"]) - float(r["cpi_yoy"]), 2)
            if pd.notna(r["us10y"]) and pd.notna(r["cpi_yoy"])
            else None,
            axis=1,
        )

        latest_row = merged.iloc[-1]
        gold_close = round(float(latest_row["gold"]), 2)
        dxy_close = round(float(latest_row["dxy"]), 2)
        gold_dxy_ratio = round(gold_close / dxy_close, 2)
        real_rate_latest = (
            round(us10y_latest_val - cpi_latest_val, 2)
            if (us10y_latest_val is not None and cpi_latest_val is not None)
            else None
        )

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

        if real_rate_latest is None:
            real_rate_level = "数据暂缺"
        elif real_rate_latest >= 1.5:
            real_rate_level = "高正利率压制"
        elif real_rate_latest >= 0.5:
            real_rate_level = "温和正利率"
        elif real_rate_latest >= -0.5:
            real_rate_level = "零轴附近"
        else:
            real_rate_level = "负利率顺风"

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
                round(float(row["cpi_yoy"]), 2) if pd.notna(row["cpi_yoy"]) else None,
                round(float(row["real_rate"]), 2) if pd.notna(row["real_rate"]) else None,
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
                "cpi_yoy": cpi_latest_val,
                "cpi_prev": cpi_prev_val,
                "cpi_change": cpi_change,
                "cpi_month": cpi_latest_month,
                "cpi_date": cpi_latest_date,
                "real_rate": real_rate_latest,
                "real_rate_level": real_rate_level,
            },
            "periods": periods,
            "periods_us10y": periods_us10y,
            "cpi_events": cpi_events,
            "history": history,
        }
