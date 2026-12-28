import { type FormEvent, useState } from "react";
import {
  REPORT_TYPES,
  type ReportType,
  type SubmitReportResult,
} from "../api/reports";
import {
  type QueuedReportRecord,
  submitOrQueueReport,
} from "../offline/reportQueue";
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  CrosshairIcon,
  MapPinIcon,
  WifiIcon,
  WifiOffIcon,
} from "./Icons";
import type { ToastItem } from "./ToastHost";

interface ReportFormProps {
  latitude: string;
  longitude: string;
  isOnline: boolean;
  queuedReports: QueuedReportRecord[];
  syncingQueue: boolean;
  onLocationChange: (latitude: string, longitude: string) => void;
  onJumpToMapPick: () => void;
  onSubmitted: (result: SubmitReportResult) => void;
  onQueuedOffline: () => void;
  onSyncNow: () => void;
  onClearSynced: () => void;
  onToast: (toast: Omit<ToastItem, "id">) => void;
}

const LANDMARK_PRESETS: ReadonlyArray<{
  name: string;
  lat: string;
  lon: string;
}> = [
  { name: "Chalai Market", lat: "8.4848", lon: "76.9495" },
  { name: "East Fort", lat: "8.4831", lon: "76.9478" },
  { name: "Karamana", lat: "8.4782", lon: "76.9685" },
  { name: "Medical College", lat: "8.5236", lon: "76.9284" },
  { name: "Pettah", lat: "8.4979", lon: "76.9261" },
  { name: "Kazhakkoottam", lat: "8.5678", lon: "76.8736" },
  { name: "Technopark", lat: "8.5572", lon: "76.8812" },
  { name: "Kovalam", lat: "8.4004", lon: "76.9787" },
];

const QUICK_SCENARIOS: ReadonlyArray<{
  label: string;
  type: ReportType;
  lifeDanger: boolean;
  placeholderHint: string;
}> = [
  {
    label: "Family Trapped",
    type: "trapped",
    lifeDanger: true,
    placeholderHint: "People trapped upstairs / rooftop due to rising floodwater...",
  },
  {
    label: "Medical Urgent",
    type: "medical",
    lifeDanger: true,
    placeholderHint: "Urgent medical aid needed (dialysis, oxygen, trauma, newborn)...",
  },
  {
    label: "Flood Waterlogging",
    type: "flood",
    lifeDanger: false,
    placeholderHint: "Road or street inundated, waist-deep water blocking movement...",
  },
  {
    label: "Road / Power Outage",
    type: "infrastructure",
    lifeDanger: false,
    placeholderHint: "Fallen electric lines, bridge blocked, or culvert washout...",
  },
  {
    label: "Food / Water / Shelter",
    type: "supply",
    lifeDanger: false,
    placeholderHint: "Relief camp or families needing drinking water, food, or dry shelter...",
  },
];

