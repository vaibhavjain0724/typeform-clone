import json
import secrets

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models import Form, Question
from app.repositories.forms import FormRepository
from app.repositories.questions import QuestionRepository
from app.schemas.forms import QuestionCreate, QuestionOrder, QuestionRead, QuestionUpdate
from app.services.forms import get_owned_form, question_read, utc_now

MAX_QUESTIONS = 100
MAX_CHOICES = 50
QUESTION_TITLES = {
    "short_text": "Type your question",
    "long_text": "Type your question",
    "multiple_choice": "Choose one",
    "dropdown": "Select an option",
    "email": "What is your email address?",
    "number": "Enter a number",
    "yes_no": "Yes or no?",
    "rating": "Rate your experience",
}


def default_config(kind: str) -> dict:
    if kind == "rating":
        return {"scale": 5}
    if kind == "number":
        return {}
    if kind == "multiple_choice":
        return {"choices": [{"id": secrets.token_urlsafe(6), "label": "Option 1"},
                            {"id": secrets.token_urlsafe(6), "label": "Option 2"}],
                "multiple": False, "allowOther": False}
    if kind == "dropdown":
        return {"choices": [{"id": secrets.token_urlsafe(6), "label": "Option 1"},
                            {"id": secrets.token_urlsafe(6), "label": "Option 2"}]}
    return {}


def validate_config(kind: str, config: dict) -> dict:
    config = dict(config)
    allowed = {
        "short_text": {"maxLength"}, "long_text": {"maxLength"}, "email": set(), "yes_no": set(),
        "number": {"min", "max"}, "rating": {"scale"},
        "multiple_choice": {"choices", "multiple", "allowOther"}, "dropdown": {"choices"},
    }[kind]
    unknown = set(config) - allowed
    if unknown:
        raise AppError("validation_failed", 422, f"Unsupported config fields: {', '.join(sorted(unknown))}")
    if kind in {"short_text", "long_text"} and "maxLength" in config:
        maximum = 500 if kind == "short_text" else 5000
        if not isinstance(config["maxLength"], int) or isinstance(config["maxLength"], bool) or not 1 <= config["maxLength"] <= maximum:
            raise AppError("validation_failed", 422, f"maxLength must be between 1 and {maximum}")
    if kind == "number":
        for bound in ("min", "max"):
            value = config.get(bound)
            if value is not None and (not isinstance(value, (int, float)) or isinstance(value, bool)):
                raise AppError("validation_failed", 422, f"{bound} must be a number")
        if config.get("min") is not None and config.get("max") is not None and config["min"] > config["max"]:
            raise AppError("validation_failed", 422, "min cannot be greater than max")
    if kind == "rating":
        scale = config.get("scale", 5)
        if not isinstance(scale, int) or isinstance(scale, bool) or not 3 <= scale <= 10:
            raise AppError("validation_failed", 422, "scale must be an integer from 3 to 10")
        config["scale"] = scale
    if kind in {"multiple_choice", "dropdown"}:
        choices = config.get("choices")
        if not isinstance(choices, list) or not 1 <= len(choices) <= MAX_CHOICES:
            raise AppError("validation_failed", 422, f"choices must contain between 1 and {MAX_CHOICES} options")
        ids: set[str] = set()
        for choice in choices:
            if not isinstance(choice, dict) or set(choice) - {"id", "label"}:
                raise AppError("validation_failed", 422, "Each choice must contain only id and label")
            choice_id, label = choice.get("id"), choice.get("label")
            if not isinstance(choice_id, str) or not 1 <= len(choice_id) <= 64 or choice_id in ids:
                raise AppError("validation_failed", 422, "Choice IDs must be unique non-empty strings")
            if not isinstance(label, str) or not label.strip() or len(label) > 200:
                raise AppError("validation_failed", 422, "Choice labels must contain 1 to 200 characters")
            ids.add(choice_id)
            choice["label"] = label.strip()
        if kind == "multiple_choice":
            for flag in ("multiple", "allowOther"):
                if flag in config and not isinstance(config[flag], bool):
                    raise AppError("validation_failed", 422, f"{flag} must be a boolean")
            config.setdefault("multiple", False)
            config.setdefault("allowOther", False)
    return config


