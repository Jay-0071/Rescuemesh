"""Pure rule-based confidence and priority scoring per RESCUEMESH_v2.md."""

from dataclasses import asdict, dataclass
from datetime import datetime, timezone
import math
import re
from typing import Sequence

FORMULA_VERSION = "v1.0-experimental"

_FORWARDED_PREFIX_RE = re.compile(r"^\s*(?:fwd|fw|forwarded)\s*[:\-]\s*", re.IGNORECASE)
_WHITESPACE_RE = re.compile(r"\s+")

_LIFE_THREAT_KEYWORDS_EN = (
    "trapped",
    "stuck upstairs",
    "stuck on roof",
    "stranded on rooftop",
    "drowning",
    "strong current",
    "bleeding",
    "serious injury",
    "dialysis",
    "struggling to breathe",
    "backup oxygen",
    "newborn",
    "unconscious",
)

_LIFE_THREAT_KEYWORDS_ML = (
    "കുടുങ്ങി",
    "മുറിവുണ്ട്",
    "പരിക്കേറ്റ്",
    "ശ്വാസതടസ്സ",
    "ഡയാലിസിസ്",
    "നവജാത",
    "ഒഴുക്കിൽപ്പെട്ട",
    "രക്ഷിക്കണം",
)

_NEGATION_PHRASES = (
    "nobody trapped",
    "no one trapped",
    "nobody is trapped",
    "no rescue needed",
    "already moved safely",
    "already evacuated",
    "staying upstairs safely without danger",
    "water receded",
    "pulled both",
    "ആരും അവിടെ കുടുങ്ങിയിട്ടില്ല",
    "ആരും ഉള്ളിൽ കുടുങ്ങിയിട്ടില്ല",
    "കരയ്ക്കടുപ്പിച്ചു",
    "ആളപായമില്ല",
    "ആർക്കും പരിക്കില്ല",
)

_VULNERABILITY_KEYWORDS = (
    "elderly",
    "infant",
    "newborn",
    "baby",
    "dialysis",
    "bedridden",
    "patient",
    "copd",
    "student",
    "പ്രായമായ",
    "ശിശു",
    "രോഗി",
    "വിദ്യാർത്ഥി",
)


def _validate_unit(name: str, value: float) -> float:
    if not math.isfinite(value) or value < 0.0 or value > 1.0:
        raise ValueError(f"{name} must be finite and within [0.0, 1.0], got {value}")
    return float(value)


@dataclass(frozen=True)
class ConfidenceInputs:
    """Inputs to the experimental confidence model (Section 5)."""

    source_reliability: float
    location_accuracy: float
    recency: float
    independent_sources: int
    contradiction_level: float
    integrity_excluded_count: int = 0


@dataclass(frozen=True)
class ConfidenceResult:
    """Computed confidence breakdown and explanation."""

    formula_version: str
    base_score: float
    corroboration: float
    final_score: float
    capped_by_no_corroboration: bool
    inputs: ConfidenceInputs
    reason: str

    def inputs_dict(self) -> dict[str, object]:
        """Serialize inputs plus derived C and cap flag for score_history."""
        data = asdict(self.inputs)
        data["corroboration_c"] = self.corroboration
        data["capped_by_no_corroboration"] = self.capped_by_no_corroboration
        return data


@dataclass(frozen=True)
class PriorityInputs:
    """Inputs to the experimental priority model (Section 6)."""

    life_threat: bool
    urgency: float
    people_affected_score: float
    vulnerability: float
    danger_of_delay: float
    life_threat_reasons: tuple[str, ...] = ()


@dataclass(frozen=True)
class PriorityResult:
    """Computed priority tier, within-tier score, and explanation."""

    formula_version: str
    tier: int
    score: float
    inputs: PriorityInputs
    reason: str

    def inputs_dict(self) -> dict[str, object]:
        """Serialize inputs for score_history."""
        data = asdict(self.inputs)
        data["life_threat_reasons"] = list(self.inputs.life_threat_reasons)
        return data


@dataclass(frozen=True)
class ReportSnapshot:
    """Pure projection of a stored report for deterministic incident scoring."""

    description: str
    type: str
    latitude: float
    longitude: float
    people_affected: int
    life_danger: bool
    captured_at: datetime


