#!/usr/bin/env python
# -*- coding:utf-8 -*-
"""
单元测试: 代理域名熔断、新浪源优先切换、东财K线冷却与全局快照安全写入
"""

from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pandas as pd

import analytics.core.patch as patch_mod
import analytics.modules.chart.indices_comparison as idx_cmp
from analytics.core.data_provider import SharedDataProvider


def test_worker_proxy_domain_cooldown_and_recovery(monkeypatch):
    """Worker 代理对同一域名连续失败 3 次后应进入冷却直连，成功后复位"""
    patch_mod._PROXY_HOST_FAILURES.clear()
    patch_mod._PROXY_HOST_COOLDOWN_UNTIL.clear()

    monkeypatch.setenv("CF_WORKER_PROXY_URL", "https://proxy.example.com")
    monkeypatch.setenv("CF_WORKER_SECRET_KEY", "secret")

    calls = []

    def fake_orig(self, method, url, *args, **kwargs):
        calls.append((url, dict(kwargs.get("headers") or {})))
        if url == "https://proxy.example.com":
            return SimpleNamespace(status_code=520)
        return SimpleNamespace(status_code=200)

    monkeypatch.setattr(patch_mod, "_original_request", fake_orig)

    sess = SimpleNamespace()
    target = "https://push2.eastmoney.com/api/qt/clist/get"

    # 前 3 次触发代理（返回 520 后降级直连），第 3 次触发冷却
    for _ in range(3):
        resp = patch_mod._patched_request(sess, "GET", target)
        assert resp.status_code == 200

    assert len(calls) == 6  # 每次代理 520 + 直连 200

    # 第 4 次在冷却期内应直接跳过代理，只产生 1 次直连调用
    calls.clear()
    resp = patch_mod._patched_request(sess, "GET", target)
    assert resp.status_code == 200
    assert len(calls) == 1
    assert calls[0][0] == target

    # 验证成功后清零失败与冷却状态
    patch_mod._record_proxy_success("push2.eastmoney.com")
    assert patch_mod._is_proxy_host_in_cooldown("push2.eastmoney.com") is False
    assert "push2.eastmoney.com" not in patch_mod._PROXY_HOST_FAILURES


def test_global_indices_spot_prefers_sina_over_eastmoney():
    """新浪全球指数成功时，不应再调用 ak.index_global_spot_em"""
    provider = SharedDataProvider(memory_cache_ttl=300)
    provider._cache.clear()
    sina_df = pd.DataFrame([{"代码": "SPX", "名称": "标普500", "最新价": 7066.17, "涨跌额": 10.0, "涨跌幅": 0.14}])

    with (
        patch.object(provider, "_fallback_global_indices_sina", return_value=sina_df) as mock_sina,
        patch.object(provider, "_fetch_with_retry") as mock_em,
    ):
        res = provider.get_global_indices_spot()
        assert len(res) == 1
        assert res.iloc[0]["代码"] == "SPX"
        mock_sina.assert_called_once()
        mock_em.assert_not_called()


def test_parse_sina_dxy_payload():
    """正确解析新浪外汇 DINIW 日线 JSONP（日期为索引 0，收盘价为索引 4）"""
    sample = (
        'var _x=("2026-12-10,104.5856,104.5373,105.7622,105.6770,|'
        '2026-12-11,105.6842,104.9560,105.7132,105.4948");'
    )
    df = idx_cmp._parse_sina_dxy_payload(sample)
    assert df is not None
    assert list(df.columns) == ["date", "close"]
    assert len(df) == 2
    assert df.iloc[0].to_dict() == {"date": "2026-12-10", "close": 105.677}
    assert df.iloc[1].to_dict() == {"date": "2026-12-11", "close": 105.4948}


def test_eastmoney_kline_cooldown_skips_requests_after_all_subdomains_fail(monkeypatch):
    """东方财富 3 个子域全部失败后进入冷却，冷却期内直接返回 None"""
    idx_cmp._EM_KLINE_COOLDOWN_UNTIL = 0.0
    attempts = []

    def fake_get(url, *args, **kwargs):
        attempts.append(url)
        raise ConnectionError("RemoteDisconnected")

    monkeypatch.setattr(idx_cmp.requests, "get", fake_get)

    # 首次尝试 3 个子域全部失败 -> 进入冷却
    assert idx_cmp.fetch_eastmoney_index_kline("100.UDI") is None
    assert len(attempts) == 3

    # 冷却期内不再发起任何网络请求
    attempts.clear()
    assert idx_cmp.fetch_eastmoney_index_kline("100.UDI") is None
    assert len(attempts) == 0

    idx_cmp._EM_KLINE_COOLDOWN_UNTIL = 0.0
