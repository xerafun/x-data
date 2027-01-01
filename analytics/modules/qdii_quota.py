"""
中国国家外汇管理局 (SAFE) QDII 审批额度宏观追踪模块

数据源：
- 官方公示页：https://www.safe.gov.cn/safe/2018/0425/16849.html
- 附件格式：原生矢量 PDF（仅几百 KB，按月/批次覆盖式更新）

安全防护：
- 域名与路径白名单防 SSRF（仅允许 https://www.safe.gov.cn/safe/file/ 下的 PDF）
- 禁止跟随外部重定向，流式读取上限 5 MB 防 OOM / 压缩炸弹
- 纯 Python pypdf 提取文本（无 C 解析依赖，不执行 PDF 脚本）
- 四大类小计之和与总计硬校验（误差 <= 1.0 亿美元，总额区间合理性校验），失败拒绝写入

历史数据策略：
- 2015–2026 年历年年末基线核实自国家外汇管理局历期公示数据
- 后续每次官方 PDF 变更自动写入 snapshot（PostgreSQL + 本地文件），年度新增曲线自动生长
"""

from collections import Counter
import io
import re
from typing import Any, Dict, List, Optional
from urllib.parse import urljoin

import requests
from pypdf import PdfReader

from ..core.cache import cached
from ..core.logger import logger
from ..core.snapshot import load_snapshot, save_snapshot
from ..core.utils import get_beijing_time

SAFE_QDII_PAGE_URL = "https://www.safe.gov.cn/safe/2018/0425/16849.html"
SAFE_FILE_PREFIX = "https://www.safe.gov.cn/safe/file/"
MAX_PDF_BYTES = 5 * 1024 * 1024
REQUEST_TIMEOUT = 15
SNAPSHOT_KEY = "qdii:safe_quota_history_v1"

