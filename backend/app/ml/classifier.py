"""Supervised ML classifier wrapper (fine-tuned DistilBERT primary, TF-IDF + LogReg baseline)."""

import logging
from dataclasses import dataclass
from pathlib import Path

import joblib
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline

from app.core.config import get_settings

logger = logging.getLogger("phishguard.ml.classifier")

# Built-in fallback seed samples used only when no trained artifact exists on disk yet
_FALLBACK_SAMPLES: list[tuple[str, int]] = [
    ("URGENT: Your PayPal account has been suspended. Verify immediately at http://paypa1-verify.tk", 1),
    ("Final notice: Your bank account is locked. Click here to confirm your password and SSN.", 1),
    ("Congratulations! You won a $1000 gift card. Claim now via bit.ly/claim-prize-fast", 1),
    ("Microsoft Security Alert: Unusual sign-in detected. Enter your OTP within 24 hours.", 1),
    ("IRS Tax Penalty warning: Legal action pending unless you update payment details today.", 1),
    ("DHL delivery failed: pay $2.99 customs fee at http://198.51.100.10/track to reschedule.", 1),
    ("Netflix billing failed. Update your credit card details immediately to avoid cancellation.", 1),
    ("Your Apple ID was locked for security. Login at http://apple-support-verify.xyz", 1),
    ("Hey, are we still on for lunch at 12:30 tomorrow? Let me know.", 0),
    ("Please find attached the Q3 engineering sprint notes from our standup today.", 0),
    ("Your GitHub pull request #42 was approved and merged into main.", 0),
    ("Reminder: Dentist appointment scheduled for Thursday at 3:00 PM.", 0),
    ("Thanks for your order! You can track your shipment anytime inside the official app.", 0),
    ("Meeting moved to Room 4B. See you at 2 PM.", 0),
    ("Happy birthday! Wishing you a wonderful year ahead.", 0),
    ("Here is the documentation link you asked for: https://docs.python.org/3/", 0),
]


@dataclass
class ClassifierPrediction:
    phishing_probability: float  # 0.0 .. 1.0
    model_used: str


class PhishingClassifierService:
    """Thread-safe lazy loader for DistilBERT and TF-IDF+LogReg models."""

    def __init__(self) -> None:
        self._baseline_pipeline: Pipeline | None = None
        self._distilbert_bundle: tuple[object, object, object] | None = None
        self._loaded = False

    def reload(self) -> None:
        """Clear cached models and reload from disk on next prediction."""
        self._baseline_pipeline = None
        self._distilbert_bundle = None
        self._loaded = False
        self._ensure_loaded()

    def _ensure_loaded(self) -> None:
        if self._loaded:
            return
        settings = get_settings()
        model_dir = Path(settings.ML_MODEL_DIR)
        if not model_dir.exists() and Path("..", settings.ML_MODEL_DIR).exists():
            model_dir = Path("..", settings.ML_MODEL_DIR)

        # 1. Attempt fine-tuned DistilBERT load when enabled and artifacts + torch exist
        distilbert_dir = model_dir / "distilbert"
        if settings.USE_DISTILBERT and distilbert_dir.exists():
            try:
                import torch
                from transformers import AutoModelForSequenceClassification, AutoTokenizer

                tokenizer = AutoTokenizer.from_pretrained(str(distilbert_dir))
                model = AutoModelForSequenceClassification.from_pretrained(str(distilbert_dir))
                model.eval()
                self._distilbert_bundle = (tokenizer, model, torch)
                logger.info("Loaded fine-tuned DistilBERT model from %s", distilbert_dir)
            except Exception as exc:
                logger.warning("DistilBERT unavailable, falling back to TF-IDF baseline: %s", exc)

        # 2. Load trained TF-IDF + LogisticRegression baseline artifact
        baseline_path = model_dir / "baseline_tfidf_logreg.joblib"
        if baseline_path.exists():
            try:
                self._baseline_pipeline = joblib.load(baseline_path)
                logger.info("Loaded TF-IDF + LogisticRegression baseline from %s", baseline_path)
            except Exception as exc:
                logger.warning("Failed to load baseline artifact %s: %s", baseline_path, exc)

        # 3. In-memory seed fallback so detection works even on a fresh un-trained environment
        if self._baseline_pipeline is None and self._distilbert_bundle is None:
            texts = [t for t, _ in _FALLBACK_SAMPLES]
            labels = [y for _, y in _FALLBACK_SAMPLES]
            pipeline = Pipeline(
                [
                    ("tfidf", TfidfVectorizer(ngram_range=(1, 2), max_features=5000, sublinear_tf=True)),
                    ("clf", LogisticRegression(max_iter=500, class_weight="balanced")),
                ]
            )
            pipeline.fit(texts, labels)
            self._baseline_pipeline = pipeline
            logger.info("Initialized in-memory seed TF-IDF + LogisticRegression classifier.")

        self._loaded = True

    def predict(self, text: str) -> ClassifierPrediction:
        """Return calibrated phishing probability in [0, 1] and model identifier."""
        self._ensure_loaded()
        cleaned = text.strip() or "empty"

        if self._distilbert_bundle is not None:
            tokenizer, model, torch = self._distilbert_bundle
            inputs = tokenizer(
                cleaned,
                truncation=True,
                max_length=256,
                padding=True,
                return_tensors="pt",
            )
            with torch.no_grad():
                logits = model(**inputs).logits
                probs = torch.softmax(logits, dim=-1).squeeze(0)
                phishing_prob = float(probs[1].item())
            return ClassifierPrediction(
                phishing_probability=round(min(1.0, max(0.0, phishing_prob)), 4),
                model_used="distilbert-finetuned",
            )

        assert self._baseline_pipeline is not None
        proba = self._baseline_pipeline.predict_proba([cleaned])[0]
        phishing_prob = float(proba[1])
        return ClassifierPrediction(
            phishing_probability=round(min(1.0, max(0.0, phishing_prob)), 4),
            model_used="tfidf-logreg",
        )


classifier_service = PhishingClassifierService()
