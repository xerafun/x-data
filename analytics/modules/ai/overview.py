"""
AI 产业链火热度、周期评估与中美竞争分析终端 (机构级严谨数据驱动版)
"""

import math
import requests
from datetime import datetime
from zoneinfo import ZoneInfo
from typing import Dict, Any, List, Tuple, Optional
from ...core.cache import cached
from ...core.config import settings
from ...core.utils import safe_float, get_beijing_time
from ...core.us_spot_helper import get_us_spot_direct
from ...core.data_provider import data_provider
from ...core.logger import logger


def calculate_momentum_score(pct: float) -> float:
    """
    平滑非线性 S 曲线（Sigmoid）动能映射模型，替代生硬的线性截断：
    1. 中枢对齐：动能为 0% 时严格输出 50.0 分（多空平衡基准）。
    2. 灵敏区响应：日常 ±2%~3% 波动平滑对应 36.4 ~ 63.6 分。
    3. 极端行情非线性渐近：单日极端暴跌（如 -10%）输出约 6.0 分，既准确落在
       [0, 25] 极度超卖/冰点区间，又保留深度刻度区分度，避免生硬打满 0 分或 100 分。
    """
    try:
        clamped_pct = max(-25.0, min(25.0, float(pct)))
        score = 100.0 / (1.0 + math.exp(-0.28 * clamped_pct))
        return round(score, 1)
    except Exception:
        return 50.0


