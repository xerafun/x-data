#!/usr/bin/env python
# -*- coding:utf-8 -*-
"""
智能调度器模块
基于交易时间的智能缓存预热调度
"""

import time as time_module
from collections import deque
from datetime import date
from typing import Callable, List, Optional
from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger
from apscheduler.triggers.interval import IntervalTrigger
from functools import lru_cache
import akshare as ak
from .config import settings
from .utils import get_beijing_time
from .logger import logger


class SmartScheduler:
    """智能调度器 - 基于交易时间的缓存预热"""

    _instance: Optional["SmartScheduler"] = None

    def __init__(self):
        self.scheduler = BackgroundScheduler(
            timezone="Asia/Shanghai",
            job_defaults={
                "coalesce": True,  # 合并错过的任务
                "max_instances": 1,  # 同一任务最多一个实例
                "misfire_grace_time": 60,  # 错过任务的容忍时间
            },
        )
        self._jobs: set = set()
        self._started = False
        self._execution_log: deque = deque(maxlen=50)  # 最近50条执行记录

    def _record_execution(self, job_id, success, duration, error=None):
        """记录任务执行结果"""
        self._execution_log.append({
            "job_id": job_id,
            "timestamp": get_beijing_time().strftime("%Y-%m-%d %H:%M:%S"),
            "success": success,
            "duration_s": round(duration, 2),
            "error": str(error) if error else None,
        })

    @classmethod
    def get_instance(cls) -> "SmartScheduler":
        """获取单例实例"""
        if cls._instance is None:
            cls._instance = cls()
        return cls._instance

    def add_market_job(
        self,
        job_id: str,
        func: Callable,
        market: str,

        use_warmup_cache: bool = False,
        trading_interval_minutes: Optional[int] = None,
        non_trading_max_age_seconds: Optional[int] = None,
        **kwargs,
    ):
        """
        添加市场相关的预热任务

        Args:
            job_id: 任务 ID
            func: 预热函数
            market: 市场类型 ('cn_market', 'us_market', 'metals')

            trading_interval_minutes: 交易时段执行间隔，默认读取配置
            non_trading_max_age_seconds: 非交易时段缓存最大保鲜时间，避免短 TTL 指标休市持续打上游
            **kwargs: 传递给 func 的参数
        """

        def smart_warmup():
            """智能预热函数 — 交易时段高频刷新，非交易时段按需保鲜"""
            import random
            from .utils import is_trading_time

            trading = is_trading_time(market)

            if not trading:
                # 非交易时段：检查缓存是否仍然新鲜，如果是则跳过
                # 只有当缓存的逻辑 TTL 已过期时才执行预热，确保数据不断档
                try:
                    _func = func if not kwargs else lambda: func(**kwargs)
                    _target = func
                    prefix = getattr(_target, '_cache_prefix', None)
                    if prefix:
                        from .cache import make_cache_key, cache as _cache
                        import time as _time
                        cache_key = make_cache_key(prefix, **kwargs)
                        cached_data = _cache.get(cache_key)
                        if cached_data and isinstance(cached_data, dict) and "_meta" in cached_data:
                            meta = cached_data["_meta"]
                            fresh_until = meta.get("expire_at", 0)
                            if non_trading_max_age_seconds is not None:
                                cached_at = meta.get("cached_at", 0)
                                fresh_until = cached_at + non_trading_max_age_seconds

                            # 缓存仍在非交易保鲜窗口内，无需刷新
                            if _time.time() < fresh_until:
                                return
                except Exception:
                    pass  # 检查失败时 fallthrough 执行预热

            # 错峰延迟 (0-10秒随机)，避免多个任务同时触发导致 API 限流
            stagger_delay = random.uniform(0, 10)
            time_module.sleep(stagger_delay)
            start = time_module.time()
            try:
                now = get_beijing_time()
                logger.info(f"执行预热任务: {job_id} @ {now.strftime('%H:%M:%S')}")
                if use_warmup_cache:
                    from .cache import warmup_cache
                    warmup_cache(func, **kwargs)
                else:
                    func(**kwargs)
                self._record_execution(job_id, True, time_module.time() - start)
            except Exception as e:
                self._record_execution(job_id, False, time_module.time() - start, e)
                logger.error(f"预热任务失败 [{job_id}]: {e}")

        # 使用最小间隔注册任务，在函数内部进行智能过滤
        if trading_interval_minutes is not None:
            interval_minutes = max(1, trading_interval_minutes)
        else:
            min_interval = min(
                settings.REFRESH_INTERVALS["trading_hours"].get(market, 300),
                settings.REFRESH_INTERVALS["non_trading_hours"].get(market, 1800),
            )
            # 转换为分钟，最小1分钟
            interval_minutes = max(1, min_interval // 60)

        self.scheduler.add_job(
            smart_warmup,
            IntervalTrigger(minutes=interval_minutes),
            id=job_id,
            replace_existing=True,
        )
        self._jobs.add(job_id)
        logger.info(f"注册智能预热任务: {job_id} (市场: {market})")

    def add_simple_job(
        self, job_id: str, func: Callable, interval_minutes: int = 5, **kwargs
    ):
        """
        添加简单间隔任务

        Args:
            job_id: 任务 ID
            func: 执行函数
            interval_minutes: 执行间隔（分钟）
            **kwargs: 传递给 func 的参数
        """

        def job_wrapper():
            start = time_module.time()
            try:
                func(**kwargs)
                self._record_execution(job_id, True, time_module.time() - start)
            except Exception as e:
                self._record_execution(job_id, False, time_module.time() - start, e)
                logger.error(f"任务失败 [{job_id}]: {e}")

        self.scheduler.add_job(
            job_wrapper,
            IntervalTrigger(minutes=interval_minutes),
            id=job_id,
            replace_existing=True,
        )
        self._jobs.add(job_id)
        logger.info(f"注册任务: {job_id} (间隔: {interval_minutes}分钟)")

    def add_cron_job(self, job_id: str, func: Callable, cron_expr: str, **kwargs):
        """
        添加定时任务

        Args:
            job_id: 任务 ID
            func: 执行函数
            cron_expr: Cron表达式 (如 "0 9 * * 1-5" 表示工作日9点)
            **kwargs: 传递给 func 的参数
        """

        def job_wrapper():
            start = time_module.time()
            try:
                func(**kwargs)
                self._record_execution(job_id, True, time_module.time() - start)
            except Exception as e:
                self._record_execution(job_id, False, time_module.time() - start, e)
                logger.error(f"定时任务失败 [{job_id}]: {e}")

        # 解析cron表达式
        parts = cron_expr.split()
        if len(parts) == 5:
            minute, hour, day, month, day_of_week = parts

            self.scheduler.add_job(
                job_wrapper,
                CronTrigger(
                    minute=minute,
                    hour=hour,
                    day=day,
                    month=month,
                    day_of_week=day_of_week,
                ),
                id=job_id,
                replace_existing=True,
            )
            self._jobs.add(job_id)
            logger.info(f"注册定时任务: {job_id} ({cron_expr})")

    def start(self):
        """启动调度器"""
        if not self._started:
            self.scheduler.start()
            self._started = True
            logger.info("智能调度器已启动")

    def shutdown(self, wait: bool = True):
        """关闭调度器"""
        if self._started:
            self.scheduler.shutdown(wait=wait)
            self._started = False
            logger.info("智能调度器已关闭")

    def get_status(self) -> dict:
        """获取调度器状态"""
        jobs_info = []
        for job in self.scheduler.get_jobs():
            next_run = getattr(job, "next_run_time", None)
            jobs_info.append(
                {
                    "id": job.id,
                    "next_run": str(next_run) if next_run else None,
                    "trigger": str(job.trigger),
                }
            )

        return {
            "running": self._started,
            "job_count": len(jobs_info),
            "jobs": jobs_info,
            "recent_executions": list(self._execution_log),
        }




# 全局调度器实例
scheduler = SmartScheduler.get_instance()


@lru_cache(maxsize=2)
def _get_trading_days_cache(year: int) -> set:
    """获取指定年份的交易日历（缓存）"""
    try:
        logger.info(f"正在获取 {year} 年交易日历...")
        tool_trade_date_hist_sina_df = ak.tool_trade_date_hist_sina()
        df = tool_trade_date_hist_sina_df
        import pandas as pd
        trade_dates = set(pd.to_datetime(df["trade_date"]).dt.strftime("%Y-%m-%d").tolist())
        return trade_dates
    except Exception as e:
        logger.warning(f"获取交易日历失败: {e}")
        return set()


def is_trading_day(d: Optional[date] = None) -> bool:
    """判断是否是交易日"""
    if d is None:
        d = date.today()

    # 1. 基础过滤：周末
    if d.weekday() >= 5:
        return False

    # 2. 精确过滤：查表（处理法定节假日）
    try:
        trading_days = _get_trading_days_cache(d.year)
        if trading_days:
            return d.strftime("%Y-%m-%d") in trading_days
    except Exception:
        pass

    # 降级策略：默认周一到周五都是
    return True





def setup_default_jobs():
    """设置默认的预热任务"""
    logger.info("设置默认预热任务...")
    
    from .cache import warmup_cache
    from ..modules.market_asia import CNBonds, LPRAnalysis, DepositRates
    from ..modules.market_western import USTreasury, PolicyRates, DotPlot, EconomicCalendar, FXRates, GlobalRates
    from ..modules.gold import GoldSilverAnalysis, MetalSpotPrice, GoldFearGreedIndex


    # =========================================================================
    # 亚洲市场 (Asia Market)
    # =========================================================================
    scheduler.add_simple_job(
        job_id="warmup:asia:bonds",
        func=lambda: warmup_cache(CNBonds.get_bond_market_analysis),
        interval_minutes=240
    )
    scheduler.add_simple_job(
        job_id="warmup:asia:lpr",
        func=lambda: warmup_cache(LPRAnalysis.get_lpr_rates),
        interval_minutes=240
    )
    scheduler.add_simple_job(
        job_id="warmup:asia:deposit_rates",
        func=lambda: warmup_cache(DepositRates.get_cn_deposit_rates),
        interval_minutes=1440
    )

    # =========================================================================
    # 全球与欧美市场 (Global / Western Market)
    # =========================================================================
    scheduler.add_simple_job(
        job_id="warmup:western:treasury",
        func=lambda: warmup_cache(USTreasury.get_us_bond_yields),
        interval_minutes=240
    )
    scheduler.add_simple_job(
        job_id="warmup:western:policy_rate",
        func=lambda: warmup_cache(PolicyRates.get_us_policy_rate),
        interval_minutes=240
    )
    scheduler.add_simple_job(
        job_id="warmup:western:dot_plot",
        func=lambda: warmup_cache(DotPlot.get_dot_plot),
        interval_minutes=720
    )
    scheduler.add_simple_job(
        job_id="warmup:western:economic_calendar",
        func=lambda: warmup_cache(EconomicCalendar.get_calendar),
        interval_minutes=15
    )
    scheduler.add_simple_job(
        job_id="warmup:western:fx_rates",
        func=lambda: warmup_cache(FXRates.get_fx_rates),
        interval_minutes=5
    )
    scheduler.add_simple_job(
        job_id="warmup:western:global_rates",
        func=lambda: warmup_cache(GlobalRates.get_global_rates),
        interval_minutes=360
    )

    # 5. AI 产业链
    from ..modules.ai.forward_pe import ForwardPEProvider
    scheduler.add_simple_job(
        job_id="warmup:ai:forward_pe",
        func=lambda: warmup_cache(ForwardPEProvider.get_ai_forward_pe),
        interval_minutes=720
    )
    from ..modules.ai import (
        AIOverview,
        AILayersComparison,
        HyperscalerCapExProvider,
        AIBenchmarksProvider,
    )
    scheduler.add_simple_job(
        job_id="warmup:ai:hyperscaler_capex",
        func=lambda: warmup_cache(HyperscalerCapExProvider.get_hyperscaler_capex),
        interval_minutes=720,
    )
    scheduler.add_market_job(
        job_id="warmup:ai:overview",
        func=AIOverview.get_overview,
        market="market_western",
        use_warmup_cache=True,
        trading_interval_minutes=10,
        non_trading_max_age_seconds=settings.CACHE_TTL.get("ai_overview", 7200),
    )
    scheduler.add_simple_job(
        job_id="warmup:ai:layers_comparison",
        func=lambda: warmup_cache(AILayersComparison.get_layers_comparison),
        interval_minutes=60,
    )
    scheduler.add_simple_job(
        job_id="warmup:ai:benchmarks",
        func=lambda: warmup_cache(AIBenchmarksProvider.get_benchmarks),
        interval_minutes=360,
    )

    # =========================================================================
    # 贵金属 (Metals)
    # =========================================================================

    # 1. 金银比
    scheduler.add_market_job(
        job_id="warmup:metals:ratio",
        func=GoldSilverAnalysis.get_gold_silver_ratio,
        market="metals",
        use_warmup_cache=True,
    )

    # 2. 现货价格
    scheduler.add_market_job(
        job_id="warmup:metals:prices",
        func=MetalSpotPrice.get_spot_prices,
        market="metals",
        use_warmup_cache=True,
    )

    # 3. 黄金恐慌贪婪
    scheduler.add_market_job(
        job_id="warmup:metals:fear",
        func=GoldFearGreedIndex.calculate,
        market="metals",
        use_warmup_cache=True,
        trading_interval_minutes=5,
    )

    # 4. 央行储备与 SPDR ETF 持仓 (每 12 小时低频保鲜)
    from ..modules.gold.reserves import GoldFundFlows
    scheduler.add_simple_job(
        job_id="warmup:metals:china_reserves",
        func=lambda: warmup_cache(GoldFundFlows.get_china_gold_reserves),
        interval_minutes=720,
    )
    scheduler.add_simple_job(
        job_id="warmup:metals:spdr_etf",
        func=lambda: warmup_cache(GoldFundFlows.get_spdr_etf_holdings),
        interval_minutes=720,
    )
    scheduler.add_simple_job(
        job_id="warmup:metals:sovereign_reserves",
        func=lambda: warmup_cache(GoldFundFlows.get_sovereign_reserves),
        interval_minutes=720,
    )

    # =========================================================================
    # 超买超卖信号 (Overbought/Oversold Signals)
    # 日线级别指标：降低盘中轮询频率为 60 分钟，依赖开盘前预热与收盘快照
    # =========================================================================
    from ..modules.signals.overbought_oversold import OverboughtOversoldSignal
    
    # 黄金超买超卖 (日线级，60分钟低频保鲜)
    scheduler.add_market_job(
        job_id="warmup:signals:gold",
        func=OverboughtOversoldSignal.get_gold_signal,
        market="metals",
        use_warmup_cache=True,
        trading_interval_minutes=60,
        non_trading_max_age_seconds=settings.CACHE_TTL.get("signals_daily", 14400),
        period="daily",
    )

    # 全球主要指数对比预热 (每 30 分钟)
    from ..modules.chart import get_indices_comparison
    scheduler.add_simple_job(
        job_id="warmup:chart:indices_comparison",
        func=lambda: warmup_cache(get_indices_comparison),
        interval_minutes=30
    )

    # SEC 13F 公开机构持仓看板保鲜 (每 6 小时)
    from ..modules.sec_13f.service import Sec13FService
    scheduler.add_simple_job(
        job_id="warmup:sec_13f:overview",
        func=lambda: warmup_cache(Sec13FService.get_overview),
        interval_minutes=360
    )

    # 黄金与美元/美债联动保鲜 (每 45 分钟)
    from ..modules.gold.dxy_correlation import GoldDxyCorrelation
    scheduler.add_simple_job(
        job_id="warmup:metals:gold_dxy",
        func=lambda: warmup_cache(GoldDxyCorrelation.get_gold_dxy_relation),
        interval_minutes=45
    )

    # 指数估值温度计定时保鲜 (常规指数每 60 分钟；KRX 源每 6 小时)
    last_krx_warmup = {"ts": 0.0}

    def warmup_index_valuations():
        from ..modules.index_valuation import get_index_valuation, INDEX_MAPPING
        now_ts = time_module.time()
        for code, cfg in INDEX_MAPPING.items():
            if cfg.get("source") == "krx" and (now_ts - last_krx_warmup["ts"]) < 21600:
                continue
            try:
                warmup_cache(get_index_valuation, code)
                if cfg.get("source") == "krx":
                    last_krx_warmup["ts"] = now_ts
            except Exception as e:
                logger.warning(f"指数估值定时预热失败 [{code}]: {e}")
                if cfg.get("source") == "krx":
                    last_krx_warmup["ts"] = now_ts
            time_module.sleep(2)

    scheduler.add_simple_job(
        job_id="warmup:chart:index_valuation",
        func=warmup_index_valuations,
        interval_minutes=60,
    )

    # =========================================================================
    # 固定时间任务
    # =========================================================================
    
    # 开盘前预热任务 (工作日 9:25)
    def pre_market_warmup():
        if is_trading_day():
            logger.info("执行开盘前预热...")
            initial_warmup()

    scheduler.add_cron_job(
        job_id="warmup:pre_market",
        func=pre_market_warmup,
        cron_expr="25 9 * * 1-5",  # 工作日9:25
    )

    # =========================================================================
    # QDII 基金专属保鲜任务 (匹配晚间披露高峰与天天基金/支付宝时效)
    # =========================================================================
    def warmup_qdii_job():
        logger.info("执行 QDII 基金净值与估值保鲜预热...")
        from ..modules.qdii import get_qdii_passive_funds
        warmup_cache(get_qdii_passive_funds)

    # 1. 晚间 19 点起跑任务 (19:30, 19:45 迎战首批公募基金披露)
    scheduler.add_cron_job(
        job_id="warmup:qdii:evening_19",
        func=warmup_qdii_job,
        cron_expr="30,45 19 * * 1-5",
    )

    # 2. 晚间密集披露高峰 (20:00 - 23:45 每 15 分钟轮询，快速收敛最新确认净值)
    scheduler.add_cron_job(
        job_id="warmup:qdii:evening_peak",
        func=warmup_qdii_job,
        cron_expr="*/15 20-23 * * 1-5",
    )

    # 3. 日间核心交易时段保鲜 (10:30, 14:00, 16:00 刷新估值与行情)
    scheduler.add_cron_job(
        job_id="warmup:qdii:daytime",
        func=warmup_qdii_job,
        cron_expr="30 10,14,16 * * 1-5",
    )

    # 4. 盘前/夜间/周末保鲜保底 (每 2 小时保鲜一次，避免隔夜或周末首次打开触发冷启动)
    scheduler.add_cron_job(
        job_id="warmup:qdii:keepalive",
        func=warmup_qdii_job,
        cron_expr="15 */2 * * *",
    )

    # 5. 外管局 QDII 审批额度（低频公示，每日早晚各检查 1 次）
    def warmup_qdii_quota_job():
        from ..modules.qdii_quota import get_qdii_quota_overview
        warmup_cache(get_qdii_quota_overview)

    scheduler.add_cron_job(
        job_id="warmup:qdii:quota",
        func=warmup_qdii_quota_job,
        cron_expr="20 9,21 * * *",
    )

    # =========================================================================
    # 数据库持久化任务
    # =========================================================================
    
    # 1. 每日记录 (收盘后 15:30)
    scheduler.add_cron_job(
        job_id="db:snapshot_daily",
        func=snapshot_daily_metrics,
        cron_expr="30 15 * * 1-5", 
    )

    # 2. 数据清理 (每天凌晨 00:00) - 保留 30 天
    scheduler.add_cron_job(
        job_id="db:cleanup",
        func=cleanup_old_data,
        cron_expr="0 0 * * *", 
    )


def initial_warmup():
    """启动时立即执行一次预热"""
    logger.info("🔥 开始初始缓存预热...")
    
    from .cache import warmup_cache
    from ..modules.market_asia import CNBonds, LPRAnalysis, DepositRates
    from ..modules.market_western import USTreasury, PolicyRates, DotPlot, EconomicCalendar, FXRates, GlobalRates
    from ..modules.gold import GoldSilverAnalysis, MetalSpotPrice, GoldFearGreedIndex

    
    try:
        # Metals
        warmup_cache(GoldSilverAnalysis.get_gold_silver_ratio)
        warmup_cache(MetalSpotPrice.get_spot_prices)
        warmup_cache(GoldFearGreedIndex.calculate)


        # AI
        from ..modules.ai.forward_pe import ForwardPEProvider
        warmup_cache(ForwardPEProvider.get_ai_forward_pe)
        from ..modules.ai import (
            AIOverview,
            AILayersComparison,
            HyperscalerCapExProvider,
            AIBenchmarksProvider,
        )
        warmup_cache(HyperscalerCapExProvider.get_hyperscaler_capex)
        warmup_cache(AIOverview.get_overview)
        warmup_cache(AILayersComparison.get_layers_comparison)
        warmup_cache(AIBenchmarksProvider.get_benchmarks)

        # SEC 13F 公开机构持仓看板 (纯本地快照文件毫秒级)
        from ..modules.sec_13f.service import Sec13FService
        warmup_cache(Sec13FService.get_overview)

        # Gold DXY / US10Y 联动 & 全球主权储备对照
        from ..modules.gold.dxy_correlation import GoldDxyCorrelation
        warmup_cache(GoldDxyCorrelation.get_gold_dxy_relation)
        from ..modules.gold.reserves import GoldFundFlows
        warmup_cache(GoldFundFlows.get_sovereign_reserves)

        # QDII
        from ..modules.qdii import get_qdii_passive_funds
        warmup_cache(get_qdii_passive_funds)
        from ..modules.qdii_quota import get_qdii_quota_overview
        warmup_cache(get_qdii_quota_overview)

        logger.info("✅ 核心指标预热完成")
        
        # 黄金超买超卖信号 (延迟执行，避免与核心数据预热同时请求)
        import time
        logger.info("⏳ 等待 30s 后预热黄金超买超卖信号...")
        time.sleep(30)
        
        from ..modules.signals.overbought_oversold import OverboughtOversoldSignal
        warmup_cache(OverboughtOversoldSignal.get_gold_signal, period="daily")
        
        logger.info("✅ 超买超卖信号预热完成")
        
        # 后台继续预热次要数据
        warmup_cache(CNBonds.get_bond_market_analysis)
        warmup_cache(LPRAnalysis.get_lpr_rates)
        warmup_cache(DepositRates.get_cn_deposit_rates)
        warmup_cache(USTreasury.get_us_bond_yields)
        warmup_cache(PolicyRates.get_us_policy_rate)
        warmup_cache(DotPlot.get_dot_plot)
        warmup_cache(EconomicCalendar.get_calendar)
        warmup_cache(FXRates.get_fx_rates)
        warmup_cache(GlobalRates.get_global_rates)

        # 全球主要指数走势对比预热
        from ..modules.chart import get_indices_comparison
        warmup_cache(get_indices_comparison)

        # 指数估值温度计预热（11 个指数，每个间隔 5s）
        logger.info("⏳ 等待 30s 后预热指数估值温度计...")
        time.sleep(30)
        from ..modules.index_valuation import get_index_valuation, INDEX_MAPPING
        valuation_ok = 0
        for code in INDEX_MAPPING:
            try:
                warmup_cache(get_index_valuation, code)
                valuation_ok += 1
            except Exception as e:
                logger.warning(f"指数估值预热失败 [{code}]: {e}")
            time.sleep(5)
        logger.info(f"✅ 指数估值预热完成: {valuation_ok}/{len(INDEX_MAPPING)}")

    except Exception as e:
        logger.error(f"❌ 初始预热过程中发生错误: {e}")
    
    logger.info("🔥 初始缓存预热结束")


# 主事件循环引用，由 server.py lifespan 启动时通过 set_main_loop() 注入
_main_loop = None


def set_main_loop(loop) -> None:
    """保存 FastAPI 主事件循环引用，供后台线程的 DB 操作使用。"""
    global _main_loop
    _main_loop = loop


def _submit_to_main_loop(coro) -> None:
    """将协程提交到 FastAPI 主事件循环执行。

    仅允许从后台线程调用（如 APScheduler）。
    如果从主循环线程调用，改用 create_task 避免自锁阻塞。
    """
    import asyncio

    if _main_loop is None or _main_loop.is_closed():
        logger.warning("主事件循环不可用，跳过本次 DB 操作")
        coro.close()
        return

    try:
        # 判断当前是否已在目标事件循环内——如果是，不能 .result() 等待，会自锁
        try:
            running_loop = asyncio.get_running_loop()
        except RuntimeError:
            running_loop = None

        if running_loop is _main_loop:
            _main_loop.create_task(coro)
            return

        future = asyncio.run_coroutine_threadsafe(coro, _main_loop)
        future.result(timeout=30)
    except Exception as e:
        coro.close()
        logger.error(f"提交协程到主循环失败: {e}")


def snapshot_daily_metrics() -> None:
    """每日市场快照（写入数据库）

    同步行情计算在 APScheduler 后台线程执行，
    只将轻量的 DB 写入提交到 FastAPI 主事件循环。
    """
    from .db import DB_AVAILABLE
    if not DB_AVAILABLE:
        return

    try:
        logger.info("📸 开始执行数据库快照...")
        from analytics.modules.gold import GoldFearGreedIndex
        from analytics.modules.signals.overbought_oversold import OverboughtOversoldSignal
        from datetime import date

        def _extract(res):
            if isinstance(res, dict) and "data" in res and isinstance(res["data"], dict):
                return res["data"]
            return res if isinstance(res, dict) else {}

        today = date.today()
        snapshots = []

        # Gold sentiment & OBO signal
        gold_res = _extract(GoldFearGreedIndex.calculate())
        if gold_res and "score" in gold_res:
            snapshots.append({"market": "Gold", "indicator": "fear_greed", "score": gold_res["score"], "level": gold_res.get("level", "中性")})

        gold_obo = _extract(OverboughtOversoldSignal.get_gold_signal("daily"))
        if gold_obo and "score" in gold_obo:
            snapshots.append({"market": "Gold", "indicator": "overbought_oversold", "score": gold_obo["score"], "level": gold_obo.get("signal", "neutral")})

        async def _db_write():
            from analytics.models.sentiment import SentimentHistory
            for snap in snapshots:
                await SentimentHistory.update_or_create(
                    date=today,
                    market=snap["market"],
                    indicator_type=snap["indicator"],
                    defaults={"score": snap["score"], "level": snap["level"]}
                )
            logger.info(f"✅ [DB] 已保存今日快照: {len(snapshots)} 条记录")

        _submit_to_main_loop(_db_write())

    except Exception as e:
        logger.error(f"❌ 数据库快照失败: {e}")


def cleanup_old_data() -> None:
    """清理30天前的旧数据"""
    from .db import DB_AVAILABLE
    if not DB_AVAILABLE:
        return

    from datetime import date, timedelta
    
    async def _async_cleanup():
        try:
            from analytics.models.sentiment import SentimentHistory
            
            cutoff_date = date.today() - timedelta(days=30)
            deleted_count = await SentimentHistory.filter(date__lt=cutoff_date).delete()
            
            if deleted_count > 0:
                logger.info(f"🧹 [DB] 已清理旧数据: {deleted_count} 条 (before {cutoff_date})")
            else:
                logger.info("🧹 [DB] 无需清理旧数据")
                
        except Exception as e:
            logger.error(f"❌ 数据清理失败: {e}")

    _submit_to_main_loop(_async_cleanup())
