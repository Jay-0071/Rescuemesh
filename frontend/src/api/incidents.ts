import type { Report } from "./reports";

export interface ReportLink {
  id: string;
  source_report_id: string;
  target_report_id: string;
  incident_id: string | null;
  link_type: string;
  method: string;
  distance_meters: number | null;
  time_diff_seconds: number | null;
  semantic_similarity: number | null;
  reason: string;
  created_at: string;
}

export interface ScoreHistoryEntry {
  id: string;
  incident_id: string;
  formula_version: string;
  trigger: string;
  confidence_inputs: Record<string, unknown>;
  confidence_base: number;
  confidence_score: number;
  confidence_reason: string;
  priority_inputs: Record<string, unknown>;
  priority_tier: number;
  priority_score: number;
  priority_reason: string;
  created_at: string;
}

export interface Incident {
  id: string;
  title: string;
  primary_type: string;
  tier: number;
  status: string;
  centroid_latitude: number;
  centroid_longitude: number;
  location_precision?: "exact" | "approximate_grid" | string;
  estimated_people_affected: number;
  confidence_score: number;
  priority_score: number;
  confidence_reason: string;
  priority_reason: string;
  created_at: string;
  updated_at: string;
  reports: Report[];
  links: ReportLink[];
  score_history: ScoreHistoryEntry[];
}

export interface IncidentSplitResponse {
  original_incident: Incident;
  new_incident: Incident;
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");

async function parseError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { detail?: unknown };
    if (typeof body.detail === "string") {
      return body.detail;
    }
  } catch {
    // Ignore non-JSON errors
  }
  return `Request failed with status ${response.status}`;
}

export async function fetchIncidents(
  signal?: AbortSignal,
  authToken?: string | null
): Promise<Incident[]> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }
  const response = await fetch(`${API_BASE_URL}/api/v1/incidents`, {
    method: "GET",
    headers,
    signal,
  });
  if (!response.ok) {
    throw new Error(await parseError(response));
  }
  return (await response.json()) as Incident[];
}

export async function mergeIncidents(
  targetIncidentId: string,
  sourceIncidentIds: string[],
  reason: string | undefined,
  authToken: string | null
): Promise<Incident> {
  if (!authToken) {
    throw new Error("Operator sign-in required to merge incidents.");
  }
  const response = await fetch(`${API_BASE_URL}/api/v1/incidents/${targetIncidentId}/merge`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      Authorization: `Bearer ${authToken}`,
    },
    body: JSON.stringify({
      source_incident_ids: sourceIncidentIds,
      reason: reason || null,
    }),
  });
  if (!response.ok) {
    throw new Error(await parseError(response));
  }
  return (await response.json()) as Incident;
}

export async function splitIncident(
  incidentId: string,
  reportIds: string[],
  reason: string | undefined,
  authToken: string | null
): Promise<IncidentSplitResponse> {
  if (!authToken) {
    throw new Error("Operator sign-in required to split incidents.");
  }
  const response = await fetch(`${API_BASE_URL}/api/v1/incidents/${incidentId}/split`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      Authorization: `Bearer ${authToken}`,
    },
    body: JSON.stringify({
      report_ids: reportIds,
      reason: reason || null,
    }),
  });
  if (!response.ok) {
    throw new Error(await parseError(response));
  }
  return (await response.json()) as IncidentSplitResponse;
}

export async function updateIncidentStatus(
  incidentId: string,
  status: "open" | "in_progress" | "resolved",
  authToken: string | null,
  note?: string
): Promise<Incident> {
  if (!authToken) {
    throw new Error("Operator sign-in required to update incident status.");
  }
  const response = await fetch(`${API_BASE_URL}/api/v1/incidents/${incidentId}/status`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      Authorization: `Bearer ${authToken}`,
    },
    body: JSON.stringify({ status, note: note || null }),
  });
  if (!response.ok) {
    throw new Error(await parseError(response));
  }
  return (await response.json()) as Incident;
}
