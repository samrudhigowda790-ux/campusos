from fastapi.testclient import TestClient

from app.core.security import AuthenticatedUser, get_current_user
from app.main import app
from app.services.ai_service import generate_rag_answer
from app.services.document_service import validate_document_upload


client = TestClient(app)


def test_health_endpoint():
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"


def test_unauthenticated_requests_rejected():
    assert client.get("/api/v1/auth/me").status_code == 401
    assert client.get("/api/v1/admin/overview").status_code == 401
    assert client.get("/api/v1/marketplace/listings").status_code == 401


def test_student_blocked_from_admin_endpoints():
    student = AuthenticatedUser(id="user-1", email="student@campus.edu", roles=["student"])
    app.dependency_overrides[get_current_user] = lambda: student
    try:
        res = client.get("/api/v1/admin/overview")
        assert res.status_code == 403
        res_metrics = client.get("/api/v1/admin/ai-metrics")
        assert res_metrics.status_code == 403
    finally:
        app.dependency_overrides.clear()


def test_document_upload_rejects_invalid_magic_bytes():
    try:
        validate_document_upload("malicious.pdf", b"not-a-real-pdf")
        assert False, "Expected ValueError"
    except ValueError as exc:
        assert "signature" in str(exc).lower()


def test_rag_insufficient_evidence_refusal():
    rag = generate_rag_answer("What is the secret Wi-Fi password?", [])
    assert rag.insufficient_evidence is True
    assert "could not find" in rag.answer.lower()


def test_create_listing_requires_three_views():
    student = AuthenticatedUser(id="user-1", email="student@campus.edu", roles=["student"])
    app.dependency_overrides[get_current_user] = lambda: student
    try:
        res = client.post(
            "/api/v1/marketplace/listings",
            json={
                "title": "Casio fx-991EX Calculator",
                "description": "Used for two semesters, works perfectly.",
                "category": "Calculators",
                "functional_condition": "good",
                "cosmetic_condition": "minor_wear",
                "asking_price": 800,
                "images": [
                    {
                        "view_type": "front",
                        "storage_path": "listings/u1/front.jpg",
                        "sha256_hash": "abc",
                        "width": 640,
                        "height": 480,
                        "blur_score": 100.0,
                        "brightness_score": 120.0,
                        "quality_passed": True,
                    }
                ],
            },
        )
        assert res.status_code == 400
        assert "Missing views" in res.json()["detail"]
    finally:
        app.dependency_overrides.clear()
