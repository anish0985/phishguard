"""Integration tests for full auth lifecycle, refresh rotation, reset, 2FA, and preferences."""

from unittest.mock import patch

import pyotp
import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user import User


@pytest.mark.asyncio
async def test_signup_verify_login_refresh_logout_flow(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    captured_tokens: list[str] = []

    def fake_verify_email(to_email: str, name: str, raw_token: str) -> None:
        captured_tokens.append(raw_token)

    with patch("app.api.v1.auth.send_verification_email", side_effect=fake_verify_email):
        signup_resp = await client.post(
            "/api/v1/auth/signup",
            json={
                "name": "Alice Security",
                "email": "alice@example.com",
                "password": "Str0ng!Password1",
                "confirm_password": "Str0ng!Password1",
            },
        )
    assert signup_resp.status_code == 201
    assert len(captured_tokens) == 1

    # Verify email
    verify_resp = await client.post(
        "/api/v1/auth/verify-email",
        json={"token": captured_tokens[0]},
    )
    assert verify_resp.status_code == 200

    # Login
    login_resp = await client.post(
        "/api/v1/auth/login",
        json={"email": "alice@example.com", "password": "Str0ng!Password1"},
    )
    assert login_resp.status_code == 200
    body = login_resp.json()
    assert body["access_token"]
    assert body["user"]["is_verified"] is True
    assert "pg_refresh_token" in login_resp.cookies
    csrf_token = login_resp.cookies["pg_csrf_token"]
    old_refresh = login_resp.cookies["pg_refresh_token"]

    # Refresh token rotation
    refresh_resp = await client.post(
        "/api/v1/auth/refresh",
        headers={"X-CSRF-Token": csrf_token},
    )
    assert refresh_resp.status_code == 200
    new_refresh = refresh_resp.cookies["pg_refresh_token"]
    assert new_refresh != old_refresh

    # Reusing the old revoked refresh token must invalidate the whole token family
    client.cookies.set("pg_refresh_token", old_refresh)
    reuse_resp = await client.post(
        "/api/v1/auth/refresh",
        headers={"X-CSRF-Token": refresh_resp.cookies["pg_csrf_token"]},
    )
    assert reuse_resp.status_code == 401

    # Even the previously valid new token is now revoked due to family invalidation
    client.cookies.set("pg_refresh_token", new_refresh)
    post_reuse_resp = await client.post(
        "/api/v1/auth/refresh",
        headers={"X-CSRF-Token": refresh_resp.cookies["pg_csrf_token"]},
    )
    assert post_reuse_resp.status_code == 401

    # Confirm user row exists
    user = (
        await db_session.execute(select(User).where(User.email == "alice@example.com"))
    ).scalar_one()
    assert user.name == "Alice Security"


@pytest.mark.asyncio
async def test_forgot_and_reset_password_invalidates_sessions(client: AsyncClient) -> None:
    reset_tokens: list[str] = []

    with patch("app.api.v1.auth.send_verification_email"):
        await client.post(
            "/api/v1/auth/signup",
            json={
                "name": "Bob Analyst",
                "email": "bob@example.com",
                "password": "Str0ng!Password1",
                "confirm_password": "Str0ng!Password1",
            },
        )

    login_resp = await client.post(
        "/api/v1/auth/login",
        json={"email": "bob@example.com", "password": "Str0ng!Password1"},
    )
    assert login_resp.status_code == 200
    csrf = login_resp.cookies["pg_csrf_token"]

    with patch(
        "app.api.v1.auth.send_password_reset_email",
        side_effect=lambda _e, _n, tok: reset_tokens.append(tok),
    ):
        # Unknown email returns identical generic message
        unknown_resp = await client.post(
            "/api/v1/auth/forgot-password",
            json={"email": "nobody@example.com"},
        )
        known_resp = await client.post(
            "/api/v1/auth/forgot-password",
            json={"email": "bob@example.com"},
        )
    assert unknown_resp.status_code == 200
    assert known_resp.status_code == 200
    assert unknown_resp.json()["message"] == known_resp.json()["message"]
    assert len(reset_tokens) == 1

    # Reset password
    reset_resp = await client.post(
        "/api/v1/auth/reset-password",
        json={
            "token": reset_tokens[0],
            "new_password": "NewStr0ng!Password2",
            "confirm_password": "NewStr0ng!Password2",
        },
    )
    assert reset_resp.status_code == 200

    # Reusing single-use token fails
    reuse_reset = await client.post(
        "/api/v1/auth/reset-password",
        json={
            "token": reset_tokens[0],
            "new_password": "NewStr0ng!Password3",
            "confirm_password": "NewStr0ng!Password3",
        },
    )
    assert reuse_reset.status_code == 400

    # Prior refresh session is invalidated
    refresh_after = await client.post("/api/v1/auth/refresh", headers={"X-CSRF-Token": csrf})
    assert refresh_after.status_code == 401

    # New password works
    new_login = await client.post(
        "/api/v1/auth/login",
        json={"email": "bob@example.com", "password": "NewStr0ng!Password2"},
    )
    assert new_login.status_code == 200


@pytest.mark.asyncio
async def test_2fa_enrollment_login_and_preferences_sync(client: AsyncClient) -> None:
    with patch("app.api.v1.auth.send_verification_email"):
        await client.post(
            "/api/v1/auth/signup",
            json={
                "name": "Carol Defender",
                "email": "carol@example.com",
                "password": "Str0ng!Password1",
                "confirm_password": "Str0ng!Password1",
            },
        )

    login_resp = await client.post(
        "/api/v1/auth/login",
        json={"email": "carol@example.com", "password": "Str0ng!Password1"},
    )
    token = login_resp.json()["access_token"]
    auth_headers = {"Authorization": f"Bearer {token}"}

    # Update preferences (theme sync)
    pref_resp = await client.patch(
        "/api/v1/users/me/preferences",
        headers=auth_headers,
        json={"theme": "dark", "reduce_effects": True},
    )
    assert pref_resp.status_code == 200
    assert pref_resp.json()["theme"] == "dark"
    assert pref_resp.json()["reduce_effects"] is True

    me_resp = await client.get("/api/v1/users/me", headers=auth_headers)
    assert me_resp.status_code == 200
    assert me_resp.json()["theme"] == "dark"

    # Setup 2FA
    setup_resp = await client.post("/api/v1/auth/2fa/setup", headers=auth_headers)
    assert setup_resp.status_code == 200
    secret = setup_resp.json()["secret"]
    backup_code = setup_resp.json()["backup_codes"][0]
    assert setup_resp.json()["qr_data_uri"].startswith("data:image/png;base64,")

    totp_code = pyotp.TOTP(secret).now()
    verify_2fa = await client.post(
        "/api/v1/auth/2fa/verify",
        headers=auth_headers,
        json={"code": totp_code},
    )
    assert verify_2fa.status_code == 200

    # Login now returns 2FA challenge
    challenge_resp = await client.post(
        "/api/v1/auth/login",
        json={"email": "carol@example.com", "password": "Str0ng!Password1"},
    )
    assert challenge_resp.status_code == 200
    assert challenge_resp.json()["requires_2fa"] is True
    challenge_token = challenge_resp.json()["challenge_token"]

    # Complete 2FA login using a single-use backup code
    complete_resp = await client.post(
        "/api/v1/auth/2fa/login-verify",
        json={"challenge_token": challenge_token, "code": backup_code},
    )
    assert complete_resp.status_code == 200
    assert complete_resp.json()["access_token"]


@pytest.mark.asyncio
async def test_login_rate_limit_and_lockout(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    with patch("app.api.v1.auth.send_verification_email"):
        await client.post(
            "/api/v1/auth/signup",
            json={
                "name": "Dave Target",
                "email": "dave@example.com",
                "password": "Str0ng!Password1",
                "confirm_password": "Str0ng!Password1",
            },
        )

    for _ in range(5):
        resp = await client.post(
            "/api/v1/auth/login",
            json={"email": "dave@example.com", "password": "WrongPassword!9"},
        )
        assert resp.status_code == 401

    user = (
        await db_session.execute(select(User).where(User.email == "dave@example.com"))
    ).scalar_one()
    assert user.failed_login_attempts == 5
    assert user.locked_until is not None

    # 6th attempt within 15 minutes hits rate limiter (429)
    blocked = await client.post(
        "/api/v1/auth/login",
        json={"email": "dave@example.com", "password": "Str0ng!Password1"},
    )
    assert blocked.status_code == 429
