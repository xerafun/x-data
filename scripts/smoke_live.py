#!/usr/bin/env python
# -*- coding:utf-8 -*-
"""
一键线上/本地冒烟巡检脚本（零重框架，仅依赖 stdlib + requests）。
用法:
    python scripts/smoke_live.py
    python scripts/smoke_live.py --base http://127.0.0.1:8088 --timeout 10 --qdii-sample 3
"""

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import random
import sys
import time
from typing import Any, Dict, List, Tuple

import requests

PAGES: List[str] = [
    "/",
    "/about.html",
    "/privacy.html",
    "/llms.txt",
]

CORE_APIS: List[str] = [
    "/api/health",
    "/chart/indices-comparison",
    "/index-valuation/valuation/NDX",
    "/index-valuation/valuation/KOSPI",
    "/market-western/fx-rates",
    "/market-western/fx-history?pair=DXY",
    "/market-western/fx-history?pair=USD/CNY",
    "/market-western/policy-rate",
    "/market-western/bond-yields",
    "/market-western/dot-plot",
    "/market-western/economic-calendar",
    "/market-western/global-rates",
    "/market-asia/lpr",
    "/market-asia/bonds/treasury",
    "/market-asia/deposit-rates",
    "/sec-13f/overview",
    "/ai/overview",
    "/ai/layers-comparison",
    "/ai/benchmarks",
    "/gold/spot-prices",
    "/gold/fear-greed",
    "/gold/gold-silver-ratio",
    "/gold/dxy-relation",
    "/gold/central-bank-reserves",
    "/gold/etf-holdings",
    "/gold/sovereign-reserves",
    "/gold/gold/signals/overbought-oversold",
    "/qdii/funds",
    "/qdii/quota",
]


TRANSIENT_HTTP_CODES = (429, 502, 503, 504)


def _check_page(base: str, path: str, timeout: float, retries: int = 1) -> Dict[str, Any]:
    url = base.rstrip("/") + path
    last_row: Dict[str, Any] = {}
    for attempt in range(max(0, retries) + 1):
        t0 = time.monotonic()
        try:
            resp = requests.get(url, timeout=timeout, headers={"Accept-Encoding": "gzip, deflate"})
            elapsed = time.monotonic() - t0
            ok = resp.status_code == 200 and len(resp.content) > 0
            detail = f"{len(resp.content)}B" if ok else f"HTTP {resp.status_code}"
            last_row = {"kind": "PAGE", "path": path, "ok": ok, "code": resp.status_code, "elapsed": elapsed, "detail": detail}
            if ok or resp.status_code not in TRANSIENT_HTTP_CODES:
                return last_row
        except Exception as exc:
            last_row = {"kind": "PAGE", "path": path, "ok": False, "code": 0, "elapsed": time.monotonic() - t0, "detail": str(exc)[:80]}
        if attempt < retries:
            time.sleep(1.5)
    return last_row


def _check_api(base: str, path: str, timeout: float, retries: int = 1) -> Tuple[Dict[str, Any], Any]:
    url = base.rstrip("/") + path
    last_result: Tuple[Dict[str, Any], Any] = ({}, None)
    for attempt in range(max(0, retries) + 1):
        t0 = time.monotonic()
        try:
            resp = requests.get(url, timeout=timeout, headers={"Accept-Encoding": "gzip, deflate"})
            elapsed = time.monotonic() - t0
            if resp.status_code != 200:
                last_result = (
                    {"kind": "API", "path": path, "ok": False, "code": resp.status_code, "elapsed": elapsed, "detail": f"HTTP {resp.status_code}"},
                    None,
                )
                if resp.status_code not in TRANSIENT_HTTP_CODES:
                    return last_result
            else:
                payload = resp.json()
                if path == "/api/health":
                    status = payload.get("status") if isinstance(payload, dict) else None
                    ok = isinstance(payload, dict) and status in ("ok", "healthy", None)
                    detail = f"status={status or '200'}"
                else:
                    status = payload.get("status") if isinstance(payload, dict) else None
                    data = payload.get("data") if isinstance(payload, dict) else None
                    ok = status == "ok" and bool(data)
                    if ok:
                        detail = "ok"
                    elif status == "warming_up":
                        detail = "warming_up"
                    else:
                        detail = f"status={status} msg={str(payload.get('message', ''))[:40]}"
                if elapsed > timeout:
                    ok = False
                    detail = f"slow ({elapsed:.2f}s > {timeout:.1f}s)"
                last_result = (
                    {"kind": "API", "path": path, "ok": ok, "code": resp.status_code, "elapsed": elapsed, "detail": detail},
                    payload,
                )
                if ok or status != "warming_up" or attempt >= retries:
                    return last_result
                time.sleep(4.0)
                continue
        except Exception as exc:
            last_result = (
                {"kind": "API", "path": path, "ok": False, "code": 0, "elapsed": time.monotonic() - t0, "detail": str(exc)[:80]},
                None,
            )
        if attempt < retries:
            time.sleep(1.5)
    return last_result


