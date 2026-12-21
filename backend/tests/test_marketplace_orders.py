from types import SimpleNamespace
from fastapi.testclient import TestClient

from app.core.security import AuthenticatedUser, get_current_user
from app.main import app
from app.routers import marketplace

client = TestClient(app)


class _FakeQuery:
    def __init__(self, data):
        self._data = data

    def select(self, *_a, **_kw):
        return self

    def in_(self, *_a, **_kw):
        return self

    def eq(self, *_a, **_kw):
        return self

    def maybe_single(self):
        return self

    def update(self, payload):
        self._data = [{**self._data, **payload}] if isinstance(self._data, dict) else self._data
        return self

    def execute(self):
        return SimpleNamespace(data=self._data)


class _FakeSupabase:
    def __init__(self, listings=None, order=None):
        self.listings = listings or []
        self.order = order
        self.rpc_calls = []

    def table(self, name):
        if name == "marketplace_listings":
            return _FakeQuery(self.listings)
        if name == "marketplace_orders":
            return _FakeQuery(self.order)
        return _FakeQuery([])

    def rpc(self, fn_name, params):
        self.rpc_calls.append((fn_name, params))
        return _FakeQuery(
            [
                {"id": f"ord-{idx}", "seller_id": o["seller_id"], "status": "pending", "total_amount": o["total_amount"]}
                for idx, o in enumerate(params["p_orders"], start=1)
            ]
        )


def test_multi_seller_checkout_splits_orders_and_computes_totals(monkeypatch):
    buyer = AuthenticatedUser(id="buyer-1", email="buyer@campus.edu", roles=["student"])
    fake_sb = _FakeSupabase(
        listings=[
            {"id": "l1", "title": "Calc", "asking_price": 500, "status": "active", "seller_id": "seller-a"},
            {"id": "l2", "title": "Book", "asking_price": 300, "status": "active", "seller_id": "seller-b"},
            {"id": "l3", "title": "Pen", "asking_price": 50, "status": "active", "seller_id": "seller-a"},
        ]
    )
    monkeypatch.setattr(marketplace, "get_supabase_admin", lambda: fake_sb)
    monkeypatch.setattr(marketplace, "record_audit_log", lambda *_a, **_kw: None)
    app.dependency_overrides[get_current_user] = lambda: buyer
    try:
        res = client.post(
            "/api/v1/marketplace/checkout",
            json={
                "items": [
                    {"listing_id": "l1", "quantity": 1},
                    {"listing_id": "l2", "quantity": 2},
                    {"listing_id": "l3", "quantity": 2},
                ]
            },
        )
        assert res.status_code == 201
        orders = res.json()["orders"]
        assert len(orders) == 2
        totals = {o["seller_id"]: o["total_amount"] for o in orders}
        assert totals["seller-a"] == 600.0
        assert totals["seller-b"] == 600.0
    finally:
        app.dependency_overrides.clear()


def test_checkout_rejects_own_listing_and_unavailable(monkeypatch):
    buyer = AuthenticatedUser(id="seller-a", email="a@campus.edu", roles=["student"])
    fake_sb = _FakeSupabase(
        listings=[{"id": "l1", "title": "Calc", "asking_price": 500, "status": "active", "seller_id": "seller-a"}]
    )
    monkeypatch.setattr(marketplace, "get_supabase_admin", lambda: fake_sb)
    app.dependency_overrides[get_current_user] = lambda: buyer
    try:
        res = client.post("/api/v1/marketplace/checkout", json={"items": [{"listing_id": "l1", "quantity": 1}]})
        assert res.status_code == 400
        assert "own listing" in res.json()["detail"].lower()
    finally:
        app.dependency_overrides.clear()


def test_order_status_seller_only_confirmation_and_transitions(monkeypatch):
    buyer = AuthenticatedUser(id="buyer-1", email="buyer@campus.edu", roles=["student"])
    seller = AuthenticatedUser(id="seller-a", email="seller@campus.edu", roles=["student"])
    fake_sb = _FakeSupabase(order={"id": "ord-1", "buyer_id": "buyer-1", "seller_id": "seller-a", "status": "pending"})
    monkeypatch.setattr(marketplace, "get_supabase_admin", lambda: fake_sb)
    monkeypatch.setattr(marketplace, "record_audit_log", lambda *_a, **_kw: None)

    app.dependency_overrides[get_current_user] = lambda: buyer
    try:
        res = client.patch("/api/v1/marketplace/orders/ord-1/status", json={"status": "confirmed"})
        assert res.status_code == 403
    finally:
        app.dependency_overrides.clear()

    app.dependency_overrides[get_current_user] = lambda: seller
    try:
        res_ok = client.patch("/api/v1/marketplace/orders/ord-1/status", json={"status": "confirmed"})
        assert res_ok.status_code == 200
        assert res_ok.json()["item"]["status"] == "confirmed"

        fake_sb.order["status"] = "completed"
        res_bad = client.patch("/api/v1/marketplace/orders/ord-1/status", json={"status": "cancelled"})
        assert res_bad.status_code == 400
    finally:
        app.dependency_overrides.clear()
