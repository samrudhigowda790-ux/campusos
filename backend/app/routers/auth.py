from typing import Annotated
from fastapi import APIRouter, Depends

from app.core.security import AuthenticatedUser, get_current_user

router = APIRouter(prefix="/api/v1/auth", tags=["Authentication"])


@router.get("/me")
def get_me(user: Annotated[AuthenticatedUser, Depends(get_current_user)]) -> dict:
    return {
        "id": user.id,
        "email": user.email,
        "roles": user.roles,
        "is_admin": user.is_admin,
        "department_id": user.department_id,
    }
