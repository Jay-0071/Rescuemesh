import type { Incident, ScoreHistoryEntry } from "../api/incidents";
import { AlertTriangleIcon, ShieldAlertIcon } from "./Icons";

function toUnitNumber(record: Record<string, unknown> | undefined, key: string): number | null {
  if (!record || !(key in record)) {
    return null;
  }
  const val = Number(record[key]);
  return Number.isFinite(val) ? val : null;
}

function FactorBar({
  label,
  weight,
  value,
  tone = "sky",
  hint,
}: {
  label: string;
  weight: string;
  value: number | null;
  tone?: "sky" | "rose" | "amber" | "emerald";
  hint?: string;
}) {
  const clamped = value === null ? 0 : Math.max(0, Math.min(1, value));
  const fillColor =
    tone === "rose"
      ? "bg-rose-500"
      : tone === "amber"
        ? "bg-amber-400"
        : tone === "emerald"
          ? "bg-emerald-400"
          : "bg-sky-400";

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-slate-300">
          {label} <span className="text-slate-500">({weight})</span>
          {hint ? <span className="ml-1.5 text-[10px] text-slate-400">{hint}</span> : null}
        </span>
        <span className="font-mono tabular-nums text-slate-200">
          {value === null ? "—" : value.toFixed(2)}
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
        <div
          className={`h-full rounded-full transition-all duration-300 ${fillColor}`}
          style={{ width: `${Math.round(clamped * 100)}%` }}
        />
      </div>
    </div>
  );
}

export function ScoreBreakdown({ incident }: { incident: Incident }) {
  const latest: ScoreHistoryEntry | undefined = incident.score_history[0];
  const confIn = latest?.confidence_inputs;
  const prioIn = latest?.priority_inputs;

  const isTier1 = incident.tier === 1;
  const sVal = toUnitNumber(confIn, "source_reliability");
  const lVal = toUnitNumber(confIn, "location_accuracy");
  const rVal = toUnitNumber(confIn, "recency");
  const indepSources = toUnitNumber(confIn, "independent_sources");
  const kVal = toUnitNumber(confIn, "contradiction_level");
  const integrityExcluded = toUnitNumber(confIn, "integrity_excluded_count") ?? 0;

  const cVal =
    indepSources !== null
      ? Math.min(Math.max(indepSources - 1, 0), 2) / 2
      : toUnitNumber(confIn, "corroboration");
  const isCappedNoCorroboration =
    (cVal !== null && cVal === 0) ||
    incident.confidence_reason.toLowerCase().includes("capped at 0.50");

  const uVal = toUnitNumber(prioIn, "urgency");
  const nVal = toUnitNumber(prioIn, "people_affected_score");
  const vVal = toUnitNumber(prioIn, "vulnerability");
  const dVal = toUnitNumber(prioIn, "danger_of_delay");

  return (
    <div className="space-y-4">
      {/* Priority model card */}
      <div
        className={`rounded-xl border p-4 ${
          isTier1
            ? "border-rose-500/45 bg-rose-950/20"
            : "border-slate-800 bg-slate-900/60"
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold tracking-wide ${
                  isTier1
                    ? "bg-rose-600 text-white"
                    : "border border-sky-500/40 bg-sky-500/15 text-sky-200"
                }`}
              >
                {isTier1 ? "TIER 1 · LIFE-THREAT OVERRIDE" : "TIER 2 · STANDARD TRIAGE"}
              </span>
              <span className="text-[11px] text-slate-400">
                {latest?.formula_version ?? "v1.0-experimental"}
              </span>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-300">
              {isTier1
                ? "Tier 1 always ranks above Tier 2 even when unverified (P = 0.35U + 0.25N + 0.20V + 0.20D)."
                : "Ranked within Tier 2 by P = 0.35U + 0.25N + 0.20V + 0.20D."}
            </p>
          </div>
          <div className="text-right">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Priority</div>
            <div
              className={`font-mono text-xl font-bold tabular-nums ${
                isTier1 ? "text-rose-300" : "text-sky-300"
              }`}
            >
              {incident.priority_score.toFixed(2)}
            </div>
          </div>
        </div>

        <div className="mt-3.5 grid gap-2.5 sm:grid-cols-2">
          <FactorBar
            label="U · Urgency"
            weight="35%"
            value={uVal}
            tone={isTier1 ? "rose" : "sky"}
          />
          <FactorBar
            label="N · People Affected"
            weight="25%"
            value={nVal}
            tone={isTier1 ? "rose" : "sky"}
          />
          <FactorBar
            label="V · Vulnerability"
            weight="20%"
            value={vVal}
            tone={isTier1 ? "rose" : "sky"}
          />
          <FactorBar
            label="D · Delay Risk"
            weight="20%"
            value={dVal}
            tone={isTier1 ? "rose" : "sky"}
          />
        </div>

        <p className="mt-3 rounded-lg border border-white/5 bg-slate-950/60 px-3 py-2 text-[11px] leading-relaxed text-slate-300">
          {incident.priority_reason}
        </p>
      </div>

      {/* Confidence model card (always strictly separate from priority) */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-white">Confidence Score (Separate Axis)</span>
              {isCappedNoCorroboration && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                  <ShieldAlertIcon className="h-3 w-3" />
                  C = 0 → Capped at 0.50
                </span>
              )}
              {kVal !== null && kVal > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/45 bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-200">
                  <AlertTriangleIcon className="h-3 w-3" />
                  Conflict K = {kVal.toFixed(1)}
                </span>
              )}
            </div>
            <p className="mt-1 text-[11px] text-slate-400">
              B = 0.30S + 0.25L + 0.20R + 0.25C; T = B × (1 − 0.5K)
            </p>
          </div>
          <div className="text-right">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">
              Confidence {latest ? `(Base ${latest.confidence_base.toFixed(2)})` : ""}
            </div>
            <div className="font-mono text-xl font-bold tabular-nums text-amber-300">
              {incident.confidence_score.toFixed(2)}
            </div>
          </div>
        </div>

        <div className="mt-3.5 grid gap-2.5 sm:grid-cols-2">
          <FactorBar label="S · Source Reliability" weight="30%" value={sVal} tone="amber" />
          <FactorBar label="L · Location Precision" weight="25%" value={lVal} tone="amber" />
          <FactorBar label="R · Recency" weight="20%" value={rVal} tone="amber" />
          <FactorBar
            label="C · Corroboration"
            weight="25%"
            value={cVal}
            tone={cVal && cVal > 0 ? "emerald" : "amber"}
            hint={indepSources !== null ? `${indepSources} indep. src` : undefined}
          />
        </div>

        {integrityExcluded > 0 && (
          <div className="mt-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-[11px] text-rose-200">
            Integrity gate: {integrityExcluded} file(s) failed hash verification and were excluded.
          </div>
        )}

        <p className="mt-3 rounded-lg border border-white/5 bg-slate-950/60 px-3 py-2 text-[11px] leading-relaxed text-slate-300">
          {incident.confidence_reason}
        </p>
      </div>
    </div>
  );
}
