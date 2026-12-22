export type ReportType =
  | "flood"
  | "trapped"
  | "medical"
  | "landslide"
  | "infrastructure"
  | "supply"
  | "other";

export const REPORT_TYPES: ReadonlyArray<{ value: ReportType; label: string }> = [
  { value: "flood", label: "Flood / Waterlogging" },
  { value: "trapped", label: "People Trapped" },
  { value: "medical", label: "Medical Emergency" },
  { value: "landslide", label: "Landslide" },
  { value: "infrastructure", label: "Road / Power / Bridge Damage" },
  { value: "supply", label: "Food / Water / Shelter Need" },
  { value: "other", label: "Other" },
];

export type ExtractionLanguage = "en" | "ml" | "mixed" | "unknown";

export interface Claim {
  id: string;
  report_id: string;
  source: string;
  model_name: string | null;
  incident_type: ReportType | string;
  language: ExtractionLanguage | string;
  life_threat_signal: boolean;
  people_affected_estimate: number | null;
  location_landmark: string | null;
  summary: string;
  vulnerability_flags: string[];
  needs: string[];
  created_at: string;
}

export interface ManualClaimPayload {
  incident_type: ReportType;
  language: ExtractionLanguage;
  life_threat_signal: boolean;
  people_affected_estimate: number | null;
  location_landmark: string | null;
  summary: string;
  vulnerability_flags: string[];
  needs: string[];
}

export interface Report {
  id: string;
  client_id: string;
  incident_id?: string | null;
  description: string;
  type: ReportType | string;
  latitude: number;
  longitude: number;
  location_precision?: "exact" | "approximate_grid" | string;
  people_affected: number;
  life_danger: boolean;
  captured_at: string;
  received_at: string;
  extraction_status: string;
  extraction_error: string | null;
  review_status?: string;
  spam_reason?: string | null;
  claims: Claim[];
}

export interface CreateReportPayload {
  client_id: string;
  description: string;
  type: ReportType;
  latitude: number;
  longitude: number;
  people_affected: number;
  life_danger: boolean;
  captured_at: string;
}

export interface SubmitReportResult {
  report: Report;
  duplicate: boolean;
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");

async function extractErrorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { detail?: unknown };
    if (typeof body.detail === "string") {
      return body.detail;
    }
    if (Array.isArray(body.detail)) {
      return body.detail
        .map((item) => {
          if (typeof item === "object" && item !== null && "msg" in item) {
            return String((item as { msg: unknown }).msg);
          }
          return JSON.stringify(item);
        })
        .join("; ");
    }
  } catch {
    // Ignore non-JSON error body
  }
  return `Request failed with status ${response.status}`;
}

export async function fetchReports(
  signal?: AbortSignal,
  authToken?: string | null
): Promise<Report[]> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }
  const response = await fetch(`${API_BASE_URL}/api/v1/reports`, {
    method: "GET",
    headers,
    signal,
  });
  if (!response.ok) {
    throw new Error(await extractErrorMessage(response));
  }
  return (await response.json()) as Report[];
}

export async function submitReport(
  payload: CreateReportPayload
): Promise<SubmitReportResult> {
  const response = await fetch(`${API_BASE_URL}/api/v1/reports`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(await extractErrorMessage(response));
  }

  const report = (await response.json()) as Report;
  return {
    report,
    duplicate: response.status === 200,
  };
}

export async function fetchManualQueue(
  signal?: AbortSignal,
  authToken?: string | null
): Promise<Report[]> {
  if (!authToken) {
    return [];
  }
  const response = await fetch(`${API_BASE_URL}/api/v1/reports/manual-queue`, {
    method: "GET",
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${authToken}`,
    },
    signal,
  });
  if (!response.ok) {
    throw new Error(await extractErrorMessage(response));
  }
  return (await response.json()) as Report[];
}

export async function reviewFlaggedReport(
  reportId: string,
  reviewStatus: "reviewed_valid" | "confirmed_spam",
  authToken: string | null,
  note?: string
): Promise<Report> {
  if (!authToken) {
    throw new Error("Operator sign-in required to review flagged reports.");
  }
  const response = await fetch(`${API_BASE_URL}/api/v1/reports/${reportId}/review`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      Authorization: `Bearer ${authToken}`,
    },
    body: JSON.stringify({ review_status: reviewStatus, note: note || null }),
  });
  if (!response.ok) {
    throw new Error(await extractErrorMessage(response));
  }
  return (await response.json()) as Report;
}

export async function submitManualClaim(
  reportId: string,
  payload: ManualClaimPayload,
  authToken: string | null
): Promise<Report> {
  if (!authToken) {
    throw new Error("Operator sign-in required to save manual claims.");
  }
  const response = await fetch(`${API_BASE_URL}/api/v1/reports/${reportId}/manual-claim`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      Authorization: `Bearer ${authToken}`,
    },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await extractErrorMessage(response));
  }
  return (await response.json()) as Report;
}
