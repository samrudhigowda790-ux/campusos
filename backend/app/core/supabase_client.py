from fastapi import HTTPException, status
from supabase import Client, create_client

from app.core.config import get_settings


def get_supabase_admin() -> Client:
    """Return a Supabase client authenticated with the service role key."""
    settings = get_settings()
    if not settings.is_supabase_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in backend/.env.",
        )
    return create_client(settings.supabase_url, settings.supabase_service_role_key)
