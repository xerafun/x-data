import os
import json
import asyncio
from typing import Optional, Dict, Any
from .logger import logger

SNAPSHOT_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "data", "snapshots")
os.makedirs(SNAPSHOT_DIR, exist_ok=True)


def _sanitize_filename(key: str) -> str:
    """将快照 key 转换为安全的文件名"""
    return key.replace(":", "_").replace("/", "_").replace("\\", "_")


def _clean_payload(payload: Any) -> Any:
    """确保 payload 中的 date/datetime/numpy 等对象能完全兼容 JSON 序列化"""
    try:
        return json.loads(json.dumps(payload, ensure_ascii=False, default=str))
    except Exception:
        return payload


def _save_local_file(key: str, payload: Dict[str, Any]) -> None:
    try:
        filepath = os.path.join(SNAPSHOT_DIR, f"{_sanitize_filename(key)}.json")
        with open(filepath, "w", encoding="utf-8") as f:
            json.dump(payload, f, ensure_ascii=False, default=str)
    except Exception as e:
        logger.warning(f"[Snapshot] 本地快照文件写入失败 [{key}]: {e}")


def _load_local_file(key: str) -> Optional[Dict[str, Any]]:
    try:
        filepath = os.path.join(SNAPSHOT_DIR, f"{_sanitize_filename(key)}.json")
        if os.path.exists(filepath):
            with open(filepath, "r", encoding="utf-8") as f:
                return json.load(f)
    except Exception as e:
        logger.warning(f"[Snapshot] 本地快照文件读取失败 [{key}]: {e}")
    return None


async def save_snapshot_async(key: str, payload: Dict[str, Any]) -> bool:
    """异步保存快照至 PostgreSQL 及本地备份文件"""
    cleaned = _clean_payload(payload)
    _save_local_file(key, cleaned)
    
    from .db import DB_AVAILABLE
    if not DB_AVAILABLE:
        return True

    try:
        from ..models.snapshot import DataSnapshot
        await DataSnapshot.update_or_create(
            key=key,
            defaults={"payload": cleaned}
        )
        return True
    except Exception as e:
        logger.warning(f"[Snapshot] 数据库快照写入失败 [{key}]: {e}")
        return False


async def load_snapshot_async(key: str) -> Optional[Dict[str, Any]]:
    """异步从 PostgreSQL 加载快照（若失败则回退至本地文件）"""
    from .db import DB_AVAILABLE
    if DB_AVAILABLE:
        try:
            from ..models.snapshot import DataSnapshot
            record = await DataSnapshot.get_or_none(key=key)
            if record and record.payload:
                return record.payload
        except Exception as e:
            logger.warning(f"[Snapshot] 数据库快照读取失败 [{key}]: {e}")

    return _load_local_file(key)


async def _save_db_only_async(key: str, cleaned: Dict[str, Any]) -> bool:
    """仅异步写入 PostgreSQL 快照（本地文件已同步落盘）"""
    from .db import DB_AVAILABLE
    if not DB_AVAILABLE:
        return True
    try:
        from ..models.snapshot import DataSnapshot
        await DataSnapshot.update_or_create(
            key=key,
            defaults={"payload": cleaned}
        )
        return True
    except Exception as e:
        logger.debug(f"[Snapshot] 数据库快照异步写入跳过 [{key}]: {e}")
        return False


def _on_snapshot_future_done(fut, key: str) -> None:
    try:
        fut.result()
    except Exception as e:
        logger.debug(f"[Snapshot] 数据库快照后台任务异常 [{key}]: {e}")


def save_snapshot(key: str, payload: Dict[str, Any]) -> bool:
    """同步保存快照（本地文件即时落盘，PostgreSQL 异步非阻塞提交，杜绝线程阻塞超时）"""
    cleaned = _clean_payload(payload)
    _save_local_file(key, cleaned)

    from .db import DB_AVAILABLE
    if not DB_AVAILABLE:
        return True

    from .scheduler import _main_loop
    if _main_loop is not None and not _main_loop.is_closed():
        try:
            try:
                running_loop = asyncio.get_running_loop()
            except RuntimeError:
                running_loop = None

            if running_loop is _main_loop:
                _main_loop.create_task(_save_db_only_async(key, cleaned))
                return True

            future = asyncio.run_coroutine_threadsafe(_save_db_only_async(key, cleaned), _main_loop)
            future.add_done_callback(lambda f: _on_snapshot_future_done(f, key))
            return True
        except Exception as e:
            logger.debug(f"[Snapshot] 提交快照写入到主循环跳过 [{key}]: {e}")
            return True
    return True


def load_snapshot(key: str) -> Optional[Dict[str, Any]]:
    """同步读取快照（优先毫秒级读取本地快照，仅本地缺失时短超时回查 DB）"""
    local_data = _load_local_file(key)
    if local_data is not None:
        return local_data

    from .db import DB_AVAILABLE
    if not DB_AVAILABLE:
        return None

    from .scheduler import _main_loop
    if _main_loop is not None and not _main_loop.is_closed():
        try:
            try:
                running_loop = asyncio.get_running_loop()
            except RuntimeError:
                running_loop = None

            if running_loop is _main_loop:
                return None

            future = asyncio.run_coroutine_threadsafe(load_snapshot_async(key), _main_loop)
            res = future.result(timeout=2)
            if res is not None:
                _save_local_file(key, res)
                return res
        except Exception as e:
            logger.debug(f"[Snapshot] 从主循环读取快照跳过 [{key}]: {e}")

    return None
