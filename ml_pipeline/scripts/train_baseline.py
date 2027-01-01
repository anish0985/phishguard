"""Train the TF-IDF + Logistic Regression phishing baseline classifier."""

import argparse
import json
from pathlib import Path

import joblib
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline


def load_jsonl(path: Path) -> tuple[list[str], list[int]]:
    texts: list[str] = []
    labels: list[int] = []
    with path.open("r", encoding="utf-8") as f:
        for line in f:
            row = json.loads(line)
            texts.append(str(row["text"]))
            labels.append(int(row["label"]))
    return texts, labels


def main() -> None:
    parser = argparse.ArgumentParser(description="Train TF-IDF + Logistic Regression baseline.")
    parser.add_argument("--data-dir", type=Path, default=Path("ml_pipeline/datasets/processed"))
    parser.add_argument("--artifacts-dir", type=Path, default=Path("ml_pipeline/artifacts"))
    args = parser.parse_args()

    train_texts, train_labels = load_jsonl(args.data_dir / "train.jsonl")
    pipeline = Pipeline(
        [
            (
                "tfidf",
                TfidfVectorizer(
                    ngram_range=(1, 2),
                    max_features=30000,
                    sublinear_tf=True,
                    strip_accents="unicode",
                ),
            ),
            (
                "clf",
                LogisticRegression(
                    C=2.0,
                    max_iter=1000,
                    class_weight="balanced",
                    random_state=42,
                ),
            ),
        ]
    )
    pipeline.fit(train_texts, train_labels)

    args.artifacts_dir.mkdir(parents=True, exist_ok=True)
    out_path = args.artifacts_dir / "baseline_tfidf_logreg.joblib"
    joblib.dump(pipeline, out_path)
    print(f"Saved TF-IDF + LogisticRegression baseline to {out_path} ({len(train_texts)} training samples)")


if __name__ == "__main__":
    main()
