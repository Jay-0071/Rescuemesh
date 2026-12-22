import { useCallback, useEffect, useState } from "react";
import { fetchHealth, type HealthStatus } from "./api/health";

type LoadState =
  | { kind: "loading" }
  | { kind: "loaded"; httpStatus: number; data: HealthStatus; checkedAt: string }
  | { kind: "error"; message: string; checkedAt: string };

export default function App() {
  const [state, setState] = useState<LoadState>({ kind: "loading" });

  const loadHealth = useCallback(async (signal?: AbortSignal) => {
    setState({ kind: "loading" });
    try {
      const result = await fetchHealth(signal);
      setState({
        kind: "loaded",
        httpStatus: result.httpStatus,
        data: result.data,
        checkedAt: new Date().toLocaleTimeString(),
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      const message =
        err instanceof Error ? err.message : "Unable to reach backend /health endpoint.";
      setState({
        kind: "error",
        message,
        checkedAt: new Date().toLocaleTimeString(),
      });
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadHealth(controller.signal);
    return () => controller.abort();
  }, [loadHealth]);

  const isHealthy = state.kind === "loaded" && state.httpStatus === 200 && state.data.status === "ok";

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <div className="border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-center text-xs font-medium text-amber-200">
        Prototype notice: RESCUEMESH is a decision-support demo using synthetic data, not an emergency service.
      </div>

      <main className="mx-auto max-w-3xl px-6 py-12">
        <header className="mb-8">
          <div className="inline-flex items-center gap-2 rounded-full border border-slate-800 bg-slate-900 px-3 py-1 text-xs font-medium text-slate-300">
            Phase 0 Setup
          </div>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-white">RESCUEMESH</h1>
          <p className="mt-2 text-sm text-slate-400">
            Trust-aware disaster report triage prototype: turning emergency reports into explainable rescue intelligence.
          </p>
        </header>

        <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-6 shadow-lg">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-white">System Health (/health)</h2>
              <p className="mt-1 text-xs text-slate-400">
                Live connectivity status across the FastAPI backend and PostgreSQL/PostGIS database.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadHealth()}
              disabled={state.kind === "loading"}
              className="rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-100 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {state.kind === "loading" ? "Checking..." : "Refresh"}
            </button>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-4">
              <p className="text-xs uppercase tracking-wider text-slate-400">API Status</p>
              <p
                className={`mt-2 text-lg font-semibold ${
                  state.kind === "loading"
                    ? "text-slate-300"
                    : isHealthy
                      ? "text-emerald-400"
                      : state.kind === "loaded"
                        ? "text-amber-400"
                        : "text-rose-400"
                }`}
              >
                {state.kind === "loading"
                  ? "Checking..."
                  : state.kind === "loaded"
                    ? `${state.data.status.toUpperCase()} (${state.httpStatus})`
                    : "UNREACHABLE"}
              </p>
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-4">
              <p className="text-xs uppercase tracking-wider text-slate-400">Database</p>
              <p
                className={`mt-2 text-lg font-semibold ${
                  state.kind === "loaded" && state.data.database === "ok"
                    ? "text-emerald-400"
                    : state.kind === "loading"
                      ? "text-slate-300"
                      : "text-rose-400"
                }`}
              >
                {state.kind === "loading"
                  ? "Checking..."
                  : state.kind === "loaded"
                    ? state.data.database.toUpperCase()
                    : "UNKNOWN"}
              </p>
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-4">
              <p className="text-xs uppercase tracking-wider text-slate-400">PostGIS</p>
              <p className="mt-2 truncate text-sm font-medium text-slate-200">
                {state.kind === "loading"
                  ? "Checking..."
                  : state.kind === "loaded" && state.data.postgis_version
                    ? state.data.postgis_version
                    : "Not available"}
              </p>
            </div>
          </div>

          {state.kind === "error" && (
            <div className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
              Failed to reach backend: {state.message}. Make sure FastAPI is running on port 8000.
            </div>
          )}

          {state.kind !== "loading" && (
            <p className="mt-4 text-xs text-slate-500">Last checked at {state.checkedAt}</p>
          )}
        </section>

        <section className="mt-6 rounded-xl border border-slate-800 bg-slate-900/40 p-5">
          <h3 className="text-sm font-semibold text-slate-200">Stack Baseline Ready</h3>
          <ul className="mt-3 space-y-1.5 text-xs text-slate-400">
            <li>• Frontend: React + TypeScript + Vite + Tailwind CSS + Leaflet</li>
            <li>• Backend: Python + FastAPI + Pydantic v2 + SQLAlchemy + Alembic</li>
            <li>• Database: PostgreSQL + PostGIS (Docker Compose)</li>
          </ul>
        </section>
      </main>
    </div>
  );
}
