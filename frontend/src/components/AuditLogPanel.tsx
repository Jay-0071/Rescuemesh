import type { AuditLogEntry } from "../api/allocations";

interface AuditLogPanelProps {
  authToken: string | null;
  logs: AuditLogEntry[];
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
}

export function AuditLogPanel({
  authToken,
  logs,
  loading,
  error,
  onRefresh,
}: AuditLogPanelProps) {
  if (!authToken) {
    return (
      <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-6 text-center text-xs text-slate-300 shadow-lg">
        Sign in as an operator in the header to view the audit log.
      </section>
    );
  }

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-4 shadow-lg">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-white">Audit Log ({logs.length})</h2>
          <p className="text-xs text-slate-400">Chronological record of operator actions and approvals.</p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-slate-700 disabled:opacity-50"
        >
          {loading ? "Loading..." : "Refresh"}
        </button>
      </div>

      {error && (
        <div className="mb-3 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {!loading && logs.length === 0 && !error && (
        <p className="text-xs text-slate-400">No audit entries recorded yet.</p>
      )}

      <ul className="space-y-2">
        {logs.map((entry) => (
          <li
            key={entry.id}
            className="rounded border border-slate-800 bg-slate-950/70 p-2.5 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-sky-300">
                  {entry.action}
                </span>
                <span className="ml-2 font-medium text-slate-200">{entry.actor_username}</span>
                <span className="ml-2 text-slate-400">
                  {entry.entity_type} ({entry.entity_id.slice(0, 8)}…)
                </span>
              </div>
              <span className="text-[11px] text-slate-500">
                {new Date(entry.created_at).toLocaleString()}
              </span>
            </div>
            {Object.keys(entry.details).length > 0 && (
              <p className="mt-1 font-mono text-[11px] text-slate-400">
                {JSON.stringify(entry.details)}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
