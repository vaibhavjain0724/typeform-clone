from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.core.db import get_session
from app.core.deps import get_current_creator
from app.schemas.forms import FormCreate, FormDetail, FormSummary, FormUpdate, Page, QuestionCreate, QuestionOrder, QuestionRead, QuestionUpdate
from app.services.forms import FormService
from app.services.questions import QuestionService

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

