"""
HTTP 客户端兼容性与超时保护补丁
统一设置默认超时与标准 HTTP 请求头
"""

import os
import random
import re
import socket
import threading
import time
from typing import Any, Dict, Optional
from urllib.parse import urlparse, parse_qsl, urlencode, urlunparse
import requests
from .logger import logger

PROXY_FAILURE_THRESHOLD = 3
PROXY_COOLDOWN_SECONDS = 1800
PROXY_REQUEST_TIMEOUT = 6
_SHARD_PREFIX_RE = re.compile(r"^\d+\.")
_VALID_PROXY_MODES = ("fallback", "first", "off")
_RETRYABLE_PROXY_STATUS = (403, 429)
_PROXY_LOCK = threading.Lock()
_PROXY_HOST_FAILURES: Dict[str, int] = {}
_PROXY_HOST_COOLDOWN_UNTIL: Dict[str, float] = {}


def _normalize_proxy_host(hostname: str) -> str:
    """归一编号分片子域 (如 17.push2his.eastmoney.com -> push2his.eastmoney.com)，共享熔断状态"""
    host = (hostname or "").strip().lower()
    if not host:
        return ""
    return _SHARD_PREFIX_RE.sub("", host, count=1)


def _get_proxy_mode() -> str:
    """读取 CF_WORKER_PROXY_MODE：fallback(默认，直连优先) / first(代理优先) / off(禁用)"""
    mode = os.getenv("CF_WORKER_PROXY_MODE", "fallback").strip().lower()
    return mode if mode in _VALID_PROXY_MODES else "fallback"


def _cap_timeout(timeout: Any, cap: float = PROXY_REQUEST_TIMEOUT) -> Any:
    """将代理回退超时上限控制在 cap 秒内，兼容数值与 (connect, read) 元组"""
    if isinstance(timeout, (int, float)):
        return min(timeout, cap)
    if isinstance(timeout, tuple) and len(timeout) == 2:
        c, r = timeout
        new_c = min(c, cap) if isinstance(c, (int, float)) else c
        new_r = min(r, cap) if isinstance(r, (int, float)) else r
        return (new_c, new_r)
    return cap if timeout is None else timeout


def _build_full_url(url: str, params: Any) -> str:
    """将 params 合并到目标 URL 中，用于透传 X-Target-URL"""
    if not params:
        return str(url)
    parsed_url = urlparse(str(url))
    q = dict(parse_qsl(parsed_url.query))
    if isinstance(params, dict):
        q.update(params)
    elif isinstance(params, (list, tuple)):
        q.update(dict(params))
    return urlunparse((
        parsed_url.scheme,
        parsed_url.netloc,
        parsed_url.path,
        parsed_url.params,
        urlencode(q),
        parsed_url.fragment,
    ))


def _is_domestic_proxied_host(hostname: str) -> bool:
    host = (hostname or "").lower()
    return any(host == d or host.endswith("." + d) for d in DOMESTIC_PROXIED_DOMAINS)


def _is_proxy_host_in_cooldown(hostname: str) -> bool:
    """判断目标域名是否处于 Worker 代理冷却期"""
    norm_host = _normalize_proxy_host(hostname)
    if not norm_host:
        return False
    with _PROXY_LOCK:
        until = _PROXY_HOST_COOLDOWN_UNTIL.get(norm_host, 0.0)
        if until <= 0:
            return False
        if time.time() < until:
            return True
        _PROXY_HOST_COOLDOWN_UNTIL.pop(norm_host, None)
        _PROXY_HOST_FAILURES.pop(norm_host, None)
        return False


def _record_proxy_failure(hostname: str) -> bool:
    """记录一次 Worker 代理失败，达到阈值时进入冷却并返回 True"""
    norm_host = _normalize_proxy_host(hostname)
    if not norm_host:
        return False
    with _PROXY_LOCK:
        count = _PROXY_HOST_FAILURES.get(norm_host, 0) + 1
        _PROXY_HOST_FAILURES[norm_host] = count
        if count >= PROXY_FAILURE_THRESHOLD:
            _PROXY_HOST_COOLDOWN_UNTIL[norm_host] = time.time() + PROXY_COOLDOWN_SECONDS
            return True
        return False


