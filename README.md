# RESCUEMESH

**Trust-aware disaster triage prototype: turning emergency reports into explainable rescue intelligence.**

> **Disclaimer:** RESCUEMESH is a decision-support prototype using synthetic data. It is **not** an emergency service.

## Stack
- **Database:** PostgreSQL + PostGIS (`docker-compose.yml`)
- **Backend:** Python 3.11+, FastAPI, Pydantic v2, SQLAlchemy, Alembic (`backend/`)
- **Frontend:** React, TypeScript, Vite, Tailwind CSS, Leaflet (`frontend/`)
- **Tests:** `pytest`

## Prerequisites
- Docker and Docker Compose (`docker-compose` or `docker compose`)
- Python 3.11+
- Node.js 20+ and `npm`

## Setup & Run Steps

### 1. Configure environment variables
Copy `.env.example` to `.env` in the repository root and update values if needed (`.env` is gitignored):

```powershell
Copy-Item .env.example .env
```

### 2. Start PostgreSQL + PostGIS
```powershell
docker-compose up -d
docker-compose ps
```
Wait until the `rescuemesh-db` container reports `(healthy)`. By default, `.env.example` maps PostgreSQL to host port `5433` so it does not collide with any local PostgreSQL service on `5432`.

### 3. Set up and run the backend
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```

Verify the health endpoint (in another terminal):
```powershell
curl.exe -i http://localhost:8000/health
```

Run backend tests:
```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```

### 4. Set up and run the frontend
```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` in your browser to submit synthetic reports, view the Leaflet triage map, and check live `/health` status.

To create a production build check:
```powershell
cd frontend
npm run build
```

## Project Documentation
- [RESCUEMESH_v2.md](RESCUEMESH_v2.md) — Product specification and scoring/triage models
- [PLAN.md](PLAN.md) — Phased implementation plan
- [AGENTS.md](AGENTS.md) — Engineering and product rules
