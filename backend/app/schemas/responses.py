from typing import Any

from pydantic import BaseModel, Field


class PublishResult(BaseModel):
    form_id: int
    status: str
    slug: str
    public_url: str
    version: int


class PublicForm(BaseModel):
    version: int
    snapshot: dict[str, Any]


class SubmitBody(BaseModel):
    idempotency_key: str = Field(min_length=8, max_length=200)
    version: int = Field(ge=1)
    answers: dict[str, Any]
    website: str | None = Field(default=None, max_length=500)


class ResponseStartBody(BaseModel):
    idempotency_key: str = Field(min_length=8, max_length=200)
    version: int = Field(ge=1)


class ResponseProgressBody(ResponseStartBody):
    answers: dict[str, Any]


class ResponseStartResult(BaseModel):
    response_id: int
    started_at: str


class ResponseProgressResult(BaseModel):
    response_id: int
    saved_answers: int


class SubmitResult(BaseModel):
    response_id: int
    completed_at: str


class ResponseRow(BaseModel):
    id: int
    completed_at: str
    answers: dict[str, Any]


class ResponsePage(BaseModel):
    items: list[ResponseRow]
    next_cursor: str | None


class ResponseDetail(BaseModel):
    id: int
    version: int
    completed_at: str
    snapshot: dict[str, Any]
    answers: dict[str, Any]


class SummaryBucket(BaseModel):
    key: str
    label: str
    count: int
    pct: float


class QuestionSummary(BaseModel):
    question_id: int
    type: str
    title: str
    answered: int
    buckets: list[SummaryBucket]
    average: float | None = None
    recent: list[Any] = []


class FormSummaryResult(BaseModel):
    form_id: int
    response_count: int
    starts: int
    completions: int
    dropoffs: int
    completion_rate: float
    questions: list[QuestionSummary]
