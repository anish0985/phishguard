# PhishGuard ML Training & Evaluation Pipeline

PhishGuard uses a two-tier supervised NLP classifier alongside deterministic security heuristics and Claude explanations:
1. **Baseline Model**: TF-IDF (1–2 n-grams) + Logistic Regression (`baseline_tfidf_logreg.joblib`)
2. **Deep Model**: Fine-tuned `distilbert-base-uncased` (`artifacts/distilbert/`)

## Supported Public Datasets
Place downloaded raw datasets under `ml_pipeline/datasets/raw/`:
- **SMS Spam Collection** (`SMSSpamCollection` tab-separated or `spam.csv`)
- **Kaggle Phishing Email Dataset** (`Phishing_Email.csv` with `Email Text` and `Email Type` columns)
- **PhishTank / OpenPhish URLs** (`phishtank.csv` / `openphish.txt` + benign URLs)

## Quick Start (Starter Dataset + Baseline)
```bash
python ml_pipeline/scripts/prepare_datasets.py --generate-starter
python ml_pipeline/scripts/train_baseline.py
python ml_pipeline/scripts/evaluate.py --model baseline
```

## Full Dataset Training + DistilBERT Fine-Tuning
```bash
# Install optional ML dependencies
pip install -e "./backend[ml]"

# Prepare combined real datasets
python ml_pipeline/scripts/prepare_datasets.py --raw-dir ml_pipeline/datasets/raw

# Train baseline and fine-tune DistilBERT
python ml_pipeline/scripts/train_baseline.py
python ml_pipeline/scripts/train_distilbert.py --epochs 3 --batch-size 16

# Evaluate and export precision, recall, F1, and confusion matrix to artifacts/metrics.json
python ml_pipeline/scripts/evaluate.py --model all
```
