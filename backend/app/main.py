import asyncio
import logging
import uuid
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi.errors import RateLimitExceeded
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import get_settings
from app.core.cache import close_cache
from app.core.errors import AppError, error_body
from app.core.ratelimit import limiter
from app.routers import forms, public, system
from app.worker.outbox import run_async

logging.basicConfig(level=logging.INFO, format="%(message)s")
logger = logging.getLogger("typeform_clone")
@asynccontextmanager
async def lifespan(_app: FastAPI):
    worker = asyncio.create_task(run_async(), name="outbox-worker")
    try:
        yield
    finally:
        worker.cancel()
        with suppress(asyncio.CancelledError):
            await worker
        close_cache()


app = FastAPI(title="typeformCLONE API", version="0.1.0", lifespan=lifespan)
app.state.limiter = limiter
MAX_REQUEST_BYTES = 256 * 1024
settings = get_settings()
allowed_origins = sorted({
    origin.strip().rstrip("/")
    for origin in (settings.frontend_origin, *settings.frontend_origins.split(","))
    if origin.strip()
})
app.add_middleware(CORSMiddleware, allow_origins=allowed_origins, allow_credentials=True,
                   allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
                   allow_headers=["*"], expose_headers=["Content-Disposition", "X-Request-ID"])


@app.middleware("http")
async def request_context(request: Request, call_next):
    request_id = request.headers.get("X-Request-ID") or uuid.uuid4().hex
    request.state.request_id = request_id
    raw_length = request.headers.get("content-length")
    if raw_length and raw_length.isdigit() and int(raw_length) > MAX_REQUEST_BYTES:
        response = JSONResponse(status_code=413, content=error_body("payload_too_large", "Request body exceeds 256 KB", request_id))
        response.headers["X-Request-ID"] = request_id
        return response
    response = await call_next(request)
    response.headers["X-Request-ID"] = request_id
    logger.info('{"request_id":"%s","method":"%s","path":"%s","status":%d}',
                request_id, request.method, request.url.path, response.status_code)
    return response


@app.exception_handler(AppError)
async def handle_app_error(request: Request, exc: AppError):
    return JSONResponse(status_code=exc.status, content=error_body(exc.code, exc.message,
                                                                     getattr(request.state, "request_id", ""), exc.fields))


@app.exception_handler(RequestValidationError)
async def handle_request_validation(request: Request, exc: RequestValidationError):
    fields = {".".join(str(part) for part in error["loc"] if part != "body"): error["msg"] for error in exc.errors()}
    return JSONResponse(status_code=422, content=error_body("validation_failed", "Invalid request body",
                                                              getattr(request.state, "request_id", ""), fields))


@app.exception_handler(SQLAlchemyError)
async def handle_database_error(request: Request, _exc: SQLAlchemyError):
    logger.exception("Database error request_id=%s", getattr(request.state, "request_id", ""))
    return JSONResponse(status_code=500, content=error_body("internal_error", "An unexpected error occurred",
                                                              getattr(request.state, "request_id", "")))


@app.exception_handler(RateLimitExceeded)
async def handle_rate_limit(request: Request, _exc: RateLimitExceeded):
    response = JSONResponse(status_code=429, content=error_body(
        "rate_limited", "Too many requests. Try again shortly.",
        getattr(request.state, "request_id", "")))
    response.headers["Retry-After"] = "60"
    return response


app.include_router(forms.router)
app.include_router(public.router)
app.include_router(system.router)

