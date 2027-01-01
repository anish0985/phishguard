"""Sandboxed, timeout-limited server-side URL intelligence (DNS, WHOIS age, HEAD redirects)."""

import asyncio
import ipaddress
import json
import logging
import socket
from datetime import UTC, datetime
from typing import Any
from urllib.parse import urljoin, urlparse

import httpx
import tldextract
import whois
from redis.asyncio import Redis

from app.core.config import get_settings
from app.core.security import sha256_hash

logger = logging.getLogger("phishguard.url_inspector")

_CACHE_TTL_SECONDS = 21600  # 6 hours


def _is_public_ip(ip_str: str) -> bool:
    """Return True only if ip_str is a globally routable public IP (SSRF protection)."""
    try:
        addr = ipaddress.ip_address(ip_str)
        return not (
            addr.is_private
            or addr.is_loopback
            or addr.is_link_local
            or addr.is_multicast
            or addr.is_reserved
            or addr.is_unspecified
        )
    except ValueError:
        return False


def _resolve_public_ips(hostname: str) -> list[str]:
    """Resolve hostname DNS A/AAAA records and verify all returned IPs are public."""
    infos = socket.getaddrinfo(hostname, None, proto=socket.IPPROTO_TCP)
    ips = list({info[4][0] for info in infos})
    if not ips or not all(_is_public_ip(ip) for ip in ips):
        return []
    return ips


def _lookup_whois_age_days(registered_domain: str) -> int | None:
    """Perform synchronous WHOIS lookup and return domain age in days if known."""
    try:
        record = whois.whois(registered_domain)
        creation = record.creation_date
        if isinstance(creation, list):
            creation = creation[0] if creation else None
        if not isinstance(creation, datetime):
            return None
        if creation.tzinfo is None:
            creation = creation.replace(tzinfo=UTC)
        age = (datetime.now(UTC) - creation).days
        return max(0, age)
    except Exception:
        return None


async def _inspect_head_redirects(url: str, timeout: float) -> dict[str, Any]:
    """Follow up to 3 HEAD redirects safely without downloading response bodies."""
    current = url
    visited: list[str] = [current]
    try:
        async with httpx.AsyncClient(
            follow_redirects=False,
            timeout=timeout,
            headers={"User-Agent": "PhishGuard-URL-Inspector/1.0"},
        ) as client:
            for _ in range(3):
                parsed = urlparse(current)
                host = parsed.hostname or ""
                if parsed.scheme not in ("http", "https") or not host:
                    break
                public_ips = await asyncio.to_thread(_resolve_public_ips, host)
                if not public_ips:
                    return {"blocked_ssrf": True, "redirect_chain": visited}

                resp = await client.head(current)
                if resp.status_code in (301, 302, 303, 307, 308) and "location" in resp.headers:
                    nxt = urljoin(current, resp.headers["location"])
                    visited.append(nxt)
                    current = nxt
                else:
                    break
    except Exception:
        pass

    initial_domain = tldextract.extract(urlparse(url).hostname or "").registered_domain
    final_host = urlparse(visited[-1]).hostname or ""
    final_domain = tldextract.extract(final_host).registered_domain
    return {
        "redirect_chain": visited,
        "final_host": final_host,
        "redirect_mismatch": bool(initial_domain and final_domain and initial_domain != final_domain),
    }


async def inspect_urls(urls: list[str], redis: Redis | None = None) -> dict[str, dict[str, Any]]:
    """Inspect up to 3 extracted URLs server-side with Redis caching and strict timeouts."""
    if not urls:
        return {}
    settings = get_settings()
    results: dict[str, dict[str, Any]] = {}

    for url in urls[:3]:
        parsed = urlparse(url)
        host = (parsed.hostname or "").lower()
        if not host or parsed.scheme not in ("http", "https"):
            continue

        reg_domain = tldextract.extract(host).registered_domain or host
        cache_key = f"url_intel:{sha256_hash(url)[:24]}"

        if redis is not None:
            try:
                cached = await redis.get(cache_key)
                if cached:
                    data = json.loads(cached)
                    results[url] = data
                    results[reg_domain] = data
                    continue
            except Exception:
                pass

        intel: dict[str, Any] = {"domain": reg_domain}

        # Check SSRF safety first
        try:
            public_ips = await asyncio.wait_for(
                asyncio.to_thread(_resolve_public_ips, host),
                timeout=settings.URL_INSPECT_TIMEOUT_SECONDS,
            )
            intel["dns_resolved"] = bool(public_ips)
        except Exception:
            public_ips = []
            intel["dns_resolved"] = False

        # WHOIS lookup with strict timeout
        try:
            age_days = await asyncio.wait_for(
                asyncio.to_thread(_lookup_whois_age_days, reg_domain),
                timeout=settings.WHOIS_TIMEOUT_SECONDS,
            )
            intel["domain_age_days"] = age_days
        except Exception:
            intel["domain_age_days"] = None

        # Safe HEAD-only redirect inspection if DNS resolved to public IP
        if public_ips:
            redir = await _inspect_head_redirects(url, timeout=settings.URL_INSPECT_TIMEOUT_SECONDS)
            intel.update(redir)

        results[url] = intel
        results[reg_domain] = intel

        if redis is not None:
            try:
                await redis.setex(cache_key, _CACHE_TTL_SECONDS, json.dumps(intel))
            except Exception:
                pass

    return results
