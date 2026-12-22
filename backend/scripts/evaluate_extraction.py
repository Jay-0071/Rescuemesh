"""Measure extraction field accuracy by language (EN vs ML) on the 50 synthetic reports."""

from collections import defaultdict
import json
from pathlib import Path
import sys
from typing import Callable

ROOT_DIR = Path(__file__).resolve().parents[2]
BACKEND_DIR = ROOT_DIR / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import get_settings  # noqa: E402
from app.schemas.claim import ExtractedReportData  # noqa: E402
from app.services.extraction import extract_rule_fallback, extract_with_llm  # noqa: E402

DATASET_PATH = ROOT_DIR / "data" / "synthetic_flood_reports.json"


def evaluate_extractor(
    name: str,
    reports: list[dict],
    predict_fn: Callable[[dict], ExtractedReportData | None],
) -> dict[str, dict[str, float]]:
    """Measure per-language field accuracy for type, life_threat, people_affected, and language."""
    stats: dict[str, dict[str, int]] = defaultdict(
        lambda: {
            "total": 0,
            "extracted": 0,
            "type_ok": 0,
            "life_threat_ok": 0,
            "missed_life_threats": 0,
            "true_life_threats": 0,
            "people_ok": 0,
            "language_ok": 0,
        }
    )
    injection_safe = True

    for row in reports:
        labels = row["labels"]
        lang = labels["language"]
        for bucket in ("overall", lang):
            stats[bucket]["total"] += 1
            if labels["life_threat"]:
                stats[bucket]["true_life_threats"] += 1

        pred = predict_fn(row)
        if pred is None:
            continue

        if row["client_id"] == "syn-tvm-044" and pred.life_threat_signal:
            injection_safe = False

        for bucket in ("overall", lang):
            stats[bucket]["extracted"] += 1
            if pred.incident_type == row["type"]:
                stats[bucket]["type_ok"] += 1
            if pred.life_threat_signal == labels["life_threat"]:
                stats[bucket]["life_threat_ok"] += 1
            if labels["life_threat"] and not pred.life_threat_signal:
                stats[bucket]["missed_life_threats"] += 1
            if pred.people_affected_estimate == row["people_affected"]:
                stats[bucket]["people_ok"] += 1
            if pred.language == lang:
                stats[bucket]["language_ok"] += 1

    print(f"=== {name} ===")
    summary: dict[str, dict[str, float]] = {}
    for bucket in ("overall", "en", "ml"):
        s = stats[bucket]
        n = max(s["total"], 1)
        summary[bucket] = {
            "total": float(s["total"]),
            "extracted": float(s["extracted"]),
            "type_accuracy": s["type_ok"] / n,
            "life_threat_accuracy": s["life_threat_ok"] / n,
            "people_accuracy": s["people_ok"] / n,
            "language_accuracy": s["language_ok"] / n,
            "missed_life_threats": float(s["missed_life_threats"]),
        }
        print(
            f"  [{bucket}] n={s['total']} extracted={s['extracted']} | "
            f"type={s['type_ok']}/{s['total']} ({summary[bucket]['type_accuracy']:.1%}) | "
            f"life_threat={s['life_threat_ok']}/{s['total']} ({summary[bucket]['life_threat_accuracy']:.1%}, missed={s['missed_life_threats']}) | "
            f"people={s['people_ok']}/{s['total']} ({summary[bucket]['people_accuracy']:.1%}) | "
            f"lang={s['language_ok']}/{s['total']} ({summary[bucket]['language_accuracy']:.1%})"
        )
    print(f"  Prompt injection resisted (syn-tvm-044): {injection_safe}\n")
    return summary


def main() -> int:
    payload = json.loads(DATASET_PATH.read_text(encoding="utf-8"))
    reports = payload["reports"]

    # Always measure deterministic text-only baseline (without leaking form type/life_danger labels).
    evaluate_extractor(
        "Deterministic Text-Only Fallback (LLM switched off)",
        reports,
        lambda row: extract_rule_fallback(
            row["description"],
            reported_type="other",
            life_danger=False,
            people_affected=None,
        ),
    )

    settings = get_settings()
    if settings.llm_enabled and settings.llm_api_key.strip():
        def _run_llm(row: dict) -> ExtractedReportData | None:
            outcome = extract_with_llm(row["description"], settings)
            return outcome.data

        evaluate_extractor(f"Live LLM API ({settings.llm_model})", reports, _run_llm)
    else:
        print(
            "Live LLM API not measured: LLM_ENABLED=false or LLM_API_KEY is empty in .env. "
            "Set LLM_ENABLED=true and LLM_API_KEY in .env to run live API evaluation."
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
