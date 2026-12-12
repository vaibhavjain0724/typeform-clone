import json
import secrets

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.cache import get_cache
from app.core.config import get_settings
from app.core.errors import AppError
from app.models import Form, FormVersion, Outbox
from app.repositories.forms import FormRepository
from app.services.forms import get_owned_form, utc_now


class PublishingService:
    def __init__(self, session: Session):
        self.session = session
        self.forms = FormRepository(session)

    def publish(self, form_id: int, creator_id: int) -> dict:
        with self.session.begin():
            form = get_owned_form(self.session, form_id, creator_id)
            questions = self.forms.questions(form.id)
            if not questions:
                raise AppError("empty_form", 422, "Add at least one question")
            number = int(self.session.scalar(select(func.max(FormVersion.version_number)).where(
                FormVersion.form_id == form.id)) or 0) + 1
            snapshot = {
                "form_id": form.id,
                "version": number,
                "title": form.title,
                "settings": json.loads(form.settings),
                "questions": [{
                    "id": q.id,
                    "type": q.type,
                    "title": q.title,
                    "description": q.description,
                    "required": bool(q.required),
                    "config": json.loads(q.config),
                } for q in questions],
            }
            version = FormVersion(form_id=form.id, version_number=number,
                                  snapshot=json.dumps(snapshot, separators=(",", ":")))
            self.session.add(version)
            if form.slug is None:
                form.slug = secrets.token_urlsafe(9)
            form.status = "published"
            form.updated_at = utc_now()
            self.session.add(Outbox(type="form.published", payload=json.dumps({"form_id": form.id, "slug": form.slug})))
            slug = form.slug
        get_cache().delete(f"form:{slug}")
        return {"form_id": form_id, "status": "published", "slug": slug,
                "public_url": f"{get_settings().public_base_url.rstrip('/')}/f/{slug}", "version": number}

    def unpublish(self, form_id: int, creator_id: int) -> None:
        with self.session.begin():
            form = get_owned_form(self.session, form_id, creator_id)
            if form.status != "published":
                raise AppError("conflict", 409, "Form is already unpublished")
            form.status = "draft"
            form.updated_at = utc_now()
            self.session.add(Outbox(type="form.unpublished", payload=json.dumps({"form_id": form.id, "slug": form.slug})))
            slug = form.slug
        if slug:
            get_cache().delete(f"form:{slug}")

