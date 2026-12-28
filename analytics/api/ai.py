"""
AI 产业链 API 路由
"""

from fastapi import APIRouter
from typing import Dict, Any
from ..core.decorators import safe_endpoint
from ..modules.ai import AIOverview, AILayersComparison, AIBenchmarksProvider

router = APIRouter(tags=["AI 产业链"])

@router.get("/overview", summary="获取 AI 产业链火热度、周期评估与 7 层明细")
@safe_endpoint
def get_ai_overview() -> Dict[str, Any]:
    """
    获取 AI 产业链 7 层明细、综合火热度得分及周期阶段判断
    """
    return AIOverview.get_overview()


@router.get("/layers-comparison", summary="获取 AI 产业链 7 层历史走势对比与多周期收益")
@safe_endpoint
def get_ai_layers_comparison() -> Dict[str, Any]:
    """
    获取 L0-L6 等权归一化日线走势（含 QQQ 基准）及成分股 5D/20D/YTD/1Y 涨跌幅
    """
    return AILayersComparison.get_layers_comparison()


@router.get("/benchmarks", summary="获取 OpenRouter 大模型能力榜 Top 20")
@safe_endpoint
def get_ai_benchmarks() -> Dict[str, Any]:
    """
    获取 Artificial Analysis & OpenRouter 评测能力榜（综合智能 / 编程 Agent / 金融财会 / GPQA 科学）
    """
    return AIBenchmarksProvider.get_benchmarks()