def _record_proxy_success(hostname: str) -> None:
    """代理请求成功后清零对应域名的失败计数"""
    norm_host = _normalize_proxy_host(hostname)
    if not norm_host:
        return
    with _PROXY_LOCK:
        _PROXY_HOST_FAILURES.pop(norm_host, None)
        _PROXY_HOST_COOLDOWN_UNTIL.pop(norm_host, None)


def _call_via_worker_proxy(
    session: Any,
    method: str,
    target_url: str,
    proxy_url: str,
    proxy_secret: str,
    hostname: str,
    args: tuple,
    kwargs: Dict[str, Any],
) -> Optional[Any]:
    """通过 CF Worker 代理中继请求；失败或非 200/304 时记录冷却并返回 None"""
    norm_host = _normalize_proxy_host(hostname)
    proxy_kwargs = dict(kwargs)
    proxy_headers = dict(proxy_kwargs.get("headers") or {})
    params = proxy_kwargs.pop("params", None)
    full_target_url = _build_full_url(target_url, params)
    proxy_headers["X-Target-URL"] = full_target_url
    proxy_headers["X-Proxy-Secret"] = proxy_secret
    proxy_kwargs["headers"] = proxy_headers
    proxy_kwargs["timeout"] = _cap_timeout(proxy_kwargs.get("timeout", 15))

    try:
        resp = _original_request(session, method, proxy_url, *args, **proxy_kwargs)
        if resp.status_code in (200, 304):
            _record_proxy_success(norm_host)
            return resp
        if _record_proxy_failure(norm_host):
            logger.warning(
                f"⚠️ [Proxy] Worker 代理对 {norm_host} 连续失败 {PROXY_FAILURE_THRESHOLD} 次，未来 30 分钟跳过代理直连"
            )
        else:
            logger.warning(f"⚠️ [Proxy] Worker 代理返回状态码 {resp.status_code}，放弃代理: {full_target_url}")
    except Exception as proxy_err:
        if _record_proxy_failure(norm_host):
            logger.warning(
                f"⚠️ [Proxy] Worker 代理对 {norm_host} 连续失败 {PROXY_FAILURE_THRESHOLD} 次，未来 30 分钟跳过代理直连"
            )
        else:
            logger.warning(f"⚠️ [Proxy] Worker 代理中继异常: {proxy_err}，放弃代理: {full_target_url}")
    return None

# 受信国内金融数据源域名（海外节点容易被拦截、丢包或封锁的目标源）
DOMESTIC_PROXIED_DOMAINS = (
    "eastmoney.com",
    "sina.com.cn",
    "sinajs.cn",
    "tencent.com",
    "gtimg.cn",
    "163.com",
    "cninfo.com.cn",
    "sse.com.cn",
    "szse.cn",
    "cls.cn",
    "akshare.xyz",
    "chinabond.com.cn",
    "chinamoney.com.cn",
    "csindex.com.cn",
    "xueqiu.com",
)

# 常见浏览器 UA (扩充列表)
USER_AGENTS = [
    # macOS - Chrome / Safari / Edge / Firefox
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.3 Safari/605.1.15",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36 Edg/122.0.0.0",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Gecko/20100101 Firefox/124.0",

    # Windows - Chrome / Edge / Firefox
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36 Edg/122.0.0.0",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36 Edg/121.0.0.0",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:124.0) Gecko/20100101 Firefox/124.0",
    
    # Linux - Chrome / Firefox
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36",
    "Mozilla/5.0 (X11; Linux x86_64; rv:124.0) Gecko/20100101 Firefox/124.0",
]

# 原始请求方法
_original_request = requests.Session.request

