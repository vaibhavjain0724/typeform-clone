import csv
import io


def test_csv_export_quotes_multiline_values_and_includes_metadata(client):
    form = client.post("/api/forms", json={"title": "CSV survey"}).json()
    form_id = form["id"]
    text_question = client.post(f"/api/forms/{form_id}/questions", json={"type": "long_text"}).json()
    formula_question = client.post(f"/api/forms/{form_id}/questions", json={"type": "short_text"}).json()
    published = client.post(f"/api/forms/{form_id}/publish").json()
    answers = {
        str(text_question["id"]): 'A comma, a "quote", and a line\nbreak',
        str(formula_question["id"]): ' =HYPERLINK("https://example.com")',
    }
    submitted = client.post(f"/api/public/forms/{published['slug']}/responses", json={
        "idempotency_key": "csv-export-test-key",
        "version": published["version"],
        "answers": answers,
    })
    assert submitted.status_code == 201

    exported = client.get(f"/api/forms/{form_id}/export.csv")
    assert exported.status_code == 200
    assert exported.headers["content-type"].startswith("text/csv")
    assert "attachment; filename=\"CSV-survey-responses.csv\"" in exported.headers["content-disposition"]
    rows = list(csv.DictReader(io.StringIO(exported.content.decode("utf-8-sig"), newline="")))
    assert len(rows) == 1
    row = rows[0]
    assert row["submission_id"] == str(submitted.json()["response_id"])
    assert row["completed_at"] == submitted.json()["completed_at"]
    assert row[f"Q{text_question['id']}: {text_question['title']}"] == answers[str(text_question["id"])]
    assert row[f"Q{formula_question['id']}: {formula_question['title']}"] == "'=HYPERLINK(\"https://example.com\")"


def test_partial_response_start_progress_completion_and_metrics(client):
    form = client.post("/api/forms", json={"title": "Completion survey"}).json()
    form_id = form["id"]
    required = client.post(f"/api/forms/{form_id}/questions", json={"type": "short_text"}).json()
    optional = client.post(f"/api/forms/{form_id}/questions", json={"type": "long_text"}).json()
    published = client.post(f"/api/forms/{form_id}/publish").json()
    base = {"idempotency_key": "partial-response-key", "version": published["version"]}

    start = client.post(f"/api/public/forms/{published['slug']}/responses/start", json=base)
    assert start.status_code == 201
    assert start.json()["started_at"]
    assert client.post(f"/api/public/forms/{published['slug']}/responses/start", json=base).status_code == 200

    partial_answer = "First answer, with a line\nbreak"
    progress = client.put(f"/api/public/forms/{published['slug']}/responses/progress", json={
        **base,
        "answers": {str(required["id"]): partial_answer},
    })
    assert progress.status_code == 200
    assert progress.json() == {"response_id": start.json()["response_id"], "saved_answers": 1}

    before_completion = client.get(f"/api/forms/{form_id}/summary").json()
    assert before_completion["starts"] == 1
    assert before_completion["completions"] == 0
    assert before_completion["dropoffs"] == 1
    assert before_completion["completion_rate"] == 0
    assert before_completion["response_count"] == 0

    export = client.get(f"/api/forms/{form_id}/export.csv")
    partial_row = next(csv.DictReader(io.StringIO(export.content.decode("utf-8-sig"), newline="")))
    assert partial_row["status"] == "in_progress"
    assert partial_row["completed_at"] == ""
    assert partial_row[f"Q{required['id']}: {required['title']}"] == partial_answer

    completed = client.post(f"/api/public/forms/{published['slug']}/responses", json={
        **base,
        "answers": {str(required["id"]): partial_answer, str(optional["id"]): "Finished"},
    })
    assert completed.status_code == 201
    assert completed.json()["response_id"] == start.json()["response_id"]
    after_completion = client.get(f"/api/forms/{form_id}/summary").json()
    assert after_completion["starts"] == 1
    assert after_completion["completions"] == 1
    assert after_completion["dropoffs"] == 0
    assert after_completion["completion_rate"] == 100
    assert after_completion["response_count"] == 1

    final_export = client.get(f"/api/forms/{form_id}/export.csv")
    completed_row = next(csv.DictReader(io.StringIO(final_export.content.decode("utf-8-sig"), newline="")))
    assert completed_row["status"] == "completed"
    assert completed_row["completed_at"] == completed.json()["completed_at"]
