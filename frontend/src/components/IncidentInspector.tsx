import { useState } from "react";
import {
  type Assignment,
  approveAllocation,
  completeAllocation,
  recommendAllocations,
  rejectAllocation,
} from "../api/allocations";
import { type Incident, splitIncident, updateIncidentStatus } from "../api/incidents";
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  ClockIcon,
  CompassIcon,
  ShieldAlertIcon,
  SplitIcon,
  TruckDispatchIcon,
  XIcon,
} from "./Icons";
import { ConfirmActionModal } from "./Modals";
import { ScoreBreakdown } from "./ScoreBreakdown";
import type { ToastItem } from "./ToastHost";

interface IncidentInspectorProps {
  incident: Incident | null;
  allocations: Assignment[];
  authToken: string | null;
  onClose: () => void;
  onCenterMap: (incidentId: string) => void;
  onSelectReport: (reportId: string) => void;
  onMutated: () => void;
  onToast: (toast: Omit<ToastItem, "id">) => void;
}

type InspectorTab = "overview" | "scores" | "links" | "dispatch";

export function IncidentInspector({
  incident,
  allocations,
  authToken,
  onClose,
  onCenterMap,
  onSelectReport,
  onMutated,
  onToast,
}: IncidentInspectorProps) {
  const [tab, setTab] = useState<InspectorTab>("overview");
  const [busy, setBusy] = useState(false);
  const [accessChecks, setAccessChecks] = useState<Record<string, boolean>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [pendingSplitReportId, setPendingSplitReportId] = useState<string | null>(null);

  if (!incident) {
    return null;
  }

  const incidentAllocations = allocations.filter((a) => a.incident_id === incident.id);
  const contradictions = incident.links.filter(
    (link) =>
      link.link_type.toLowerCase().includes("contradict") ||
      link.link_type.toLowerCase().includes("conflict")
  );
  const isTier1 = incident.tier === 1;

  async function handleStatusChange(nextStatus: "open" | "in_progress" | "resolved") {
    if (!authToken || !incident) {
      return;
    }
    setBusy(true);
    try {
      await updateIncidentStatus(incident.id, nextStatus, authToken);
      onToast({
        tone: "success",
        title: `Incident marked "${nextStatus.replace("_", " ")}"`,
        detail: incident.title,
      });
      onMutated();
    } catch (err) {
      onToast({
        tone: "error",
        title: "Failed to update incident status",
        detail: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmSplit() {
    if (!authToken || !incident || !pendingSplitReportId) {
      return;
    }
    setBusy(true);
    try {
      const res = await splitIncident(
        incident.id,
        [pendingSplitReportId],
        "Operator manual split from inspector",
        authToken
      );
      setPendingSplitReportId(null);
      onToast({
        tone: "success",
        title: "Report split into new incident",
        detail: `Created "${res.new_incident.title}".`,
      });
      onMutated();
    } catch (err) {
      onToast({
        tone: "error",
        title: "Split failed",
        detail: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleRecommend() {
    if (!authToken || !incident) {
      return;
    }
    setBusy(true);
    try {
      const recs = await recommendAllocations(authToken, incident.id);
      onToast({
        tone: recs.length > 0 ? "success" : "warning",
        title:
          recs.length > 0
            ? `Suggested ${recs.length} team(s) ranked by distance`
            : "No available teams matched this incident type",
      });
      onMutated();
    } catch (err) {
      onToast({
        tone: "error",
        title: "Recommendation failed",
        detail: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleApprove(assignmentId: string) {
    if (!authToken) {
      return;
    }
    setBusy(true);
    try {
      const res = await approveAllocation(
        authToken,
        assignmentId,
        Boolean(accessChecks[assignmentId]),
        notes[assignmentId]
      );
      onToast({
        tone: "success",
        title: `Dispatched ${res.resource_name}`,
        detail: "Access confirmed and logged in audit trail.",
      });
      onMutated();
    } catch (err) {
      onToast({
        tone: "error",
        title: "Approval blocked",
        detail: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleReject(assignmentId: string) {
    if (!authToken) {
      return;
    }
    setBusy(true);
    try {
      await rejectAllocation(authToken, assignmentId, notes[assignmentId]);
      onToast({ tone: "info", title: "Recommendation declined" });
      onMutated();
    } catch (err) {
      onToast({
        tone: "error",
        title: "Failed to decline recommendation",
        detail: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleComplete(assignmentId: string) {
    if (!authToken) {
      return;
    }
    setBusy(true);
    try {
      const res = await completeAllocation(authToken, assignmentId, notes[assignmentId]);
      onToast({
        tone: "success",
        title: `Mission complete · ${res.resource_name} released`,
        detail: "Team is now back in the available pool.",
      });
      onMutated();
    } catch (err) {
      onToast({
        tone: "error",
        title: "Failed to complete dispatch",
        detail: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <aside className="flex h-full flex-col overflow-hidden rounded-2xl border border-slate-800/90 bg-[#0d1422] shadow-2xl">
      {/* Header */}
      <div
        className={`border-b px-4 py-3.5 ${
          isTier1
            ? "border-rose-500/30 bg-gradient-to-r from-rose-950/45 via-[#13192b] to-[#0d1422]"
            : "border-slate-800 bg-[#101829]"
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold tracking-wide ${
                isTier1
                  ? "bg-rose-600 text-white"
                  : "border border-sky-500/40 bg-sky-500/15 text-sky-200"
              }`}
            >
              {isTier1 ? "TIER 1 · LIFE THREAT" : "TIER 2"}
            </span>
            <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-200">
              Unverified
            </span>
            <span className="rounded-full border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-[10px] uppercase text-slate-300">
              {incident.primary_type}
            </span>
            {contradictions.length > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-200">
                <AlertTriangleIcon className="h-3 w-3" />
                {contradictions.length} conflict{contradictions.length === 1 ? "" : "s"}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onCenterMap(incident.id)}
              title="Focus incident on map"
              className="rounded-lg border border-slate-700/80 bg-slate-900/70 p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              <CompassIcon className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close incident inspector"
              className="rounded-lg border border-slate-700/80 bg-slate-900/70 p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <XIcon className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <h2 className="mt-2 text-sm font-semibold leading-snug text-white">{incident.title}</h2>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
          <span className="font-mono tabular-nums">
            {incident.centroid_latitude.toFixed(
              incident.location_precision === "approximate_grid" ? 2 : 5
            )}
            ,{" "}
            {incident.centroid_longitude.toFixed(
              incident.location_precision === "approximate_grid" ? 2 : 5
            )}
            {incident.location_precision === "approximate_grid" ? " (~1.1 km grid)" : " (exact)"}
          </span>

          {authToken ? (
            <div className="flex items-center gap-1">
              {(["open", "in_progress", "resolved"] as const).map((statusVal) => (
                <button
                  key={statusVal}
                  type="button"
                  disabled={busy || incident.status === statusVal}
                  onClick={() => void handleStatusChange(statusVal)}
                  className={`rounded-md px-2 py-0.5 text-[10px] font-semibold capitalize transition ${
                    incident.status === statusVal
                      ? statusVal === "resolved"
                        ? "bg-emerald-600 text-white"
                        : "bg-sky-600 text-white"
                      : "border border-slate-700 bg-slate-900/60 text-slate-300 hover:bg-slate-800"
                  }`}
                >
                  {statusVal.replace("_", " ")}
                </button>
              ))}
            </div>
          ) : (
            <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] uppercase text-slate-300">
              {incident.status}
            </span>
          )}
        </div>

        {/* Inspector Subtabs */}
        <div className="mt-3 flex gap-1 rounded-xl border border-slate-800 bg-slate-950/70 p-1 text-[11px]">
          {(
            [
              { id: "overview", label: `Reports (${incident.reports.length})` },
              { id: "scores", label: "Score Math" },
              {
                id: "links",
                label: `Links${contradictions.length ? ` · ${contradictions.length}!` : ` (${incident.links.length})`}`,
              },
              {
                id: "dispatch",
                label: `Dispatch${incidentAllocations.length ? ` (${incidentAllocations.length})` : ""}`,
              },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex-1 rounded-lg px-2 py-1.5 font-semibold transition ${
                tab === item.id
                  ? "bg-slate-800 text-white shadow-sm"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-4 text-xs">
        {tab === "overview" && (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-800 bg-slate-900/50 p-3 text-center">
              <div>
                <div className="text-[10px] uppercase text-slate-400">Priority</div>
                <div
                  className={`mt-0.5 font-mono text-base font-bold tabular-nums ${
                    isTier1 ? "text-rose-300" : "text-sky-300"
                  }`}
                >
                  {incident.priority_score.toFixed(2)}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-slate-400">Confidence</div>
                <div className="mt-0.5 font-mono text-base font-bold tabular-nums text-amber-300">
                  {incident.confidence_score.toFixed(2)}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-slate-400">Affected</div>
                <div className="mt-0.5 font-mono text-base font-bold tabular-nums text-white">
                  ~{incident.estimated_people_affected}
                </div>
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Original Immutable Reports ({incident.reports.length})
                </h3>
              </div>

              {incident.reports.map((rep) => (
                <div
                  key={rep.id}
                  className={`rounded-xl border p-3 transition ${
                    rep.life_danger
                      ? "border-rose-500/40 bg-rose-950/15"
                      : "border-slate-800 bg-slate-900/50"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {rep.life_danger && (
                        <span className="rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                          LIFE DANGER
                        </span>
                      )}
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                        {rep.type}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {rep.people_affected} affected
                      </span>
                    </div>

                    {authToken && incident.reports.length > 1 && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setPendingSplitReportId(rep.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-[10px] font-medium text-slate-200 hover:bg-slate-700"
                      >
                        <SplitIcon className="h-3 w-3" />
                        Split out
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectReport(rep.id)}
                    className="mt-2 block w-full text-left"
                  >
                    <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-100">
                      {rep.description}
                    </p>
                  </button>

                  {rep.claims && rep.claims.length > 0 && (
                    <div className="mt-2 rounded-lg border border-slate-800/90 bg-slate-950/70 px-2.5 py-2 text-[11px] text-slate-300">
                      <span className="font-semibold text-sky-300">
                        Extracted claim ({rep.claims[0].source}):
                      </span>{" "}
                      {rep.claims[0].summary}
                      {rep.claims[0].needs.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {rep.claims[0].needs.map((need) => (
                            <span
                              key={need}
                              className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300"
                            >
                              {need}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-slate-400">
                    <span className="font-mono">
                      {rep.latitude.toFixed(rep.location_precision === "approximate_grid" ? 2 : 5)},{" "}
                      {rep.longitude.toFixed(rep.location_precision === "approximate_grid" ? 2 : 5)}
                    </span>
                    <span>Captured {new Date(rep.captured_at).toLocaleTimeString()}</span>
                    <span>Received {new Date(rep.received_at).toLocaleTimeString()}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === "scores" && (
          <div className="space-y-4">
            <ScoreBreakdown incident={incident} />

            {incident.score_history.length > 0 && (
              <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3.5">
                <h3 className="mb-2.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  <ClockIcon className="h-3.5 w-3.5" />
                  Audit Score Timeline ({incident.score_history.length})
                </h3>
                <ul className="space-y-2">
                  {incident.score_history.map((entry) => (
                    <li
                      key={entry.id}
                      className="rounded-lg border border-slate-800/80 bg-slate-950/60 p-2.5 text-[11px]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-slate-200">
                          {entry.trigger} · Tier {entry.priority_tier} (P={entry.priority_score.toFixed(2)}) · T={entry.confidence_score.toFixed(2)}
                        </span>
                        <span className="text-slate-500">
                          {new Date(entry.created_at).toLocaleString()}
                        </span>
                      </div>
                      <p className="mt-1 text-slate-400">{entry.confidence_reason}</p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {tab === "links" && (
          <div className="space-y-3">
            {incident.links.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-800 p-6 text-center text-slate-400">
                Single independent report — no duplicate, forwarded, or contradicting links yet.
              </div>
            ) : (
              incident.links.map((link) => {
                const isConflict =
                  link.link_type.toLowerCase().includes("contradict") ||
                  link.link_type.toLowerCase().includes("conflict");
                return (
                  <div
                    key={link.id}
                    className={`rounded-xl border p-3.5 ${
                      isConflict
                        ? "border-rose-500/45 bg-rose-950/20"
                        : "border-slate-800 bg-slate-900/50"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          isConflict
                            ? "bg-rose-600 text-white"
                            : "bg-slate-800 text-sky-300"
                        }`}
                      >
                        {isConflict ? <ShieldAlertIcon className="h-3 w-3" /> : null}
                        {link.link_type}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {link.method}
                        {link.distance_meters !== null
                          ? ` · ${Math.round(link.distance_meters)} m`
                          : ""}
                        {link.semantic_similarity !== null
                          ? ` · sim ${link.semantic_similarity.toFixed(2)}`
                          : ""}
                      </span>
                    </div>
                    <p className="mt-2 leading-relaxed text-slate-200">{link.reason}</p>
                  </div>
                );
              })
            )}
          </div>
        )}

        {tab === "dispatch" && (
          <div className="space-y-3">
            {!authToken ? (
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 text-center text-slate-300">
                Sign in as an operator to recommend nearest matching teams and confirm road/boat
                access before dispatch.
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                  <div>
                    <p className="font-semibold text-white">Distance-Ranked Recommendations</p>
                    <p className="text-[11px] text-slate-400">
                      Filters available teams matching &ldquo;{incident.primary_type}&rdquo;. Human
                      approval required.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRecommend()}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-sky-600 px-3 py-2 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
                  >
                    <TruckDispatchIcon className="h-3.5 w-3.5" />
                    Suggest Teams
                  </button>
                </div>

                {incidentAllocations.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-800 p-5 text-center text-slate-400">
                    No team suggestions for this incident yet. Click &ldquo;Suggest Teams&rdquo;
                    above.
                  </p>
                ) : (
                  incidentAllocations.map((alloc) => {
                    const isPending = alloc.status === "recommended";
                    const isApproved = alloc.status === "approved";
                    return (
                      <div
                        key={alloc.id}
                        className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-white">{alloc.resource_name}</span>
                            <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                              {(alloc.distance_meters / 1000).toFixed(2)} km
                            </span>
                          </div>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                              isApproved
                                ? "bg-emerald-500/20 text-emerald-300"
                                : alloc.status === "completed"
                                  ? "bg-sky-500/20 text-sky-300"
                                  : alloc.status === "rejected"
                                    ? "bg-rose-500/20 text-rose-300"
                                    : "bg-amber-500/20 text-amber-200"
                            }`}
                          >
                            {alloc.status}
                          </span>
                        </div>

                        <p className="mt-1.5 text-[11px] leading-relaxed text-slate-300">
                          {alloc.reason}
                        </p>

                        {isPending && (
                          <div className="mt-3 space-y-2 border-t border-slate-800 pt-2.5">
                            <label className="flex cursor-pointer items-center gap-2 text-[11px] text-amber-200">
                              <input
                                type="checkbox"
                                checked={Boolean(accessChecks[alloc.id])}
                                onChange={(e) =>
                                  setAccessChecks((prev) => ({
                                    ...prev,
                                    [alloc.id]: e.target.checked,
                                  }))
                                }
                                className="h-3.5 w-3.5 accent-emerald-500"
                              />
                              <span>Confirm road / boat access is passable</span>
                            </label>
                            <div className="flex flex-wrap gap-2">
                              <input
                                type="text"
                                placeholder="Dispatch note (optional)"
                                value={notes[alloc.id] ?? ""}
                                onChange={(e) =>
                                  setNotes((prev) => ({
                                    ...prev,
                                    [alloc.id]: e.target.value,
                                  }))
                                }
                                className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100"
                              />
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleApprove(alloc.id)}
                                className="rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleReject(alloc.id)}
                                className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-slate-200 hover:bg-slate-700 disabled:opacity-50"
                              >
                                Decline
                              </button>
                            </div>
                          </div>
                        )}

                        {isApproved && (
                          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-2.5">
                            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-300">
                              <CheckCircleIcon className="h-3.5 w-3.5" />
                              Active mission in progress
                            </span>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleComplete(alloc.id)}
                              className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
                            >
                              Complete &amp; Release Team
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </>
            )}
          </div>
        )}
      </div>

      <ConfirmActionModal
        open={Boolean(pendingSplitReportId)}
        title="Split report into separate incident?"
        description="This separates the chosen report into its own incident, recalculates scores on both incidents, and records an operator audit log entry."
        confirmLabel="Split Report Out"
        tone="primary"
        busy={busy}
        onCancel={() => setPendingSplitReportId(null)}
        onConfirm={() => void handleConfirmSplit()}
      />
    </aside>
  );
}
