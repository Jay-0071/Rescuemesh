# RESCUEMESH rules

Disaster report triage prototype. A decision-support demo, not an emergency service.
Full description: RESCUEMESH_v2.md. Build order: PLAN.md.

## Stack
- frontend/: React, Vite, Tailwind, Leaflet
- backend/: Python 3.11+, FastAPI, Pydantic v2, SQLAlchemy, Alembic
- Database: PostgreSQL with PostGIS (Docker Compose)
- Tests: pytest

## Working rules
- Do only the current phase in PLAN.md. Stop when it is done and report what was tested.
- Show an implementation plan and wait for approval before editing.
- No new framework or service without asking. No LangGraph in the MVP.
- Keep secrets in .env, provide .env.example, never commit keys.
- Ask before deleting files or resetting the database.

## Product rules
- Always store the original report unchanged.
- Life-threat incidents rank above all others, even if unverified.
- Confidence and priority are separate values.
- The LLM never sets scores or dispatches resources.
- A human approves every allocation.
- Use synthetic data only. Label unverified information.
