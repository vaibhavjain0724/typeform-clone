from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import inspect, select, text
from sqlalchemy.orm import sessionmaker

from app.core.config import get_settings
from app.core.db import build_engine
from app.models import Answer, Creator, Form, FormVersion, Response
from app.seed import seed


def test_initial_migration_and_idempotent_seed(tmp_path, monkeypatch):
    database_url = f"sqlite:///{tmp_path / 'migration-seed.db'}"
    monkeypatch.setenv("DATABASE_URL", database_url)
    get_settings.cache_clear()
    try:
        backend_dir = Path(__file__).resolve().parents[1]
        config = Config(str(backend_dir / "alembic.ini"))
        command.upgrade(config, "head")

        engine = build_engine(database_url)
        names = set(inspect(engine).get_table_names())
        assert {"creators", "forms", "questions", "form_versions", "responses", "answers",
                "answer_counters", "outbox"}.issubset(names)
        with engine.connect() as connection:
            assert connection.scalar(text("SELECT wr FROM pragma_table_list WHERE name = 'answer_counters'")) == 1
            indexes = {row[0] for row in connection.execute(text(
                "SELECT name FROM sqlite_master WHERE type = 'index'"))}
            assert {"idx_forms_creator_updated", "idx_questions_form_pos", "idx_responses_form_status",
                    "idx_answers_question", "idx_outbox_pending"}.issubset(indexes)

        factory = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
        seed(factory)
        seed(factory)
        with factory() as session:
            assert len(list(session.scalars(select(Creator)))) == 1
            forms = list(session.scalars(select(Form)))
            assert len(forms) == 2
            assert all(form.status == "published" for form in forms)
            assert sum(form.response_count for form in forms) == 30
            assert len(list(session.scalars(select(FormVersion)))) == 2
            assert len(list(session.scalars(select(Response)))) == 30
            assert len(list(session.scalars(select(Answer)))) == 135
        engine.dispose()
    finally:
        get_settings.cache_clear()

