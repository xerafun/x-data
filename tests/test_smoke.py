import os
import requests
import pytest

# 默认使用本地 8080 端口，可通过环境变量覆盖，方便在 CI/CD 或运维脚本中配置
BASE_URL = os.environ.get("TEST_BASE_URL", "http://127.0.0.1:8080")

def _is_server_reachable() -> bool:
    try:
        r = requests.get(f"{BASE_URL}/api/health", timeout=1.0)
        return r.status_code == 200
    except Exception:
        return False

# 当本地或 CI 环境未启动 Web 服务时，优雅跳过烟雾测试，避免阻塞常规单元测试
pytestmark = pytest.mark.skipif(
    not _is_server_reachable(),
    reason=f"Live server at {BASE_URL} is not reachable. Run server first or set TEST_BASE_URL."
)

def test_health_check():
    response = requests.get(f"{BASE_URL}/api/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert "data_source" in data

def test_asia_market_routes():
    routes = [
        "/market-asia/bonds/treasury",
        "/market-asia/lpr",
        "/market-asia/deposit-rates"
    ]
    for route in routes:
        response = requests.get(f"{BASE_URL}{route}")
        assert response.status_code in (200, 503)

def test_western_market_routes():
    routes = [
        "/market-western/bond-yields",
        "/market-western/policy-rate",
        "/market-western/fx-rates",
        "/market-western/global-rates"
    ]
    for route in routes:
        response = requests.get(f"{BASE_URL}{route}")
        assert response.status_code in (200, 503)

def test_gold_routes():
    routes = [
        "/gold/spot-prices",
        "/gold/fear-greed",
        "/gold/central-bank-reserves",
        "/gold/etf-holdings",
        "/gold/gold-silver-ratio"
    ]
    for route in routes:
        response = requests.get(f"{BASE_URL}{route}")
        assert response.status_code in (200, 503)

def test_ai_routes():
    routes = [
        "/ai/overview"
    ]
    for route in routes:
        response = requests.get(f"{BASE_URL}{route}")
        assert response.status_code in (200, 503)

def test_index_valuation_routes():
    routes = [
        "/index-valuation/valuation/NDX",
        "/index-valuation/valuation/SP500",
        "/index-valuation/valuation/KOSPI",
        "/index-valuation/valuation/HSI",
        "/index-valuation/valuation/HSTECH",
        "/index-valuation/valuation/SH000300",
        "/index-valuation/valuation/SH000015",
        "/index-valuation/valuation/SH000932"
    ]
    for route in routes:
        response = requests.get(f"{BASE_URL}{route}")
        assert response.status_code in (200, 503, 202) # support 202/503 for warming up states


def test_qdii_routes():
    routes = [
        "/qdii/funds",
        "/qdii/holdings/519981"
    ]
    for route in routes:
        response = requests.get(f"{BASE_URL}{route}")
        assert response.status_code in (200, 503, 202)


def test_sec_13f_routes():
    routes = [
        "/sec-13f/overview",
        "/sec-13f/investor/duan",
        "/sec-13f/investor/buffett",
        "/sec-13f/investor/ackman",
        "/sec-13f/investor/wood"
    ]
    for route in routes:
        response = requests.get(f"{BASE_URL}{route}")
        assert response.status_code in (200, 503, 202)


def test_static_gzip_and_immutable_cache_headers():
    css_resp = requests.get(f"{BASE_URL}/css/styles.css?v=1", headers={"Accept-Encoding": "gzip"})
    assert css_resp.status_code == 200
    assert "gzip" in css_resp.headers.get("Content-Encoding", "").lower()
    assert "immutable" in css_resp.headers.get("Cache-Control", "").lower()

    html_resp = requests.get(f"{BASE_URL}/")
    assert html_resp.status_code == 200
    assert "no-store" in html_resp.headers.get("Cache-Control", "").lower()


