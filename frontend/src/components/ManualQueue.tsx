import { type FormEvent, useState } from "react";
import {
  type ExtractionLanguage,
  REPORT_TYPES,
  type Report,
  type ReportType,
  submitManualClaim,
} from "../api/reports";
import { LockIcon, RefreshIcon } from "./Icons";
import type { ToastItem } from "./ToastHost";

interface ManualQueueProps {
  reports: Report[];
  loading: boolean;
  error: string | null;
  authToken: string | null;
  onOpenLogin: () => void;
  onRefresh: () => void;
  onClaimSaved: () => void;
  onToast: (toast: Omit<ToastItem, "id">) => void;
}

function isValidReportType(value: string): value is ReportType {
  return REPORT_TYPES.some((item) => item.value === value);
}

function ManualClaimCard({
  report,
  authToken,
  onSaved,
  onToast,
}: {
  report: Report;
  authToken: string | null;
  onSaved: () => void;
  onToast: (toast: Omit<ToastItem, "id">) => void;
}) {
  const [incidentType, setIncidentType] = useState<ReportType>(
    isValidReportType(report.type) ? report.type : "other"
  );
  const [language, setLanguage] = useState<ExtractionLanguage>("en");
  const [lifeThreatSignal, setLifeThreatSignal] = useState(report.life_danger);
  const [peopleEstimate, setPeopleEstimate] = useState(String(report.people_affected));
  const [landmark, setLandmark] = useState("");
  const [summary, setSummary] = useState(() => report.description.slice(0, 240));
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedPeople = peopleEstimate.trim() === "" ? null : Number(peopleEstimate);
    if (parsedPeople !== null && (!Number.isInteger(parsedPeople) || parsedPeople < 0)) {
      onToast({ tone: "error", title: "Invalid people estimate" });
      return;
    }
    if (!summary.trim()) {
      onToast({ tone: "error", title: "Structured summary is required" });
      return;
    }

    setSaving(true);
    try {
      await submitManualClaim(
        report.id,
        {
          incident_type: incidentType,
          language,
          life_threat_signal: lifeThreatSignal,
          people_affected_estimate: parsedPeople,
          location_landmark: landmark.trim() || null,
          summary: summary.trim(),
          vulnerability_flags: [],
          needs: [],
        },
        authToken
      );
      onToast({ tone: "success", title: "Manual claim saved & triage updated" });
      onSaved();
    } catch (err) {
      onToast({
        tone: "error",
        title: "Failed to save claim",
        detail: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {report.life_danger && (
            <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">
              LIFE DANGER
            </span>
          )}
          <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-200">
            Pending manual entry
          </span>
        </div>
        <span className="font-mono text-[10px] tabular-nums text-slate-400">
          {report.latitude.toFixed(4)}, {report.longitude.toFixed(4)}
        </span>
      </div>

      <p className="whitespace-pre-wrap break-words rounded-lg border border-slate-800 bg-slate-950/80 p-3 text-slate-100">
        {report.description}
      </p>

      {report.extraction_error && (
        <p className="text-[11px] text-amber-300">{report.extraction_error}</p>
      )}

      <div className="grid gap-2.5 sm:grid-cols-3">
        <div>
          <label className="block text-[11px] text-slate-400">Type</label>
          <select
            value={incidentType}
            onChange={(e) => setIncidentType(e.target.value as ReportType)}
            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
          >
            {REPORT_TYPES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] text-slate-400">Language</label>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value as ExtractionLanguage)}
            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
          >
            <option value="en">English (en)</option>
            <option value="ml">Malayalam (ml)</option>
            <option value="mixed">Mixed</option>
            <option value="unknown">Unknown</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] text-slate-400">People estimate</label>
          <input
            type="number"
            min={0}
            value={peopleEstimate}
            onChange={(e) => setPeopleEstimate(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
          />
        </div>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2">
        <div>
          <label className="block text-[11px] text-slate-400">Landmark (optional)</label>
          <input
            type="text"
            maxLength={200}
            value={landmark}
            onChange={(e) => setLandmark(e.target.value)}
            placeholder="e.g. Chalai market lane"
            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
          />
        </div>

        <label className="flex cursor-pointer items-center gap-2 self-end rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2">
          <input
            type="checkbox"
            checked={lifeThreatSignal}
            onChange={(e) => setLifeThreatSignal(e.target.checked)}
            className="h-3.5 w-3.5 accent-rose-500"
          />
          <span className="text-slate-200">Life threat described</span>
        </label>
      </div>

      <div>
        <label className="block text-[11px] text-slate-400">Structured summary</label>
        <input
          type="text"
          maxLength={300}
          required
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
        />
      </div>

      <button
        type="submit"
        disabled={saving || !authToken}
        className="rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
      >
        {saving ? "Saving..." : "Save Manual Claim"}
      </button>
    </form>
  );
}

export function ManualQueue({
  reports,
  loading,
  error,
  authToken,
  onOpenLogin,
  onRefresh,
  onClaimSaved,
  onToast,
}: ManualQueueProps) {
  if (!authToken) {
    return (
      <section className="rounded-2xl border border-slate-800 bg-[#0d1422] p-8 text-center shadow-2xl">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-300">
          <LockIcon className="h-5 w-5" />
        </div>
        <h2 className="mt-3 text-sm font-semibold text-white">Manual Fallback Queue</h2>
        <p className="mt-1 text-xs text-slate-400">
          Sign in as an operator to process reports queued while the LLM extractor is offline.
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
          <h2 className="text-sm font-semibold text-white">
            Manual Extraction Queue ({reports.length})
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Reports saved while LLM extraction is disabled or unavailable wait here without losing
            original data.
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

      {!loading && reports.length === 0 && !error && (
        <div className="rounded-xl border border-dashed border-slate-800 p-8 text-center text-xs text-slate-400">
          Queue clear — every report has either LLM-extracted or manually entered claims.
        </div>
      )}

      <div className="space-y-3">
        {reports.map((report) => (
          <ManualClaimCard
            key={report.id}
            report={report}
            authToken={authToken}
            onSaved={onClaimSaved}
            onToast={onToast}
          />
        ))}
      </div>
    </section>
  );
}
