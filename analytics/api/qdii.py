"""
QDII 基金 API 路由
"""

from fastapi import APIRouter
from typing import Dict, Any
from ..core.decorators import safe_endpoint
from ..modules.qdii import get_qdii_passive_funds, get_qdii_top_holdings
from ..modules.qdii_quota import get_qdii_quota_overview

router = APIRouter(tags=["QDII基金"])


@router.get("/funds", summary="获取纳斯达克100 & 标普500 场外 QDII A类基金列表")
@safe_endpoint
def get_qdii_funds() -> Dict[str, Any]:
    """获取场外被动 QDII A类基金数据列表（支持排名、费率、近一年收益、跟踪偏离度等）"""
    return get_qdii_passive_funds()


@router.get("/quota", summary="获取中国外管局 QDII 审批额度历年趋势与机构结构")
@safe_endpoint
def get_qdii_quota() -> Dict[str, Any]:
    """获取国家外汇管理局公布的历年 QDII 累计批准额度、年度净新增及四大类机构分布"""
    return get_qdii_quota_overview()


@router.get("/holdings/{code}", summary="获取指定 QDII 基金最新披露前十大重仓股票列表")
@safe_endpoint
def get_qdii_holdings(code: str) -> Dict[str, Any]:
    """获取指定 QDII 基金最新季报披露的前十大重仓股票及持仓比例"""
    return get_qdii_top_holdings(code)

