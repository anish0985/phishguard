"""Deterministic phishing rule engine with exact highlight spans and brand lookalike detection."""

import re
from dataclasses import dataclass, field
from typing import Any
from urllib.parse import urlparse

import tldextract
from bs4 import BeautifulSoup
from rapidfuzz.distance import Levenshtein

# Curated high-value target domains frequently impersonated in phishing campaigns
PROTECTED_BRAND_DOMAINS: dict[str, str] = {
    "paypal.com": "PayPal",
    "google.com": "Google",
    "accounts.google.com": "Google",
    "microsoft.com": "Microsoft",
    "login.microsoftonline.com": "Microsoft",
    "apple.com": "Apple",
    "icloud.com": "Apple iCloud",
    "amazon.com": "Amazon",
    "netflix.com": "Netflix",
    "chase.com": "Chase Bank",
    "bankofamerica.com": "Bank of America",
    "wellsfargo.com": "Wells Fargo",
    "citibank.com": "Citibank",
    "instagram.com": "Instagram",
    "facebook.com": "Facebook",
    "linkedin.com": "LinkedIn",
    "github.com": "GitHub",
    "dropbox.com": "Dropbox",
    "dhl.com": "DHL",
    "fedex.com": "FedEx",
    "usps.com": "USPS",
    "ups.com": "UPS",
    "irs.gov": "IRS",
    "coinbase.com": "Coinbase",
    "binance.com": "Binance",
    "whatsapp.com": "WhatsApp",
    "stripe.com": "Stripe",
}

URL_SHORTENERS: set[str] = {
    "bit.ly",
    "tinyurl.com",
    "t.co",
    "goo.gl",
    "ow.ly",
    "is.gd",
    "buff.ly",
    "rb.gy",
    "cutt.ly",
    "shorturl.at",
    "tiny.cc",
    "rebrand.ly",
    "bl.ink",
    "soo.gd",
    "s.id",
    "clck.ru",
}

SUSPICIOUS_TLDS: set[str] = {
    "tk",
    "ml",
    "ga",
    "cf",
    "gq",
    "xyz",
    "top",
    "click",
    "loan",
    "work",
    "zip",
    "mov",
    "cam",
    "icu",
    "buzz",
    "rest",
    "surf",
    "monster",
}

URGENCY_PATTERNS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"\b(?:urgent|immediately|act now|right away|asap)\b", re.I), "Urgency pressure language"),
    (
        re.compile(
            r"\b(?:account\s+(?:has been\s+)?(?:suspended|locked|disabled|compromised|limited|restricted))\b",
            re.I,
        ),
        "Account suspension or lockout threat",
    ),
    (
        re.compile(r"\b(?:within\s+\d+\s+(?:hours?|minutes?|days?)|expires?\s+(?:today|soon)|final\s+(?:notice|warning))\b", re.I),
        "Artificial deadline pressure",
    ),
    (
        re.compile(r"\b(?:unauthorized\s+(?:login|access|activity|transaction)|suspicious\s+sign[- ]?in)\b", re.I),
        "Fear-inducing security alert lure",
    ),
    (
        re.compile(r"\b(?:legal\s+action|arrest\s+warrant|tax\s+penalty|irs\s+notice)\b", re.I),
        "Coercive legal or government penalty threat",
    ),
]

CREDENTIAL_PATTERNS: list[tuple[re.Pattern[str], str]] = [
    (
        re.compile(
            r"\b(?:verify\s+your\s+(?:account|identity|password|card)|confirm\s+your\s+(?:password|pin|details|credentials))\b",
            re.I,
        ),
        "Direct request to verify credentials or identity",
    ),
    (
        re.compile(
            r"\b(?:enter\s+your\s+(?:password|pin|otp|ssn|social\s+security|cvv|seed\s+phrase|recovery\s+phrase))\b",
            re.I,
        ),
        "Requests sensitive secrets (password, OTP, SSN, CVV, or seed phrase)",
    ),
    (
        re.compile(r"\b(?:update\s+(?:your\s+)?(?:billing|payment|bank)\s+(?:info|information|method|details))\b", re.I),
        "Requests payment or banking detail update",
    ),
    (
        re.compile(r"\b(?:click\s+(?:here|below|the\s+link)\s+to\s+(?:login|sign\s*in|verify|unlock|claim))\b", re.I),
        "Call-to-action directing to a login or claim link",
    ),
]

URL_REGEX = re.compile(
    r"(?:https?://[^\s<>\"'\]\)]+|(?<![@\w])(?:www\.)?[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+(?:/[^\s<>\"'\]\)]*)?)",
    re.I,
)

MARKDOWN_LINK_REGEX = re.compile(r"\[([^\]]+)\]\((https?://[^\s\)]+)\)", re.I)

