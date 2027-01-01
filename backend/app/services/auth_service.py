"""Authentication business logic: sessions, token rotation, 2FA, and OAuth."""

import uuid
from datetime import UTC, datetime, timedelta

from fastapi import Request, Response
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit_event
from app.core.config import get_settings
from app.core.rate_limit import get_client_ip
from app.core.security import (
    create_access_token,
    decrypt_secret,
    generate_csrf_token,
    generate_secure_token,
    sha256_hash,
    verify_totp_code,
)
from app.models.auth_tokens import RefreshToken, TotpSecret
from app.models.user import User


def ensure_utc(dt: datetime) -> datetime:
    """Normalize naive datetimes (e.g. from SQLite) to UTC-aware datetimes."""
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt


def attach_auth_cookies(response: Response, raw_refresh_token: str) -> None:
    """Set httpOnly refresh cookie and double-submit CSRF cookie."""
    settings = get_settings()
    max_age = settings.REFRESH_TOKEN_EXPIRE_DAYS * 86400
    response.set_cookie(
        key=settings.REFRESH_COOKIE_NAME,
        value=raw_refresh_token,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        max_age=max_age,
        path=f"{settings.API_V1_PREFIX}/auth",
    )
    response.set_cookie(
        key=settings.CSRF_COOKIE_NAME,
        value=generate_csrf_token(),
        httponly=False,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        max_age=max_age,
        path="/",
    )


def clear_auth_cookies(response: Response) -> None:
    """Delete refresh and CSRF cookies."""
    settings = get_settings()
    response.delete_cookie(
        key=settings.REFRESH_COOKIE_NAME,
        path=f"{settings.API_V1_PREFIX}/auth",
    )
    response.delete_cookie(key=settings.CSRF_COOKIE_NAME, path="/")


async def issue_session_tokens(
    db: AsyncSession,
    user: User,
    response: Response,
    request: Request | None = None,
    family_id: uuid.UUID | None = None,
) -> tuple[str, RefreshToken]:
    """Mint a short-lived JWT access token and persist a rotated refresh token."""
    settings = get_settings()
    raw_refresh = generate_secure_token(48)
    token_family = family_id or uuid.uuid4()
    expires_at = datetime.now(UTC) + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS)

    ip_address: str | None = None
    user_agent: str | None = None
    if request is not None:
        raw_ip = get_client_ip(request)
        ip_address = None if raw_ip == "unknown" else raw_ip
        ua = request.headers.get("user-agent")
        user_agent = ua[:512] if ua else None

    refresh_row = RefreshToken(
        user_id=user.id,
        token_hash=sha256_hash(raw_refresh),
        family_id=token_family,
        expires_at=expires_at,
        ip_address=ip_address,
        user_agent=user_agent,
    )
    db.add(refresh_row)
    await db.flush()

    access_token = create_access_token(subject=str(user.id), role=user.role.value)
    attach_auth_cookies(response, raw_refresh)
    return access_token, refresh_row


async def revoke_token_family(db: AsyncSession, family_id: uuid.UUID) -> None:
    """Revoke every active refresh token belonging to a session family."""
    now = datetime.now(UTC)
    await db.execute(
        update(RefreshToken)
        .where(RefreshToken.family_id == family_id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=now)
    )


async def revoke_all_user_sessions(db: AsyncSession, user_id: uuid.UUID) -> None:
    """Revoke all active refresh tokens for a user (used on reset-password and logout-all)."""
    now = datetime.now(UTC)
    await db.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id == user_id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=now)
    )


async def verify_user_2fa_code(db: AsyncSession, user: User, code: str) -> bool:
    """Verify either a live TOTP code or a single-use backup code."""
    stmt = select(TotpSecret).where(TotpSecret.user_id == user.id)
    result = await db.execute(stmt)
    totp_row = result.scalar_one_or_none()
    if totp_row is None or totp_row.verified_at is None:
        return False

    secret = decrypt_secret(totp_row.encrypted_secret)
    if verify_totp_code(secret, code):
        return True

    # Check single-use backup codes (format XXXX-XXXX)
    normalized = code.strip().upper()
    code_hash = sha256_hash(normalized)
    if code_hash in (totp_row.backup_codes_hashes or []):
        remaining = [h for h in totp_row.backup_codes_hashes if h != code_hash]
        totp_row.backup_codes_hashes = remaining
        await db.flush()
        await record_audit_event(
            db,
            event_type="auth.2fa.backup_code_used",
            user_id=user.id,
            metadata={"remaining_backup_codes": len(remaining)},
        )
        return True

    return False
