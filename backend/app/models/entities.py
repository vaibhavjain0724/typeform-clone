from sqlalchemy import CheckConstraint, ForeignKey, Index, Integer, Text, UniqueConstraint, text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class Creator(Base):
    __tablename__ = "creators"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    email: Mapped[str] = mapped_column(Text, unique=True, nullable=False)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("datetime('now')"))


class Form(Base):
    __tablename__ = "forms"
    __table_args__ = (
        CheckConstraint("status IN ('draft', 'published')", name="ck_forms_status"),
        CheckConstraint("json_valid(settings)", name="ck_forms_settings_json"),
        CheckConstraint("status = 'draft' OR slug IS NOT NULL", name="ck_forms_published_slug"),
        Index("idx_forms_creator_updated", "creator_id", text("updated_at DESC")),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    creator_id: Mapped[int] = mapped_column(ForeignKey("creators.id", ondelete="CASCADE"), nullable=False)
    title: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("'Untitled form'"))
    status: Mapped[str] = mapped_column(Text, nullable=False, server_default="draft")
    slug: Mapped[str | None] = mapped_column(Text, unique=True)
    settings: Mapped[str] = mapped_column(Text, nullable=False, server_default="{}")
    response_count: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    created_at: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("datetime('now')"))
    updated_at: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("datetime('now')"))


class Question(Base):
    __tablename__ = "questions"
    __table_args__ = (
        CheckConstraint("type IN ('short_text','long_text','multiple_choice','dropdown','email','number','yes_no','rating')", name="ck_questions_type"),
        CheckConstraint("required IN (0, 1)", name="ck_questions_required"),
        CheckConstraint("is_deleted IN (0, 1)", name="ck_questions_deleted"),
        CheckConstraint("json_valid(config)", name="ck_questions_config_json"),
        Index("idx_questions_form_pos", "form_id", "position", sqlite_where=text("is_deleted = 0")),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    form_id: Mapped[int] = mapped_column(ForeignKey("forms.id", ondelete="CASCADE"), nullable=False)
    position: Mapped[int] = mapped_column(Integer, nullable=False)
    type: Mapped[str] = mapped_column(Text, nullable=False)
    title: Mapped[str] = mapped_column(Text, nullable=False, server_default="")
    description: Mapped[str | None] = mapped_column(Text)
    required: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    config: Mapped[str] = mapped_column(Text, nullable=False, server_default="{}")
    is_deleted: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    created_at: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("datetime('now')"))


class FormVersion(Base):
    __tablename__ = "form_versions"
    __table_args__ = (UniqueConstraint("form_id", "version_number", name="uq_form_versions_number"),
                      CheckConstraint("json_valid(snapshot)", name="ck_form_versions_snapshot_json"))

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    form_id: Mapped[int] = mapped_column(ForeignKey("forms.id", ondelete="CASCADE"), nullable=False)
    version_number: Mapped[int] = mapped_column(Integer, nullable=False)
    snapshot: Mapped[str] = mapped_column(Text, nullable=False)
    published_at: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("datetime('now')"))


class Response(Base):
    __tablename__ = "responses"
    __table_args__ = (
        CheckConstraint("status IN ('in_progress', 'completed')", name="ck_responses_status"),
        CheckConstraint("status = 'in_progress' OR completed_at IS NOT NULL", name="ck_responses_completed_at"),
        Index("idx_responses_form_status", "form_id", "status", text("completed_at DESC")),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    form_id: Mapped[int] = mapped_column(ForeignKey("forms.id", ondelete="CASCADE"), nullable=False)
    version_id: Mapped[int] = mapped_column(ForeignKey("form_versions.id"), nullable=False)
    idempotency_key: Mapped[str] = mapped_column(Text, unique=True, nullable=False)
    status: Mapped[str] = mapped_column(Text, nullable=False, server_default="completed")
    started_at: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("datetime('now')"))
    completed_at: Mapped[str | None] = mapped_column(Text)


class Answer(Base):
    __tablename__ = "answers"
    __table_args__ = (UniqueConstraint("response_id", "question_id", name="uq_answers_response_question"),
                      CheckConstraint("json_valid(value)", name="ck_answers_value_json"),
                      Index("idx_answers_question", "question_id", text("id DESC")))

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    response_id: Mapped[int] = mapped_column(ForeignKey("responses.id", ondelete="CASCADE"), nullable=False)
    question_id: Mapped[int] = mapped_column(ForeignKey("questions.id", ondelete="CASCADE"), nullable=False)
    value: Mapped[str] = mapped_column(Text, nullable=False)


class AnswerCounter(Base):
    __tablename__ = "answer_counters"
    __table_args__ = {"sqlite_with_rowid": False}

    question_id: Mapped[int] = mapped_column(ForeignKey("questions.id", ondelete="CASCADE"), primary_key=True)
    bucket: Mapped[str] = mapped_column(Text, primary_key=True)
    count: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")


class Outbox(Base):
    __tablename__ = "outbox"
    __table_args__ = (CheckConstraint("json_valid(payload)", name="ck_outbox_payload_json"),
                      CheckConstraint("status IN ('pending', 'done', 'failed')", name="ck_outbox_status"),
                      Index("idx_outbox_pending", "id", sqlite_where=text("status = 'pending'")))

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    type: Mapped[str] = mapped_column(Text, nullable=False)
    payload: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(Text, nullable=False, server_default="pending")
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    created_at: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("datetime('now')"))
    processed_at: Mapped[str | None] = mapped_column(Text)

