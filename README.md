# RESCUEMESH

**Trust-aware disaster triage platform: turning incomplete, duplicated, and contradictory emergency reports into explainable rescue intelligence.**

> **Disclaimer:** RESCUEMESH is a research and decision-support prototype built around synthetic Thiruvananthapuram flood scenarios. It is **not** a real emergency service, and synthetic evaluation numbers below do not represent real-world operational validation.

---

## Project Overview

During floods and severe disasters, citizen reports arrive across languages with duplicates, forwards, contradictions, and unreliable connectivity. Responders need to separate urgent life threats from noise while knowing *why* an incident ranks where it does.

**RESCUEMESH** provides a dual-mode situational awareness dashboard and resilient field intake portal built around strict transparency and human oversight:

- **Operations Map & Command Workspace:** Full-height Leaflet OpenStreetMap command map (dark/daylight basemap toggle) with pulsing Tier 1 clusters, public `~1.1 km` privacy radius zones, filterable layers (`Incidents`, `Reports`, `Rescue Teams`, `Dispatch Vectors`), English/Malayalam triage search, and a slide-over **Incident Inspector**.
- **Explainable Scoring (Separate Confidence & Priority):**
  - **Priority (`Tier 1` / `Tier 2`):** Life-threat reports (people trapped, drowning risk, serious injury, urgent medical need) automatically override into **Tier 1** above all other incidents—even while still unverified—and explain their $U, N, V, D$ factor weights.
  - **Confidence (`T`):** Scored separately from $S$ (source reliability), $L$ (location precision), $R$ (recency), $C$ (independent corroboration), and $K$ (contradiction penalty). Uncorroborated single-source claims ($C = 0$) are explicitly capped at `0.50`.
- **Untrusted Bilingual Extraction & Fallback:** Ingests **English** and **Malayalam** (`ml`) reports cleanly. Original report text is always stored verbatim and treated as untrusted data (resisting prompt injection). If the LLM API (`gemini-3.5-flash-lite` or OpenAI-compatible endpoint) is disabled or unavailable, reports save safely and route to a **Manual Extraction Queue**.
- **Human-in-the-Loop Dispatch:** Filters synthetic rescue/relief teams by capability and ranks them by distance, requiring explicit operator confirmation of passable road/boat access before approving any dispatch (`audit_logs` records every decision, status transition, merge, and split).
- **Offline-First Reporting (PWA):** Caches the app shell via Service Worker (`/sw.js`), persists reports in IndexedDB when offline (`"Saved on phone"`), prevents duplicates on retry via client-generated UUID idempotency keys, and syncs once upon reconnection (`"Received by server"`).
- **Public Privacy Redaction:** Unauthenticated public views coarsen coordinates to an approximate ~1.1 km grid (`location_precision = "approximate_grid"`), mask client IDs, and strip phone numbers, emails, and caller identity tags.

## Architecture & Stack
- **Database:** PostgreSQL + PostGIS (`docker-compose.yml`)
- **Backend:** Python 3.11+, FastAPI, Pydantic v2, SQLAlchemy, Alembic (`backend/`)
- **Frontend:** React, TypeScript, Vite, Tailwind CSS, Leaflet, Service Worker + IndexedDB (`frontend/`)
- **AI / Grouping:** Multilingual sentence embeddings evaluation, rule-based spatial/temporal clustering, and optional OpenAI-compatible / Gemini extraction API
- **Tests:** `pytest` (`backend/tests/`)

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
1. **Public View (unauthenticated):** Open the app before signing in—exact coordinates are coarsened to a 2-decimal (~1.1 km) privacy grid with map radius overlays, `client_id` is masked (`redacted-public`), and phone/email/caller identity fields are redacted. Unverified reports carry `Unverified` badges and Tier 1 life threats rank first.
2. **Operator Sign-In:** Click **Operator Sign-In** in the header and enter your `.env` `DEV_OPERATOR_USERNAME` / `DEV_OPERATOR_PASSWORD` in the modal to unlock exact coordinates, rescue team map markers, merge/split tools, manual queue processing, and dispatch approvals.
3. **Submit, Correlate & Score:** Submit a synthetic report (via **Submit Report**, quick category presets, offline Thiruvananthapuram landmarks, or map pin drop), then click an incident to open the **Incident Inspector** (`Score Math`, `Links`, and `Reports`) and watch the $C = 0$ no-corroboration cap (`0.50`), contradiction penalties ($K$), and `score_history` update.
4. **Team Recommendation & Human Approval:** Open **Dispatch** inside the Inspector or **Teams & Dispatch**, click **Recommend Nearest Teams**, confirm passable road/boat access, approve dispatch, release completed teams via **Complete Mission & Release Team**, and verify entries in **Queues & Audit**.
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
