import { useCallback, useEffect, useMemo, useState } from "react";
import { fetchHealth, type HealthStatus } from "./api/health";
import { fetchIncidents, type Incident } from "./api/incidents";
import {
  fetchManualQueue,
  fetchReports,
  type Report,
  type SubmitReportResult,
} from "./api/reports";
import { IncidentList } from "./components/IncidentList";
import { ManualQueue } from "./components/ManualQueue";
import { ReportForm } from "./components/ReportForm";
import { ReportList } from "./components/ReportList";
import { ReportMap } from "./components/ReportMap";

type HealthLoadState =
  | { kind: "loading" }
  | { kind: "loaded"; httpStatus: number; data: HealthStatus }
  | { kind: "error" };

type ActiveTab = "incidents" | "reports" | "queue";

export default function App() {
  const [healthState, setHealthState] = useState<HealthLoadState>({ kind: "loading" });
  const [reports, setReports] = useState<Report[]>([]);
  const [reportsLoading, setReportsLoading] = useState(true);
  const [reportsError, setReportsError] = useState<string | null>(null);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [incidentsLoading, setIncidentsLoading] = useState(true);
  const [incidentsError, setIncidentsError] = useState<string | null>(null);
  const [manualQueue, setManualQueue] = useState<Report[]>([]);
  const [queueLoading, setQueueLoading] = useState(true);
  const [queueError, setQueueError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>("incidents");
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [latitude, setLatitude] = useState("8.5241");
  const [longitude, setLongitude] = useState("76.9366");

  const loadHealth = useCallback(async (signal?: AbortSignal) => {
    setHealthState({ kind: "loading" });
    try {
      const result = await fetchHealth(signal);
      setHealthState({
        kind: "loaded",
        httpStatus: result.httpStatus,
        data: result.data,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      setHealthState({ kind: "error" });
    }
  }, []);

  const loadReports = useCallback(async (signal?: AbortSignal) => {
    setReportsLoading(true);
    setReportsError(null);
    try {
      const data = await fetchReports(signal);
      setReports(data);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      setReportsError(err instanceof Error ? err.message : "Failed to load reports.");
    } finally {
      setReportsLoading(false);
    }
  }, []);

  const loadIncidents = useCallback(async (signal?: AbortSignal) => {
    setIncidentsLoading(true);
    setIncidentsError(null);
    try {
      const data = await fetchIncidents(signal);
      setIncidents(data);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      setIncidentsError(err instanceof Error ? err.message : "Failed to load incidents.");
    } finally {
      setIncidentsLoading(false);
    }
  }, []);

  const loadManualQueue = useCallback(async (signal?: AbortSignal) => {
    setQueueLoading(true);
    setQueueError(null);
    try {
      const data = await fetchManualQueue(signal);
      setManualQueue(data);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      setQueueError(err instanceof Error ? err.message : "Failed to load manual queue.");
    } finally {
      setQueueLoading(false);
    }
  }, []);

  const reloadAll = useCallback(() => {
    void loadReports();
    void loadIncidents();
    void loadManualQueue();
  }, [loadIncidents, loadManualQueue, loadReports]);

  useEffect(() => {
    const controller = new AbortController();
    void loadHealth(controller.signal);
    void loadReports(controller.signal);
    void loadIncidents(controller.signal);
    void loadManualQueue(controller.signal);
    return () => controller.abort();
  }, [loadHealth, loadIncidents, loadManualQueue, loadReports]);

  const draftLocation = useMemo(() => {
    const lat = Number(latitude);
    const lon = Number(longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      return null;
    }
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      return null;
    }
    return { latitude: lat, longitude: lon };
  }, [latitude, longitude]);

  function handleSubmitted(result: SubmitReportResult) {
    setSelectedReportId(result.report.id);
    reloadAll();
  }

  const isHealthy =
    healthState.kind === "loaded" &&
    healthState.httpStatus === 200 &&
    healthState.data.status === "ok";

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <div className="border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-center text-xs font-medium text-amber-200">
        Prototype notice: RESCUEMESH is a decision-support demo using synthetic data, not an emergency service.
      </div>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white">RESCUEMESH</h1>
            <p className="mt-1 text-xs text-slate-400">
              Phase 5: Disaster report intake, claim extraction queue, grouping, and scoring
            </p>
          </div>

          <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs">
            <span
              className={`h-2 w-2 rounded-full ${
                healthState.kind === "loading"
                  ? "bg-slate-400"
                  : isHealthy
                    ? "bg-emerald-400"
                    : "bg-rose-400"
              }`}
            />
            <span className="text-slate-300">
              {healthState.kind === "loading"
                ? "Checking /health..."
                : isHealthy
                  ? "API & PostGIS OK"
                  : healthState.kind === "loaded"
                    ? `API ${healthState.data.status} (DB ${healthState.data.database})`
                    : "API unreachable"}
            </span>
            <button
              type="button"
              onClick={() => void loadHealth()}
              className="ml-1 text-sky-400 hover:underline"
            >
              Check
            </button>
          </div>
        </header>

        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <ReportForm
              latitude={latitude}
              longitude={longitude}
              onLocationChange={(lat, lon) => {
                setLatitude(lat);
                setLongitude(lon);
              }}
              onSubmitted={handleSubmitted}
            />
          </div>

          <div className="space-y-6 lg:col-span-7">
            <ReportMap
              reports={reports}
              draftLocation={draftLocation}
              selectedReportId={selectedReportId}
              onPickLocation={(lat, lon) => {
                setLatitude(String(lat));
                setLongitude(String(lon));
              }}
              onSelectReport={setSelectedReportId}
            />

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveTab("incidents")}
                className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                  activeTab === "incidents"
                    ? "bg-sky-600 text-white"
                    : "border border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800"
                }`}
              >
                Grouped Incidents ({incidents.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("reports")}
                className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                  activeTab === "reports"
                    ? "bg-sky-600 text-white"
                    : "border border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800"
                }`}
              >
                All Reports ({reports.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("queue")}
                className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                  activeTab === "queue"
                    ? "bg-amber-600 text-white"
                    : "border border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800"
                }`}
              >
                Manual Queue ({manualQueue.length})
              </button>
            </div>

            {activeTab === "incidents" ? (
              <IncidentList
                incidents={incidents}
                loading={incidentsLoading}
                error={incidentsError}
                onSelectReport={setSelectedReportId}
                onRefresh={() => void loadIncidents()}
                onMutated={reloadAll}
              />
            ) : activeTab === "reports" ? (
              <ReportList
                reports={reports}
                selectedReportId={selectedReportId}
                loading={reportsLoading}
                error={reportsError}
                onSelectReport={setSelectedReportId}
                onRefresh={() => void loadReports()}
              />
            ) : (
              <ManualQueue
                reports={manualQueue}
                loading={queueLoading}
                error={queueError}
                onRefresh={() => void loadManualQueue()}
                onClaimSaved={reloadAll}
              />
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