REQUEST_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/pdf,*/*;q=0.8",
}

# 核实自国家外汇管理局历期《合格境内机构投资者（QDII）投资额度审批情况表》（单位：亿美元）
HISTORICAL_YEAR_END_QUOTA: Dict[int, float] = {
    2015: 899.93,
    2016: 899.93,
    2017: 899.93,
    2018: 1032.33,
    2019: 1039.83,
    2020: 1166.99,  # 截至 2020-11-30（12 月无集中批次发放，2021-01-13 公布下一批）
    2021: 1575.19,
    2022: 1597.29,
    2023: 1655.19,
    2024: 1677.89,
    2025: 1708.69,
    2026: 1830.09,
}

CATEGORY_META = (
    ("securities", "证券基金类", "银行类合计", "证券基金类合计"),
    ("insurance", "保险类", "证券基金类合计", "保险类合计"),
    ("banks", "银行及理财类", None, "银行类合计"),
    ("trusts", "信托类", "保险类合计", "信托类合计"),
)


def extract_safe_pdf_url(html: str) -> Optional[str]:
    """从外管局公示页 HTML 中提取最新 PDF 附件链接（严格白名单校验）"""
    if not html:
        return None
    matches = re.findall(r'href=["\']([^"\']+\.pdf(?:\?[^"\']*)?)["\']', html, re.I)
    for href in matches:
        resolved = urljoin(SAFE_QDII_PAGE_URL, href.strip())
        # 剥离 query/fragment 后再严格校验前缀与后缀，避免绕过
        base_part = resolved.split("?", 1)[0].split("#", 1)[0]
        if base_part.startswith(SAFE_FILE_PREFIX) and base_part.lower().endswith(".pdf"):
            return base_part
    return None


def download_safe_pdf(pdf_url: str) -> bytes:
    """流式下载官方 PDF（禁止外部重定向，限制最大 5MB，校验 %PDF- 文件头）"""
    if not pdf_url or not pdf_url.startswith(SAFE_FILE_PREFIX):
        raise ValueError(f"非法 PDF 地址，不在外管局白名单内: {pdf_url}")

    current_url = pdf_url
    for _ in range(3):
        with requests.get(
            current_url,
            headers=REQUEST_HEADERS,
            timeout=REQUEST_TIMEOUT,
            stream=True,
            allow_redirects=False,
        ) as resp:
            if resp.is_redirect or resp.status_code in (301, 302, 303, 307, 308):
                loc = resp.headers.get("Location", "")
                next_url = urljoin(current_url, loc)
                if not next_url.startswith(SAFE_FILE_PREFIX):
                    raise ValueError(f"拒绝重定向到非白名单地址: {next_url}")
                current_url = next_url
                continue

            resp.raise_for_status()
            content_len = resp.headers.get("Content-Length")
            if content_len and content_len.isdigit() and int(content_len) > MAX_PDF_BYTES:
                raise ValueError(f"PDF 体积超过安全上限 ({int(content_len)} bytes)")

            buf = bytearray()
            for chunk in resp.iter_content(chunk_size=65536):
                if not chunk:
                    continue
                buf.extend(chunk)
                if len(buf) > MAX_PDF_BYTES:
                    raise ValueError(f"PDF 下载流超过安全上限 ({MAX_PDF_BYTES} bytes)")

            data = bytes(buf)
            if not data.startswith(b"%PDF-"):
                raise ValueError("下载内容不是有效的 PDF 文件头")
            return data

    raise ValueError("SAFE PDF 重定向次数过多")


def _extract_amount(pattern: str, text: str, label: str) -> float:
    m = re.search(pattern, text)
    if not m:
        raise ValueError(f"PDF 中未找到关键汇总字段: {label}")
    return round(float(m.group(1).replace(",", "")), 2)


def _count_rows_between(text: str, start_marker: Optional[str], end_marker: str) -> Optional[int]:
    end_idx = text.find(end_marker)
    if end_idx == -1:
        return None
    if start_marker is None:
        segment = text[:end_idx]
    else:
        start_idx = text.find(start_marker)
        if start_idx == -1 or start_idx >= end_idx:
            return None
        segment = text[start_idx + len(start_marker):end_idx]
    rows = re.findall(r"(?m)^\s*\d{1,3}\s+.*20\d{2}\.\d{2}\.\d{2}\s+[\d,.]+", segment)
    return len(rows) if rows else None


def parse_safe_qdii_pdf(pdf_bytes: bytes) -> Dict[str, Any]:
    """解析外管局 QDII 额度审批表 PDF，仅提取汇总指标与校验数据自洽性"""
    reader = PdfReader(io.BytesIO(pdf_bytes))
    if not reader.pages:
        raise ValueError("PDF 无有效页面")

    full_text = "\n".join((page.extract_text() or "") for page in reader.pages)
    if "QDII" not in full_text:
        raise ValueError("PDF 文本不包含 QDII 关键字，可能非目标公示表")

    # 1. 提取截至日期
    as_of_match = re.search(r"截至日期[：:]\s*(20\d{2})年(\d{1,2})月末", full_text)
    if not as_of_match:
        raise ValueError("PDF 中未找到截至日期")
    year = int(as_of_match.group(1))
    month = int(as_of_match.group(2))
    as_of = f"{year}-{month:02d}"
    as_of_label = f"{year}年{month}月末"

    # 2. 提取四大类合计与总计
    banks_val = _extract_amount(r"银行类合计\s+([\d,]+\.?\d*)", full_text, "银行类合计")
    securities_val = _extract_amount(r"证券基金类合计\s+([\d,]+\.?\d*)", full_text, "证券基金类合计")
    insurance_val = _extract_amount(r"保险类合计\s+([\d,]+\.?\d*)", full_text, "保险类合计")
    trusts_val = _extract_amount(r"信托类合计\s+([\d,]+\.?\d*)", full_text, "信托类合计")
    total_val = _extract_amount(r"总\s*计\s+([\d,]+\.?\d*)", full_text, "总计")

    # 3. 硬性自检校验
    if not (1000.0 <= total_val <= 10000.0):
        raise ValueError(f"QDII 总额度超出合理区间: {total_val}")
    for cat_name, val in (
        ("银行类", banks_val),
        ("证券基金类", securities_val),
        ("保险类", insurance_val),
        ("信托类", trusts_val),
    ):
        if val <= 0:
            raise ValueError(f"分类额度异常 ({cat_name}): {val}")

    cat_sum = round(banks_val + securities_val + insurance_val + trusts_val, 2)
    if abs(cat_sum - total_val) > 1.0:
        raise ValueError(f"分类之和 ({cat_sum}) 与总计 ({total_val}) 不一致")

    # 4. 统计机构数量与最新批复日期
    approval_dates = re.findall(r"20\d{2}\.\d{2}\.\d{2}", full_text)
    latest_approval_date: Optional[str] = None
    major_batch_date: Optional[str] = None
    if approval_dates:
        latest_approval_date = max(approval_dates).replace(".", "-")
        latest_year_dates = [d.replace(".", "-") for d in approval_dates if d.startswith(f"{year}.")]
        if latest_year_dates:
            major_batch_date = Counter(latest_year_dates).most_common(1)[0][0]

    row_indexes = re.findall(r"(?m)^\s*(\d{1,3})\s+.*20\d{2}\.\d{2}\.\d{2}\s+[\d,.]+", full_text)
    institution_count = len(row_indexes) if row_indexes else None

    val_map = {
        "banks": banks_val,
        "securities": securities_val,
        "insurance": insurance_val,
        "trusts": trusts_val,
    }
    categories = []
    for key, name, start_marker, end_marker in CATEGORY_META:
        amt = val_map[key]
        categories.append({
            "key": key,
            "name": name,
            "amount_usd_b": amt,
            "share_pct": round(amt / total_val * 100, 1),
            "count": _count_rows_between(full_text, start_marker, end_marker),
        })
    categories.sort(key=lambda c: c["amount_usd_b"], reverse=True)

    return {
        "as_of": as_of,
        "as_of_label": as_of_label,
        "year": year,
        "month": month,
        "total_usd_b": total_val,
        "categories": categories,
        "institution_count": institution_count,
        "latest_approval_date": latest_approval_date,
        "major_batch_date": major_batch_date,
    }


def build_annual_series(
    live_record: Optional[Dict[str, Any]],
    stored_annual: Optional[Dict[str, Any]] = None,
) -> List[Dict[str, Any]]:
    """合并核实历史基线、快照与最新官方数据，计算历年累计与年度净新增"""
    merged: Dict[int, Dict[str, Any]] = {
        yr: {"total_usd_b": round(float(val), 2), "as_of": f"{yr}-12"}
        for yr, val in HISTORICAL_YEAR_END_QUOTA.items()
    }

    if isinstance(stored_annual, dict):
        for yr_key, item in stored_annual.items():
            try:
                yr = int(yr_key)
                if isinstance(item, dict) and item.get("total_usd_b") is not None:
                    merged[yr] = {
                        "total_usd_b": round(float(item["total_usd_b"]), 2),
                        "as_of": str(item.get("as_of") or f"{yr}-12"),
                    }
                elif isinstance(item, (int, float)):
                    merged[yr] = {"total_usd_b": round(float(item), 2), "as_of": f"{yr}-12"}
            except (TypeError, ValueError):
                continue

    if isinstance(live_record, dict) and live_record.get("year") and live_record.get("total_usd_b") is not None:
        yr = int(live_record["year"])
        merged[yr] = {
            "total_usd_b": round(float(live_record["total_usd_b"]), 2),
            "as_of": str(live_record.get("as_of") or f"{yr}-12"),
        }

    years = sorted(merged.keys())
    series: List[Dict[str, Any]] = []
    for i, yr in enumerate(years):
        if yr < 2016:
            continue
        cur = merged[yr]["total_usd_b"]
        prev_yr = years[i - 1] if i > 0 else None
        prev = merged[prev_yr]["total_usd_b"] if prev_yr is not None else cur
        net_add = round(cur - prev, 2)
        yoy_pct = round((cur - prev) / prev * 100, 2) if prev else None
        series.append({
            "year": yr,
            "as_of": merged[yr]["as_of"],
            "total_usd_b": cur,
            "net_add_usd_b": net_add,
            "yoy_pct": yoy_pct,
        })
    return series


def _format_overview(
    record: Dict[str, Any],
    stored_annual: Optional[Dict[str, Any]],
    source_status: str,
    pdf_url: Optional[str] = None,
) -> Dict[str, Any]:
    annual_series = build_annual_series(record, stored_annual)
    latest_point = annual_series[-1] if annual_series else {}
    return {
        "latest": {
            "as_of": record["as_of"],
            "as_of_label": record["as_of_label"],
            "year": record["year"],
            "month": record["month"],
            "total_usd_b": record["total_usd_b"],
            "net_add_latest_year_usd_b": latest_point.get("net_add_usd_b"),
            "yoy_pct_latest_year": latest_point.get("yoy_pct"),
            "latest_approval_date": record.get("latest_approval_date"),
            "major_batch_date": record.get("major_batch_date"),
            "institution_count": record.get("institution_count"),
            "pdf_url": pdf_url or record.get("pdf_url"),
        },
        "categories": record["categories"],
        "annual_series": annual_series,
        "source": "国家外汇管理局 (SAFE)",
        "source_url": SAFE_QDII_PAGE_URL,
        "source_status": source_status,
        "update_time": get_beijing_time().strftime("%Y-%m-%d %H:%M:%S"),
    }


@cached("qdii:quota_overview_v1", ttl=43200, stale_ttl=86400 * 14, sync_on_cold=True)
def get_qdii_quota_overview() -> Dict[str, Any]:
    """获取外管局 QDII 审批额度历年趋势与机构分布（含快照兜底）"""
    snapshot = load_snapshot(SNAPSHOT_KEY) or {}
    stored_annual = snapshot.get("annual") if isinstance(snapshot, dict) else {}
    stored_latest = snapshot.get("latest") if isinstance(snapshot, dict) else None

    try:
        resp = requests.get(SAFE_QDII_PAGE_URL, headers=REQUEST_HEADERS, timeout=REQUEST_TIMEOUT)
        resp.raise_for_status()
        pdf_url = extract_safe_pdf_url(resp.text)
        if not pdf_url:
            raise ValueError("外管局公示页未匹配到合规 PDF 链接")

        pdf_bytes = download_safe_pdf(pdf_url)
        parsed = parse_safe_qdii_pdf(pdf_bytes)
        parsed["pdf_url"] = pdf_url

        new_annual = dict(stored_annual or {})
        new_annual[str(parsed["year"])] = {
            "total_usd_b": parsed["total_usd_b"],
            "as_of": parsed["as_of"],
        }
        save_snapshot(SNAPSHOT_KEY, {"latest": parsed, "annual": new_annual})

        logger.info(
            f"[QDII Quota] SAFE 官方 PDF 同步成功: {parsed['as_of_label']} "
            f"总计 ${parsed['total_usd_b']} 亿 ({parsed.get('institution_count')} 家)"
        )
        return _format_overview(parsed, new_annual, source_status="live", pdf_url=pdf_url)
    except Exception as e:
        logger.warning(f"[QDII Quota] SAFE 官方 PDF 拉取/解析失败，尝试回退快照: {e}")
        if isinstance(stored_latest, dict) and stored_latest.get("total_usd_b"):
            return _format_overview(stored_latest, stored_annual, source_status="snapshot")
        return {
            "error": "暂未获取到国家外汇管理局 QDII 审批额度数据",
            "message": str(e),
        }
