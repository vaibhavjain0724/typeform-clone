def test_create_update_list_and_delete_form(client):
    created = client.post("/api/forms", json={"title": "Customer survey"})
    assert created.status_code == 201
    form = created.json()
    assert form["title"] == "Customer survey"
    assert form["status"] == "draft"
    assert form["slug"] is None

    updated = client.patch(f"/api/forms/{form['id']}", json={"title": "Customer feedback",
                                                              "settings": {"welcome": {"enabled": True}}})
    assert updated.status_code == 200
    assert updated.json()["title"] == "Customer feedback"
    assert updated.json()["settings"]["welcome"]["enabled"] is True

    page = client.get("/api/forms", params={"q": "feedback", "sort": "created"})
    assert page.status_code == 200
    assert [item["id"] for item in page.json()["items"]] == [form["id"]]

    deleted = client.delete(f"/api/forms/{form['id']}")
    assert deleted.status_code == 204
    assert client.get(f"/api/forms/{form['id']}").status_code == 404


def test_question_crud_reorder_restore_and_duplicate(client):
    form = client.post("/api/forms", json={"title": "Builder test"}).json()
    form_id = form["id"]
    first = client.post(f"/api/forms/{form_id}/questions", json={"type": "multiple_choice"})
    second = client.post(f"/api/forms/{form_id}/questions", json={"type": "rating"})
    assert first.status_code == 201
    assert second.status_code == 201
    first_question = first.json()
    second_question = second.json()
    assert first_question["config"]["choices"]
    assert second_question["config"]["scale"] == 5

    edited = client.patch(f"/api/forms/{form_id}/questions/{first_question['id']}",
                          json={"title": "Pick a colour", "required": True,
                                "config": {"choices": [{"id": "red", "label": "Red"}],
                                           "multiple": False, "allowOther": True}})
    assert edited.status_code == 200
    assert edited.json()["required"] is True
    assert edited.json()["title"] == "Pick a colour"

    reordered = client.put(f"/api/forms/{form_id}/questions/order",
                           json={"question_ids": [second_question["id"], first_question["id"]]})
    assert reordered.status_code == 200
    assert [question["id"] for question in reordered.json()] == [second_question["id"], first_question["id"]]
    assert client.put(f"/api/forms/{form_id}/questions/order", json={"question_ids": [first_question["id"]]}).status_code == 422

    assert client.delete(f"/api/forms/{form_id}/questions/{second_question['id']}").status_code == 204
    restored = client.post(f"/api/forms/{form_id}/questions/{second_question['id']}/restore")
    assert restored.status_code == 200
    copied = client.post(f"/api/forms/{form_id}/questions/{first_question['id']}/duplicate")
    assert copied.status_code == 201
    assert copied.json()["title"] == "Pick a colour (copy)"

    detail = client.get(f"/api/forms/{form_id}").json()
    assert len(detail["questions"]) == 3


def test_form_duplicate_copies_active_questions_as_draft(client):
    form = client.post("/api/forms", json={"title": "Original"}).json()
    question = client.post(f"/api/forms/{form['id']}/questions", json={"type": "email"}).json()
    duplicate = client.post(f"/api/forms/{form['id']}/duplicate")
    assert duplicate.status_code == 201
    clone = duplicate.json()
    assert clone["title"] == "Original (copy)"
    assert clone["status"] == "draft"
    assert clone["slug"] is None
    assert len(clone["questions"]) == 1
    assert clone["questions"][0]["id"] != question["id"]


def test_creator_scope_and_invalid_question_config(client):
    assert client.get("/api/forms/999").status_code == 404
    form = client.post("/api/forms", json={"title": "Validation"}).json()
    question = client.post(f"/api/forms/{form['id']}/questions", json={"type": "number"}).json()
    response = client.patch(f"/api/forms/{form['id']}/questions/{question['id']}",
                            json={"config": {"min": 10, "max": 2}})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_failed"
    null_required = client.patch(f"/api/forms/{form['id']}/questions/{question['id']}", json={"required": None})
    assert null_required.status_code == 422


def test_payload_limit_returns_structured_413(client):
    response = client.post("/api/forms", content=b"x" * (256 * 1024 + 1),
                           headers={"content-type": "application/json"})
    assert response.status_code == 413
    assert response.json()["error"]["code"] == "payload_too_large"


def test_cors_preflight_allows_deployed_vercel_origin(client):
    response = client.options("/api/forms", headers={
        "Origin": "https://typeform-clone-ten-mu.vercel.app",
        "Access-Control-Request-Method": "GET",
        "Access-Control-Request-Headers": "content-type",
    })
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "https://typeform-clone-ten-mu.vercel.app"

