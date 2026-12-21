from typing import Annotated
from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field

from app.core.security import AuthenticatedUser, get_current_user, limiter
from app.core.supabase_client import get_supabase_admin
from app.services.ai_service import generate_embedding, generate_rag_answer

router = APIRouter(prefix="/api/v1/chat", tags=["AI Campus Assistant"])


class AskQuestionRequest(BaseModel):
    question: str = Field(..., min_length=2, max_length=2000)
    session_id: str | None = None


class FeedbackRequest(BaseModel):
    message_id: str
    rating: str = Field(..., pattern="^(up|down)$")
    comment: str | None = None


@router.get("/sessions")
def list_sessions(user: Annotated[AuthenticatedUser, Depends(get_current_user)]) -> dict:
    supabase = get_supabase_admin()
    res = (
        supabase.table("chat_sessions")
        .select("*")
        .eq("user_id", user.id)
        .order("updated_at", desc=True)
        .execute()
    )
    return {"items": res.data or []}


@router.get("/sessions/{session_id}/messages")
def get_session_messages(
    session_id: str,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> dict:
    supabase = get_supabase_admin()
    sess = (
        supabase.table("chat_sessions")
        .select("id, user_id")
        .eq("id", session_id)
        .maybe_single()
        .execute()
    )
    if not sess.data or (sess.data["user_id"] != user.id and not user.is_admin):
        raise HTTPException(status_code=404, detail="Chat session not found.")

    msgs = (
        supabase.table("chat_messages")
        .select("*, citations(*, documents(title, version, category))")
        .eq("session_id", session_id)
        .order("created_at")
        .execute()
    )
    return {"items": msgs.data or []}


@router.post("/ask")
@limiter.limit("20/minute")
def ask_assistant(
    request: Request,
    payload: AskQuestionRequest,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> dict:
    supabase = get_supabase_admin()
    session_id = payload.session_id

    if not session_id:
        sess_res = (
            supabase.table("chat_sessions")
            .insert({"user_id": user.id, "title": payload.question[:60]})
            .execute()
        )
        session_id = sess_res.data[0]["id"]
    else:
        sess = supabase.table("chat_sessions").select("user_id").eq("id", session_id).maybe_single().execute()
        if not sess.data or sess.data["user_id"] != user.id:
            raise HTTPException(status_code=403, detail="Access denied to chat session.")

    supabase.table("chat_messages").insert(
        {"session_id": session_id, "role": "user", "content": payload.question}
    ).execute()

    query_emb = generate_embedding(payload.question, is_query=True)
    rpc_res = supabase.rpc(
        "match_document_chunks",
        {
            "query_embedding": query_emb,
            "query_text": payload.question,
            "match_count": 6,
            "filter_department_id": None,
        },
    ).execute()
    chunks = rpc_res.data or []

    rag = generate_rag_answer(payload.question, chunks)
    assistant_msg_res = (
        supabase.table("chat_messages")
        .insert(
            {
                "session_id": session_id,
                "role": "assistant",
                "content": rag.answer,
                "insufficient_evidence": rag.insufficient_evidence,
                "latency_ms": rag.latency_ms,
                "token_usage": rag.token_usage,
            }
        )
        .execute()
    )
    assistant_msg = assistant_msg_res.data[0]

    citations_to_save = [
        {
            "message_id": assistant_msg["id"],
            "document_id": ch["document_id"],
            "chunk_id": ch["chunk_id"],
            "page_number": ch.get("page_number", 1),
            "excerpt": (ch.get("content") or "")[:320],
            "similarity_score": ch.get("hybrid_score"),
        }
        for ch in chunks
    ]
    if citations_to_save:
        supabase.table("citations").insert(citations_to_save).execute()

    return {
        "session_id": session_id,
        "message": assistant_msg,
        "citations": chunks,
    }


@router.post("/feedback", status_code=status.HTTP_201_CREATED)
def submit_feedback(
    payload: FeedbackRequest,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> dict:
    supabase = get_supabase_admin()
    res = (
        supabase.table("feedback")
        .insert(
            {
                "user_id": user.id,
                "message_id": payload.message_id,
                "rating": payload.rating,
                "comment": payload.comment,
            }
        )
        .execute()
    )
    return {"item": (res.data or [None])[0]}
