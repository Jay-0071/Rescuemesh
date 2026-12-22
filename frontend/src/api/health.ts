export interface HealthStatus {
  status: string;
  service: string;
  database: string;
  postgis_version: string | null;
}

export interface HealthCheckResult {
  httpStatus: number;
  data: HealthStatus;
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");

export async function fetchHealth(signal?: AbortSignal): Promise<HealthCheckResult> {
  const response = await fetch(`${API_BASE_URL}/health`, {
    method: "GET",
    headers: {
      Accept: "application/json",
    },
    signal,
  });

  const data = (await response.json()) as HealthStatus;
  return {
    httpStatus: response.status,
    data,
  };
}
