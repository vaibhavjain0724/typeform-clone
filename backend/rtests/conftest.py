"""Isolated fixtures for the supplemental integration suite."""

import asyncio

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker

from app.core import cache as cache_module
from app.core.cache import NullCache
from app.core.db import build_engine, get_session
from app.main import app
from app.models import Base, Creator


@pytest.fixture
def test_database(tmp_path, monkeypatch):
    engine = build_engine(f"sqlite:///{tmp_path / 'integration.db'}")
    Base.metadata.create_all(engine)
    test_session = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    with test_session() as session:
        session.add(Creator(email="creator@example.com", name="Integration Creator"))
        session.commit()

    monkeypatch.setattr(cache_module, "_cache", NullCache())

    async def idle_worker():
        await asyncio.Event().wait()

    monkeypatch.setattr("app.main.run_async", idle_worker)

    def override_session():
        with test_session() as session:
            yield session

    app.dependency_overrides[get_session] = override_session
    try:
        yield engine, test_session
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


@pytest.fixture
def client(test_database):
    with TestClient(app) as test_client:
        yield test_client
