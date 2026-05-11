import { useState, useCallback, useEffect } from 'react';
import { API_BASE } from '../constants/ws';
import type { IncidentPoint } from '../types';


export function useActiveIncidents() {
  const [incidentPoints, setIncidentPoints] = useState<IncidentPoint[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reloadIncidents = useCallback(() => {
    setLoading(true);
    setError(null);

    fetch(`${API_BASE}/incidents/active`)
      .then((r) => {
        if (!r.ok) throw new Error('Failed to fetch incidents');
        return r.json();
      })
      .then((d: IncidentPoint[]) => {
        if (!Array.isArray(d)) {
          setIncidentPoints([]);
          return;
        }

        setIncidentPoints(d);
      })
      .catch((err) => {
        setError(err.message || 'Unknown error');
      })
      .finally(() => {
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    reloadIncidents();
  }, [reloadIncidents]);

  return {
    incidentPoints,
    reloadIncidents,
    loading,
    error,
  };
}