"""
获取黄金资金面/基本面宏观数据：
1. 中国央行黄金与外汇储备 (macro_china_foreign_exchange_gold)
2. 全球最大黄金 ETF (SPDR Gold Trust) 持仓 (macro_cons_gold)
3. 全球黄金与美债持有对照：官方黄金储备 Top 10 (WGC/IMF + 中国实时联动) 与海外美债持有 Top 10 (美国财政部 TIC)
"""

import akshare as ak
import os
import pandas as pd
from typing import Any, Dict, List, Optional
from urllib.parse import quote
from ...core.cache import cached
from ...core.config import settings
from ...core.utils import safe_float, get_beijing_time, akshare_call_with_retry
from ...core.logger import logger

TIC_TABLE5_URL = "https://ticdata.treasury.gov/resource-center/data-chart-center/tic/Documents/slt_table5.txt"
WGC_GOLD_BENCHMARK_DATE = "2026-Q3"

# WGC/IMF 官方黄金储备 Top 10 基准（单位：吨；中国条目会在运行时自动替换为外汇局最新月度实盘值）
WGC_GOLD_BENCHMARK: List[Dict[str, Any]] = [
    {"code": "US", "country": "美国", "en": "United States", "tonnes": 8133.5},
    {"code": "DE", "country": "德国", "en": "Germany", "tonnes": 3350.3},
    {"code": "IT", "country": "意大利", "en": "Italy", "tonnes": 2451.8},
    {"code": "FR", "country": "法国", "en": "France", "tonnes": 2437.0},
    {"code": "CN", "country": "中国", "en": "China", "tonnes": 2410.0},
    {"code": "RU", "country": "俄罗斯", "en": "Russia", "tonnes": 2298.5},
    {"code": "CH", "country": "瑞士", "en": "Switzerland", "tonnes": 1039.9},
    {"code": "IN", "country": "印度", "en": "India", "tonnes": 880.2},
    {"code": "JP", "country": "日本", "en": "Japan", "tonnes": 846.0},
    {"code": "PL", "country": "波兰", "en": "Poland", "tonnes": 632.0},
]

TIC_COUNTRY_CN_MAP: Dict[str, str] = {
    "Japan": "日本",
    "United Kingdom": "英国",
    "China, Mainland": "中国内地",
    "Belgium": "比利时",
    "Cayman Islands": "开曼群岛",
    "Canada": "加拿大",
    "Luxembourg": "卢森堡",
    "Ireland": "爱尔兰",
    "France": "法国",
    "Taiwan": "中国台湾",
    "Switzerland": "瑞士",
    "Singapore": "新加坡",
    "Hong Kong": "中国香港",
    "India": "印度",
    "Norway": "挪威",
    "Brazil": "巴西",
    "Korea, South": "韩国",
    "Saudi Arabia": "沙特阿拉伯",
    "Bermuda": "百慕大",
    "Germany": "德国",
}

TIC_COUNTRY_EN_MAP: Dict[str, str] = {
    "Taiwan": "Taiwan, China",
    "Hong Kong": "Hong Kong, China",
    "Macao": "Macao, China",
    "Macau": "Macao, China",
}


def _parse_tic_num(raw: str) -> Optional[float]:
    text = str(raw or "").strip().replace(",", "")
    if not text or text.lower() in ("n.a.", "na", "--"):
        return None
    try:
        return round(float(text), 1)
    except ValueError:
        return None


