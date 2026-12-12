import json
import math
import re
from datetime import datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.cache import encode, get_cache
from app.core.errors import AppError
from app.core.timestamps import iso_utc
from app.models import Answer, AnswerCounter, Form, FormVersion, Outbox, Question, Response
from app.schemas.responses import (ResponseDetail, ResponsePage, ResponseProgressBody,
                                   ResponseProgressResult, ResponseRow, ResponseStartBody,
                                   ResponseStartResult, SubmitBody, SubmitResult)
from app.services.forms import decode_cursor, encode_cursor


def is_empty(value) -> bool:
    return value is None or value == "" or value == []


def validate_answer(question: dict, value):
    kind = question["type"]
    config = question.get("config", {})
    if kind in {"short_text", "long_text", "email"}:
        if not isinstance(value, str):
            raise ValueError("Enter text")
        limit = 500 if kind == "short_text" else 5000 if kind == "long_text" else 254
        if len(value) > limit:
            raise ValueError(f"Answer must be no more than {limit} characters")
        if kind == "email" and not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", value):
            raise ValueError("Enter a valid email address")
        return value.strip()
    if kind == "number":
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
            raise ValueError("Enter a valid number")
        if config.get("min") is not None and value < config["min"]:
            raise ValueError(f"Enter a number greater than or equal to {config['min']}")
        if config.get("max") is not None and value > config["max"]:
            raise ValueError(f"Enter a number less than or equal to {config['max']}")
        return value
    if kind == "yes_no":
        if not isinstance(value, bool):
            raise ValueError("Choose yes or no")
        return value
    if kind == "rating":
        scale = config.get("scale", 5)
        if not isinstance(value, int) or isinstance(value, bool) or not 1 <= value <= scale:
            raise ValueError(f"Choose a rating from 1 to {scale}")
        return value
    if kind in {"multiple_choice", "dropdown"}:
        choices = {item["id"] for item in config.get("choices", [])}
        if kind == "dropdown":
            if not isinstance(value, str) or value not in choices:
                raise ValueError("Choose one of the available options")
            return value
        if isinstance(value, dict) and set(value) == {"other"} and config.get("allowOther"):
            if not isinstance(value["other"], str) or not value["other"].strip():
                raise ValueError("Enter your answer")
            return {"other": value["other"].strip()}
        if config.get("multiple"):
            if not isinstance(value, list) or len(set(value)) != len(value) or any(item not in choices for item in value):
                raise ValueError("Choose from the available options")
            return value
        if not isinstance(value, str) or value not in choices:
            raise ValueError("Choose one of the available options")
        return value
    raise ValueError("Unsupported question type")


class PublicFormService:
    def __init__(self, session: Session):
        self.session = session

    def get_by_slug(self, slug: str) -> dict:
        cached = get_cache().get(f"form:{slug}")
        if cached:
            try:
                return json.loads(cached)
            except (TypeError, json.JSONDecodeError):
                pass
        form = self.session.scalar(select(Form).where(Form.slug == slug, Form.status == "published"))
        if form is None:
            raise AppError("form_unavailable", 404, "This form is not available")
        version = self.session.scalar(select(FormVersion).where(FormVersion.form_id == form.id)
                                      .order_by(FormVersion.version_number.desc()).limit(1))
        if version is None:
            raise AppError("form_unavailable", 404, "This form is not available")
        result = {"version": version.version_number, "snapshot": json.loads(version.snapshot)}
        get_cache().set(f"form:{slug}", encode(result), 3600)
        return result


