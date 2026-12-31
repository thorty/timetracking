"""Integration tests for workingtime bookings and absences."""
from datetime import datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from auth import create_access_token
from database import Base, get_db
from main import app
import models
import worktime

NOW = datetime(2026, 3, 11, 12, 0)  # Wednesday
DAY = "2026-03-11"
RANGE = {
    "start": "2026-03-09T00:00:00Z", "end": "2026-03-16T00:00:00Z",
    "first_day": "2026-03-09", "last_day": "2026-03-15",
}


def auth(username):
    return {"Authorization": f"Bearer {create_access_token({'sub': username})}"}


@pytest.fixture
def client(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    sessions = sessionmaker(bind=engine)
    with sessions() as db:
        db.add_all([models.User(username=name, hashed_password="unused") for name in ("me", "other")])
        db.commit()

    def test_db():
        with sessions() as db:
            yield db

    monkeypatch.setattr(worktime, "now", lambda: NOW)
    previous = app.dependency_overrides.copy()
    app.dependency_overrides[get_db] = test_db
    with TestClient(app) as test_client:
        test_client.headers.update(auth("me"))
        yield test_client
    app.dependency_overrides.clear()
    app.dependency_overrides.update(previous)
    engine.dispose()


def book(client, start, end, **kwargs):
    return client.post("/api/worktime/bookings", json={"day": DAY, "start": start, "end": end}, **kwargs)


def state(client, **kwargs):
    return client.get("/api/worktime", params=RANGE, **kwargs).json()


def mark_absent(client, day=DAY):
    next_day = datetime.fromisoformat(day) + timedelta(days=1)
    return client.put(f"/api/worktime/absences/{day}", json={
        "day_start": f"{day}T00:00:00Z", "day_end": f"{next_day.date()}T00:00:00Z",
    })


def test_running_booking_is_persisted_until_stopped(client, monkeypatch):
    assert client.post("/api/worktime/start", json={"day": DAY}).status_code == 201
    assert client.post("/api/worktime/start", json={"day": DAY}).status_code == 409
    assert state(client)["running"] == state(client)["bookings"][0]
    assert state(client)["running"]["start"] == "2026-03-11T12:00:00Z"

    monkeypatch.setattr(worktime, "now", lambda: NOW + timedelta(hours=2))
    assert client.post("/api/worktime/stop").status_code == 204
    assert state(client)["running"] is None
    assert state(client)["bookings"][0]["end"] == "2026-03-11T14:00:00Z"
    assert client.post("/api/worktime/stop").status_code == 409


def test_past_start_time_can_create_a_running_booking(client):
    created = book(client, "2026-03-11T08:00:00Z", None)
    assert created.status_code == 201
    assert state(client)["running"] == created.json()
    assert state(client)["running"]["start"] == "2026-03-11T08:00:00Z"
    assert client.post("/api/worktime/start", json={"day": DAY}).status_code == 409


def test_offsets_are_converted_and_overlaps_rejected(client):
    created = book(client, "2026-03-11T09:00:00+01:00", "2026-03-11T11:00:00+01:00")
    assert created.json()["start"] == "2026-03-11T08:00:00Z"
    assert book(client, "2026-03-11T09:00:00Z", "2026-03-11T11:00:00Z").status_code == 409
    assert book(client, "2026-03-11T10:00:00Z", "2026-03-11T11:00:00Z").status_code == 201
    assert book(client, "2026-03-11T07:00:00Z", "2026-03-11T07:00:00Z").status_code == 400
    assert book(client, "2026-03-11T11:30:00Z", "2026-03-11T13:00:00Z").status_code == 400


def test_edit_keeps_finished_bookings_closed_and_is_account_scoped(client):
    booking = book(client, "2026-03-11T08:00:00Z", "2026-03-11T09:00:00Z").json()
    url = f"/api/worktime/bookings/{booking['id']}"
    body = {"day": DAY, "start": "2026-03-11T07:00:00Z", "end": "2026-03-11T09:30:00Z"}
    assert client.put(url, json={**body, "end": None}).status_code == 400
    assert client.put(url, json=body, headers=auth("other")).status_code == 404
    assert client.delete(url, headers=auth("other")).status_code == 404
    assert state(client, headers=auth("other"))["bookings"] == []
    assert client.put(url, json=body).json()["end"] == "2026-03-11T09:30:00Z"
    assert client.delete(url).status_code == 204
    assert state(client)["bookings"] == []


def test_absence_and_bookings_exclude_each_other(client):
    assert mark_absent(client).status_code == 204
    assert mark_absent(client).status_code == 204
    assert state(client)["absences"] == [DAY]
    assert client.post("/api/worktime/start", json={"day": DAY}).status_code == 409
    assert book(client, "2026-03-11T08:00:00Z", "2026-03-11T09:00:00Z").status_code == 409

    assert client.delete(f"/api/worktime/absences/{DAY}").status_code == 204
    assert book(client, "2026-03-11T08:00:00Z", "2026-03-11T09:00:00Z").status_code == 201
    assert mark_absent(client).status_code == 409
    assert mark_absent(client, "2026-03-20").status_code == 204  # future weekday
    assert mark_absent(client, "2026-03-14").status_code == 400  # Saturday


def test_weekly_hours_default_and_update(client):
    assert state(client)["weekly_hours"] == 40
    assert client.put("/api/worktime/settings", json={"weekly_hours": 0}).status_code == 422
    assert client.put("/api/worktime/settings", json={"weekly_hours": 35}).status_code == 200
    assert state(client)["weekly_hours"] == 35