def _patched_request(self, method, url, *args, **kwargs):
    """
    打补丁后的请求方法
    自动添加随机 UA 和常用 Headers
    """
    headers = dict(kwargs.get("headers") or {})
    
    # 如果没有 UA，随机添加一个
    if "User-Agent" not in headers:
        headers["User-Agent"] = random.choice(USER_AGENTS)
    
    # 补充标准 HTTP 请求头以保持上游接口兼容
    if "Accept" not in headers:
        headers["Accept"] = "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7"
    
    if "Accept-Language" not in headers:
        headers["Accept-Language"] = "zh-CN,zh;q=0.9,en;q=0.8"
    
    if "Accept-Encoding" not in headers:
        headers["Accept-Encoding"] = "gzip, deflate"
        
    if "Connection" not in headers:
        headers["Connection"] = "keep-alive"
        
    if "Cache-Control" not in headers:
        headers["Cache-Control"] = "max-age=0"

    # 补充默认 Referer/Origin 头以保持协议兼容 (仅在未显式指定时注入，避免覆盖第三方库自备的正确 Referer/Origin)
    if "eastmoney.com" in url or "em" in url:
        if "Referer" not in headers:
            headers["Referer"] = "https://quote.eastmoney.com/center/gridlist.html"
        if "Origin" not in headers:
            headers["Origin"] = "https://quote.eastmoney.com"

    if "Upgrade-Insecure-Requests" not in headers:
        headers["Upgrade-Insecure-Requests"] = "1"

    kwargs["headers"] = headers
    
    # 增加超时设置 (如果未设置)
    if "timeout" not in kwargs:
        kwargs["timeout"] = 15

    # 4. 判断是否允许使用 Cloudflare Worker 代理 (默认 fallback: 直连优先，失败时再回退 Worker)
    proxy_url = os.getenv("CF_WORKER_PROXY_URL")
    proxy_secret = os.getenv("CF_WORKER_SECRET_KEY")
    proxy_mode = _get_proxy_mode()

    hostname = ""
    can_proxy = False
    if proxy_url and proxy_secret and proxy_mode != "off" and not str(url).startswith(proxy_url):
        try:
            hostname = (urlparse(str(url)).hostname or "").lower()
            can_proxy = (
                _is_domestic_proxied_host(hostname)
                and not _is_proxy_host_in_cooldown(hostname)
            )
        except Exception:
            can_proxy = False

    if proxy_mode == "first":
        if can_proxy:
            proxy_resp = _call_via_worker_proxy(
                self, method, str(url), proxy_url, proxy_secret, hostname, args, kwargs
            )
            if proxy_resp is not None:
                return proxy_resp
        return _original_request(self, method, url, *args, **kwargs)

    # 默认 fallback 模式：直连优先，零 Worker 延迟与无效超时日志
    try:
        resp = _original_request(self, method, url, *args, **kwargs)
    except Exception:
        if can_proxy:
            proxy_resp = _call_via_worker_proxy(
                self, method, str(url), proxy_url, proxy_secret, hostname, args, kwargs
            )
            if proxy_resp is not None:
                return proxy_resp
        raise

    if can_proxy and (resp.status_code in _RETRYABLE_PROXY_STATUS or resp.status_code >= 500):
        proxy_resp = _call_via_worker_proxy(
            self, method, str(url), proxy_url, proxy_secret, hostname, args, kwargs
        )
        if proxy_resp is not None:
            return proxy_resp

    return resp

def apply_patches():
    """应用所有补丁"""
    logger.info("正在应用 HTTP 客户端兼容与超时保护补丁...")

    # 1. 设置进程级默认 Socket 超时 (15秒)
    # 防止第三方库 (如 akshare/urllib/requests) 在海外服务器请求国内金融源因跨境丢包/黑洞导致底层连接永久挂死
    socket.setdefaulttimeout(15.0)
    logger.info("已设置全局 Socket 默认超时: 15s")
    
    # 2. Monkey Patch requests.Session.request
    requests.Session.request = _patched_request
    logger.info("已配置默认 HTTP 请求头与超时保护")
    
    logger.info("HTTP 客户端兼容与超时保护补丁已生效")