class ResponseService:
    def __init__(self, session: Session):
        self.session = session

    def start(self, slug: str, body: ResponseStartBody) -> tuple[ResponseStartResult, bool]:
        form = self.session.scalar(select(Form).where(Form.slug == slug, Form.status == "published"))
        if form is None:
            raise AppError("form_unavailable", 404, "This form is not available")
        version = self.session.scalar(select(FormVersion).where(FormVersion.form_id == form.id,
                                      FormVersion.version_number == body.version))
        if version is None:
            raise AppError("form_unavailable", 404, "The submitted form version is not available")
        existing = self.session.scalar(select(Response).where(Response.idempotency_key == body.idempotency_key))
        if existing:
            if existing.form_id != form.id:
                raise AppError("conflict", 409, "Idempotency key is in use by another form")
            if existing.version_id != version.id:
                raise AppError("conflict", 409, "Idempotency key is in use by another form version")
            return ResponseStartResult(response_id=existing.id, started_at=iso_utc(existing.started_at)), False

        started_at = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
        self.session.commit()
        try:
            with self.session.begin():
                existing = self.session.scalar(select(Response).where(Response.idempotency_key == body.idempotency_key))
                if existing:
                    if existing.form_id != form.id or existing.version_id != version.id:
                        raise AppError("conflict", 409, "Idempotency key is in use by another form")
                    result = ResponseStartResult(response_id=existing.id, started_at=iso_utc(existing.started_at))
                    created = False
                else:
                    response = Response(form_id=form.id, version_id=version.id,
                                        idempotency_key=body.idempotency_key, status="in_progress",
                                        started_at=started_at)
                    self.session.add(response)
                    self.session.flush()
                    result = ResponseStartResult(response_id=response.id, started_at=started_at)
                    created = True
        except IntegrityError:
            self.session.rollback()
            existing = self.session.scalar(select(Response).where(Response.idempotency_key == body.idempotency_key))
            if existing is None:
                raise
            if existing.form_id != form.id or existing.version_id != version.id:
                raise AppError("conflict", 409, "Idempotency key is in use by another form")
            result = ResponseStartResult(response_id=existing.id, started_at=iso_utc(existing.started_at))
            created = False
        if created:
            get_cache().delete(f"stats:{form.id}")
        return result, created

    def save_progress(self, slug: str, body: ResponseProgressBody) -> ResponseProgressResult:
        form = self.session.scalar(select(Form).where(Form.slug == slug, Form.status == "published"))
        if form is None:
            raise AppError("form_unavailable", 404, "This form is not available")
        version = self.session.scalar(select(FormVersion).where(FormVersion.form_id == form.id,
                                      FormVersion.version_number == body.version))
        if version is None:
            raise AppError("form_unavailable", 404, "The submitted form version is not available")
        response = self.session.scalar(select(Response).where(Response.idempotency_key == body.idempotency_key))
        if response is None or response.form_id != form.id:
            raise AppError("response_not_started", 409, "Start this response before saving progress")
        if response.version_id != version.id:
            raise AppError("conflict", 409, "Response belongs to another form version")
        if response.status != "in_progress":
            raise AppError("response_completed", 409, "This response has already been completed")

        snapshot = json.loads(version.snapshot)
        questions = {str(item["id"]): item for item in snapshot["questions"]}
        unknown = set(body.answers) - set(questions)
        if unknown:
            raise AppError("unknown_question", 422, "Answers include a question not in this form version")
        clean: dict[str, object] = {}
        errors: dict[str, str] = {}
        for question_id, raw in body.answers.items():
            if is_empty(raw):
                continue
            try:
                clean[question_id] = validate_answer(questions[question_id], raw)
            except ValueError as exc:
                errors[question_id] = str(exc)
        if errors:
            raise AppError("validation_failed", 422, "Some answers are invalid", errors)

        self.session.commit()
        with self.session.begin():
            response = self.session.scalar(select(Response).where(Response.idempotency_key == body.idempotency_key))
            if response is None or response.form_id != form.id or response.version_id != version.id:
                raise AppError("response_not_started", 409, "Start this response before saving progress")
            if response.status != "in_progress":
                raise AppError("response_completed", 409, "This response has already been completed")
            existing_answers = {str(answer.question_id): answer for answer in self.session.scalars(
                select(Answer).where(Answer.response_id == response.id))}
            for question_id, answer in existing_answers.items():
                if question_id not in clean:
                    self.session.delete(answer)
            for question_id, value in clean.items():
                answer = existing_answers.get(question_id)
                encoded = json.dumps(value, separators=(",", ":"))
                if answer:
                    answer.value = encoded
                else:
                    self.session.add(Answer(response_id=response.id, question_id=int(question_id), value=encoded))
            self.session.flush()
            result = ResponseProgressResult(response_id=response.id, saved_answers=len(clean))
        return result

    def submit(self, slug: str, body: SubmitBody) -> tuple[SubmitResult | None, bool]:
        form = self.session.scalar(select(Form).where(Form.slug == slug, Form.status == "published"))
        if form is None:
            raise AppError("form_unavailable", 404, "This form is not available")
        if body.website:
            return None, True
        version = self.session.scalar(select(FormVersion).where(FormVersion.form_id == form.id,
                                      FormVersion.version_number == body.version))
        if version is None:
            raise AppError("form_unavailable", 404, "The submitted form version is not available")
        existing = self.session.scalar(select(Response).where(Response.idempotency_key == body.idempotency_key))
        if existing:
            if existing.form_id != form.id:
                raise AppError("conflict", 409, "Idempotency key is in use by another form")
            if existing.status == "completed":
                return SubmitResult(response_id=existing.id, completed_at=iso_utc(existing.completed_at) or ""), False

        snapshot = json.loads(version.snapshot)
        questions = {str(item["id"]): item for item in snapshot["questions"]}
        unknown = set(body.answers) - set(questions)
        if unknown:
            raise AppError("unknown_question", 422, "Answers include a question not in this form version")
        clean: dict[str, object] = {}
        errors: dict[str, str] = {}
        for qid, question in questions.items():
            raw = body.answers.get(qid)
            if is_empty(raw):
                if question.get("required"):
                    errors[qid] = "This field is required"
                continue
            try:
                clean[qid] = validate_answer(question, raw)
            except ValueError as exc:
                errors[qid] = str(exc)
        if errors:
            raise AppError("validation_failed", 422, "Some answers are invalid", errors)

        completed_at = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
        # Validation reads use the request's implicit SQLAlchemy transaction; close it
        # before opening the single write transaction for the response and counters.
        self.session.commit()
        with self.session.begin():
            response = self.session.scalar(select(Response).where(Response.idempotency_key == body.idempotency_key))
            if response and response.status == "completed":
                return SubmitResult(response_id=response.id, completed_at=iso_utc(response.completed_at) or ""), False
            if response and response.form_id != form.id:
                raise AppError("conflict", 409, "Idempotency key is in use by another form")
            if response:
                response.version_id = version.id
                response.status = "completed"
                response.completed_at = completed_at
            else:
                response = Response(form_id=form.id, version_id=version.id, idempotency_key=body.idempotency_key,
                                    status="completed", started_at=completed_at, completed_at=completed_at)
                self.session.add(response)
                self.session.flush()
            existing_answers = {str(answer.question_id): answer for answer in self.session.scalars(
                select(Answer).where(Answer.response_id == response.id))}
            for qid, answer in existing_answers.items():
                if qid not in clean:
                    self.session.delete(answer)
            for qid, value in clean.items():
                question_id = int(qid)
                encoded = json.dumps(value, separators=(",", ":"))
                answer = existing_answers.get(qid)
                if answer:
                    answer.value = encoded
                else:
                    self.session.add(Answer(response_id=response.id, question_id=question_id, value=encoded))
                counters = [(question_id, "_answered")]
                question = questions[qid]
                if question["type"] == "multiple_choice":
                    bucket_values = value if isinstance(value, list) else [value]
                    counters += [(question_id, item if isinstance(item, str) else "other") for item in bucket_values]
                elif question["type"] in {"dropdown", "rating"}:
                    counters.append((question_id, str(value)))
                elif question["type"] == "yes_no":
                    counters.append((question_id, "yes" if value else "no"))
                for counter_question, bucket in counters:
                    counter = self.session.get(AnswerCounter, (counter_question, bucket))
                    if counter is None:
                        self.session.add(AnswerCounter(question_id=counter_question, bucket=bucket, count=1))
                    else:
                        counter.count += 1
            form.response_count += 1
            self.session.add(Outbox(type="response.submitted", payload=json.dumps({"form_id": form.id})))
            self.session.flush()
            result = SubmitResult(response_id=response.id, completed_at=completed_at)
        get_cache().delete(f"stats:{form.id}")
        return result, False

    def list(self, form_id: int, creator_id: int, cursor: str | None, limit: int) -> ResponsePage:
        form = self.session.scalar(select(Form).where(Form.id == form_id, Form.creator_id == creator_id))
        if form is None:
            raise AppError("not_found", 404, "Form not found")
        offset = decode_cursor(cursor)
        rows = list(self.session.scalars(select(Response).where(Response.form_id == form.id, Response.status == "completed")
                                         .order_by(Response.completed_at.desc(), Response.id.desc())
                                         .offset(offset).limit(limit + 1)))
        has_more = len(rows) > limit
        rows = rows[:limit]
        answers = list(self.session.scalars(select(Answer).where(Answer.response_id.in_([r.id for r in rows])))) if rows else []
        mapped: dict[int, dict[str, object]] = {r.id: {} for r in rows}
        for answer in answers:
            mapped[answer.response_id][str(answer.question_id)] = json.loads(answer.value)
        return ResponsePage(items=[ResponseRow(id=r.id, completed_at=iso_utc(r.completed_at) or "", answers=mapped[r.id]) for r in rows],
                            next_cursor=encode_cursor(offset + limit) if has_more else None)

    def get(self, form_id: int, response_id: int, creator_id: int) -> ResponseDetail:
        form = self.session.scalar(select(Form).where(Form.id == form_id, Form.creator_id == creator_id))
        response = self.session.scalar(select(Response).where(Response.id == response_id, Response.form_id == form_id,
                                                               Response.status == "completed"))
        if form is None or response is None:
            raise AppError("not_found", 404, "Response not found")
        version = self.session.get(FormVersion, response.version_id)
        answers = self.session.scalars(select(Answer).where(Answer.response_id == response.id))
        return ResponseDetail(id=response.id, version=version.version_number, completed_at=iso_utc(response.completed_at) or "",
                              snapshot=json.loads(version.snapshot),
                              answers={str(answer.question_id): json.loads(answer.value) for answer in answers})


