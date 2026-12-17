from dataclasses import dataclass
import json
import time
from typing import Annotated
import urllib.request

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from slowapi import Limiter
from slowapi.util import get_remote_address

from app.core.config import get_settings
from app.core.supabase_client import get_supabase_admin

bearer_scheme = HTTPBearer(auto_error=False)
limiter = Limiter(key_func=get_remote_address)

_JWKS_CACHE: dict[str, tuple[float, list[dict]]] = {}
_JWKS_TTL_SECONDS = 300


@dataclass
class AuthenticatedUser:
    id: str
    email: str
    roles: list[str]
    department_id: str | None = None

    @property
    def is_admin(self) -> bool:
        return "admin" in self.roles


def _get_jwks_keys(jwks_url: str) -> list[dict]:
    """Fetch and cache Supabase JWKS public keys."""
    now = time.monotonic()
    cached = _JWKS_CACHE.get(jwks_url)
    if cached and (now - cached[0]) < _JWKS_TTL_SECONDS:
        return cached[1]
    try:
        with urllib.request.urlopen(jwks_url, timeout=5) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        keys = data.get("keys")
        if not isinstance(keys, list):
            raise ValueError("Invalid JWKS payload")
        _JWKS_CACHE[jwks_url] = (now, keys)
        return keys
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Unable to fetch JWKS for token verification.",
        ) from exc


def decode_supabase_jwt(token: str) -> dict:
    """Verify and decode a Supabase JWT using JWKS (ES256) or legacy HS256."""
    settings = get_settings()
    try:
        header = jwt.get_unverified_header(token)
    except JWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token.",
        ) from exc

    alg = header.get("alg")
    if alg == "ES256":
        if not settings.supabase_url:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="SUPABASE_URL is not configured on the backend.",
            )
        base_url = settings.supabase_url.rstrip("/")
        jwks_url = f"{base_url}/auth/v1/.well-known/jwks.json"
        expected_issuer = f"{base_url}/auth/v1"
        keys = _get_jwks_keys(jwks_url)
        kid = header.get("kid")
        matching_key = next((k for k in keys if k.get("kid") == kid), None) if kid else None
        if not matching_key:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or expired authentication token.",
            )
        try:
            return jwt.decode(
                token,
                matching_key,
                algorithms=["ES256"],
                audience="authenticated",
                issuer=expected_issuer,
            )
        except JWTError as exc:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or expired authentication token.",
            ) from exc

    if alg == "HS256":
        if not settings.supabase_jwt_secret:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="SUPABASE_JWT_SECRET is not configured on the backend.",
            )
        try:
            return jwt.decode(
                token,
                settings.supabase_jwt_secret,
                algorithms=["HS256"],
                audience="authenticated",
            )
        except JWTError as exc:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or expired authentication token.",
            ) from exc

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Unsupported authentication token algorithm.",
    )


def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
) -> AuthenticatedUser:
    """Resolve the current authenticated user and their server-side roles."""
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication credentials were not provided.",
        )

    payload = decode_supabase_jwt(credentials.credentials)
    user_id = payload.get("sub")
    email = payload.get("email", "")
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token missing subject claim.",
        )

    supabase = get_supabase_admin()
    profile_res = (
        supabase.table("profiles")
        .select("id, email, department_id, is_active")
        .eq("id", user_id)
        .maybe_single()
        .execute()
    )
    profile = profile_res.data
    if profile and not profile.get("is_active", True):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is deactivated.",
        )

    roles_res = (
        supabase.table("user_roles")
        .select("roles(name)")
        .eq("user_id", user_id)
        .execute()
    )
    roles = [
        row["roles"]["name"]
        for row in (roles_res.data or [])
        if row.get("roles") and row["roles"].get("name")
    ]
    if not roles:
        roles = ["student"]

    return AuthenticatedUser(
        id=user_id,
        email=profile.get("email", email) if profile else email,
        roles=roles,
        department_id=profile.get("department_id") if profile else None,
    )


def require_admin(
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> AuthenticatedUser:
    """Enforce administrator role on the server side."""
    if not user.is_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator privileges required.",
        )
    return user


def get_client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"
