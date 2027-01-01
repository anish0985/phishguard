"""Version 1 API router aggregation."""

from fastapi import APIRouter

from app.api.v1 import admin, auth, scans, users

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(users.router)
api_router.include_router(scans.router)
api_router.include_router(admin.router)
