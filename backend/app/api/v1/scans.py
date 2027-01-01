"""Phishing scan, history, bulk delete, and user feedback endpoints."""

import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile, status
from redis.asyncio import Redis
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, get_optional_user
from app.core.rate_limit import consume_guest_scan_quota, get_client_ip
from app.db.session import get_db, get_redis
from app.models.scan import Feedback, FeedbackVerdict, Scan, ScanInputType, Verdict
from app.models.user import User, UserRole
from app.schemas.auth import MessageResponse
from app.schemas.scan import (
    BulkDeleteRequest,
    DashboardStatsOut,
    FeedbackCreateRequest,
    FeedbackOut,
    ScanListResponse,
    ScanResultOut,
    TextScanRequest,
    UrlScanRequest,
)
from app.services.ocr_service import extract_text_from_upload
from app.services.scan_service import execute_phishing_scan

router = APIRouter(tags=["Scans"])


def _resolve_guest_fingerprint(request: Request) -> str:
    guest_header = (request.headers.get("x-guest-id") or "").strip()[:128]
    ip = get_client_ip(request)
    return f"{ip}:{guest_header}" if guest_header else ip


async def _authorize_scan_actor(
    request: Request,
    user: User | None,
    redis: Redis,
) -> tuple[str | None, int | None]:
    """Ensure authenticated users are verified, or enforce 3-scan guest quota."""
    if user is not None:
        if not user.is_verified:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Please verify your email address before running authenticated scans.",
            )
        return None, None

    fingerprint = _resolve_guest_fingerprint(request)
    remaining = await consume_guest_scan_quota(redis, fingerprint)
    return fingerprint, remaining


def _to_scan_out(
    scan: Scan,
    *,
    extracted_text: str | None = None,
    guest_scans_remaining: int | None = None,
) -> ScanResultOut:
    return ScanResultOut(
        id=scan.id,
        input_type=scan.input_type,
        input_hash=scan.input_hash,
        content_preview=scan.content_preview,
        verdict=scan.verdict,
        score=float(scan.score),
        confidence=float(scan.confidence),
        reasons=list(scan.reasons or []),
        signals=dict(scan.signals or {}),
        recommended_action=scan.recommended_action,
        model_version=scan.model_version,
        processing_ms=scan.processing_ms,
        is_flagged=scan.is_flagged,
        created_at=scan.created_at,
        extracted_text=extracted_text,
        guest_scans_remaining=guest_scans_remaining,
    )


@router.post("/scan/text", response_model=ScanResultOut)
async def scan_text(
    payload: TextScanRequest,
    request: Request,
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
) -> ScanResultOut:
    """Analyze pasted SMS, email, or WhatsApp message text for phishing indicators."""
    guest_fp, remaining = await _authorize_scan_actor(request, user, redis)
    scan = await execute_phishing_scan(
        content=payload.text,
        input_type=ScanInputType.TEXT,
        db=db,
        redis=redis,
        user=user,
        guest_fingerprint=guest_fp,
    )
    return _to_scan_out(scan, guest_scans_remaining=remaining)


@router.post("/scan/url", response_model=ScanResultOut)
async def scan_url(
    payload: UrlScanRequest,
    request: Request,
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
) -> ScanResultOut:
    """Inspect a suspicious URL server-side in a sandboxed, timeout-limited manner."""
    guest_fp, remaining = await _authorize_scan_actor(request, user, redis)
    normalized = payload.url if "://" in payload.url else f"http://{payload.url}"
    scan = await execute_phishing_scan(
        content=normalized,
        input_type=ScanInputType.URL,
        db=db,
        redis=redis,
        user=user,
        guest_fingerprint=guest_fp,
    )
    return _to_scan_out(scan, guest_scans_remaining=remaining)


@router.post("/scan/image", response_model=ScanResultOut)
async def scan_image(
    request: Request,
    file: UploadFile = File(...),
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
) -> ScanResultOut:
    """Extract text from a screenshot via Tesseract OCR and run phishing detection."""
    guest_fp, remaining = await _authorize_scan_actor(request, user, redis)
    extracted = await extract_text_from_upload(file)
    scan = await execute_phishing_scan(
        content=extracted,
        input_type=ScanInputType.IMAGE,
        db=db,
        redis=redis,
        user=user,
        guest_fingerprint=guest_fp,
    )
    return _to_scan_out(scan, extracted_text=extracted, guest_scans_remaining=remaining)


