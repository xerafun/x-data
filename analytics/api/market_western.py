#!/usr/bin/env python
# -*- coding:utf-8 -*-
"""
Date: 2026/01/20
Desc: 全球与欧美市场 API 路由
"""

from fastapi import APIRouter, Query
from typing import Dict, Any
from ..core.decorators import safe_endpoint
from ..modules.market_western import USTreasury, DotPlot, EconomicCalendar, FXRates, GlobalRates, PolicyRates

router = APIRouter(tags=["欧美市场"])


@router.get("/bond-yields", summary="获取美债收益率")
@safe_endpoint
def get_bond_yields() -> Any:
    """
    获取主要期限美债收益率及倒挂情况
    """
    return USTreasury.get_us_bond_yields()


@router.get("/policy-rate", summary="获取美联储联邦基金目标利率区间")
@safe_endpoint
def get_us_policy_rate() -> Dict[str, Any]:
    """获取美联储最新利率决议及联邦基金目标区间"""
    return PolicyRates.get_us_policy_rate()


@router.get("/dot-plot", summary="获取美联储 FOMC 利率预测点阵图")
@safe_endpoint
def get_us_dot_plot() -> Dict[str, Any]:
    """获取美联储最新 SEP 利率预测点阵图（含各年委员分布与中位数路径）"""
    return DotPlot.get_dot_plot()


@router.get("/economic-calendar", summary="获取全球宏观财经日历")
@safe_endpoint
def get_economic_calendar() -> Dict[str, Any]:
    """获取今日与未来重要宏观财经数据及排期"""
    return EconomicCalendar.get_calendar()


@router.get("/fx-rates", summary="获取全球主要外汇汇率")
@safe_endpoint
def get_fx_rates() -> Dict[str, Any]:
    """获取美元指数、美元基准各国货币汇率及近1月相对强弱"""
    return FXRates.get_fx_rates()


@router.get("/fx-history", summary="获取单一外汇品种历史日线走势")
@safe_endpoint
def get_fx_history(pair: str = Query(..., description="货币对，如 DXY, USD/CNY")) -> Dict[str, Any]:
    """获取美元指数或主要美元兑货币近5年日线收盘走势"""
    return FXRates.get_fx_history(pair)


@router.get("/global-rates", summary="获取全球主要经济体央行利率与国债收益率")
@safe_endpoint
def get_global_rates() -> Dict[str, Any]:
    """获取欧元区、日本、英国、澳大利亚、加拿大、韩国政策利率与国债收益率"""
    return GlobalRates.get_global_rates()
