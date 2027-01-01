"""Security audit logging helper."""

import uuid
from typing import Any

from fastapi import Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.rate_limit import get_client_ip
from app.models.audit_log import AuditLog


async def record_audit_event(
    db: AsyncSession,
    event_type: str,
    user_id: uuid.UUID | None = None,
    request: Request | None = None,
    metadata: dict[str, Any] | None = None,
) -> None:
    """Persist a structured authentication or security audit event."""
    ip_address: str | None = None
    user_agent: str | None = None

    if request is not None:
        raw_ip = get_client_ip(request)
        ip_address = None if raw_ip == "unknown" else raw_ip
        ua = request.headers.get("user-agent")
        user_agent = ua[:512] if ua else None

    entry = AuditLog(
        user_id=user_id,
        event_type=event_type,
        ip_address=ip_address,
        user_agent=user_agent,
        metadata_json=metadata or {},
    )
    db.add(entry)
    await db.flush()
