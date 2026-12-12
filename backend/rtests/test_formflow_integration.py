"""Ten end-to-end API tests for core creator and respondent workflows."""

import csv
import importlib.util
import io
from pathlib import Path
import re

from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import select

from app.models import Answer, Creator, Form, Response


def create_form(client, title="Integration form"):
    response = client.post("/api/forms", json={"title": title})
    assert response.status_code == 201
    return response.json()


def add_question(client, form_id, kind):
    response = client.post(f"/api/forms/{form_id}/questions", json={"type": kind})
    assert response.status_code == 201
    return response.json()


def publish(client, form_id):
    response = client.post(f"/api/forms/{form_id}/publish")
    assert response.status_code == 200
    return response.json()


def test_form_create_update_duplicate_list_and_delete(client):
    original = create_form(client, "Lifecycle")
    form_id = original["id"]
    question = add_question(client, form_id, "short_text")
    assert client.patch(f"/api/forms/{form_id}/questions/{question['id']}",
                        json={"title": "Your name", "required": True}).status_code == 200
    renamed = client.patch(f"/api/forms/{form_id}", json={"title": "Renamed lifecycle"})
    assert renamed.status_code == 200
    assert renamed.json()["title"] == "Renamed lifecycle"
    duplicate = client.post(f"/api/forms/{form_id}/duplicate")
    assert duplicate.status_code == 201
    assert duplicate.json()["status"] == "draft"
    assert duplicate.json()["title"] == "Renamed lifecycle (copy)"
    assert duplicate.json()["questions"][0]["title"] == "Your name"
    listed = client.get("/api/forms").json()["items"]
    assert {item["id"] for item in listed} == {form_id, duplicate.json()["id"]}
    assert client.delete(f"/api/forms/{duplicate.json()['id']}").status_code == 204
    assert client.get(f"/api/forms/{duplicate.json()['id']}").status_code == 404


def test_question_crud_order_restore_and_duplicate(client):
    form_id = create_form(client)["id"]
    first, second, third = [add_question(client, form_id, kind)
                            for kind in ("short_text", "long_text", "email")]
    updated = client.patch(f"/api/forms/{form_id}/questions/{first['id']}",
                           json={"title": "First prompt", "description": "A hint", "required": True})
    assert updated.status_code == 200
    assert updated.json()["required"] is True
    reordered = client.put(f"/api/forms/{form_id}/questions/order",
                           json={"question_ids": [third["id"], first["id"], second["id"]]})
    assert [q["id"] for q in reordered.json()] == [third["id"], first["id"], second["id"]]
    assert client.delete(f"/api/forms/{form_id}/questions/{first['id']}").status_code == 204
    assert first["id"] not in [q["id"] for q in client.get(f"/api/forms/{form_id}").json()["questions"]]
    restored = client.post(f"/api/forms/{form_id}/questions/{first['id']}/restore")
    assert restored.status_code == 200
    copied = client.post(f"/api/forms/{form_id}/questions/{first['id']}/duplicate")
    assert copied.status_code == 201
    assert copied.json()["title"].endswith("(copy)")
    incomplete_order = client.put(f"/api/forms/{form_id}/questions/order", json={"question_ids": [first["id"]]})
    assert incomplete_order.status_code == 422


def test_all_eight_question_types_and_configuration_validation(client):
    form_id = create_form(client)["id"]
    kinds = ["short_text", "long_text", "multiple_choice", "dropdown", "email", "number", "yes_no", "rating"]
    questions = [add_question(client, form_id, kind) for kind in kinds]
    assert [question["type"] for question in questions] == kinds
    assert questions[2]["config"]["choices"]
    assert questions[3]["config"]["choices"]
    assert questions[5]["config"] == {}
    assert questions[7]["config"]["scale"] == 5

    valid_configs = [
        {"maxLength": 120}, {"maxLength": 1400},
        {"choices": [{"id": "a", "label": "Option A"}, {"id": "b", "label": "Option B"}], "multiple": True, "allowOther": True},
        {"choices": [{"id": "north", "label": "North"}]}, {},
        {"min": 0, "max": 100}, {}, {"scale": 10},
    ]
    for question, config in zip(questions, valid_configs, strict=True):
        response = client.patch(f"/api/forms/{form_id}/questions/{question['id']}", json={"config": config})
        assert response.status_code == 200, (question["type"], response.text)
        assert response.json()["config"] == config

    invalid = client.patch(f"/api/forms/{form_id}/questions/{questions[5]['id']}",
                           json={"config": {"min": 8, "max": 2}})
    assert invalid.status_code == 422
    assert invalid.json()["error"]["code"] == "validation_failed"
    invalid_rating = client.patch(f"/api/forms/{form_id}/questions/{questions[7]['id']}",
                                  json={"config": {"scale": 2}})
    assert invalid_rating.status_code == 422


