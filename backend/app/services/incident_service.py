"""Service layer helpers for incident correlation, manual merge, and manual split."""

from collections import Counter
from datetime import datetime, timezone
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.incident import Incident
from app.models.report import Report
from app.models.report_link import ReportLink
from app.models.score_history import ScoreHistory
from app.services.grouping import ReportPoint, canonical_pair, evaluate_pair_tdt
from app.services.scoring import ReportSnapshot, score_incident_reports


def _report_to_point(report: Report) -> ReportPoint:
    return ReportPoint(
        key=str(report.id),
        type=report.type,
        latitude=report.latitude,
        longitude=report.longitude,
        captured_at=report.captured_at,
        description=report.description,
        life_danger=report.life_danger,
        people_affected=report.people_affected,
    )


def _summarize_reports(reports: list[Report]) -> tuple[str, str, int, float, float, int]:
    """Derive title, primary_type, tier, centroid coords, and estimated people affected."""
    has_life_danger = any(r.life_danger for r in reports)
    tier = 1 if has_life_danger else 2

    type_counts = Counter(r.type for r in reports)
    if has_life_danger:
        danger_counts = Counter(r.type for r in reports if r.life_danger)
        primary_type = danger_counts.most_common(1)[0][0]
    else:
        primary_type = type_counts.most_common(1)[0][0]

    centroid_lat = sum(r.latitude for r in reports) / len(reports)
    centroid_lon = sum(r.longitude for r in reports) / len(reports)
    estimated_people = max(r.people_affected for r in reports)

    lead = max(reports, key=lambda r: (r.life_danger, r.received_at))
    snippet = " ".join(lead.description.split())
    if len(snippet) > 90:
        snippet = snippet[:87].rstrip() + "..."
    title = f"{primary_type.capitalize()}: {snippet}"
    return title[:200], primary_type, tier, centroid_lat, centroid_lon, estimated_people


def refresh_incident_summary(
    db: Session,
    incident: Incident,
    *,
    trigger: str = "recalculated",
) -> Incident:
    """Recompute an incident's tier, scores, centroid, and append score_history."""
    reports = list(
        db.scalars(
            select(Report)
            .where(Report.incident_id == incident.id)
            .order_by(Report.life_danger.desc(), Report.received_at.desc())
        ).all()
    )
    if not reports:
        return incident

    title, primary_type, _, lat, lon, people = _summarize_reports(reports)
    snapshots = [
        ReportSnapshot(
            description=r.description,
            type=r.type,
            latitude=r.latitude,
            longitude=r.longitude,
            people_affected=r.people_affected,
            life_danger=r.life_danger,
            captured_at=r.captured_at,
        )
        for r in reports
    ]
    conf_res, prio_res = score_incident_reports(snapshots)

    incident.title = title
    incident.primary_type = primary_type
    incident.tier = prio_res.tier
    incident.centroid_latitude = lat
    incident.centroid_longitude = lon
    incident.estimated_people_affected = people
    incident.confidence_score = conf_res.final_score
    incident.priority_score = prio_res.score
    incident.confidence_reason = conf_res.reason
    incident.priority_reason = prio_res.reason
    incident.updated_at = datetime.now(timezone.utc)

    db.add(
        ScoreHistory(
            incident_id=incident.id,
            formula_version=conf_res.formula_version,
            trigger=trigger,
            confidence_inputs=conf_res.inputs_dict(),
            confidence_base=conf_res.base_score,
            confidence_score=conf_res.final_score,
            confidence_reason=conf_res.reason,
            priority_inputs=prio_res.inputs_dict(),
            priority_tier=prio_res.tier,
            priority_score=prio_res.score,
            priority_reason=prio_res.reason,
        )
    )
    db.flush()
    return incident


def _load_split_blocks(db: Session) -> set[tuple[str, str]]:
    """Return unordered pairs of report IDs explicitly separated by manual split."""
    rows = db.execute(
        select(ReportLink.source_report_id, ReportLink.target_report_id).where(
            ReportLink.link_type == "split_apart"
        )
    ).all()
    return {canonical_pair(src, tgt) for src, tgt in rows}


