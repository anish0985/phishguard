"""Evaluate trained baseline and/or DistilBERT models (precision, recall, F1, confusion matrix)."""

import argparse
import json
from datetime import UTC, datetime
from pathlib import Path

import joblib
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)


def load_jsonl(path: Path) -> tuple[list[str], list[int]]:
    texts: list[str] = []
    labels: list[int] = []
    with path.open("r", encoding="utf-8") as f:
        for line in f:
            row = json.loads(line)
            texts.append(str(row["text"]))
            labels.append(int(row["label"]))
    return texts, labels


def compute_report(y_true: list[int], y_prob: list[float]) -> dict:
    y_pred = [1 if p >= 0.5 else 0 for p in y_prob]
    cm = confusion_matrix(y_true, y_pred, labels=[0, 1]).tolist()
    return {
        "samples": len(y_true),
        "accuracy": round(float(accuracy_score(y_true, y_pred)), 4),
        "precision": round(float(precision_score(y_true, y_pred, zero_division=0)), 4),
        "recall": round(float(recall_score(y_true, y_pred, zero_division=0)), 4),
        "f1": round(float(f1_score(y_true, y_pred, zero_division=0)), 4),
        "roc_auc": round(float(roc_auc_score(y_true, y_prob)), 4) if len(set(y_true)) > 1 else None,
        "confusion_matrix": {
            "labels": ["safe(0)", "phishing(1)"],
            "matrix": cm,
            "tn": int(cm[0][0]),
            "fp": int(cm[0][1]),
            "fn": int(cm[1][0]),
            "tp": int(cm[1][1]),
        },
    }


def evaluate_baseline(artifacts_dir: Path, texts: list[str], labels: list[int]) -> dict:
    model_path = artifacts_dir / "baseline_tfidf_logreg.joblib"
    pipeline = joblib.load(model_path)
    probs = [float(p[1]) for p in pipeline.predict_proba(texts)]
    return compute_report(labels, probs)


def evaluate_distilbert(artifacts_dir: Path, texts: list[str], labels: list[int]) -> dict:
    import torch
    from transformers import AutoModelForSequenceClassification, AutoTokenizer

    distilbert_dir = artifacts_dir / "distilbert"
    tokenizer = AutoTokenizer.from_pretrained(str(distilbert_dir))
    model = AutoModelForSequenceClassification.from_pretrained(str(distilbert_dir))
    model.eval()

    probs: list[float] = []
    batch_size = 32
    with torch.no_grad():
        for i in range(0, len(texts), batch_size):
            batch = texts[i : i + batch_size]
            enc = tokenizer(batch, truncation=True, padding=True, max_length=256, return_tensors="pt")
            logits = model(**enc).logits
            batch_probs = torch.softmax(logits, dim=-1)[:, 1].tolist()
            probs.extend(float(p) for p in batch_probs)
    return compute_report(labels, probs)


def main() -> None:
    parser = argparse.ArgumentParser(description="Evaluate PhishGuard classifiers on test.jsonl.")
    parser.add_argument("--data-dir", type=Path, default=Path("ml_pipeline/datasets/processed"))
    parser.add_argument("--artifacts-dir", type=Path, default=Path("ml_pipeline/artifacts"))
    parser.add_argument("--model", choices=["baseline", "distilbert", "all"], default="baseline")
    args = parser.parse_args()

    test_texts, test_labels = load_jsonl(args.data_dir / "test.jsonl")
    results: dict = {
        "evaluated_at": datetime.now(UTC).isoformat(),
        "test_samples": len(test_texts),
        "models": {},
    }

    if args.model in ("baseline", "all") and (args.artifacts_dir / "baseline_tfidf_logreg.joblib").exists():
        results["models"]["baseline_tfidf_logreg"] = evaluate_baseline(
            args.artifacts_dir, test_texts, test_labels
        )

    if args.model in ("distilbert", "all") and (args.artifacts_dir / "distilbert").exists():
        results["models"]["distilbert"] = evaluate_distilbert(
            args.artifacts_dir, test_texts, test_labels
        )

    out_path = args.artifacts_dir / "metrics.json"
    args.artifacts_dir.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(results, indent=2), encoding="utf-8")
    print(json.dumps(results, indent=2))
    print(f"\nSaved evaluation report to {out_path}")


if __name__ == "__main__":
    main()
