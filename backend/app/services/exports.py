import csv
import io
import json
import re
from collections.abc import Iterator

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.core.timestamps import iso_utc
from app.models import Answer, Form, FormVersion, Question, Response


def _spreadsheet_safe(value: object) -> str | int | float:
    if isinstance(value, bool):
        text = "Yes" if value else "No"
    elif isinstance(value, (int, float)):
        return value
    else:
        text = str(value)
    if text.lstrip().startswith(("=", "+", "-", "@")):
        return f"'{text}"
    return text


def _answer_text(value: object, question: dict | None) -> object:
    if isinstance(value, list):
        return "; ".join(str(_answer_text(item, question)) for item in value)
    if isinstance(value, dict):
        if set(value) == {"other"}:
            return f"Other: {value['other']}"
        return json.dumps(value, ensure_ascii=False, separators=(",", ":"))
    if question and question.get("type") in {"multiple_choice", "dropdown"}:
        choices = question.get("config", {}).get("choices", [])
        choice = next((item for item in choices if item.get("id") == value), None)
        if choice:
            return choice.get("label", value)
    if isinstance(value, bool):
        return "Yes" if value else "No"
    return value


class ExportService:
    def __init__(self, session: Session):
        self.session = session

    def responses_csv(self, form_id: int, creator_id: int) -> tuple[str, Iterator[bytes]]:
        form = self.session.scalar(select(Form).where(Form.id == form_id, Form.creator_id == creator_id))
        if form is None:
            raise AppError("not_found", 404, "Form not found")

        versions = list(self.session.scalars(
            select(FormVersion).where(FormVersion.form_id == form_id).order_by(FormVersion.version_number.desc())
        ))
        snapshots = {version.id: json.loads(version.snapshot) for version in versions}

        question_by_id: dict[str, dict] = {}
        for version in versions:
            for question in snapshots[version.id].get("questions", []):
                question_by_id.setdefault(str(question["id"]), question)
        live_questions = self.session.scalars(
            select(Question).where(Question.form_id == form_id, Question.is_deleted == 0)
            .order_by(Question.position, Question.id)
        )
        for question in live_questions:
            question_by_id.setdefault(str(question.id), {
                "id": question.id, "title": question.title, "type": question.type,
                "config": json.loads(question.config),
            })
        question_ids = list(question_by_id)

        filename_base = re.sub(r"[^A-Za-z0-9._-]+", "-", form.title).strip("-._")[:64] or f"form-{form_id}"
        filename = f"{filename_base}-responses.csv"

        def write_row(values: list[object]) -> bytes:
            output = io.StringIO(newline="")
            csv.writer(output, lineterminator="\r\n", quoting=csv.QUOTE_MINIMAL).writerow(values)
            return output.getvalue().encode("utf-8")

        def stream() -> Iterator[bytes]:
            # The BOM keeps UTF-8 labels and answers readable in spreadsheet apps.
            yield b"\xef\xbb\xbf"
            yield write_row(["submission_id", "started_at", "completed_at", "status", *[
                _spreadsheet_safe(f"Q{question_id}: {question_by_id[question_id]['title']}")
                for question_id in question_ids
            ]])
            last_id = 0
            while True:
                batch = list(self.session.scalars(
                    select(Response).where(Response.form_id == form_id, Response.id > last_id)
                    .order_by(Response.id).limit(500)
                ))
                if not batch:
                    break
                response_ids = [response.id for response in batch]
                answer_rows = self.session.scalars(select(Answer).where(Answer.response_id.in_(response_ids)))
                answers: dict[int, dict[str, object]] = {response.id: {} for response in batch}
                for answer in answer_rows:
                    answers[answer.response_id][str(answer.question_id)] = json.loads(answer.value)
                for response in batch:
                    snapshot_questions = {
                        str(question["id"]): question
                        for question in snapshots.get(response.version_id, {}).get("questions", [])
                    }
                    values = []
                    for question_id in question_ids:
                        answer = answers[response.id].get(question_id, "")
                        question = snapshot_questions.get(question_id) or question_by_id[question_id]
                        values.append(_spreadsheet_safe(_answer_text(answer, question)) if answer != "" else "")
                    yield write_row([
                        response.id,
                        _spreadsheet_safe(iso_utc(response.started_at) or ""),
                        _spreadsheet_safe(iso_utc(response.completed_at) or ""),
                        response.status,
                        *values,
                    ])
                last_id = batch[-1].id

        return filename, stream()
