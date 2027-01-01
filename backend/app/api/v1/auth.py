"""Authentication endpoints: signup, login, refresh, logout, OAuth, 2FA, verification, reset."""

import secrets
import uuid
from datetime import UTC, datetime, timedelta
from urllib.parse import urlencode

import httpx
import jwt
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.responses import RedirectResponse
from redis.asyncio import Redis
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import get_current_user, require_csrf
from app.core.audit import record_audit_event
from app.core.config import get_settings
from app.core.rate_limit import enforce_auth_rate_limit
from app.core.security import (
    build_totp_uri,
    create_2fa_challenge_token,
    decode_token,
    decrypt_secret,
    encrypt_secret,
    generate_backup_codes,
    generate_qr_data_uri,
    generate_secure_token,
    generate_totp_secret,
    hash_password,
    sha256_hash,
    verify_password,
    verify_totp_code,
)
from app.db.session import get_db, get_redis
from app.models.auth_tokens import (
    EmailVerification,
    PasswordResetToken,
    RefreshToken,
    TotpSecret,
)
from app.models.user import User, UserPreference
from app.schemas.auth import (
    AuthTokenResponse,
    ChangePasswordRequest,
    ForgotPasswordRequest,
    GoogleCodeExchangeRequest,
    LoginRequest,
    MessageResponse,
    ResendVerificationRequest,
    ResetPasswordRequest,
    SignupRequest,
    TwoFactorDisableRequest,
    TwoFactorLoginVerifyRequest,
    TwoFactorSetupResponse,
    TwoFactorVerifyRequest,
    UserOut,
    VerifyEmailRequest,
)
from app.services.auth_service import (
    clear_auth_cookies,
    ensure_utc,
    issue_session_tokens,
    revoke_all_user_sessions,
    revoke_token_family,
    verify_user_2fa_code,
)
from app.services.email_service import send_password_reset_email, send_verification_email

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post("/signup", response_model=MessageResponse, status_code=status.HTTP_201_CREATED)
async def signup(
    payload: SignupRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
) -> MessageResponse:
    """Register a new user account and send a mandatory email verification link."""
    await enforce_auth_rate_limit(redis, request, action="signup", account_identifier=payload.email)

    email = payload.email.strip().lower()
    existing = await db.execute(select(User).where(User.email == email))
    if existing.scalar_one_or_none() is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    user = User(
        email=email,
        name=payload.name.strip(),
        password_hash=hash_password(payload.password),
        is_verified=False,
    )
    db.add(user)
    await db.flush()

    prefs = UserPreference(user_id=user.id)
    db.add(prefs)

    settings = get_settings()
    raw_token = generate_secure_token(32)
    verification = EmailVerification(
        user_id=user.id,
        token_hash=sha256_hash(raw_token),
        expires_at=datetime.now(UTC)
        + timedelta(hours=settings.EMAIL_VERIFICATION_EXPIRE_HOURS),
    )
    db.add(verification)
    await db.flush()

    await record_audit_event(db, event_type="auth.signup", user_id=user.id, request=request)
    send_verification_email(user.email, user.name, raw_token)

    dev_url = (
        f"{settings.FRONTEND_URL.rstrip('/')}/verify-email?token={raw_token}"
        if settings.ENVIRONMENT == "development" and not settings.SMTP_HOST
        else None
    )
    return MessageResponse(
        message="Account created. Please check your email to verify your address before scanning.",
        dev_verify_url=dev_url,
    )