def test_publish_snapshots_are_immutable_and_unpublish_blocks_public_access(client):
    form_id = create_form(client, "Versioned")["id"]
    question = add_question(client, form_id, "short_text")
    client.patch(f"/api/forms/{form_id}/questions/{question['id']}", json={"title": "Original prompt"})
    version_one = publish(client, form_id)
    public_one = client.get(f"/api/public/forms/{version_one['slug']}").json()
    assert public_one["version"] == 1
    assert public_one["snapshot"]["questions"][0]["title"] == "Original prompt"

    client.patch(f"/api/forms/{form_id}", json={"title": "Second title"})
    client.patch(f"/api/forms/{form_id}/questions/{question['id']}", json={"title": "Revised prompt"})
    version_two = publish(client, form_id)
    assert version_two["slug"] == version_one["slug"]
    assert version_two["version"] == 2
    assert client.get(f"/api/public/forms/{version_two['slug']}").json()["snapshot"]["questions"][0]["title"] == "Revised prompt"
    assert client.post(f"/api/forms/{form_id}/unpublish").status_code == 204
    assert client.get(f"/api/public/forms/{version_two['slug']}").status_code == 404


def test_public_form_is_available_without_creator_authentication(client):
    form_id = create_form(client, "Public access")["id"]
    add_question(client, form_id, "short_text")
    published = publish(client, form_id)
    response = client.get(f"/api/public/forms/{published['slug']}")
    assert response.status_code == 200
    assert response.json()["snapshot"]["title"] == "Public access"
    assert client.get("/api/public/forms/not-a-real-slug").status_code == 404


def test_submission_validates_required_email_and_choice_answers(client):
    form_id = create_form(client, "Validation")["id"]
    choice = add_question(client, form_id, "multiple_choice")
    email = add_question(client, form_id, "email")
    choices = [{"id": "friend", "label": "A friend"}, {"id": "social", "label": "Social media"}]
    client.patch(f"/api/forms/{form_id}/questions/{choice['id']}", json={"config": {"choices": choices}, "required": True})
    client.patch(f"/api/forms/{form_id}/questions/{email['id']}", json={"required": True})
    published = publish(client, form_id)
    base = {"version": published["version"], "answers": {str(choice["id"]): "friend", str(email["id"]): "bad-address"}}
    invalid = client.post(f"/api/public/forms/{published['slug']}/responses",
                          json={"idempotency_key": "invalid-submit-key", **base})
    assert invalid.status_code == 422
    assert set(invalid.json()["error"]["fields"]) == {str(email["id"])}
    missing = client.post(f"/api/public/forms/{published['slug']}/responses", json={
        "idempotency_key": "missing-required-key", "version": published["version"], "answers": {str(choice["id"]): "friend"},
    })
    assert missing.status_code == 422
    assert set(missing.json()["error"]["fields"]) == {str(email["id"])}
    valid = client.post(f"/api/public/forms/{published['slug']}/responses", json={
        "idempotency_key": "valid-choice-answer-key", "version": published["version"],
        "answers": {str(choice["id"]): "friend", str(email["id"]): "person@example.com"},
    })
    assert valid.status_code == 201


def test_partial_lifecycle_timestamps_are_iso_utc_and_legacy_values_normalize(client, test_database):
    form_id = create_form(client, "Partial")["id"]
    question = add_question(client, form_id, "short_text")
    published = publish(client, form_id)
    start_body = {"idempotency_key": "partial-lifecycle-key", "version": published["version"]}
    started = client.post(f"/api/public/forms/{published['slug']}/responses/start", json=start_body)
    assert started.status_code == 201
    assert re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z", started.json()["started_at"])
    progress = client.put(f"/api/public/forms/{published['slug']}/responses/progress", json={
        **start_body, "answers": {str(question["id"]): "saved before leaving"},
    })
    assert progress.status_code == 200
    summary = client.get(f"/api/forms/{form_id}/summary").json()
    assert (summary["starts"], summary["completions"], summary["dropoffs"]) == (1, 0, 1)

    completed = client.post(f"/api/public/forms/{published['slug']}/responses", json={
        **start_body, "answers": {str(question["id"]): "saved before leaving"},
    })
    assert completed.status_code == 201
    assert re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z", completed.json()["completed_at"])
    response_id = started.json()["response_id"]
    engine, session_factory = test_database
    with session_factory() as session:
        response = session.get(Response, response_id)
        response.started_at = "2026-12-12 00:13:03"
        response.completed_at = "2026-12-12T08:47:45+05:30"
        session.commit()

    migration_path = Path(__file__).parents[1] / "migrations/versions/5c1a7d9e2b40_normalize_response_timestamps.py"
    spec = importlib.util.spec_from_file_location("timestamp_migration", migration_path)
    migration = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(migration)
    with engine.begin() as connection:
        with Operations.context(MigrationContext.configure(connection)):
            migration.upgrade()

    detail = client.get(f"/api/forms/{form_id}/responses/{response_id}").json()
    assert detail["completed_at"] == "2026-12-12T03:17:45Z"
    with session_factory() as session:
        stored = session.get(Response, response_id)
        assert stored.started_at == "2026-12-12T00:13:03Z"
        assert stored.completed_at == "2026-12-12T03:17:45Z"
        assert session.scalar(select(Answer).where(Answer.response_id == response_id)) is not None
    exported = client.get(f"/api/forms/{form_id}/export.csv")
    row = next(csv.DictReader(io.StringIO(exported.content.decode("utf-8-sig"), newline="")))
    assert row["started_at"] == "2026-12-12T00:13:03Z"
    assert row["completed_at"] == "2026-12-12T03:17:45Z"


