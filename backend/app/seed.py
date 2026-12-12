import json
from datetime import datetime, timedelta, timezone

from sqlalchemy import select

from app.core.config import get_settings
from app.core.db import SessionLocal
from app.models import Answer, AnswerCounter, Creator, Form, FormVersion, Question, Response

SEEDS = [
    {
        "slug": "seed-customer-survey-7mQ2pL",
        "title": "Customer experience survey",
        "settings": {"welcome": {"enabled": True, "title": "We'd love your feedback", "description": "A few quick questions."},
                     "thank_you": {"title": "Thanks for sharing!", "description": "Your feedback helps us improve."},
                     "theme": {"mode": "light", "font": "Inter", "accent": "#0445AF"}},
        "questions": [
            {"type": "multiple_choice", "title": "How did you hear about us?", "required": True,
             "config": {"choices": [{"id": "friend", "label": "A friend"}, {"id": "search", "label": "Search"},
                                     {"id": "social", "label": "Social media"}], "multiple": False, "allowOther": False}},
            {"type": "rating", "title": "How likely are you to recommend us?", "required": True,
             "config": {"scale": 5}},
            {"type": "short_text", "title": "What could we improve?", "required": False, "config": {}},
            {"type": "yes_no", "title": "May we follow up with you?", "required": True, "config": {}},
        ],
        "answers": lambda i: [
            ["friend", 5, ["The setup was easy", "A clearer dashboard would help", "Everything feels polished"][i % 3], i % 2 == 0],
            ["search", 4, ["More templates", "No changes needed", "The editor is intuitive"][i % 3], True],
            ["social", 3 + i % 3, ["Faster loading would be nice", "Love the simple flow", "More themes please"][i % 3], i % 2 == 1],
        ],
    },
    {
        "slug": "seed-event-registration-4xN8bC",
        "title": "Community meetup registration",
        "settings": {"welcome": {"enabled": True, "title": "Join our next meetup", "description": "Tell us how to plan for you."},
                     "thank_you": {"title": "You're on the list!", "description": "We'll be in touch soon."},
                     "theme": {"mode": "light", "font": "Inter", "accent": "#4FB0AE"}},
        "questions": [
            {"type": "short_text", "title": "What name should we put on your badge?", "required": True, "config": {}},
            {"type": "email", "title": "What's your email address?", "required": True, "config": {}},
            {"type": "dropdown", "title": "Which session are you most interested in?", "required": True,
             "config": {"choices": [{"id": "design", "label": "Product design"}, {"id": "engineering", "label": "Engineering"},
                                     {"id": "founders", "label": "Founder stories"}]}},
            {"type": "number", "title": "How many guests are coming with you?", "required": True, "config": {"min": 0, "max": 5}},
            {"type": "long_text", "title": "Any access or dietary notes?", "required": False, "config": {}},
        ],
        "answers": lambda i: [
            [f"Attendee {i + 1}", f"attendee{i + 1}@example.com", ["design", "engineering", "founders"][i % 3], i % 3,
             ["Vegetarian meal, please", "", "Step-free access requested"][i % 3]],
            [f"Guest {i + 1}", f"guest{i + 1}@example.com", ["engineering", "founders", "design"][i % 3], (i + 1) % 3,
             ["", "No dietary requirements", ""][i % 3]],
        ],
    },
]


def seed(session_factory=SessionLocal) -> None:
    settings = get_settings()
    with session_factory() as session, session.begin():
        creator = session.scalar(select(Creator).where(Creator.email == settings.default_creator_email))
        if creator is None:
            creator = Creator(email=settings.default_creator_email, name=settings.default_creator_name)
            session.add(creator)
            session.flush()

        for seed_form in SEEDS:
            if session.scalar(select(Form.id).where(Form.slug == seed_form["slug"])) is not None:
                continue
            form = Form(creator_id=creator.id, title=seed_form["title"], status="published", slug=seed_form["slug"],
                        settings=json.dumps(seed_form["settings"], separators=(",", ":")), response_count=0)
            session.add(form)
            session.flush()

            questions: list[Question] = []
            for position, data in enumerate(seed_form["questions"]):
                question = Question(form_id=form.id, position=position, type=data["type"], title=data["title"],
                                    required=int(data["required"]), config=json.dumps(data["config"], separators=(",", ":")))
                session.add(question)
                questions.append(question)
            session.flush()

            snapshot = {"form_id": form.id, "version": 1, "title": form.title,
                        "settings": seed_form["settings"],
                        "questions": [{"id": q.id, "type": q.type, "title": q.title, "description": q.description,
                                       "required": bool(q.required), "config": json.loads(q.config)} for q in questions]}
            version = FormVersion(form_id=form.id, version_number=1,
                                  snapshot=json.dumps(snapshot, separators=(",", ":")))
            session.add(version)
            session.flush()

            aggregate: dict[tuple[int, str], int] = {}
            answer_templates = seed_form["answers"](0)
            for response_number in range(15):
                values = answer_templates[response_number % len(answer_templates)]
                completed_at = datetime.now(timezone.utc) - timedelta(days=response_number)
                started_at = completed_at - timedelta(minutes=3)
                response = Response(form_id=form.id, version_id=version.id,
                                    idempotency_key=f"seed:{seed_form['slug']}:{response_number}", status="completed",
                                    started_at=started_at.isoformat(timespec="seconds").replace("+00:00", "Z"),
                                    completed_at=completed_at.isoformat(timespec="seconds").replace("+00:00", "Z"))
                session.add(response)
                session.flush()
                for question, value in zip(questions, values, strict=True):
                    session.add(Answer(response_id=response.id, question_id=question.id,
                                       value=json.dumps(value, separators=(",", ":"))))
                    aggregate[(question.id, "_answered")] = aggregate.get((question.id, "_answered"), 0) + 1
                    if question.type == "multiple_choice":
                        bucket = value if isinstance(value, str) else "other"
                        aggregate[(question.id, bucket)] = aggregate.get((question.id, bucket), 0) + 1
                    elif question.type == "dropdown":
                        aggregate[(question.id, value)] = aggregate.get((question.id, value), 0) + 1
                    elif question.type == "yes_no":
                        bucket = "yes" if value else "no"
                        aggregate[(question.id, bucket)] = aggregate.get((question.id, bucket), 0) + 1
                    elif question.type == "rating":
                        aggregate[(question.id, str(value))] = aggregate.get((question.id, str(value)), 0) + 1
            form.response_count = 15
            session.add_all([AnswerCounter(question_id=qid, bucket=bucket, count=count)
                             for (qid, bucket), count in aggregate.items()])


if __name__ == "__main__":
    seed()
    print("Seeded default creator, two published forms, and 30 responses.")

