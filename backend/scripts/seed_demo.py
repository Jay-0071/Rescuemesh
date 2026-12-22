"""CLI script to seed synthetic demo data idempotently into PostgreSQL."""

import argparse
from pathlib import Path
import sys

ROOT_DIR = Path(__file__).resolve().parents[2]
BACKEND_DIR = ROOT_DIR / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import get_settings  # noqa: E402
from app.db.session import SessionLocal  # noqa: E402
from app.services.demo_seed import seed_demo_data  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description="Seed synthetic Thiruvananthapuram demo data.")
    parser.add_argument(
        "--full-50",
        action="store_true",
        help="Seed all 50 synthetic reports instead of the 8-report demo starter subset.",
    )
    args = parser.parse_args()

    settings = get_settings()
    db = SessionLocal()
    try:
        summary = seed_demo_data(db, settings, include_all_50=args.full_50)
    finally:
        db.close()

    print(
        f"Demo seed complete: operators_created={summary['operators_created']}, "
        f"teams_created={summary['teams_created']}, reports_created={summary['reports_created']}"
    )
    if not settings.dev_operator_username.strip() or not settings.dev_operator_password:
        print(
            "Note: DEV_OPERATOR_USERNAME / DEV_OPERATOR_PASSWORD not set in .env; "
            "no demo operator account created."
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
