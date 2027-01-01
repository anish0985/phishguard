"""Scan orchestration service combining privacy controls, hybrid ML, and persistence."""

import time

from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import sha256_hash
from app.ml.classifier import classifier_service
from app.ml.ensemble import combine_signals
from app.ml.llm_explainer import generate_llm_explanation
from app.ml.rule_engine import run_rule_engine
from app.models.scan import Scan, ScanInputType
from app.models.user import User
from app.services.url_inspector import inspect_urls


def _normalize_text(text: str) -> str:
    return " ".join(text.strip().split())


async def execute_phishing_scan(
    *,
    content: str,
    input_type: ScanInputType,
    db: AsyncSession,
    redis: Redis,
    user: User | None = None,
    guest_fingerprint: str | None = None,
    inspect_live_urls: bool = True,
) -> Scan:
    """Run the 3-layer hybrid detection pipeline and persist a privacy-compliant Scan row."""
    started = time.perf_counter()

    # 1. Fast first-pass rule extraction to discover URLs
    initial_rules = run_rule_engine(content)
    url_intel = {}
    if inspect_live_urls and initial_rules.extracted_urls:
        url_intel = await inspect_urls(initial_rules.extracted_urls, redis=redis)

    # 2. Final rule scoring incorporating DNS/WHOIS/redirect intelligence
    rule_res = run_rule_engine(content, url_intel=url_intel) if url_intel else initial_rules

    # 3. Supervised ML classifier prediction
    ml_pred = classifier_service.predict(content)

    # 4. Claude plain-language explanation layer (with automatic deterministic fallback)
    llm_res = await generate_llm_explanation(
        message_text=content,
        rule_score=rule_res.score,
        ml_score=ml_pred.phishing_probability,
        triggered_rules=rule_res.triggered_rules,
        rule_reasons=rule_res.reasons,
    )

    # 5. Weighted ensemble fusion
    ensemble = combine_signals(rule_res=rule_res, ml_pred=ml_pred, llm_res=llm_res)
    elapsed_ms = max(1, int((time.perf_counter() - started) * 1000))

    # 6. Privacy rule: store truncated preview ONLY if user opted into saved scan history
    save_preview = bool(user and user.preferences and user.preferences.save_scan_history)
    content_preview = _normalize_text(content)[:240] if save_preview else None

    scan = Scan(
        user_id=user.id if user else None,
        guest_fingerprint_hash=sha256_hash(guest_fingerprint) if (not user and guest_fingerprint) else None,
        input_type=input_type,
        input_hash=sha256_hash(_normalize_text(content)),
        content_preview=content_preview,
        verdict=ensemble.verdict,
        score=ensemble.score,
        confidence=ensemble.confidence,
        reasons=ensemble.reasons,
        signals=ensemble.signals,
        recommended_action=ensemble.recommended_action,
        model_version=ensemble.model_version,
        processing_ms=elapsed_ms,
    )
    db.add(scan)
    await db.flush()
    await db.refresh(scan)
    return scan
