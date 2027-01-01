"""User profile, theme/accessibility preferences, GDPR export, and account deletion."""

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.audit import record_audit_event
from app.core.security import verify_password
from app.db.session import get_db
from app.models.scan import Feedback, Scan
from app.models.user import User, UserPreference
from app.schemas.auth import (
    DeleteAccountRequest,
    MessageResponse,
    UserOut,
    UserPreferencesOut,
    UserPreferencesUpdate,
    UserProfileUpdate,
)
from app.services.auth_service import clear_auth_cookies, revoke_all_user_sessions

router = APIRouter(prefix="/users", tags=["Users"])


@router.get("/me", response_model=UserOut)
async def get_me(user: User = Depends(get_current_user)) -> UserOut:
    """Return the authenticated user's profile and preferences."""
    return UserOut.model_validate(user)


@router.patch("/me", response_model=UserOut)
async def update_profile(
    payload: UserProfileUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UserOut:
    """Update basic profile fields."""
    user.name = payload.name.strip()
    await db.flush()
    return UserOut.model_validate(user)


@router.patch("/me/preferences", response_model=UserPreferencesOut)
async def update_preferences(
    payload: UserPreferencesUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UserPreferencesOut:
    """Persist theme (light/dark/system), reduce_effects, language, and scan history opt-in."""
    prefs = user.preferences
    if prefs is None:
        prefs = UserPreference(user_id=user.id)
        db.add(prefs)
        await db.flush()

    if payload.theme is not None:
        prefs.theme = payload.theme
        user.theme = payload.theme
    if payload.reduce_effects is not None:
        prefs.reduce_effects = payload.reduce_effects
    if payload.language is not None:
        prefs.language = payload.language.strip().lower()
    if payload.save_scan_history is not None:
        prefs.save_scan_history = payload.save_scan_history

    await db.flush()
    return UserPreferencesOut.model_validate(prefs)


@router.get("/me/export")
async def export_my_data(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Export all personal data, preferences, scans, and feedback in JSON format."""
    scans_result = await db.execute(
        select(Scan).where(Scan.user_id == user.id).order_by(Scan.created_at.desc())
    )
    scans = scans_result.scalars().all()

    feedback_result = await db.execute(
        select(Feedback).where(Feedback.user_id == user.id).order_by(Feedback.created_at.desc())
    )
    feedback_items = feedback_result.scalars().all()

    return {
        "user": {
            "id": str(user.id),
            "email": user.email,
            "name": user.name,
            "role": user.role.value,
            "is_verified": user.is_verified,
            "totp_enabled": user.totp_enabled,
            "theme": user.theme.value,
            "created_at": user.created_at.isoformat(),
        },
        "preferences": UserPreferencesOut.model_validate(user.preferences).model_dump()
        if user.preferences
        else None,
        "scans": [
            {
                "id": str(s.id),
                "input_type": s.input_type.value,
                "input_hash": s.input_hash,
                "content_preview": s.content_preview,
                "verdict": s.verdict.value,
                "score": float(s.score),
                "confidence": float(s.confidence),
                "reasons": s.reasons,
                "recommended_action": s.recommended_action,
                "created_at": s.created_at.isoformat(),
            }
            for s in scans
        ],
        "feedback": [
            {
                "id": str(f.id),
                "scan_id": str(f.scan_id),
                "user_verdict": f.user_verdict.value,
                "comment": f.comment,
                "review_status": f.review_status.value,
                "created_at": f.created_at.isoformat(),
            }
            for f in feedback_items
        ],
    }


@router.delete("/me", response_model=MessageResponse)
async def delete_account(
    payload: DeleteAccountRequest,
    request: Request,
    response: Response,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MessageResponse:
    """Permanently delete the user account, sessions, preferences, and owned scan previews."""
    if user.password_hash:
        if not payload.password or not verify_password(payload.password, user.password_hash):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Password confirmation failed.",
            )

    user_id = user.id
    await revoke_all_user_sessions(db, user_id)
    await db.execute(delete(Scan).where(Scan.user_id == user_id))
    await record_audit_event(
        db,
        event_type="account.deleted",
        user_id=None,
        request=request,
        metadata={"deleted_user_id": str(user_id)},
    )
    await db.delete(user)
    clear_auth_cookies(response)
    return MessageResponse(message="Your account and associated data have been deleted.")
