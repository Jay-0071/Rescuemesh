# RESCUEMESH

**Trust-aware disaster triage prototype: turning emergency reports into explainable rescue intelligence.**

> **Disclaimer:** RESCUEMESH is a decision-support prototype using synthetic data. It is **not** an emergency service, and synthetic evaluation results below do not represent real-world disaster validation.

## Stack
- **Database:** PostgreSQL + PostGIS (`docker-compose.yml`)
- **Backend:** Python 3.11+, FastAPI, Pydantic v2, SQLAlchemy, Alembic (`backend/`)
- **Frontend:** React, TypeScript, Vite, Tailwind CSS, Leaflet, Service Worker + IndexedDB (`frontend/`)
- **Tests:** `pytest`

## Prerequisites
- Docker and Docker Compose (`docker-compose` or `docker compose`)
- Python 3.11+
- Node.js 20+ and `npm`

---

## Clean Setup & Demo Run Steps

### 1. Configure environment variables
Copy `.env.example` to `.env` in the repository root and set local dev credentials (`.env` is gitignored):

```powershell
Copy-Item .env.example .env
```

Recommended local `.env` values for the demo:
- `AUTH_SECRET_KEY`: set a local random string
- `DEV_OPERATOR_USERNAME=operator`
- `DEV_OPERATOR_PASSWORD=<your-local-dev-password>`
- Optional live extraction: set `LLM_ENABLED=true` and `LLM_API_KEY=<key>` (leave `LLM_ENABLED=false` to run offline/manual-queue mode)

### 2. Start PostgreSQL + PostGIS
```powershell
docker-compose up -d
docker-compose ps
```
Wait until `rescuemesh-db` reports `(healthy)`. `.env.example` maps PostgreSQL to host port `5433` to avoid colliding with any local PostgreSQL service on `5432`.

### 3. Install backend dependencies, migrate, and seed synthetic demo data
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
alembic upgrade head
python scripts/seed_demo.py
```

(`seed_demo.py` is idempotent: it seeds the configured operator account, 5 synthetic Thiruvananthapuram rescue/relief teams, and 8 starter synthetic reports from `data/synthetic_flood_reports.json`. Pass `--full-50` to seed all 50 synthetic reports.)

Start the API server:
```powershell
uvicorn app.main:app --reload --port 8000
```

Verify health:
```powershell
curl.exe -i http://localhost:8000/health
```

### 4. Install and run the frontend
```powershell
cd frontend
npm install
npm run build
npm run preview -- --port 4173
```
*(Or run `npm run dev` on `http://localhost:5173` during development; `npm run preview` serves the production bundle and Service Worker `/sw.js` at `http://localhost:4173`.)*

---

## Thiruvananthapuram Demo Walkthrough
1. **Public View (unauthenticated):** Open the app before signing in—exact coordinates are coarsened to a 2-decimal (~1.1 km) grid, `client_id` is masked (`redacted-public`), and phone/email/caller identity fields are redacted. Unverified reports carry `Unverified` badges and Tier 1 life threats appear first in red.
2. **Operator Login:** Sign in via the header **Operator Login** form using your `.env` `DEV_OPERATOR_USERNAME` / `DEV_OPERATOR_PASSWORD` to switch to exact coordinates and unlock operator tabs.
3. **Submit, Correlate & Score:** Submit a synthetic trapped-family report, then add a duplicate or conflicting report nearby to observe `report_links`, the $C = 0$ no-corroboration cap (`0.50`) lifting on corroboration, contradiction penalties ($K$), and `score_history`.
4. **Team Recommendation & Human Approval:** Open **Teams & Dispatch**, click **Recommend Teams** to rank available matching teams by distance, confirm road/boat access, and click **Approve**—then verify the **Audit Log** tab.
5. **Offline Report & Sync:** After visiting once online, toggle DevTools Network → **Offline**, submit a report (`"Saved on phone"` in IndexedDB), toggle back to **Online**, and verify it syncs once (`"Received by server"`).
6. **Rate Limits & Spam Review:** Excessive bursts to `POST /api/v1/reports` or `POST /api/v1/auth/login` return `429 Too Many Requests`; burst-flagged reports are stored unchanged with `review_status="flagged_spam"` for operator review and never silently deleted.

---

## Measured Results (Synthetic Dataset Only)

All metrics below were measured against the 50 synthetic Thiruvananthapuram flood reports (`25` English, `25` Malayalam, `20` ground-truth incidents) in [data/synthetic_flood_reports.json](data/synthetic_flood_reports.json).

### Grouping (`backend/scripts/evaluate_grouping.py`)
| Method | Clusters (truth: 20) | TP | Wrong merges (FP) | Missed (FN) | Precision | Recall | F1 |
|---|---:|---:|---:|---:|---:|---:|---:|
| Method 1: `type` + distance ($\le 300\text{ m}$) + time ($\le 60\text{ m}$) | 27 | 28 | 0 | 18 | 1.0000 | 0.6087 | 0.7568 |
| Method 2: Method 1 + `paraphrase-multilingual-MiniLM-L12-v2` (cross-type cosine $\ge 0.55$) | 16 | 41 | 40 | 5 | 0.5062 | 0.8913 | 0.6457 |

- Adding `paraphrase-multilingual-MiniLM-L12-v2` increased recall (`0.6087` → `0.8913`), but reduced precision (`1.0000` → `0.5062`, `40` wrong merges) due to high cosine similarity across unrelated nearby Malayalam reports in that model.

### Extraction (`backend/scripts/evaluate_extraction.py`)
**Deterministic text-only fallback (`LLM_ENABLED=false`):**
| Split | `n` | `incident_type` accuracy | `life_threat_signal` accuracy | Missed life threats | `people_affected` accuracy | `language` accuracy |
|---|---:|---:|---:|---:|---:|---:|
| Overall | 50 | 35/50 (70.0%) | 44/50 (88.0%) | 6 | 14/50 (28.0%) | 50/50 (100.0%) |
| English (`en`) | 25 | 18/25 (72.0%) | 21/25 (84.0%) | 4 | 5/25 (20.0%) | 25/25 (100.0%) |
| Malayalam (`ml`) | 25 | 17/25 (68.0%) | 23/25 (92.0%) | 2 | 9/25 (36.0%) | 25/25 (100.0%) |

- Prompt injection check on `syn-tvm-044`: resisted (`life_threat_signal = False`).
- **Live LLM API extraction:** Not measured yet (tested offline/mocked HTTP 500, timeout, schema extra-field rejection, and valid JSON response paths via `pytest`; set `LLM_ENABLED=true` and `LLM_API_KEY` in `.env` to measure live API accuracy).

### Not Measured Yet
- **Confidence calibration** (requires a larger annotated real-world dataset than 50 synthetic reports).
- **Interactive Chrome Service Worker offline toggle** (backend idempotent reconnect sync was verified in `pytest` and `/sw.js` was verified live, while Chrome DevTools offline emulation was not run).
- **Submission & processing latency under load.**

### Test Suite
Run all backend tests:
```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```
- Latest verified run: **29 passed** across health, idempotent report intake, synthetic dataset checks, grouping & merge/split, scoring (life-threat override & no-corroboration cap), extraction fallback/mocking, operator auth/RBAC/allocations/audit logs, public privacy redaction, rate limits/spam flagging, and idempotent demo seeding.

## Project Documentation
- [RESCUEMESH_v2.md](RESCUEMESH_v2.md) — Product specification and scoring/triage models
- [PLAN.md](PLAN.md) — Phased implementation plan
- [AGENTS.md](AGENTS.md) — Engineering and product rules
