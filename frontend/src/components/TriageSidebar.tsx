import { useMemo, useState } from "react";
import { type Incident, mergeIncidents } from "../api/incidents";
import { type Report, reviewFlaggedReport } from "../api/reports";
import {
  AlertTriangleIcon,
  GitMergeIcon,
  RefreshIcon,
  SearchIcon,
} from "./Icons";
import { ConfirmActionModal } from "./Modals";
import type { ToastItem } from "./ToastHost";

interface TriageSidebarProps {
  incidents: Incident[];
  reports: Report[];
  selectedIncidentId: string | null;
  selectedReportId: string | null;
  authToken: string | null;
  loading: boolean;
  onSelectIncident: (id: string) => void;
  onSelectReport: (id: string) => void;
  onRefresh: () => void;
  onMutated: () => void;
  onToast: (toast: Omit<ToastItem, "id">) => void;
}

type QueueView = "incidents" | "reports";
type FilterMode = "all" | "tier1" | "conflicts" | "flagged" | "resolved";

export function TriageSidebar({
  incidents,
  reports,
  selectedIncidentId,
  selectedReportId,
  authToken,
  loading,
  onSelectIncident,
  onSelectReport,
  onRefresh,
  onMutated,
  onToast,
}: TriageSidebarProps) {
  const [view, setView] = useState<QueueView>("incidents");
  const [filter, setFilter] = useState<FilterMode>("all");
  const [search, setSearch] = useState("");
  const [selectedForMerge, setSelectedForMerge] = useState<string[]>([]);
  const [confirmMergeOpen, setConfirmMergeOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const normalizedSearch = search.trim().toLowerCase();

  const filteredIncidents = useMemo(() => {
    return incidents.filter((inc) => {
      if (filter === "tier1" && inc.tier !== 1) return false;
      if (
        filter === "conflicts" &&
        !inc.links.some(
          (l) =>
            l.link_type.toLowerCase().includes("contradict") ||
            l.link_type.toLowerCase().includes("conflict")
        )
      ) {
        return false;
      }
      if (filter === "resolved" && inc.status !== "resolved") return false;
      if (filter === "flagged") {
        const hasFlagged = inc.reports.some(
          (r) => r.review_status === "flagged_spam" || r.extraction_status === "pending_manual"
        );
        if (!hasFlagged) return false;
      }
      if (normalizedSearch) {
        const haystack = [
          inc.title,
          inc.primary_type,
          inc.confidence_reason,
          ...inc.reports.map((r) => r.description),
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(normalizedSearch)) return false;
      }
      return true;
    });
  }, [incidents, filter, normalizedSearch]);

  const filteredReports = useMemo(() => {
    return reports.filter((rep) => {
      if (filter === "tier1" && !rep.life_danger) return false;
      if (
        filter === "flagged" &&
        rep.review_status !== "flagged_spam" &&
        rep.extraction_status !== "pending_manual"
      ) {
        return false;
      }
      if (normalizedSearch) {
        const haystack = [
          rep.description,
          rep.type,
          rep.claims?.[0]?.summary ?? "",
          rep.claims?.[0]?.location_landmark ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(normalizedSearch)) return false;
      }
      return true;
    });
  }, [reports, filter, normalizedSearch]);

  function toggleMergeSelect(id: string) {
    setSelectedForMerge((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function handleConfirmMerge() {
    if (!authToken || selectedForMerge.length < 2) {
      return;
    }
    const [targetId, ...sourceIds] = selectedForMerge;
    setBusy(true);
    try {
      const merged = await mergeIncidents(
        targetId,
        sourceIds,
        "Operator triage workbench merge",
        authToken
      );
      setSelectedForMerge([]);
      setConfirmMergeOpen(false);
      onToast({
        tone: "success",
        title: `Merged ${sourceIds.length + 1} incidents`,
        detail: merged.title,
      });
      onSelectIncident(merged.id);
      onMutated();
    } catch (err) {
      onToast({
        tone: "error",
        title: "Merge failed",
        detail: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleReview(reportId: string, status: "reviewed_valid" | "confirmed_spam") {
    if (!authToken) {
      return;
    }
    setBusy(true);
    try {
      await reviewFlaggedReport(reportId, status, authToken);
      onToast({
        tone: status === "reviewed_valid" ? "success" : "info",
        title: status === "reviewed_valid" ? "Report verified valid" : "Marked confirmed spam",
      });
      onMutated();
    } catch (err) {
      onToast({
        tone: "error",
        title: "Review update failed",
        detail: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex h-full flex-col overflow-hidden rounded-2xl border border-slate-800/90 bg-[#0d1422] shadow-2xl">
      {/* Header + View Switch */}
      <div className="border-b border-slate-800 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex rounded-xl border border-slate-800 bg-slate-950/70 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setView("incidents")}
              className={`rounded-lg px-3 py-1.5 font-semibold transition ${
                view === "incidents" ? "bg-sky-600 text-white" : "text-slate-400 hover:text-white"
              }`}
            >
              Incidents ({incidents.length})
            </button>
            <button
              type="button"
              onClick={() => setView("reports")}
              className={`rounded-lg px-3 py-1.5 font-semibold transition ${
                view === "reports" ? "bg-sky-600 text-white" : "text-slate-400 hover:text-white"
              }`}
            >
              Reports ({reports.length})
            </button>
          </div>

          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            title="Refresh live data"
            className="inline-flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-50"
          >
            <RefreshIcon className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>

        {/* Search */}
        <div className="relative mt-2.5">
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search English / Malayalam, area, type..."
            className="w-full rounded-xl border border-slate-800 bg-slate-950/80 py-2 pl-9 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
          />
        </div>

        {/* Quick Filter Chips */}
        <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px]">
          {(
            [
              { id: "all", label: "All" },
              { id: "tier1", label: "Tier 1 Life Threat" },
              { id: "conflicts", label: "Conflicts" },
              { id: "flagged", label: "Needs Review" },
              { id: "resolved", label: "Resolved" },
            ] as const
          ).map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => setFilter(chip.id)}
              className={`rounded-lg px-2.5 py-1 font-medium transition ${
                filter === chip.id
                  ? chip.id === "tier1"
                    ? "bg-rose-600/25 text-rose-200 ring-1 ring-rose-500/50"
                    : "bg-slate-700 text-white"
                  : "bg-slate-900/80 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>

        {view === "incidents" && selectedForMerge.length >= 2 && authToken && (
          <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-xs text-sky-100">
            <span className="font-medium">{selectedForMerge.length} selected for merge</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedForMerge([])}
                className="rounded-lg border border-slate-700 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => setConfirmMergeOpen(true)}
                className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-500"
              >
                <GitMergeIcon className="h-3 w-3" />
                Merge
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Scrollable Queue List */}
      <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
        {view === "incidents" ? (
          filteredIncidents.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 p-6 text-center text-xs text-slate-400">
              No incidents match the active filter.
            </div>
          ) : (
            filteredIncidents.map((inc) => {
              const isTier1 = inc.tier === 1;
              const isSelected = inc.id === selectedIncidentId;
              const isChecked = selectedForMerge.includes(inc.id);
              const hasConflict = inc.links.some(
                (l) =>
                  l.link_type.toLowerCase().includes("contradict") ||
                  l.link_type.toLowerCase().includes("conflict")
              );

              return (
                <article
                  key={inc.id}
                  className={`group relative rounded-xl border p-3 transition ${
                    isSelected
                      ? isTier1
                        ? "border-rose-400 bg-rose-950/35 ring-1 ring-rose-400/50"
                        : "border-sky-400 bg-slate-800/80 ring-1 ring-sky-400/40"
                      : isTier1
                        ? "border-rose-500/40 bg-rose-950/15 hover:border-rose-400/70"
                        : "border-slate-800/90 bg-slate-900/60 hover:border-slate-700"
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    {authToken && (
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleMergeSelect(inc.id)}
                        aria-label={`Select incident ${inc.title} to merge`}
                        className="mt-1 h-3.5 w-3.5 shrink-0 accent-sky-500"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => onSelectIncident(inc.id)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            isTier1
                              ? "bg-rose-600 text-white"
                              : "border border-slate-700 bg-slate-800 text-slate-200"
                          }`}
                        >
                          {isTier1 ? "TIER 1" : "TIER 2"}
                        </span>
                        <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-200">
                          Unverified
                        </span>
                        {inc.status === "resolved" && (
                          <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                            RESOLVED
                          </span>
                        )}
                        {hasConflict && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-rose-200">
                            <AlertTriangleIcon className="h-2.5 w-2.5" />
                            Conflict
                          </span>
                        )}
                      </div>

                      <h3 className="mt-1.5 line-clamp-2 text-xs font-semibold leading-snug text-white">
                        {inc.title}
                      </h3>

                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                        <span>
                          {inc.reports.length} rep · ~{inc.estimated_people_affected} ppl
                        </span>
                        <div className="flex items-center gap-2 font-mono tabular-nums">
                          <span className={isTier1 ? "text-rose-300" : "text-sky-300"}>
                            P {inc.priority_score.toFixed(2)}
                          </span>
                          <span className="text-amber-300">
                            C {inc.confidence_score.toFixed(2)}
                          </span>
                        </div>
                      </div>
                    </button>
                  </div>
                </article>
              );
            })
          )
        ) : filteredReports.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 p-6 text-center text-xs text-slate-400">
            No reports match the active filter.
          </div>
        ) : (
          filteredReports.map((rep) => {
            const isSelected = rep.id === selectedReportId;
            return (
              <div
                key={rep.id}
                className={`rounded-xl border p-3 transition ${
                  rep.life_danger
                    ? isSelected
                      ? "border-rose-400 bg-rose-950/40 ring-1 ring-rose-400/50"
                      : "border-rose-500/40 bg-rose-950/15 hover:border-rose-400/70"
                    : isSelected
                      ? "border-sky-400 bg-slate-800/80 ring-1 ring-sky-400/40"
                      : "border-slate-800/90 bg-slate-900/60 hover:border-slate-700"
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onSelectReport(rep.id);
                    if (rep.incident_id) {
                      onSelectIncident(rep.incident_id);
                    }
                  }}
                  className="w-full text-left"
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    {rep.life_danger && (
                      <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">
                        LIFE DANGER
                      </span>
                    )}
                    <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-200">
                      Unverified
                    </span>
                    <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300">
                      {rep.type}
                    </span>
                    {rep.review_status === "flagged_spam" && (
                      <span className="rounded-full bg-fuchsia-500/20 px-2 py-0.5 text-[10px] font-semibold text-fuchsia-200">
                        Flagged
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 line-clamp-3 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-100">
                    {rep.description}
                  </p>
                  <div className="mt-2 flex items-center justify-between text-[10px] text-slate-400">
                    <span className="font-mono">
                      {rep.latitude.toFixed(rep.location_precision === "approximate_grid" ? 2 : 4)}
                      ,{" "}
                      {rep.longitude.toFixed(rep.location_precision === "approximate_grid" ? 2 : 4)}
                    </span>
                    <span>{new Date(rep.captured_at).toLocaleTimeString()}</span>
                  </div>
                </button>

                {authToken && rep.review_status === "flagged_spam" && (
                  <div className="mt-2 flex items-center justify-between gap-2 border-t border-fuchsia-500/25 pt-2 text-[11px]">
                    <span className="text-fuchsia-200">Spam check flagged</span>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleReview(rep.id, "reviewed_valid")}
                        className="rounded-lg bg-emerald-600 px-2 py-1 font-semibold text-white hover:bg-emerald-500"
                      >
                        Valid
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleReview(rep.id, "confirmed_spam")}
                        className="rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-slate-200 hover:bg-slate-700"
                      >
                        Spam
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <ConfirmActionModal
        open={confirmMergeOpen}
        title={`Merge ${selectedForMerge.length} selected incidents?`}
        description="Reports and evidence from the secondary incidents will move into the first selected incident, scores will recalculate automatically, and an audit trail record will be created."
        confirmLabel="Merge Incidents"
        tone="primary"
        busy={busy}
        onCancel={() => setConfirmMergeOpen(false)}
        onConfirm={() => void handleConfirmMerge()}
      />
    </section>
  );
}
