from dataclasses import dataclass
from typing import Any


@dataclass
class AppError(Exception):
    code: str
    status: int
    message: str
    fields: dict[str, str] | None = None


def error_body(code: str, message: str, request_id: str, fields: dict[str, Any] | None = None) -> dict:
    error = {"code": code, "message": message, "request_id": request_id}
    if fields:
        error["fields"] = fields
    return {"error": error}

