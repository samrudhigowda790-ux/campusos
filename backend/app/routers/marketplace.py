import uuid
from dataclasses import asdict
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile, status
from pydantic import BaseModel, Field

from app.core.audit import record_audit_log
from app.core.security import AuthenticatedUser, get_client_ip, get_current_user, limiter
from app.core.supabase_client import get_supabase_admin
from app.services.ai_service import extract_invoice_fields
from app.services.image_validator_service import validate_marketplace_image, verify_mandatory_three_views
from app.services.price_estimator_service import ComparableItem, PriceEstimationInput, calculate_fair_price

router = APIRouter(prefix="/api/v1/marketplace", tags=["Campus Marketplace"])

ALLOWED_CATEGORIES = {
    "Textbooks",
    "Study materials",
    "Calculators",
    "Permitted electronics",
    "Accessories",
    "Approved academic equipment",
}


class ListingImageInput(BaseModel):
    view_type: str = Field(..., pattern="^(front|back|side|damage|other)$")
    storage_path: str
    sha256_hash: str
    width: int
    height: int
    blur_score: float
    brightness_score: float
    quality_passed: bool
    quality_notes: str | None = None


class ListingCreateRequest(BaseModel):
    title: str = Field(..., min_length=3, max_length=160)
    description: str = Field(..., min_length=10)
    category: str
    brand: str | None = None
    model: str | None = None
    functional_condition: str = Field(..., pattern="^(like_new|good|fair|needs_repair)$")
    cosmetic_condition: str = Field(..., pattern="^(mint|minor_wear|visible_wear|damaged)$")
    visible_damage: str | None = None
    repairs_history: str | None = None
    missing_accessories: str | None = None
    warranty_info: str | None = None
    usage_months: int | None = Field(None, ge=0, le=240)
    asking_price: float = Field(..., ge=0)
    ai_suggested_price: float | None = None
    price_decision: str = Field("custom_override", pattern="^(accepted_ai|custom_override)$")
    images: list[ListingImageInput]


class PriceEstimateRequest(BaseModel):
    category: str
    brand: str | None = None
    model: str | None = None
    original_purchase_price: float | None = Field(None, ge=0)
    usage_months: int | None = Field(None, ge=0, le=240)
    functional_condition: str = Field(..., pattern="^(like_new|good|fair|needs_repair)$")
    cosmetic_condition: str = Field(..., pattern="^(mint|minor_wear|visible_wear|damaged)$")
    has_visible_damage: bool = False
    has_repairs: bool = False
    missing_accessories: bool = False
    has_active_warranty: bool = False


class ReportListingRequest(BaseModel):
    reason: str = Field(..., min_length=3, max_length=120)
    details: str | None = None


class MessageRequest(BaseModel):
    recipient_id: str
    content: str = Field(..., min_length=1, max_length=1500)


def _attach_signed_image_urls(supabase, listing: dict) -> dict:
    """Attach short-lived signed URLs for listing_images (never purchase_proofs)."""
    images = listing.get("listing_images") or []
    for img in images:
        path = img.get("storage_path")
        if path:
            try:
                signed = supabase.storage.from_("marketplace-images").create_signed_url(path, 3600)
                img["signed_url"] = signed.get("signedURL") or signed.get("signedUrl") or ""
            except Exception:
                img["signed_url"] = ""
    return listing


@router.get("/listings")
def list_listings(
    _: Annotated[AuthenticatedUser, Depends(get_current_user)],
    category: str | None = None,
    q: str | None = Query(None),
    max_price: float | None = Query(None, ge=0),
) -> dict:
    supabase = get_supabase_admin()
    query = (
        supabase.table("marketplace_listings")
        .select("*, listing_images(id, view_type, storage_path, quality_passed), profiles!marketplace_listings_seller_id_fkey(full_name)")
        .eq("status", "active")
        .order("created_at", desc=True)
    )
    if category and category in ALLOWED_CATEGORIES:
        query = query.eq("category", category)
    if max_price is not None:
        query = query.lte("asking_price", max_price)
    res = query.execute()
    items = res.data or []
    if q:
        q_lower = q.lower()
        items = [
            it for it in items
            if q_lower in (it.get("title") or "").lower()
            or q_lower in (it.get("description") or "").lower()
            or q_lower in (it.get("brand") or "").lower()
        ]
    items = [_attach_signed_image_urls(supabase, it) for it in items]
    return {"items": items}


