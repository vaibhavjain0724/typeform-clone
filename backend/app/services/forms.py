import base64
import json
from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models import Creator, Form, Question
from app.repositories.forms import FormRepository
from app.repositories.questions import QuestionRepository
from app.schemas.forms import FormCreate, FormDetail, FormSummary, FormUpdate, QuestionRead

VALID_SORTS = {"updated", "created", "responses"}


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def parse_timestamp(value: str) -> datetime:
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    return parsed.replace(tzinfo=timezone.utc) if parsed.tzinfo is None else parsed.astimezone(timezone.utc)


def encode_cursor(offset: int) -> str:
    return base64.urlsafe_b64encode(str(offset).encode()).decode().rstrip("=")


def decode_cursor(cursor: str | None) -> int:
    if not cursor:
        return 0
    try:
        value = int(base64.urlsafe_b64decode(cursor + "=" * (-len(cursor) % 4)).decode())
        if value < 0:
            raise ValueError
        return value
    except (ValueError, UnicodeDecodeError):
        raise AppError("validation_failed", 422, "Invalid pagination cursor")


def form_summary(form: Form) -> FormSummary:
    return FormSummary(id=form.id, title=form.title, status=form.status, slug=form.slug,
                       response_count=form.response_count, created_at=form.created_at, updated_at=form.updated_at)


def question_read(question: Question) -> QuestionRead:
    return QuestionRead(id=question.id, form_id=question.form_id, position=question.position, type=question.type,
                        title=question.title, description=question.description, required=bool(question.required),
                        config=json.loads(question.config))


def get_creator(session: Session, email: str) -> Creator:
    creator = FormRepository(session).creator_by_email(email)
    if creator is None:
        raise AppError("creator_not_seeded", 503, "Default creator is not set up; run the seed command")
    return creator


def get_owned_form(session: Session, form_id: int, creator_id: int) -> Form:
    form = FormRepository(session).get_owned(form_id, creator_id)
    if form is None:
        raise AppError("not_found", 404, "Form not found")
    return form


class FormService:
    def __init__(self, session: Session):
        self.session = session
        self.forms = FormRepository(session)

    def list(self, creator_id: int, q: str | None, sort: str, cursor: str | None, limit: int) -> dict:
        if sort not in VALID_SORTS:
            raise AppError("validation_failed", 422, "sort must be updated, created, or responses")
        offset = decode_cursor(cursor)
        rows = self.forms.list_owned(creator_id, q, sort, offset, limit)
        has_more = len(rows) > limit
        rows = rows[:limit]
        return {"items": [form_summary(row) for row in rows],
                "next_cursor": encode_cursor(offset + limit) if has_more else None}

    def create(self, creator_id: int, body: FormCreate) -> FormSummary:
        with self.session.begin():
            form = Form(creator_id=creator_id, title=body.title, settings=json.dumps(body.settings, separators=(",", ":")),
                        updated_at=utc_now())
            self.session.add(form)
            self.session.flush()
            result = form_summary(form)
        return result

    def get(self, form_id: int, creator_id: int) -> FormDetail:
        form = get_owned_form(self.session, form_id, creator_id)
        questions = self.forms.questions(form.id)
        latest = self.forms.latest_version(form.id)
        has_changes = bool(latest and parse_timestamp(form.updated_at) > parse_timestamp(latest.published_at))
        return FormDetail(**form_summary(form).model_dump(), settings=json.loads(form.settings),
                          questions=[question_read(question) for question in questions],
                          has_unpublished_changes=has_changes)

    def update(self, form_id: int, creator_id: int, body: FormUpdate) -> FormDetail:
        with self.session.begin():
            form = get_owned_form(self.session, form_id, creator_id)
            changes = body.model_dump(exclude_unset=True)
            if "title" in changes and changes["title"] is not None:
                form.title = changes["title"]
            if "settings" in changes:
                if changes["settings"] is None:
                    raise AppError("validation_failed", 422, "settings must be an object")
                form.settings = json.dumps(changes["settings"], separators=(",", ":"))
            if changes:
                form.updated_at = utc_now()
            self.session.flush()
            result = self.get(form_id, creator_id)
        return result

    def delete(self, form_id: int, creator_id: int) -> None:
        with self.session.begin():
            form = get_owned_form(self.session, form_id, creator_id)
            self.session.delete(form)

    def duplicate(self, form_id: int, creator_id: int) -> FormDetail:
        with self.session.begin():
            source = get_owned_form(self.session, form_id, creator_id)
            if len(source.title) + 7 > 200:
                title = source.title[:193] + " (copy)"
            else:
                title = source.title + " (copy)"
            duplicate = Form(creator_id=creator_id, title=title, status="draft", slug=None,
                             settings=source.settings, response_count=0, updated_at=utc_now())
            self.session.add(duplicate)
            self.session.flush()
            for question in self.forms.questions(source.id):
                self.session.add(Question(form_id=duplicate.id, position=question.position, type=question.type,
                                          title=question.title, description=question.description,
                                          required=question.required, config=question.config))
            self.session.flush()
            duplicate_id = duplicate.id
        return self.get(duplicate_id, creator_id)

