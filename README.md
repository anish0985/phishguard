# PhishGuard

**Know before you click.** PhishGuard is a production-ready, AI-powered phishing message, URL, and screenshot detector featuring a calm **Cyber-Glass 3D interface**, hybrid 3-layer detection, privacy-first storage, and full authentication/2FA security.

---

## Architecture Overview

- **Frontend:** Next.js 14 (App Router), TypeScript, Tailwind CSS, shadcn/ui primitives, Framer Motion, `next-themes` (Light / Dark / System), Three.js + React Three Fiber (`@react-three/fiber`, `@react-three/drei`) with automatic accessible 2D SVG fallbacks.
- **Backend:** FastAPI (Python 3.11+), Pydantic v2, SQLAlchemy 2.0 (async), Alembic migrations.
- **Database & Cache:** PostgreSQL 16 + Redis 7 (sliding-window rate limiting, 3-scan guest quota, WHOIS/URL intel caching, OAuth state).
- **OCR:** Self-hosted Tesseract (`pytesseract` + `Pillow` EXIF stripping).
- **Hybrid ML Detection:**
  1. **Rule Engine (weight `0.35`):** URL regex, urgency/fear lexicon, Levenshtein + homoglyph/punycode lookalike brand detection, URL shorteners, suspicious TLDs, HTML/Markdown anchor-vs-`href` mismatch, raw IP URLs, and timeout-limited WHOIS domain age.
  2. **ML Classifier (weight `0.45`):** Fine-tuned **DistilBERT** (primary when weights are present) with automatic fallback to **TF-IDF + Logistic Regression** (`baseline_tfidf_logreg.joblib`).
  3. **LLM Explanation Layer (weight `0.20`):** Anthropic **Claude API** turns rule + ML signals into 3–5 plain-language reasons and an actionable recommendation. When `ANTHROPIC_API_KEY` is unconfigured or times out, weights re-normalize cleanly to **`0.44 Rule / 0.56 ML`** with deterministic plain-language templates.
  4. **Guardrail & Honesty:** High-confidence deterministic spoofing triggers enforce a `70%` phishing floor. Confidence is capped below 100% with an explicit advisory disclaimer.

---

## Environment Variables

Copy `.env.example` to `.env` before running:

```bash
cp .env.example .env
```

Key variables:
- `DATABASE_URL` / `DATABASE_URL_SYNC`: PostgreSQL async (`asyncpg`) and sync (`psycopg`) URLs.
- `REDIS_URL`: Redis connection URL.
- `JWT_SECRET_KEY`, `CSRF_SECRET_KEY`, `TOTP_ENCRYPTION_KEY`: Generate cryptographically random keys for production.
- `COOKIE_SECURE`: Set `true` in HTTPS production environments.
- `ANTHROPIC_API_KEY`, `CLAUDE_MODEL`: Optional Claude API credentials for LLM explanations.
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`: Optional Google OAuth2 credentials.
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`: Optional SMTP transport (logs links to server logs in local dev when unset).

---

## Quick Start (Docker Compose)

```bash
cp .env.example .env
docker compose up --build
```

- Frontend: `http://localhost:3000`
- Backend API & Swagger Docs: `http://localhost:8000/docs`

---

## Local Development (Without Docker)

### 1. Backend
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -e ".[dev]"
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```

### 2. Frontend
```bash
cd frontend
npm install
npm run dev
```

---

## ML Training & Evaluation

Place public datasets (SMS Spam Collection, Kaggle Phishing Email CSV, PhishTank/OpenPhish feeds) under `ml_pipeline/datasets/raw/`, or use the built-in starter benchmark generator:

```bash
# 1. Prepare train / val / test JSONL splits
python ml_pipeline/scripts/prepare_datasets.py --generate-starter

# 2. Train TF-IDF + Logistic Regression baseline
python ml_pipeline/scripts/train_baseline.py

# 3. (Optional) Fine-tune DistilBERT (requires: pip install -e "./backend[ml]")
python ml_pipeline/scripts/train_distilbert.py --epochs 3 --batch-size 16

# 4. Evaluate Precision, Recall, F1, ROC-AUC, and Confusion Matrix -> ml_pipeline/artifacts/metrics.json
python ml_pipeline/scripts/evaluate.py --model baseline
```

---

## Testing & Quality Checks

### Backend Unit & Integration Tests
```bash
cd backend
ruff check app tests
pytest -v
```

### Frontend Typecheck, Lint, Build & Playwright E2E
```bash
cd frontend
npm run typecheck
npm run lint
npm run build
npx playwright install chromium
npm run test:e2e
```

---

## Production Deployment Checklist

1. Set `ENVIRONMENT=production` and `COOKIE_SECURE=true` behind HTTPS/TLS so HSTS and secure `httpOnly` refresh cookies are enforced.
2. Rotate `JWT_SECRET_KEY`, `CSRF_SECRET_KEY`, and `TOTP_ENCRYPTION_KEY` (valid 32-byte Fernet key).
3. Restrict `CORS_ORIGINS` and `FRONTEND_URL` to your exact production domain.
4. Ensure `tesseract-ocr` is installed in the backend container (already included in `backend/Dockerfile`).
5. Run `alembic upgrade head` prior to booting API workers.
