import type { Report } from "../api/reports";

interface ReportListProps {
  reports: Report[];
  selectedReportId: string | null;
  loading: boolean;
  error: string | null;
  onSelectReport: (id: string) => void;
  onRefresh: () => void;
}

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return date.toLocaleString();
}

export function ReportList({
  reports,
  selectedReportId,
  loading,
  error,
  onSelectReport,
  onRefresh,
}: ReportListProps) {
  const lifeDangerCount = reports.filter((r) => r.life_danger).length;

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-4 shadow-lg">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-white">
            Incoming Reports ({reports.length})
          </h2>
          <p className="text-xs text-slate-400">
            Life-danger reports rank first. All reports start unverified.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="rounded-full border border-rose-500/40 bg-rose-500/15 px-2.5 py-0.5 text-xs font-semibold text-rose-200">
            {lifeDangerCount} life danger
          </span>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-100 transition hover:bg-slate-700 disabled:opacity-50"
          >
            {loading ? "Loading..." : "Refresh"}
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-3 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {!loading && reports.length === 0 && !error && (
        <div className="rounded-lg border border-dashed border-slate-800 bg-slate-950/50 p-6 text-center text-xs text-slate-400">
          No reports yet. Submit a synthetic report using the form to see it on the map and list.
        </div>
      )}

      <ul className="space-y-2.5">
        {reports.map((report) => {
          const isSelected = report.id === selectedReportId;
          return (
            <li key={report.id}>
              <button
                type="button"
                onClick={() => onSelectReport(report.id)}
                className={`w-full rounded-lg border p-3.5 text-left transition ${
                  report.life_danger
                    ? isSelected
                      ? "border-rose-400 bg-rose-950/50 ring-1 ring-rose-400/50"
                      : "border-rose-500/60 bg-rose-950/30 hover:border-rose-400"
                    : isSelected
                      ? "border-sky-400 bg-slate-800/80 ring-1 ring-sky-400/40"
                      : "border-slate-800 bg-slate-950/70 hover:border-slate-700"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {report.life_danger && (
                      <span className="rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-bold tracking-wide text-white">
                        LIFE DANGER
                      </span>
                    )}
                    <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-200">
                      Unverified
                    </span>
                    <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-200">
                      {report.type}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                        report.extraction_status === "extracted"
                          ? "border border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
                          : report.extraction_status === "manual_entered"
                            ? "border border-sky-500/40 bg-sky-500/10 text-sky-200"
                            : "border border-slate-700 bg-slate-900 text-slate-300"
                      }`}
                    >
                      {report.extraction_status === "extracted"
                        ? "LLM extracted"
                        : report.extraction_status === "manual_entered"
                          ? "Manual claim"
                          : "Needs manual entry"}
                    </span>
                  </div>
                  <span className="text-xs text-slate-400">
                    {report.people_affected} affected
                  </span>
                </div>

                <p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-100">
                  {report.description}
                </p>

                {report.claims && report.claims.length > 0 && (
                  <p className="mt-1.5 rounded border border-slate-800 bg-slate-900/60 px-2.5 py-1.5 text-xs text-slate-300">
                    <span className="font-semibold text-sky-300">Claim ({report.claims[0].source}):</span>{" "}
                    {report.claims[0].summary}
                  </p>
                )}

                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[11px] text-slate-400">
                  <span>
                    {report.latitude.toFixed(5)}, {report.longitude.toFixed(5)}
                  </span>
                  <span>Captured: {formatTime(report.captured_at)}</span>
                  <span>Received: {formatTime(report.received_at)}</span>
                </div>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
