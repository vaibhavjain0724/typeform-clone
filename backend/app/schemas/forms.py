from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

QuestionKind = Literal["short_text", "long_text", "multiple_choice", "dropdown", "email", "number", "yes_no", "rating"]


class FormCreate(BaseModel):
    title: str = Field(default="Untitled form", min_length=1, max_length=200)
    settings: dict[str, Any] = Field(default_factory=dict)


class FormUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    settings: dict[str, Any] | None = None


class FormSummary(BaseModel):
    id: int
    title: str
    status: Literal["draft", "published"]
    slug: str | None
    response_count: int
    created_at: str
    updated_at: str

    model_config = ConfigDict(from_attributes=True)


class FormDetail(FormSummary):
    settings: dict[str, Any]
    questions: list["QuestionRead"]
    has_unpublished_changes: bool


class QuestionCreate(BaseModel):
    type: QuestionKind


class QuestionUpdate(BaseModel):
    title: str | None = Field(default=None, max_length=200)
    description: str | None = Field(default=None, max_length=1000)
    required: bool | None = None
    config: dict[str, Any] | None = None


class QuestionRead(BaseModel):
    id: int
    form_id: int
    position: int
    type: QuestionKind
    title: str
    description: str | None
    required: bool
    config: dict[str, Any]


class QuestionOrder(BaseModel):
    question_ids: list[int] = Field(max_length=100)

    @field_validator("question_ids")
    @classmethod
    def unique_ids(cls, value: list[int]) -> list[int]:
        if len(set(value)) != len(value):
            raise ValueError("Question IDs must be unique")
        return value


class Page(BaseModel):
    items: list[FormSummary]
    next_cursor: str | None


FormDetail.model_rebuild()

