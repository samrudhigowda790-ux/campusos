from typing import Annotated
from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field

from app.core.audit import record_audit_log
from app.core.security import AuthenticatedUser, get_client_ip, get_current_user, require_admin
from app.core.supabase_client import get_supabase_admin

router = APIRouter(prefix="/api/v1", tags=["Campus Core"])


class AnnouncementCreate(BaseModel):
    title: str = Field(..., min_length=3, max_length=200)
    content: str = Field(..., min_length=5)
    priority: str = Field("normal", pattern="^(normal|urgent|critical)$")
    department_id: str | None = None
    is_published: bool = True


class AnnouncementUpdate(BaseModel):
    title: str | None = None
    content: str | None = None
    priority: str | None = Field(None, pattern="^(normal|urgent|critical)$")
    is_published: bool | None = None


class EventCreate(BaseModel):
    title: str = Field(..., min_length=3, max_length=200)
    description: str | None = None
    event_type: str = Field("event", pattern="^(event|deadline|exam|workshop)$")
    location: str | None = None
    starts_at: str
    ends_at: str | None = None
    department_id: str | None = None
    is_published: bool = True


@router.get("/departments")
def list_departments(_: Annotated[AuthenticatedUser, Depends(get_current_user)]) -> dict:
    supabase = get_supabase_admin()
    res = supabase.table("departments").select("*").order("code").execute()
    return {"items": res.data or []}


@router.get("/announcements")
def list_announcements(
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    department_id: str | None = None,
) -> dict:
    supabase = get_supabase_admin()
    query = supabase.table("announcements").select("*, departments(code, name)").order("created_at", desc=True)
    if not user.is_admin:
        query = query.eq("is_published", True)
    if department_id:
        query = query.eq("department_id", department_id)
    res = query.execute()
    return {"items": res.data or []}


@router.post("/announcements", status_code=status.HTTP_201_CREATED)
def create_announcement(
    payload: AnnouncementCreate,
    request: Request,
    admin: Annotated[AuthenticatedUser, Depends(require_admin)],
) -> dict:
    supabase = get_supabase_admin()
    data = payload.model_dump()
    data["created_by"] = admin.id
    if payload.is_published:
        from datetime import datetime, timezone
        data["published_at"] = datetime.now(timezone.utc).isoformat()
    res = supabase.table("announcements").insert(data).execute()
    created = (res.data or [None])[0]
    if not created:
        raise HTTPException(status_code=500, detail="Failed to create announcement.")
    record_audit_log(admin.id, "create_announcement", "announcement", created["id"], {"title": payload.title}, get_client_ip(request))
    return {"item": created}


@router.patch("/announcements/{announcement_id}")
def update_announcement(
    announcement_id: str,
    payload: AnnouncementUpdate,
    request: Request,
    admin: Annotated[AuthenticatedUser, Depends(require_admin)],
) -> dict:
    supabase = get_supabase_admin()
    updates = {k: v for k, v in payload.model_dump().items() if v is not None}
    if not updates:
        raise HTTPException(status_code=400, detail="No fields provided for update.")
    res = supabase.table("announcements").update(updates).eq("id", announcement_id).execute()
    if not res.data:
        raise HTTPException(status_code=404, detail="Announcement not found.")
    record_audit_log(admin.id, "update_announcement", "announcement", announcement_id, updates, get_client_ip(request))
    return {"item": res.data[0]}


@router.delete("/announcements/{announcement_id}")
def delete_announcement(
    announcement_id: str,
    request: Request,
    admin: Annotated[AuthenticatedUser, Depends(require_admin)],
) -> dict:
    supabase = get_supabase_admin()
    supabase.table("announcements").delete().eq("id", announcement_id).execute()
    record_audit_log(admin.id, "delete_announcement", "announcement", announcement_id, {}, get_client_ip(request))
    return {"deleted": True}


@router.get("/events")
def list_events(user: Annotated[AuthenticatedUser, Depends(get_current_user)]) -> dict:
    supabase = get_supabase_admin()
    query = supabase.table("events").select("*, departments(code, name)").order("starts_at")
    if not user.is_admin:
        query = query.eq("is_published", True)
    res = query.execute()
    return {"items": res.data or []}


@router.post("/events", status_code=status.HTTP_201_CREATED)
def create_event(
    payload: EventCreate,
    request: Request,
    admin: Annotated[AuthenticatedUser, Depends(require_admin)],
) -> dict:
    supabase = get_supabase_admin()
    data = payload.model_dump()
    data["created_by"] = admin.id
    res = supabase.table("events").insert(data).execute()
    created = (res.data or [None])[0]
    if not created:
        raise HTTPException(status_code=500, detail="Failed to create event.")
    record_audit_log(admin.id, "create_event", "event", created["id"], {"title": payload.title}, get_client_ip(request))
    return {"item": created}


@router.delete("/events/{event_id}")
def delete_event(
    event_id: str,
    request: Request,
    admin: Annotated[AuthenticatedUser, Depends(require_admin)],
) -> dict:
    supabase = get_supabase_admin()
    supabase.table("events").delete().eq("id", event_id).execute()
    record_audit_log(admin.id, "delete_event", "event", event_id, {}, get_client_ip(request))
    return {"deleted": True}
