from sqlalchemy.orm import sessionmaker

from app.core.db import build_engine
from app.models import Base, Outbox
from app.worker import outbox


def test_outbox_worker_revalidates_and_completes_publish_event(tmp_path, monkeypatch):
    engine = build_engine(f"sqlite:///{tmp_path / 'worker.db'}")
    Base.metadata.create_all(engine)
    test_session = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    with test_session() as session:
        session.add(Outbox(type="form.published", payload='{"form_id":4,"slug":"survey-slug"}'))
        session.commit()

    notified = []
    monkeypatch.setattr(outbox, "SessionLocal", test_session)
    monkeypatch.setattr(outbox, "notify_frontend", notified.append)

    processed, attempt = outbox.process_one()
    with test_session() as session:
        row = session.get(Outbox, 1)
        assert row.status == "done"
        assert row.processed_at is not None
        assert row.attempts == 1
    assert processed is True
    assert attempt == 0
    assert notified == ["survey-slug"]
    engine.dispose()


def test_outbox_worker_keeps_failed_event_for_retry(tmp_path, monkeypatch):
    engine = build_engine(f"sqlite:///{tmp_path / 'worker-retry.db'}")
    Base.metadata.create_all(engine)
    test_session = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    with test_session() as session:
        session.add(Outbox(type="form.published", payload='{"form_id":4,"slug":"survey-slug"}'))
        session.commit()

    monkeypatch.setattr(outbox, "SessionLocal", test_session)
    monkeypatch.setattr(outbox, "notify_frontend", lambda _slug: (_ for _ in ()).throw(RuntimeError("offline")))

    processed, attempt = outbox.process_one()
    with test_session() as session:
        row = session.get(Outbox, 1)
        assert row.status == "pending"
        assert row.attempts == 1
    assert processed is True
    assert attempt == 1
    engine.dispose()


def test_outbox_worker_retries_when_cache_invalidation_fails(tmp_path, monkeypatch):
    engine = build_engine(f"sqlite:///{tmp_path / 'worker-cache-failure.db'}")
    Base.metadata.create_all(engine)
    test_session = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    with test_session() as session:
        session.add(Outbox(type="form.published", payload='{"form_id":4,"slug":"survey-slug"}'))
        session.commit()

    class FailedInvalidationCache:
        def delete(self, _key: str) -> bool:
            return False

    monkeypatch.setattr(outbox, "SessionLocal", test_session)
    monkeypatch.setattr(outbox, "get_cache", lambda: FailedInvalidationCache())
    monkeypatch.setattr(outbox, "notify_frontend", lambda _slug: None)

    processed, attempt = outbox.process_one()
    with test_session() as session:
        row = session.get(Outbox, 1)
        assert row.status == "pending"
        assert row.attempts == 1
    assert processed is True
    assert attempt == 1
    engine.dispose()
