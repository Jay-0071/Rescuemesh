import { type FormEvent, useState } from "react";
import {
  type Assignment,
  type ResourceTeam,
  approveAllocation,
  createResource,
  recommendAllocations,
  rejectAllocation,
} from "../api/allocations";
import type { Incident } from "../api/incidents";

interface TeamsAndDispatchProps {
  authToken: string | null;
  incidents: Incident[];
  resources: ResourceTeam[];
  allocations: Assignment[];
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  onMutated: () => void;
}

export function TeamsAndDispatch({
  authToken,
  incidents,
  resources,
  allocations,
  loading,
  error,
  onRefresh,
  onMutated,
}: TeamsAndDispatchProps) {
  const [selectedIncidentId, setSelectedIncidentId] = useState("");
  const [accessChecks, setAccessChecks] = useState<Record<string, boolean>>({});
  const [decisionNotes, setDecisionNotes] = useState<Record<string, string>>({});
  const [teamName, setTeamName] = useState("");
  const [teamType, setTeamType] = useState("boat_rescue");
  const [capabilities, setCapabilities] = useState("trapped, flood");
  const [teamLat, setTeamLat] = useState("8.4870");
  const [teamLon, setTeamLon] = useState("76.9520");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  if (!authToken) {
    return (
      <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-6 text-center text-xs text-slate-300 shadow-lg">
        Sign in as an operator in the header to view rescue teams, generate distance-based recommendations, and approve dispatches.
      </section>
    );
  }

  const targetIncidentId = selectedIncidentId || incidents[0]?.id || "";

  async function handleRecommend() {
    if (!authToken || !targetIncidentId) {
      return;
    }
    setBusy(true);
    setActionError(null);
    setActionNotice(null);
    try {
      const recs = await recommendAllocations(authToken, targetIncidentId);
      setActionNotice(
        recs.length > 0
          ? `Suggested ${recs.length} available matching team(s) ranked by distance.`
          : "No available teams matched this incident's primary type."
      );
      onMutated();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to recommend teams.");
    } finally {
      setBusy(false);
    }
  }

  async function handleApprove(assignmentId: string) {
    if (!authToken) {
      return;
    }
    setBusy(true);
    setActionError(null);
    setActionNotice(null);
    try {
      const approved = await approveAllocation(
        authToken,
        assignmentId,
        Boolean(accessChecks[assignmentId]),
        decisionNotes[assignmentId]
      );
      setActionNotice(`Approved dispatch for "${approved.resource_name}".`);
      onMutated();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to approve allocation.");
    } finally {
      setBusy(false);
    }
  }

  async function handleReject(assignmentId: string) {
    if (!authToken) {
      return;
    }
    setBusy(true);
    setActionError(null);
    setActionNotice(null);
    try {
      await rejectAllocation(authToken, assignmentId, decisionNotes[assignmentId]);
      setActionNotice("Declined team suggestion.");
      onMutated();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to decline allocation.");
    } finally {
      setBusy(false);
    }
  }

  async function handleAddTeam(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!authToken) {
      return;
    }
    setBusy(true);
    setActionError(null);
    setActionNotice(null);
    try {
      const parsedCaps = capabilities
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
      const created = await createResource(authToken, {
        name: teamName.trim(),
        team_type: teamType.trim(),
        capabilities: parsedCaps.length > 0 ? parsedCaps : ["general"],
        latitude: Number(teamLat),
        longitude: Number(teamLon),
        is_available: true,
      });
      setTeamName("");
      setActionNotice(`Registered team "${created.name}".`);
      onMutated();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to add team.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-4 shadow-lg">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-white">
              Dispatch Recommendations & Approval ({allocations.length})
            </h2>
            <p className="text-xs text-slate-400">
              Distance does not reflect blocked roads—operator access confirmation is required for every approval.
            </p>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading || busy}
            className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-slate-700 disabled:opacity-50"
          >
            {loading ? "Loading..." : "Refresh"}
          </button>
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-2">
          <select
            value={targetIncidentId}
            onChange={(e) => setSelectedIncidentId(e.target.value)}
            className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
          >
            {incidents.length === 0 ? (
              <option value="">No open incidents</option>
            ) : (
              incidents.map((inc) => (
                <option key={inc.id} value={inc.id}>
                  [Tier {inc.tier} · {inc.primary_type}] {inc.title}
                </option>
              ))
            )}
          </select>
          <button
            type="button"
            disabled={busy || !targetIncidentId}
            onClick={() => void handleRecommend()}
            className="rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
          >
            Recommend Teams
          </button>
        </div>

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

        <div className="space-y-2.5">
          {allocations.map((alloc) => {
            const isPending = alloc.status === "recommended";
            return (
              <div
                key={alloc.id}
                className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-white">{alloc.resource_name}</span>
                    <span className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[11px] text-slate-300">
                      {(alloc.distance_meters / 1000).toFixed(2)} km
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        alloc.status === "approved"
                          ? "bg-emerald-500/20 text-emerald-200"
                          : alloc.status === "rejected"
                            ? "bg-rose-500/20 text-rose-200"
                            : "bg-amber-500/20 text-amber-200"
                      }`}
                    >
                      {alloc.status.toUpperCase()}
                    </span>
                  </div>
                </div>
                <p className="mt-1.5 text-slate-300">{alloc.reason}</p>

                {isPending && (
                  <div className="mt-2.5 space-y-2 border-t border-slate-800/80 pt-2.5">
                    <label className="flex cursor-pointer items-center gap-2 text-amber-200">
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
                      <span>Confirm road/boat access is passable</span>
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        placeholder="Decision note (optional)"
                        value={decisionNotes[alloc.id] ?? ""}
                        onChange={(e) =>
                          setDecisionNotes((prev) => ({
                            ...prev,
                            [alloc.id]: e.target.value,
                          }))
                        }
                        className="min-w-0 flex-1 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-100"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleApprove(alloc.id)}
                        className="rounded bg-emerald-600 px-3 py-1 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleReject(alloc.id)}
                        className="rounded border border-slate-700 bg-slate-800 px-3 py-1 text-slate-200 hover:bg-slate-700 disabled:opacity-50"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-4 shadow-lg">
        <h3 className="text-sm font-semibold text-white">Teams List ({resources.length})</h3>
        <div className="mt-3 space-y-2">
          {resources.map((team) => (
            <div
              key={team.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-800 bg-slate-950/70 p-2.5 text-xs"
            >
              <div>
                <span className="font-semibold text-slate-100">{team.name}</span>
                <span className="ml-2 text-slate-400">({team.team_type})</span>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Capabilities: {team.capabilities.join(", ")} · {team.latitude.toFixed(4)},{" "}
                  {team.longitude.toFixed(4)}
                </p>
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  team.is_available
                    ? "bg-emerald-500/20 text-emerald-200"
                    : "bg-slate-800 text-slate-300"
                }`}
              >
                {team.status}
              </span>
            </div>
          ))}
        </div>

        <form onSubmit={(e) => void handleAddTeam(e)} className="mt-4 space-y-2.5 border-t border-slate-800 pt-3 text-xs">
          <h4 className="font-semibold text-slate-300">Add Synthetic Team</h4>
          <div className="grid gap-2 sm:grid-cols-2">
            <input
              type="text"
              required
              placeholder="Team name (e.g. Chalai Boat Unit 1)"
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
              className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100"
            />
            <input
              type="text"
              required
              placeholder="Type (e.g. boat_rescue)"
              value={teamType}
              onChange={(e) => setTeamType(e.target.value)}
              className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100"
            />
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <input
              type="text"
              required
              placeholder="Capabilities (comma separated)"
              value={capabilities}
              onChange={(e) => setCapabilities(e.target.value)}
              className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100"
            />
            <input
              type="number"
              step="any"
              required
              value={teamLat}
              onChange={(e) => setTeamLat(e.target.value)}
              className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100"
            />
            <input
              type="number"
              step="any"
              required
              value={teamLon}
              onChange={(e) => setTeamLon(e.target.value)}
              className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="rounded bg-slate-800 px-3 py-1.5 font-medium text-slate-100 hover:bg-slate-700 disabled:opacity-50"
          >
            Add Team
          </button>
        </form>
      </section>
    </div>
  );
}
