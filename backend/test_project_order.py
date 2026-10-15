"""Integration tests for persistent, account-scoped project ordering."""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from auth import create_access_token
from database import Base, get_db
from main import app
import models


@pytest.fixture
def order_client():
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(engine)
    sessions = sessionmaker(bind=engine)
    with sessions() as db:
        db.add_all([
            models.User(username="sort-user", hashed_password="unused"),
            models.User(username="other-user", hashed_password="unused"),
        ])
        db.commit()

    def test_db():
        with sessions() as db:
            yield db

    previous = app.dependency_overrides.copy()
    app.dependency_overrides[get_db] = test_db
    with TestClient(app) as client:
        client.headers["Authorization"] = f"Bearer {create_access_token({'sub': 'sort-user'})}"
        yield client
    app.dependency_overrides.clear()
    app.dependency_overrides.update(previous)
    engine.dispose()


def create_projects(client):
    projects = []
    for name in ["First", "Second", "Third"]:
        response = client.post("/api/projects", json={"name": name, "color": "blue"})
        assert response.status_code == 201
        projects.append(response.json()["id"])
    return projects


def test_move_projects_persists_in_both_directions(order_client):
    first, second, third = create_projects(order_client)
    response = order_client.post(f"/api/projects/{third}/move", json={"direction": "up"})
    assert response.status_code == 200
    assert [p["id"] for p in response.json()] == [first, third, second]
    assert [p["id"] for p in order_client.get("/api/projects").json()] == [first, third, second]

    response = order_client.post(f"/api/projects/{first}/move", json={"direction": "down"})
    assert response.status_code == 200
    assert [p["id"] for p in order_client.get("/api/projects").json()] == [third, first, second]


def test_new_project_appends_after_reordering_and_deletion(order_client):
    first, second, third = create_projects(order_client)
    assert order_client.post(f"/api/projects/{third}/move", json={"direction": "up"}).status_code == 200
    assert order_client.delete(f"/api/projects/{first}").status_code == 200
    added = order_client.post("/api/projects", json={"name": "New", "color": "red"}).json()["id"]
    assert [p["id"] for p in order_client.get("/api/projects").json()] == [third, second, added]


def test_move_at_boundaries_keeps_order(order_client):
    first, second, third = create_projects(order_client)
    for project_id, direction in [(first, "up"), (third, "down")]:
        response = order_client.post(f"/api/projects/{project_id}/move", json={"direction": direction})
        assert response.status_code == 200
        assert [p["id"] for p in response.json()] == [first, second, third]


def test_move_rejects_missing_foreign_and_invalid_requests(order_client):
    first, second, third = create_projects(order_client)
    other_headers = {"Authorization": f"Bearer {create_access_token({'sub': 'other-user'})}"}
    foreign = order_client.post(
        "/api/projects", json={"name": "Private", "color": "red"}, headers=other_headers
    ).json()["id"]
    for project_id in [foreign, 99999]:
        assert order_client.post(f"/api/projects/{project_id}/move", json={"direction": "up"}).status_code == 404
    assert order_client.post(f"/api/projects/{second}/move", json={"direction": "sideways"}).status_code == 422
    assert [p["id"] for p in order_client.get("/api/projects").json()] == [first, second, third]
    assert [p["id"] for p in order_client.get("/api/projects", headers=other_headers).json()] == [foreign]
    assert TestClient(app).post(f"/api/projects/{first}/move", json={"direction": "up"}).status_code in (401, 403)


def test_existing_database_is_upgraded_without_losing_projects():
    from database import initialize_database

    engine = create_engine("sqlite://")
    with engine.begin() as connection:
        connection.execute(text("""
            CREATE TABLE projects (
                id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL,
                name VARCHAR NOT NULL, color VARCHAR NOT NULL,
                is_completed INTEGER, created_at DATETIME
            )
        """))
        connection.execute(text("""
            INSERT INTO projects VALUES
            (5, 1, 'Older', 'blue', 0, '2026-01-01'),
            (9, 1, 'Newer', 'red', 0, '2026-01-02')
        """))
    initialize_database(engine)
    initialize_database(engine)
    with sessionmaker(bind=engine)() as db:
        projects = db.query(models.Project).order_by(models.Project.position, models.Project.id).all()
        assert [p.name for p in projects] == ["Older", "Newer"]
        projects[1].position = -1
        db.commit()
    initialize_database(engine)
    with sessionmaker(bind=engine)() as db:
        assert [p.name for p in db.query(models.Project).order_by(models.Project.position, models.Project.id)] == ["Newer", "Older"]
    engine.dispose()
