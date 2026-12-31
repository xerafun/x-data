"""
机构与投资人持仓分析服务 (支持实时极速行情增强与顶流共识发掘)
"""

import os
import json
from typing import Dict, Any, List, Optional
from ...core.cache import cached, RedisCache, make_cache_key
from ...core.config import settings
from ...core.logger import logger
from ...core.utils import get_beijing_time
from .config import TRACKED_MANAGERS

DATA_DIR = os.path.join(os.path.dirname(__file__), "data")


class Sec13FService:
    """SEC 13F 公开机构持仓业务模型"""

    @staticmethod
    def _load_manager_snapshot(manager_id: str) -> Optional[Dict[str, Any]]:
        """从本地快照读取指定投资人数据"""
        file_path = os.path.join(DATA_DIR, f"{manager_id}.json")
        if not os.path.exists(file_path):
            return None
        try:
            with open(file_path, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception as e:
            logger.error(f"读取持仓快照失败 {manager_id}: {e}")
            return None

    @staticmethod
    def _get_live_benchmarks() -> Dict[str, Dict[str, Any]]:
        """从全局指数对比缓存读取实时 SPX / NDX 近 1 年收益（冷缓存时返回 None，避免阻塞或写死旧值）"""
        benchmarks: Dict[str, Dict[str, Any]] = {
            "SPX": {"name": "标普500 (SPX)", "return_1y": None},
            "NDX": {"name": "纳斯达克100 (NDX)", "return_1y": None},
        }
        try:
            cache = RedisCache.get_instance()
            cached_entry = cache.get(make_cache_key("chart:indices_comparison:v6"))
            if not isinstance(cached_entry, dict):
                return benchmarks
            payload = cached_entry.get("data", cached_entry)
            if not isinstance(payload, dict):
                return benchmarks
            for idx in (payload.get("indices") or []):
                if not isinstance(idx, dict):
                    continue
                code = idx.get("code")
                ret_1y = (idx.get("returns") or {}).get("1Y")
                if ret_1y is None:
                    continue
                if code == "SP500":
                    benchmarks["SPX"]["return_1y"] = round(float(ret_1y), 2)
                elif code == "NDX":
                    benchmarks["NDX"]["return_1y"] = round(float(ret_1y), 2)
        except Exception as e:
            logger.warning(f"读取 13F 实时基准收益失败: {e}")
        return benchmarks

    @staticmethod
    @cached(
        "sec_13f:overview_v2",
        ttl=86400,
        stale_ttl=86400 * 7,
        sync_on_cold=True
    )
    def get_overview() -> Dict[str, Any]:
        """
        获取全量 13F 机构概况看板与共识持仓榜单（按近一年表现降序排名）
        """
        managers_list = []
        consensus_map: Dict[str, Dict[str, Any]] = {}

        for m_id, meta in TRACKED_MANAGERS.items():
            data = Sec13FService._load_manager_snapshot(m_id)
            if not data:
                continue

            holdings = data.get("holdings", [])
            top_holding = holdings[0] if holdings else None
            top_holding_summary = f"{top_holding.get('symbol')} ({top_holding.get('weight')}%)" if top_holding else "--"

            # 统计前 15 大持仓用于共识挖掘 (排除大类资产策略，聚焦个股共识)
            if not data.get("is_portfolio") and m_id != "xerafun":
                for h in holdings[:15]:
                    sym = h.get("symbol")
                    if not sym or sym in ("SPY", "IVV", "VOO", "XAU", "NDX", "SP500", "CASH", "USD_CASH", "QDII_TOP10", "MEGA10", "US_TOP10"):
                        continue
                    if sym not in consensus_map:
                        consensus_map[sym] = {
                            "symbol": sym,
                            "name": h.get("name"),
                            "sector": h.get("sector"),
                            "holders": [],
                            "total_value": 0,
                        }
                    consensus_map[sym]["holders"].append({
                        "manager_id": m_id,
                        "manager_name": meta["name"],
                        "avatar_icon": meta["avatar_icon"],
                        "weight": h.get("weight", 0),
                        "action": h.get("action", "hold"),
                        "action_label": h.get("action_label", "持有")
                    })
                    consensus_map[sym]["total_value"] += h.get("value", 0)

            managers_list.append({
                "id": m_id,
                "name": meta["name"],
                "en_name": meta["en_name"],
                "institution": meta["institution"],
                "cik": meta["cik"],
                "style": meta["style"],
                "style_tags": meta["style_tags"],
                "category": meta.get("category", "all"),
                "avatar_icon": meta["avatar_icon"],
                "description": meta["description"],
                "return_1y": meta.get("return_1y", 0.0),
                "return_3y": meta.get("return_3y", 0.0),
                "alpha_1y": meta.get("alpha_1y", 0.0),
                "top_holding": top_holding,
                "top_holding_summary": top_holding_summary,
                "filing_date": data.get("filing_date"),
                "filing_note": meta.get("filing_note"),
                "filing_form": data.get("filing_form"),
                "accession": data.get("accession"),
                "total_value": data.get("total_value", 0),
                "holding_count": data.get("holding_count", 0),
                "cr10": data.get("cr10", 0),
                "top3_holdings": holdings[:3],
                "holdings": holdings
            })

        # 按近一年收益表现降序排名
        managers_list.sort(key=lambda x: x.get("return_1y", 0.0), reverse=True)

        # 筛选被 2 家及以上机构共同重仓的标的作为顶流共识
        consensus_list = []
        for sym, c in consensus_map.items():
            if len(c["holders"]) >= 2:
                consensus_list.append({
                    "symbol": sym,
                    "name": c["name"],
                    "sector": c["sector"],
                    "holders_count": len(c["holders"]),
                    "holders": c["holders"],
                    "total_value": c["total_value"],
                })

        # 共识排序：持有机构数降序 -> 合计市值降序
        consensus_list.sort(key=lambda x: (x["holders_count"], x["total_value"]), reverse=True)

        benchmarks = Sec13FService._get_live_benchmarks()

        return {
            "managers": managers_list,
            "benchmarks": benchmarks,
            "consensus": consensus_list[:8],  # 取 Top 8 核心共识股
            "market_time": get_beijing_time().strftime("%Y-%m-%d %H:%M:%S")
        }

    @staticmethod
    def get_manager_detail(manager_id: str) -> Optional[Dict[str, Any]]:
        """
        获取指定投资人的完整持仓明细（优先从 overview 内存极速复用）
        """
        overview = Sec13FService.get_overview()
        data = overview.get("data", {}) if isinstance(overview, dict) and "data" in overview else overview
        managers = data.get("managers", [])
        target = next((m for m in managers if m.get("id") == manager_id), None)
        
        if not target:
            # Fallback 从快照读取
            raw = Sec13FService._load_manager_snapshot(manager_id)
            if not raw:
                return None
            target = raw

        holdings = target.get("holdings", [])
        return {
            "status": "ok",
            "data": {
                "manager": {k: v for k, v in target.items() if k != "holdings"},
                "holdings": holdings,
                "market_time": data.get("market_time", get_beijing_time().strftime("%Y-%m-%d %H:%M:%S"))
            }
        }