@router.post("/verify-email", response_model=MessageResponse)
async def verify_email(
    payload: VerifyEmailRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> MessageResponse:
    """Verify a user's email address using a single-use verification token."""
    token_hash = sha256_hash(payload.token)
    stmt = select(EmailVerification).where(EmailVerification.token_hash == token_hash)
    record = (await db.execute(stmt)).scalar_one_or_none()

    now = datetime.now(UTC)
    if (
        record is None
        or record.verified_at is not None
        or ensure_utc(record.expires_at) < now
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired verification link.",
        )

    user = (await db.execute(select(User).where(User.id == record.user_id))).scalar_one_or_none()
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found.")

    record.verified_at = now
    user.is_verified = True
    await record_audit_event(db, event_type="auth.email_verified", user_id=user.id, request=request)
    return MessageResponse(message="Email verified successfully. You can now log in and scan.")


@router.post("/resend-verification", response_model=MessageResponse)
async def resend_verification(
    payload: ResendVerificationRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
) -> MessageResponse:
    """Resend email verification link without leaking whether the email exists."""
    await enforce_auth_rate_limit(
        redis, request, action="resend_verify", account_identifier=payload.email
    )
    email = payload.email.strip().lower()
    user = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
    if user and not user.is_verified:
        settings = get_settings()
        raw_token = generate_secure_token(32)
        db.add(
            EmailVerification(
                user_id=user.id,
                token_hash=sha256_hash(raw_token),
                expires_at=datetime.now(UTC)
                + timedelta(hours=settings.EMAIL_VERIFICATION_EXPIRE_HOURS),
            )
        )
        await db.flush()
        send_verification_email(user.email, user.name, raw_token)

    return MessageResponse(
        message="If that account exists and is unverified, a verification link has been sent."
    )


@router.post("/login", response_model=AuthTokenResponse)
async def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
) -> AuthTokenResponse:
    """Authenticate user with rate limiting, lockout protection, optional 2FA, and refresh cookie."""
    settings = get_settings()
    email = payload.email.strip().lower()
    await enforce_auth_rate_limit(redis, request, action="login", account_identifier=email)

    stmt = select(User).options(selectinload(User.preferences)).where(User.email == email)
    user = (await db.execute(stmt)).scalar_one_or_none()

    now = datetime.now(UTC)
    if user is not None and user.locked_until is not None and ensure_utc(user.locked_until) > now:
        await record_audit_event(
            db, event_type="auth.login.blocked_locked", user_id=user.id, request=request
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_423_LOCKED,
            detail="Account is temporarily locked due to repeated failed attempts. Try again later.",
        )

    if user is None or not user.password_hash or not verify_password(payload.password, user.password_hash):
        if user is not None:
            user.failed_login_attempts += 1
            if user.failed_login_attempts >= settings.ACCOUNT_LOCKOUT_THRESHOLD:
                user.locked_until = now + timedelta(minutes=settings.ACCOUNT_LOCKOUT_MINUTES)
                await record_audit_event(
                    db, event_type="auth.account_locked", user_id=user.id, request=request
                )
            else:
                await record_audit_event(
                    db, event_type="auth.login.failed", user_id=user.id, request=request
                )
        else:
            await record_audit_event(
                db,
                event_type="auth.login.failed_unknown_email",
                request=request,
                metadata={"email_hash": sha256_hash(email)[:16]},
            )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is disabled.")

    # Reset lockout counters on valid password
    user.failed_login_attempts = 0
    user.locked_until = None

    if user.totp_enabled:
        if not payload.totp_code:
            challenge = create_2fa_challenge_token(str(user.id))
            await record_audit_event(
                db, event_type="auth.login.2fa_challenged", user_id=user.id, request=request
            )
            return AuthTokenResponse(requires_2fa=True, challenge_token=challenge)
        if not await verify_user_2fa_code(db, user, payload.totp_code):
            await record_audit_event(
                db, event_type="auth.login.2fa_failed", user_id=user.id, request=request
            )
            await db.commit()
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid two-factor authentication code.",
            )

    access_token, _ = await issue_session_tokens(db, user, response, request=request)
    await record_audit_event(db, event_type="auth.login.success", user_id=user.id, request=request)

    return AuthTokenResponse(
        access_token=access_token,
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        user=UserOut.model_validate(user),
    )


@router.post("/2fa/login-verify", response_model=AuthTokenResponse)
async def complete_2fa_login(
    payload: TwoFactorLoginVerifyRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
) -> AuthTokenResponse:
    """Complete a 2FA-challenged login using a TOTP or backup code."""
    await enforce_auth_rate_limit(redis, request, action="2fa_login")
    settings = get_settings()

    try:
        claims = decode_token(payload.challenge_token, expected_type="2fa_challenge")
        user_id = uuid.UUID(str(claims["sub"]))
    except (jwt.PyJWTError, ValueError, KeyError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired 2FA challenge.",
        ) from exc

    stmt = (
        select(User)
        .options(selectinload(User.preferences))
        .where(User.id == user_id, User.is_active.is_(True))
    )
    user = (await db.execute(stmt)).scalar_one_or_none()
    if user is None or not user.totp_enabled:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid 2FA session.")

    if not await verify_user_2fa_code(db, user, payload.code):
        await record_audit_event(
            db, event_type="auth.login.2fa_failed", user_id=user.id, request=request
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication or backup code.",
        )

    access_token, _ = await issue_session_tokens(db, user, response, request=request)
    await record_audit_event(db, event_type="auth.login.success", user_id=user.id, request=request)
    return AuthTokenResponse(
        access_token=access_token,
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        user=UserOut.model_validate(user),
    )


