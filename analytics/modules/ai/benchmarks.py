"""
大模型能力榜（OpenRouter Benchmarks）数据聚合服务

数据来源：
- 官方 OpenRouter Benchmarks API (`https://openrouter.ai/api/v1/benchmarks`)：
  - Artificial Analysis（综合智能 / 编程 Agent / 金融财会 / 工程）
  - OpenRouter 自跑评测（GPQA Diamond 科学推理）
- 可选叠加近 7 日真实调用量：`https://openrouter.ai/api/v1/datasets/rankings-daily`
- 鉴权：依赖环境变量 `OPENROUTER_API_KEY`；未配置时优雅降级返回 `available: False`。
- 缓存：6 小时热缓存 + 7 天陈旧兜底；直连异常时自动尝试 CF Worker 中继。
"""

import os
import re
from typing import Any, Dict, List, Optional, Tuple

import requests

from ...core.cache import cached
from ...core.config import settings
from ...core.logger import logger
from ...core.utils import get_beijing_time

OPENROUTER_BENCHMARKS_URL = "https://openrouter.ai/api/v1/benchmarks"
OPENROUTER_RANKINGS_URL = "https://openrouter.ai/api/v1/datasets/rankings-daily"
TOP_LIMIT = 20

VENDOR_META: Dict[str, Tuple[str, str, Optional[str]]] = {
    "anthropic": ("Anthropic", "#d97706", "ANT"),
    "openai": ("OpenAI", "#10b981", None),
    "google": ("Google", "#2563eb", "GOOGL"),
    "meta": ("Meta", "#6366f1", "META"),
    "meta-llama": ("Meta", "#6366f1", "META"),
    "x-ai": ("SpaceX", "#171717", "SPCX"),
    "deepseek": ("DeepSeek", "#0ea5e9", None),
    "qwen": ("Qwen", "#7c3aed", "BABA"),
    "moonshotai": ("Moonshot", "#334155", None),
    "minimax": ("MiniMax", "#ec4899", None),
    "mistralai": ("Mistral", "#f97316", None),
    "z-ai": ("Zhipu", "#0284c7", None),
    "tencent": ("Tencent", "#16a34a", "0700.HK"),
    "bytedance": ("ByteDance", "#06b6d4", None),
    "bytedance-seed": ("ByteDance", "#06b6d4", None),
}


def _clean_display_name(raw_name: str, slug: str) -> str:
    """Clean vendor prefix and verbose parenthetical suffixes from benchmark names."""
    name = (raw_name or "").strip()
    if ": " in name:
        name = name.split(": ", 1)[1].strip()
    name = re.sub(r",\s*Default Fallback", "", name)
    name = re.sub(r"\(\s*\)", "", name).strip()
    if name:
        return name
    return slug.split("/", 1)[-1] if "/" in slug else slug


def _resolve_vendor(slug: str) -> Tuple[str, str, Optional[str]]:
    prefix = (slug.split("/", 1)[0] if "/" in slug else "").lower()
    if prefix in VENDOR_META:
        return VENDOR_META[prefix]
    fallback = prefix.replace("-", " ").title() if prefix else "Other"
    return (fallback, "#64748b", None)


def _to_per_million(val: Any) -> Optional[float]:
    if val is None or val == "":
        return None
    try:
        num = float(val)
    except (TypeError, ValueError):
        return None
    if num < 0:
        return None
    return round(num * 1_000_000, 2)


def _safe_num(val: Any) -> Optional[float]:
    if val is None or isinstance(val, bool):
        return None
    try:
        num = float(val)
    except (TypeError, ValueError):
        return None
    return num


def _format_score(val: float) -> Any:
    rounded = round(val, 1)
    if rounded == int(rounded):
        return int(rounded)
    return rounded


def parse_rankings_model_tokens(raw_rows: List[Dict[str, Any]]) -> Dict[str, int]:
    """Sum total_tokens per model_permaslug over the latest 7 unique dates."""
    valid_rows: List[Tuple[str, str, int]] = []
    date_set = set()
    for row in raw_rows or []:
        if not isinstance(row, dict):
            continue
        dt = str(row.get("date") or "").strip()[:10]
        slug = str(row.get("model_permaslug") or "").strip()
        tok_raw = row.get("total_tokens")
        if not dt or not slug or slug == "other" or tok_raw is None:
            continue
        try:
            tok = int(tok_raw)
        except (TypeError, ValueError):
            continue
        if tok < 0:
            continue
        date_set.add(dt)
        valid_rows.append((dt, slug, tok))

    if not valid_rows:
        return {}

    last7 = set(sorted(date_set)[-7:])
    totals: Dict[str, int] = {}
    for dt, slug, tok in valid_rows:
        if dt in last7:
            totals[slug] = totals.get(slug, 0) + tok
    return totals


