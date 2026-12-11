from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Creator, Form, FormVersion, Question, Response


class FormRepository:
    def __init__(self, session: Session):
        self.session = session

    def get_owned(self, form_id: int, creator_id: int) -> Form | None:
        return self.session.scalar(select(Form).where(Form.id == form_id, Form.creator_id == creator_id))

    def list_owned(self, creator_id: int, q: str | None, sort: str, offset: int, limit: int) -> list[Form]:
        stmt = select(Form).where(Form.creator_id == creator_id)
        if q:
            stmt = stmt.where(Form.title.ilike(f"%{q}%"))
        if sort == "created":
            stmt = stmt.order_by(Form.created_at.desc(), Form.id.desc())
        elif sort == "responses":
            stmt = stmt.order_by(Form.response_count.desc(), Form.id.desc())
        else:
            stmt = stmt.order_by(Form.updated_at.desc(), Form.id.desc())
        return list(self.session.scalars(stmt.offset(offset).limit(limit + 1)))

    def questions(self, form_id: int) -> list[Question]:
        stmt = select(Question).where(Question.form_id == form_id, Question.is_deleted == 0).order_by(Question.position, Question.id)
        return list(self.session.scalars(stmt))

    def latest_version(self, form_id: int) -> FormVersion | None:
        stmt = select(FormVersion).where(FormVersion.form_id == form_id).order_by(FormVersion.version_number.desc()).limit(1)
        return self.session.scalar(stmt)

    def creator_by_email(self, email: str) -> Creator | None:
        return self.session.scalar(select(Creator).where(Creator.email == email))

    def response_count(self, form_id: int) -> int:
        return int(self.session.scalar(select(func.count()).select_from(Response).where(
            Response.form_id == form_id, Response.status == "completed")) or 0)

