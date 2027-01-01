"""Email transport service for verification and password reset links."""

import logging
import smtplib
from email.message import EmailMessage

from app.core.config import get_settings

logger = logging.getLogger("phishguard.email")


def send_email(to_email: str, subject: str, body_text: str, body_html: str | None = None) -> None:
    """Send an email via SMTP when configured, or log cleanly in development/test."""
    settings = get_settings()
    if not settings.SMTP_HOST:
        logger.info(
            "SMTP not configured; email dispatch simulated | to=%s | subject=%s | body=%s",
            to_email,
            subject,
            body_text,
        )
        if settings.ENVIRONMENT == "development":
            import os
            from pathlib import Path

            outbox = Path("/tmp/dev_outbox.log") if os.getenv("VERCEL") else Path("dev_outbox.log")
            try:
                with outbox.open("a", encoding="utf-8") as f:
                    f.write(f"--- TO: {to_email} | SUBJECT: {subject} ---\n{body_text}\n\n")
            except OSError:
                pass
        return

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = settings.SMTP_FROM_EMAIL
    msg["To"] = to_email
    msg.set_content(body_text)
    if body_html:
        msg.add_alternative(body_html, subtype="html")

    with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=10) as server:
        if settings.SMTP_USE_TLS:
            server.starttls()
        if settings.SMTP_USER and settings.SMTP_PASSWORD:
            server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
        server.send_message(msg)


def send_verification_email(to_email: str, name: str, raw_token: str) -> None:
    """Send account email verification link."""
    settings = get_settings()
    verify_url = f"{settings.FRONTEND_URL.rstrip('/')}/verify-email?token={raw_token}"
    subject = "Verify your PhishGuard email"
    body_text = (
        f"Hi {name},\n\n"
        f"Please verify your email address before running authenticated scans:\n{verify_url}\n\n"
        f"This link expires in {settings.EMAIL_VERIFICATION_EXPIRE_HOURS} hours."
    )
    send_email(to_email, subject, body_text)


def send_password_reset_email(to_email: str, name: str, raw_token: str) -> None:
    """Send single-use 30-minute password reset link."""
    settings = get_settings()
    reset_url = f"{settings.FRONTEND_URL.rstrip('/')}/reset-password?token={raw_token}"
    subject = "Reset your PhishGuard password"
    body_text = (
        f"Hi {name},\n\n"
        f"A password reset was requested for your PhishGuard account.\n"
        f"Use this single-use link within {settings.PASSWORD_RESET_EXPIRE_MINUTES} minutes:\n"
        f"{reset_url}\n\n"
        "If you did not request this, you can safely ignore this email."
    )
    send_email(to_email, subject, body_text)
