"""
中国存款基准利率

存款基准利率是央行公告的政策利率，并非每日行情，因此按公告手工维护。
"""

from typing import Any, Dict

from ...core.utils import get_beijing_time


# 央行最后一次调整存款基准利率为 2015-10-24 的"双降"公告，此后沿用至今。
DEPOSIT_BENCHMARK_RATES = [
    {"tenor": "活期", "rate": 0.35, "effective_date": "2015-10-24"},
    {"tenor": "3个月", "rate": 1.10, "effective_date": "2015-10-24"},
    {"tenor": "6个月", "rate": 1.30, "effective_date": "2015-10-24"},
    {"tenor": "1年", "rate": 1.50, "effective_date": "2015-10-24"},
    {"tenor": "2年", "rate": 2.10, "effective_date": "2015-10-24"},
    {"tenor": "3年", "rate": 2.75, "effective_date": "2015-10-24"},
]


class DepositRates:
    """中国存款基准利率"""

    @staticmethod
    def get_cn_deposit_rates() -> Dict[str, Any]:
        """返回央行存款基准利率及生效日期"""
        return {
            "items": [dict(item) for item in DEPOSIT_BENCHMARK_RATES],
            "note": "央行存款基准利率，按公告调整；银行实际挂牌利率可能低于此基准。",
            "update_time": get_beijing_time().strftime("%Y-%m-%d %H:%M:%S"),
        }
