"""Evaluate and compare report grouping methods on the 50-report synthetic dataset."""

from datetime import datetime
import json
from pathlib import Path
import sys

ROOT_DIR = Path(__file__).resolve().parents[2]
BACKEND_DIR = ROOT_DIR / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.services.grouping import (  # noqa: E402
    DEFAULT_EMBEDDING_MODEL,
    GroupingMetrics,
    ReportPoint,
    cluster_reports,
    compute_multilingual_embeddings,
    compute_pairwise_metrics,
    evaluate_pair_tdt,
    evaluate_pair_tdt_embedding,
)

DATASET_PATH = ROOT_DIR / "data" / "synthetic_flood_reports.json"


def load_dataset_points(with_embeddings: bool) -> tuple[list[ReportPoint], dict[str, str]]:
    """Load the 50 synthetic reports as ReportPoint objects and ground-truth map."""
    payload = json.loads(DATASET_PATH.read_text(encoding="utf-8"))
    raw_reports = payload["reports"]
    embeddings = (
        compute_multilingual_embeddings(
            [row["description"] for row in raw_reports],
            model_name=DEFAULT_EMBEDDING_MODEL,
        )
        if with_embeddings
        else [None] * len(raw_reports)
    )

    points: list[ReportPoint] = []
    ground_truth: dict[str, str] = {}
    for row, emb in zip(raw_reports, embeddings):
        points.append(
            ReportPoint(
                key=row["client_id"],
                type=row["type"],
                latitude=row["latitude"],
                longitude=row["longitude"],
                captured_at=datetime.fromisoformat(row["captured_at"].replace("Z", "+00:00")),
                description=row["description"],
                life_danger=row["life_danger"],
                people_affected=row["people_affected"],
                embedding=emb,
            )
        )
        ground_truth[row["client_id"]] = row["labels"]["true_incident_id"]
    return points, ground_truth


def print_report(name: str, metrics: GroupingMetrics) -> None:
    """Print precision, recall, F1, and wrong merge details."""
    print(f"=== {name} ===")
    print(f"  Predicted clusters : {metrics.predicted_cluster_count} (ground truth: 20)")
    print(f"  True positive pairs: {metrics.true_positives}")
    print(f"  Wrong merges (FP)  : {metrics.wrong_merges}")
    print(f"  Missed merges (FN) : {metrics.missed_merges}")
    print(f"  Precision          : {metrics.precision:.4f}")
    print(f"  Recall             : {metrics.recall:.4f}")
    print(f"  F1                 : {metrics.f1:.4f}")
    if metrics.wrong_merge_pairs:
        print("  Wrong merge pairs  :")
        for a, b in metrics.wrong_merge_pairs[:10]:
            print(f"    - {a} <-> {b}")
    if metrics.missed_merge_pairs:
        print("  Sample missed pairs:")
        for a, b in metrics.missed_merge_pairs[:10]:
            print(f"    - {a} <-> {b}")
    print()


def main() -> int:
    points_tdt, ground_truth = load_dataset_points(with_embeddings=False)
    clusters_tdt, _ = cluster_reports(points_tdt, evaluate_pair_tdt)
    metrics_tdt = compute_pairwise_metrics(clusters_tdt, ground_truth)

    points_emb, _ = load_dataset_points(with_embeddings=True)
    clusters_emb, _ = cluster_reports(points_emb, evaluate_pair_tdt_embedding)
    metrics_emb = compute_pairwise_metrics(clusters_emb, ground_truth)

    print_report("Method 1: Type + Distance (<=300m) + Time (<=60m)", metrics_tdt)
    print_report(
        f"Method 2: Type + Distance + Time + Multilingual Embeddings ({DEFAULT_EMBEDDING_MODEL})",
        metrics_emb,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
