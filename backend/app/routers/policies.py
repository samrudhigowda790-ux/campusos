from dataclasses import asdict
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel

from app.core.security import AuthenticatedUser, get_current_user, limiter
from app.core.supabase_client import get_supabase_admin
from app.services.ai_service import explain_policy_diff
from app.services.policy_diff_service import compute_deterministic_diff

router = APIRouter(prefix="/api/v1/policies", tags=["Policy Intelligence"])


class PolicyCompareRequest(BaseModel):
    base_document_id: str
    target_document_id: str


@router.post("/compare")
@limiter.limit("20/minute")
def compare_policies(
    request: Request,
    payload: PolicyCompareRequest,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> dict:
    if payload.base_document_id == payload.target_document_id:
        raise HTTPException(status_code=400, detail="Select two different document versions to compare.")

    supabase = get_supabase_admin()
    docs_res = (
        supabase.table("documents")
        .select("id, title, version, status")
        .in_("id", [payload.base_document_id, payload.target_document_id])
        .execute()
    )
    docs_by_id = {d["id"]: d for d in (docs_res.data or [])}
    base_doc = docs_by_id.get(payload.base_document_id)
    target_doc = docs_by_id.get(payload.target_document_id)
    if not base_doc or not target_doc:
        raise HTTPException(status_code=404, detail="One or both documents were not found.")

    if not user.is_admin and (base_doc["status"] != "published" or target_doc["status"] != "published"):
        raise HTTPException(status_code=403, detail="Unauthorized to compare unpublished documents.")

    base_chunks = (
        supabase.table("document_chunks")
        .select("content")
        .eq("document_id", payload.base_document_id)
        .order("chunk_index")
        .execute()
    )
    target_chunks = (
        supabase.table("document_chunks")
        .select("content")
        .eq("document_id", payload.target_document_id)
        .order("chunk_index")
        .execute()
    )

    base_text = "\n".join(c["content"] for c in (base_chunks.data or []))
    target_text = "\n".join(c["content"] for c in (target_chunks.data or []))

    diff = compute_deterministic_diff(base_text, target_text)
    diff_dicts = [asdict(item) for item in diff.items]
    explanation = explain_policy_diff(
        f"{base_doc['title']} (v{base_doc['version']})",
        f"{target_doc['title']} (v{target_doc['version']})",
        diff_dicts,
    )

    supabase.table("policy_comparisons").insert(
        {
            "user_id": user.id,
            "base_document_id": payload.base_document_id,
            "target_document_id": payload.target_document_id,
            "added_count": diff.added_count,
            "removed_count": diff.removed_count,
            "modified_count": diff.modified_count,
            "diff_summary_json": {"items": diff_dicts[:50]},
            "ai_explanation": explanation,
        }
    ).execute()

    return {
        "base_document": base_doc,
        "target_document": target_doc,
        "added_count": diff.added_count,
        "removed_count": diff.removed_count,
        "modified_count": diff.modified_count,
        "items": diff_dicts,
        "ai_explanation": explanation,
    }
