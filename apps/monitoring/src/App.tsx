import { useEffect, useState } from 'react';
import AIHealthCard from './components/AIHealthCard';
import TokenUsageCard from './components/TokenUsageCard';
import ErrorsCard from './components/ErrorsCard';
import { fetchHealth, fetchMetrics, fetchErrors } from './api/monitoring';
import type { MonitoringHealth, MonitoringMetricsResponse, MonitoringErrorsResponse } from './api/monitoring';

function App() {
  const [health, setHealth] = useState<MonitoringHealth | null>(null);
  const [metrics, setMetrics] = useState<MonitoringMetricsResponse | null>(null);
  const [errors, setErrors] = useState<MonitoringErrorsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const loadData = async () => {
      try {
        setLoading(true);
        const [healthData, metricsData, errorsData] = await Promise.all([
          fetchHealth(),
          fetchMetrics(),
          fetchErrors({ limit: 20 }),
        ]);

        setHealth(healthData);
        setMetrics(metricsData);
        setErrors(errorsData);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load monitoring data');
      } finally {
        setLoading(false);
      }
    };

    loadData();
    const interval = setInterval(loadData, 30000); // Refresh every 30 seconds

    return () => clearInterval(interval);
  }, []);

  if (loading) {
    return <div className="loading">Loading monitoring data...</div>;
  }

  if (error) {
    return <div className="error-state">Error: {error}</div>;
  }

  return (
    <div className="dashboard">
      <div className="dashboard-header">
        <h1>North AI Monitoring Dashboard</h1>
        <p>Real-time monitoring and health status</p>
      </div>

      <div className="dashboard-grid">
        <AIHealthCard health={health} />
        <TokenUsageCard metrics={metrics} />
      </div>

      <ErrorsCard errors={errors} />
    </div>
  );
}

export default App;
