"""
SEC 13F API: 公开机构季度持仓数据
"""

from fastapi import APIRouter, HTTPException
from ..modules.sec_13f.service import Sec13FService

router = APIRouter()


@router.get("/overview", summary="获取 13F 机构概览与共识持仓榜单")
def get_sec_13f_overview():
    """返回所有跟踪的 SEC 13F 机构持仓概览卡片及共识重仓标的"""
    return Sec13FService.get_overview()


@router.get("/investor/{manager_id}", summary="获取指定机构完整 13F 持仓明细")
def get_manager_detail(manager_id: str):
    """返回单个跟踪机构的 13F 持仓明细与调仓记录"""
    res = Sec13FService.get_manager_detail(manager_id)
    if not res:
        raise HTTPException(status_code=404, detail=f"未找到机构档案: {manager_id}")
    return res
