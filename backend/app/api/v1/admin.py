"""Admin console endpoints: users, flagged scans, feedback moderation, model stats, retrain."""

import json
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require_admin
from app.core.audit import record_audit_event
from app.core.config import get_settings
from app.db.session import get_db
from app.ml.classifier import classifier_service
from app.models.scan import Feedback, FeedbackVerdict, ReviewStatus, Scan, Verdict
from app.models.user import User
from app.schemas.auth import MessageResponse
from app.schemas.scan import (
    AdminFlaggedResponse,
    AdminModelStatsResponse,
    AdminUserOut,
    AdminUsersResponse,
    FeedbackOut,
    FeedbackReviewRequest,
    ScanResultOut,
)

router = APIRouter(prefix="/admin", tags=["Admin"])


@router.get("/users", response_model=AdminUsersResponse)
async def list_users(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
    q: str | None = Query(default=None, max_length=120),
    _: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminUsersResponse:
    """Return paginated registered users for the admin console."""
    filters = []
    if q and q.strip():
        like = f"%{q.strip()}%"
        filters.append(User.email.ilike(like) | User.name.ilike(like))

    total = (
        await db.execute(select(func.count()).select_from(User).where(*filters))
    ).scalar_one()
    rows = (
        await db.execute(
            select(User)
            .where(*filters)
            .order_by(User.created_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    ).scalars().all()

    return AdminUsersResponse(
        items=[AdminUserOut.model_validate(u) for u in rows],
        total=int(total),
        page=page,
        page_size=page_size,
    )


@router.get("/flagged", response_model=AdminFlaggedResponse)
async def get_flagged_and_feedback(
    _: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminFlaggedResponse:
    """Return flagged scans and pending user feedback queue."""
    flagged_rows = (
        await db.execute(
            select(Scan).where(Scan.is_flagged.is_(True)).order_by(Scan.created_at.desc()).limit(50)
        )
    ).scalars().all()

    feedback_rows = (
        await db.execute(
            select(Feedback)
            .where(Feedback.review_status == ReviewStatus.PENDING)
            .order_by(Feedback.created_at.desc())
            .limit(50)
        )
    ).scalars().all()

    return AdminFlaggedResponse(
        flagged_scans=[
            ScanResultOut(
                id=s.id,
                input_type=s.input_type,
                input_hash=s.input_hash,
                content_preview=s.content_preview,
                verdict=s.verdict,
                score=float(s.score),
                confidence=float(s.confidence),
                reasons=list(s.reasons or []),
                signals=dict(s.signals or {}),
                recommended_action=s.recommended_action,
                model_version=s.model_version,
                processing_ms=s.processing_ms,
                is_flagged=s.is_flagged,
                created_at=s.created_at,
            )
            for s in flagged_rows
        ],
        pending_feedback=[FeedbackOut.model_validate(f) for f in feedback_rows],
    )


@router.patch("/feedback/{feedback_id}", response_model=FeedbackOut)
async def review_feedback(
    feedback_id: uuid.UUID,
    payload: FeedbackReviewRequest,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> FeedbackOut:
    """Approve or reject a user verdict correction."""
    fb = (await db.execute(select(Feedback).where(Feedback.id == feedback_id))).scalar_one_or_none()
    if fb is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Feedback item not found.")

    fb.review_status = payload.review_status
    fb.reviewed_by = admin.id
    await db.flush()
    await db.refresh(fb)
    return FeedbackOut.model_validate(fb)


@router.get("/model-stats", response_model=AdminModelStatsResponse)
async def get_model_stats(
    _: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminModelStatsResponse:
    """Return evaluation metrics, verdict distributions, and active classifier info."""
    settings = get_settings()
    metrics_path = Path(settings.ML_MODEL_DIR) / "metrics.json"
    metrics_data = None
    if metrics_path.exists():
        try:
            metrics_data = json.loads(metrics_path.read_text(encoding="utf-8"))
        except Exception:
            metrics_data = None

    total_scans = (await db.execute(select(func.count()).select_from(Scan))).scalar_one()
    verdict_counts: dict[str, int] = {}
    for v in Verdict:
        cnt = (
            await db.execute(select(func.count()).select_from(Scan).where(Scan.verdict == v))
        ).scalar_one()
        verdict_counts[v.value] = int(cnt)

    total_fb = (await db.execute(select(func.count()).select_from(Feedback))).scalar_one()
    pending_fb = (
        await db.execute(
            select(func.count())
            .select_from(Feedback)
            .where(Feedback.review_status == ReviewStatus.PENDING)
        )
    ).scalar_one()

    active_probe = classifier_service.predict("model probe")
    return AdminModelStatsResponse(
        active_model=active_probe.model_used,
        total_scans=int(total_scans),
        verdict_breakdown=verdict_counts,
        total_feedback=int(total_fb),
        pending_feedback=int(pending_fb),
        metrics=metrics_data,
    )


@router.post("/retrain", response_model=MessageResponse)
async def trigger_retrain(
    request: Request,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> MessageResponse:
    """Retrain the TF-IDF + Logistic Regression baseline using approved feedback + dataset."""
    import joblib
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.linear_model import LogisticRegression
    from sklearn.pipeline import Pipeline

    from app.ml.classifier import _FALLBACK_SAMPLES

    settings = get_settings()
    texts = [t for t, _ in _FALLBACK_SAMPLES]
    labels = [y for _, y in _FALLBACK_SAMPLES]

    # Incorporate processed training split if present
    processed_train = Path("ml_pipeline/datasets/processed/train.jsonl")
    if processed_train.exists():
        for line in processed_train.read_text(encoding="utf-8").splitlines():
            if line.strip():
                row = json.loads(line)
                texts.append(str(row["text"]))
                labels.append(int(row["label"]))

    # Incorporate approved user feedback where content_preview was saved
    approved_rows = (
        await db.execute(
            select(Scan.content_preview, Feedback.user_verdict)
            .join(Feedback, Feedback.scan_id == Scan.id)
            .where(
                Feedback.review_status == ReviewStatus.APPROVED,
                Scan.content_preview.is_not(None),
            )
        )
    ).all()
    for preview, user_verdict in approved_rows:
        if preview:
            texts.append(preview)
            labels.append(1 if user_verdict == FeedbackVerdict.PHISHING else 0)

    pipeline = Pipeline(
        [
            ("tfidf", TfidfVectorizer(ngram_range=(1, 2), max_features=30000, sublinear_tf=True)),
            ("clf", LogisticRegression(C=2.0, max_iter=1000, class_weight="balanced", random_state=42)),
        ]
    )
    pipeline.fit(texts, labels)

    model_dir = Path(settings.ML_MODEL_DIR)
    model_dir.mkdir(parents=True, exist_ok=True)
    joblib.dump(pipeline, model_dir / "baseline_tfidf_logreg.joblib")
    classifier_service.reload()

    await record_audit_event(
        db,
        event_type="admin.model_retrained",
        user_id=admin.id,
        request=request,
        metadata={"training_samples": len(texts), "approved_feedback_used": len(approved_rows)},
    )
    return MessageResponse(
        message=f"Baseline model retrained on {len(texts)} samples ({len(approved_rows)} from approved feedback)."
    )
