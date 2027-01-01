"""Integration tests for Scan APIs, Guest quota, Verification gate, History, Feedback, and Admin."""

from io import BytesIO
from unittest.mock import AsyncMock, patch

import pytest
from httpx import AsyncClient
from PIL import Image
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user import User, UserRole


def _make_png_bytes() -> bytes:
    img = Image.new("RGB", (120, 40), color=(255, 255, 255))
    buf = BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


@pytest.mark.asyncio
async def test_guest_scan_quota_and_phishing_vs_safe(client: AsyncClient) -> None:
    headers = {"X-Guest-Id": "guest-browser-abc"}

    with patch("app.services.scan_service.inspect_urls", new=AsyncMock(return_value={})):
        # 1. Phishing text scan
        r1 = await client.post(
            "/api/v1/scan/text",
            headers=headers,
            json={
                "text": (
                    "URGENT: Your PayPal account is suspended. "
                    "Verify your password immediately at http://paypa1-login.tk"
                )
            },
        )
        assert r1.status_code == 200
        d1 = r1.json()
        assert d1["verdict"] == "phishing"
        assert d1["score"] >= 65.0
        assert d1["guest_scans_remaining"] == 2
        assert 3 <= len(d1["reasons"]) <= 5
        assert len(d1["signals"]["highlights"]) >= 1

        # 2. Benign text scan
        r2 = await client.post(
            "/api/v1/scan/text",
            headers=headers,
            json={"text": "Hey, lunch at 12:30 tomorrow near the office?"},
        )
        assert r2.status_code == 200
        assert r2.json()["verdict"] == "safe"
        assert r2.json()["guest_scans_remaining"] == 1

        # 3. URL scan
        r3 = await client.post(
            "/api/v1/scan/url",
            headers=headers,
            json={"url": "https://bit.ly/suspicious-redirect"},
        )
        assert r3.status_code == 200
        assert r3.json()["guest_scans_remaining"] == 0

        # 4. 4th guest scan is blocked with 402 prompting signup
        r4 = await client.post(
            "/api/v1/scan/text",
            headers=headers,
            json={"text": "Another test message"},
        )
        assert r4.status_code == 402


@pytest.mark.asyncio
async def test_verified_user_scans_ocr_history_feedback_and_admin(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    verify_tokens: list[str] = []
    with patch(
        "app.api.v1.auth.send_verification_email",
        side_effect=lambda _e, _n, tok: verify_tokens.append(tok),
    ):
        await client.post(
            "/api/v1/auth/signup",
            json={
                "name": "Eva Analyst",
                "email": "eva@example.com",
                "password": "Str0ng!Password1",
                "confirm_password": "Str0ng!Password1",
            },
        )

    login_resp = await client.post(
        "/api/v1/auth/login",
        json={"email": "eva@example.com", "password": "Str0ng!Password1"},
    )
    token = login_resp.json()["access_token"]
    auth = {"Authorization": f"Bearer {token}"}

    # Unverified user cannot run authenticated scans yet
    blocked_scan = await client.post(
        "/api/v1/scan/text",
        headers=auth,
        json={"text": "Test message before email verification"},
    )
    assert blocked_scan.status_code == 403

    # Verify email
    await client.post("/api/v1/auth/verify-email", json={"token": verify_tokens[0]})

    # Enable saved scan previews in preferences
    await client.patch(
        "/api/v1/users/me/preferences",
        headers=auth,
        json={"save_scan_history": True},
    )

    with patch("app.services.scan_service.inspect_urls", new=AsyncMock(return_value={})):
        scan_resp = await client.post(
            "/api/v1/scan/text",
            headers=auth,
            json={"text": "Urgent Microsoft alert: verify your password at http://micr0soft-auth.xyz"},
        )
        assert scan_resp.status_code == 200
        scan_id = scan_resp.json()["id"]
        assert scan_resp.json()["content_preview"] is not None

        # Image OCR scan (mocking pytesseract call)
        with patch(
            "app.services.ocr_service.pytesseract.image_to_string",
            return_value="Apple ID locked! Verify at http://apple-verify.tk",
        ):
            img_resp = await client.post(
                "/api/v1/scan/image",
                headers=auth,
                files={"file": ("screenshot.png", _make_png_bytes(), "image/png")},
            )
            assert img_resp.status_code == 200
            assert img_resp.json()["input_type"] == "image"
            assert "Apple ID locked" in img_resp.json()["extracted_text"]
            img_scan_id = img_resp.json()["id"]

    # History & search
    hist = await client.get("/api/v1/scans?q=Microsoft", headers=auth)
    assert hist.status_code == 200
    assert hist.json()["total"] == 1
    assert hist.json()["stats"]["scans_today"] == 2

    # Submit feedback ("Mark as safe" disagrees with phishing verdict -> flags scan)
    fb_resp = await client.post(
        f"/api/v1/scans/{scan_id}/feedback",
        headers=auth,
        json={"user_verdict": "safe", "comment": "False positive test"},
    )
    assert fb_resp.status_code == 201
    fb_id = fb_resp.json()["id"]

    # Non-admin cannot access admin endpoints
    non_admin = await client.get("/api/v1/admin/users", headers=auth)
    assert non_admin.status_code == 403

    # Promote Eva to admin and verify admin console endpoints
    eva = (await db_session.execute(select(User).where(User.email == "eva@example.com"))).scalar_one()
    eva.role = UserRole.ADMIN
    await db_session.commit()

    admin_users = await client.get("/api/v1/admin/users", headers=auth)
    assert admin_users.status_code == 200
    assert admin_users.json()["total"] >= 1

    flagged = await client.get("/api/v1/admin/flagged", headers=auth)
    assert flagged.status_code == 200
    assert len(flagged.json()["flagged_scans"]) == 1
    assert len(flagged.json()["pending_feedback"]) == 1

    approve_fb = await client.patch(
        f"/api/v1/admin/feedback/{fb_id}",
        headers=auth,
        json={"review_status": "approved"},
    )
    assert approve_fb.status_code == 200
    assert approve_fb.json()["review_status"] == "approved"

    stats = await client.get("/api/v1/admin/model-stats", headers=auth)
    assert stats.status_code == 200
    assert stats.json()["total_scans"] >= 2

    # Bulk delete user scans
    bulk_del = await client.post(
        "/api/v1/scans/bulk-delete",
        headers=auth,
        json={"scan_ids": [scan_id, img_scan_id]},
    )
    assert bulk_del.status_code == 200
    hist_after = await client.get("/api/v1/scans", headers=auth)
    assert hist_after.json()["total"] == 0
