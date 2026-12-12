from fastapi import APIRouter, Depends, Request, Response, status
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.core.db import get_session
from app.core.ratelimit import limiter
from app.schemas.responses import PublicForm, SubmitBody, SubmitResult
from app.services.public import PublicFormService, ResponseService

router = APIRouter(prefix="/api/public", tags=["public"])


@router.get("/forms/{slug}", response_model=PublicForm)
@limiter.limit("120/minute")
def get_public_form(request: Request, response: Response, slug: str, session: Session = Depends(get_session)):
    return PublicFormService(session).get_by_slug(slug)


@router.post("/forms/{slug}/responses", response_model=SubmitResult, status_code=status.HTTP_201_CREATED)
@limiter.limit("10/minute")
def submit_response(request: Request, response: Response, slug: str, body: SubmitBody, session: Session = Depends(get_session)):
    result, honeypot = ResponseService(session).submit(slug, body)
    if honeypot:
        return JSONResponse(status_code=202, content={"accepted": True})
    return result
