"""
亚洲市场模块
包含：国债收益率、LPR 贷款市场报价利率、存款挂牌利率
"""

from .bonds import CNBonds
from .lpr import LPRAnalysis
from .deposit_rates import DepositRates

__all__ = [
    "CNBonds",
    "LPRAnalysis",
    "DepositRates",
]
