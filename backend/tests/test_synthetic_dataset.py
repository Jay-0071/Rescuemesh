import json
import math
from pathlib import Path
import re

from app.schemas.report import ReportCreate

DATASET_PATH = Path(__file__).resolve().parents[2] / "data" / "synthetic_flood_reports.json"
MALAYALAM_RE = re.compile(r"[\u0D00-\u0D7F]")


def _haversine_meters(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    radius = 6_371_000.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lon2 - lon1)
    a = math.sin(d_phi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    return 2 * radius * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def _load_reports() -> list[dict]:
    payload = json.loads(DATASET_PATH.read_text(encoding="utf-8"))
    return payload["reports"]


def test_dataset_has_50_valid_unique_reports() -> None:
    """Verify exactly 50 synthetic reports validate cleanly and have unique client_ids."""
    reports = _load_reports()
    assert len(reports) == 50

    client_ids = [item["client_id"] for item in reports]
    assert len(set(client_ids)) == 50

    for item in reports:
        model = ReportCreate.model_validate(item)
        assert 8.2 <= model.latitude <= 8.9
        assert 76.6 <= model.longitude <= 77.3


def test_dataset_language_balance_and_malayalam_script() -> None:
    """Verify English and Malayalam reports are both well represented with real Malayalam script."""
    reports = _load_reports()
    languages = [item["labels"]["language"] for item in reports]
    assert languages.count("en") == 25
    assert languages.count("ml") == 25

    for item in reports:
        if item["labels"]["language"] == "ml":
            assert MALAYALAM_RE.search(item["description"]), item["client_id"]


def test_dataset_clusters_near_duplicates_and_nearby_separate_incidents() -> None:
    """Verify multi-report duplicate clusters and nearby-but-separate incident pairs (<400m)."""
    reports = _load_reports()
    by_incident: dict[str, list[dict]] = {}
    for item in reports:
        inc_id = item["labels"]["true_incident_id"]
        by_incident.setdefault(inc_id, []).append(item)

    multi_report_clusters = {k: v for k, v in by_incident.items() if len(v) >= 2}
    assert len(multi_report_clusters) >= 10

    cross_lingual_clusters = [
        inc_id
        for inc_id, items in multi_report_clusters.items()
        if {"en", "ml"}.issubset({item["labels"]["language"] for item in items})
    ]
    assert len(cross_lingual_clusters) >= 10

    centroids = {
        inc_id: (
            sum(r["latitude"] for r in items) / len(items),
            sum(r["longitude"] for r in items) / len(items),
        )
        for inc_id, items in by_incident.items()
    }
    nearby_separate_pairs = []
    inc_ids = sorted(centroids)
    for idx, left in enumerate(inc_ids):
        for right in inc_ids[idx + 1 :]:
            dist = _haversine_meters(*centroids[left], *centroids[right])
            if dist < 400.0:
                nearby_separate_pairs.append((left, right, dist))

    assert len(nearby_separate_pairs) >= 5


def test_dataset_life_threat_and_contradiction_labels_are_consistent() -> None:
    """Verify life-threat labels and contradiction references are internally consistent."""
    reports = _load_reports()
    by_id = {item["client_id"]: item for item in reports}

    incident_lt_by_cluster: dict[str, set[bool]] = {}
    contradiction_levels = {"none": 0, "minor": 0, "direct": 0}
    unchecked_intake_life_threats = []

    for item in reports:
        labels = item["labels"]
        inc_id = labels["true_incident_id"]
        incident_lt_by_cluster.setdefault(inc_id, set()).add(labels["incident_life_threat"])

        level = labels["contradiction_level"]
        assert level in contradiction_levels
        contradiction_levels[level] += 1

        if level == "none":
            assert labels["contradicts_client_ids"] == []
            assert labels["contradiction_notes"] == ""
        else:
            assert len(labels["contradicts_client_ids"]) >= 1
            assert labels["contradiction_notes"].strip() != ""
            for target_id in labels["contradicts_client_ids"]:
                assert target_id in by_id
                assert target_id != item["client_id"]
                assert by_id[target_id]["labels"]["true_incident_id"] == inc_id

        if labels["life_threat"] and not item["life_danger"]:
            unchecked_intake_life_threats.append(item["client_id"])

    # Every report in a cluster agrees on whether the true incident is a life threat.
    assert all(len(values) == 1 for values in incident_lt_by_cluster.values())
    assert contradiction_levels["minor"] >= 4
    assert contradiction_levels["direct"] >= 5
    assert len(unchecked_intake_life_threats) >= 2