def parse_tic_table5(raw_text: str, top_n: int = 10) -> Dict[str, Any]:
    """解析美国财政部 TIC Table 5 (Major Foreign Holders of Treasury Securities)"""
    lines = raw_text.splitlines()
    header_idx = -1
    dates: List[str] = []

    for idx, line in enumerate(lines):
        if line.startswith("Country\t"):
            header_idx = idx
            dates = [c.strip() for c in line.split("\t")[1:] if c.strip()]
            break

    if header_idx < 0 or not dates:
        raise ValueError("TIC Table 5 格式异常：未找到 Country 表头")

    latest_date = dates[0]
    prev_date = dates[1] if len(dates) > 1 else None
    yoy_idx = 12 if len(dates) >= 13 else (len(dates) - 1 if len(dates) > 1 else None)
    yoy_date = dates[yoy_idx] if yoy_idx is not None else None

    holders: List[Dict[str, Any]] = []
    foreign_total_b: Optional[float] = None
    foreign_total_mom_b: Optional[float] = None
    foreign_total_yoy_b: Optional[float] = None

    for line in lines[header_idx + 1:]:
        stripped = line.strip()
        if not stripped:
            continue
        if stripped.startswith("Notes:"):
            break

        parts = line.split("\t")
        name = parts[0].strip()
        if not name:
            continue

        lower_name = name.lower()
        if lower_name == "grand total":
            vals = [_parse_tic_num(c) for c in parts[1:]]
            foreign_total_b = vals[0] if vals else None
            if foreign_total_b is not None and len(vals) > 1 and vals[1] is not None:
                foreign_total_mom_b = round(foreign_total_b - vals[1], 1)
            if foreign_total_b is not None and yoy_idx is not None and len(vals) > yoy_idx and vals[yoy_idx] is not None:
                foreign_total_yoy_b = round(foreign_total_b - vals[yoy_idx], 1)
            continue

        if lower_name == "all other" or lower_name.startswith("of which"):
            continue

        vals = [_parse_tic_num(c) for c in parts[1:]]
        latest_val = vals[0] if vals else None
        if latest_val is None:
            continue

        mom_b = (
            round(latest_val - vals[1], 1)
            if len(vals) > 1 and vals[1] is not None
            else None
        )
        yoy_b = (
            round(latest_val - vals[yoy_idx], 1)
            if yoy_idx is not None and len(vals) > yoy_idx and vals[yoy_idx] is not None
            else None
        )

        holders.append({
            "country": TIC_COUNTRY_CN_MAP.get(name, name),
            "en": TIC_COUNTRY_EN_MAP.get(name, name),
            "holdings_b": latest_val,
            "mom_b": mom_b,
            "yoy_b": yoy_b,
            "is_china": name == "China, Mainland",
        })

    holders.sort(key=lambda x: x["holdings_b"], reverse=True)
    top_items = []
    for rank, item in enumerate(holders[:top_n], start=1):
        top_items.append({"rank": rank, **item})

    return {
        "date": latest_date,
        "prev_date": prev_date,
        "yoy_date": yoy_date,
        "items": top_items,
        "foreign_total_b": foreign_total_b,
        "foreign_total_mom_b": foreign_total_mom_b,
        "foreign_total_yoy_b": foreign_total_yoy_b,
        "source": "美国财政部 TIC",
    }


def _fetch_tic_table5_text() -> str:
    """拉取美国财政部 TIC Table 5 原始制表符文本（直连失败回退 CF Worker 代理）"""
    from curl_cffi import requests as curl_requests

    try:
        resp = curl_requests.get(TIC_TABLE5_URL, impersonate="chrome120", timeout=12)
        if resp.status_code == 200 and "Country\t" in resp.text:
            return resp.text
        logger.warning(f"[TIC] 直连返回异常 HTTP {resp.status_code}")
    except Exception as exc:
        logger.warning(f"[TIC] 直连失败: {exc}")

    proxy_base = getattr(settings, "CF_WORKER_PROXY_URL", None) or os.getenv("CF_WORKER_PROXY_URL")
    if proxy_base:
        proxy_url = f"{proxy_base.rstrip('/')}?url={quote(TIC_TABLE5_URL, safe='')}"
        resp = curl_requests.get(proxy_url, impersonate="chrome120", timeout=12)
        if resp.status_code == 200 and "Country\t" in resp.text:
            return resp.text

    raise RuntimeError("无法获取美国财政部 TIC 美债持有数据")