@router.get("/scans", response_model=ScanListResponse)
async def list_scans(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    verdict: Verdict | None = Query(default=None),
    input_type: ScanInputType | None = Query(default=None),
    q: str | None = Query(default=None, max_length=120),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ScanListResponse:
    """List paginated scan history and dashboard metrics for the authenticated user."""
    filters = [Scan.user_id == user.id]
    if verdict is not None:
        filters.append(Scan.verdict == verdict)
    if input_type is not None:
        filters.append(Scan.input_type == input_type)
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        filters.append(
            Scan.content_preview.ilike(pattern) | Scan.recommended_action.ilike(pattern)
        )

    total = (
        await db.execute(select(func.count()).select_from(Scan).where(*filters))
    ).scalar_one()

    stmt = (
        select(Scan)
        .where(*filters)
        .order_by(Scan.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    )
    rows = (await db.execute(stmt)).scalars().all()

    # Dashboard aggregate stats
    today_start = datetime.now(UTC).replace(hour=0, minute=0, second=0, microsecond=0)
    total_user_scans = (
        await db.execute(select(func.count()).select_from(Scan).where(Scan.user_id == user.id))
    ).scalar_one()
    scans_today = (
        await db.execute(
            select(func.count())
            .select_from(Scan)
            .where(Scan.user_id == user.id, Scan.created_at >= today_start)
        )
    ).scalar_one()
    threats_blocked = (
        await db.execute(
            select(func.count())
            .select_from(Scan)
            .where(
                Scan.user_id == user.id,
                Scan.verdict.in_([Verdict.SUSPICIOUS, Verdict.PHISHING]),
            )
        )
    ).scalar_one()

    # Accuracy agreement rate from user feedback (if any exists)
    fb_rows = (
        await db.execute(
            select(Feedback.user_verdict, Scan.verdict)
            .join(Scan, Feedback.scan_id == Scan.id)
            .where(Feedback.user_id == user.id)
        )
    ).all()
    accuracy_rate: float | None = None
    if fb_rows:
        agreements = sum(
            1
            for uv, sv in fb_rows
            if (uv == FeedbackVerdict.SAFE and sv == Verdict.SAFE)
            or (uv == FeedbackVerdict.PHISHING and sv in (Verdict.PHISHING, Verdict.SUSPICIOUS))
        )
        accuracy_rate = round((agreements / len(fb_rows)) * 100.0, 1)

    return ScanListResponse(
        items=[_to_scan_out(row) for row in rows],
        total=int(total),
        page=page,
        page_size=page_size,
        stats=DashboardStatsOut(
            total_scans=int(total_user_scans),
            scans_today=int(scans_today),
            threats_blocked=int(threats_blocked),
            accuracy_feedback_rate=accuracy_rate,
        ),
    )


@router.get("/scans/{scan_id}", response_model=ScanResultOut)
async def get_scan(
    scan_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ScanResultOut:
    """Fetch a single scan report owned by the current user (or any scan for admins)."""
    scan = (await db.execute(select(Scan).where(Scan.id == scan_id))).scalar_one_or_none()
    if scan is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Scan not found.")
    if scan.user_id != user.id and user.role != UserRole.ADMIN:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")
    return _to_scan_out(scan)


@router.delete("/scans/{scan_id}", response_model=MessageResponse)
async def delete_scan(
    scan_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MessageResponse:
    """Delete a single scan belonging to the current user."""
    scan = (await db.execute(select(Scan).where(Scan.id == scan_id))).scalar_one_or_none()
    if scan is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Scan not found.")
    if scan.user_id != user.id and user.role != UserRole.ADMIN:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")
    await db.delete(scan)
    return MessageResponse(message="Scan deleted.")


@router.post("/scans/bulk-delete", response_model=MessageResponse)
async def bulk_delete_scans(
    payload: BulkDeleteRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MessageResponse:
    """Delete multiple selected scans owned by the authenticated user."""
    result = await db.execute(
        delete(Scan).where(Scan.id.in_(payload.scan_ids), Scan.user_id == user.id)
    )
    deleted_count = result.rowcount or 0
    return MessageResponse(message=f"Deleted {deleted_count} scan(s).")


@router.post("/scans/{scan_id}/feedback", response_model=FeedbackOut, status_code=status.HTTP_201_CREATED)
async def submit_scan_feedback(
    scan_id: uuid.UUID,
    payload: FeedbackCreateRequest,
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> FeedbackOut:
    """Submit 'Mark as safe' or 'Report as phishing' feedback for model retraining review."""
    scan = (await db.execute(select(Scan).where(Scan.id == scan_id))).scalar_one_or_none()
    if scan is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Scan not found.")

    if scan.user_id is not None and (user is None or (scan.user_id != user.id and user.role != UserRole.ADMIN)):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")

    # Flag scan for admin review when user disagrees with verdict or reports phishing
    if (
        (payload.user_verdict == FeedbackVerdict.PHISHING and scan.verdict != Verdict.PHISHING)
        or (payload.user_verdict == FeedbackVerdict.SAFE and scan.verdict != Verdict.SAFE)
    ):
        scan.is_flagged = True

    fb = Feedback(
        scan_id=scan.id,
        user_id=user.id if user else None,
        user_verdict=payload.user_verdict,
        comment=payload.comment.strip() if payload.comment else None,
    )
    db.add(fb)
    await db.flush()
    await db.refresh(fb)
    return FeedbackOut.model_validate(fb)