def _extract_qdii_codes(payload: Any, sample_size: int) -> List[str]:
    if not isinstance(payload, dict) or sample_size <= 0:
        return []
    data = payload.get("data") or {}
    raw_list: List[Any] = []
    if isinstance(data, dict):
        for key in ("funds", "items", "list"):
            if isinstance(data.get(key), list):
                raw_list = data[key]
                break
    elif isinstance(data, list):
        raw_list = data
    codes = [str(item["code"]) for item in raw_list if isinstance(item, dict) and item.get("code")]
    if not codes:
        return []
    return random.sample(codes, min(sample_size, len(codes)))


def _extract_13f_manager_id(payload: Any) -> str:
    if not isinstance(payload, dict):
        return ""
    data = payload.get("data") or {}
    if not isinstance(data, dict):
        return ""
    for key in ("managers", "investors", "items"):
        items = data.get(key)
        if not isinstance(items, list):
            continue
        for item in items:
            if isinstance(item, dict) and item.get("id") and not item.get("is_model"):
                return str(item["id"])
    return ""


def _print_row(row: Dict[str, Any]) -> None:
    tag = "PASS" if row["ok"] else "FAIL"
    ms = int(row["elapsed"] * 1000)
    print(f"[{tag}] {row['code']:3d} {ms:5d}ms  {row['path']:<46s} {row['detail']}")


def main() -> int:
    parser = argparse.ArgumentParser(description="X-Data live smoke & latency check")
    parser.add_argument("--base", default="https://data.xerafun.com", help="Target base URL")
    parser.add_argument("--timeout", type=float, default=10.0, help="Per-request timeout & latency budget (seconds)")
    parser.add_argument("--qdii-sample", type=int, default=3, help="Number of random QDII funds to drill into")
    parser.add_argument("--workers", type=int, default=6, help="Concurrent worker threads")
    parser.add_argument("--retries", type=int, default=1, help="Retries for transient network/5xx errors")
    args = parser.parse_args()

    results: List[Dict[str, Any]] = []
    payload_by_path: Dict[str, Any] = {}

    print(f"=== Smoke Check: {args.base} (timeout={args.timeout:.1f}s, retries={args.retries}) ===")
    with ThreadPoolExecutor(max_workers=args.workers) as ex:
        page_futs = [ex.submit(_check_page, args.base, p, args.timeout, args.retries) for p in PAGES]
        api_futs = {ex.submit(_check_api, args.base, p, args.timeout, args.retries): p for p in CORE_APIS}

        for fut in as_completed(page_futs):
            row = fut.result()
            results.append(row)
            _print_row(row)

        for fut in as_completed(api_futs):
            path = api_futs[fut]
            row, payload = fut.result()
            results.append(row)
            payload_by_path[path] = payload
            _print_row(row)

    # Secondary drill-down sampling (catches detail modal timeouts / broken sub-routes)
    drill_paths: List[str] = []
    for code in _extract_qdii_codes(payload_by_path.get("/qdii/funds"), args.qdii_sample):
        drill_paths.append(f"/qdii/holdings/{code}")
    manager_id = _extract_13f_manager_id(payload_by_path.get("/sec-13f/overview"))
    if manager_id:
        drill_paths.append(f"/sec-13f/investor/{manager_id}")

    if drill_paths:
        print("--- Drill-Down Samples ---")
        with ThreadPoolExecutor(max_workers=args.workers) as ex:
            drill_futs = [ex.submit(_check_api, args.base, p, args.timeout, args.retries) for p in drill_paths]
            for fut in as_completed(drill_futs):
                row, _ = fut.result()
                results.append(row)
                _print_row(row)

    total = len(results)
    failed = sum(1 for r in results if not r["ok"])
    passed = total - failed
    max_s = max((r["elapsed"] for r in results), default=0.0)
    print(f"=== Summary: Passed {passed}/{total}, Failed {failed}, max latency {max_s:.2f}s ===")
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
