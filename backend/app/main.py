"""FastAPI application entrypoint with CORS, security headers, and lifecycle management."""

from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.router import api_router
from app.core.config import get_settings
from app.db.session import close_connections, init_dev_database_if_sqlite

settings = get_settings()


@asynccontextmanager
async def lifespan(_: FastAPI):
    await init_dev_database_if_sqlite()
    yield
    await close_connections()


app = FastAPI(
    title="PhishGuard API",
    version="0.1.0",
    description="AI-powered phishing message, URL, and screenshot detection API.",
    openapi_url=f"{settings.API_V1_PREFIX}/openapi.json",
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-CSRF-Token", "X-Guest-Id"],
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next) -> Response:
    """Attach strict defensive security headers to all API responses."""
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "geolocation=(), microphone=(), camera=()"
    if request.url.path in ("/docs", "/redoc", f"{settings.API_V1_PREFIX}/openapi.json"):
        response.headers["Content-Security-Policy"] = (
            "default-src 'self' https://cdn.jsdelivr.net 'unsafe-inline'; img-src 'self' data: https:;"
        )
    else:
        response.headers["Content-Security-Policy"] = (
            "default-src 'none'; frame-ancestors 'none'; base-uri 'none';"
        )
    if settings.ENVIRONMENT == "production":
        response.headers["Strict-Transport-Security"] = "max-age=63072000; includeSubDomains; preload"
    return response


@app.get("/", tags=["Health"])
async def root() -> dict[str, str]:
    """Root API summary endpoint."""
    return {
        "service": settings.APP_NAME,
        "status": "ok",
        "health": "/health",
        "docs": "/docs",
    }


@app.get("/health", tags=["Health"])
async def health_check() -> dict[str, str]:
    """Liveness probe endpoint."""
    return {"status": "ok", "service": settings.APP_NAME}


app.include_router(api_router, prefix=settings.API_V1_PREFIX)
