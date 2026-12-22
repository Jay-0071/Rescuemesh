import { useCallback, useEffect, useMemo, useState } from "react";
import {
  type Assignment,
  type AuditLogEntry,
  type ResourceTeam,
  fetchAllocations,
  fetchAuditLogs,
  fetchResources,
} from "./api/allocations";
import {
  type AuthUser,
  fetchCurrentUser,
  loadStoredToken,
  saveStoredToken,
} from "./api/auth";
import { fetchHealth, type HealthStatus } from "./api/health";
import { fetchIncidents, type Incident } from "./api/incidents";
import {
  fetchManualQueue,
  fetchReports,
  type Report,
  type SubmitReportResult,
} from "./api/reports";
import { AuditLogPanel } from "./components/AuditLogPanel";
import { IncidentList } from "./components/IncidentList";
import { ManualQueue } from "./components/ManualQueue";
import { OperatorBar } from "./components/OperatorBar";
import { ReportForm } from "./components/ReportForm";
import { ReportList } from "./components/ReportList";
import { ReportMap } from "./components/ReportMap";
import { TeamsAndDispatch } from "./components/TeamsAndDispatch";
import {
  type QueuedReportRecord,
  clearSyncedRecords,
  flushOfflineQueue,
  listQueuedReports,
} from "./offline/reportQueue";

type HealthLoadState =
  | { kind: "loading" }
  | { kind: "loaded"; httpStatus: number; data: HealthStatus }
  | { kind: "error" };

type ActiveTab = "incidents" | "reports" | "queue" | "dispatch" | "audit";

