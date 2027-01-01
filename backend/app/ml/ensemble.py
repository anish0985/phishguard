"""Hybrid ensemble combining Rule Engine (0.35), ML Classifier (0.45), and Claude LLM (0.20)."""

from dataclasses import dataclass
from typing import Any

from app.ml.classifier import ClassifierPrediction
from app.ml.llm_explainer import LlmAnalysisResult
from app.ml.rule_engine import RuleEngineResult
from app.models.scan import Verdict

# Documented hybrid weights
WEIGHT_RULE_WITH_LLM = 0.35
WEIGHT_ML_WITH_LLM = 0.45
WEIGHT_LLM = 0.20

# Re-normalized weights when LLM API is unconfigured or unavailable
WEIGHT_RULE_NO_LLM = 0.44
WEIGHT_ML_NO_LLM = 0.56

ADVISORY_DISCLAIMER = (
    "Advisory notice: Automated phishing detection is probabilistic and cannot guarantee 100% accuracy. "
    "Always verify unexpected requests through an independent official channel."
)


@dataclass
class EnsembleOutput:
    verdict: Verdict
    score: float  # 0.0 .. 100.0
    confidence: float  # 0.0 .. 0.99 (never claims 100%)
    reasons: list[str]
    recommended_action: str
    signals: dict[str, Any]
    model_version: str


def _ensure_3_to_5_reasons(
    verdict: Verdict,
    rule_res: RuleEngineResult,
    ml_pred: ClassifierPrediction,
    llm_res: LlmAnalysisResult,
) -> list[str]:
    """Build 3 to 5 plain-language reasons without leaking empty placeholders."""
    combined: list[str] = []
    for r in llm_res.reasons + rule_res.reasons:
        if r and r not in combined:
            combined.append(r)

    if ml_pred.phishing_probability >= 0.70:
        combined.append(
            f"Text patterns closely match known phishing campaigns ({ml_pred.phishing_probability * 100:.0f}% ML risk)."
        )
    elif ml_pred.phishing_probability <= 0.25:
        combined.append(
            f"Language structure aligns with benign everyday messages ({(1 - ml_pred.phishing_probability) * 100:.0f}% benign likelihood)."
        )

    if verdict == Verdict.SAFE:
        defaults = [
            "No urgent coercion or credential-harvesting phrases were detected.",
            "No lookalike domains, raw IP links, or URL shorteners were flagged.",
            "Overall linguistic and link signals indicate low phishing risk.",
        ]
    elif verdict == Verdict.SUSPICIOUS:
        defaults = [
            "Message contains moderate social-engineering or link ambiguity signals.",
            "Sender intent cannot be fully confirmed from text alone.",
            "Verify the sender independently before clicking links or sharing information.",
        ]
    else:
        defaults = [
            "Multiple high-risk phishing indicators were detected simultaneously.",
            "Message uses deceptive links or urgent pressure to elicit unsafe action.",
            "Do not open embedded links, attachments, or reply with sensitive details.",
        ]

    for d in defaults:
        if len(combined) >= 3:
            break
        if d not in combined:
            combined.append(d)

    return combined[:5]


def _default_action(verdict: Verdict) -> str:
    if verdict == Verdict.PHISHING:
        return "Do not click any links, do not reply, report as phishing, and delete the message."
    if verdict == Verdict.SUSPICIOUS:
        return "Do not click links directly; verify the request via the organization's official website or app."
    return "No major threats detected. Remain cautious with unexpected requests or attachments."


def combine_signals(
    rule_res: RuleEngineResult,
    ml_pred: ClassifierPrediction,
    llm_res: LlmAnalysisResult,
) -> EnsembleOutput:
    """Compute weighted hybrid risk score, verdict, calibrated confidence, and signals payload."""
    if llm_res.available and llm_res.score is not None:
        weights = {
            "rule_engine": WEIGHT_RULE_WITH_LLM,
            "ml_classifier": WEIGHT_ML_WITH_LLM,
            "llm_explainer": WEIGHT_LLM,
        }
        raw_prob = (
            weights["rule_engine"] * rule_res.score
            + weights["ml_classifier"] * ml_pred.phishing_probability
            + weights["llm_explainer"] * llm_res.score
        )
    else:
        weights = {
            "rule_engine": WEIGHT_RULE_NO_LLM,
            "ml_classifier": WEIGHT_ML_NO_LLM,
            "llm_explainer": 0.0,
        }
        raw_prob = (
            weights["rule_engine"] * rule_res.score
            + weights["ml_classifier"] * ml_pred.phishing_probability
        )

    score_pct = round(min(100.0, max(0.0, raw_prob * 100.0)), 2)

    # High-confidence deterministic floor for severe spoofing (e.g., exact lookalike / mismatched href)
    if rule_res.force_phishing_floor and score_pct < 70.0:
        score_pct = 70.0

    if score_pct >= 65.0:
        verdict = Verdict.PHISHING
    elif score_pct >= 30.0:
        verdict = Verdict.SUSPICIOUS
    else:
        verdict = Verdict.SAFE

    # Honest calibrated confidence capped at 0.97 (never claims 100% certainty)
    agreement_spread = abs(rule_res.score - ml_pred.phishing_probability)
    margin_from_boundary = min(abs(score_pct - 30.0), abs(score_pct - 65.0)) / 35.0
    raw_confidence = 0.62 + 0.25 * margin_from_boundary + 0.10 * (1.0 - agreement_spread)
    confidence = round(min(0.97, max(0.50, raw_confidence)), 3)

    reasons = _ensure_3_to_5_reasons(verdict, rule_res, ml_pred, llm_res)
    action = llm_res.recommended_action or _default_action(verdict)

    signals = {
        "weights": weights,
        "layer_scores": {
            "rule_engine": round(rule_res.score * 100.0, 2),
            "ml_classifier": round(ml_pred.phishing_probability * 100.0, 2),
            "llm_explainer": round(llm_res.score * 100.0, 2) if llm_res.score is not None else None,
        },
        "triggered_rules": rule_res.triggered_rules,
        "extracted_urls": rule_res.extracted_urls,
        "url_findings": rule_res.url_findings,
        "highlights": rule_res.highlights,
        "ml_model": ml_pred.model_used,
        "llm_provider": llm_res.provider,
        "disclaimer": ADVISORY_DISCLAIMER,
    }

    return EnsembleOutput(
        verdict=verdict,
        score=score_pct,
        confidence=confidence,
        reasons=reasons,
        recommended_action=action,
        signals=signals,
        model_version=f"{ml_pred.model_used}+rules-v1",
    )