HOMOGLYPH_TABLE = str.maketrans(
    {
        "0": "o",
        "1": "l",
        "3": "e",
        "4": "a",
        "5": "s",
        "7": "t",
        "@": "a",
        "$": "s",
    }
)


@dataclass
class HighlightSpan:
    start: int
    end: int
    text: str
    category: str
    reason: str
    severity: str  # "high" | "medium" | "low"

    def to_dict(self) -> dict[str, Any]:
        return {
            "start": self.start,
            "end": self.end,
            "text": self.text,
            "category": self.category,
            "reason": self.reason,
            "severity": self.severity,
        }


@dataclass
class RuleEngineResult:
    score: float  # 0.0 .. 1.0
    force_phishing_floor: bool
    reasons: list[str]
    triggered_rules: list[str]
    extracted_urls: list[str]
    highlights: list[dict[str, Any]] = field(default_factory=list)
    url_findings: list[dict[str, Any]] = field(default_factory=list)


def _normalize_homoglyphs(domain_label: str) -> str:
    normalized = domain_label.lower().translate(HOMOGLYPH_TABLE)
    normalized = normalized.replace("rn", "m").replace("vv", "w")
    return normalized


def _extract_registered_domain(url_or_host: str) -> tuple[str, str, str]:
    """Return (registered_domain, domain_label, tld) using tldextract."""
    candidate = url_or_host if "://" in url_or_host else f"http://{url_or_host}"
    parsed = urlparse(candidate)
    host = (parsed.hostname or "").lower().strip(".")
    ext = tldextract.extract(host)
    if ext.domain and ext.suffix:
        return f"{ext.domain}.{ext.suffix}", ext.domain, ext.suffix
    return host, ext.domain or host, ext.suffix or ""


def _check_lookalike_domain(host: str) -> tuple[str | None, int | None]:
    """Check if a host closely mimics a protected brand domain via Levenshtein or homoglyphs."""
    reg_domain, domain_label, _ = _extract_registered_domain(host)
    if not reg_domain or reg_domain in PROTECTED_BRAND_DOMAINS:
        return None, None

    norm_host_compact = _normalize_homoglyphs(host).replace("-", "")
    label_parts = [p for p in re.split(r"[-_]", domain_label) if len(p) >= 4]
    norm_label = _normalize_homoglyphs(domain_label)

    for brand_domain, brand_name in PROTECTED_BRAND_DOMAINS.items():
        brand_label = _extract_registered_domain(brand_domain)[1]
        if len(brand_label) < 4:
            continue

        # 1. Subdomain or hyphenated brand embedding (e.g., paypal.com.evil.tk or paypa1-verify.tk)
        if brand_domain in host and reg_domain != brand_domain:
            return brand_name, 0
        if brand_label in norm_host_compact and reg_domain != brand_domain:
            if "-" in reg_domain or host != reg_domain:
                return brand_name, 1

        # 2. Full label homoglyph / Levenshtein similarity
        if norm_label == brand_label and reg_domain != brand_domain:
            return brand_name, 1
        dist = Levenshtein.distance(domain_label, brand_label)
        norm_dist = Levenshtein.distance(norm_label, brand_label)
        best_dist = min(dist, norm_dist)
        if 1 <= best_dist <= (2 if len(brand_label) >= 7 else 1):
            return brand_name, best_dist

        # 3. Token-level similarity for hyphenated labels (e.g., paypa1 in paypa1-verify)
        for part in label_parts:
            norm_part = _normalize_homoglyphs(part)
            if norm_part == brand_label:
                return brand_name, 1
            part_dist = min(
                Levenshtein.distance(part, brand_label),
                Levenshtein.distance(norm_part, brand_label),
            )
            if 1 <= part_dist <= 1:
                return brand_name, part_dist

    return None, None


def _is_ip_literal(host: str) -> bool:
    return bool(re.fullmatch(r"\d{1,3}(?:\.\d{1,3}){3}", host))


def _dedupe_highlights(spans: list[HighlightSpan]) -> list[dict[str, Any]]:
    """Sort and remove overlapping highlight spans, preferring higher severity."""
    severity_rank = {"high": 3, "medium": 2, "low": 1}
    ordered = sorted(spans, key=lambda s: (s.start, -severity_rank.get(s.severity, 0), -(s.end - s.start)))
    kept: list[HighlightSpan] = []
    for span in ordered:
        if any(not (span.end <= k.start or span.start >= k.end) for k in kept):
            continue
        kept.append(span)
    return [s.to_dict() for s in kept]


