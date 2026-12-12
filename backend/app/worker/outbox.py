import json
import logging
import time
import asyncio
from datetime import datetime, timezone
from urllib.request import Request, urlopen

from sqlalchemy import select

from app.core.cache import get_cache
from app.core.config import get_settings
from app.core.db import SessionLocal
from app.models import Outbox

logger = logging.getLogger("typeform_clone.outbox")
RETRY_LIMIT = 5


def notify_frontend(slug: str) -> None:
    settings = get_settings()
    if not settings.revalidation_secret:
        raise RuntimeError("REVALIDATION_SECRET is required to process publish events")
    request = Request(
        settings.frontend_revalidate_url,
        data=json.dumps({"slug": slug}).encode(),
        headers={"Content-Type": "application/json", "Authorization": f"Bearer {settings.revalidation_secret}"},
        method="POST",
    )
    with urlopen(request, timeout=10) as response:
        if response.status < 200 or response.status >= 300:
            raise RuntimeError(f"Frontend revalidation returned HTTP {response.status}")


def process_one() -> tuple[bool, int]:
    with SessionLocal() as session:
        event = session.scalar(select(Outbox).where(Outbox.status == "pending").order_by(Outbox.id).limit(1))
        if event is None:
            return False, 0
        event_id = event.id
        attempt = event.attempts + 1
        try:
            if event.type in {"form.published", "form.unpublished"}:
                payload = json.loads(event.payload)
                slug = payload.get("slug")
                if not isinstance(slug, str) or not slug:
                    raise ValueError("Publish event has no slug")
                if not get_cache().delete(f"form:{slug}"):
                    raise RuntimeError("Could not invalidate the cached published form")
                notify_frontend(slug)
            elif event.type == "response.submitted":
                payload = json.loads(event.payload)
                form_id = payload.get("form_id")
                if isinstance(form_id, int):
                    if not get_cache().delete(f"stats:{form_id}"):
                        raise RuntimeError("Could not invalidate cached response statistics")
            event.status = "done"
            event.processed_at = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
            event.attempts = attempt
            session.commit()
            logger.info("Processed outbox event id=%s type=%s", event_id, event.type)
            return True, 0
        except Exception:
            event.attempts = attempt
            event.status = "failed" if attempt >= RETRY_LIMIT else "pending"
            if event.status == "failed":
                event.processed_at = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
            session.commit()
            logger.exception("Outbox event failed id=%s attempt=%s", event_id, attempt)
            return True, attempt


def run() -> None:
    logging.basicConfig(level=logging.INFO)
    while True:
        processed, attempt = process_one()
        if not processed:
            time.sleep(1)
        elif attempt:
            time.sleep(min(2 ** (attempt - 1), 8))


async def run_async() -> None:
    while True:
        processed, attempt = await asyncio.to_thread(process_one)
        if not processed:
            await asyncio.sleep(10)
        elif attempt:
            await asyncio.sleep(min(2 ** (attempt - 1), 8))
        else:
            await asyncio.sleep(2)


if __name__ == "__main__":
    run()