class StatsService:
    def __init__(self, session: Session):
        self.session = session

    def summary(self, form_id: int, creator_id: int) -> dict:
        form = self.session.scalar(select(Form).where(Form.id == form_id, Form.creator_id == creator_id))
        if form is None:
            raise AppError("not_found", 404, "Form not found")
        cached = get_cache().get(f"stats:{form_id}")
        if cached:
            try:
                cached_summary = json.loads(cached)
                if all(key in cached_summary for key in ("starts", "completions", "dropoffs", "completion_rate")):
                    return cached_summary
            except (TypeError, json.JSONDecodeError):
                pass
        status_counts = dict(self.session.execute(
            select(Response.status, func.count(Response.id)).where(Response.form_id == form_id)
            .group_by(Response.status)
        ).all())
        starts = sum(status_counts.values())
        completions = status_counts.get("completed", 0)
        dropoffs = starts - completions
        questions = list(self.session.scalars(select(Question).where(Question.form_id == form_id,
                                                                  Question.is_deleted == 0).order_by(Question.position)))
        result = []
        for question in questions:
            config = json.loads(question.config)
            counts = {row.bucket: row.count for row in self.session.scalars(
                select(AnswerCounter).where(AnswerCounter.question_id == question.id))}
            answered = counts.get("_answered", 0)
            buckets = []
            if question.type in {"multiple_choice", "dropdown"}:
                for choice in config.get("choices", []):
                    count = counts.get(choice["id"], 0)
                    buckets.append({"key": choice["id"], "label": choice["label"], "count": count,
                                    "pct": round(count * 100 / answered, 1) if answered else 0})
            elif question.type == "yes_no":
                for key in ("yes", "no"):
                    count = counts.get(key, 0)
                    buckets.append({"key": key, "label": key.title(), "count": count,
                                    "pct": round(count * 100 / answered, 1) if answered else 0})
            elif question.type == "rating":
                scale = config.get("scale", 5)
                for value in range(1, scale + 1):
                    count = counts.get(str(value), 0)
                    buckets.append({"key": str(value), "label": str(value), "count": count,
                                    "pct": round(count * 100 / answered, 1) if answered else 0})
            average = None
            recent = []
            if question.type == "rating" and answered:
                average = round(sum(int(key) * value for key, value in counts.items() if key.isdigit()) / answered, 2)
            elif question.type == "number":
                values = [json.loads(row.value) for row in self.session.scalars(select(Answer).where(Answer.question_id == question.id))]
                numbers = [value for value in values if isinstance(value, (int, float)) and not isinstance(value, bool)]
                average = round(sum(numbers) / len(numbers), 2) if numbers else None
            elif question.type in {"short_text", "long_text", "email"}:
                recent = [json.loads(row.value) for row in self.session.scalars(
                    select(Answer).where(Answer.question_id == question.id).order_by(Answer.id.desc()).limit(10))]
            result.append({"question_id": question.id, "type": question.type, "title": question.title,
                           "answered": answered, "buckets": buckets, "average": average, "recent": recent})
        summary = {"form_id": form_id, "response_count": form.response_count, "starts": starts,
                   "completions": completions, "dropoffs": dropoffs,
                   "completion_rate": round(completions * 100 / starts, 1) if starts else 0.0,
                   "questions": result}
        get_cache().set(f"stats:{form_id}", encode(summary), 30)
        return summary