class GoldFundFlows:
    """黄金资金面与储备分析"""

    @staticmethod
    @cached("metals:reserves:china_v5", ttl=86400, stale_ttl=86400 * 7)
    def get_china_gold_reserves() -> Dict[str, Any]:
        """获取中国央行黄金储备数据及分析"""
        try:
            df = akshare_call_with_retry(ak.macro_china_foreign_exchange_gold)
            if df.empty:
                raise ValueError("无法获取中国央行黄金储备数据")
            
            # 日期清洗与按时间排序 (纠正 string 字母排序 of the Bug)
            def parse_date(date_str: str):
                parts = date_str.split('.')
                return int(parts[0]) * 100 + int(parts[1])
            
            df['sort_key'] = df['统计时间'].apply(parse_date)
            df = df.sort_values(by='sort_key').reset_index(drop=True)
            
            # 计算月度变动
            df['net_change'] = df['黄金储备'].diff()
            df['year'] = df['统计时间'].apply(lambda x: int(x.split('.')[0]))
            
            latest_row = df.iloc[-1]
            current_val = float(latest_row['黄金储备'])  # 万盎司
            net_change = float(latest_row['net_change']) if not pd.isna(latest_row['net_change']) else 0.0  # 万盎司
            
            # 吨换算: 10,000 ounces = 0.311035 tonnes
            current_tonnes = round(current_val * 0.311035, 1)
            net_change_tonnes = round(net_change * 0.311035, 2)
            
            # 计算 5 年分位数 (60 个月)
            recent_5y = df.tail(60)
            valid_changes = recent_5y['net_change'].dropna().tolist()
            if valid_changes:
                less_equal = sum(1 for x in valid_changes if x <= net_change)
                percentile = round((less_equal / len(valid_changes)) * 100, 1)
            else:
                percentile = 50.0
            
            # 统计值 (近 10 年)
            recent_10y = df.tail(120)
            hist_max = float(recent_10y['黄金储备'].max())
            hist_min = float(recent_10y['黄金储备'].min())
            hist_avg = float(recent_10y['黄金储备'].mean())
            
            # 构建说明文案
            explanation = (
                "中国央行黄金储备说明：\n"
                "• 数据来源：国家外汇管理局，按月公布期末存量数据\n"
                "• 换算比例：1万盎司 ≈ 0.311 吨\n"
                "• 净变动计算：当前月官方储备存量 - 上一月存量 = 当月净买入/卖出量\n"
                "• 核心逻辑：央行增持黄金是去美元化、资产多元化及避险的主动体现，长期持续的黄金增持为金价下限提供坚实的核心底部支撑。"
            )
            
            # 格式化日期显示 YYYY-MM
            date_parts = str(latest_row['统计时间']).split('.')
            formatted_date = f"{date_parts[0]}-{int(date_parts[1]):02d}"
            
            # 1. 月度历史 (最近 24 个月)
            monthly_history = []
            for idx, row in df.tail(24).iterrows():
                d_parts = str(row['统计时间']).split('.')
                d_formatted = f"{d_parts[0]}-{int(d_parts[1]):02d}"
                monthly_history.append({
                    "date": d_formatted,
                    "net_change_tonnes": round((float(row['net_change']) if not pd.isna(row['net_change']) else 0.0) * 0.311035, 2)
                })
                
            # 2. 年度历史 (最近 10 年)
            df_annual = df.groupby('year').agg({
                '黄金储备': 'last',
                'net_change': 'sum'
            }).reset_index()
            
            annual_history = []
            for idx, row in df_annual.tail(10).iterrows():
                annual_history.append({
                    "date": f"{int(row['year'])}年",
                    "net_change_tonnes": round((float(row['net_change']) if not pd.isna(row['net_change']) else 0.0) * 0.311035, 2)
                })
            
            yoy_change = float(df.tail(12)['net_change'].sum()) if len(df) >= 12 else float(df['net_change'].sum())
            yoy_change_tonnes = round(yoy_change * 0.311035, 2)

            return {
                "date": formatted_date,
                "current_value": round(current_val, 1),
                "current_tonnes": current_tonnes,
                "net_change": round(net_change, 1),
                "net_change_tonnes": net_change_tonnes,
                "yoy_change_tonnes": yoy_change_tonnes,
                "percentile": percentile,
                "historical_high": round(hist_max * 0.311035, 1),
                "historical_low": round(hist_min * 0.311035, 1),
                "historical_avg": round(hist_avg * 0.311035, 1),
                "update_time": get_beijing_time().strftime("%Y-%m-%d %H:%M:%S"),
                "explanation": explanation,
                "monthly_history": monthly_history,
                "annual_history": annual_history
            }
            
        except Exception as e:
            logger.error(f"❌ 获取中国央行黄金储备失败: {e}")
            return {"error": str(e), "current_value": 0.0}

    @staticmethod
    @cached("metals:reserves:spdr_v4", ttl=86400, stale_ttl=86400 * 7)
    def get_spdr_etf_holdings() -> Dict[str, Any]:
        """获取全球最大黄金 ETF (SPDR) 持仓数据及分析"""
        try:
            df = akshare_call_with_retry(ak.macro_cons_gold)
            if df.empty:
                raise ValueError("无法获取 SPDR 黄金持仓数据")
            
            df = df.sort_values(by='日期').reset_index(drop=True)
            
            df['total_inventory'] = pd.to_numeric(df['总库存'], errors='coerce')
            df['change'] = pd.to_numeric(df['增持/减持'], errors='coerce')
            df['total_value'] = pd.to_numeric(df['总价值'], errors='coerce')
            
            # 提取年、月用于重采样聚合
            def get_year_month(x):
                if hasattr(x, 'year'):
                    return x.year, x.month
                parts = str(x).split('-')
                return int(parts[0]), int(parts[1])

            df['year'] = df['日期'].apply(lambda x: get_year_month(x)[0])
            df['month'] = df['日期'].apply(lambda x: get_year_month(x)[1])
            
            latest_row = df.iloc[-1]
            current_tonnes = float(latest_row['total_inventory'])
            change_tonnes = float(latest_row['change']) if not pd.isna(latest_row['change']) else 0.0
            total_value_usd = float(latest_row['total_value'])
            
            # 计算 5 年分位数 (约 1250 个交易日)
            recent_5y = df.tail(1250)
            valid_inventories = recent_5y['total_inventory'].dropna().tolist()
            if valid_inventories:
                less_equal = sum(1 for x in valid_inventories if x <= current_tonnes)
                percentile = round((less_equal / len(valid_inventories)) * 100, 1)
            else:
                percentile = 50.0
                
            # 统计值 (近 5 年)
            hist_max = float(recent_5y['total_inventory'].max())
            hist_min = float(recent_5y['total_inventory'].min())
            hist_avg = float(recent_5y['total_inventory'].mean())
            
            explanation = (
                "SPDR Gold Trust 黄金持仓说明：\n"
                "• 数据来源：SPDR 官方持仓披露，按每个美股交易日晚间更新\n"
                "• 属性地位：全球规模及流动性最大的黄金实物 ETF，是全球金融机构 and 主力散户买卖黄金的最前沿指标\n"
                "• 核心逻辑：ETF 持仓变化代表微观民间和投资性资金配置实物金的意愿，与金价走势正相关极高，持仓高水位百分位代表看多情绪拥挤，反之代表抛售见底。"
            )
            
            # 1. 月度历史 (聚合，最近 24 个月)
            df_monthly = df.groupby(['year', 'month']).agg({
                'total_inventory': 'last',
                'change': 'sum'
            }).reset_index()
            
            monthly_history = []
            for idx, row in df_monthly.tail(24).iterrows():
                monthly_history.append({
                    "date": f"{int(row['year'])}-{int(row['month']):02d}",
                    "tonnes": float(row['total_inventory']),
                    "change": float(row['change']) if not pd.isna(row['change']) else 0.0
                })
                
            # 2. 年度历史 (聚合，最近 10 年)
            df_annual = df.groupby('year').agg({
                'total_inventory': 'last',
                'change': 'sum'
            }).reset_index()
            
            annual_history = []
            for idx, row in df_annual.tail(10).iterrows():
                annual_history.append({
                    "date": f"{int(row['year'])}年",
                    "tonnes": float(row['total_inventory']),
                    "change": float(row['change']) if not pd.isna(row['change']) else 0.0
                })
            
            return {
                "date": str(latest_row['日期']),
                "current_tonnes": round(current_tonnes, 2),
                "change_tonnes": round(change_tonnes, 2),
                "total_value_usd": total_value_usd,
                "percentile": percentile,
                "historical_high": round(hist_max, 2),
                "historical_low": round(hist_min, 2),
                "historical_avg": round(hist_avg, 2),
                "update_time": get_beijing_time().strftime("%Y-%m-%d %H:%M:%S"),
                "explanation": explanation,
                "monthly_history": monthly_history,
                "annual_history": annual_history
            }
            
        except Exception as e:
            logger.error(f"❌ 获取 SPDR 黄金持仓失败: {e}")
            return {"error": str(e), "current_tonnes": 0.0}

    @staticmethod
    @cached(
        "metals:reserves:sovereign_v2",
        ttl=43200,
        stale_ttl=86400 * 14,
        sync_on_cold=True,
    )
    def get_sovereign_reserves() -> Dict[str, Any]:
        """获取全球主要国家官方黄金储备 Top 10 与美债持有 Top 10 对照数据"""
        china_live_date: Optional[str] = None
        china_live_tonnes: Optional[float] = None
        china_mom_tonnes: Optional[float] = None
        china_yoy_tonnes: Optional[float] = None

        try:
            china_res = GoldFundFlows.get_china_gold_reserves()
            china_data = china_res.get("data", china_res) if isinstance(china_res, dict) else {}
            if isinstance(china_data, dict) and not china_data.get("error"):
                tonnes_val = safe_float(china_data.get("current_tonnes"))
                if tonnes_val > 0:
                    china_live_tonnes = round(tonnes_val, 1)
                    china_live_date = china_data.get("date")
                    china_mom_tonnes = safe_float(china_data.get("net_change_tonnes"))
                    if china_data.get("yoy_change_tonnes") is not None:
                        china_yoy_tonnes = round(safe_float(china_data.get("yoy_change_tonnes")), 2)
                    else:
                        hist = china_data.get("monthly_history") or []
                        if hist:
                            china_yoy_tonnes = round(
                                sum(safe_float(m.get("net_change_tonnes")) for m in hist[-12:]),
                                2,
                            )
        except Exception as exc:
            logger.warning(f"[Sovereign] 联动中国央行黄金储备失败，回退基准值: {exc}")

        gold_items: List[Dict[str, Any]] = []
        for entry in WGC_GOLD_BENCHMARK:
            item = {
                "code": entry["code"],
                "country": entry["country"],
                "en": entry["en"],
                "tonnes": entry["tonnes"],
                "is_china": entry["code"] == "CN",
                "is_live": False,
                "live_date": None,
                "mom_tonnes": None,
                "yoy_tonnes": None,
            }
            if entry["code"] == "CN" and china_live_tonnes is not None:
                item["tonnes"] = china_live_tonnes
                item["is_live"] = True
                item["live_date"] = china_live_date
                item["mom_tonnes"] = china_mom_tonnes
                item["yoy_tonnes"] = china_yoy_tonnes
            gold_items.append(item)

        gold_items.sort(key=lambda x: x["tonnes"], reverse=True)
        for rank, item in enumerate(gold_items, start=1):
            item["rank"] = rank

        try:
            tic_raw = _fetch_tic_table5_text()
            us_treasury = parse_tic_table5(tic_raw, top_n=10)
        except Exception as exc:
            logger.error(f"❌ 获取海外美债持有排行失败: {exc}")
            us_treasury = {"error": str(exc), "items": []}

        return {
            "gold_reserves": {
                "benchmark_date": WGC_GOLD_BENCHMARK_DATE,
                "china_live_date": china_live_date,
                "source": "WGC / IMF / 中国外汇局",
                "items": gold_items,
            },
            "us_treasury": us_treasury,
            "updated_at": get_beijing_time().strftime("%Y-%m-%d %H:%M:%S"),
        }
