from typing import Any
from app.core.supabase_client import get_supabase_admin


def record_audit_log(
    actor_id: str | None,
    action: str,
    resource_type: str,
    resource_id: str | None = None,
    details: dict[str, Any] | None = None,
    ip_address: str | None = None,
) -> None:
    """Write an immutable audit log entry without blocking primary operations on transient errors."""
    try:
        supabase = get_supabase_admin()
        supabase.table("audit_logs").insert(
            {
                "actor_id": actor_id,
                "action": action,
                "resource_type": resource_type,
                "resource_id": resource_id,
                "details_json": details or {},
                "ip_address": ip_address,
            }
        ).execute()
    except Exception:
        # Never leak internal DB exceptions from non-critical audit writes
        pass