function generateClientId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `rep-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

export function ReportForm({
  latitude,
  longitude,
  isOnline,
  queuedReports,
  syncingQueue,
  onLocationChange,
  onJumpToMapPick,
  onSubmitted,
  onQueuedOffline,
  onSyncNow,
  onClearSynced,
  onToast,
}: ReportFormProps) {
  const [clientId, setClientId] = useState<string>(() => generateClientId());
  const [lastSubmittedClientId, setLastSubmittedClientId] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [type, setType] = useState<ReportType>("flood");
  const [peopleAffected, setPeopleAffected] = useState("1");
  const [lifeDanger, setLifeDanger] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [locatingGps, setLocatingGps] = useState(false);

  function handleUseGps() {
    if (!navigator.geolocation) {
      onToast({ tone: "warning", title: "GPS unavailable in this browser" });
      return;
    }
    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onLocationChange(pos.coords.latitude.toFixed(6), pos.coords.longitude.toFixed(6));
        setLocatingGps(false);
        onToast({ tone: "success", title: "Device GPS coordinates filled" });
      },
      () => {
        setLocatingGps(false);
        onToast({
          tone: "warning",
          title: "Could not read GPS",
          detail: "Use an offline landmark preset or pick directly on the Operations Map.",
        });
      },
      { enableHighAccuracy: true, timeout: 6000 }
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const parsedLat = Number(latitude);
    const parsedLon = Number(longitude);
    const parsedPeople = Number(peopleAffected);

    if (!clientId.trim()) {
      setError("Client ID is required.");
      return;
    }
    if (!description.trim()) {
      setError("Description is required.");
      return;
    }
    if (!Number.isFinite(parsedLat) || parsedLat < -90 || parsedLat > 90) {
      setError("Latitude must be between -90 and 90.");
      return;
    }
    if (!Number.isFinite(parsedLon) || parsedLon < -180 || parsedLon > 180) {
      setError("Longitude must be between -180 and 180.");
      return;
    }
    if (!Number.isInteger(parsedPeople) || parsedPeople < 0) {
      setError("People affected must be a non-negative whole number.");
      return;
    }

    setSubmitting(true);
    try {
      const outcome = await submitOrQueueReport({
        client_id: clientId.trim(),
        description,
        type,
        latitude: parsedLat,
        longitude: parsedLon,
        people_affected: parsedPeople,
        life_danger: lifeDanger,
        captured_at: new Date().toISOString(),
      });

      if (outcome.mode === "offline_queued") {
        setLastSubmittedClientId(outcome.record.client_id);
        onToast({
          tone: "warning",
          title: "Saved on phone (offline queue)",
          detail: `Will auto-sync once internet reconnects (ID ${outcome.record.client_id.slice(
            0,
            8
          )}…).`,
        });
        setDescription("");
        setPeopleAffected("1");
        setLifeDanger(false);
        setClientId(generateClientId());
        onQueuedOffline();
        return;
      }

      const result = outcome.result;
      setLastSubmittedClientId(result.report.client_id);
      if (result.duplicate) {
        onToast({
          tone: "info",
          title: "Duplicate submission safely deduplicated",
          detail: `Existing report row kept for client ID ${result.report.client_id.slice(0, 8)}….`,
        });
      } else {
        onToast({
          tone: "success",
          title: "Received by server · Report queued for triage",
          detail: "Original text preserved unchanged.",
        });
        setDescription("");
        setPeopleAffected("1");
        setLifeDanger(false);
      }
      setClientId(generateClientId());
      onSubmitted(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit report.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-12">
      {/* Left 7 Cols: Emergency Intake Form */}
      <section className="rounded-2xl border border-slate-800/90 bg-[#0d1422] p-5 sm:p-6 shadow-2xl lg:col-span-7">
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-800 pb-4">
          <div>
            <h2 className="text-base font-semibold text-white">Citizen &amp; Field Report Intake</h2>
            <p className="mt-1 text-xs text-slate-400">
              Submit synthetic emergency details in English or മലയാളം. Original wording is stored
              unchanged and marked <strong className="text-amber-200">Unverified</strong>.
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
              isOnline
                ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
                : "border-amber-500/40 bg-amber-500/15 text-amber-200"
            }`}
          >
            {isOnline ? <WifiIcon className="h-3.5 w-3.5" /> : <WifiOffIcon className="h-3.5 w-3.5" />}
            {isOnline ? "Direct Sync Online" : "Offline Queue Mode"}
          </span>
        </div>

        {/* Quick Scenario Presets */}
        <div className="mt-4">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Quick Emergency Category
          </p>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_SCENARIOS.map((preset) => {
              const active = type === preset.type && lifeDanger === preset.lifeDanger;
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setType(preset.type);
                    setLifeDanger(preset.lifeDanger);
                  }}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? preset.lifeDanger
                        ? "border-rose-500 bg-rose-600/20 text-rose-100"
                        : "border-sky-500 bg-sky-600/20 text-sky-100"
                      : "border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700 hover:text-white"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="report-description"
              className="block text-xs font-medium text-slate-300"
            >
              Situation Description (English or മലയാളം — stored verbatim)
            </label>
            <textarea
              id="report-description"
              rows={4}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe exact situation, floor/landmark, water level, injuries, or medical supplies needed..."
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="report-type" className="block text-xs font-medium text-slate-300">
                Incident Type
              </label>
              <select
                id="report-type"
                value={type}
                onChange={(e) => setType(e.target.value as ReportType)}
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3 py-2.5 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
              >
                {REPORT_TYPES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="report-people" className="block text-xs font-medium text-slate-300">
                People Affected
              </label>
              <input
                id="report-people"
                type="number"
                min={0}
                step={1}
                required
                value={peopleAffected}
                onChange={(e) => setPeopleAffected(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3 py-2.5 font-mono text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
              />
            </div>
          </div>

          <label
            className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition ${
              lifeDanger
                ? "border-rose-500/70 bg-rose-950/35 text-rose-100"
                : "border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700"
            }`}
          >
            <input
              type="checkbox"
              checked={lifeDanger}
              onChange={(e) => setLifeDanger(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-rose-500"
            />
            <span className="text-xs leading-relaxed">
              <strong className="flex items-center gap-1.5 text-sm font-semibold text-white">
                <AlertTriangleIcon
                  className={`h-4 w-4 ${lifeDanger ? "text-rose-400" : "text-slate-400"}`}
                />
                Immediate life danger (Tier 1 priority)
              </strong>
              People trapped, drowning risk, serious injury, or urgent medical need — ranked above
              all Tier 2 incidents even before independent verification.
            </span>
          </label>

          {/* Coordinates + Idempotency Key */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="report-lat" className="block text-xs font-medium text-slate-300">
                Latitude
              </label>
              <input
                id="report-lat"
                type="number"
                step="any"
                min={-90}
                max={90}
                required
                value={latitude}
                onChange={(e) => onLocationChange(e.target.value, longitude)}
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3 py-2 font-mono text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="report-lon" className="block text-xs font-medium text-slate-300">
                Longitude
              </label>
              <input
                id="report-lon"
                type="number"
                step="any"
                min={-180}
                max={180}
                required
                value={longitude}
                onChange={(e) => onLocationChange(latitude, e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3 py-2 font-mono text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="report-client-id"
                className="block text-[11px] font-medium text-slate-400"
              >
                Idempotency Client ID (prevents duplicate rows on retry)
              </label>
              <div className="flex items-center gap-2 text-[11px]">
                {lastSubmittedClientId && (
                  <button
                    type="button"
                    onClick={() => setClientId(lastSubmittedClientId)}
                    className="text-amber-300 hover:underline"
                  >
                    Reuse last ID
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setClientId(generateClientId())}
                  className="text-sky-400 hover:underline"
                >
                  New ID
                </button>
              </div>
            </div>
            <input
              id="report-client-id"
              type="text"
              required
              maxLength={128}
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-800 bg-[#090d16] px-3 py-1.5 font-mono text-xs text-slate-300 focus:border-sky-500 focus:outline-none"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className={`w-full rounded-xl px-4 py-3 text-sm font-semibold text-white shadow-lg transition disabled:cursor-not-allowed disabled:opacity-50 ${
              lifeDanger
                ? "bg-rose-600 shadow-rose-900/40 hover:bg-rose-500"
                : "bg-sky-600 shadow-sky-900/40 hover:bg-sky-500"
            }`}
          >
            {submitting
              ? "Saving..."
              : isOnline
                ? "Submit Report to Triage"
                : "Save Report on Phone (Offline)"}
          </button>
        </form>
      </section>

      {/* Right 5 Cols: Offline Location Presets + IndexedDB Sync Queue */}
      <aside className="space-y-5 lg:col-span-5">
        <section className="rounded-2xl border border-slate-800/90 bg-[#0d1422] p-5 shadow-2xl">
          <div className="flex items-center gap-2">
            <MapPinIcon className="h-4 w-4 text-sky-400" />
            <h3 className="text-sm font-semibold text-white">Location Helper (Offline-Ready)</h3>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">
            Select a Thiruvananthapuram sector preset when map tiles are unavailable, read device
            GPS, or pick an exact pin on the Operations Map.
          </p>

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleUseGps}
              disabled={locatingGps}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
            >
              <CrosshairIcon className="h-3.5 w-3.5" />
              {locatingGps ? "Locating..." : "Use Device GPS"}
            </button>

            <button
              type="button"
              onClick={onJumpToMapPick}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
            >
              Pick on Operations Map
            </button>
          </div>

          <div className="mt-4">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Thiruvananthapuram Sector Presets
            </p>
            <div className="grid grid-cols-2 gap-2">
              {LANDMARK_PRESETS.map((spot) => {
                const selected = latitude === spot.lat && longitude === spot.lon;
                return (
                  <button
                    key={spot.name}
                    type="button"
                    onClick={() => onLocationChange(spot.lat, spot.lon)}
                    className={`rounded-xl border px-3 py-2 text-left text-xs transition ${
                      selected
                        ? "border-sky-400 bg-sky-500/15 text-sky-100"
                        : "border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700 hover:text-white"
                    }`}
                  >
                    <div className="font-medium">{spot.name}</div>
                    <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                      {spot.lat}, {spot.lon}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Persistent IndexedDB Sync Queue */}
        <section className="rounded-2xl border border-slate-800/90 bg-[#0d1422] p-5 shadow-2xl">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-white">
                Phone Sync Queue ({queuedReports.length})
              </h3>
              <p className="text-[11px] text-slate-400">
                Shows &ldquo;Saved on phone&rdquo; vs &ldquo;Received by server&rdquo;.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {queuedReports.some((item) => item.status === "saved_on_phone") && (
                <button
                  type="button"
                  onClick={onSyncNow}
                  disabled={!isOnline || syncingQueue}
                  className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/25 disabled:opacity-50"
                >
                  {syncingQueue ? "Syncing..." : "Sync now"}
                </button>
              )}
              {queuedReports.some((item) => item.status === "received_by_server") && (
                <button
                  type="button"
                  onClick={onClearSynced}
                  className="text-[11px] text-slate-400 hover:text-slate-200 hover:underline"
                >
                  Clear synced
                </button>
              )}
            </div>
          </div>

          {queuedReports.length === 0 ? (
            <div className="mt-3 rounded-xl border border-dashed border-slate-800 p-5 text-center text-xs text-slate-400">
              No pending offline reports in IndexedDB.
            </div>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {queuedReports.map((item) => (
                <li
                  key={item.client_id}
                  className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                        item.status === "received_by_server"
                          ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                          : item.status === "syncing"
                            ? "border-sky-500/40 bg-sky-500/15 text-sky-200"
                            : "border-amber-500/40 bg-amber-500/15 text-amber-200"
                      }`}
                    >
                      {item.status === "received_by_server" ? (
                        <CheckCircleIcon className="h-3 w-3" />
                      ) : null}
                      {item.status === "received_by_server"
                        ? "Received by server"
                        : item.status === "syncing"
                          ? "Syncing..."
                          : "Saved on phone"}
                    </span>
                    <span className="font-mono text-[10px] text-slate-500">
                      {item.client_id.slice(0, 8)}…
                    </span>
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-slate-200">{item.payload.description}</p>
                  <p className="mt-1 text-[10px] text-slate-500">
                    Captured: {new Date(item.payload.captured_at).toLocaleTimeString()}
                    {item.synced_at
                      ? ` · Synced: ${new Date(item.synced_at).toLocaleTimeString()}`
                      : ""}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </aside>
    </div>
  );
}