def test_results_listing_detail_and_summary_aggregate_answers(client):
    form_id = create_form(client, "Results")["id"]
    rating = add_question(client, form_id, "rating")
    client.patch(f"/api/forms/{form_id}/questions/{rating['id']}", json={"config": {"scale": 5}, "required": True})
    published = publish(client, form_id)
    submitted = client.post(f"/api/public/forms/{published['slug']}/responses", json={
        "idempotency_key": "results-response-key", "version": published["version"],
        "answers": {str(rating["id"]): 4},
    })
    response_id = submitted.json()["response_id"]
    page = client.get(f"/api/forms/{form_id}/responses")
    assert page.status_code == 200
    assert page.json()["items"][0]["id"] == response_id
    assert page.json()["items"][0]["answers"][str(rating["id"])] == 4
    detail = client.get(f"/api/forms/{form_id}/responses/{response_id}")
    assert detail.status_code == 200
    assert detail.json()["snapshot"]["questions"][0]["id"] == rating["id"]
    summary = client.get(f"/api/forms/{form_id}/summary").json()
    assert summary["response_count"] == 1
    assert summary["starts"] == summary["completions"] == 1
    assert summary["completion_rate"] == 100
    assert summary["questions"][0]["average"] == 4
    assert summary["questions"][0]["buckets"][3]["count"] == 1


def test_csv_export_preserves_metadata_commas_quotes_multiline_and_safe_cells(client):
    form_id = create_form(client, "CSV export")["id"]
    text_question = add_question(client, form_id, "long_text")
    formula_question = add_question(client, form_id, "short_text")
    published = publish(client, form_id)
    answer = 'comma, quote " and line\nbreak'
    formula = '=HYPERLINK("https://example.com")'
    submitted = client.post(f"/api/public/forms/{published['slug']}/responses", json={
        "idempotency_key": "csv-integration-key", "version": published["version"],
        "answers": {str(text_question["id"]): answer, str(formula_question["id"]): formula},
    })
    exported = client.get(f"/api/forms/{form_id}/export.csv")
    assert exported.status_code == 200
    assert "attachment; filename=" in exported.headers["content-disposition"]
    rows = list(csv.DictReader(io.StringIO(exported.content.decode("utf-8-sig"), newline="")))
    assert len(rows) == 1
    row = rows[0]
    assert row["submission_id"] == str(submitted.json()["response_id"])
    assert row["completed_at"] == submitted.json()["completed_at"]
    assert row["status"] == "completed"
    assert row[f"Q{text_question['id']}: {text_question['title']}"] == answer
    assert row[f"Q{formula_question['id']}: {formula_question['title']}"] == "'" + formula


def test_default_creator_scope_error_contracts_and_idempotency_conflicts(client, test_database):
    _, session_factory = test_database
    with session_factory() as session:
        other_creator = Creator(email="other@example.com", name="Other creator")
        session.add(other_creator)
        session.flush()
        other_form = Form(creator_id=other_creator.id, title="Private to another creator", settings="{}")
        session.add(other_form)
        session.commit()
        other_form_id = other_form.id
    assert client.get("/api/forms", headers={}).status_code == 200  # The app's documented default creator needs no login.
    assert client.get(f"/api/forms/{other_form_id}").status_code == 404

    missing = client.get("/api/forms/999999")
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "not_found"
    assert missing.json()["error"]["request_id"]
    malformed = client.post("/api/forms", json={"title": ""})
    assert malformed.status_code == 422
    assert malformed.json()["error"]["code"] == "validation_failed"
    assert malformed.json()["error"]["fields"]

    form_one = create_form(client, "Idempotency one")["id"]
    form_two = create_form(client, "Idempotency two")["id"]
    question_one = add_question(client, form_one, "short_text")
    question_two = add_question(client, form_two, "short_text")
    published_one = publish(client, form_one)
    published_two = publish(client, form_two)
    common_key = "shared-idempotency-key"
    first = client.post(f"/api/public/forms/{published_one['slug']}/responses", json={
        "idempotency_key": common_key, "version": published_one["version"],
        "answers": {str(question_one["id"]): "first"},
    })
    assert first.status_code == 201
    conflict = client.post(f"/api/public/forms/{published_two['slug']}/responses", json={
        "idempotency_key": common_key, "version": published_two["version"],
        "answers": {str(question_two["id"]): "second"},
    })
    assert conflict.status_code == 409
    assert conflict.json()["error"]["code"] == "conflict"
