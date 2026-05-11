import { useState, useEffect, useCallback } from 'react';
import { API_BASE } from '../constants/ws';
import type { Zone } from '../types';

export function useZones() {
  const [zones, setZones] = useState<Zone[]>([]);

  useEffect(() => {
    fetch(`${API_BASE}/zones/active`)
      .then((r) => r.json())
      .then((data: Zone[]) => setZones(data))
      .catch(() => console.warn('Failed to load zones'));
  }, []);

  const reloadZones = useCallback(() => {
    fetch(`${API_BASE}/zones/active`)
      .then((r) => r.json())
      .then((data: Zone[]) => setZones(data))
      .catch(console.warn);
  }, []);

  const createZone = useCallback(
    async (name: string, coords: [number, number][]) => {
      await fetch(`${API_BASE}/zones`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, coords }),
      });
      reloadZones();
    },
    [reloadZones],
  );

  const deleteZone = useCallback(
    async (id: number) => {
      await fetch(`${API_BASE}/zones/${id}`, { method: 'DELETE' });
      reloadZones();
    },
    [reloadZones],
  );

  return { zones, createZone, deleteZone, reloadZones };
}