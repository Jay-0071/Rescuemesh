"""Audit and summarize the Phase 2 synthetic flood dataset."""

from collections import Counter, defaultdict
import json
import math
from pathlib import Path
import sys

ROOT_DIR = Path(__file__).resolve().parents[2]
BACKEND_DIR = ROOT_DIR / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.schemas.report import ReportCreate  # noqa: E402

DATASET_PATH = ROOT_DIR / "data" / "synthetic_flood_reports.json"


def haversine_meters(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Compute great-circle distance in meters between two WGS84 points."""
    r = 6_371_000.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lon2 - lon1)
    a = math.sin(d_phi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def main() -> int:
    payload = json.loads(DATASET_PATH.read_text(encoding="utf-8"))
    reports = payload["reports"]
    print(f"Total reports: {len(reports)}")

    lang_counts = Counter()
    scenario_counts = Counter()
    contradiction_counts = Counter()
    clusters: dict[str, list[dict]] = defaultdict(list)

    for row in reports:
        ReportCreate.model_validate(row)
        labels = row["labels"]
        lang_counts[labels["language"]] += 1
        scenario_counts[labels["scenario_tag"]] += 1
        contradiction_counts[labels["contradiction_level"]] += 1
        clusters[labels["true_incident_id"]].append(row)

    print("Languages:", dict(lang_counts))
    print("Scenarios:", dict(scenario_counts))
    print("Contradictions:", dict(contradiction_counts))
    print(f"True incidents: {len(clusters)}")

    centroids = {
        inc_id: (
            sum(r["latitude"] for r in items) / len(items),
            sum(r["longitude"] for r in items) / len(items),
        )
        for inc_id, items in clusters.items()
    }

    print("\nNearby separate incident pairs (< 400m):")
    inc_ids = sorted(centroids)
    for idx, left in enumerate(inc_ids):
        for right in inc_ids[idx + 1 :]:
            dist = haversine_meters(*centroids[left], *centroids[right])
            if dist < 400.0:
                print(f"  {left} <-> {right}: {dist:.1f} m")

    print("\nPer-report audit:")
    for row in reports:
        l = row["labels"]
        print(
            f"  {row['client_id']} | {l['true_incident_id']} | {l['language']} | "
            f"type={row['type']} | intake_danger={row['life_danger']} | "
            f"report_lt={l['life_threat']} | inc_lt={l['incident_life_threat']} | "
            f"contra={l['contradiction_level']} | tag={l['scenario_tag']}"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