def _dedup_keep_best(
    entries: List[Dict[str, Any]],
    score_key: str,
) -> List[Dict[str, Any]]:
    best: Dict[str, Dict[str, Any]] = {}
    for item in entries:
        slug = item["model_permaslug"]
        sc = item.get(score_key)
        if sc is None:
            continue
        prev = best.get(slug)
        if prev is None or sc > prev[score_key]:
            best[slug] = item
    return list(best.values())


def parse_openrouter_benchmarks(
    raw_rows: List[Dict[str, Any]],
    meta: Optional[Dict[str, Any]] = None,
    model_tokens_7d: Optional[Dict[str, int]] = None,
) -> Dict[str, Any]:
    """Parse /api/v1/benchmarks payload into 4 deduplicated Top-15 leaderboards."""
    tokens_map = model_tokens_7d or {}
    aa_rows: List[Dict[str, Any]] = []
    gpqa_rows: List[Dict[str, Any]] = []

    for row in raw_rows or []:
        if not isinstance(row, dict):
            continue
        source = str(row.get("source") or "").strip().lower()
        slug = str(row.get("model_permaslug") or "").strip()
        if not slug:
            continue

        vendor, vendor_color, ticker = _resolve_vendor(slug)
        name = _clean_display_name(str(row.get("display_name") or ""), slug)
        tok7 = tokens_map.get(slug)

        if source == "artificial-analysis":
            pricing = row.get("pricing") if isinstance(row.get("pricing"), dict) else {}
            aa_rows.append(
                {
                    "model_permaslug": slug,
                    "name": name,
                    "vendor": vendor,
                    "vendor_color": vendor_color,
                    "ticker": ticker,
                    "intelligence_index": _safe_num(row.get("intelligence_index")),
                    "coding_agent_index": _safe_num(row.get("coding_agent_index")),
                    "coding_agent_name": str(row.get("coding_agent_name") or "").strip() or None,
                    "engineering_index": _safe_num(row.get("engineering_index")),
                    "finance_index": _safe_num(row.get("finance_and_accounting_index")),
                    "input_per_m": _to_per_million(pricing.get("prompt")),
                    "output_per_m": _to_per_million(pricing.get("completion")),
                    "tokens_7d": tok7,
                }
            )
        elif source == "openrouter" and str(row.get("benchmark_type") or "") == "gpqa_diamond":
            acc = _safe_num(row.get("accuracy"))
            if acc is None:
                continue
            avg_cost_raw = _safe_num(row.get("avg_cost_per_task"))
            total_tasks_raw = row.get("total_tasks")
            total_tasks: Optional[int] = None
            if isinstance(total_tasks_raw, (int, float)) and total_tasks_raw > 0:
                total_tasks = int(total_tasks_raw)
            gpqa_rows.append(
                {
                    "model_permaslug": slug,
                    "name": name,
                    "vendor": vendor,
                    "vendor_color": vendor_color,
                    "ticker": ticker,
                    "accuracy_pct": round(acc * 100.0, 1),
                    "avg_cost_per_task": round(avg_cost_raw, 4) if avg_cost_raw is not None else None,
                    "total_tasks": total_tasks,
                    "tokens_7d": tok7,
                }
            )

    def _build_aa_category(
        score_field: str,
        sort_secondary: Tuple[str, ...],
    ) -> List[Dict[str, Any]]:
        deduped = _dedup_keep_best(aa_rows, score_field)
        deduped.sort(
            key=lambda x: tuple(
                x.get(k) if x.get(k) is not None else -1.0
                for k in (score_field,) + sort_secondary
            ),
            reverse=True,
        )
        out: List[Dict[str, Any]] = []
        for idx, item in enumerate(deduped[:TOP_LIMIT], 1):
            out.append(
                {
                    "rank": idx,
                    "model_permaslug": item["model_permaslug"],
                    "name": item["name"],
                    "vendor": item["vendor"],
                    "vendor_color": item["vendor_color"],
                    "ticker": item["ticker"],
                    "score": _format_score(float(item[score_field])),
                    "intelligence_index": _format_score(item["intelligence_index"]) if item["intelligence_index"] is not None else None,
                    "coding_agent_index": _format_score(item["coding_agent_index"]) if item["coding_agent_index"] is not None else None,
                    "coding_agent_name": item["coding_agent_name"],
                    "engineering_index": _format_score(item["engineering_index"]) if item["engineering_index"] is not None else None,
                    "finance_index": _format_score(item["finance_index"]) if item["finance_index"] is not None else None,
                    "input_per_m": item["input_per_m"],
                    "output_per_m": item["output_per_m"],
                    "tokens_7d": item["tokens_7d"],
                }
            )
        return out

    gpqa_deduped = _dedup_keep_best(gpqa_rows, "accuracy_pct")
    gpqa_deduped.sort(
        key=lambda x: (
            x["accuracy_pct"],
            -(x["avg_cost_per_task"] if x["avg_cost_per_task"] is not None else 999.0),
        ),
        reverse=True,
    )
    gpqa_top: List[Dict[str, Any]] = []
    for idx, item in enumerate(gpqa_deduped[:TOP_LIMIT], 1):
        gpqa_top.append(
            {
                "rank": idx,
                "model_permaslug": item["model_permaslug"],
                "name": item["name"],
                "vendor": item["vendor"],
                "vendor_color": item["vendor_color"],
                "ticker": item["ticker"],
                "score": item["accuracy_pct"],
                "avg_cost_per_task": item["avg_cost_per_task"],
                "total_tasks": item["total_tasks"],
                "tokens_7d": item["tokens_7d"],
            }
        )

    meta_dict = meta if isinstance(meta, dict) else {}
    return {
        "available": True,
        "as_of": str(meta_dict.get("as_of") or ""),
        "model_count": int(meta_dict.get("model_count") or 0),
        "license": "CC BY 4.0",
        "categories": {
            "intelligence": _build_aa_category("intelligence_index", ("engineering_index", "coding_agent_index")),
            "coding_agent": _build_aa_category("coding_agent_index", ("intelligence_index", "engineering_index")),
            "finance": _build_aa_category("finance_index", ("intelligence_index", "engineering_index")),
            "gpqa": gpqa_top,
        },
    }