def calculate_confidence(inputs: ConfidenceInputs) -> ConfidenceResult:
    """Calculate B = 0.30S + 0.25L + 0.20R + 0.25C and T = B * (1 - 0.5K)."""
    s = _validate_unit("source_reliability", inputs.source_reliability)
    l_acc = _validate_unit("location_accuracy", inputs.location_accuracy)
    r = _validate_unit("recency", inputs.recency)
    k = _validate_unit("contradiction_level", inputs.contradiction_level)
    if inputs.independent_sources < 0:
        raise ValueError("independent_sources must be >= 0")
    if inputs.integrity_excluded_count < 0:
        raise ValueError("integrity_excluded_count must be >= 0")

    c = min(max(inputs.independent_sources - 1, 0), 2) / 2.0
    base = round(0.30 * s + 0.25 * l_acc + 0.20 * r + 0.25 * c, 6)
    raw_t = round(base * (1.0 - 0.5 * k), 6)
    capped = c == 0.0 and raw_t > 0.50
    final_t = min(raw_t, 0.50) if c == 0.0 else raw_t

    parts = [
        f"T={final_t:.2f} (base B={base:.2f}, K={k:.2f})",
        f"S={s:.2f}, L={l_acc:.2f}, R={r:.2f}, C={c:.2f} from {inputs.independent_sources} independent source(s)",
    ]
    if capped:
        parts.append("capped at 0.50 because C=0 (uncorroborated)")
    if k > 0.0:
        parts.append(f"contradiction penalty applied (factor {1.0 - 0.5 * k:.2f})")
    if inputs.integrity_excluded_count > 0:
        parts.append(f"excluded {inputs.integrity_excluded_count} hash-failed source(s)")

    return ConfidenceResult(
        formula_version=FORMULA_VERSION,
        base_score=base,
        corroboration=c,
        final_score=final_t,
        capped_by_no_corroboration=capped,
        inputs=inputs,
        reason="; ".join(parts) + ".",
    )


def calculate_priority(inputs: PriorityInputs) -> PriorityResult:
    """Calculate Tier (1 life-threat override vs 2) and P = 0.35U + 0.25N + 0.20V + 0.20D."""
    u = _validate_unit("urgency", inputs.urgency)
    n_score = _validate_unit("people_affected_score", inputs.people_affected_score)
    v = _validate_unit("vulnerability", inputs.vulnerability)
    d = _validate_unit("danger_of_delay", inputs.danger_of_delay)

    tier = 1 if inputs.life_threat else 2
    p = round(0.35 * u + 0.25 * n_score + 0.20 * v + 0.20 * d, 6)

    if tier == 1:
        triggers = ", ".join(inputs.life_threat_reasons) if inputs.life_threat_reasons else "life threat flagged"
        reason = (
            f"Tier 1 life-threat override ({triggers}) — ranks above all Tier 2 incidents even if unverified; "
            f"P={p:.2f} (U={u:.2f}, N={n_score:.2f}, V={v:.2f}, D={d:.2f})."
        )
    else:
        reason = (
            f"Tier 2 (no life threat indicated); "
            f"P={p:.2f} (U={u:.2f}, N={n_score:.2f}, V={v:.2f}, D={d:.2f})."
        )

    return PriorityResult(
        formula_version=FORMULA_VERSION,
        tier=tier,
        score=p,
        inputs=inputs,
        reason=reason,
    )


def priority_sort_key(tier: int, score: float) -> tuple[int, float]:
    """Return sort key placing Tier 1 strictly ahead of Tier 2, then highest P."""
    return (tier, -score)


def _normalize_text(text: str) -> str:
    stripped = _FORWARDED_PREFIX_RE.sub("", text.strip().lower())
    return _WHITESPACE_RE.sub(" ", stripped)


def _is_forwarded(text: str) -> bool:
    return bool(_FORWARDED_PREFIX_RE.match(text))


def _has_denial(text: str) -> bool:
    lowered = text.lower()
    return any(phrase in lowered for phrase in _NEGATION_PHRASES)


def _detect_report_life_threat(report: ReportSnapshot) -> list[str]:
    reasons: list[str] = []
    if report.life_danger:
        reasons.append("intake life_danger flag")
    if report.type == "trapped" and not _has_denial(report.description):
        reasons.append("type=trapped")

    lowered = report.description.lower()
    if not _has_denial(report.description):
        for kw in _LIFE_THREAT_KEYWORDS_EN + _LIFE_THREAT_KEYWORDS_ML:
            if kw in lowered:
                reasons.append(f"keyword '{kw}'")
                break
    return reasons


