// hooks/useIncident.ts
import { useState, useCallback, useEffect } from 'react';
import { API_BASE } from '../constants/ws';

export interface Incident {
  lat: number;
  lng: number;
}

export function useIncident() {
  const [incident, setIncident] = useState<Incident | null>(null);

  useEffect(() => {
    fetch(`${API_BASE}/incidents/command-center`)
      .then((r) => {
        if (r.status === 404) return null;
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((d: { lat: number; lng: number; type: string } | null) => {
        if (d?.lat != null && d?.lng != null) {
          setIncident({ lat: d.lat, lng: d.lng });
        }
      })
      .catch((e) => console.error('[useIncident] Failed to load command center:', e));
  }, []);

  const update = useCallback(async (lat: number, lng: number) => {
    try {
      await fetch(`${API_BASE}/incidents`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Trung tâm chỉ huy',
          lat,
          lng,
          type: 'center',
        }),
      });
      setIncident({ lat, lng });
    } catch (e) {
      console.error('[useIncident] Failed to update command center:', e);
    }
  }, []);

  return { incident, update };
}