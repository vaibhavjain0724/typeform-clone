from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Question


class QuestionRepository:
    def __init__(self, session: Session):
        self.session = session

    def get_live(self, form_id: int, question_id: int) -> Question | None:
        return self.session.scalar(select(Question).where(Question.form_id == form_id,
                                                           Question.id == question_id,
                                                           Question.is_deleted == 0))

    def get_any(self, form_id: int, question_id: int) -> Question | None:
        return self.session.scalar(select(Question).where(Question.form_id == form_id, Question.id == question_id))

    def list_live(self, form_id: int) -> list[Question]:
        stmt = select(Question).where(Question.form_id == form_id, Question.is_deleted == 0).order_by(Question.position, Question.id)
        return list(self.session.scalars(stmt))

    def next_position(self, form_id: int) -> int:
        position = self.session.scalar(select(func.max(Question.position)).where(
            Question.form_id == form_id, Question.is_deleted == 0))
        return 0 if position is None else int(position) + 1

