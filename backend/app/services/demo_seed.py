"""Idempotent synthetic seed data for the Thiruvananthapuram flood demo."""

from datetime import datetime, timezone
import json
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.models.report import Report
from app.models.resource import Resource
from app.services.auth import ensure_dev_operator
from app.services.incident_service import assign_report_to_incident

ROOT_DIR = Path(__file__).resolve().parents[3]
DATASET_PATH = ROOT_DIR / "data" / "synthetic_flood_reports.json"

STARTER_CLIENT_IDS = (
    "syn-tvm-001",
    "syn-tvm-002",
    "syn-tvm-003",
    "syn-tvm-004",
    "syn-tvm-005",
    "syn-tvm-011",
    "syn-tvm-014",
    "syn-tvm-044",
)

DEMO_TEAMS = (
    {
        "name": "Chalai Boat Rescue Unit 1",
        "team_type": "boat_rescue",
        "capabilities": ["trapped", "flood"],
        "latitude": 8.4872,
        "longitude": 76.9522,
        "is_available": True,
        "notes": "Synthetic rescue dinghy unit stationed near Chalai.",
    },
    {
        "name": "Karamana Swift Water Team",
        "team_type": "boat_rescue",
        "capabilities": ["trapped", "flood"],
        "latitude": 8.4795,
        "longitude": 76.9675,
        "is_available": True,
        "notes": "Synthetic flood rescue team for Karamana riverbank.",
    },
    {
        "name": "Pattom Mobile Medical Unit",
        "team_type": "medical_ambulance",
        "capabilities": ["medical", "trapped"],
        "latitude": 8.5180,
        "longitude": 76.9435,
        "is_available": True,
        "notes": "Synthetic paramedics + portable oxygen.",
    },
    {
        "name": "Nedumangad Landslide Response",
        "team_type": "ndrf_landslide",
        "capabilities": ["landslide", "trapped"],
        "latitude": 8.6025,
        "longitude": 77.0010,
        "is_available": True,
        "notes": "Synthetic slope stabilization and search team.",
    },
    {
        "name": "Thampanoor Relief Supply Convoy",
        "team_type": "relief_supply",
        "capabilities": ["supply", "infrastructure", "flood"],
        "latitude": 8.4902,
        "longitude": 76.9515,
        "is_available": True,
        "notes": "Synthetic water tanker, blankets, and road-clearance support.",
    },
)


def seed_demo_data(
    db: Session,
    settings: Settings,
    *,
    include_all_50: bool = False,
) -> dict[str, int]:
    """Seed operator user, 5 synthetic teams, and synthetic flood reports idempotently."""
    operator_created = 0
    if settings.dev_operator_username.strip() and settings.dev_operator_password:
        from app.models.user import User

        existed = db.scalar(
            select(User).where(User.username == settings.dev_operator_username.strip())
        )
        if existed is None:
            ensure_dev_operator(db, settings)
            operator_created = 1

    teams_created = 0
    for team_data in DEMO_TEAMS:
        existing_team = db.scalar(
            select(Resource).where(Resource.name == team_data["name"])
        )
        if existing_team is not None:
            continue
        db.add(
            Resource(
                name=team_data["name"],
                team_type=team_data["team_type"],
                capabilities=list(team_data["capabilities"]),
                latitude=team_data["latitude"],
                longitude=team_data["longitude"],
                is_available=team_data["is_available"],
                status="available",
                notes=team_data["notes"],
            )
        )
        teams_created += 1
    db.commit()

    payload = json.loads(DATASET_PATH.read_text(encoding="utf-8"))
    raw_reports = payload["reports"]
    if not include_all_50:
        wanted = set(STARTER_CLIENT_IDS)
        raw_reports = [r for r in raw_reports if r["client_id"] in wanted]

    reports_created = 0
    for item in raw_reports:
        if db.scalar(select(Report).where(Report.client_id == item["client_id"])) is not None:
            continue
        captured = datetime.fromisoformat(item["captured_at"].replace("Z", "+00:00"))
        report = Report(
            client_id=item["client_id"],
            description=item["description"],
            type=item["type"],
            latitude=item["latitude"],
            longitude=item["longitude"],
            people_affected=item["people_affected"],
            life_danger=item["life_danger"],
            captured_at=captured,
            received_at=datetime.now(timezone.utc),
            extraction_status="pending_manual",
            extraction_error="Seeded synthetic report (queued for extraction/review).",
            review_status="normal",
        )
        db.add(report)
        db.commit()
        db.refresh(report)
        assign_report_to_incident(db, report)
        reports_created += 1

    return {
        "operators_created": operator_created,
        "teams_created": teams_created,
        "reports_created": reports_created,
    }
