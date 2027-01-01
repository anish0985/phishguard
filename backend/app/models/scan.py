"""Scan and user feedback ORM models."""

import enum
import uuid
from datetime import UTC, datetime

from sqlalchemy import (
    Boolean,
    DateTime,
    Enum,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, JSONBType


class ScanInputType(enum.StrEnum):
    TEXT = "text"
    URL = "url"
    IMAGE = "image"


class Verdict(enum.StrEnum):
    SAFE = "safe"
    SUSPICIOUS = "suspicious"
    PHISHING = "phishing"


class FeedbackVerdict(enum.StrEnum):
    SAFE = "safe"
    PHISHING = "phishing"


class ReviewStatus(enum.StrEnum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"


class Scan(Base):
    """Persisted scan verdict, signals, and privacy-respecting input metadata."""

    __tablename__ = "scans"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    guest_fingerprint_hash: Mapped[str | None] = mapped_column(String(64), index=True, nullable=True)

    input_type: Mapped[ScanInputType] = mapped_column(
        Enum(ScanInputType, native_enum=False, length=16),
        nullable=False,
    )
    input_hash: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    content_preview: Mapped[str | None] = mapped_column(String(240), nullable=True)

    verdict: Mapped[Verdict] = mapped_column(
        Enum(Verdict, native_enum=False, length=16),
        index=True,
        nullable=False,
    )
    score: Mapped[float] = mapped_column(Numeric(5, 2), nullable=False)
    confidence: Mapped[float] = mapped_column(Numeric(4, 3), nullable=False)

    reasons: Mapped[list[str]] = mapped_column(JSONBType, default=list, nullable=False)
    signals: Mapped[dict] = mapped_column(JSONBType, default=dict, nullable=False)
    recommended_action: Mapped[str] = mapped_column(String(120), nullable=False)
    model_version: Mapped[str] = mapped_column(String(64), default="hybrid-v1", nullable=False)
    processing_ms: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    is_flagged: Mapped[bool] = mapped_column(Boolean, default=False, index=True, nullable=False)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        index=True,
        nullable=False,
    )

    feedback_items: Mapped[list["Feedback"]] = relationship(
        back_populates="scan",
        cascade="all, delete-orphan",
    )


class Feedback(Base):
    """User verdict correction / report for model retraining review."""

    __tablename__ = "feedback"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    scan_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("scans.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    user_verdict: Mapped[FeedbackVerdict] = mapped_column(
        Enum(FeedbackVerdict, native_enum=False, length=16),
        nullable=False,
    )
    comment: Mapped[str | None] = mapped_column(Text, nullable=True)
    review_status: Mapped[ReviewStatus] = mapped_column(
        Enum(ReviewStatus, native_enum=False, length=16),
        default=ReviewStatus.PENDING,
        index=True,
        nullable=False,
    )
    reviewed_by: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        nullable=False,
    )

    scan: Mapped[Scan] = relationship(back_populates="feedback_items")
