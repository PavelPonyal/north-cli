import type { MonitoringHealth } from '../api/monitoring';

interface AIHealthCardProps {
  health: MonitoringHealth | null;
}

function AIHealthCard({ health }: AIHealthCardProps) {
  if (!health) {
    return (
      <div className="card">
        <div className="card-header">
          <h2 className="card-title">AI Health</h2>
        </div>
        <p className="card-label">No data available</p>
      </div>
    );
  }

  const statusClass = health.status === 'healthy' ? 'status-healthy' : 'status-degraded';

  return (
    <div className="card">
      <div className="card-header">
        <h2 className="card-title">AI Health</h2>
        <span className={`status-badge ${statusClass}`}>
          {health.status.toUpperCase()}
        </span>
      </div>
      <div className="card-value">{health.ok ? '✓' : '✗'}</div>
      <p className="card-label">
        {health.recentErrorCount} recent errors
      </p>
      <p className="card-label" style={{ marginTop: '0.5rem', fontSize: '0.75rem' }}>
        Last updated: {new Date(health.timestamp).toLocaleTimeString()}
      </p>
    </div>
  );
}

export default AIHealthCard;
