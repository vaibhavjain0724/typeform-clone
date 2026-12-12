from fastapi import Depends
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.db import get_session
from app.core.errors import AppError
from app.repositories.forms import FormRepository

_CREATOR_ID_CACHE: dict[tuple[str, str], int] = {}


def get_current_creator(session: Session = Depends(get_session)):
    settings = get_settings()
    cache_key = (str(session.get_bind().url), settings.default_creator_email)
    creator_id = _CREATOR_ID_CACHE.get(cache_key)
    if creator_id is not None:
        return creator_id

    creator = FormRepository(session).creator_by_email(settings.default_creator_email)
    if creator is None:
        raise AppError("creator_not_seeded", 503, "Default creator is not set up; run the seed command")
    creator_id = creator.id
    # End the read transaction so each service can own its write transaction.
    session.commit()
    _CREATOR_ID_CACHE[cache_key] = creator_id
    return creator_id

