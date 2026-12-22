import { useState } from "react";
import { type Incident, mergeIncidents, splitIncident } from "../api/incidents";

interface IncidentListProps {
  incidents: Incident[];
  loading: boolean;
  error: string | null;
  authToken: string | null;
  onSelectReport: (reportId: string) => void;
  onRefresh: () => void;
  onMutated: () => void;
}

export function IncidentList({
  incidents,
  loading,
  error,
  authToken,
  onSelectReport,
  onRefresh,
  onMutated,
}: IncidentListProps) {
  const [selectedForMerge, setSelectedForMerge] = useState<string[]>([]);
  const [expandedHistoryIds, setExpandedHistoryIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  function toggleHistory(incidentId: string) {
    setExpandedHistoryIds((prev) =>
      prev.includes(incidentId) ? prev.filter((id) => id !== incidentId) : [...prev, incidentId]
    );
  }
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  function toggleMergeSelect(incidentId: string) {
    setSelectedForMerge((prev) =>
      prev.includes(incidentId) ? prev.filter((id) => id !== incidentId) : [...prev, incidentId]
    );
  }

  async function handleMerge() {
    if (selectedForMerge.length < 2) {
      return;
    }
    const [targetId, ...sourceIds] = selectedForMerge;
    setBusy(true);
    setActionError(null);
    setActionNotice(null);
    try {
      const merged = await mergeIncidents(
        targetId,
        sourceIds,
        "Operator merged selected incidents in triage view",
        authToken
      );
      setSelectedForMerge([]);
      setActionNotice(`Merged ${sourceIds.length + 1} incidents into "${merged.title}".`);
      onMutated();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to merge incidents.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSplit(incidentId: string, reportId: string) {
    setBusy(true);
    setActionError(null);
    setActionNotice(null);
    try {
      const result = await splitIncident(
        incidentId,
        [reportId],
        "Operator split report into separate incident",
        authToken
      );
      setSelectedForMerge((prev) => prev.filter((id) => id !== incidentId));
      setActionNotice(
        `Split 1 report into new incident "${result.new_incident.title}".`
      );
      onMutated();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to split report.");
    } finally {
      setBusy(false);
    }
  }

  const tier1Count = incidents.filter((inc) => inc.tier === 1).length;

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-4 shadow-lg">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-white">
            Grouped Incidents ({incidents.length})
          </h2>
          <p className="text-xs text-slate-400">
            Select 2+ incidents to merge, or split a wrongly grouped report out.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="rounded-full border border-rose-500/40 bg-rose-500/15 px-2.5 py-0.5 text-xs font-semibold text-rose-200">
            {tier1Count} Tier 1
          </span>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading || busy}
            className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-100 transition hover:bg-slate-700 disabled:opacity-50"
          >
            {loading ? "Loading..." : "Refresh"}
          </button>
        </div>
      </div>

      {selectedForMerge.length >= 2 && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-500/40 bg-sky-500/10 p-3 text-xs text-sky-100">
          <span>
            {selectedForMerge.length} incidents selected — merging into first selected incident.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedForMerge([])}
              disabled={busy}
              className="rounded border border-slate-700 px-2.5 py-1 text-slate-300 hover:bg-slate-800"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => void handleMerge()}
              disabled={busy}
              className="rounded bg-sky-600 px-3 py-1 font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
            >
              {busy ? "Merging..." : "Merge Selected"}
            </button>
          </div>
        </div>
      )}

      {(error || actionError) && (
        <div className="mb-3 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
          {actionError || error}
        </div>
      )}

      {actionNotice && (
        <div className="mb-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-200">
          {actionNotice}
        </div>
      )}

      {!loading && incidents.length === 0 && !error && (
        <div className="rounded-lg border border-dashed border-slate-800 bg-slate-950/50 p-6 text-center text-xs text-slate-400">
          No incidents yet. Submit reports to group them automatically.
        </div>
      )}

      <div className="space-y-3">
        {incidents.map((incident) => {
          const isTier1 = incident.tier === 1;
          const isChecked = selectedForMerge.includes(incident.id);
          return (
            <article
              key={incident.id}
              className={`rounded-lg border p-3.5 ${
                isTier1
                  ? "border-rose-500/60 bg-rose-950/25"
                  : "border-slate-800 bg-slate-950/70"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <input
                    type="checkbox"
                    aria-label={`Select incident ${incident.title} for merge`}
                    checked={isChecked}
                    onChange={() => toggleMergeSelect(incident.id)}
                    className="mt-1 h-4 w-4 accent-sky-500"
                  />
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                          isTier1
                            ? "bg-red-600 text-white"
                            : "border border-slate-700 bg-slate-800 text-slate-200"
                        }`}
                      >
                        {isTier1 ? "TIER 1 · LIFE THREAT" : "TIER 2"}
                      </span>
                      <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-200">
                        Unverified
                      </span>
                      <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                        {incident.primary_type}
                      </span>
                      <span className="text-xs text-slate-400">
                        {incident.reports.length} report{incident.reports.length === 1 ? "" : "s"} · ~
                        {incident.estimated_people_affected} affected
                      </span>
                    </div>
                    <h3 className="mt-1.5 text-sm font-medium text-white">{incident.title}</h3>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      Centroid: {incident.centroid_latitude.toFixed(5)},{" "}
                      {incident.centroid_longitude.toFixed(5)}
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                <div className="rounded border border-slate-800 bg-slate-900/70 p-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-300">Priority</span>
                    <span
                      className={`font-mono font-bold ${
                        isTier1 ? "text-rose-300" : "text-sky-300"
                      }`}
                    >
                      Tier {incident.tier} · {incident.priority_score.toFixed(2)}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                    {incident.priority_reason}
                  </p>
                </div>

                <div className="rounded border border-slate-800 bg-slate-900/70 p-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-300">Confidence</span>
                    <span className="font-mono font-bold text-amber-300">
                      {incident.confidence_score.toFixed(2)}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                    {incident.confidence_reason}
                  </p>
                </div>
              </div>

              {incident.score_history.length > 0 && (
                <div className="mt-2">
                  <button
                    type="button"
                    onClick={() => toggleHistory(incident.id)}
                    className="text-[11px] font-medium text-sky-400 hover:underline"
                  >
                    {expandedHistoryIds.includes(incident.id)
                      ? "Hide score history"
                      : `Show score history (${incident.score_history.length})`}
                  </button>
                  {expandedHistoryIds.includes(incident.id) && (
                    <ul className="mt-1.5 space-y-1.5 rounded border border-slate-800/80 bg-slate-900/50 p-2.5 text-[11px] text-slate-300">
                      {incident.score_history.map((entry) => (
                        <li
                          key={entry.id}
                          className="border-b border-slate-800/60 pb-1.5 last:border-b-0 last:pb-0"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-slate-200">
                              {entry.trigger} · Tier {entry.priority_tier} (P=
                              {entry.priority_score.toFixed(2)}) · T=
                              {entry.confidence_score.toFixed(2)}
                            </span>
                            <span className="text-slate-500">
                              {entry.formula_version} ·{" "}
                              {new Date(entry.created_at).toLocaleTimeString()}
                            </span>
                          </div>
                          <p className="mt-0.5 text-slate-400">{entry.confidence_reason}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              <ul className="mt-3 space-y-2 border-t border-slate-800/80 pt-2.5">
                {incident.reports.map((rep) => (
                  <li
                    key={rep.id}
                    className="flex flex-wrap items-start justify-between gap-2 rounded border border-slate-800/80 bg-slate-900/60 p-2.5 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectReport(rep.id)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                        {rep.life_danger && (
                          <span className="rounded bg-red-600/80 px-1.5 py-0.5 font-semibold text-white">
                            LIFE DANGER
                          </span>
                        )}
                        <span className="font-medium text-slate-300">{rep.type}</span>
                        <span>· {rep.people_affected} affected</span>
                        <span>
                          · ({rep.latitude.toFixed(4)}, {rep.longitude.toFixed(4)})
                        </span>
                      </div>
                      <p className="mt-1 whitespace-pre-wrap break-words text-slate-200">
                        {rep.description}
                      </p>
                    </button>

                    {incident.reports.length > 1 && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSplit(incident.id, rep.id)}
                        className="rounded border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-50"
                      >
                        Split out
                      </button>
                    )}
                  </li>
                ))}
              </ul>

              {incident.links.length > 0 && (
                <div className="mt-2.5 space-y-1 border-t border-slate-800/60 pt-2 text-[11px] text-slate-400">
                  {incident.links.map((link) => (
                    <p key={link.id}>
                      <span className="font-semibold text-slate-300">[{link.link_type}]</span>{" "}
                      {link.reason}
                    </p>
                  ))}
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
