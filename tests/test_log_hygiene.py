#!/usr/bin/env python
# -*- coding:utf-8 -*-
"""
单元测试: 代理域名熔断、新浪源优先切换、东财K线冷却与全局快照安全写入
"""

from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pytest
import pandas as pd

import analytics.core.patch as patch_mod
import analytics.modules.chart.indices_comparison as idx_cmp
from analytics.core.data_provider import SharedDataProvider


def test_worker_proxy_domain_cooldown_and_recovery(monkeypatch):
    """默认 fallback 模式直连优先；直连失败时回退代理并按归一子域共享冷却"""
    patch_mod._PROXY_HOST_FAILURES.clear()
    patch_mod._PROXY_HOST_COOLDOWN_UNTIL.clear()

    monkeypatch.setenv("CF_WORKER_PROXY_URL", "https://proxy.example.com")
    monkeypatch.setenv("CF_WORKER_SECRET_KEY", "secret")
    monkeypatch.delenv("CF_WORKER_PROXY_MODE", raising=False)

    calls = []
    direct_ok = {"flag": True}

    def fake_orig(self, method, url, *args, **kwargs):
        calls.append((url, dict(kwargs.get("headers") or {}), kwargs.get("timeout")))
        if url == "https://proxy.example.com":
            return SimpleNamespace(status_code=520)
        if not direct_ok["flag"]:
            raise ConnectionError("RemoteDisconnected")
        return SimpleNamespace(status_code=200)

    monkeypatch.setattr(patch_mod, "_original_request", fake_orig)

    sess = SimpleNamespace()
    # 1. 直连成功时完全跳过 Worker 代理
    resp = patch_mod._patched_request(sess, "GET", "https://push2.eastmoney.com/api/qt/clist/get")
    assert resp.status_code == 200
    assert len(calls) == 1
    assert calls[0][0] == "https://push2.eastmoney.com/api/qt/clist/get"

    # 2. 直连失败时回退代理；3 个编号分片子域共享 push2his.eastmoney.com 冷却，且超时被上限到 6s
    direct_ok["flag"] = False
    calls.clear()
    shards = [
        "https://push2his.eastmoney.com/api/qt/stock/kline/get",
        "https://17.push2his.eastmoney.com/api/qt/stock/kline/get",
        "https://82.push2his.eastmoney.com/api/qt/stock/kline/get",
    ]
    for shard_url in shards:
        with pytest.raises(ConnectionError):
            patch_mod._patched_request(sess, "GET", shard_url, timeout=15)

    assert len(calls) == 6  # 每次直连失败 + 代理尝试 520
    proxy_calls = [c for c in calls if c[0] == "https://proxy.example.com"]
    assert len(proxy_calls) == 3
    assert all(t == patch_mod.PROXY_REQUEST_TIMEOUT for _, _, t in proxy_calls)
    assert patch_mod._is_proxy_host_in_cooldown("push2his.eastmoney.com") is True
    assert patch_mod._is_proxy_host_in_cooldown("99.push2his.eastmoney.com") is True

    # 3. 第 4 次在冷却期内跳过代理，只产生 1 次直连请求
    calls.clear()
    with pytest.raises(ConnectionError):
        patch_mod._patched_request(sess, "GET", "https://17.push2his.eastmoney.com/api/qt/stock/kline/get")
    assert len(calls) == 1
    assert calls[0][0] == "https://17.push2his.eastmoney.com/api/qt/stock/kline/get"

    # 4. 成功后清零失败与冷却状态
    patch_mod._record_proxy_success("17.push2his.eastmoney.com")
    assert patch_mod._is_proxy_host_in_cooldown("push2his.eastmoney.com") is False
    assert "push2his.eastmoney.com" not in patch_mod._PROXY_HOST_FAILURES


def test_worker_proxy_mode_first_and_off(monkeypatch):
    """支持 CF_WORKER_PROXY_MODE=first(代理优先) 与 off(完全禁用)"""
    patch_mod._PROXY_HOST_FAILURES.clear()
    patch_mod._PROXY_HOST_COOLDOWN_UNTIL.clear()

    monkeypatch.setenv("CF_WORKER_PROXY_URL", "https://proxy.example.com")
    monkeypatch.setenv("CF_WORKER_SECRET_KEY", "secret")

    calls = []

    def fake_orig(self, method, url, *args, **kwargs):
        calls.append(url)
        if url == "https://proxy.example.com":
            return SimpleNamespace(status_code=200)
        raise ConnectionError("blocked")

    monkeypatch.setattr(patch_mod, "_original_request", fake_orig)
    sess = SimpleNamespace()
    target = "https://hq.sinajs.cn/list=DINIW"

    # first 模式：直接走代理返回 200
    monkeypatch.setenv("CF_WORKER_PROXY_MODE", "first")
    resp = patch_mod._patched_request(sess, "GET", target)
    assert resp.status_code == 200
    assert calls == ["https://proxy.example.com"]

    # off 模式：即便直连失败也绝不走代理
    calls.clear()
    monkeypatch.setenv("CF_WORKER_PROXY_MODE", "off")
    with pytest.raises(ConnectionError):
        patch_mod._patched_request(sess, "GET", target)
    assert calls == [target]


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