def assign_report_to_incident(db: Session, report: Report) -> Incident:
    """Correlate a new report to an existing open incident or create a new one."""
    if report.incident_id is not None:
        existing = db.get(Incident, report.incident_id)
        if existing is not None:
            return existing

    open_incidents = list(
        db.scalars(
            select(Incident)
            .where(Incident.status == "open")
            .order_by(Incident.tier.asc(), Incident.updated_at.desc())
        ).all()
    )

    candidate_point = _report_to_point(report)
    split_blocks = _load_split_blocks(db)

    best_match: tuple[float, Incident, Report, object] | None = None

    for incident in open_incidents:
        members = list(
            db.scalars(select(Report).where(Report.incident_id == incident.id)).all()
        )
        if not members:
            continue

        # Never merge into an incident if any member was explicitly split from this report.
        if any(canonical_pair(report.id, member.id) in split_blocks for member in members):
            continue

        for member in members:
            decision = evaluate_pair_tdt(candidate_point, _report_to_point(member))
            if decision.should_link:
                if best_match is None or decision.distance_meters < best_match[0]:
                    best_match = (decision.distance_meters, incident, member, decision)

    if best_match is not None:
        _, target_incident, matched_report, decision = best_match
        report.incident_id = target_incident.id
        db.add(
            ReportLink(
                source_report_id=report.id,
                target_report_id=matched_report.id,
                incident_id=target_incident.id,
                link_type=decision.link_type,
                method=decision.method,
                distance_meters=decision.distance_meters,
                time_diff_seconds=decision.time_diff_seconds,
                semantic_similarity=decision.semantic_similarity,
                reason=decision.reason,
            )
        )
        db.flush()
        refresh_incident_summary(db, target_incident, trigger="report_ingested")
        db.commit()
        db.refresh(target_incident)
        return target_incident

    title, primary_type, tier, lat, lon, people = _summarize_reports([report])
    new_incident = Incident(
        title=title,
        primary_type=primary_type,
        tier=tier,
        status="open",
        centroid_latitude=lat,
        centroid_longitude=lon,
        estimated_people_affected=people,
    )
    db.add(new_incident)
    db.flush()
    report.incident_id = new_incident.id
    db.flush()
    refresh_incident_summary(db, new_incident, trigger="report_ingested")
    db.commit()
    db.refresh(new_incident)
    return new_incident


def merge_incidents(
    db: Session,
    target_incident: Incident,
    source_incidents: list[Incident],
    reason: str | None = None,
) -> Incident:
    """Merge source incidents into target_incident and mark sources as merged."""
    target_anchor = db.scalar(
        select(Report).where(Report.incident_id == target_incident.id).limit(1)
    )
    merge_reason = (reason or "").strip() or "Operator manually merged related incidents."

    for source in source_incidents:
        source_reports = list(
            db.scalars(select(Report).where(Report.incident_id == source.id)).all()
        )
        for rep in source_reports:
            rep.incident_id = target_incident.id
            if target_anchor is not None and rep.id != target_anchor.id:
                db.add(
                    ReportLink(
                        source_report_id=rep.id,
                        target_report_id=target_anchor.id,
                        incident_id=target_incident.id,
                        link_type="manual_merge",
                        method="manual",
                        reason=merge_reason,
                    )
                )
            elif target_anchor is None:
                target_anchor = rep

        existing_links = list(
            db.scalars(select(ReportLink).where(ReportLink.incident_id == source.id)).all()
        )
        for link in existing_links:
            link.incident_id = target_incident.id

        source.status = "merged"
        source.updated_at = datetime.now(timezone.utc)

    db.flush()
    refresh_incident_summary(db, target_incident, trigger="manual_merge")
    db.commit()
    db.refresh(target_incident)
    return target_incident


def split_incident(
    db: Session,
    source_incident: Incident,
    split_reports: list[Report],
    remaining_reports: list[Report],
    reason: str | None = None,
) -> tuple[Incident, Incident]:
    """Split selected reports out of source_incident into a newly created incident."""
    split_reason = (reason or "").strip() or "Operator manually split unrelated reports."

    title, primary_type, tier, lat, lon, people = _summarize_reports(split_reports)
    new_incident = Incident(
        title=title,
        primary_type=primary_type,
        tier=tier,
        status="open",
        centroid_latitude=lat,
        centroid_longitude=lon,
        estimated_people_affected=people,
    )
    db.add(new_incident)
    db.flush()

    split_ids = {r.id for r in split_reports}
    remaining_anchor = remaining_reports[0]

    for rep in split_reports:
        rep.incident_id = new_incident.id
        db.add(
            ReportLink(
                source_report_id=rep.id,
                target_report_id=remaining_anchor.id,
                incident_id=new_incident.id,
                link_type="split_apart",
                method="manual",
                reason=split_reason,
            )
        )

    # Move existing intra-split duplicate links to the new incident; break cross-links from active incident.
    old_links = list(
        db.scalars(
            select(ReportLink).where(
                ReportLink.incident_id == source_incident.id,
                ReportLink.link_type != "split_apart",
            )
        ).all()
    )
    for link in old_links:
        src_in = link.source_report_id in split_ids
        tgt_in = link.target_report_id in split_ids
        if src_in and tgt_in:
            link.incident_id = new_incident.id
        elif src_in or tgt_in:
            link.incident_id = None

    db.flush()
    refresh_incident_summary(db, source_incident, trigger="manual_split")
    refresh_incident_summary(db, new_incident, trigger="manual_split")
    db.commit()
    db.refresh(source_incident)
    db.refresh(new_incident)
    return source_incident, new_incident
