from fastapi import APIRouter, Depends, Query, Response, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.core.db import get_session
from app.core.deps import get_current_creator
from app.schemas.forms import FormCreate, FormDetail, FormSummary, FormUpdate, Page, QuestionCreate, QuestionOrder, QuestionRead, QuestionUpdate
from app.schemas.responses import FormSummaryResult, PublishResult, ResponseDetail, ResponsePage
from app.services.forms import FormService
from app.services.exports import ExportService
from app.services.questions import QuestionService
from app.services.public import ResponseService, StatsService
from app.services.publishing import PublishingService

router = APIRouter(prefix="/api/forms", tags=["forms"])


@router.get("", response_model=Page)
def list_forms(q: str | None = None, sort: str = "updated", cursor: str | None = None,
               limit: int = Query(default=50, ge=1, le=100),
               creator_id: int = Depends(get_current_creator), session: Session = Depends(get_session)):
    return FormService(session).list(creator_id, q, sort, cursor, limit)


@router.post("", response_model=FormSummary, status_code=status.HTTP_201_CREATED)
def create_form(body: FormCreate, creator_id: int = Depends(get_current_creator),
                session: Session = Depends(get_session)):
    return FormService(session).create(creator_id, body)


@router.get("/{form_id}", response_model=FormDetail)
def get_form(form_id: int, creator_id: int = Depends(get_current_creator), session: Session = Depends(get_session)):
    return FormService(session).get(form_id, creator_id)


@router.patch("/{form_id}", response_model=FormDetail)
def update_form(form_id: int, body: FormUpdate, creator_id: int = Depends(get_current_creator),
                session: Session = Depends(get_session)):
    return FormService(session).update(form_id, creator_id, body)


@router.delete("/{form_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_form(form_id: int, creator_id: int = Depends(get_current_creator), session: Session = Depends(get_session)):
    FormService(session).delete(form_id, creator_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{form_id}/duplicate", response_model=FormDetail, status_code=status.HTTP_201_CREATED)
def duplicate_form(form_id: int, creator_id: int = Depends(get_current_creator), session: Session = Depends(get_session)):
    return FormService(session).duplicate(form_id, creator_id)


@router.post("/{form_id}/questions", response_model=QuestionRead, status_code=status.HTTP_201_CREATED)
def add_question(form_id: int, body: QuestionCreate, creator_id: int = Depends(get_current_creator),
                 session: Session = Depends(get_session)):
    return QuestionService(session).add(form_id, creator_id, body)


@router.patch("/{form_id}/questions/{question_id}", response_model=QuestionRead)
def update_question(form_id: int, question_id: int, body: QuestionUpdate,
                    creator_id: int = Depends(get_current_creator), session: Session = Depends(get_session)):
    return QuestionService(session).update(form_id, question_id, creator_id, body)


@router.delete("/{form_id}/questions/{question_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_question(form_id: int, question_id: int, creator_id: int = Depends(get_current_creator),
                    session: Session = Depends(get_session)):
    QuestionService(session).delete(form_id, question_id, creator_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{form_id}/questions/{question_id}/restore", response_model=QuestionRead)
def restore_question(form_id: int, question_id: int, creator_id: int = Depends(get_current_creator),
                     session: Session = Depends(get_session)):
    return QuestionService(session).restore(form_id, question_id, creator_id)


@router.post("/{form_id}/questions/{question_id}/duplicate", response_model=QuestionRead, status_code=status.HTTP_201_CREATED)
def duplicate_question(form_id: int, question_id: int, creator_id: int = Depends(get_current_creator),
                       session: Session = Depends(get_session)):
    return QuestionService(session).duplicate(form_id, question_id, creator_id)


@router.put("/{form_id}/questions/order", response_model=list[QuestionRead])
def reorder_questions(form_id: int, body: QuestionOrder, creator_id: int = Depends(get_current_creator),
                      session: Session = Depends(get_session)):
    return QuestionService(session).reorder(form_id, creator_id, body)


@router.post("/{form_id}/publish", response_model=PublishResult)
def publish_form(form_id: int, creator_id: int = Depends(get_current_creator), session: Session = Depends(get_session)):
    return PublishingService(session).publish(form_id, creator_id)


@router.post("/{form_id}/unpublish", status_code=status.HTTP_204_NO_CONTENT)
def unpublish_form(form_id: int, creator_id: int = Depends(get_current_creator), session: Session = Depends(get_session)):
    PublishingService(session).unpublish(form_id, creator_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{form_id}/responses", response_model=ResponsePage)
def list_responses(form_id: int, cursor: str | None = None, limit: int = Query(default=25, ge=1, le=100),
                   creator_id: int = Depends(get_current_creator), session: Session = Depends(get_session)):
    return ResponseService(session).list(form_id, creator_id, cursor, limit)


@router.get("/{form_id}/export.csv")
def export_responses(form_id: int, creator_id: int = Depends(get_current_creator),
                     session: Session = Depends(get_session)):
    filename, content = ExportService(session).responses_csv(form_id, creator_id)
    return StreamingResponse(content, media_type="text/csv; charset=utf-8",
                             headers={"Content-Disposition": f'attachment; filename="{filename}"'})


@router.get("/{form_id}/responses/{response_id}", response_model=ResponseDetail)
def get_response(form_id: int, response_id: int, creator_id: int = Depends(get_current_creator),
                 session: Session = Depends(get_session)):
    return ResponseService(session).get(form_id, response_id, creator_id)


@router.get("/{form_id}/summary", response_model=FormSummaryResult)
def get_summary(form_id: int, creator_id: int = Depends(get_current_creator), session: Session = Depends(get_session)):
    return StatsService(session).summary(form_id, creator_id)

