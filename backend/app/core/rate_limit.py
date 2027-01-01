"""Redis-backed rate limiting and guest scan quota utilities."""

import time
from dataclasses import dataclass

from fastapi import HTTPException, Request, status
from redis.asyncio import Redis

from app.core.config import get_settings
from app.core.security import sha256_hash


@dataclass(frozen=True)
class RateLimitResult:
    allowed: bool
    remaining: int
    retry_after_seconds: int


def get_client_ip(request: Request) -> str:
    """Extract client IP respecting X-Forwarded-For when behind a reverse proxy."""
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


async def check_rate_limit(
    redis: Redis,
    key: str,
    max_attempts: int,
    window_seconds: int,
) -> RateLimitResult:
    """Atomic sliding-window rate limiter backed by a Redis sorted set."""
    now = time.time()
    window_start = now - window_seconds
    member = f"{now}:{id(now)}"

    pipe = redis.pipeline()
    pipe.zremrangebyscore(key, 0, window_start)
    pipe.zcard(key)
    pipe.zadd(key, {member: now})
    pipe.expire(key, window_seconds + 1)
    _, current_count, _, _ = await pipe.execute()

    if current_count >= max_attempts:
        # Remove the speculative entry we just added so blocked retries don't extend forever
        await redis.zrem(key, member)
        oldest = await redis.zrange(key, 0, 0, withscores=True)
        retry_after = window_seconds
        if oldest:
            retry_after = max(1, int(window_seconds - (now - oldest[0][1])))
        return RateLimitResult(allowed=False, remaining=0, retry_after_seconds=retry_after)

    remaining = max(0, max_attempts - (current_count + 1))
    return RateLimitResult(allowed=True, remaining=remaining, retry_after_seconds=0)


async def enforce_auth_rate_limit(
    redis: Redis,
    request: Request,
    action: str,
    account_identifier: str | None = None,
) -> None:
    """Enforce 5 attempts per 15 minutes per IP and per account identifier."""
    settings = get_settings()
    ip_hash = sha256_hash(get_client_ip(request))[:16]
    ip_key = f"rl:auth:{action}:ip:{ip_hash}"

    ip_res = await check_rate_limit(
        redis,
        ip_key,
        settings.AUTH_RATE_LIMIT_MAX,
        settings.AUTH_RATE_LIMIT_WINDOW_SECONDS,
    )
    if not ip_res.allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many attempts. Please wait before trying again.",
            headers={"Retry-After": str(ip_res.retry_after_seconds)},
        )

    if account_identifier:
        acct_hash = sha256_hash(account_identifier.strip().lower())[:16]
        acct_key = f"rl:auth:{action}:acct:{acct_hash}"
        acct_res = await check_rate_limit(
            redis,
            acct_key,
            settings.AUTH_RATE_LIMIT_MAX,
            settings.AUTH_RATE_LIMIT_WINDOW_SECONDS,
        )
        if not acct_res.allowed:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many attempts for this account. Please try again later.",
                headers={"Retry-After": str(acct_res.retry_after_seconds)},
            )


async def consume_guest_scan_quota(redis: Redis, guest_fingerprint: str) -> int:
    """Increment and enforce the 3-free-scans limit for unauthenticated guests.

    Returns the remaining free scans after this request.
    """
    settings = get_settings()
    key = f"guest:scans:{sha256_hash(guest_fingerprint)[:24]}"
    count = await redis.incr(key)
    if count == 1:
        await redis.expire(key, 86400 * 30)  # 30-day rolling window per browser fingerprint/IP
    if count > settings.GUEST_FREE_SCANS_LIMIT:
        await redis.decr(key)
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail="Free guest limit reached (3 scans). Create a free account to continue scanning.",
        )
    return max(0, settings.GUEST_FREE_SCANS_LIMIT - count)
