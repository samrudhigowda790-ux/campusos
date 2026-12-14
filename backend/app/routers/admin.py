from typing import Annotated
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from app.core.audit import record_audit_log
from app.core.security import AuthenticatedUser, get_client_ip, require_admin
from app.core.supabase_client import get_supabase_admin

router = APIRouter(prefix="/api/v1/admin", tags=["Administrator"])


class RoleUpdateRequest(BaseModel):
    role_name: str = Field(..., pattern="^(student|admin)$")


class ReportModerationRequest(BaseModel):
    status: str = Field(..., pattern="^(reviewed|resolved|dismissed)$")
    remove_listing: bool = False


@router.get("/overview")
def get_admin_overview(admin: Annotated[AuthenticatedUser, Depends(require_admin)]) -> dict:
    supabase = get_supabase_admin()
    users_count = supabase.table("profiles").select("id", count="exact").execute().count or 0
    docs_count = supabase.table("documents").select("id", count="exact").execute().count or 0
    listings_count = supabase.table("marketplace_listings").select("id", count="exact").execute().count or 0
    open_reports = (
        supabase.table("listing_reports").select("id", count="exact").eq("status", "open").execute().count or 0
    )
    return {
        "admin_email": admin.email,
        "total_users": users_count,
        "total_documents": docs_count,
        "total_listings": listings_count,
        "open_reports": open_reports,
    }


@router.get("/ai-metrics")
def get_ai_performance_metrics(_: Annotated[AuthenticatedUser, Depends(require_admin)]) -> dict:
    """Compute real AI Performance Lab metrics from recorded chat_messages and feedback."""
    supabase = get_supabase_admin()
    msgs = (
        supabase.table("chat_messages")
        .select("insufficient_evidence, latency_ms, token_usage")
        .eq("role", "assistant")
        .execute()
    ).data or []

    feedbacks = (
        supabase.table("feedback")
        .select("rating, groundedness_score, citation_validity_score, retrieval_relevance_score, completeness_score")
        .execute()
    ).data or []

    total_responses = len(msgs)
    latencies = [m["latency_ms"] for m in msgs if m.get("latency_ms") is not None]
    tokens = [m["token_usage"] or 0 for m in msgs]
    insufficient_count = sum(1 for m in msgs if m.get("insufficient_evidence"))

    def _avg(values: list[float]) -> float | None:
        return round(sum(values) / len(values), 3) if values else None

    groundedness = _avg([f["groundedness_score"] for f in feedbacks if f.get("groundedness_score") is not None])
    citation_validity = _avg([f["citation_validity_score"] for f in feedbacks if f.get("citation_validity_score") is not None])
    retrieval_relevance = _avg([f["retrieval_relevance_score"] for f in feedbacks if f.get("retrieval_relevance_score") is not None])
    completeness = _avg([f["completeness_score"] for f in feedbacks if f.get("completeness_score") is not None])

    thumbs_up = sum(1 for f in feedbacks if f.get("rating") == "up")
    thumbs_down = sum(1 for f in feedbacks if f.get("rating") == "down")

    return {
        "total_responses": total_responses,
        "avg_latency_ms": round(sum(latencies) / len(latencies), 1) if latencies else None,
        "insufficient_evidence_rate": round(insufficient_count / total_responses, 3) if total_responses else None,
        "total_tokens_used": sum(tokens),
        "feedback_summary": {
            "total": len(feedbacks),
            "thumbs_up": thumbs_up,
            "thumbs_down": thumbs_down,
        },
        "quality_scores": {
            "groundedness": groundedness,
            "citation_validity": citation_validity,
            "retrieval_relevance": retrieval_relevance,
            "completeness": completeness,
        },
    }


@router.get("/users")
def list_users(_: Annotated[AuthenticatedUser, Depends(require_admin)]) -> dict:
    supabase = get_supabase_admin()
    res = supabase.table("profiles").select("*, departments(code, name), user_roles(roles(name))").order("created_at", desc=True).execute()
    return {"items": res.data or []}


@router.patch("/users/{user_id}/role")
def update_user_role(
    user_id: str,
    payload: RoleUpdateRequest,
    request: Request,
    admin: Annotated[AuthenticatedUser, Depends(require_admin)],
) -> dict:
    supabase = get_supabase_admin()
    role_res = supabase.table("roles").select("id").eq("name", payload.role_name).maybe_single().execute()
    if not role_res.data:
        raise HTTPException(status_code=404, detail="Role not found.")

    role_id = role_res.data["id"]
    supabase.table("user_roles").delete().eq("user_id", user_id).execute()
    supabase.table("user_roles").insert(
        {"user_id": user_id, "role_id": role_id, "assigned_by": admin.id}
    ).execute()

    record_audit_log(admin.id, "assign_role", "user", user_id, {"role": payload.role_name}, get_client_ip(request))
    return {"user_id": user_id, "role": payload.role_name}


@router.get("/reports")
def list_reports(_: Annotated[AuthenticatedUser, Depends(require_admin)]) -> dict:
    supabase = get_supabase_admin()
    res = (
        supabase.table("listing_reports")
        .select("*, marketplace_listings(id, title, status, seller_id)")
        .order("created_at", desc=True)
        .execute()
    )
    return {"items": res.data or []}


@router.patch("/reports/{report_id}")
def moderate_report(
    report_id: str,
    payload: ReportModerationRequest,
    request: Request,
    admin: Annotated[AuthenticatedUser, Depends(require_admin)],
) -> dict:
    supabase = get_supabase_admin()
    res = (
        supabase.table("listing_reports")
        .update({"status": payload.status, "reviewed_by": admin.id})
        .eq("id", report_id)
        .execute()
    )
    if not res.data:
        raise HTTPException(status_code=404, detail="Report not found.")

    report = res.data[0]
    if payload.remove_listing:
        supabase.table("marketplace_listings").update({"status": "removed"}).eq("id", report["listing_id"]).execute()

    record_audit_log(
        admin.id,
        "moderate_report",
        "listing_report",
        report_id,
        {"status": payload.status, "remove_listing": payload.remove_listing},
        get_client_ip(request),
    )
    return {"item": report}


@router.get("/audit-logs")
def list_audit_logs(_: Annotated[AuthenticatedUser, Depends(require_admin)]) -> dict:
    supabase = get_supabase_admin()
    res = supabase.table("audit_logs").select("*").order("created_at", desc=True).limit(100).execute()
    return {"items": res.data or []}
