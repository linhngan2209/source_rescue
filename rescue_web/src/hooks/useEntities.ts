import { useState, useEffect, useCallback } from 'react';
import { API_BASE } from '../constants/ws';
import type { DeviceUpdatePayload, Entity, EntityType, SignalStatus } from '../types';

function getEntityType(deviceId: string): EntityType {
  if (deviceId.startsWith('AMB')) return 'ambulance';
  if (deviceId.startsWith('UAV')) return 'uav';
  return 'rescuer';
}

export function useEntities() {
  const [entities, setEntities] = useState<Map<string, Entity>>(new Map());

  const fetchPositions = useCallback(() => {
    fetch(`${API_BASE}/devices/positions`)
      .then((r) => {
        if (!r.ok) throw new Error();
        return r.json();
      })
      .then((list: { deviceId: string; lat: number; lng: number }[]) => {
        if (!Array.isArray(list)) return;
        setEntities((prev) => {
          const next = new Map(prev);
          for (const item of list) {
            if (!next.has(item.deviceId)) {
              next.set(item.deviceId, {
                id:             item.deviceId,
                type:           getEntityType(item.deviceId),
                pos:            [item.lat, item.lng],
                speed:          0,
                inDanger:       false,
                distToIncident: 0,
                nearestRescue:  null,
                lastSeen:       0,
                signal:         'lost',
              });
            }
          }
          return next;
        });
      })
      .catch(() => { });
  }, []);

  useEffect(() => {
    fetchPositions();
  }, [fetchPositions]);

  useEffect(() => {
    const handler = () => {
      setEntities(new Map());
      fetchPositions();
    };
    window.addEventListener('devices-changed', handler);
    return () => window.removeEventListener('devices-changed', handler);
  }, [fetchPositions]);

  const handleDeviceUpdate = useCallback((d: DeviceUpdatePayload) => {
    const lastSeen = d.timestamp
      ? Math.floor(new Date(d.timestamp).getTime() / 1000)
      : Math.floor(Date.now() / 1000);

    setEntities((prev) => {
      const prevEntity = prev.get(d.deviceId);
      const next = new Map(prev);
      next.set(d.deviceId, {
        id:             d.deviceId,
        type:           getEntityType(d.deviceId),
        pos:            [d.lat, d.lng],
        speed:          d.speed          ?? 0,
        inDanger:       d.inDanger       ?? false,
        distToIncident: d.distToIncident ?? 0,
        nearestRescue:  d.nearestRescue  ?? null,
        lastSeen,
        signal:         'good',
        battery:        d.battery   ?? prevEntity?.battery,
        uavStatus:      d.uavStatus ?? prevEntity?.uavStatus,
      });
      return next;
    });
  }, []);

  const handleSignalChange = useCallback((
    deviceId: string,
    type: 'signal_lost' | 'signal_recovered',
  ) => {
    const signal: SignalStatus = type === 'signal_lost' ? 'lost' : 'good';
    setEntities((prev) => {
      const entity = prev.get(deviceId);
      if (!entity || entity.signal === signal) return prev;
      const next = new Map(prev);
      next.set(deviceId, { ...entity, signal });
      return next;
    });
  }, []);

  const entityList  = Array.from(entities.values());
  const dangerCount = entityList.filter((e) => e.inDanger).length;

  return { entities, entityList, dangerCount, handleDeviceUpdate, handleSignalChange };
}