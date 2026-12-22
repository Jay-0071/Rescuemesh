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

interface ReportFormProps {
  latitude: string;
  longitude: string;
  isOnline: boolean;
  queuedReports: QueuedReportRecord[];
  syncingQueue: boolean;
  onLocationChange: (latitude: string, longitude: string) => void;
  onSubmitted: (result: SubmitReportResult) => void;
  onQueuedOffline: () => void;
  onSyncNow: () => void;
  onClearSynced: () => void;
}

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
  onSubmitted,
  onQueuedOffline,
  onSyncNow,
  onClearSynced,
}: ReportFormProps) {
  const [clientId, setClientId] = useState<string>(() => generateClientId());
  const [lastSubmittedClientId, setLastSubmittedClientId] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [type, setType] = useState<ReportType>("flood");
  const [peopleAffected, setPeopleAffected] = useState("1");
  const [lifeDanger, setLifeDanger] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);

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
        setNotice(
          `Saved on phone (offline ID ${outcome.record.client_id.slice(0, 8)}…). Will sync once reconnected.`
        );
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
        setNotice(
          `Duplicate client_id (${result.report.client_id}): server returned the existing saved row without creating another.`
        );
      } else {
        setNotice(`Received by server (report ID ${result.report.id.slice(0, 8)}…).`);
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
    <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-5 shadow-lg">
      <div className="mb-4">
        <h2 className="text-base font-semibold text-white">Submit Synthetic Report</h2>
        <p className="mt-1 text-xs text-slate-400">
          Enter report details in English or Malayalam. Click the map or type coordinates directly.
        </p>
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div>
          <label htmlFor="report-description" className="block text-xs font-medium text-slate-300">
            Description (stored unchanged)
          </label>
          <textarea
            id="report-description"
            rows={4}
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe the situation, landmark, and immediate needs (English or മലയാളം)..."
            className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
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
              className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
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
              className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
            />
          </div>
        </div>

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
              className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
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
              className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
            />
          </div>
        </div>

        <label
          className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition ${
            lifeDanger
              ? "border-rose-500/70 bg-rose-950/40 text-rose-100"
              : "border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700"
          }`}
        >
          <input
            type="checkbox"
            checked={lifeDanger}
            onChange={(e) => setLifeDanger(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-rose-500"
          />
          <span className="text-xs leading-relaxed">
            <strong className="block text-sm font-semibold">Immediate life danger</strong>
            Trapped people, drowning risk, serious injury, or urgent medical need (ranks above all non-life-threat reports).
          </span>
        </label>

        <div>
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="report-client-id" className="block text-xs font-medium text-slate-400">
              Idempotency Client ID
            </label>
            <div className="flex items-center gap-2">
              {lastSubmittedClientId && (
                <button
                  type="button"
                  onClick={() => setClientId(lastSubmittedClientId)}
                  className="text-[11px] text-amber-300 hover:underline"
                >
                  Reuse last ID
                </button>
              )}
              <button
                type="button"
                onClick={() => setClientId(generateClientId())}
                className="text-[11px] text-sky-400 hover:underline"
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
            className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 font-mono text-xs text-slate-300 focus:border-sky-500 focus:outline-none"
          />
        </div>

        {error && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
            {error}
          </div>
        )}

        {notice && (
          <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-200">
            {notice}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitting
            ? "Saving..."
            : isOnline
              ? "Submit Report"
              : "Save Report on Phone (Offline)"}
        </button>
      </form>

      {queuedReports.length > 0 && (
        <div className="mt-5 border-t border-slate-800 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-300">
              Offline Sync Queue ({queuedReports.length})
            </h3>
            <div className="flex items-center gap-2">
              {queuedReports.some((item) => item.status === "saved_on_phone") && (
                <button
                  type="button"
                  onClick={onSyncNow}
                  disabled={!isOnline || syncingQueue}
                  className="rounded border border-sky-500/50 bg-sky-500/15 px-2.5 py-1 text-[11px] font-medium text-sky-200 hover:bg-sky-500/25 disabled:opacity-50"
                >
                  {syncingQueue ? "Syncing..." : "Sync now"}
                </button>
              )}
              {queuedReports.some((item) => item.status === "received_by_server") && (
                <button
                  type="button"
                  onClick={onClearSynced}
                  className="text-[11px] text-slate-400 hover:underline"
                >
                  Clear synced
                </button>
              )}
            </div>
          </div>

          <ul className="mt-2.5 space-y-2">
            {queuedReports.map((item) => (
              <li
                key={item.client_id}
                className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      item.status === "received_by_server"
                        ? "border border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                        : item.status === "syncing"
                          ? "border border-sky-500/40 bg-sky-500/15 text-sky-200"
                          : "border border-amber-500/40 bg-amber-500/15 text-amber-200"
                    }`}
                  >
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
                <p className="mt-1 truncate text-slate-200">{item.payload.description}</p>
                <p className="mt-0.5 text-[10px] text-slate-500">
                  Captured: {new Date(item.payload.captured_at).toLocaleTimeString()}
                  {item.synced_at
                    ? ` · Synced: ${new Date(item.synced_at).toLocaleTimeString()}`
                    : ""}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