class QuestionService:
    def __init__(self, session: Session):
        self.session = session
        self.forms = FormRepository(session)
        self.questions = QuestionRepository(session)

    def add(self, form_id: int, creator_id: int, body: QuestionCreate) -> QuestionRead:
        with self.session.begin():
            form = get_owned_form(self.session, form_id, creator_id)
            if len(self.questions.list_live(form.id)) >= MAX_QUESTIONS:
                raise AppError("validation_failed", 422, f"A form can have at most {MAX_QUESTIONS} questions")
            config = validate_config(body.type, default_config(body.type))
            question = Question(form_id=form.id, position=self.questions.next_position(form.id), type=body.type,
                                title=QUESTION_TITLES[body.type], required=0,
                                config=json.dumps(config, separators=(",", ":")))
            self.session.add(question)
            form.updated_at = utc_now()
            self.session.flush()
            result = question_read(question)
        return result

    def update(self, form_id: int, question_id: int, creator_id: int, body: QuestionUpdate) -> QuestionRead:
        with self.session.begin():
            form = get_owned_form(self.session, form_id, creator_id)
            question = self.questions.get_live(form.id, question_id)
            if question is None:
                raise AppError("not_found", 404, "Question not found")
            values = body.model_dump(exclude_unset=True)
            if "title" in values and values["title"] is not None:
                question.title = values["title"]
            if "description" in values:
                question.description = values["description"]
            if "required" in values:
                if values["required"] is None:
                    raise AppError("validation_failed", 422, "required must be a boolean")
                question.required = int(values["required"])
            if "config" in values:
                if values["config"] is None:
                    raise AppError("validation_failed", 422, "config must be an object")
                config = validate_config(question.type, values["config"])
                question.config = json.dumps(config, separators=(",", ":"))
            if values:
                form.updated_at = utc_now()
            self.session.flush()
            result = question_read(question)
        return result

    def delete(self, form_id: int, question_id: int, creator_id: int) -> None:
        with self.session.begin():
            row = self.session.execute(
                select(Form, Question)
                .join(Question, Question.form_id == Form.id)
                .where(Form.id == form_id, Form.creator_id == creator_id,
                       Question.id == question_id, Question.is_deleted == 0)
            ).first()
            if row is None:
                form = self.forms.get_owned(form_id, creator_id)
                if form is None:
                    raise AppError("not_found", 404, "Form not found")
                raise AppError("not_found", 404, "Question not found")
            form, question = row
            question.is_deleted = 1
            form.updated_at = utc_now()

    def restore(self, form_id: int, question_id: int, creator_id: int) -> QuestionRead:
        with self.session.begin():
            form = get_owned_form(self.session, form_id, creator_id)
            question = self.questions.get_any(form.id, question_id)
            if question is None:
                raise AppError("not_found", 404, "Question not found")
            if not question.is_deleted:
                raise AppError("conflict", 409, "Question is already active")
            if len(self.questions.list_live(form.id)) >= MAX_QUESTIONS:
                raise AppError("validation_failed", 422, f"A form can have at most {MAX_QUESTIONS} questions")
            question.position = self.questions.next_position(form.id)
            question.is_deleted = 0
            form.updated_at = utc_now()
            self.session.flush()
            result = question_read(question)
        return result

    def duplicate(self, form_id: int, question_id: int, creator_id: int) -> QuestionRead:
        with self.session.begin():
            form = get_owned_form(self.session, form_id, creator_id)
            source = self.questions.get_live(form.id, question_id)
            if source is None:
                raise AppError("not_found", 404, "Question not found")
            live = self.questions.list_live(form.id)
            if len(live) >= MAX_QUESTIONS:
                raise AppError("validation_failed", 422, f"A form can have at most {MAX_QUESTIONS} questions")
            duplicate = Question(form_id=form.id, position=source.position + 1, type=source.type,
                                 title=(source.title[:191] + " (copy)"), description=source.description,
                                 required=source.required, config=source.config)
            self.session.add(duplicate)
            for question in reversed(live):
                if question.position > source.position:
                    question.position += 1
            form.updated_at = utc_now()
            self.session.flush()
            result = question_read(duplicate)
        return result

    def reorder(self, form_id: int, creator_id: int, body: QuestionOrder) -> list[QuestionRead]:
        with self.session.begin():
            form = get_owned_form(self.session, form_id, creator_id)
            questions = self.questions.list_live(form.id)
            current_ids = {question.id for question in questions}
            if set(body.question_ids) != current_ids:
                raise AppError("validation_failed", 422, "question_ids must contain every active question exactly once")
            by_id = {question.id: question for question in questions}
            for position, question_id in enumerate(body.question_ids):
                by_id[question_id].position = position
            form.updated_at = utc_now()
            self.session.flush()
            result = [question_read(by_id[question_id]) for question_id in body.question_ids]
        return result

