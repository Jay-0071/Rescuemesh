import { type FormEvent, useMemo, useState } from "react";
import {
  type Assignment,
  type ResourceTeam,
  approveAllocation,
  completeAllocation,
  createResource,
  recommendAllocations,
  rejectAllocation,
} from "../api/allocations";
import type { Incident } from "../api/incidents";
import {
  CheckCircleIcon,
  LockIcon,
  RefreshIcon,
  ShieldCheckIcon,
  TruckDispatchIcon,
  UsersIcon,
} from "./Icons";
import type { ToastItem } from "./ToastHost";

interface TeamsAndDispatchProps {
  authToken: string | null;
  incidents: Incident[];
  resources: ResourceTeam[];
  allocations: Assignment[];
  loading: boolean;
  error: string | null;
  onOpenLogin: () => void;
  onRefresh: () => void;
  onMutated: () => void;
  onToast: (toast: Omit<ToastItem, "id">) => void;
}

type TeamFilter = "all" | "available" | "assigned";

export function TeamsAndDispatch({
  authToken,
  incidents,
  resources,
  allocations,
  loading,
  error,
  onOpenLogin,
  onRefresh,
  onMutated,
  onToast,
}: TeamsAndDispatchProps) {
  const [selectedIncidentId, setSelectedIncidentId] = useState("");
  const [teamFilter, setTeamFilter] = useState<TeamFilter>("all");
  const [accessChecks, setAccessChecks] = useState<Record<string, boolean>>({});
  const [decisionNotes, setDecisionNotes] = useState<Record<string, string>>({});
  const [teamName, setTeamName] = useState("");
  const [teamType, setTeamType] = useState("boat_rescue");
  const [capabilities, setCapabilities] = useState("trapped, flood");
  const [teamLat, setTeamLat] = useState("8.4870");
  const [teamLon, setTeamLon] = useState("76.9520");
  const [busy, setBusy] = useState(false);

  const filteredTeams = useMemo(() => {
    return resources.filter((team) => {
      if (teamFilter === "available") return team.is_available;
      if (teamFilter === "assigned") return !team.is_available;
      return true;
    });
  }, [resources, teamFilter]);

  if (!authToken) {
    return (
      <section className="mx-auto max-w-xl rounded-2xl border border-slate-800 bg-[#0d1422] p-8 text-center shadow-2xl">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-sky-500/30 bg-sky-500/10 text-sky-300">
          <LockIcon className="h-6 w-6" />
        </div>
        <h2 className="mt-4 text-base font-semibold text-white">Operator Dispatch Workbench</h2>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
          Sign in as an authorized operator to inspect synthetic rescue teams, request
          distance-based suggestions, confirm passable road or boat access, and approve
          allocations.
        </p>
        <button
          type="button"
          onClick={onOpenLogin}
          className="mt-5 rounded-xl bg-sky-600 px-5 py-2.5 text-xs font-semibold text-white shadow-lg shadow-sky-900/40 hover:bg-sky-500"
        >
          Operator Sign-In
        </button>
      </section>
    );
  }

  const openIncidents = incidents.filter((inc) => inc.status !== "resolved");
  const targetIncidentId = selectedIncidentId || openIncidents[0]?.id || incidents[0]?.id || "";
  const incidentTitleById = new Map(incidents.map((i) => [i.id, i]));

  async function handleRecommend() {
    if (!authToken || !targetIncidentId) {
      return;
    }
    setBusy(true);
    try {
      const recs = await recommendAllocations(authToken, targetIncidentId);
      onToast({
        tone: recs.length > 0 ? "success" : "warning",
        title:
          recs.length > 0
            ? `Ranked ${recs.length} matching team(s) by distance`
            : "No available teams match this incident type",
      });
      onMutated();
    } catch (err) {
      onToast({
        tone: "error",
        title: "Failed to recommend teams",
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
      const approved = await approveAllocation(
        authToken,
        assignmentId,
        Boolean(accessChecks[assignmentId]),
        decisionNotes[assignmentId]
      );
      onToast({
        tone: "success",
        title: `Approved dispatch · ${approved.resource_name}`,
        detail: "Access verified and recorded in audit trail.",
      });
      onMutated();
    } catch (err) {
      onToast({
        tone: "error",
        title: "Dispatch approval failed",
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
      await rejectAllocation(authToken, assignmentId, decisionNotes[assignmentId]);
      onToast({ tone: "info", title: "Recommendation declined" });
      onMutated();
    } catch (err) {
      onToast({
        tone: "error",
        title: "Failed to decline suggestion",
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
      const completed = await completeAllocation(
        authToken,
        assignmentId,
        decisionNotes[assignmentId]
      );
      onToast({
        tone: "success",
        title: `Mission complete · ${completed.resource_name} available`,
      });
      onMutated();
    } catch (err) {
      onToast({
        tone: "error",
        title: "Failed to release team",
        detail: err instanceof Error ? err.message : undefined,
      });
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
      onToast({
        tone: "success",
        title: `Registered synthetic team "${created.name}"`,
      });
      onMutated();
    } catch (err) {
      onToast({
        tone: "error",
        title: "Failed to add team",
        detail: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setBusy(false);
    }
  }

  const readyCount = resources.filter((r) => r.is_available).length;

  return (
    <div className="grid gap-5 lg:grid-cols-12">
      {/* Left 7 Cols: Dispatch Queue & Recommendation Controls */}
      <section className="rounded-2xl border border-slate-800/90 bg-[#0d1422] p-5 shadow-2xl lg:col-span-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <TruckDispatchIcon className="h-4 w-4 text-emerald-400" />
              <h2 className="text-sm font-semibold text-white">
                Human-Approved Dispatch Queue ({allocations.length})
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Ranked by capability &amp; straight-line distance. Operator access verification is
              mandatory before any unit moves.
            </p>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading || busy}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
          >
            <RefreshIcon className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/70 p-3">
          <select
            value={targetIncidentId}
            onChange={(e) => setSelectedIncidentId(e.target.value)}
            aria-label="Select incident for team recommendation"
            className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-[#0f1624] px-3 py-2 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
          >
            {incidents.length === 0 ? (
              <option value="">No active incidents</option>
            ) : (
              incidents.map((inc) => (
                <option key={inc.id} value={inc.id}>
                  [Tier {inc.tier} · {inc.primary_type} · {inc.status}] {inc.title}
                </option>
              ))
            )}
          </select>
          <button
            type="button"
            disabled={busy || !targetIncidentId}
            onClick={() => void handleRecommend()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
          >
            Recommend Nearest Teams
          </button>
        </div>

        {error && (
          <div className="mt-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
            {error}
          </div>
        )}

        <div className="mt-4 space-y-3">
          {allocations.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 p-8 text-center text-xs text-slate-400">
              No dispatch recommendations generated yet. Select an incident above to rank
              nearest available units.
            </div>
          ) : (
            allocations.map((alloc) => {
              const inc = incidentTitleById.get(alloc.incident_id);
              const isPending = alloc.status === "recommended";
              const isApproved = alloc.status === "approved";

              return (
                <div
                  key={alloc.id}
                  className={`rounded-xl border p-4 text-xs transition ${
                    isApproved
                      ? "border-emerald-500/35 bg-emerald-950/15"
                      : isPending
                        ? "border-amber-500/35 bg-slate-900/70"
                        : "border-slate-800 bg-slate-900/40 opacity-80"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-white">
                        {alloc.resource_name}
                      </span>
                      <span className="rounded-md border border-slate-700 bg-slate-800 px-2 py-0.5 font-mono text-[11px] tabular-nums text-slate-200">
                        {(alloc.distance_meters / 1000).toFixed(2)} km
                      </span>
                      <span className="rounded-md bg-slate-800/90 px-2 py-0.5 text-[10px] text-slate-300">
                        {alloc.team_type}
                      </span>
                    </div>

                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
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

                  {inc && (
                    <p className="mt-1.5 text-[11px] font-medium text-sky-300">
                      Target: [Tier {inc.tier}] {inc.title}
                    </p>
                  )}

                  <p className="mt-1.5 leading-relaxed text-slate-300">{alloc.reason}</p>

                  {alloc.decision_note && (
                    <p className="mt-1.5 text-[11px] text-slate-400">
                      Note: <span className="text-slate-200">{alloc.decision_note}</span>
                    </p>
                  )}

                  {isPending && (
                    <div className="mt-3 space-y-2.5 border-t border-slate-800 pt-3">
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
                          className="h-4 w-4 accent-emerald-500"
                        />
                        <span className="font-medium">
                          Confirm road or boat access route is physically passable
                        </span>
                      </label>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          placeholder="Operator dispatch note (optional)"
                          value={decisionNotes[alloc.id] ?? ""}
                          onChange={(e) =>
                            setDecisionNotes((prev) => ({
                              ...prev,
                              [alloc.id]: e.target.value,
                            }))
                          }
                          className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100"
                        />
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleApprove(alloc.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3.5 py-1.5 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                        >
                          <ShieldCheckIcon className="h-3.5 w-3.5" />
                          Approve Dispatch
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
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-emerald-500/20 pt-2.5">
                      <span className="inline-flex items-center gap-1.5 text-[11px] text-emerald-300">
                        <CheckCircleIcon className="h-3.5 w-3.5" />
                        Deployed · Access verified
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleComplete(alloc.id)}
                        className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
                      >
                        Complete Mission &amp; Release Team
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Right 5 Cols: Rescue Fleet Roster + Add Team */}
      <section className="space-y-5 lg:col-span-5">
        <div className="rounded-2xl border border-slate-800/90 bg-[#0d1422] p-5 shadow-2xl">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <UsersIcon className="h-4 w-4 text-sky-400" />
              <h3 className="text-sm font-semibold text-white">
                Rescue Fleet ({readyCount}/{resources.length} Ready)
              </h3>
            </div>

            <div className="flex gap-1 rounded-lg border border-slate-800 bg-slate-950 p-0.5 text-[11px]">
              {(["all", "available", "assigned"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setTeamFilter(tab)}
                  className={`rounded-md px-2 py-1 capitalize transition ${
                    teamFilter === tab
                      ? "bg-slate-800 font-semibold text-white"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-3 space-y-2">
            {filteredTeams.map((team) => (
              <div
                key={team.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800/90 bg-slate-900/60 p-3 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-white">{team.name}</span>
                    <span className="text-[11px] text-slate-400">({team.team_type})</span>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {team.capabilities.map((cap) => (
                      <span
                        key={cap}
                        className="rounded border border-slate-700/80 bg-slate-950/70 px-1.5 py-0.5 text-[10px] text-slate-300"
                      >
                        {cap}
                      </span>
                    ))}
                  </div>
                  <p className="mt-1 font-mono text-[10px] tabular-nums text-slate-500">
                    {team.latitude.toFixed(4)}, {team.longitude.toFixed(4)}
                  </p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                    team.is_available
                      ? "bg-emerald-500/20 text-emerald-300"
                      : "bg-amber-500/20 text-amber-200"
                  }`}
                >
                  {team.status}
                </span>
              </div>
            ))}
          </div>
        </div>

        <form
          onSubmit={(e) => void handleAddTeam(e)}
          className="space-y-3 rounded-2xl border border-slate-800/90 bg-[#0d1422] p-5 text-xs shadow-2xl"
        >
          <h4 className="font-semibold text-white">Register Synthetic Team</h4>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <input
              type="text"
              required
              placeholder="Team name (e.g. Chalai Boat Unit 1)"
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 focus:border-sky-500 focus:outline-none"
            />
            <input
              type="text"
              required
              placeholder="Type (e.g. boat_rescue)"
              value={teamType}
              onChange={(e) => setTeamType(e.target.value)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 focus:border-sky-500 focus:outline-none"
            />
          </div>
          <div className="grid gap-2.5 sm:grid-cols-3">
            <input
              type="text"
              required
              placeholder="Capabilities (comma separated)"
              value={capabilities}
              onChange={(e) => setCapabilities(e.target.value)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 focus:border-sky-500 focus:outline-none"
            />
            <input
              type="number"
              step="any"
              required
              aria-label="Team latitude"
              value={teamLat}
              onChange={(e) => setTeamLat(e.target.value)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-slate-100 focus:border-sky-500 focus:outline-none"
            />
            <input
              type="number"
              step="any"
              required
              aria-label="Team longitude"
              value={teamLon}
              onChange={(e) => setTeamLon(e.target.value)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-slate-100 focus:border-sky-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 font-semibold text-white hover:bg-slate-700 disabled:opacity-50"
          >
            Add Team to Roster
          </button>
        </form>
      </section>
    </div>
  );
}
