export interface ResourceTeam {
  id: string;
  name: string;
  team_type: string;
  capabilities: string[];
  latitude: number;
  longitude: number;
  is_available: boolean;
  status: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateResourcePayload {
  name: string;
  team_type: string;
  capabilities: string[];
  latitude: number;
  longitude: number;
  is_available: boolean;
  notes?: string | null;
}

export interface Assignment {
  id: string;
  incident_id: string;
  resource_id: string;
  resource_name: string;
  team_type: string;
  status: string;
  distance_meters: number;
  reason: string;
  access_confirmed: boolean;
  recommended_by: string;
  approved_by_user_id: string | null;
  decision_note: string | null;
  created_at: string;
  decided_at: string | null;
}

export interface AuditLogEntry {
  id: string;
  actor_user_id: string | null;
  actor_username: string;
  action: string;
  entity_type: string;
  entity_id: string;
  details: Record<string, unknown>;
  created_at: string;
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");

async function extractError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { detail?: unknown };
    if (typeof body.detail === "string") {
      return body.detail;
    }
  } catch {
    // Ignore parse error
  }
  return `Request failed (${response.status})`;
}

function headers(token: string, hasJson = false): HeadersInit {
  const h: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    Accept: "application/json",
  };
  if (hasJson) {
    h["Content-Type"] = "application/json";
  }
  return h;
}

export async function fetchResources(
  token: string,
  signal?: AbortSignal
): Promise<ResourceTeam[]> {
  const response = await fetch(`${API_BASE_URL}/api/v1/resources`, {
    method: "GET",
    headers: headers(token),
    signal,
  });
  if (!response.ok) {
    throw new Error(await extractError(response));
  }
  return (await response.json()) as ResourceTeam[];
}

export async function createResource(
  token: string,
  payload: CreateResourcePayload
): Promise<ResourceTeam> {
  const response = await fetch(`${API_BASE_URL}/api/v1/resources`, {
    method: "POST",
    headers: headers(token, true),
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await extractError(response));
  }
  return (await response.json()) as ResourceTeam;
}

export async function fetchAllocations(
  token: string,
  signal?: AbortSignal
): Promise<Assignment[]> {
  const response = await fetch(`${API_BASE_URL}/api/v1/allocations`, {
    method: "GET",
    headers: headers(token),
    signal,
  });
  if (!response.ok) {
    throw new Error(await extractError(response));
  }
  return (await response.json()) as Assignment[];
}

export async function recommendAllocations(
  token: string,
  incidentId: string,
  limit = 3
): Promise<Assignment[]> {
  const response = await fetch(`${API_BASE_URL}/api/v1/allocations/recommend`, {
    method: "POST",
    headers: headers(token, true),
    body: JSON.stringify({ incident_id: incidentId, limit }),
  });
  if (!response.ok) {
    throw new Error(await extractError(response));
  }
  return (await response.json()) as Assignment[];
}

export async function approveAllocation(
  token: string,
  assignmentId: string,
  accessConfirmed: boolean,
  note?: string
): Promise<Assignment> {
  const response = await fetch(`${API_BASE_URL}/api/v1/allocations/${assignmentId}/approve`, {
    method: "POST",
    headers: headers(token, true),
    body: JSON.stringify({
      access_confirmed: accessConfirmed,
      note: note || null,
    }),
  });
  if (!response.ok) {
    throw new Error(await extractError(response));
  }
  return (await response.json()) as Assignment;
}

export async function rejectAllocation(
  token: string,
  assignmentId: string,
  note?: string
): Promise<Assignment> {
  const response = await fetch(`${API_BASE_URL}/api/v1/allocations/${assignmentId}/reject`, {
    method: "POST",
    headers: headers(token, true),
    body: JSON.stringify({ note: note || null }),
  });
  if (!response.ok) {
    throw new Error(await extractError(response));
  }
  return (await response.json()) as Assignment;
}

export async function completeAllocation(
  token: string,
  assignmentId: string,
  note?: string
): Promise<Assignment> {
  const response = await fetch(`${API_BASE_URL}/api/v1/allocations/${assignmentId}/complete`, {
    method: "POST",
    headers: headers(token, true),
    body: JSON.stringify({ note: note || null }),
  });
  if (!response.ok) {
    throw new Error(await extractError(response));
  }
  return (await response.json()) as Assignment;
}

export async function fetchAuditLogs(
  token: string,
  signal?: AbortSignal
): Promise<AuditLogEntry[]> {
  const response = await fetch(`${API_BASE_URL}/api/v1/audit-logs`, {
    method: "GET",
    headers: headers(token),
    signal,
  });
  if (!response.ok) {
    throw new Error(await extractError(response));
  }
  return (await response.json()) as AuditLogEntry[];
}