@router.get("/listings/{listing_id}")
def get_listing_detail(
    listing_id: str,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> dict:
    """Public listing detail — NEVER returns private purchase_proofs."""
    supabase = get_supabase_admin()
    res = (
        supabase.table("marketplace_listings")
        .select("*, listing_images(*), price_assessments(*), profiles!marketplace_listings_seller_id_fkey(id, full_name)")
        .eq("id", listing_id)
        .maybe_single()
        .execute()
    )
    listing = res.data
    if not listing:
        raise HTTPException(status_code=404, detail="Listing not found.")
    if listing["status"] != "active" and listing["seller_id"] != user.id and not user.is_admin:
        raise HTTPException(status_code=403, detail="Listing is not publicly available.")
    return {"item": _attach_signed_image_urls(supabase, listing)}


@router.post("/validate-image")
@limiter.limit("30/minute")
async def validate_and_upload_image(
    request: Request,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    file: UploadFile = File(...),
    view_type: str = Form(...),
    existing_hashes: str = Form(""),
) -> dict:
    if view_type not in {"front", "back", "side", "damage", "other"}:
        raise HTTPException(status_code=400, detail="Invalid view_type.")

    raw_bytes = await file.read()
    hashes_set = {h.strip() for h in existing_hashes.split(",") if h.strip()}
    try:
        result = validate_marketplace_image(raw_bytes, existing_hashes=hashes_set)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    storage_path = ""
    signed_url = ""
    if result.passed:
        supabase = get_supabase_admin()
        ext = (file.filename or "photo.jpg").split(".")[-1].lower()
        storage_path = f"listings/{user.id}/{uuid.uuid4()}.{ext}"
        supabase.storage.from_("marketplace-images").upload(
            storage_path, raw_bytes, {"content-type": file.content_type or "image/jpeg"}
        )
        signed = supabase.storage.from_("marketplace-images").create_signed_url(storage_path, 3600)
        signed_url = signed.get("signedURL") or signed.get("signedUrl") or ""

    return {
        "view_type": view_type,
        "storage_path": storage_path,
        "signed_url": signed_url,
        **asdict(result),
    }


@router.post("/invoice-ocr")
@limiter.limit("10/minute")
async def extract_private_invoice(
    request: Request,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    file: UploadFile = File(...),
) -> dict:
    raw_bytes = await file.read()
    if not raw_bytes or len(raw_bytes) > 10 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Invoice file must be non-empty and under 10 MB.")

    mime = file.content_type or "image/jpeg"
    if mime not in {"image/jpeg", "image/png", "image/webp", "application/pdf"}:
        raise HTTPException(status_code=400, detail="Invoice must be JPEG, PNG, WEBP, or PDF.")

    supabase = get_supabase_admin()
    storage_path = f"invoices/{user.id}/{uuid.uuid4()}_{file.filename or 'invoice'}"
    supabase.storage.from_("purchase-proofs").upload(storage_path, raw_bytes, {"content-type": mime})

    extracted = extract_invoice_fields(raw_bytes, mime)
    record_audit_log(
        user.id,
        "invoice_ocr",
        "purchase_proof",
        None,
        {"mime_type": mime},
        get_client_ip(request),
    )
    return {
        "storage_path": storage_path,
        "extracted": extracted,
        "privacy_notice": "This invoice is stored privately and will never appear on public product listings.",
    }


@router.post("/estimate-price")
def estimate_fair_price(
    payload: PriceEstimateRequest,
    _: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> dict:
    if payload.category not in ALLOWED_CATEGORIES:
        raise HTTPException(status_code=400, detail="Unsupported marketplace category.")

    supabase = get_supabase_admin()
    comp_query = supabase.table("comparable_prices").select("price, source_type, condition_grade").eq("category", payload.category)
    if payload.brand:
        comp_query = comp_query.ilike("brand", f"%{payload.brand}%")
    comps_res = comp_query.execute()
    comps = comps_res.data or []

    completed = [
        ComparableItem(price=float(c["price"]), source_type="completed", condition_grade=c["condition_grade"])
        for c in comps if c["source_type"] == "completed"
    ]
    active = [
        ComparableItem(price=float(c["price"]), source_type="active", condition_grade=c["condition_grade"])
        for c in comps if c["source_type"] == "active"
    ]

    result = calculate_fair_price(
        PriceEstimationInput(
            category=payload.category,
            brand=payload.brand,
            model=payload.model,
            original_purchase_price=payload.original_purchase_price,
            usage_months=payload.usage_months,
            functional_condition=payload.functional_condition,
            cosmetic_condition=payload.cosmetic_condition,
            has_visible_damage=payload.has_visible_damage,
            has_repairs=payload.has_repairs,
            missing_accessories=payload.missing_accessories,
            has_active_warranty=payload.has_active_warranty,
            completed_comps=completed,
            active_comps=active,
        )
    )
    return asdict(result)


@router.post("/listings", status_code=status.HTTP_201_CREATED)
@limiter.limit("10/minute")
def create_listing(
    request: Request,
    payload: ListingCreateRequest,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> dict:
    if payload.category not in ALLOWED_CATEGORIES:
        raise HTTPException(status_code=400, detail="Unsupported marketplace category.")

    missing_views = verify_mandatory_three_views([img.view_type for img in payload.images])
    if missing_views:
        raise HTTPException(
            status_code=400,
            detail=f"Mandatory 3-view product capture incomplete. Missing views: {', '.join(missing_views)}.",
        )

    if any(not img.quality_passed for img in payload.images):
        raise HTTPException(status_code=400, detail="All uploaded product photos must pass quality checks.")

    supabase = get_supabase_admin()
    listing_data = {
        "seller_id": user.id,
        "title": payload.title,
        "description": payload.description,
        "category": payload.category,
        "brand": payload.brand,
        "model": payload.model,
        "functional_condition": payload.functional_condition,
        "cosmetic_condition": payload.cosmetic_condition,
        "visible_damage": payload.visible_damage,
        "repairs_history": payload.repairs_history,
        "missing_accessories": payload.missing_accessories,
        "warranty_info": payload.warranty_info,
        "usage_months": payload.usage_months,
        "asking_price": payload.asking_price,
        "ai_suggested_price": payload.ai_suggested_price,
        "price_decision": payload.price_decision,
        "status": "active",
    }
    res = supabase.table("marketplace_listings").insert(listing_data).execute()
    created = res.data[0]

    image_rows = [
        {
            "listing_id": created["id"],
            **img.model_dump(),
        }
        for img in payload.images
    ]
    supabase.table("listing_images").insert(image_rows).execute()
    record_audit_log(
        user.id,
        "create_listing",
        "marketplace_listing",
        created["id"],
        {"category": payload.category},
        get_client_ip(request),
    )
    return {"item": created}


@router.post("/listings/{listing_id}/report", status_code=status.HTTP_201_CREATED)
def report_listing(
    request: Request,
    listing_id: str,
    payload: ReportListingRequest,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> dict:
    supabase = get_supabase_admin()
    res = (
        supabase.table("listing_reports")
        .insert(
            {
                "listing_id": listing_id,
                "reporter_id": user.id,
                "reason": payload.reason,
                "details": payload.details,
            }
        )
        .execute()
    )
    record_audit_log(
        user.id,
        "report_listing",
        "marketplace_listing",
        listing_id,
        {},
        get_client_ip(request),
    )
    return {"item": (res.data or [None])[0]}


class CheckoutItemRequest(BaseModel):
    listing_id: str
    quantity: int = Field(..., ge=1, le=50)


class CheckoutRequest(BaseModel):
    items: list[CheckoutItemRequest] = Field(..., min_length=1, max_length=50)
    notes: str | None = Field(default=None, max_length=500)


class OrderStatusUpdateRequest(BaseModel):
    status: str = Field(..., pattern="^(confirmed|completed|cancelled)$")


@router.post("/checkout", status_code=status.HTTP_201_CREATED)
@limiter.limit("10/minute")
def checkout_cart(
    request: Request,
    payload: CheckoutRequest,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> dict:
    merged_qty: dict[str, int] = {}
    for item in payload.items:
        merged_qty[item.listing_id] = merged_qty.get(item.listing_id, 0) + item.quantity

    supabase = get_supabase_admin()
    listing_ids = list(merged_qty.keys())
    listings_res = (
        supabase.table("marketplace_listings")
        .select("id, title, asking_price, status, seller_id")
        .in_("id", listing_ids)
        .execute()
    )
    listings_by_id = {row["id"]: row for row in (listings_res.data or [])}

    grouped_by_seller: dict[str, list[dict]] = {}
    for lid, qty in merged_qty.items():
        listing = listings_by_id.get(lid)
        if not listing:
            raise HTTPException(status_code=404, detail=f"Listing {lid} not found.")
        if listing["status"] != "active":
            raise HTTPException(status_code=400, detail=f"Listing '{listing['title']}' is not available.")
        if listing["seller_id"] == user.id:
            raise HTTPException(status_code=400, detail=f"Cannot purchase your own listing '{listing['title']}'.")

        unit_price = round(float(listing["asking_price"]), 2)
        line_total = round(unit_price * qty, 2)
        grouped_by_seller.setdefault(listing["seller_id"], []).append(
            {
                "listing_id": lid,
                "listing_title": listing["title"],
                "quantity": qty,
                "unit_price": unit_price,
                "line_total": line_total,
            }
        )

    orders_payload = [
        {
            "seller_id": seller_id,
            "total_amount": round(sum(i["line_total"] for i in items), 2),
            "notes": payload.notes,
            "items": items,
        }
        for seller_id, items in grouped_by_seller.items()
    ]

    rpc_res = supabase.rpc(
        "create_marketplace_orders_atomic",
        {"p_buyer_id": user.id, "p_orders": orders_payload},
    ).execute()
    created_orders = rpc_res.data or []

    record_audit_log(
        user.id,
        "checkout_orders",
        "marketplace_order",
        None,
        {"order_count": len(created_orders)},
        get_client_ip(request),
    )
    return {"orders": created_orders}


@router.get("/orders")
def list_orders(
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    role: str = Query("all", pattern="^(all|buyer|seller)$"),
) -> dict:
    supabase = get_supabase_admin()
    query = supabase.table("marketplace_orders").select(
        "*, marketplace_order_items(*)"
    )
    if role == "buyer":
        query = query.eq("buyer_id", user.id)
    elif role == "seller":
        query = query.eq("seller_id", user.id)
    else:
        query = query.or_(f"buyer_id.eq.{user.id},seller_id.eq.{user.id}")

    res = query.order("created_at", desc=True).limit(100).execute()
    return {"items": res.data or []}


@router.patch("/orders/{order_id}/status")
def update_order_status(
    request: Request,
    order_id: str,
    payload: OrderStatusUpdateRequest,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> dict:
    supabase = get_supabase_admin()
    order_res = supabase.table("marketplace_orders").select("*").eq("id", order_id).maybe_single().execute()
    order = order_res.data
    if not order:
        raise HTTPException(status_code=404, detail="Order not found.")

    is_buyer = order["buyer_id"] == user.id
    is_seller = order["seller_id"] == user.id
    if not (is_buyer or is_seller or user.is_admin):
        raise HTTPException(status_code=403, detail="Not authorized to update this order.")

    current_status = order["status"]
    next_status = payload.status

    if next_status in {"confirmed", "completed"} and not is_seller:
        raise HTTPException(status_code=403, detail="Only the seller can confirm or complete an order.")

    allowed_transitions = {
        "pending": {"confirmed", "cancelled"},
        "confirmed": {"completed", "cancelled"},
        "completed": set(),
        "cancelled": set(),
    }
    if next_status not in allowed_transitions.get(current_status, set()):
        raise HTTPException(
            status_code=400,
            detail=f"Invalid order status transition from '{current_status}' to '{next_status}'.",
        )

    upd_res = (
        supabase.table("marketplace_orders")
        .update({"status": next_status})
        .eq("id", order_id)
        .execute()
    )
    record_audit_log(
        user.id,
        "update_order_status",
        "marketplace_order",
        order_id,
        {"from": current_status, "to": next_status},
        get_client_ip(request),
    )
    return {"item": (upd_res.data or [None])[0]}


@router.get("/listings/{listing_id}/messages")
def get_listing_messages(
    listing_id: str,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> dict:
    supabase = get_supabase_admin()
    res = (
        supabase.table("marketplace_messages")
        .select("*")
        .eq("listing_id", listing_id)
        .or_(f"sender_id.eq.{user.id},recipient_id.eq.{user.id}")
        .order("created_at")
        .execute()
    )
    return {"items": res.data or []}


@router.post("/listings/{listing_id}/messages", status_code=status.HTTP_201_CREATED)
def send_listing_message(
    listing_id: str,
    payload: MessageRequest,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> dict:
    supabase = get_supabase_admin()
    res = (
        supabase.table("marketplace_messages")
        .insert(
            {
                "listing_id": listing_id,
                "sender_id": user.id,
                "recipient_id": payload.recipient_id,
                "content": payload.content,
            }
        )
        .execute()
    )
    return {"item": (res.data or [None])[0]}


class CheckoutItemRequest(BaseModel):
    listing_id: str
    quantity: int = Field(..., ge=1, le=50)


class CheckoutRequest(BaseModel):
    items: list[CheckoutItemRequest] = Field(..., min_length=1, max_length=50)
    notes: str | None = Field(default=None, max_length=500)


class OrderStatusUpdateRequest(BaseModel):
    status: str = Field(..., pattern="^(confirmed|completed|cancelled)$")


@router.post("/checkout", status_code=status.HTTP_201_CREATED)
@limiter.limit("10/minute")
def checkout_cart(
    request: Request,
    payload: CheckoutRequest,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> dict:
    merged_qty: dict[str, int] = {}
    for item in payload.items:
        merged_qty[item.listing_id] = merged_qty.get(item.listing_id, 0) + item.quantity

    supabase = get_supabase_admin()
    listing_ids = list(merged_qty.keys())
    listings_res = (
        supabase.table("marketplace_listings")
        .select("id, title, asking_price, status, seller_id")
        .in_("id", listing_ids)
        .execute()
    )
    listings_by_id = {row["id"]: row for row in (listings_res.data or [])}

    grouped_by_seller: dict[str, list[dict]] = {}
    for lid, qty in merged_qty.items():
        listing = listings_by_id.get(lid)
        if not listing:
            raise HTTPException(status_code=404, detail=f"Listing {lid} not found.")
        if listing["status"] != "active":
            raise HTTPException(status_code=400, detail=f"Listing '{listing['title']}' is not available.")
        if listing["seller_id"] == user.id:
            raise HTTPException(status_code=400, detail=f"Cannot purchase your own listing '{listing['title']}'.")

        unit_price = round(float(listing["asking_price"]), 2)
        line_total = round(unit_price * qty, 2)
        grouped_by_seller.setdefault(listing["seller_id"], []).append(
            {
                "listing_id": lid,
                "listing_title": listing["title"],
                "quantity": qty,
                "unit_price": unit_price,
                "line_total": line_total,
            }
        )

    orders_payload = [
        {
            "seller_id": seller_id,
            "total_amount": round(sum(i["line_total"] for i in items), 2),
            "notes": payload.notes,
            "items": items,
        }
        for seller_id, items in grouped_by_seller.items()
    ]

    rpc_res = supabase.rpc(
        "create_marketplace_orders_atomic",
        {"p_buyer_id": user.id, "p_orders": orders_payload},
    ).execute()
    created_orders = rpc_res.data or []

    record_audit_log(
        user.id,
        "checkout_orders",
        "marketplace_order",
        None,
        {"order_count": len(created_orders)},
        get_client_ip(request),
    )
    return {"orders": created_orders}


@router.get("/orders")
def list_orders(
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    role: str = Query("all", pattern="^(all|buyer|seller)$"),
) -> dict:
    supabase = get_supabase_admin()
    query = supabase.table("marketplace_orders").select(
        "*, marketplace_order_items(*)"
    )
    if role == "buyer":
        query = query.eq("buyer_id", user.id)
    elif role == "seller":
        query = query.eq("seller_id", user.id)
    else:
        query = query.or_(f"buyer_id.eq.{user.id},seller_id.eq.{user.id}")

    res = query.order("created_at", desc=True).limit(100).execute()
    return {"items": res.data or []}


@router.patch("/orders/{order_id}/status")
def update_order_status(
    request: Request,
    order_id: str,
    payload: OrderStatusUpdateRequest,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> dict:
    supabase = get_supabase_admin()
    order_res = supabase.table("marketplace_orders").select("*").eq("id", order_id).maybe_single().execute()
    order = order_res.data
    if not order:
        raise HTTPException(status_code=404, detail="Order not found.")

    is_buyer = order["buyer_id"] == user.id
    is_seller = order["seller_id"] == user.id
    if not (is_buyer or is_seller or user.is_admin):
        raise HTTPException(status_code=403, detail="Not authorized to update this order.")

    current_status = order["status"]
    next_status = payload.status

    if next_status in {"confirmed", "completed"} and not is_seller:
        raise HTTPException(status_code=403, detail="Only the seller can confirm or complete an order.")

    allowed_transitions = {
        "pending": {"confirmed", "cancelled"},
        "confirmed": {"completed", "cancelled"},
        "completed": set(),
        "cancelled": set(),
    }
    if next_status not in allowed_transitions.get(current_status, set()):
        raise HTTPException(
            status_code=400,
            detail=f"Invalid order status transition from '{current_status}' to '{next_status}'.",
        )

    upd_res = (
        supabase.table("marketplace_orders")
        .update({"status": next_status})
        .eq("id", order_id)
        .execute()
    )
    record_audit_log(
        user.id,
        "update_order_status",
        "marketplace_order",
        order_id,
        {"from": current_status, "to": next_status},
        get_client_ip(request),
    )
    return {"item": (upd_res.data or [None])[0]}
