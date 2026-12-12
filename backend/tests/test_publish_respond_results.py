def test_publish_public_submit_idempotency_and_results(client):
    form = client.post("/api/forms", json={"title": "Event survey"}).json()
    form_id = form["id"]
    choice = client.post(f"/api/forms/{form_id}/questions", json={"type": "multiple_choice"}).json()
    email = client.post(f"/api/forms/{form_id}/questions", json={"type": "email"}).json()
    config = {"choices": [{"id": "design", "label": "Design"}, {"id": "eng", "label": "Engineering"}],
              "multiple": False, "allowOther": False}
    client.patch(f"/api/forms/{form_id}/questions/{choice['id']}", json={"config": config, "required": True})

    published = client.post(f"/api/forms/{form_id}/publish")
    assert published.status_code == 200
    publish_data = published.json()
    assert publish_data["status"] == "published"
    slug = publish_data["slug"]

    public_form = client.get(f"/api/public/forms/{slug}")
    assert public_form.status_code == 200
    served_version = public_form.json()["version"]
    assert len(public_form.json()["snapshot"]["questions"]) == 2

    invalid = client.post(f"/api/public/forms/{slug}/responses", json={
        "idempotency_key": "key-invalid-123", "version": served_version,
        "answers": {str(choice["id"]): "invalid", str(email["id"]): "not-an-email"},
    })
    assert invalid.status_code == 422
    assert invalid.json()["error"]["fields"]

    submission = {"idempotency_key": "key-response-123", "version": served_version,
                  "answers": {str(choice["id"]): "design", str(email["id"]): "person@example.com"}}
    response = client.post(f"/api/public/forms/{slug}/responses", json=submission)
    assert response.status_code == 201
    assert client.post(f"/api/public/forms/{slug}/responses", json=submission).json() == response.json()

    page = client.get(f"/api/forms/{form_id}/responses")
    assert page.status_code == 200
    assert len(page.json()["items"]) == 1
    response_id = response.json()["response_id"]
    detail = client.get(f"/api/forms/{form_id}/responses/{response_id}")
    assert detail.status_code == 200
    assert detail.json()["answers"][str(choice["id"])] == "design"
    summary = client.get(f"/api/forms/{form_id}/summary")
    assert summary.status_code == 200
    assert summary.json()["response_count"] == 1

    client.patch(f"/api/forms/{form_id}/questions/{choice['id']}", json={"title": "Updated question"})
    republished = client.post(f"/api/forms/{form_id}/publish").json()
    assert republished["version"] == served_version + 1
    old_response = client.get(f"/api/forms/{form_id}/responses/{response_id}").json()
    assert old_response["version"] == served_version
    assert old_response["snapshot"]["questions"][0]["title"] != "Updated question"

    assert client.post(f"/api/forms/{form_id}/unpublish").status_code == 204
    assert client.get(f"/api/public/forms/{slug}").status_code == 404
