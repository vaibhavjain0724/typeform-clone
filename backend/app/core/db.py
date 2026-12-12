from collections.abc import Generator

from sqlalchemy import Engine, create_engine, event
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings


def build_engine(database_url: str | None = None) -> Engine:
    settings = get_settings()
    url = database_url or settings.database_url
    # A pre-ping is an extra SQL request on every checkout. For remote libSQL
    # that network round-trip is expensive; the first real statement already
    # detects a stale connection. Keep pre-ping for local SQLite only.
    kwargs: dict = {"pool_pre_ping": not url.startswith("sqlite+libsql://")}
    if url.startswith("sqlite"):
        kwargs["connect_args"] = {"check_same_thread": False, "timeout": 5}
    if url.startswith("sqlite+libsql://") and settings.turso_auth_token:
        kwargs["connect_args"] = {"auth_token": settings.turso_auth_token}
    engine = create_engine(url, **kwargs)

    if url.startswith("sqlite"):
        @event.listens_for(engine, "connect")
        def enable_sqlite_constraints(dbapi_connection, _connection_record):
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()

    return engine


engine = build_engine()
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def get_session() -> Generator[Session, None, None]:
    with SessionLocal() as session:
        yield session