@router.post("/refresh", response_model=AuthTokenResponse)
async def refresh_session(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
    _: None = Depends(require_csrf),
) -> AuthTokenResponse:
    """Rotate refresh token cookie and issue a fresh JWT access token."""
    settings = get_settings()
    raw_refresh = request.cookies.get(settings.REFRESH_COOKIE_NAME)
    if not raw_refresh:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing refresh token.",
        )

    token_hash = sha256_hash(raw_refresh)
    token_row = (
        await db.execute(select(RefreshToken).where(RefreshToken.token_hash == token_hash))
    ).scalar_one_or_none()

    if token_row is None:
        clear_auth_cookies(response)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token.")

    now = datetime.now(UTC)
    if token_row.revoked_at is not None:
        # Refresh token reuse detected -> revoke entire token family!
        await revoke_token_family(db, token_row.family_id)
        await record_audit_event(
            db,
            event_type="auth.refresh_reuse_detected",
            user_id=token_row.user_id,
            request=request,
            metadata={"family_id": str(token_row.family_id)},
        )
        await db.commit()
        clear_auth_cookies(response)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session invalidated due to token reuse.",
        )

    if ensure_utc(token_row.expires_at) < now:
        token_row.revoked_at = now
        await db.commit()
        clear_auth_cookies(response)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh token expired.")

    stmt = (
        select(User)
        .options(selectinload(User.preferences))
        .where(User.id == token_row.user_id, User.is_active.is_(True))
    )
    user = (await db.execute(stmt)).scalar_one_or_none()
    if user is None:
        clear_auth_cookies(response)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Account unavailable.")

    access_token, new_row = await issue_session_tokens(
        db, user, response, request=request, family_id=token_row.family_id
    )
    token_row.revoked_at = now
    token_row.replaced_by_id = new_row.id

    return AuthTokenResponse(
        access_token=access_token,
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        user=UserOut.model_validate(user),
    )


@router.post("/logout", response_model=MessageResponse)
async def logout(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
    _: None = Depends(require_csrf),
) -> MessageResponse:
    """Revoke the current refresh token family and clear cookies."""
    settings = get_settings()
    raw_refresh = request.cookies.get(settings.REFRESH_COOKIE_NAME)
    if raw_refresh:
        token_hash = sha256_hash(raw_refresh)
        token_row = (
            await db.execute(select(RefreshToken).where(RefreshToken.token_hash == token_hash))
        ).scalar_one_or_none()
        if token_row is not None:
            await revoke_token_family(db, token_row.family_id)
            await record_audit_event(
                db, event_type="auth.logout", user_id=token_row.user_id, request=request
            )
    clear_auth_cookies(response)
    return MessageResponse(message="Logged out successfully.")


