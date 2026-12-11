from fastapi import Depends
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.db import get_session
from app.core.errors import AppError
from app.repositories.forms import FormRepository


def get_current_creator(session: Session = Depends(get_session)):
    settings = get_settings()
    creator = FormRepository(session).creator_by_email(settings.default_creator_email)
    if creator is None:
        raise AppError("creator_not_seeded", 503, "Default creator is not set up; run the seed command")
    creator_id = creator.id
    # End the read transaction so each service can own its write transaction.
    session.commit()
    return creator_id

