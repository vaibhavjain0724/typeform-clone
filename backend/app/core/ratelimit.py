from slowapi import Limiter
from slowapi.util import get_remote_address

from app.core.config import get_settings

settings = get_settings()
limiter = Limiter(
    key_func=get_remote_address,
    default_limits=["300/minute"],
    storage_uri=settings.redis_url or "memory://",
    in_memory_fallback_enabled=True,
    headers_enabled=True,
)
