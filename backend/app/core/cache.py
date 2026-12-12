"""Optional shared cache. Redis failures are deliberately treated as misses."""

import json
import logging
from typing import Protocol

from app.core.config import get_settings

logger = logging.getLogger("typeform_clone.cache")


class Cache(Protocol):
    def get(self, key: str) -> str | None: ...
    def set(self, key: str, value: str, ttl: int) -> None: ...
    def delete(self, key: str) -> bool: ...


class NullCache:
    def get(self, key: str) -> None:
        return None

    def set(self, key: str, value: str, ttl: int) -> None:
        return None

    def delete(self, key: str) -> bool:
        return True


class RedisCache:
    def __init__(self, url: str):
        from redis import Redis

        self.client = Redis.from_url(url, decode_responses=True, socket_connect_timeout=1.5,
                                     socket_timeout=1.5, health_check_interval=30)

    def get(self, key: str) -> str | None:
        try:
            return self.client.get(key)
        except Exception:
            logger.warning("Redis cache read failed; using database", exc_info=True)
            return None

    def set(self, key: str, value: str, ttl: int) -> None:
        try:
            self.client.set(key, value, ex=ttl)
        except Exception:
            logger.warning("Redis cache write failed", exc_info=True)

    def delete(self, key: str) -> bool:
        try:
            self.client.delete(key)
            return True
        except Exception:
            logger.warning("Redis cache invalidation failed", exc_info=True)
            return False

    def close(self) -> None:
        self.client.close()


_cache: Cache | None = None


def get_cache() -> Cache:
    global _cache
    if _cache is None:
        url = get_settings().redis_url
        if not url:
            _cache = NullCache()
        else:
            try:
                _cache = RedisCache(url)
            except Exception:
                logger.warning("Redis is not configured; cache disabled", exc_info=True)
                _cache = NullCache()
    return _cache


def close_cache() -> None:
    if isinstance(_cache, RedisCache):
        _cache.close()


def encode(value: object) -> str:
    return json.dumps(value, separators=(",", ":"))
