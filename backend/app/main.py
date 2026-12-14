from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded

from app.core.config import get_settings
from app.core.security import limiter
from app.routers import admin, assistant, auth, campus_core, health, knowledge_base, marketplace, policies

settings = get_settings()

app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    description="Campus OS Backend API — Institutional Knowledge, AI Assistant, Policy Intelligence, and Student Marketplace.",
)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)

app.include_router(health.router)
app.include_router(auth.router)
app.include_router(campus_core.router)
app.include_router(knowledge_base.router)
app.include_router(assistant.router)
app.include_router(policies.router)
app.include_router(marketplace.router)
app.include_router(admin.router)
