import type { MonitoringMetricsResponse } from '../api/monitoring';

interface TokenUsageCardProps {
  metrics: MonitoringMetricsResponse | null;
}

function TokenUsageCard({ metrics }: TokenUsageCardProps) {
  if (!metrics || metrics.metrics.length === 0) {
    return (
      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Token Usage</h2>
        </div>
        <p className="card-label">No usage data available</p>
      </div>
    );
  }

  const totalRequests = metrics.metrics
    .filter(m => m.event_type === 'http_request')
    .reduce((sum, m) => sum + m.count, 0);

  const totalErrors = metrics.metrics
    .filter(m => m.severity === 'error' || m.severity === 'critical')
    .reduce((sum, m) => sum + m.count, 0);

  return (
    <div className="card">
      <div className="card-header">
        <h2 className="card-title">Activity</h2>
      </div>
      <div className="card-value">{totalRequests}</div>
      <p className="card-label">Total requests (24h)</p>
      <div style={{ marginTop: '1rem' }}>
        <div className="card-value" style={{ fontSize: '1.5rem', color: totalErrors > 0 ? '#ef4444' : '#10b981' }}>
          {totalErrors}
        </div>
        <p className="card-label">Errors (24h)</p>
      </div>
    </div>
  );
}

export default TokenUsageCard;