@router.post("/logout-all", response_model=MessageResponse)
async def logout_all_devices(
    request: Request,
    response: Response,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MessageResponse:
    """Invalidate every active refresh session across all devices for the current user."""
    await revoke_all_user_sessions(db, user.id)
    await record_audit_event(db, event_type="auth.logout_all", user_id=user.id, request=request)
    clear_auth_cookies(response)
    return MessageResponse(message="Logged out of all devices.")


@router.post("/forgot-password", response_model=MessageResponse)
async def forgot_password(
    payload: ForgotPasswordRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
) -> MessageResponse:
    """Issue a single-use 30-minute reset link with generic non-enumerating response."""
    email = payload.email.strip().lower()
    await enforce_auth_rate_limit(redis, request, action="forgot_password", account_identifier=email)

    user = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
    if user is not None and user.is_active:
        settings = get_settings()
        raw_token = generate_secure_token(32)
        db.add(
            PasswordResetToken(
                user_id=user.id,
                token_hash=sha256_hash(raw_token),
                expires_at=datetime.now(UTC)
                + timedelta(minutes=settings.PASSWORD_RESET_EXPIRE_MINUTES),
            )
        )
        await db.flush()
        await record_audit_event(
            db, event_type="auth.password_reset_requested", user_id=user.id, request=request
        )
        send_password_reset_email(user.email, user.name, raw_token)

    return MessageResponse(message="If that email exists, we sent a link.")


@router.post("/reset-password", response_model=MessageResponse)
async def reset_password(
    payload: ResetPasswordRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
) -> MessageResponse:
    """Consume a single-use reset token, update password, and revoke all sessions."""
    await enforce_auth_rate_limit(redis, request, action="reset_password")

    token_hash = sha256_hash(payload.token)
    reset_row = (
        await db.execute(select(PasswordResetToken).where(PasswordResetToken.token_hash == token_hash))
    ).scalar_one_or_none()

    now = datetime.now(UTC)
    if (
        reset_row is None
        or reset_row.used_at is not None
        or ensure_utc(reset_row.expires_at) < now
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired password reset link.",
        )

    user = (await db.execute(select(User).where(User.id == reset_row.user_id))).scalar_one_or_none()
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found.")

    reset_row.used_at = now
    user.password_hash = hash_password(payload.new_password)
    user.failed_login_attempts = 0
    user.locked_until = None

    await revoke_all_user_sessions(db, user.id)
    await record_audit_event(db, event_type="auth.password_reset", user_id=user.id, request=request)
    return MessageResponse(message="Password updated. All active sessions have been signed out.")


@router.post("/change-password", response_model=MessageResponse)
async def change_password(
    payload: ChangePasswordRequest,
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MessageResponse:
    """Change password after verifying the current password."""
    if not user.password_hash or not verify_password(payload.current_password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )
    if payload.current_password == payload.new_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password must differ from current password.",
        )

    user.password_hash = hash_password(payload.new_password)
    await revoke_all_user_sessions(db, user.id)
    await record_audit_event(db, event_type="auth.password_changed", user_id=user.id, request=request)
    return MessageResponse(message="Password changed successfully. Please sign in again.")


@router.post("/2fa/setup", response_model=TwoFactorSetupResponse)
async def setup_2fa(
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> TwoFactorSetupResponse:
    """Generate a TOTP secret, QR code, and single-use backup codes for enrollment."""
    secret = generate_totp_secret()
    uri = build_totp_uri(secret, user.email)
    qr_uri = generate_qr_data_uri(uri)
    plaintext_codes, hashed_codes = generate_backup_codes(8)

    existing = (
        await db.execute(select(TotpSecret).where(TotpSecret.user_id == user.id))
    ).scalar_one_or_none()
    if existing is not None:
        existing.encrypted_secret = encrypt_secret(secret)
        existing.backup_codes_hashes = hashed_codes
        existing.verified_at = None
    else:
        db.add(
            TotpSecret(
                user_id=user.id,
                encrypted_secret=encrypt_secret(secret),
                backup_codes_hashes=hashed_codes,
            )
        )
    await db.flush()
    await record_audit_event(db, event_type="auth.2fa.setup_started", user_id=user.id, request=request)

    return TwoFactorSetupResponse(
        secret=secret,
        provisioning_uri=uri,
        qr_data_uri=qr_uri,
        backup_codes=plaintext_codes,
    )


@router.post("/2fa/verify", response_model=MessageResponse)
async def verify_2fa_setup(
    payload: TwoFactorVerifyRequest,
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MessageResponse:
    """Confirm TOTP enrollment with a valid 6-digit authenticator code."""
    totp_row = (
        await db.execute(select(TotpSecret).where(TotpSecret.user_id == user.id))
    ).scalar_one_or_none()
    if totp_row is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="2FA setup has not been initiated.",
        )

    secret = decrypt_secret(totp_row.encrypted_secret)
    if not verify_totp_code(secret, payload.code):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid 6-digit verification code.",
        )

    totp_row.verified_at = datetime.now(UTC)
    user.totp_enabled = True
    await record_audit_event(db, event_type="auth.2fa.enabled", user_id=user.id, request=request)
    return MessageResponse(message="Two-factor authentication is now enabled.")


@router.post("/2fa/disable", response_model=MessageResponse)
async def disable_2fa(
    payload: TwoFactorDisableRequest,
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MessageResponse:
    """Disable TOTP 2FA after confirming password and a valid 2FA/backup code."""
    if not user.totp_enabled:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="2FA is not enabled.")

    if user.password_hash:
        if not payload.password or not verify_password(payload.password, user.password_hash):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Password verification failed.",
            )

    if not await verify_user_2fa_code(db, user, payload.code):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid 2FA or backup code.",
        )

    totp_row = (
        await db.execute(select(TotpSecret).where(TotpSecret.user_id == user.id))
    ).scalar_one_or_none()
    if totp_row is not None:
        await db.delete(totp_row)
    user.totp_enabled = False
    await record_audit_event(db, event_type="auth.2fa.disabled", user_id=user.id, request=request)
    return MessageResponse(message="Two-factor authentication has been disabled.")