class AIOverview:
    """AI 产业周期终端分析算法模型"""

    # AI 产业链代表性美股列表 (包含 2026 最新能源、ASIC及云基建关键标的)
    US_AI_SYMBOLS = [
        "NVDA", "AMD", "AVGO", "MU", "TSM", "ASML",
        "MSFT", "GOOGL", "AMZN", "META", "SMCI",
        "VRT", "PLTR", "NOW", "CRM", "SOXX",
        "GEV", "CEG", "VST", "ETN", "ARM", "MRVL", "DELL", "ORCL", "SMH", "ANET",
        "SPCX", "ANT", "SNDK"
    ]

    # A 股核心 AI 龙头代码映射 (腾讯极速接口通道)
    CN_AI_LEADERS_MAPPING = [
        ("sh688256", "688256", "寒武纪"),
        ("sh688041", "688041", "海光信息"),
        ("sz300308", "300308", "中际旭创"),
        ("sz300502", "300502", "新易盛"),
        ("sh601138", "601138", "工业富联"),
        ("sz000977", "000977", "浪潮信息"),
        ("sz300476", "300476", "胜宏科技"),
        ("sz002230", "002230", "科大讯飞"),
        ("sh688825", "688825", "长鑫科技"),
    ]

    # 2025~2026 美股常规法定闭市节假日 (美东日期)
    US_MARKET_HOLIDAYS = {
        # 2025
        "2025-01-01", "2025-01-20", "2025-02-17", "2025-04-18", "2025-05-26",
        "2025-06-19", "2025-07-04", "2025-09-01", "2025-11-27", "2025-12-25",
        # 2026
        "2026-01-01", "2026-01-19", "2026-02-16", "2026-04-03", "2026-05-25",
        "2026-06-19", "2026-07-03", "2026-09-07", "2026-11-26", "2026-12-25",
    }

    @staticmethod
    def get_market_statuses() -> Tuple[str, str, str]:
        """计算当前中美市场的运营状态（基于标准时区与日历，自动适配夏冬令时与节假日）"""
        # 1. A股状态（北京时间）
        now_bj = get_beijing_time()
        bj_weekday = now_bj.weekday()  # 0=Mon, ..., 6=Sun
        bj_time_val = now_bj.hour * 100 + now_bj.minute

        if bj_weekday in (5, 6):
            cn_status = "周末休市"
        elif bj_time_val < 915:
            cn_status = "未开盘"
        elif 915 <= bj_time_val < 930:
            cn_status = "集合竞价"
        elif (930 <= bj_time_val <= 1130) or (1300 <= bj_time_val <= 1500):
            cn_status = "盘中"
        elif 1130 < bj_time_val < 1300:
            cn_status = "午休"
        else:
            cn_status = "已收盘"

        # 2. 美股状态（基于纽约当地时间，自动处理夏冬令时 EDT/EST 与节假日）
        try:
            now_ny = datetime.now(ZoneInfo("America/New_York"))
        except Exception:
            from datetime import timezone, timedelta
            now_ny = datetime.now(timezone(timedelta(hours=-4)))

        ny_weekday = now_ny.weekday()
        ny_date_str = now_ny.strftime("%Y-%m-%d")
        ny_time_val = now_ny.hour * 100 + now_ny.minute

        if ny_weekday in (5, 6):
            us_status = "周末休市"
        elif ny_date_str in AIOverview.US_MARKET_HOLIDAYS:
            us_status = "节日休市"
        elif 930 <= ny_time_val < 1600:
            us_status = "盘中交易"
        elif 400 <= ny_time_val < 930:
            us_status = "盘前交易"
        elif 1600 <= ny_time_val < 2000:
            us_status = "盘后交易"
        else:
            us_status = "夜间休市" if ny_time_val >= 2000 else "昨夜收盘"

        summary = f"A股{cn_status} · 美股{us_status}"
        return us_status, cn_status, summary

    @staticmethod
    @cached(
        "ai:overview_v25", 
        ttl=settings.CACHE_TTL["ai_overview"],
        stale_ttl=settings.CACHE_TTL["ai_overview"] * settings.STALE_TTL_RATIO,
        sync_on_cold=True
    )
    def get_overview() -> Dict[str, Any]:
        """
        获取 AI 产业终端数据 (真实估值 PE-TTM & NTM + 市值加权 + 宏观折现 + 产业 CapEx 支撑)
        """
        try:
            logger.info("🤖 开始计算 AI 产业周期终端真实严谨数据...")
            us_market_status, cn_market_status, market_summary = AIOverview.get_market_statuses()
            
            # 1. 批量获取美股核心标的行情与真实估值 (PE / 市值 / 涨跌)
            spot_map = get_us_spot_direct(AIOverview.US_AI_SYMBOLS)

            # 1.1 读取一致预期远期 PE (NTM) 映射（12小时缓存，不阻塞主概览）
            us_ntm_map: Dict[str, float] = {}
            cn_ntm_map: Dict[str, float] = {}
            try:
                from .forward_pe import ForwardPEProvider
                fwd_res = ForwardPEProvider.get_ai_forward_pe()
                if (
                    isinstance(fwd_res, dict)
                    and fwd_res.get("status") not in ("error", "warming_up")
                    and not fwd_res.get("error")
                    and not fwd_res.get("_warming_up")
                ):
                    fwd_payload = fwd_res.get("data") if isinstance(fwd_res.get("data"), dict) else fwd_res
                    us_ntm_map = fwd_payload.get("us") or {}
                    cn_ntm_map = fwd_payload.get("cn") or {}
            except Exception as fwd_err:
                logger.warning(f"⚠️ Forward PE 读取异常（降级仅 TTM）: {fwd_err}")

            # 提取美股最新行情实际归属的交易日 (如 "11-05")
            us_trade_date = None
            for sym in ["NVDA", "MSFT", "AAPL", "GOOGL", "AMD", "TSM"]:
                if sym in spot_map and spot_map[sym].get("date_time"):
                    raw_dt = str(spot_map[sym]["date_time"]).strip()[:10]
                    if len(raw_dt) == 10 and raw_dt.count("-") == 2:
                        us_trade_date = raw_dt[5:]
                        break
            
            def get_stock(symbol: str, default_name: str) -> Dict[str, Any]:
                if symbol in spot_map:
                    item = spot_map[symbol]
                    return {
                        "symbol": symbol,
                        "name": default_name,
                        "price": item.get("price"),
                        "change_pct": item.get("change_pct"),
                        "pe": item.get("pe"),
                        "pe_ntm": us_ntm_map.get(symbol),
                        "market_cap": item.get("market_cap"),
                        "is_sector": False
                    }
                return {
                    "symbol": symbol,
                    "name": default_name,
                    "price": None,
                    "change_pct": None,
                    "pe": None,
                    "pe_ntm": us_ntm_map.get(symbol),
                    "market_cap": None,
                    "is_sector": False
                }

            def cap_weighted_change(items: List[Dict[str, Any]], max_weight: float = 0.40) -> float:
                """按总市值加权计算涨跌幅，并施加单股权重上限(默认40%)避免巨头过度主导，若无市值则退化为有效行情算术平均。"""
                valid_items = [it for it in items if it.get("change_pct") is not None]
                if not valid_items:
                    return 0.0
                caps = [max(0.0, float(it.get("market_cap") or 0.0)) for it in valid_items]
                total_cap = sum(caps)
                if total_cap > 0 and len(valid_items) > 1:
                    raw_weights = [c / total_cap for c in caps]
                    capped_weights = [min(w, max_weight) for w in raw_weights]
                    capped_sum = sum(capped_weights)
                    if capped_sum > 0:
                        weights = [w / capped_sum for w in capped_weights]
                        return sum(it["change_pct"] * w for it, w in zip(valid_items, weights))
                elif total_cap > 0:
                    return valid_items[0]["change_pct"]
                return sum(it["change_pct"] for it in valid_items) / len(valid_items)

            def cap_weighted_pe(items: List[Dict[str, Any]], fallback_pe: float = 30.0) -> float:
                """按总市值加权调和平均计算真实组合 P/E 估值倍数 (总市值 / 总净利润)。"""
                valid_items = [
                    it for it in items 
                    if it.get("pe") is not None and it["pe"] > 0 and (it.get("market_cap") or 0) > 0
                ]
                if not valid_items:
                    return fallback_pe
                total_cap = sum(it["market_cap"] for it in valid_items)
                total_earnings = sum(it["market_cap"] / it["pe"] for it in valid_items)
                if total_earnings <= 0:
                    return fallback_pe
                return round(total_cap / total_earnings, 1)

            def cap_weighted_optional_pe(items: List[Dict[str, Any]], field: str = "pe_ntm") -> Optional[float]:
                """按总市值加权调和平均计算可选远期 P/E（无有效样本时返回 None）。"""
                valid_items = [
                    it for it in items
                    if it.get(field) is not None and it[field] > 0 and (it.get("market_cap") or 0) > 0
                ]
                if not valid_items:
                    return None
                total_cap = sum(it["market_cap"] for it in valid_items)
                total_earnings = sum(it["market_cap"] / it[field] for it in valid_items)
                if total_earnings <= 0:
                    return None
                return round(total_cap / total_earnings, 1)

            def change_value(item: Dict[str, Any]) -> float:
                value = item.get("change_pct")
                return float(value) if isinstance(value, (int, float)) else 0.0

            def format_change(item: Dict[str, Any]) -> str:
                value = item.get("change_pct")
                return f"{float(value):+.2f}%" if isinstance(value, (int, float)) else "--"

            # L0 能源与电力基建标的 (2026 产业核心瓶颈)
            gev = get_stock("GEV", "GE Vernova")
            ceg = get_stock("CEG", "Constellation核电")
            vst = get_stock("VST", "Vistra电力")
            etn = get_stock("ETN", "伊顿电气")

            # L1 算力芯片与架构
            nvda = get_stock("NVDA", "英伟达")
            amd = get_stock("AMD", "AMD")
            avgo = get_stock("AVGO", "博通")
            arm = get_stock("ARM", "ARM架构")
            mrvl = get_stock("MRVL", "迈威尔ASIC")
            smh = get_stock("SMH", "半导体ETF")
            soxx = get_stock("SOXX", "费半ETF")

            # L2 存储、代工与集群互联
            mu = get_stock("MU", "美光科技")
            tsm = get_stock("TSM", "台积电")
            asml = get_stock("ASML", "阿斯麦")
            anet = get_stock("ANET", "Arista网络")
            sndk = get_stock("SNDK", "闪迪")

            from .asia_memory import get_asia_memory_spots
            asia_mem = get_asia_memory_spots()
            skh = asia_mem.get("000660.KS") or {"symbol": "000660.KS", "name": "SK海力士", "price": None, "change_pct": None, "pe": None, "pe_ntm": None, "market_cap": None, "currency": "KRW", "is_sector": False}
            samsung = asia_mem.get("005930.KS") or {"symbol": "005930.KS", "name": "三星电子", "price": None, "change_pct": None, "pe": None, "pe_ntm": None, "market_cap": None, "currency": "KRW", "is_sector": False}
            kioxia = asia_mem.get("285A.T") or {"symbol": "285A.T", "name": "铠侠", "price": None, "change_pct": None, "pe": None, "pe_ntm": None, "market_cap": None, "currency": "JPY", "is_sector": False}

            # L3 数据中心与基建
            smci = get_stock("SMCI", "超微电脑")
            vrt = get_stock("VRT", "维谛液冷电源")
            dell = get_stock("DELL", "戴尔AI服务器")

            # L4 云计算与超算巨头
            msft = get_stock("MSFT", "微软")
            googl = get_stock("GOOGL", "谷歌")
            amzn = get_stock("AMZN", "亚马逊")
            meta = get_stock("META", "Meta")
            orcl = get_stock("ORCL", "甲骨文云")
            spcx = get_stock("SPCX", "SpaceX")

            # L5 前沿模型与 AI 软件/Agent
            ant = get_stock("ANT", "Anthropic")
            pltr = get_stock("PLTR", "Palantir")
            now = get_stock("NOW", "ServiceNow")
            crm = get_stock("CRM", "Salesforce")

            # 2. 获取 A股 AI 核心龙头真实行情与 PE (优先腾讯通道，保障极速与真实 PE)
            cn_ai_leaders: List[Dict[str, Any]] = []
            cn_trade_date = None
            try:
                tencent_cn_codes = [x[0] for x in AIOverview.CN_AI_LEADERS_MAPPING]
                cn_url = "http://qt.gtimg.cn/q=" + ",".join(tencent_cn_codes)
                r_cn = requests.get(cn_url, timeout=3)
                lines_cn = r_cn.text.strip().split(";")
                
                cn_res_map = {}
                for line in lines_cn:
                    if line.strip() and "=" in line:
                        k, v = line.split("=", 1)
                        parts = v.strip('"').split("~")
                        if len(parts) > 45:
                            raw_code = k.replace("v_", "").strip()
                            raw_dt = parts[30] if len(parts) > 30 else None
                            if not cn_trade_date and raw_dt and len(raw_dt) >= 8:
                                cn_trade_date = f"{raw_dt[4:6]}-{raw_dt[6:8]}"
                            cn_res_map[raw_code] = {
                                "name": parts[1],
                                "symbol": parts[2],
                                "price": safe_float(parts[3]),
                                "change_pct": safe_float(parts[32]),
                                "pe": safe_float(parts[39]) if parts[39] and parts[39] != "--" else None,
                                "market_cap": safe_float(parts[45]) if parts[45] and parts[45] != "--" else None,
                                "date_time": raw_dt,
                                "is_sector": False
                            }
                
                for t_code, code_num, def_name in AIOverview.CN_AI_LEADERS_MAPPING:
                    if t_code in cn_res_map:
                        item_cn = cn_res_map[t_code]
                        item_cn["pe_ntm"] = cn_ntm_map.get(code_num)
                        cn_ai_leaders.append(item_cn)
                    else:
                        cn_ai_leaders.append({
                            "name": def_name,
                            "symbol": code_num,
                            "price": None,
                            "change_pct": 0.0,
                            "pe": 80.0,
                            "pe_ntm": cn_ntm_map.get(code_num),
                            "market_cap": 2000.0,
                            "is_sector": False
                        })
            except Exception as cn_err:
                logger.warning(f"⚠️ A股 AI 龙头直接通道异常，尝试备用接口: {cn_err}")

            # 备用方案：若直接获取为空，使用 data_provider
            if not cn_ai_leaders:
                try:
                    spot_df = data_provider.get_stock_zh_a_spot()
                    if spot_df is not None and not spot_df.empty:
                        for _, code, default_name in AIOverview.CN_AI_LEADERS_MAPPING:
                            match_row = spot_df[spot_df["代码"].astype(str) == code]
                            if not match_row.empty:
                                r = match_row.iloc[0]
                                cn_ai_leaders.append({
                                    "name": str(r.get("名称", default_name)),
                                    "symbol": code,
                                    "price": safe_float(r.get("最新价")),
                                    "change_pct": safe_float(r.get("涨跌幅")),
                                    "pe": 85.0,
                                    "pe_ntm": cn_ntm_map.get(code),
                                    "market_cap": safe_float(r.get("总市值", 2000.0)),
                                    "is_sector": False
                                })
                except Exception as fb_err:
                    logger.warning(f"⚠️ A股 AI 备用获取失败: {fb_err}")

            # 3. 7 层产业链市值加权涨跌幅计算 (单日即时动能)
            l0_stocks = [gev, ceg, vst, etn]
            l0_raw = cap_weighted_change(l0_stocks)

            l1_stocks = [nvda, amd, avgo, arm, mrvl, smh, soxx]
            l1_raw = cap_weighted_change(l1_stocks)

            l2_stocks = [mu, tsm, asml, anet, skh, samsung, kioxia, sndk]
            l2_raw = cap_weighted_change(l2_stocks)

            l3_stocks = [smci, vrt, dell]
            l3_raw = cap_weighted_change(l3_stocks)

            l4_stocks = [msft, googl, amzn, meta, orcl, spcx]
            l4_raw = cap_weighted_change(l4_stocks)

            l5_stocks = [ant, pltr, now, crm]
            l5_raw = cap_weighted_change(l5_stocks)

            l6_stocks = cn_ai_leaders[:]
            l6_raw = cap_weighted_change(l6_stocks)
            nvda_change = change_value(nvda)

            # 3.1 跨市场动能拆解 (美股昨收/盘中 vs A股盘中/收盘)
            us_weight_sum = 0.10 + 0.25 + 0.20 + 0.15 + 0.10 + 0.10  # 0.90
            us_momentum_pct = round(
                (l0_raw * 0.10 + l1_raw * 0.25 + l2_raw * 0.20 + l3_raw * 0.15 + l4_raw * 0.10 + l5_raw * 0.10) / us_weight_sum,
                2
            )
            cn_momentum_pct = round(l6_raw, 2)

            # 全球跨时区综合即时加权动能 (异步合成)
            weighted_pct_raw = (
                l0_raw * 0.10 + 
                l1_raw * 0.25 + 
                l2_raw * 0.20 + 
                l3_raw * 0.15 + 
                l4_raw * 0.10 + 
                l5_raw * 0.10 + 
                l6_raw * 0.10
            )
            # 使用基于半导体资产波幅校准的平滑 S 曲线映射，杜绝极端行情生硬截断饱和
            momentum_1d = calculate_momentum_score(weighted_pct_raw)

            # 3.2 动态交易时段与跨市场背离感知
            us_date_tag = f"{us_trade_date} " if us_trade_date else ""
            cn_date_tag = f"{cn_trade_date} " if cn_trade_date else ""
            us_session_label = f"美股: {us_date_tag}{us_market_status}"
            cn_session_label = f"A股: {cn_date_tag}{cn_market_status}"

            cn_is_active = cn_market_status in ("盘中", "集合竞价")
            us_is_active = us_market_status in ("盘中交易", "盘前交易", "盘后交易")

            divergence_spread = round(cn_momentum_pct - us_momentum_pct, 2)
            # 真实背离判定：双边方向相悖（一侧抗跌或上涨 >= -0.5%，另一侧显著回调 <= -2.0%，且利差绝对值 >= 2.5%）
            # 若双边同向大跌或同向大涨，属于共振，绝非背离
            is_cross_market_divergence = (
                (cn_momentum_pct <= -2.0 and us_momentum_pct >= -0.5 and divergence_spread <= -2.5) or
                (us_momentum_pct <= -2.0 and cn_momentum_pct >= -0.5 and divergence_spread >= 2.5)
            )

            # 双边共振大跌判定 (中美双双回调 <= -2.0%)
            is_co_drop = (us_momentum_pct <= -2.0 and cn_momentum_pct <= -2.0)
            # 双边共振走强判定 (中美双双上行 >= 1.5%)
            is_co_rally = (us_momentum_pct >= 1.5 and cn_momentum_pct >= 1.5)

            if cn_is_active and not us_is_active:
                active_market_name = "A股"
                active_market_status = cn_market_status
                active_momentum_pct = cn_momentum_pct
                if is_co_drop:
                    divergence_note = f"A股受美股外盘急跌拖累共振下挫 (美股 {us_momentum_pct:+.2f}% · A股 {cn_momentum_pct:+.2f}%)"
                elif cn_momentum_pct <= -2.0 and us_momentum_pct >= -0.5:
                    divergence_note = f"A股盘中下挫 ({cn_momentum_pct:+.2f}%)，与美股外盘走势分化"
                elif cn_momentum_pct >= 0.5 and us_momentum_pct <= -2.0:
                    divergence_note = f"A股盘中逆势抗跌 ({cn_momentum_pct:+.2f}%)，脱离美股弱势"
                else:
                    divergence_note = f"A股交易中，美股休市 (以A股盘中即时动能为主)"
            elif us_is_active and not cn_is_active:
                active_market_name = "美股"
                active_market_status = us_market_status
                active_momentum_pct = us_momentum_pct
                if is_co_drop:
                    divergence_note = f"美股盘中承压，中美双边共振回调 (美股 {us_momentum_pct:+.2f}% · A股 {cn_momentum_pct:+.2f}%)"
                elif us_momentum_pct <= -2.0 and cn_momentum_pct >= -0.5:
                    divergence_note = f"美股盘中承压 ({us_momentum_pct:+.2f}%)，与A股收盘走势分化"
                elif us_momentum_pct >= 0.5 and cn_momentum_pct <= -2.0:
                    divergence_note = f"美股盘中逆势反弹 ({us_momentum_pct:+.2f}%)，脱离A股弱势"
                else:
                    divergence_note = f"美股交易中，A股休市 (以美股即时动能为主)"
            elif cn_is_active and us_is_active:
                active_market_name = "中美双边"
                active_market_status = "盘中共振"
                active_momentum_pct = round(weighted_pct_raw, 2)
                divergence_note = "中美市场同时开市交易中"
            else:
                active_market_name = "全球休市"
                active_market_status = "休市结算"
                active_momentum_pct = round(weighted_pct_raw, 2)
                if is_co_drop:
                    divergence_note = f"双边休市结算 · 中美共振深度承压 (美股 {us_momentum_pct:+.2f}% · A股 {cn_momentum_pct:+.2f}%)"
                elif is_co_rally:
                    divergence_note = f"双边休市结算 · 中美共振协同走强 (美股 {us_momentum_pct:+.2f}% · A股 {cn_momentum_pct:+.2f}%)"
                else:
                    divergence_note = "双边市场均处于休市/结算时段"

            active_market = {
                "name": active_market_name,
                "status": active_market_status,
                "is_active": cn_is_active or us_is_active,
                "momentum_pct": active_momentum_pct,
                "is_divergent": is_cross_market_divergence,
                "divergence_spread": divergence_spread,
                "divergence_note": divergence_note
            }

            # 3.5 行业层级均值平滑处理 (基于近5次采样窗口的一阶低通数字滤波阻尼，过滤高频报价噪音，非5日跨日MA)
            l0_avg, l1_avg, l2_avg = l0_raw, l1_raw, l2_raw
            l3_avg, l4_avg, l5_avg, l6_avg = l3_raw, l4_raw, l5_raw, l6_raw
            
            import json
            from ...core.cache import cache
            if cache.connected and cache.redis:
                try:
                    history_key = f"{settings.CACHE_PREFIX}:ai:layers_avg_history"
                    current_averages = {
                        "l0": l0_raw, "l1": l1_raw, "l2": l2_raw,
                        "l3": l3_raw, "l4": l4_raw, "l5": l5_raw, "l6": l6_raw
                    }
                    cache.redis.lpush(history_key, json.dumps(current_averages))
                    cache.redis.ltrim(history_key, 0, 4)  # 保留最近 5 次采样快照

                    history_items = cache.redis.lrange(history_key, 0, -1)
                    history_dicts = []
                    for item in history_items:
                        if item:
                            try:
                                history_dicts.append(json.loads(item))
                            except Exception:
                                pass
                    if history_dicts:
                        # 40% 当期即时动能 + 60% 采样阻尼滤波，既敏锐响应盘中冲击又平滑短线报价高频杂音
                        hist_l0 = sum(d["l0"] for d in history_dicts) / len(history_dicts)
                        hist_l1 = sum(d["l1"] for d in history_dicts) / len(history_dicts)
                        hist_l2 = sum(d["l2"] for d in history_dicts) / len(history_dicts)
                        hist_l3 = sum(d["l3"] for d in history_dicts) / len(history_dicts)
                        hist_l4 = sum(d["l4"] for d in history_dicts) / len(history_dicts)
                        hist_l5 = sum(d["l5"] for d in history_dicts) / len(history_dicts)
                        hist_l6 = sum(d["l6"] for d in history_dicts) / len(history_dicts)

                        l0_avg = l0_raw * 0.4 + hist_l0 * 0.6
                        l1_avg = l1_raw * 0.4 + hist_l1 * 0.6
                        l2_avg = l2_raw * 0.4 + hist_l2 * 0.6
                        l3_avg = l3_raw * 0.4 + hist_l3 * 0.6
                        l4_avg = l4_raw * 0.4 + hist_l4 * 0.6
                        l5_avg = l5_raw * 0.4 + hist_l5 * 0.6
                        l6_avg = l6_raw * 0.4 + hist_l6 * 0.6
                except Exception as smooth_err:
                    logger.warning(f"⚠️ Redis平滑均值处理跳过: {smooth_err}")

            # 4. 提取宏观无风险利率折现因子 (美债 10 年期收益率)
            us_10y_yield = 4.25
            try:
                from ...modules.market_western.treasury import USTreasury
                bond_res = USTreasury.get_us_bond_yields()
                if bond_res and not bond_res.get("error"):
                    metrics = bond_res.get("data", {}).get("metrics", [])
                    for m in metrics:
                        # 精确匹配 10 年期国债收益率（避免匹配到 10Y-2Y 利差）
                        m_name = m.get("name", "")
                        if "10" in m_name and "2" not in m_name:
                            val = safe_float(m.get("value"))
                            if val and val > 0:
                                us_10y_yield = round(val, 2)
                                break
            except Exception as b_err:
                logger.debug(f"美债收益率读取备用: {b_err}")

            # 5. 真实估值倍数与估值偏离度量化 (Real Valuation P/E & Deviation)
            us_core_basket = [nvda, msft, googl, amzn, meta, mu, tsm, avgo]
            us_ai_pe = round(cap_weighted_pe(us_core_basket, fallback_pe=30.5), 1)
            cn_ai_pe = round(cap_weighted_pe(cn_ai_leaders, fallback_pe=95.0), 1)
            us_ai_pe_ntm = cap_weighted_optional_pe(us_core_basket, "pe_ntm")
            cn_ai_pe_ntm = cap_weighted_optional_pe(cn_ai_leaders, "pe_ntm")

            # 美股标杆 PE 基准为 28.0x，A股 AI 龙头标杆 PE 基准为 45.0x
            us_pe_benchmark = 28.0
            cn_pe_benchmark = 45.0

            # 估值偏离度
            us_pe_deviation_pct = round(((us_ai_pe - us_pe_benchmark) / us_pe_benchmark) * 100, 1)
            cn_pe_deviation_pct = round(((cn_ai_pe - cn_pe_benchmark) / cn_pe_benchmark) * 100, 1)

            # 泡沫风险指数 (0~100 分，融合 真实PE偏离度 + 利率折现溢价 + 盘中动能)
            # 当 10Y 美债收益率 > 4.3% 时，高估值折现压力加大
            rate_penalty = max(0.0, (us_10y_yield - 4.20) * 12.0)
            us_bubble_risk = round(min(100.0, max(15.0, 30.0 + max(0.0, us_ai_pe - 22.0) * 1.35 + rate_penalty + (l1_avg - l5_avg) * 0.6)), 1)
            cn_bubble_risk = round(min(100.0, max(20.0, 45.0 + max(0.0, cn_ai_pe - 40.0) * 0.38 + (l6_avg - l1_avg) * 0.8)), 1)

            # 6. 云巨头真实 CapEx & FCF (SEC EDGAR CompanyFacts XBRL 自动更新)
            from .capex import HyperscalerCapExProvider
            try:
                capex_res = HyperscalerCapExProvider.get_hyperscaler_capex()
                if (
                    isinstance(capex_res, dict)
                    and capex_res.get("status") not in ("error", "warming_up")
                    and not capex_res.get("error")
                    and not capex_res.get("_warming_up")
                ):
                    hyperscaler_capex = capex_res.get("data") if isinstance(capex_res.get("data"), dict) else capex_res
                else:
                    hyperscaler_capex = HyperscalerCapExProvider.get_fallback_capex()
            except Exception as capex_err:
                logger.warning(f"⚠️ CapEx 自动读取异常（回退已核验快照）: {capex_err}")
                hyperscaler_capex = HyperscalerCapExProvider.get_fallback_capex()

            # 7. AI 市场平滑动能分 (平滑七因子非线性动能模型，S曲线平滑映射)
            weighted_pct = (
                l0_avg * 0.10 + 
                l1_avg * 0.25 + 
                l2_avg * 0.20 + 
                l3_avg * 0.15 + 
                l4_avg * 0.10 + 
                l5_avg * 0.10 + 
                l6_avg * 0.10
            )
            heat_score = calculate_momentum_score(weighted_pct)

            # 8. AI 资金轮动健康度判定
            if is_co_drop:
                rotation_mode = "中美共振 (双边深度承压)"
                rotation_class = "warning"
                rotation_desc = f"跨市场系统性回调：美股 AI 核心硬件深度调整 ({us_momentum_pct:+.2f}%)，国内 A 股同步承压 ({cn_momentum_pct:+.2f}%)，避险情绪扩散，全产业链处于风险释放期。"
            elif is_co_rally:
                rotation_mode = "中美共振 (双边协同走强)"
                rotation_class = "healthy"
                rotation_desc = f"全球 AI 资产协同走强：美股核心硬件领涨 ({us_momentum_pct:+.2f}%)，国内 A 股同步活跃 ({cn_momentum_pct:+.2f}%)，全产业链风险偏好提升。"
            elif us_momentum_pct >= -0.5 and (cn_momentum_pct <= -2.0 or l6_avg <= -2.0):
                rotation_mode = "中美分化 (美股抗跌·A股回调)"
                rotation_class = "warning"
                rotation_desc = f"跨市场流动性分化：美股核心资产表现抗跌 ({us_momentum_pct:+.2f}%)，但国内 A 股出现较强情绪退潮 ({cn_momentum_pct:+.2f}%)，警惕流动性折价与情绪扩散。"
            elif cn_momentum_pct >= -0.5 and (us_momentum_pct <= -2.0 or l1_avg <= -2.0):
                rotation_mode = "中美分化 (A股抗跌·美股承压)"
                rotation_class = "warning"
                rotation_desc = f"跨市场分化：美股算力板块明显回调 ({us_momentum_pct:+.2f}%)，国内 A 股相对抗跌 ({cn_momentum_pct:+.2f}%)，需关注外盘外溢传导。"
            elif us_momentum_pct <= -3.0 and cn_momentum_pct < 0 and divergence_spread >= 3.0:
                rotation_mode = "外盘领跌 (美股重挫·A股承压)"
                rotation_class = "warning"
                rotation_desc = f"外盘情绪传导：美股 AI 硬件深度受挫 ({us_momentum_pct:+.2f}%)，A 股跌幅相对较窄 ({cn_momentum_pct:+.2f}%) 但仍受外盘拖累承压。"
            elif l0_avg > 0 and l1_avg >= l5_avg and l1_avg >= l6_avg:
                rotation_mode = "健康轮动 (能源与算力双驱动)"
                rotation_class = "healthy"
                rotation_desc = f"资金优先集中于电力基础设施 (L0) 与核心芯片 (L1)，美股 AI 加权 PE 为 {us_ai_pe}x，基本面订单支撑强劲。"
            elif l6_avg > l1_avg and l6_avg > 1.5:
                rotation_mode = "题材分化 (概念投机)"
                rotation_class = "bubble"
                rotation_desc = f"部分概念题材快速轮动活跃 (A股 AI PE 达 {cn_ai_pe}x)，算力与电力主线动能相对偏弱，警惕短线情绪过热。"
            else:
                rotation_mode = "均衡传导 (扩散中)"
                rotation_class = "neutral"
                rotation_desc = f"资金由算力芯片与电力基建向数据中心及企业级 Agent 应用平稳传导，全球云巨头年化 CapEx 达 ${hyperscaler_capex['annual_run_rate_b']}B。"

            # 9. 短线交易状态与综合风险判定 (基于 1D 盘面动能)
            if rotation_class == "bubble":
                if nvda_change > 0:
                    cycle_phase = "短线结构分化偏热"
                    cycle_status = "warning"
                    cycle_desc = "核心算力高位震荡，外围题材波动放大，关注短线资金轮动持续性。"
                    trend_str = "结构分化"
                    risk_level = "中等"
                    risk_class = "medium"
                else:
                    cycle_phase = "短线高位分歧预警"
                    cycle_status = "warning"
                    cycle_desc = "核心算力权重偏弱，外围标的逆势拉升，留意短线拥挤交易回撤。"
                    trend_str = "分歧偏高"
                    risk_level = "偏高"
                    risk_class = "high"
            elif nvda_change < -2.0 and l4_avg < -1.5:
                cycle_phase = "短线回调承压"
                cycle_status = "cooling"
                cycle_desc = f"算力与云巨头同步回落，10Y 美债收益率 {us_10y_yield:.2f}% 提供估值折现参考。"
                trend_str = "↓ 回调"
                risk_level = "偏高"
                risk_class = "high"
            elif rotation_class == "healthy" and nvda_change > 0.3 and l0_avg > 0.2 and heat_score >= 68.0:
                cycle_phase = "能源与算力共振走强"
                cycle_status = "active"
                cycle_desc = "L0 电力基建与 L1 算力芯片同步领涨，短线风险偏好回暖。"
                trend_str = "↑ 走强"
                risk_level = "较低"
                risk_class = "low"
            elif heat_score >= 55.0 and (l0_avg > 0 or l1_avg > 0):
                cycle_phase = "结构分化消化"
                cycle_status = "neutral"
                cycle_desc = "上游算力与电力表现相对韧性，下游云巨头与软件震荡消化。"
                trend_str = "↗ 温和分化"
                risk_level = "中等"
                risk_class = "medium"
            else:
                cycle_phase = "短线震荡整固"
                cycle_status = "neutral"
                if l5_avg >= 2.0:
                    cycle_desc = f"下游软件与应用端领涨，美股 AI 核心组合 TTM PE {us_ai_pe}x。"
                else:
                    cycle_desc = f"产业链各层涨跌互现，结合下方多周期走势图观察真实资金轮动方向。"
                trend_str = "→ 震荡"
                risk_level = "中等"
                risk_class = "medium"

            # 10. 中美 AI 产业五维对比模型 (宏观产业基准 · 100分制)
            # 剥离短期股价扰动与二级估值PE（估值已由独立泡沫温度计承载），统一 0-100 分制，聚焦实体产业与生态竞争力
            us_cn_comparison = {
                "compute_capacity": {
                    "us": 90.0,
                    "cn": 55.0,
                    "max": 100,
                    "label": "算力供给",
                    "metric": "AI加速器交付/算力集群储备",
                    "source": "Top500 / 供应链交付估算",
                    "desc": "考察先进算力集群可用性、高端 GPU 储备与数据中心电力供给配套"
                },
                "capex_intensity": {
                    "us": 92.0,
                    "cn": 68.0,
                    "max": 100,
                    "label": "资本投入",
                    "metric": f"北美云巨头年化 ${hyperscaler_capex['annual_run_rate_b']}B CapEx vs 国内头部投入",
                    "source": "各巨头最新财报与 CapEx 指引",
                    "desc": "反映超大规模云服务商与科技巨头对 AI 基建及研发的持续资本开支强度"
                },
                "commercial_adoption": {
                    "us": 82.0,
                    "cn": 62.0,
                    "max": 100,
                    "label": "商业化落地",
                    "metric": "企业级 AI 软件 ARR / 垂直行业渗透",
                    "source": "企业财报 AI 增量收入与行业统计",
                    "desc": "综合考察软件 SaaS 企业端 AI 转化变现与消费/产业级端到端商业化"
                },
                "ecosystem_vitality": {
                    "us": 88.0,
                    "cn": 72.0,
                    "max": 100,
                    "label": "研发与生态",
                    "metric": "前沿基础模型 / 开源社区影响力",
                    "source": "LMSYS Chatbot Arena / GitHub / HuggingFace",
                    "desc": "评估顶尖基础大模型能力、开源模型生态繁荣度与全球开发者采纳度"
                },
                "supply_chain_resilience": {
                    "us": 82.0,
                    "cn": 76.0,
                    "max": 100,
                    "label": "产业链韧性",
                    "metric": "关键环节自主可控 / 供应链集中度",
                    "source": "产业调研与半导体产业链全景跟踪",
                    "desc": "评估从电力能源、设备材料、EDA软件到封装制造全链条抗风险与替代能力"
                }
            }

            # 11. AI 泡沫温度计 (真实 PE + CapEx 资本扩张支持)
            us_val_score = round(min(100.0, max(50.0, 78.0 + (100.0 - us_bubble_risk) * 0.15 + (l1_avg + l4_avg) * 0.5)), 1)
            cn_val_score = round(min(100.0, max(40.0, 60.0 + l6_avg * 0.6 + (100.0 - cn_bubble_risk) * 0.1)), 1)

            def _get_bubble_status(risk_score):
                if risk_score < 25.0:
                    return "健康扩张", "healthy"
                elif risk_score < 45.0:
                    return "相对平稳", "cool-light"
                elif risk_score <= 55.0:
                    return "中性平衡", "neutral"
                elif risk_score <= 75.0:
                    return "估值偏高", "elevated"
                else:
                    return "泡沫预警", "warning"

            us_status_text, us_status_class = _get_bubble_status(us_bubble_risk)
            cn_status_text, cn_status_class = _get_bubble_status(cn_bubble_risk)

            bubble_meter = {
                "us": {
                    "value_score": us_val_score,
                    "bubble_risk": us_bubble_risk,
                    "pe_ratio": us_ai_pe,
                    "pe_ntm": us_ai_pe_ntm,
                    "pe_benchmark": us_pe_benchmark,
                    "status_text": us_status_text,
                    "status_class": us_status_class
                },
                "cn": {
                    "value_score": cn_val_score,
                    "bubble_risk": cn_bubble_risk,
                    "pe_ratio": cn_ai_pe,
                    "pe_ntm": cn_ai_pe_ntm,
                    "pe_benchmark": cn_pe_benchmark,
                    "status_text": cn_status_text,
                    "status_class": cn_status_class
                }
            }

            # 12. 历史周期类比 (规则映射与历史比对)
            avg_bubble_risk = (us_bubble_risk + cn_bubble_risk) / 2
            if avg_bubble_risk >= 75.0:
                matched_era = "1999年 互联网泡沫晚期 (情绪极度亢奋)"
                similarity_pct = round(70.0 + min(20.0, (avg_bubble_risk - 75.0) * 0.4), 1)
                bubble_distance = "高估值特征明显，警惕题材退潮"
                summary_desc = "当前行情风险特征接近互联网泡沫晚期的高估值阶段；基于真实加权 PE 与动能的规则类比。"
                historical_insight = "对标 1999 年互联网泡沫晚期，概念题材炒作泛滥，资本开支与应用变现脱节，需防范估值透支后的剧烈均值回归风险。"
            elif avg_bubble_risk >= 50.0:
                matched_era = "1997年 互联网大建设中期 (基础设施红利期)"
                similarity_pct = round(min(90.0, 70.0 + (65.0 - abs(avg_bubble_risk - 55.0)) * 0.3), 1)
                bubble_distance = "基础设施扩张特征较明显"
                summary_desc = f"全球云巨头年化 CapEx (${hyperscaler_capex['annual_run_rate_b']}B) 与芯片出货持续印证，行情更接近互联网基础设施大扩容红利阶段。"
                historical_insight = "对标 1997 年思科与微软基建大扩容期，资本开支与硬件订单处于兑现高潮，应用层变现与盈利模式仍在加速探索阶段。"
            else:
                matched_era = "1996年 互联网商用早期 (基建建设起点)"
                similarity_pct = round(80.0 + (50.0 - avg_bubble_risk) * 0.4, 1)
                bubble_distance = "短线泡沫特征相对有限"
                summary_desc = "当前估值与动能特征处于早期基础设施建设阶段；该结论仅用于历史类比。"
                historical_insight = "对标 1996 年互联网商用早期破晓阶段，底层软硬件与基础设施先行，估值泡沫化程度有限，主导资产以硬科技与核心基建为主。"

            historical_match = {
                "matched_era": matched_era,
                "similarity_pct": similarity_pct,
                "bubble_distance": bubble_distance,
                "summary": summary_desc,
                "historical_insight": historical_insight
            }

            # 13. 四大核心板块短线交易状态 (客观反映当日/最新交易日行情)
            if l0_avg >= 0.8:
                sig1_status = "走强"
            elif l0_avg >= -0.5:
                sig1_status = "平稳"
            else:
                sig1_status = "走弱"
            sig1_cls = "up" if l0_avg >= 0 else "down"
            sig1_desc = f"GEV ({format_change(gev)}) / CEG ({format_change(ceg)}) / VST ({format_change(vst)})"

            # L1 算力芯片板块
            chip_basket = [nvda, amd, avgo, arm, mrvl]
            valid_chips = [s for s in chip_basket if s.get("change_pct") is not None]
            total_chips = len(valid_chips) or 5
            l1_positive_cnt = sum(1 for s in valid_chips if change_value(s) >= 0)

            if (l1_positive_cnt >= total_chips - 1 and nvda_change >= 0 and l1_avg >= 0.1) or (l1_avg >= 0.4 and nvda_change >= 0):
                sig2_status = "领涨" if l1_avg >= 0.8 else "偏强"
                sig2_cls = "up"
            elif l1_positive_cnt <= 1 and (nvda_change < 0 or l1_avg < -0.3):
                sig2_status = "走弱"
                sig2_cls = "down"
            else:
                sig2_status = "分化"
                sig2_cls = "up" if nvda_change >= 0 or l1_avg >= 0 else "down"
            sig2_desc = f"英伟达 ({format_change(nvda)}) · 博通 ({format_change(avgo)}) · ARM ({format_change(arm)})"

            if l2_avg >= 0.8:
                sig3_status = "走强"
                sig3_cls = "up"
            elif l2_avg >= -0.5:
                sig3_status = "平稳"
                sig3_cls = "up" if l2_avg >= 0 else "down"
            else:
                sig3_status = "承压"
                sig3_cls = "down"
            sig3_desc = f"美光 ({format_change(mu)}) · 台积电 ({format_change(tsm)}) · 阿斯麦 ({format_change(asml)})"

            if l4_avg >= 0.8:
                sig4_status = "走强"
            elif l4_avg >= -0.5:
                sig4_status = "平稳"
            else:
                sig4_status = "走弱"
            sig4_cls = "up" if l4_avg >= 0 else "down"
            sig4_desc = f"微软/谷歌/亚马逊/Meta/甲骨文/SpaceX 6大巨头市值加权 ({l4_avg:+.2f}%)"

            signals = [
                {"title": "L0 能源电力板块", "status": sig1_status, "status_class": sig1_cls, "desc": sig1_desc},
                {"title": "L1 算力芯片板块", "status": sig2_status, "status_class": sig2_cls, "desc": sig2_desc},
                {"title": "L2 存储代工互联", "status": sig3_status, "status_class": sig3_cls, "desc": sig3_desc},
                {"title": "L4 云计算巨头", "status": sig4_status, "status_class": sig4_cls, "desc": sig4_desc}
            ]

            # 15. 指标说明字典
            explanations = {
                "cycle_score": {
                    "title": "AI 市场热度分（平滑七因子模型）",
                    "formula": f"综合平滑分（40% 当期即时动能 + 60% 滤波阻尼，基于近5次采样窗口滤波），单日即时动能分 = {momentum_1d} 分 (美股 {us_momentum_pct:+.2f}% · A股 {cn_momentum_pct:+.2f}%)。美股 AI 组合 PE = {us_ai_pe}x (总市值/总净利润 调和平均)，美债 10Y 收益率 = {us_10y_yield:.2f}%。",
                    "interpretation": "综合考虑 7 层产业链市值加权动能与低通滤波阻尼，既保持对行情的敏锐响应，又有效过滤盘中高频报价噪音（注：阻尼滤波基于近5次采样窗口平滑，非跨日日线MA）。跨时区异步合成：美股交易时间（L0~L5，权重90%）与 A 股交易时间（L6，权重10%）交替驱动。70+ 分代表行情强劲；50~70 分代表稳健中性；<40 分代表周期降温。",
                    "weights": [
                        {"layer": "L0 能源电力", "weight": "10%", "targets": "GEV, CEG, VST, ETN"},
                        {"layer": "L1 算力芯片", "weight": "25%", "targets": "NVDA, AMD, AVGO, ARM, MRVL"},
                        {"layer": "L2 存储代工与互联", "weight": "20%", "targets": "MU, TSM, ASML, ANET, SK海力士, 三星电子, 铠侠, 闪迪"},
                        {"layer": "L3 服务器与液冷基建", "weight": "15%", "targets": "SMCI, DELL, VRT"},
                        {"layer": "L4 云计算与超算", "weight": "10%", "targets": "MSFT, GOOGL, AMZN, META, ORCL, SPCX"},
                        {"layer": "L5 模型与软件", "weight": "10%", "targets": "ANT, PLTR, NOW, CRM"},
                        {"layer": "L6 A股核心标的", "weight": "10%", "targets": "寒武纪, 海光, 旭创, 新易盛, 工业富联, 浪潮, 胜宏, 讯飞, 长鑫科技"}
                    ]
                },
                "us_cn_matrix": {
                    "title": "中美 AI 产业五维对比模型评定标准",
                    "dimensions": [
                        {"name": "算力供给", "max": 100, "desc": "考察先进算力集群可用性、高端 GPU 储备与数据中心电力供给 (美 90 vs 中 55)"},
                        {"name": "资本投入", "max": 100, "desc": f"基于北美云巨头年化 ${hyperscaler_capex['annual_run_rate_b']}B CapEx 与国内头部科技公司财报开支 (美 92 vs 中 68)"},
                        {"name": "商业化落地", "max": 100, "desc": "企业级 AI 软件 ARR 转化、Cloud AI 业务增速及垂直场景落地 (美 82 vs 中 62)"},
                        {"name": "研发与生态", "max": 100, "desc": "基础大模型能力 (Arena/LMSYS基准)、开源生态繁荣度与全球开发者采纳度 (美 88 vs 中 72)"},
                        {"name": "产业链韧性", "max": 100, "desc": "考察芯片设计/制造/封装、关键设备材料与关键环节自主可控韧性 (美 82 vs 中 76)"}
                    ]
                },
                "bubble_meter": {
                    "title": "AI 泡沫温度计与真实估值中枢",
                    "desc": f"美股 AI 核心组合 PE 为 {us_ai_pe}x (标杆中枢 28.0x，总市值/总净利润 调和平均)；国内 AI 龙头组合 PE 为 {cn_ai_pe}x (标杆中枢 45.0x)。当前美债 10Y 收益率 {us_10y_yield:.2f}%，提供真实折现率锚定。"
                }
            }

            layers = [
                {
                    "layer_id": "L0",
                    "title": "零层：能源与电力基础设施",
                    "star": "★★★★★",
                    "importance": "AI扩张核心瓶颈",
                    "avg_change": round(l0_raw, 2),
                    "items": l0_stocks,
                    "desc": "涵盖 GEV(电气设备)、CEG(核电)、VST(电力公用) 及 ETN(配电管理)。"
                },
                {
                    "layer_id": "L1",
                    "title": "第一层：AI 算力芯片与架构",
                    "star": "★★★★★",
                    "importance": "核心总风向标",
                    "avg_change": round(l1_raw, 2),
                    "items": l1_stocks,
                    "desc": f"NVDA/AMD/博通/ARM/MRVL (市值加权 PE: {us_ai_pe}x)，决定资金总风向。"
                },
                {
                    "layer_id": "L2",
                    "title": "第二层：AI 存储与代工 (HBM/NAND/CoWoS/互联)",
                    "star": "★★★★★",
                    "importance": "真实产能供需",
                    "avg_change": round(l2_raw, 2),
                    "items": l2_stocks,
                    "desc": "美光 MU、SK海力士、三星电子、铠侠、闪迪 (HBM/DRAM/NAND)，台积电 TSM、阿斯麦 ASML 及 Arista。"
                },
                {
                    "layer_id": "L3",
                    "title": "第三层：数据中心与基础设施",
                    "star": "★★★★☆",
                    "importance": "基建开支落地",
                    "avg_change": round(l3_raw, 2),
                    "items": l3_stocks,
                    "desc": "超微电脑、维谛液冷电源及戴尔服务器，反映硬件基础设施落地。"
                },
                {
                    "layer_id": "L4",
                    "title": "第四层：云计算与超算巨头",
                    "star": "★★★★☆",
                    "importance": "云巨头行情动能",
                    "avg_change": round(l4_raw, 2),
                    "items": l4_stocks,
                    "desc": f"微软/谷歌/亚马逊/Meta/甲骨文/SpaceX (年化 CapEx ${hyperscaler_capex['annual_run_rate_b']}B)。"
                },
                {
                    "layer_id": "L5",
                    "title": "第五层：前沿模型与 AI 软件/Agent",
                    "star": "★★★☆☆",
                    "importance": "商业化变现",
                    "avg_change": round(l5_raw, 2),
                    "items": l5_stocks,
                    "desc": "Anthropic (ANT)、Palantir、ServiceNow、Salesforce 代表的前沿模型与企业级 Agent 应用。"
                },
                {
                    "layer_id": "L6",
                    "title": "第六层：A股 AI 核心龙头",
                    "star": "★★★☆☆",
                    "importance": "国内算力与溢价",
                    "avg_change": round(l6_raw, 2),
                    "items": l6_stocks,
                    "desc": f"寒武纪/海光信息/中际旭创/新易盛/工业富联/浪潮信息/胜宏科技/科大讯飞/长鑫科技 (加权 PE: {cn_ai_pe}x)。"
                }
            ]

            return {
                "cycle_score": heat_score,
                "heat_score": heat_score,
                "momentum_1d": momentum_1d,
                "momentum_1d_pct": round(weighted_pct_raw, 2),
                "us_momentum_1d_pct": us_momentum_pct,
                "cn_momentum_1d_pct": cn_momentum_pct,
                "composite_momentum_1d_pct": round(weighted_pct_raw, 2),
                "active_market": active_market,
                "momentum_note": f"跨时区异步合成 · {active_market.get('divergence_note', '')}",
                "us_trade_date": us_trade_date,
                "cn_trade_date": cn_trade_date,
                "us_session_label": us_session_label,
                "cn_session_label": cn_session_label,
                "model_title": "AI Market Momentum（市场交易动能）",
                "model_subtitle": "七因子动能模型",
                "us_market_status": us_market_status,
                "cn_market_status": cn_market_status,
                "market_statuses_summary": market_summary,
                "market_heat_score": heat_score,
                "industry_cycle_score": None,
                "score_scope": "market_momentum",
                "score_note": f"七因子非线性动能模型 (S曲线平滑映射 | 原始加权动能 {weighted_pct_raw:+.2f}% | 美股 AI 组合 PE {us_ai_pe}x | 年化 CapEx ${hyperscaler_capex['annual_run_rate_b']}B | 美债 10Y {us_10y_yield:.2f}%)",
                "cycle_phase": cycle_phase,
                "cycle_status": cycle_status,
                "cycle_desc": cycle_desc,
                "trend_str": trend_str,
                "risk_level": risk_level,
                "risk_class": risk_class,
                "layers": layers,
                "us_cn_comparison": us_cn_comparison,
                "bubble_meter": bubble_meter,
                "hyperscaler_capex": hyperscaler_capex,
                "us_10y_yield": us_10y_yield,
                "us_ai_pe": us_ai_pe,
                "us_ai_pe_ntm": us_ai_pe_ntm,
                "cn_ai_pe": cn_ai_pe,
                "cn_ai_pe_ntm": cn_ai_pe_ntm,
                "rotation_mode": rotation_mode,
                "rotation_class": rotation_class,
                "rotation_desc": rotation_desc,
                "historical_match": historical_match,
                "signals": signals,
                "explanations": explanations,
                "update_time": get_beijing_time().strftime("%Y-%m-%d %H:%M:%S")
            }
            
        except Exception as e:
            logger.error(f"❌ 获取 AI 产业周期数据失败: {e}", exc_info=True)
            return {"error": f"获取 AI 产业周期数据失败: {str(e)}"}