def score_incident_reports(
    reports: Sequence[ReportSnapshot],
    *,
    now: datetime | None = None,
) -> tuple[ConfidenceResult, PriorityResult]:
    """Derive confidence and priority deterministically from an incident's reports."""
    if not reports:
        raise ValueError("Cannot score an incident with zero reports")

    ref_now = now or datetime.now(timezone.utc)

    # 1. Independence: forwarded messages and exact normalized duplicates count once.
    independent_signatures: set[str] = set()
    non_forwarded_signatures: set[str] = set()
    for rep in reports:
        sig = _normalize_text(rep.description)
        independent_signatures.add(sig)
        if not _is_forwarded(rep.description):
            non_forwarded_signatures.add(sig)

    independent_sources = len(non_forwarded_signatures) if non_forwarded_signatures else 1
    if len(non_forwarded_signatures) > 0 and len(independent_signatures) > len(non_forwarded_signatures):
        # Forwarded text matches or derives from another report; do not inflate n for pure forwards.
        independent_sources = max(independent_sources, 1)

    # 2. Source reliability, location accuracy, recency.
    # Anonymous/citizen reports start at moderate reliability (0.55), never 1.0 without verification.
    source_reliability = 0.55
    has_valid_coords = all(
        math.isfinite(r.latitude) and math.isfinite(r.longitude) for r in reports
    )
    location_accuracy = 0.85 if has_valid_coords else 0.25

    latest_captured = max(r.captured_at for r in reports)
    if latest_captured.tzinfo is None:
        latest_captured = latest_captured.replace(tzinfo=timezone.utc)
    age_hours = max((ref_now - latest_captured).total_seconds() / 3600.0, 0.0)
    recency = round(max(0.20, 1.0 - min(age_hours, 12.0) * (0.80 / 12.0)), 4)

    # 3. Contradiction level K (0 none, 0.5 minor, 1.0 direct).
    report_danger_signals = [bool(_detect_report_life_threat(r)) for r in reports]
    report_denials = [_has_denial(r.description) for r in reports]
    if any(report_danger_signals) and any(report_denials):
        contradiction_k = 1.0
    else:
        people_vals = [r.people_affected for r in reports if r.people_affected > 0]
        type_set = {r.type for r in reports}
        has_flag_mismatch = any(
            bool(_detect_report_life_threat(r)) and not r.life_danger for r in reports
        )
        if (len(people_vals) >= 2 and (max(people_vals) - min(people_vals) >= 2)) or len(type_set) > 1 or has_flag_mismatch:
            contradiction_k = 0.5
        else:
            contradiction_k = 0.0

    confidence = calculate_confidence(
        ConfidenceInputs(
            source_reliability=source_reliability,
            location_accuracy=location_accuracy,
            recency=recency,
            independent_sources=independent_sources,
            contradiction_level=contradiction_k,
        )
    )

    # 4. Priority inputs & Tier 1 life-threat override.
    lt_reasons: list[str] = []
    for rep in reports:
        for reason in _detect_report_life_threat(rep):
            if reason not in lt_reasons:
                lt_reasons.append(reason)
    has_life_threat = len(lt_reasons) > 0

    type_urgency_map = {
        "trapped": 0.95,
        "medical": 0.90,
        "landslide": 0.80,
        "flood": 0.60,
        "infrastructure": 0.45,
        "supply": 0.40,
        "other": 0.35,
    }
    max_type_u = max(type_urgency_map.get(r.type, 0.35) for r in reports)
    urgency = max(0.95 if has_life_threat else 0.0, max_type_u)

    max_people = max(r.people_affected for r in reports)
    people_score = round(min(max_people / 20.0, 1.0), 4)

    all_text = " ".join(r.description.lower() for r in reports)
    vuln_hits = sum(1 for kw in _VULNERABILITY_KEYWORDS if kw in all_text)
    vulnerability = round(min(0.25 + 0.25 * vuln_hits, 1.0) if vuln_hits > 0 else 0.20, 4)

    if has_life_threat:
        danger_of_delay = 0.95 if any(w in all_text for w in ("rising", "current", "oxygen", "ഉയരുന്നു", "ഒഴുക്ക്", "ശ്വാസതടസ്സ")) else 0.85
    else:
        danger_of_delay = 0.50 if any(r.type in ("landslide", "flood") for r in reports) else 0.30

    priority = calculate_priority(
        PriorityInputs(
            life_threat=has_life_threat,
            urgency=urgency,
            people_affected_score=people_score,
            vulnerability=vulnerability,
            danger_of_delay=danger_of_delay,
            life_threat_reasons=tuple(lt_reasons),
        )
    )
    return confidence, priority