export default function App() {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [authToken, setAuthToken] = useState<string | null>(() => loadStoredToken());
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);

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

  const [resources, setResources] = useState<ResourceTeam[]>([]);
  const [allocations, setAllocations] = useState<Assignment[]>([]);
  const [dispatchLoading, setDispatchLoading] = useState(false);
  const [dispatchError, setDispatchError] = useState<string | null>(null);

  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);

  const [offlineQueue, setOfflineQueue] = useState<QueuedReportRecord[]>([]);
  const [syncingQueue, setSyncingQueue] = useState(false);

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

  const loadReports = useCallback(
    async (signal?: AbortSignal, tokenOverride?: string | null) => {
      setReportsLoading(true);
      setReportsError(null);
      try {
        const token = tokenOverride === undefined ? authToken : tokenOverride;
        const data = await fetchReports(signal, token);
        setReports(data);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setReportsError(err instanceof Error ? err.message : "Failed to load reports.");
      } finally {
        setReportsLoading(false);
      }
    },
    [authToken]
  );

  const loadIncidents = useCallback(
    async (signal?: AbortSignal, tokenOverride?: string | null) => {
      setIncidentsLoading(true);
      setIncidentsError(null);
      try {
        const token = tokenOverride === undefined ? authToken : tokenOverride;
        const data = await fetchIncidents(signal, token);
        setIncidents(data);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setIncidentsError(err instanceof Error ? err.message : "Failed to load incidents.");
      } finally {
        setIncidentsLoading(false);
      }
    },
    [authToken]
  );

  const loadManualQueue = useCallback(
    async (signal?: AbortSignal, tokenOverride?: string | null) => {
      const token = tokenOverride === undefined ? authToken : tokenOverride;
      if (!token) {
        setManualQueue([]);
        setQueueLoading(false);
        setQueueError(null);
        return;
      }
      setQueueLoading(true);
      setQueueError(null);
      try {
        const data = await fetchManualQueue(signal, token);
        setManualQueue(data);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setQueueError(err instanceof Error ? err.message : "Failed to load manual queue.");
      } finally {
        setQueueLoading(false);
      }
    },
    [authToken]
  );

  const loadOperatorData = useCallback(
    async (token: string | null, signal?: AbortSignal) => {
      if (!token) {
        setResources([]);
        setAllocations([]);
        setAuditLogs([]);
        return;
      }
      setDispatchLoading(true);
      setDispatchError(null);
      setAuditLoading(true);
      setAuditError(null);
      try {
        const [teams, allocs, logs] = await Promise.all([
          fetchResources(token, signal),
          fetchAllocations(token, signal),
          fetchAuditLogs(token, signal),
        ]);
        setResources(teams);
        setAllocations(allocs);
        setAuditLogs(logs);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        const msg = err instanceof Error ? err.message : "Failed to load operator workspace.";
        setDispatchError(msg);
        setAuditError(msg);
      } finally {
        setDispatchLoading(false);
        setAuditLoading(false);
      }
    },
    []
  );

  const refreshOfflineQueue = useCallback(async () => {
    try {
      const items = await listQueuedReports();
      setOfflineQueue(items);
    } catch {
      // Ignore IndexedDB unavailability in restricted contexts
    }
  }, []);

  const reloadAll = useCallback(() => {
    void loadReports();
    void loadIncidents();
    void loadManualQueue();
    void loadOperatorData(authToken);
    void refreshOfflineQueue();
  }, [authToken, loadIncidents, loadManualQueue, loadOperatorData, loadReports, refreshOfflineQueue]);

  const runOfflineSync = useCallback(async () => {
    setSyncingQueue(true);
    try {
      const res = await flushOfflineQueue(() => {
        void refreshOfflineQueue();
      });
      await refreshOfflineQueue();
      if (res.syncedCount > 0) {
        void loadReports();
        void loadIncidents();
        void loadManualQueue();
      }
    } finally {
      setSyncingQueue(false);
    }
  }, [loadIncidents, loadManualQueue, loadReports, refreshOfflineQueue]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void loadHealth();
      void runOfflineSync();
    };
    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [loadHealth, runOfflineSync]);

  useEffect(() => {
    const controller = new AbortController();
    void loadHealth(controller.signal);
    void loadReports(controller.signal);
    void loadIncidents(controller.signal);
    void loadManualQueue(controller.signal);
    void refreshOfflineQueue();
    if (navigator.onLine) {
      void runOfflineSync();
    }
    return () => controller.abort();
  }, [loadHealth, loadIncidents, loadManualQueue, loadReports, refreshOfflineQueue, runOfflineSync]);

  useEffect(() => {
    if (!authToken) {
      setAuthUser(null);
      setResources([]);
      setAllocations([]);
      setAuditLogs([]);
      setManualQueue([]);
      void loadReports(undefined, null);
      void loadIncidents(undefined, null);
      return;
    }
    const controller = new AbortController();
    void fetchCurrentUser(authToken, controller.signal)
      .then((user) => {
        setAuthUser(user);
        void loadReports(controller.signal, authToken);
        void loadIncidents(controller.signal, authToken);
        void loadManualQueue(controller.signal, authToken);
        return loadOperatorData(authToken, controller.signal);
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        saveStoredToken(null);
        setAuthToken(null);
        setAuthUser(null);
      });
    return () => controller.abort();
  }, [authToken, loadIncidents, loadManualQueue, loadOperatorData, loadReports]);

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

  const pendingOfflineCount = offlineQueue.filter((i) => i.status === "saved_on_phone").length;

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
              {authUser
                ? "Operator view: exact coordinates & full triage details"
                : "Public view: approximate ~1.1 km grid locations, identities hidden"}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs">
              <span
                className={`h-2 w-2 rounded-full ${
                  !isOnline
                    ? "bg-amber-400"
                    : healthState.kind === "loading"
                      ? "bg-slate-400"
                      : isHealthy
                        ? "bg-emerald-400"
                        : "bg-rose-400"
                }`}
              />
              <span className="text-slate-300">
                {!isOnline
                  ? `Offline (${pendingOfflineCount} saved on phone)`
                  : healthState.kind === "loading"
                    ? "Checking /health..."
                    : isHealthy
                      ? "API & PostGIS OK"
                      : healthState.kind === "loaded"
                        ? `API ${healthState.data.status} (DB ${healthState.data.database})`
                        : "API unreachable"}
              </span>
              {isOnline && (
                <button
                  type="button"
                  onClick={() => void loadHealth()}
                  className="ml-1 text-sky-400 hover:underline"
                >
                  Check
                </button>
              )}
            </div>

            <OperatorBar
              user={authUser}
              onLoggedIn={(token, user) => {
                saveStoredToken(token);
                setAuthToken(token);
                setAuthUser(user);
              }}
              onLogout={() => {
                saveStoredToken(null);
                setAuthToken(null);
                setAuthUser(null);
              }}
            />
          </div>
        </header>

        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <ReportForm
              latitude={latitude}
              longitude={longitude}
              isOnline={isOnline}
              queuedReports={offlineQueue}
              syncingQueue={syncingQueue}
              onLocationChange={(lat, lon) => {
                setLatitude(lat);
                setLongitude(lon);
              }}
              onSubmitted={handleSubmitted}
              onQueuedOffline={() => void refreshOfflineQueue()}
              onSyncNow={() => void runOfflineSync()}
              onClearSynced={() => {
                void clearSyncedRecords().then(() => refreshOfflineQueue());
              }}
            />
          </div>

          <div className="space-y-6 lg:col-span-7">
            <ReportMap
              reports={reports}
              draftLocation={draftLocation}
              selectedReportId={selectedReportId}
              isOnline={isOnline}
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
                className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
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
                className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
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
                className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
                  activeTab === "queue"
                    ? "bg-amber-600 text-white"
                    : "border border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800"
                }`}
              >
                Manual Queue ({manualQueue.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("dispatch")}
                className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
                  activeTab === "dispatch"
                    ? "bg-emerald-600 text-white"
                    : "border border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800"
                }`}
              >
                Teams & Dispatch ({allocations.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("audit")}
                className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
                  activeTab === "audit"
                    ? "bg-indigo-600 text-white"
                    : "border border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800"
                }`}
              >
                Audit Log ({auditLogs.length})
              </button>
            </div>

            {activeTab === "incidents" ? (
              <IncidentList
                incidents={incidents}
                loading={incidentsLoading}
                error={incidentsError}
                authToken={authToken}
                onSelectReport={setSelectedReportId}
                onRefresh={() => void loadIncidents()}
                onMutated={reloadAll}
              />
            ) : activeTab === "reports" ? (
              <ReportList
                reports={reports}
                selectedReportId={selectedReportId}
                authToken={authToken}
                loading={reportsLoading}
                error={reportsError}
                onSelectReport={setSelectedReportId}
                onRefresh={() => void loadReports()}
                onMutated={reloadAll}
              />
            ) : activeTab === "queue" ? (
              authToken ? (
                <ManualQueue
                  reports={manualQueue}
                  loading={queueLoading}
                  error={queueError}
                  authToken={authToken}
                  onRefresh={() => void loadManualQueue()}
                  onClaimSaved={reloadAll}
                />
              ) : (
                <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-6 text-center text-xs text-slate-300 shadow-lg">
                  Sign in as an operator in the header to inspect queued reports and enter manual claims.
                </section>
              )
            ) : activeTab === "dispatch" ? (
              <TeamsAndDispatch
                authToken={authToken}
                incidents={incidents}
                resources={resources}
                allocations={allocations}
                loading={dispatchLoading}
                error={dispatchError}
                onRefresh={() => void loadOperatorData(authToken)}
                onMutated={reloadAll}
              />
            ) : (
              <AuditLogPanel
                authToken={authToken}
                logs={auditLogs}
                loading={auditLoading}
                error={auditError}
                onRefresh={() => void loadOperatorData(authToken)}
              />
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
