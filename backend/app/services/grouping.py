"""Report grouping algorithms (rule-based and embedding-assisted) and evaluation metrics."""

from dataclasses import dataclass
from datetime import datetime
import math
from typing import Callable, Iterable, Sequence
import uuid

DEFAULT_EMBEDDING_MODEL = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"


@dataclass(frozen=True)
class ReportPoint:
    """Normalized report projection used by grouping algorithms."""

    key: str
    type: str
    latitude: float
    longitude: float
    captured_at: datetime
    description: str
    life_danger: bool
    people_affected: int
    embedding: Sequence[float] | None = None


@dataclass(frozen=True)
class PairDecision:
    """Result of comparing two reports for grouping."""

    should_link: bool
    link_type: str
    method: str
    distance_meters: float
    time_diff_seconds: float
    semantic_similarity: float | None
    reason: str


def haversine_meters(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Compute great-circle distance in meters between two WGS84 points."""
    earth_radius_m = 6_371_000.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lon2 - lon1)
    a = (
        math.sin(d_phi / 2) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    )
    return 2 * earth_radius_m * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def cosine_similarity(vec_a: Sequence[float], vec_b: Sequence[float]) -> float:
    """Compute cosine similarity between two numeric vectors."""
    dot = sum(float(a) * float(b) for a, b in zip(vec_a, vec_b))
    norm_a = math.sqrt(sum(float(a) * float(a) for a in vec_a))
    norm_b = math.sqrt(sum(float(b) * float(b) for b in vec_b))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return dot / (norm_a * norm_b)


def evaluate_pair_tdt(
    left: ReportPoint,
    right: ReportPoint,
    *,
    max_distance_m: float = 300.0,
    max_time_seconds: float = 3600.0,
) -> PairDecision:
    """Method 1: group strictly by incident type, spatial distance, and time window."""
    dist = haversine_meters(left.latitude, left.longitude, right.latitude, right.longitude)
    time_diff = abs((left.captured_at - right.captured_at).total_seconds())
    same_type = left.type == right.type
    should_link = same_type and dist <= max_distance_m and time_diff <= max_time_seconds

    if should_link:
        reason = f"Same type '{left.type}', distance {dist:.0f}m <= {max_distance_m:.0f}m, Δt {time_diff/60:.1f}m."
    elif not same_type:
        reason = f"Type mismatch ('{left.type}' vs '{right.type}')."
    elif dist > max_distance_m:
        reason = f"Distance {dist:.0f}m exceeds {max_distance_m:.0f}m threshold."
    else:
        reason = f"Time gap {time_diff/60:.1f}m exceeds {max_time_seconds/60:.0f}m window."

    return PairDecision(
        should_link=should_link,
        link_type="duplicate" if should_link else "unrelated",
        method="rule_tdt",
        distance_meters=dist,
        time_diff_seconds=time_diff,
        semantic_similarity=None,
        reason=reason,
    )


def evaluate_pair_tdt_embedding(
    left: ReportPoint,
    right: ReportPoint,
    *,
    max_distance_m: float = 300.0,
    max_time_seconds: float = 3600.0,
    cross_type_sim_threshold: float = 0.55,
) -> PairDecision:
    """Method 2: Type + distance + time, plus multilingual embeddings for cross-type links."""
    if left.embedding is None or right.embedding is None:
        raise ValueError("Both reports require precomputed embeddings for Method 2.")

    dist = haversine_meters(left.latitude, left.longitude, right.latitude, right.longitude)
    time_diff = abs((left.captured_at - right.captured_at).total_seconds())
    sim = cosine_similarity(left.embedding, right.embedding)
    same_type = left.type == right.type

    if dist > max_distance_m or time_diff > max_time_seconds:
        should_link = False
        reason = (
            f"Outside spatiotemporal window (distance {dist:.0f}m, Δt {time_diff/60:.1f}m, sim {sim:.3f})."
        )
    elif same_type:
        should_link = True
        reason = (
            f"Same type '{left.type}', {dist:.0f}m, Δt {time_diff/60:.1f}m (embedding sim {sim:.3f})."
        )
    elif sim >= cross_type_sim_threshold:
        should_link = True
        reason = (
            f"Cross-type embedding match ('{left.type}'/'{right.type}'), {dist:.0f}m, Δt {time_diff/60:.1f}m, sim {sim:.3f} >= {cross_type_sim_threshold:.2f}."
        )
    else:
        should_link = False
        reason = (
            f"Type mismatch ('{left.type}' vs '{right.type}') and low semantic similarity ({sim:.3f} < {cross_type_sim_threshold:.2f})."
        )

    return PairDecision(
        should_link=should_link,
        link_type="duplicate" if should_link else "unrelated",
        method="rule_tdt_embedding",
        distance_meters=dist,
        time_diff_seconds=time_diff,
        semantic_similarity=sim,
        reason=reason,
    )


def cluster_reports(
    points: Sequence[ReportPoint],
    pair_fn: Callable[[ReportPoint, ReportPoint], PairDecision],
    *,
    excluded_pairs: Iterable[tuple[str, str]] = (),
) -> tuple[dict[str, str], list[tuple[str, str, PairDecision]]]:
    """Cluster reports into connected components using pairwise decisions."""
    parent = {point.key: point.key for point in points}
    blocked = {tuple(sorted((a, b))) for a, b in excluded_pairs}

    def find(node: str) -> str:
        while parent[node] != node:
            parent[node] = parent[parent[node]]
            node = parent[node]
        return node

    def union(a: str, b: str) -> None:
        ra, rb = find(a), find(b)
        if ra != rb:
            if ra < rb:
                parent[rb] = ra
            else:
                parent[ra] = rb

    links: list[tuple[str, str, PairDecision]] = []
    for idx, left in enumerate(points):
        for right in points[idx + 1 :]:
            pair_key = tuple(sorted((left.key, right.key)))
            if pair_key in blocked:
                continue
            decision = pair_fn(left, right)
            if decision.should_link:
                union(left.key, right.key)
                links.append((left.key, right.key, decision))

    cluster_map = {point.key: find(point.key) for point in points}
    return cluster_map, links


@dataclass(frozen=True)
class GroupingMetrics:
    """Pairwise clustering evaluation summary."""

    precision: float
    recall: float
    f1: float
    true_positives: int
    wrong_merges: int
    missed_merges: int
    predicted_cluster_count: int
    wrong_merge_pairs: list[tuple[str, str]]
    missed_merge_pairs: list[tuple[str, str]]


def compute_pairwise_metrics(
    predicted_clusters: dict[str, str],
    ground_truth_clusters: dict[str, str],
) -> GroupingMetrics:
    """Compute pairwise precision, recall, F1, and wrong merges against ground truth."""
    keys = sorted(ground_truth_clusters.keys())
    tp = 0
    fp = 0
    fn = 0
    wrong_pairs: list[tuple[str, str]] = []
    missed_pairs: list[tuple[str, str]] = []

    for idx, k1 in enumerate(keys):
        for k2 in keys[idx + 1 :]:
            pred_same = predicted_clusters[k1] == predicted_clusters[k2]
            true_same = ground_truth_clusters[k1] == ground_truth_clusters[k2]
            if pred_same and true_same:
                tp += 1
            elif pred_same and not true_same:
                fp += 1
                wrong_pairs.append((k1, k2))
            elif not pred_same and true_same:
                fn += 1
                missed_pairs.append((k1, k2))

    precision = tp / (tp + fp) if (tp + fp) > 0 else 1.0
    recall = tp / (tp + fn) if (tp + fn) > 0 else 1.0
    f1 = (2 * precision * recall / (precision + recall)) if (precision + recall) > 0 else 0.0

    return GroupingMetrics(
        precision=precision,
        recall=recall,
        f1=f1,
        true_positives=tp,
        wrong_merges=fp,
        missed_merges=fn,
        predicted_cluster_count=len(set(predicted_clusters.values())),
        wrong_merge_pairs=wrong_pairs,
        missed_merge_pairs=missed_pairs,
    )


def compute_multilingual_embeddings(
    texts: Sequence[str], model_name: str = DEFAULT_EMBEDDING_MODEL
) -> list[list[float]]:
    """Encode report texts using a multilingual Sentence Transformer model."""
    from sentence_transformers import SentenceTransformer

    model = SentenceTransformer(model_name)
    vectors = model.encode(list(texts), normalize_embeddings=True, show_progress_bar=False)
    return [vec.tolist() for vec in vectors]


def canonical_pair(a: uuid.UUID, b: uuid.UUID) -> tuple[str, str]:
    """Return a deterministic string pair key for two report UUIDs."""
    sa, sb = str(a), str(b)
    return (sa, sb) if sa <= sb else (sb, sa)
