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


def _make_ec_jwk_and_pem():
    import base64
    from cryptography.hazmat.primitives.asymmetric import ec
    from cryptography.hazmat.primitives import serialization

    priv = ec.generate_private_key(ec.SECP256R1())
    pub_nums = priv.public_key().public_numbers()
    b64 = lambda n: base64.urlsafe_b64encode(n.to_bytes(32, "big")).rstrip(b"=").decode("ascii")
    jwk = {"kty": "EC", "crv": "P-256", "kid": "test-kid-1", "alg": "ES256", "x": b64(pub_nums.x), "y": b64(pub_nums.y)}
    pem = priv.private_bytes(
        serialization.Encoding.PEM,
        serialization.PrivateFormat.PKCS8,
        serialization.NoEncryption(),
    )
    return jwk, pem


def test_es256_jwks_valid_and_invalid_tokens(monkeypatch):
    import time
    from types import SimpleNamespace
    from fastapi import HTTPException
    from jose import jwt
    from app.core import security

    jwk, pem = _make_ec_jwk_and_pem()
    fake_settings = SimpleNamespace(
        supabase_url="https://example.supabase.co",
        supabase_jwt_secret="legacy-secret",
    )
    monkeypatch.setattr(security, "get_settings", lambda: fake_settings)
    monkeypatch.setattr(security, "_get_jwks_keys", lambda _url: [jwk])

    now = int(time.time())
    valid_token = jwt.encode(
        {"sub": "user-123", "aud": "authenticated", "iss": "https://example.supabase.co/auth/v1", "exp": now + 300},
        pem,
        algorithm="ES256",
        headers={"kid": "test-kid-1"},
    )
    payload = security.decode_supabase_jwt(valid_token)
    assert payload["sub"] == "user-123"

    # Expired token -> 401
    expired_token = jwt.encode(
        {"sub": "user-123", "aud": "authenticated", "iss": "https://example.supabase.co/auth/v1", "exp": now - 10},
        pem,
        algorithm="ES256",
        headers={"kid": "test-kid-1"},
    )
    try:
        security.decode_supabase_jwt(expired_token)
        assert False, "Expected 401 for expired token"
    except HTTPException as exc:
        assert exc.status_code == 401

    # Tampered signature -> 401
    parts = valid_token.split(".")
    tampered = f"{parts[0]}.{parts[1]}.AAAA"
    try:
        security.decode_supabase_jwt(tampered)
        assert False, "Expected 401 for tampered token"
    except HTTPException as exc:
        assert exc.status_code == 401

    # Unsupported algorithm -> 401
    hs_none = jwt.encode({"sub": "user-123"}, "secret", algorithm="HS512")
    try:
        security.decode_supabase_jwt(hs_none)
        assert False, "Expected 401 for unsupported algorithm"
    except HTTPException as exc:
        assert exc.status_code == 401


def test_jwks_fetch_failure_returns_503(monkeypatch):
    import time
    from types import SimpleNamespace
    from fastapi import HTTPException
    from jose import jwt
    from app.core import security

    _, pem = _make_ec_jwk_and_pem()
    fake_settings = SimpleNamespace(supabase_url="https://example.supabase.co", supabase_jwt_secret="")
    monkeypatch.setattr(security, "get_settings", lambda: fake_settings)
    security._JWKS_CACHE.clear()
    monkeypatch.setattr(security.urllib.request, "urlopen", lambda *a, **kw: (_ for _ in ()).throw(OSError("network")))

    token = jwt.encode(
        {"sub": "user-123", "aud": "authenticated", "iss": "https://example.supabase.co/auth/v1", "exp": int(time.time()) + 300},
        pem,
        algorithm="ES256",
        headers={"kid": "test-kid-1"},
    )
    try:
        security.decode_supabase_jwt(token)
        assert False, "Expected 503 on JWKS fetch failure"
    except HTTPException as exc:
        assert exc.status_code == 503