@router.get("/google/login")
async def google_oauth_login(redis: Redis = Depends(get_redis)) -> RedirectResponse:
    """Redirect browser to Google OAuth2 consent screen with CSRF state parameter."""
    settings = get_settings()
    if not settings.GOOGLE_CLIENT_ID or not settings.GOOGLE_CLIENT_SECRET:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Google OAuth is not configured on this server.",
        )

    state = secrets.token_urlsafe(32)
    await redis.setex(f"oauth:google:state:{state}", 600, "1")
    params = urlencode(
        {
            "client_id": settings.GOOGLE_CLIENT_ID,
            "redirect_uri": settings.GOOGLE_REDIRECT_URI,
            "response_type": "code",
            "scope": "openid email profile",
            "state": state,
            "access_type": "offline",
            "prompt": "select_account",
        }
    )
    return RedirectResponse(url=f"https://accounts.google.com/o/oauth2/v2/auth?{params}")


async def _handle_google_code(
    code: str,
    request: Request,
    response: Response,
    db: AsyncSession,
) -> AuthTokenResponse:
    settings = get_settings()
    async with httpx.AsyncClient(timeout=10.0) as client:
        token_resp = await client.post(
            "https://oauth2.googleapis.com/token",
            data={
                "code": code,
                "client_id": settings.GOOGLE_CLIENT_ID,
                "client_secret": settings.GOOGLE_CLIENT_SECRET,
                "redirect_uri": settings.GOOGLE_REDIRECT_URI,
                "grant_type": "authorization_code",
            },
        )
        if token_resp.status_code != 200:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Failed to exchange Google authorization code.",
            )
        token_data = token_resp.json()
        userinfo_resp = await client.get(
            "https://www.googleapis.com/oauth2/v3/userinfo",
            headers={"Authorization": f"Bearer {token_data.get('access_token')}"},
        )
        if userinfo_resp.status_code != 200:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Failed to retrieve Google profile.",
            )
        profile = userinfo_resp.json()

    email = str(profile.get("email", "")).strip().lower()
    sub = str(profile.get("sub", "")).strip()
    name = str(profile.get("name") or email.split("@")[0])[:120]
    if not email or not sub or not profile.get("email_verified", False):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Verified Google email is required.",
        )

    stmt = (
        select(User)
        .options(selectinload(User.preferences))
        .where(User.email == email)
    )
    user = (await db.execute(stmt)).scalar_one_or_none()
    if user is None:
        user = User(
            email=email,
            name=name,
            oauth_provider="google",
            oauth_subject=sub,
            is_verified=True,
        )
        db.add(user)
        await db.flush()
        db.add(UserPreference(user_id=user.id))
        await db.flush()
        await db.refresh(user, attribute_names=["preferences"])
    else:
        user.oauth_provider = user.oauth_provider or "google"
        user.oauth_subject = user.oauth_subject or sub
        user.is_verified = True

    access_token, _ = await issue_session_tokens(db, user, response, request=request)
    await record_audit_event(
        db,
        event_type="auth.oauth.google_login",
        user_id=user.id,
        request=request,
    )
    return AuthTokenResponse(
        access_token=access_token,
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        user=UserOut.model_validate(user),
    )


@router.get("/google/callback")
async def google_oauth_callback(
    code: str,
    state: str,
    request: Request,
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
) -> RedirectResponse:
    """Handle Google OAuth2 callback, validate state, set refresh cookie, and redirect to app."""
    settings = get_settings()
    stored = await redis.getdel(f"oauth:google:state:{state}")
    if not stored:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid OAuth state.")

    redirect = RedirectResponse(url=f"{settings.FRONTEND_URL.rstrip('/')}/scan?oauth=success")
    await _handle_google_code(code, request, redirect, db)
    return redirect


@router.post("/google/token", response_model=AuthTokenResponse)
async def google_oauth_exchange(
    payload: GoogleCodeExchangeRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
) -> AuthTokenResponse:
    """Exchange a Google OAuth authorization code directly via API."""
    if payload.state:
        stored = await redis.getdel(f"oauth:google:state:{payload.state}")
        if not stored:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid OAuth state.",
            )
    return await _handle_google_code(payload.code, request, response, db)
