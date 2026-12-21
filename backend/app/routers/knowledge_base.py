import uuid
from datetime import datetime, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile, status
from pydantic import BaseModel, Field

from app.core.audit import record_audit_log
from app.core.config import get_settings
from app.core.security import AuthenticatedUser, get_client_ip, get_current_user, limiter, require_admin
from app.core.supabase_client import get_supabase_admin
from app.services.ai_service import generate_embedding
from app.services.document_service import chunk_pages, extract_pages, validate_document_upload

router = APIRouter(prefix="/api/v1", tags=["Knowledge Base & Evidence"])


class DocumentStatusUpdate(BaseModel):
    status: str = Field(..., pattern="^(draft|published|archived|withdrawn)$")


@router.get("/documents")
def list_documents(
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    category: str | None = None,
    department_id: str | None = None,
) -> dict:
    supabase = get_supabase_admin()
    query = supabase.table("documents").select("*, departments(code, name)").order("created_at", desc=True)
    if not user.is_admin:
        query = query.eq("status", "published")
    if category:
        query = query.eq("category", category)
    if department_id:
        query = query.eq("department_id", department_id)
    res = query.execute()
    return {"items": res.data or []}


@router.post("/documents/upload", status_code=status.HTTP_201_CREATED)
@limiter.limit("10/minute")
async def upload_document(
    request: Request,
    admin: Annotated[AuthenticatedUser, Depends(require_admin)],
    file: UploadFile = File(...),
    title: str = Form(...),
    category: str = Form(...),
    version: str = Form("1.0"),
    description: str | None = Form(None),
    department_id: str | None = Form(None),
    publish_now: bool = Form(True),
) -> dict:
    settings = get_settings()
    raw_bytes = await file.read()
    try:
        file_type = validate_document_upload(file.filename or "document.pdf", raw_bytes, settings.max_upload_size_mb)
        pages = extract_pages(file_type, raw_bytes)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    if not pages:
        raise HTTPException(status_code=400, detail="No readable text could be extracted from this document.")

    chunks = chunk_pages(pages)
    doc_id = str(uuid.uuid4())
    storage_path = f"docs/{doc_id}/{file.filename}"
    supabase = get_supabase_admin()

    content_type = (
        "application/pdf"
        if file_type == "pdf"
        else "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    )
    supabase.storage.from_("campus-documents").upload(
        storage_path, raw_bytes, {"content-type": content_type}
    )

    doc_status = "published" if publish_now else "draft"
    doc_record = {
        "id": doc_id,
        "title": title,
        "description": description,
        "category": category,
        "department_id": department_id or None,
        "version": version,
        "status": doc_status,
        "file_path": storage_path,
        "file_name": file.filename or f"document.{file_type}",
        "file_type": file_type,
        "file_size_bytes": len(raw_bytes),
        "page_count": len(pages),
        "uploaded_by": admin.id,
        "published_at": datetime.now(timezone.utc).isoformat() if publish_now else None,
    }
    supabase.table("documents").insert(doc_record).execute()

    chunk_rows = []
    for ch in chunks:
        emb = generate_embedding(ch.content)
        chunk_rows.append(
            {
                "document_id": doc_id,
                "chunk_index": ch.chunk_index,
                "page_number": ch.page_number,
                "section_title": ch.section_title,
                "content": ch.content,
                "token_count": ch.token_count,
                "embedding": emb,
                "embedding_model": settings.embedding_model,
            }
        )
    if chunk_rows:
        supabase.table("document_chunks").insert(chunk_rows).execute()

    if existing.get("file_path") and existing["file_path"] != new_storage_path:
        try:
            supabase.storage.from_("campus-documents").remove([existing["file_path"]])
        except Exception:
            pass

    record_audit_log(
        admin.id,
        "upload_document",
        "document",
        doc_id,
        {"title": title, "chunks": len(chunk_rows), "status": doc_status},
        get_client_ip(request),
    )
    return {"item": doc_record, "chunks_indexed": len(chunk_rows)}


@router.patch("/documents/{doc_id}/status")
def update_document_status(
    doc_id: str,
    payload: DocumentStatusUpdate,
    request: Request,
    admin: Annotated[AuthenticatedUser, Depends(require_admin)],
) -> dict:
    supabase = get_supabase_admin()
    updates: dict = {"status": payload.status}
    if payload.status == "published":
        updates["published_at"] = datetime.now(timezone.utc).isoformat()
    res = supabase.table("documents").update(updates).eq("id", doc_id).execute()
    if not res.data:
        raise HTTPException(status_code=404, detail="Document not found.")
    record_audit_log(admin.id, "update_document_status", "document", doc_id, updates, get_client_ip(request))
    return {"item": res.data[0]}


@router.get("/documents/{doc_id}/download")
def get_document_signed_url(
    request: Request,
    doc_id: str,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> dict:
    supabase = get_supabase_admin()
    doc_res = supabase.table("documents").select("id, status, file_path, title").eq("id", doc_id).maybe_single().execute()
    doc = doc_res.data
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    if doc["status"] != "published" and not user.is_admin:
        raise HTTPException(status_code=403, detail="You are not authorized to access this document.")

    signed = supabase.storage.from_("campus-documents").create_signed_url(doc["file_path"], 300)
    record_audit_log(
        user.id,
        "download_document",
        "document",
        doc_id,
        {"title": doc.get("title")},
        get_client_ip(request),
    )
    return {"signed_url": signed.get("signedURL") or signed.get("signedUrl"), "expires_in_seconds": 300}


@router.post("/documents/{doc_id}/replace")
@limiter.limit("10/minute")
async def replace_document(
    request: Request,
    doc_id: str,
    admin: Annotated[AuthenticatedUser, Depends(require_admin)],
    file: UploadFile = File(...),
    version: str | None = Form(None),
) -> dict:
    supabase = get_supabase_admin()
    existing_res = supabase.table("documents").select("id, title, file_path, version").eq("id", doc_id).maybe_single().execute()
    existing = existing_res.data
    if not existing:
        raise HTTPException(status_code=404, detail="Document not found.")

    settings = get_settings()
    raw_bytes = await file.read()
    try:
        file_type = validate_document_upload(file.filename or "document.pdf", raw_bytes, settings.max_upload_size_mb)
        pages = extract_pages(file_type, raw_bytes)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    if not pages:
        raise HTTPException(status_code=400, detail="No readable text could be extracted from this document.")

    chunks = chunk_pages(pages)
    new_storage_path = f"docs/{doc_id}/{uuid.uuid4()}_{file.filename or f'document.{file_type}'}"
    content_type = (
        "application/pdf"
        if file_type == "pdf"
        else "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    )
    supabase.storage.from_("campus-documents").upload(new_storage_path, raw_bytes, {"content-type": content_type})

    updates = {
        "file_path": new_storage_path,
        "file_name": file.filename or f"document.{file_type}",
        "file_type": file_type,
        "file_size_bytes": len(raw_bytes),
        "page_count": len(pages),
        "version": version or existing.get("version") or "1.0",
    }
    doc_res = supabase.table("documents").update(updates).eq("id", doc_id).execute()

    supabase.table("document_chunks").delete().eq("document_id", doc_id).execute()
    chunk_rows = [
        {
            "document_id": doc_id,
            "chunk_index": ch.chunk_index,
            "page_number": ch.page_number,
            "section_title": ch.section_title,
            "content": ch.content,
            "token_count": ch.token_count,
            "embedding": generate_embedding(ch.content),
            "embedding_model": settings.embedding_model,
        }
        for ch in chunks
    ]
    if chunk_rows:
        supabase.table("document_chunks").insert(chunk_rows).execute()

    if existing.get("file_path") and existing["file_path"] != new_storage_path:
        try:
            supabase.storage.from_("campus-documents").remove([existing["file_path"]])
        except Exception:
            pass

    record_audit_log(
        admin.id,
        "replace_document",
        "document",
        doc_id,
        {"title": existing.get("title"), "chunks": len(chunk_rows)},
        get_client_ip(request),
    )
    return {"item": (doc_res.data or [None])[0], "chunks_indexed": len(chunk_rows)}


@router.delete("/documents/{doc_id}")
def delete_document(
    request: Request,
    doc_id: str,
    admin: Annotated[AuthenticatedUser, Depends(require_admin)],
) -> dict:
    supabase = get_supabase_admin()
    existing_res = supabase.table("documents").select("id, title, file_path").eq("id", doc_id).maybe_single().execute()
    existing = existing_res.data
    if not existing:
        raise HTTPException(status_code=404, detail="Document not found.")

    supabase.table("document_chunks").delete().eq("document_id", doc_id).execute()
    if existing.get("file_path"):
        try:
            supabase.storage.from_("campus-documents").remove([existing["file_path"]])
        except Exception:
            pass
    supabase.table("documents").delete().eq("id", doc_id).execute()

    record_audit_log(
        admin.id,
        "delete_document",
        "document",
        doc_id,
        {"title": existing.get("title")},
        get_client_ip(request),
    )
    return {"deleted": True, "id": doc_id}
