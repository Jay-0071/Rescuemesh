import type { AuditLogEntry } from "../api/allocations";
import { ClipboardListIcon, LockIcon, RefreshIcon } from "./Icons";

interface AuditLogPanelProps {
  authToken: string | null;
  logs: AuditLogEntry[];
  loading: boolean;
  error: string | null;
  onOpenLogin: () => void;
  onRefresh: () => void;
}

const ACTION_BADGE_MAP: Record<string, string> = {
  allocation_approved: "bg-emerald-500/20 text-emerald-300 border-emerald-500/30",
  allocation_completed: "bg-sky-500/20 text-sky-300 border-sky-500/30",
  allocation_rejected: "bg-rose-500/20 text-rose-300 border-rose-500/30",
  incident_merged: "bg-indigo-500/20 text-indigo-300 border-indigo-500/30",
  incident_split: "bg-amber-500/20 text-amber-200 border-amber-500/30",
  incident_status_updated: "bg-cyan-500/20 text-cyan-200 border-cyan-500/30",
};

export function AuditLogPanel({
  authToken,
  logs,
  loading,
  error,
  onOpenLogin,
  onRefresh,
}: AuditLogPanelProps) {
  if (!authToken) {
    return (
      <section className="rounded-2xl border border-slate-800 bg-[#0d1422] p-8 text-center shadow-2xl">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-indigo-500/30 bg-indigo-500/10 text-indigo-300">
          <LockIcon className="h-5 w-5" />
        </div>
        <h2 className="mt-3 text-sm font-semibold text-white">Immutable Audit Log</h2>
        <p className="mt-1 text-xs text-slate-400">
          Sign in as an operator to review who merged, verified, approved, or updated records.
        </p>
        <button
          type="button"
          onClick={onOpenLogin}
          className="mt-4 rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-500"
        >
          Operator Sign-In
        </button>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-slate-800/90 bg-[#0d1422] p-5 shadow-2xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <ClipboardListIcon className="h-4 w-4 text-indigo-400" />
            <h2 className="text-sm font-semibold text-white">Audit Trail ({logs.length})</h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-400">
            Chronological accountability log for every human operator decision.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
        >
          <RefreshIcon className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="mb-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {!loading && logs.length === 0 && !error && (
        <p className="rounded-xl border border-dashed border-slate-800 p-6 text-center text-xs text-slate-400">
          No audit entries recorded yet.
        </p>
      )}

      <ul className="space-y-2.5">
        {logs.map((entry) => {
          const badgeClass =
            ACTION_BADGE_MAP[entry.action] ?? "bg-slate-800 text-sky-300 border-slate-700";
          return (
            <li
              key={entry.id}
              className="rounded-xl border border-slate-800/90 bg-slate-900/50 p-3 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold ${badgeClass}`}
                  >
                    {entry.action}
                  </span>
                  <span className="font-semibold text-slate-100">@{entry.actor_username}</span>
                  <span className="text-slate-400">
                    on {entry.entity_type}{" "}
                    <span className="font-mono text-[11px] text-slate-500">
                      {entry.entity_id.slice(0, 8)}…
                    </span>
                  </span>
                </div>
                <span className="text-[11px] text-slate-500">
                  {new Date(entry.created_at).toLocaleString()}
                </span>
              </div>
              {Object.keys(entry.details).length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {Object.entries(entry.details).map(([k, v]) => (
                    <span
                      key={k}
                      className="rounded bg-slate-950/80 px-2 py-0.5 font-mono text-[10px] text-slate-300"
                    >
                      {k}: {typeof v === "string" ? v : JSON.stringify(v)}
                    </span>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
