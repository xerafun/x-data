"""
亚洲市场API路由
"""

from fastapi import APIRouter
from typing import Dict, Any
from ..core.decorators import safe_endpoint
from ..modules.market_asia import CNBonds, LPRAnalysis, DepositRates

router = APIRouter(tags=["亚洲市场"])


@router.get("/bonds/treasury", summary="获取国债收益率")
@safe_endpoint
def get_treasury_yields() -> Dict[str, Any]:
    """获取国债收益率曲线"""
    return CNBonds.get_bond_market_analysis()


@router.get("/lpr", summary="获取 LPR 利率")
@safe_endpoint
def get_lpr_rates() -> Dict[str, Any]:
    """获取贷款市场报价利率 (LPR)"""
    return LPRAnalysis.get_lpr_rates()


@router.get("/deposit-rates", summary="获取中国国有大行存款挂牌利率")
@safe_endpoint
def get_cn_deposit_rates() -> Dict[str, Any]:
    """获取中国国有大行最新人民币存款挂牌利率（中国银行官网公告）"""
    return DepositRates.get_cn_deposit_rates()
