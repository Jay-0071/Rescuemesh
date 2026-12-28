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
import {
  ClipboardListIcon,
  EyeOffIcon,
  LockIcon,
  MapPinIcon,
  PlusCircleIcon,
  RadarLogoIcon,
  ShieldCheckIcon,
  TruckDispatchIcon,
  UnlockIcon,
  WifiIcon,
  WifiOffIcon,
} from "./components/Icons";
import { IncidentInspector } from "./components/IncidentInspector";
import { ManualQueue } from "./components/ManualQueue";
import { OperatorLoginModal } from "./components/Modals";
import { ReportForm } from "./components/ReportForm";
import { ReportMap } from "./components/ReportMap";
import { TeamsAndDispatch } from "./components/TeamsAndDispatch";
import { ToastHost, type ToastItem } from "./components/ToastHost";
import { TriageSidebar } from "./components/TriageSidebar";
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

type WorkspaceView = "operations" | "submit" | "dispatch" | "governance";
type MobileOpsPane = "map" | "queue" | "inspector";

export default function App() {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [authToken, setAuthToken] = useState<string | null>(() => loadStoredToken());
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [loginModalOpen, setLoginModalOpen] = useState(false);

  const [healthState, setHealthState] = useState<HealthLoadState>({ kind: "loading" });
  const [reports, setReports] = useState<Report[]>([]);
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

  const [workspace, setWorkspace] = useState<WorkspaceView>("operations");
  const [mobilePane, setMobilePane] = useState<MobileOpsPane>("map");
  const [selectedIncidentId, setSelectedIncidentId] = useState<string | null>(null);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [pickingLocation, setPickingLocation] = useState(false);
  const [latitude, setLatitude] = useState("8.5241");
  const [longitude, setLongitude] = useState("76.9366");

  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const pushToast = useCallback((toast: Omit<ToastItem, "id">) => {
    const id = `${Date.now()}-${Math.random().toString(16).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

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
      try {
        const token = tokenOverride === undefined ? authToken : tokenOverride;
        const data = await fetchReports(signal, token);
        setReports(data);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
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
      // Ignore IndexedDB unavailability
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
        pushToast({
          tone: "success",
          title: `Synced ${res.syncedCount} offline report(s)`,
          detail: "Preserved original capture timestamps.",
        });
        void loadReports();
        void loadIncidents();
        void loadManualQueue();
      }
    } finally {
      setSyncingQueue(false);
    }
  }, [loadIncidents, loadManualQueue, loadReports, pushToast, refreshOfflineQueue]);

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
    return { latitude: lat, longitude: lon };
  }, [latitude, longitude]);

  const selectedIncident = useMemo(
    () => incidents.find((inc) => inc.id === selectedIncidentId) ?? null,
    [incidents, selectedIncidentId]
  );

  function handleMapPick(lat: number, lon: number) {
    setLatitude(String(lat));
    setLongitude(String(lon));
    if (pickingLocation) {
      setPickingLocation(false);
      setWorkspace("submit");
      pushToast({
        tone: "info",
        title: "Pinned report coordinates from map",
        detail: `${lat.toFixed(5)}, ${lon.toFixed(5)} filled in Submit Report form.`,
      });
    }
  }

  function handleReportSubmitted(result: SubmitReportResult) {
    setSelectedReportId(result.report.id);
    if (result.report.incident_id) {
      setSelectedIncidentId(result.report.incident_id);
    }
    setWorkspace("operations");
    reloadAll();
  }

  function handleLoggedIn(token: string, user: AuthUser) {
    saveStoredToken(token);
    setAuthToken(token);
    setAuthUser(user);
    pushToast({
      tone: "success",
      title: `Signed in as ${user.full_name}`,
      detail: `Role: ${user.role.toUpperCase()} — exact locations and dispatch unlocked.`,
    });
  }

  function handleLogout() {
    saveStoredToken(null);
    setAuthToken(null);
    setAuthUser(null);
    pushToast({ tone: "info", title: "Signed out · Public privacy mode active" });
  }

  const tier1OpenCount = useMemo(
    () => incidents.filter((i) => i.tier === 1 && i.status !== "resolved").length,
    [incidents]
  );
  const flaggedCount = useMemo(
    () => reports.filter((r) => r.review_status === "flagged_spam").length,
    [reports]
  );
  const pendingOfflineCount = offlineQueue.filter((item) => item.status !== "received_by_server").length;
  const availableTeamsCount = resources.filter((r) => r.is_available).length;
  const dbOk = healthState.kind === "loaded" && healthState.data.database === "ok";

  return (
    <div className="flex min-h-screen flex-col bg-[#090d16] text-slate-100">
      {/* Sticky Top Command Navigation */}
      <header className="sticky top-0 z-[500] border-b border-slate-800/90 bg-[#090d16]/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          {/* Left: Brand & Demo Watermark */}
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-rose-500/35 bg-gradient-to-br from-rose-500/20 to-sky-500/15 text-rose-400 shadow-inner">
              <RadarLogoIcon className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-sm font-bold tracking-tight text-white sm:text-base">
                  RESCUEMESH
                </h1>
                <span className="hidden rounded-full border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-amber-200 sm:inline-block">
                  SYNTHETIC DECISION-SUPPORT DEMO
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                Explainable Disaster Triage · Human-Approved Dispatch ·{" "}
                <span className={dbOk ? "text-emerald-400" : "text-amber-300"}>
                  {dbOk ? "PostGIS Connected" : healthState.kind === "loading" ? "Checking DB" : "API Offline"}
                </span>
              </p>
            </div>
          </div>

          {/* Center: Workspace Switcher */}
          <nav
            aria-label="Primary workspace navigation"
            className="order-3 flex w-full items-center gap-1 overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/80 p-1 text-xs lg:order-2 lg:w-auto"
          >
            <button
              type="button"
              onClick={() => setWorkspace("operations")}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
                workspace === "operations"
                  ? "bg-sky-600 text-white shadow"
                  : "text-slate-300 hover:bg-slate-800/80 hover:text-white"
              }`}
            >
              <MapPinIcon className="h-3.5 w-3.5" />
              Operations Map
              {tier1OpenCount > 0 && (
                <span className="rounded-full bg-rose-600 px-1.5 py-0.2 text-[10px] font-bold text-white">
                  {tier1OpenCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setWorkspace("submit")}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
                workspace === "submit"
                  ? "bg-sky-600 text-white shadow"
                  : "text-slate-300 hover:bg-slate-800/80 hover:text-white"
              }`}
            >
              <PlusCircleIcon className="h-3.5 w-3.5" />
              Submit Report
              {pendingOfflineCount > 0 && (
                <span className="rounded-full bg-amber-500 px-1.5 text-[10px] font-bold text-slate-950">
                  {pendingOfflineCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setWorkspace("dispatch")}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
                workspace === "dispatch"
                  ? "bg-emerald-600 text-white shadow"
                  : "text-slate-300 hover:bg-slate-800/80 hover:text-white"
              }`}
            >
              <TruckDispatchIcon className="h-3.5 w-3.5" />
              Teams &amp; Dispatch
              {allocations.some((a) => a.status === "recommended") && (
                <span className="rounded-full bg-amber-500 px-1.5 text-[10px] font-bold text-slate-950">
                  {allocations.filter((a) => a.status === "recommended").length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setWorkspace("governance")}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
                workspace === "governance"
                  ? "bg-indigo-600 text-white shadow"
                  : "text-slate-300 hover:bg-slate-800/80 hover:text-white"
              }`}
            >
              <ClipboardListIcon className="h-3.5 w-3.5" />
              Queues &amp; Audit
              {(manualQueue.length > 0 || flaggedCount > 0) && (
                <span className="rounded-full bg-amber-500 px-1.5 text-[10px] font-bold text-slate-950">
                  {manualQueue.length + flaggedCount}
                </span>
              )}
            </button>
          </nav>

          {/* Right: Network + Privacy + Operator Auth */}
          <div className="order-2 flex items-center gap-2 lg:order-3">
            <span
              className={`hidden items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold sm:inline-flex ${
                isOnline
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                  : "border-amber-500/40 bg-amber-500/15 text-amber-200"
              }`}
            >
              {isOnline ? <WifiIcon className="h-3.5 w-3.5" /> : <WifiOffIcon className="h-3.5 w-3.5" />}
              {isOnline ? "Online" : "Offline"}
            </span>

            {authUser ? (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs">
                <UnlockIcon className="h-3.5 w-3.5 text-emerald-400" />
                <span className="font-semibold text-white">@{authUser.username}</span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="ml-1 text-[11px] text-slate-300 hover:text-rose-300 hover:underline"
                >
                  Sign out
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setLoginModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-100 transition hover:bg-sky-500/25"
              >
                <LockIcon className="h-3.5 w-3.5 text-sky-300" />
                <span>Operator Sign-In</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Compact Live KPI Telemetry Bar */}
      <div className="border-b border-slate-800/70 bg-[#0b101b]">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2 px-4 py-2 text-[11px] sm:px-6">
          <div className="flex flex-wrap items-center gap-3 sm:gap-5">
            <div className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-rose-500" />
              <span className="text-slate-400">Tier 1 Open:</span>
              <span className="font-mono font-bold tabular-nums text-rose-300">
                {tier1OpenCount}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">Incidents:</span>
              <span className="font-mono font-bold tabular-nums text-white">
                {incidents.length}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">Reports:</span>
              <span className="font-mono font-bold tabular-nums text-slate-200">
                {reports.length}
              </span>
            </div>
            {authUser ? (
              <div className="flex items-center gap-1.5">
                <span className="text-slate-400">Teams Ready:</span>
                <span className="font-mono font-bold tabular-nums text-emerald-300">
                  {availableTeamsCount}/{resources.length}
                </span>
              </div>
            ) : (
              <span className="inline-flex items-center gap-1 text-sky-300">
                <EyeOffIcon className="h-3.5 w-3.5" />
                Public privacy grid (~1.1 km) active
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 text-slate-400">
            <ShieldCheckIcon className="h-3.5 w-3.5 text-amber-400" />
            <span>Unverified reports stay flagged · Human approval required</span>
          </div>
        </div>
      </div>

      {/* Active Workspace Canvas */}
      <main className="mx-auto w-full max-w-[1600px] flex-1 p-4 sm:px-6 sm:py-5">
        {workspace === "operations" && (
          <div className="space-y-3">
            {incidentsError && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
                {incidentsError}
              </div>
            )}

            {/* Mobile View Toggle */}
            <div className="flex gap-1 rounded-xl border border-slate-800 bg-slate-950 p-1 text-xs lg:hidden">
              {(
                [
                  { id: "map", label: "Map" },
                  { id: "queue", label: `Triage Queue (${incidents.length})` },
                  ...(selectedIncident ? [{ id: "inspector", label: "Selected Inspector" }] : []),
                ] as ReadonlyArray<{ id: MobileOpsPane; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMobilePane(tab.id)}
                  className={`flex-1 rounded-lg px-2.5 py-1.5 font-semibold ${
                    mobilePane === tab.id ? "bg-sky-600 text-white" : "text-slate-400"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Split Command Grid */}
            <div className="grid gap-4 lg:h-[calc(100vh-11.5rem)] lg:grid-cols-12">
              <div
                className={`h-[560px] lg:h-full ${
                  selectedIncident ? "lg:col-span-4" : "lg:col-span-4"
                } ${mobilePane === "queue" ? "block" : "hidden lg:block"}`}
              >
                <TriageSidebar
                  incidents={incidents}
                  reports={reports}
                  selectedIncidentId={selectedIncidentId}
                  selectedReportId={selectedReportId}
                  authToken={authToken}
                  loading={incidentsLoading}
                  onSelectIncident={(id) => {
                    setSelectedIncidentId(id);
                    setMobilePane("inspector");
                  }}
                  onSelectReport={setSelectedReportId}
                  onRefresh={reloadAll}
                  onMutated={reloadAll}
                  onToast={pushToast}
                />
              </div>

              <div
                className={`h-[440px] lg:h-full ${
                  selectedIncident ? "lg:col-span-4" : "lg:col-span-8"
                } ${mobilePane === "map" ? "block" : "hidden lg:block"}`}
              >
                <ReportMap
                  incidents={incidents}
                  reports={reports}
                  resources={resources}
                  allocations={allocations}
                  draftLocation={draftLocation}
                  selectedIncidentId={selectedIncidentId}
                  selectedReportId={selectedReportId}
                  isOperator={Boolean(authUser)}
                  isOnline={isOnline}
                  pickingLocation={pickingLocation}
                  onTogglePickLocation={() => setPickingLocation((p) => !p)}
                  onPickLocation={handleMapPick}
                  onSelectIncident={(id) => {
                    setSelectedIncidentId(id);
                    setMobilePane("inspector");
                  }}
                  onSelectReport={setSelectedReportId}
                />
              </div>

              {selectedIncident && (
                <div
                  className={`h-[620px] lg:col-span-4 lg:h-full ${
                    mobilePane === "inspector" ? "block" : "hidden lg:block"
                  }`}
                >
                  <IncidentInspector
                    incident={selectedIncident}
                    allocations={allocations}
                    authToken={authToken}
                    onClose={() => {
                      setSelectedIncidentId(null);
                      setMobilePane("map");
                    }}
                    onCenterMap={(id) => {
                      setSelectedIncidentId(id);
                      setMobilePane("map");
                    }}
                    onSelectReport={setSelectedReportId}
                    onMutated={reloadAll}
                    onToast={pushToast}
                  />
                </div>
              )}
            </div>
          </div>
        )}

        {workspace === "submit" && (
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
            onJumpToMapPick={() => {
              setPickingLocation(true);
              setWorkspace("operations");
              setMobilePane("map");
              pushToast({
                tone: "info",
                title: "Click anywhere on the map to pin coordinates",
              });
            }}
            onSubmitted={handleReportSubmitted}
            onQueuedOffline={() => void refreshOfflineQueue()}
            onSyncNow={() => void runOfflineSync()}
            onClearSynced={() => {
              void clearSyncedRecords().then(() => void refreshOfflineQueue());
            }}
            onToast={pushToast}
          />
        )}

        {workspace === "dispatch" && (
          <TeamsAndDispatch
            authToken={authToken}
            incidents={incidents}
            resources={resources}
            allocations={allocations}
            loading={dispatchLoading}
            error={dispatchError}
            onOpenLogin={() => setLoginModalOpen(true)}
            onRefresh={() => void loadOperatorData(authToken)}
            onMutated={reloadAll}
            onToast={pushToast}
          />
        )}

        {workspace === "governance" && (
          <div className="grid gap-5 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <ManualQueue
                reports={manualQueue}
                loading={queueLoading}
                error={queueError}
                authToken={authToken}
                onOpenLogin={() => setLoginModalOpen(true)}
                onRefresh={() => void loadManualQueue()}
                onClaimSaved={reloadAll}
                onToast={pushToast}
              />
            </div>
            <div className="lg:col-span-6">
              <AuditLogPanel
                authToken={authToken}
                logs={auditLogs}
                loading={auditLoading}
                error={auditError}
                onOpenLogin={() => setLoginModalOpen(true)}
                onRefresh={() => void loadOperatorData(authToken)}
              />
            </div>
          </div>
        )}
      </main>

      <OperatorLoginModal
        open={loginModalOpen}
        onClose={() => setLoginModalOpen(false)}
        onLoggedIn={handleLoggedIn}
      />

      <ToastHost toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