def _fetch_openrouter_json(url: str, api_key: str, timeout: int = 12) -> Optional[Dict[str, Any]]:
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Accept-Encoding": "gzip, deflate",
        "User-Agent": "XDataAnalytics/1.0",
    }
    try:
        resp = requests.get(url, headers=headers, timeout=timeout)
        if resp.status_code == 200:
            payload = resp.json()
            if isinstance(payload, dict):
                return payload
        logger.warning(f"[Benchmarks] OpenRouter 直连 HTTP {resp.status_code}: {url}")
    except Exception as exc:
        logger.warning(f"[Benchmarks] OpenRouter 直连异常 ({url}): {exc}")

    proxy_url = (getattr(settings, "CF_WORKER_PROXY_URL", "") or "").strip()
    secret = (getattr(settings, "CF_WORKER_SECRET_KEY", "") or "").strip()
    if not proxy_url:
        return None

    proxy_headers: Dict[str, str] = {"X-Target-URL": url, **headers}
    if secret:
        proxy_headers["X-Proxy-Secret"] = secret
    try:
        resp = requests.get(proxy_url, headers=proxy_headers, timeout=timeout + 3)
        if resp.status_code == 200:
            payload = resp.json()
            if isinstance(payload, dict):
                return payload
        logger.warning(f"[Benchmarks] OpenRouter Worker 中继 HTTP {resp.status_code}: {url}")
    except Exception as exc:
        logger.warning(f"[Benchmarks] OpenRouter Worker 中继异常 ({url}): {exc}")
    return None


class AIBenchmarksProvider:
    """OpenRouter 大模型能力榜提供者"""

    @classmethod
    @cached("ai:benchmarks_v2", ttl=21600, stale_ttl=86400 * 7, sync_on_cold=True)
    def get_benchmarks(cls) -> Dict[str, Any]:
        api_key = (
            getattr(settings, "OPENROUTER_API_KEY", None)
            or os.getenv("OPENROUTER_API_KEY")
            or ""
        ).strip()
        if not api_key:
            return {
                "status": "success",
                "source": "OpenRouter",
                "available": False,
                "reason": "missing_api_key",
                "update_time": get_beijing_time().strftime("%Y-%m-%d %H:%M:%S"),
                "categories": {},
            }

        bench_payload = _fetch_openrouter_json(OPENROUTER_BENCHMARKS_URL, api_key, timeout=12)
        if not bench_payload or not isinstance(bench_payload.get("data"), list) or not bench_payload["data"]:
            raise RuntimeError("OpenRouter benchmarks unavailable")

        model_tokens_7d: Dict[str, int] = {}
        rank_payload = _fetch_openrouter_json(OPENROUTER_RANKINGS_URL, api_key, timeout=12)
        if rank_payload and isinstance(rank_payload.get("data"), list):
            model_tokens_7d = parse_rankings_model_tokens(rank_payload["data"])

        parsed = parse_openrouter_benchmarks(
            bench_payload["data"],
            meta=bench_payload.get("meta"),
            model_tokens_7d=model_tokens_7d,
        )
        return {
            "status": "success",
            "source": "OpenRouter",
            "update_time": get_beijing_time().strftime("%Y-%m-%d %H:%M:%S"),
            **parsed,
        }
