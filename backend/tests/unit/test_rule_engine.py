"""Unit tests for the deterministic phishing rule engine and weighted ensemble."""

from app.ml.classifier import ClassifierPrediction
from app.ml.ensemble import combine_signals
from app.ml.llm_explainer import LlmAnalysisResult
from app.ml.rule_engine import run_rule_engine
from app.models.scan import Verdict


def test_rule_engine_detects_lookalike_domain_and_urgency() -> None:
    msg = (
        "URGENT: Your PayPal account has been suspended! "
        "Verify your password within 24 hours at http://paypa1-verify.tk/login"
    )
    res = run_rule_engine(msg)
    assert res.score >= 0.60
    assert res.force_phishing_floor is True
    assert "urgency_keywords" in res.triggered_rules
    assert "credential_request" in res.triggered_rules
    assert "lookalike_domain" in res.triggered_rules
    assert "suspicious_tld" in res.triggered_rules
    assert any("PayPal" in r for r in res.reasons)
    assert len(res.highlights) >= 3
    for h in res.highlights:
        assert msg[h["start"] : h["end"]] == h["text"]


def test_rule_engine_detects_mismatched_anchor_and_shortener() -> None:
    html = (
        '<p>Please sign in via <a href="https://evil-stealer.xyz/login">'
        "https://paypal.com/security</a> or bit.ly/reset-now</p>"
    )
    res = run_rule_engine(html)
    assert "mismatched_anchor_href" in res.triggered_rules
    assert "url_shortener" in res.triggered_rules
    assert "suspicious_tld" in res.triggered_rules
    assert res.force_phishing_floor is True


def test_rule_engine_incorporates_new_whois_domain_age() -> None:
    url = "https://brand-new-portal.com/login"
    res = run_rule_engine(url, url_intel={url: {"domain_age_days": 4, "redirect_mismatch": False}})
    assert "newly_registered_domain" in res.triggered_rules
    assert res.score > 0.2


def test_ensemble_weighting_with_and_without_llm() -> None:
    rule_res = run_rule_engine("Hey, are we still meeting at 2pm for coffee?")
    ml_pred = ClassifierPrediction(phishing_probability=0.05, model_used="tfidf-logreg")

    no_llm = combine_signals(
        rule_res=rule_res,
        ml_pred=ml_pred,
        llm_res=LlmAnalysisResult(
            available=False, score=None, reasons=[], recommended_action=None, provider="fallback"
        ),
    )
    assert no_llm.verdict == Verdict.SAFE
    assert no_llm.score < 30.0
    assert 3 <= len(no_llm.reasons) <= 5
    assert no_llm.confidence < 1.0
    assert no_llm.signals["weights"] == {"rule_engine": 0.44, "ml_classifier": 0.56, "llm_explainer": 0.0}

    with_llm = combine_signals(
        rule_res=rule_res,
        ml_pred=ml_pred,
        llm_res=LlmAnalysisResult(
            available=True,
            score=0.90,
            reasons=["LLM detected subtle social engineering."],
            recommended_action="Verify via phone.",
            provider="claude:test",
        ),
    )
    assert with_llm.signals["weights"] == {
        "rule_engine": 0.35,
        "ml_classifier": 0.45,
        "llm_explainer": 0.20,
    }
    assert with_llm.score > no_llm.score