def run_rule_engine(
    text: str,
    url_intel: dict[str, dict[str, Any]] | None = None,
) -> RuleEngineResult:
    """Analyze message/URL text using deterministic heuristic security rules."""
    url_intel = url_intel or {}
    points = 0.0
    force_floor = False
    reasons: list[str] = []
    triggered_rules: list[str] = []
    spans: list[HighlightSpan] = []
    extracted_urls: list[str] = []
    url_findings: list[dict[str, Any]] = []

    def add_reason(msg: str) -> None:
        if msg not in reasons:
            reasons.append(msg)

    # 1. Urgency & fear keywords
    urgency_hits = 0
    for pattern, label in URGENCY_PATTERNS:
        for match in pattern.finditer(text):
            urgency_hits += 1
            spans.append(
                HighlightSpan(
                    start=match.start(),
                    end=match.end(),
                    text=match.group(0),
                    category="urgency",
                    reason=label,
                    severity="medium",
                )
            )
            if "urgency_keywords" not in triggered_rules:
                triggered_rules.append("urgency_keywords")
            add_reason(f"{label} detected ('{match.group(0)}').")
    if urgency_hits:
        points += min(0.28, 0.14 + 0.07 * (urgency_hits - 1))

    # 2. Credential / sensitive info harvesting language
    cred_hits = 0
    for pattern, label in CREDENTIAL_PATTERNS:
        for match in pattern.finditer(text):
            cred_hits += 1
            spans.append(
                HighlightSpan(
                    start=match.start(),
                    end=match.end(),
                    text=match.group(0),
                    category="credential_request",
                    reason=label,
                    severity="high",
                )
            )
            if "credential_request" not in triggered_rules:
                triggered_rules.append("credential_request")
            add_reason(f"{label} ('{match.group(0)}').")
    if cred_hits:
        points += min(0.32, 0.18 + 0.07 * (cred_hits - 1))

    # 3. Mismatched anchor text vs href (HTML & Markdown)
    if "<a " in text.lower() or "<a\t" in text.lower():
        soup = BeautifulSoup(text, "html.parser")
        for anchor in soup.find_all("a", href=True):
            href = str(anchor["href"]).strip()
            anchor_text = anchor.get_text(strip=True)
            if href.startswith(("http://", "https://")) and "." in anchor_text and " " not in anchor_text:
                href_domain = _extract_registered_domain(href)[0]
                text_domain = _extract_registered_domain(anchor_text)[0]
                if href_domain and text_domain and href_domain != text_domain:
                    points += 0.35
                    force_floor = True
                    triggered_rules.append("mismatched_anchor_href")
                    add_reason(
                        f"Mismatched link detected: text shows '{text_domain}' but points to '{href_domain}'."
                    )
                    idx = text.find(href)
                    if idx != -1:
                        spans.append(
                            HighlightSpan(
                                start=idx,
                                end=idx + len(href),
                                text=href,
                                category="mismatched_link",
                                reason=f"Link destination ({href_domain}) does not match displayed text ({text_domain})",
                                severity="high",
                            )
                        )

    for md_match in MARKDOWN_LINK_REGEX.finditer(text):
        label_text, href = md_match.group(1), md_match.group(2)
        if "." in label_text and " " not in label_text:
            href_domain = _extract_registered_domain(href)[0]
            text_domain = _extract_registered_domain(label_text)[0]
            if href_domain and text_domain and href_domain != text_domain:
                points += 0.35
                force_floor = True
                triggered_rules.append("mismatched_anchor_href")
                add_reason(
                    f"Mismatched Markdown link: displays '{text_domain}' but targets '{href_domain}'."
                )
                spans.append(
                    HighlightSpan(
                        start=md_match.start(),
                        end=md_match.end(),
                        text=md_match.group(0),
                        category="mismatched_link",
                        reason=f"Target {href_domain} differs from label {text_domain}",
                        severity="high",
                    )
                )

    # 4. URL extraction & domain intelligence checks
    seen_urls: set[str] = set()
    for match in URL_REGEX.finditer(text):
        raw_url = match.group(0).rstrip(".,;:!?)'\"")
        # Avoid matching ordinary decimal numbers or file names like index.html without scheme
        if "://" not in raw_url:
            ext = tldextract.extract(raw_url.split("/")[0])
            if not ext.suffix or len(ext.suffix) < 2:
                continue
        normalized_url = raw_url if "://" in raw_url else f"http://{raw_url}"
        if normalized_url not in seen_urls:
            seen_urls.add(normalized_url)
            extracted_urls.append(normalized_url)

        parsed = urlparse(normalized_url)
        host = (parsed.hostname or "").lower()
        if not host:
            continue

        reg_domain, _, tld = _extract_registered_domain(host)
        url_risk_reasons: list[str] = []
        severity = "low"

        if normalized_url.startswith("http://") and "://" in raw_url:
            points += 0.08
            triggered_rules.append("insecure_http")
            url_risk_reasons.append("Uses unencrypted HTTP instead of HTTPS")
            severity = "medium"

        if _is_ip_literal(host):
            points += 0.30
            force_floor = True
            triggered_rules.append("ip_literal_url")
            url_risk_reasons.append("Uses a raw IP address instead of a domain name")
            add_reason(f"Suspicious raw IP URL ({host}) instead of a legitimate domain.")
            severity = "high"

        if "xn--" in host:
            points += 0.25
            triggered_rules.append("punycode_idn")
            url_risk_reasons.append("Uses Punycode internationalized domain encoding (potential homograph)")
            add_reason(f"Punycode domain '{host}' may disguise lookalike characters.")
            severity = "high"

        if reg_domain in URL_SHORTENERS:
            points += 0.18
            triggered_rules.append("url_shortener")
            url_risk_reasons.append(f"Uses URL shortener ({reg_domain}) that hides final destination")
            add_reason(f"Contains URL shortener '{reg_domain}', masking the real destination.")
            severity = "medium"

        if tld in SUSPICIOUS_TLDS:
            points += 0.16
            triggered_rules.append("suspicious_tld")
            url_risk_reasons.append(f"Uses high-abuse top-level domain (.{tld})")
            add_reason(f"Domain '{reg_domain}' uses a frequently abused top-level domain (.{tld}).")
            severity = "medium" if severity == "low" else severity

        brand_name, lev_dist = _check_lookalike_domain(host)
        if brand_name is not None:
            points += 0.42
            force_floor = True
            triggered_rules.append("lookalike_domain")
            msg = f"Lookalike domain '{host}' closely imitates {brand_name}"
            url_risk_reasons.append(msg)
            add_reason(f"{msg} (Levenshtein distance={lev_dist}).")
            severity = "high"

        if parsed.username or "@" in parsed.netloc:
            points += 0.30
            force_floor = True
            triggered_rules.append("userinfo_in_url")
            url_risk_reasons.append("Contains '@' userinfo obfuscation in URL authority")
            add_reason("URL uses '@' authority trick to disguise the real host.")
            severity = "high"

        # Incorporate WHOIS / redirect intelligence if available
        intel = url_intel.get(normalized_url) or url_intel.get(reg_domain) or {}
        domain_age_days = intel.get("domain_age_days")
        if isinstance(domain_age_days, int) and domain_age_days >= 0:
            if domain_age_days <= 30:
                points += 0.28
                triggered_rules.append("newly_registered_domain")
                url_risk_reasons.append(f"Very newly registered domain ({domain_age_days} days old)")
                add_reason(f"Domain '{reg_domain}' was registered only {domain_age_days} days ago.")
                severity = "high"
            elif domain_age_days <= 90:
                points += 0.14
                triggered_rules.append("young_domain")
                url_risk_reasons.append(f"Recently registered domain ({domain_age_days} days old)")
                add_reason(f"Domain '{reg_domain}' is relatively new ({domain_age_days} days old).")
                severity = "medium" if severity == "low" else severity

        if intel.get("redirect_mismatch"):
            points += 0.22
            triggered_rules.append("cross_domain_redirect")
            final_host = intel.get("final_host", "unknown")
            url_risk_reasons.append(f"Redirects to a different domain ({final_host})")
            add_reason(f"Link redirects away from '{reg_domain}' to '{final_host}'.")
            severity = "high"

        if url_risk_reasons:
            spans.append(
                HighlightSpan(
                    start=match.start(),
                    end=match.start() + len(raw_url),
                    text=raw_url,
                    category="risky_url",
                    reason="; ".join(url_risk_reasons),
                    severity=severity,
                )
            )
            url_findings.append(
                {
                    "url": normalized_url,
                    "domain": reg_domain,
                    "severity": severity,
                    "reasons": url_risk_reasons,
                    "intel": intel,
                }
            )

    # Combo bonus: urgency + credential request + external URL is classic phishing structure
    if "urgency_keywords" in triggered_rules and "credential_request" in triggered_rules and extracted_urls:
        points += 0.15
        triggered_rules.append("urgency_credential_url_trifecta")

    unique_rules = list(dict.fromkeys(triggered_rules))
    clamped_score = round(min(1.0, max(0.0, points)), 4)

    return RuleEngineResult(
        score=clamped_score,
        force_phishing_floor=force_floor,
        reasons=reasons[:6],
        triggered_rules=unique_rules,
        extracted_urls=extracted_urls,
        highlights=_dedupe_highlights(spans),
        url_findings=url_findings,
    )
