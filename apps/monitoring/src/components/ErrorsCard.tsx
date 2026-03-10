import type { MonitoringErrorsResponse } from '../api/monitoring';

interface ErrorsCardProps {
  errors: MonitoringErrorsResponse | null;
}

function ErrorsCard({ errors }: ErrorsCardProps) {
  if (!errors || errors.count === 0) {
    return (
      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Recent Errors</h2>
        </div>
        <p className="card-label">No errors found</p>
      </div>
    );
  }

  return (
    <div className="card">
      <div className="card-header">
        <h2 className="card-title">Recent Errors</h2>
        <span className="card-label">{errors.count} total</span>
      </div>
      <ul className="error-list">
        {errors.errors.map((error) => (
          <li key={error.id} className="error-item">
            <div className="error-header">
              <span className="error-type">{error.eventType}</span>
              <span className={`status-badge ${error.severity === 'critical' ? 'status-error' : 'status-degraded'}`}>
                {error.severity}
              </span>
            </div>
            <p className="error-message">{error.message}</p>
            <p className="error-time">
              {new Date(error.createdAt).toLocaleString()}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default ErrorsCard;
