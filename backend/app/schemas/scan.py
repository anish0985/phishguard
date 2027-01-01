"""Pydantic schemas for scans, history, feedback, and admin views."""

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.scan import FeedbackVerdict, ReviewStatus, ScanInputType, Verdict
from app.models.user import UserRole


class TextScanRequest(BaseModel):
    text: str = Field(min_length=3, max_length=15000)


class UrlScanRequest(BaseModel):
    url: str = Field(min_length=4, max_length=2048)

    @field_validator("url")
    @classmethod
    def validate_url_scheme(cls, value: str) -> str:
        cleaned = value.strip()
        if "://" in cleaned and not cleaned.lower().startswith(("http://", "https://")):
            raise ValueError("Only http:// and https:// URLs are supported.")
        if " " in cleaned:
            raise ValueError("URL must not contain spaces.")
        return cleaned


class ScanHighlightOut(BaseModel):
    start: int
    end: int
    text: str
    category: str
    reason: str
    severity: str


class ScanResultOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    input_type: ScanInputType
    input_hash: str
    content_preview: str | None = None
    verdict: Verdict
    score: float
    confidence: float
    reasons: list[str]
    signals: dict[str, Any]
    recommended_action: str
    model_version: str
    processing_ms: int
    is_flagged: bool
    created_at: datetime
    extracted_text: str | None = None
    guest_scans_remaining: int | None = None


class DashboardStatsOut(BaseModel):
    total_scans: int
    scans_today: int
    threats_blocked: int
    accuracy_feedback_rate: float | None = None


class ScanListResponse(BaseModel):
    items: list[ScanResultOut]
    total: int
    page: int
    page_size: int
    stats: DashboardStatsOut


class BulkDeleteRequest(BaseModel):
    scan_ids: list[uuid.UUID] = Field(min_length=1, max_length=100)


class FeedbackCreateRequest(BaseModel):
    user_verdict: FeedbackVerdict
    comment: str | None = Field(default=None, max_length=1000)


class FeedbackOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    scan_id: uuid.UUID
    user_id: uuid.UUID | None = None
    user_verdict: FeedbackVerdict
    comment: str | None = None
    review_status: ReviewStatus
    created_at: datetime


class AdminUserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: str
    name: str
    role: UserRole
    is_verified: bool
    is_active: bool
    totp_enabled: bool
    created_at: datetime


class AdminUsersResponse(BaseModel):
    items: list[AdminUserOut]
    total: int
    page: int
    page_size: int


class AdminFlaggedResponse(BaseModel):
    flagged_scans: list[ScanResultOut]
    pending_feedback: list[FeedbackOut]


class FeedbackReviewRequest(BaseModel):
    review_status: ReviewStatus


class AdminModelStatsResponse(BaseModel):
    active_model: str
    total_scans: int
    verdict_breakdown: dict[str, int]
    total_feedback: int
    pending_feedback: int
    metrics: dict[str, Any] | None = None
