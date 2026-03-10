export interface MonitoringHealth {
  ok: boolean;
  status: 'healthy' | 'degraded';
  timestamp: string;
  recentErrorCount: number;
}

export interface MonitoringMetric {
  event_type: string;
  severity: string;
  count: number;
}

export interface MonitoringMetricsResponse {
  metrics: MonitoringMetric[];
  timestamp: string;
}

export interface MonitoringError {
  id: string;
  eventType: string;
  severity: string;
  message: string;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface MonitoringErrorsResponse {
  errors: MonitoringError[];
  count: number;
  timestamp: string;
}

const DEFAULT_API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8787';

/**
 * Fetches the current health status of the monitoring system
 * @param apiUrl - Optional API base URL
 * @returns Health status information
 */
export async function fetchHealth(apiUrl = DEFAULT_API_URL): Promise<MonitoringHealth> {
  const response = await fetch(`${apiUrl}/monitoring/health`);

  if (!response.ok) {
    throw new Error(`Failed to fetch health: ${response.status} ${response.statusText}`);
  }

  return await response.json();
}

/**
 * Fetches aggregated monitoring metrics
 * @param options - Optional parameters
 * @param options.since - ISO timestamp to fetch metrics since
 * @param options.apiUrl - Optional API base URL
 * @returns Aggregated metrics by event type and severity
 */
export async function fetchMetrics(options: {
  since?: string;
  apiUrl?: string;
} = {}): Promise<MonitoringMetricsResponse> {
  const apiUrl = options.apiUrl || DEFAULT_API_URL;
  const url = new URL(`${apiUrl}/monitoring/metrics`);

  if (options.since) {
    url.searchParams.set('since', options.since);
  }

  const response = await fetch(url.toString());

  if (!response.ok) {
    throw new Error(`Failed to fetch metrics: ${response.status} ${response.statusText}`);
  }

  return await response.json();
}

/**
 * Fetches recent error events from the monitoring system
 * @param options - Optional parameters
 * @param options.limit - Maximum number of errors to fetch (default: 50)
 * @param options.apiUrl - Optional API base URL
 * @returns Recent error events
 */
export async function fetchErrors(options: {
  limit?: number;
  apiUrl?: string;
} = {}): Promise<MonitoringErrorsResponse> {
  const apiUrl = options.apiUrl || DEFAULT_API_URL;
  const url = new URL(`${apiUrl}/monitoring/errors`);

  if (options.limit) {
    url.searchParams.set('limit', String(options.limit));
  }

  const response = await fetch(url.toString());

  if (!response.ok) {
    throw new Error(`Failed to fetch errors: ${response.status} ${response.statusText}`);
  }

  return await response.json();
}
