// App.tsx
import { useState, useCallback, useEffect, useRef } from 'react';
import { Crosshair, Layers } from 'lucide-react';
import { useSocket } from './hooks/useSocket';
import { useEntities } from './hooks/useEntities';
import { useZones } from './hooks/useZones';
import { useIncident } from './hooks/useIncident';
import { useActiveIncidents } from './hooks/useActiveIncidents';
import { MapView } from './components/map/MapView';
import { HeaderPanel } from './components/panels/HeaderPanel';
import { AlertsPanel } from './components/panels/AlertsPanel';
import { DevicesPanel } from './components/panels/DevicesPanel';
import { DevicesPage } from './components/pages/DevicesPage';
import { ZonesPage } from './components/pages/ZonesPage';
import { ReplayPage } from './components/pages/ReplayPage';
import { IncidentsPage } from './components/pages/IncidentsPage';
import { API_BASE } from './constants/ws';
import type { AlertLog, AlertPayload, AnomalyEvent } from './types';

type Page      = 'dashboard' | 'devices' | 'zones' | 'incidents' | 'replay';
type MobileTab = 'devices' | 'alerts' | 'legend' | null;

export default function App() {
  const [page, setPage]                     = useState<Page>('dashboard');
  const [alertLogs, setAlertLogs]           = useState<AlertLog[]>([]);
  const [anomalies, setAnomalies]           = useState<AnomalyEvent[]>([]);
  const [settingIncident, setSetting]       = useState(false);
  const [rerouteLines, setRerouteLines]     = useState<Record<string, [number, number][]>>({});
  const [taskRouteLines, setTaskRouteLines] = useState<Record<string, [number, number][]>>({});
  const [taskMap, setTaskMap]               = useState<Map<string, { rescueLat: number; rescueLng: number; rescueName: string }>>(new Map());
  const [sosDeviceId, setSosDeviceId]       = useState<string | null>(null);
  const [mobileTab, setMobileTab]           = useState<MobileTab>(null);
  const dbLoadedRef = useRef(false);
  const sosTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { entityList, dangerCount, handleDeviceUpdate, handleSignalChange } = useEntities();
  const { zones, reloadZones }                   = useZones();
  const { incident, update: updateIncident }      = useIncident();
  const { incidentPoints, reloadIncidents }       = useActiveIncidents();

  const loadTaskMap = useCallback(async () => {
    try {
      const r = await fetch(`${API_BASE}/tasks/active`);
      const d = await r.json();
      if (!Array.isArray(d)) return;
      setTaskMap(new Map(d.map((t: any) => [t.deviceId, {
        rescueLat: t.incident?.lat,
        rescueLng: t.incident?.lng,
        rescueName: t.incident?.name ?? `#${t.incidentId}`,
      }])));
    } catch {}
  }, []);

  useEffect(() => { loadTaskMap(); }, [loadTaskMap]);

  useEffect(() => {
    fetch(`${API_BASE}/alerts?limit=15`)
      .then(r => r.json())
      .then((d: Array<{ id: number; type: string; lat: number; lng: number; timestamp: string; device: { id: string } | null; zone: { name: string } | null }>) => {
        if (!Array.isArray(d)) return;
        const dbAlerts = d.map(a => ({
          id: String(a.id),
          deviceId: a.device?.id ?? 'unknown',
          type: a.type as AlertLog['type'],
          zoneName: a.zone?.name ?? null,
          time: new Date(a.timestamp).toLocaleTimeString('vi-VN'),
        }));
        dbLoadedRef.current = true;
        setAlertLogs(dbAlerts.slice(0, 15));
      })
      .catch(() => { dbLoadedRef.current = true; });
  }, []);

  const handleAlert = useCallback((data: AlertPayload) => {
    setAlertLogs(prev => [{
      id: crypto.randomUUID(),
      deviceId: data.deviceId,
      zoneName: data.zoneName,
      type: data.type as AlertLog['type'],
      time: new Date(data.timestamp).toLocaleTimeString('vi-VN'),
    }, ...prev].slice(0, 15));
    if (data.type === 'entity_sos') {
      setSosDeviceId(data.deviceId);
      if (sosTimerRef.current) clearTimeout(sosTimerRef.current);
      sosTimerRef.current = setTimeout(() => setSosDeviceId(null), 30_000);
    }
  }, []);

  const handleAnomaly = useCallback((data: AnomalyEvent) => {
    setAnomalies(prev => [data, ...prev].slice(0, 10));
    reloadIncidents();
  }, [reloadIncidents]);

  useEffect(() => {
    if (anomalies.length === 0) return;
    const timer = setTimeout(() => setAnomalies([]), 5000);
    return () => clearTimeout(timer);
  }, [anomalies]);

  const handleSignalEvent = useCallback((deviceId: string, type: 'signal_lost' | 'signal_recovered', _lat: number, _lng: number) => {
    handleSignalChange(deviceId, type);
    setAlertLogs(logs => [{
      id: crypto.randomUUID(),
      deviceId,
      type: type as AlertLog['type'],
      zoneName: null,
      time: new Date().toLocaleTimeString('vi-VN'),
    }, ...logs].slice(0, 15));
  }, [handleSignalChange]);

  const { connected } = useSocket({ onDeviceUpdate: handleDeviceUpdate, onAlert: handleAlert, onAnomaly: handleAnomaly, onSignalChange: handleSignalEvent });

  const goBack              = () => setPage('dashboard');
  const goBackFromDevices   = () => { window.dispatchEvent(new CustomEvent('devices-changed')); setPage('dashboard'); };
  const goBackFromIncidents = () => { reloadIncidents(); loadTaskMap(); setPage('dashboard'); };
  const handleDevicesChanged = useCallback(() => { window.dispatchEvent(new CustomEvent('devices-changed')); }, []);

  const handleIncidentSet = useCallback(async (lat: number, lng: number) => {
    await updateIncident(lat, lng);
    setSetting(false);
  }, [updateIncident]);

  const handleReroute = useCallback(async (deviceId: string, fromLat: number, fromLng: number, toLat: number, toLng: number) => {
    try {
      const r    = await fetch(`${API_BASE}/reroute`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ deviceId, fromLat, fromLng, toLat, toLng }) });
      const data = await r.json();
      if (data.waypoints) setRerouteLines(prev => ({ ...prev, [deviceId]: data.waypoints }));
    } catch {}
  }, []);

  const handlePingWarning = useCallback(async (deviceId: string) => {
    try {
      await fetch(`${API_BASE}/tracking/ping-warning`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ deviceId }) });
    } catch {}
  }, []);

  const handleTaskRoute = useCallback(async (deviceId: string, destLat: number, destLng: number) => {
    const entity = entityList.find(e => e.id === deviceId);
    if (!entity) return;
    try {
      const r    = await fetch(`${API_BASE}/routing/route-to-rescue`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ originLat: entity.pos[0], originLng: entity.pos[1], destLat, destLng }) });
      const data = await r.json();
      if (Array.isArray(data.route)) {
        const waypoints: [number, number][] = data.route.map((p: { lat: number; lng: number }) => [p.lat, p.lng]);
        setTaskRouteLines(prev => ({ ...prev, [deviceId]: waypoints }));
      }
    } catch {}
  }, [entityList]);

  const handleClearRoute = useCallback((deviceId: string) => {
    setTaskRouteLines(prev => { const next = { ...prev }; delete next[deviceId]; return next; });
  }, []);

  const toggleTab = (tab: MobileTab) => setMobileTab(prev => prev === tab ? null : tab);

  if (page === 'devices')   return <DevicesPage onBack={goBackFromDevices} onChanged={handleDevicesChanged} onTaskRoute={handleTaskRoute} />;
  if (page === 'zones')     return <ZonesPage onBack={goBack} onZonesChanged={reloadZones} />;
  if (page === 'incidents') return <IncidentsPage onBack={goBackFromIncidents} onChanged={reloadIncidents} />;
  if (page === 'replay')    return <ReplayPage onBack={goBack} />;

  const panelProps = { entityList, incident, taskMap, sosDeviceId, onTaskRoute: handleTaskRoute, onClearRoute: handleClearRoute, onPingWarning: handlePingWarning };

  return (
    <div className="relative h-screen w-full bg-slate-950 overflow-hidden text-white font-sans">

      <HeaderPanel connected={connected} sosDeviceId={sosDeviceId} dangerCount={dangerCount} onNavigate={setPage} />

      {/* Map */}
      <div className="absolute inset-0 z-0">
        <MapView
          entityList={entityList} zones={zones} incident={incident}
          incidentPoints={incidentPoints} anomalies={anomalies}
          taskRouteLines={taskRouteLines} rerouteLines={rerouteLines}
          settingIncident={settingIncident} onIncidentSet={handleIncidentSet}
          onReroute={handleReroute} sosDeviceId={sosDeviceId}
        />
      </div>

      {/* UAV anomaly banner */}
      {anomalies.length > 0 && (
        <div className="absolute top-20 left-1/2 -translate-x-1/2 z-[1001] bg-yellow-500/90 text-yellow-900 px-4 py-2 rounded-full text-xs font-medium flex items-center gap-2 shadow-xl max-w-[90vw] text-center">
          <span className="animate-pulse">⚠</span>
          UAV phát hiện {anomalies.length} điểm nghi vấn
        </div>
      )}

      {/* ── DESKTOP panels ─────────────────────────────────────── */}
      <div className="hidden md:block">
        <AlertsPanel alerts={alertLogs} dangerCount={dangerCount} />
        <DevicesPanel {...panelProps} />

        {/* Nút đặt trung tâm */}
        <button
          onClick={() => setSetting(s => !s)}
          className={`absolute bottom-10 right-4 z-[1001] flex items-center gap-2 px-3 py-2 rounded-lg text-sm border transition-colors ${
            settingIncident ? 'bg-red-600 border-red-500 text-white animate-pulse' : 'bg-slate-800/90 border-slate-700 text-slate-300 hover:bg-slate-700'
          }`}
        >
          <Crosshair size={15} />
          {settingIncident ? 'Click bản đồ để đặt...' : 'Đặt trung tâm chỉ huy'}
        </button>

        {settingIncident && (
          <div className="absolute bottom-24 right-4 z-[1001] bg-slate-900/95 border border-red-500/40 rounded-lg px-4 py-3 text-xs text-red-300 max-w-[220px]">
            Click vào vị trí trung tâm chỉ huy trên bản đồ.
            <button onClick={() => setSetting(false)} className="ml-2 text-slate-400 hover:text-slate-200">Huỷ</button>
          </div>
        )}

        {/* Legend */}
        <div className="absolute bottom-10 left-4 z-[1000] glass-panel p-4 rounded-xl text-[12px] space-y-2 shadow-xl">
          <h4 className="font-semibold text-slate-300 mb-1">CHÚ GIẢI</h4>
          <div className="flex items-center gap-2"><div className="w-5 h-1 bg-green-500 rounded" /> Kết nối → Trung tâm</div>
          <div className="flex items-center gap-2"><div className="w-5 h-1" style={{ borderTop: '3px dashed #facc15' }} /> Đường đến điểm cứu hộ</div>
          <div className="flex items-center gap-2"><div className="w-8 h-4 border-2 rounded opacity-70" style={{ borderColor: '#ef4444', background: 'rgba(239,68,68,0.1)', borderStyle: 'dashed' }} /> Vùng nguy hiểm</div>
          <div className="flex items-center gap-2"><div className="w-3 h-3 rounded-full bg-yellow-400 border-2 border-white" /> UAV phát hiện</div>
          <div className="flex items-center gap-2"><div className="w-3 h-3 rounded-full bg-red-500 border-2 border-white" /> Điểm sự cố</div>
          <div className="flex items-center gap-2"><div className="w-3 h-3 rounded-full bg-green-500 border-2 border-white" /> Điểm cứu hộ</div>
          <div className="flex items-center gap-2"><div className="w-3 h-3 rounded-full bg-red-500" /> Xe cứu thương</div>
          <div className="flex items-center gap-2"><div className="w-3 h-3 rounded-full bg-violet-600" /> UAV</div>
          <div className="flex items-center gap-2"><div className="w-3 h-3 rounded-full bg-green-500" /> Nhân viên cứu nạn</div>
        </div>
      </div>

      {/* ── MOBILE bottom sheet + tab bar ──────────────────────── */}
      <div className="md:hidden absolute bottom-0 left-0 right-0 z-[1001]">

        {/* Panel mở rộng */}
        {mobileTab && (
          <div className="bg-slate-900/98 border-t border-slate-700">
            {mobileTab === 'devices' && <DevicesPanel {...panelProps} mobile />}
            {mobileTab === 'alerts'  && <AlertsPanel alerts={alertLogs} dangerCount={dangerCount} mobile />}
            {mobileTab === 'legend'  && (
              <div className="p-4 grid grid-cols-2 gap-x-6 gap-y-2 text-[11px]">
                <div className="flex items-center gap-2"><div className="w-4 h-1 bg-green-500 rounded" /> Kết nối → Trung tâm</div>
                <div className="flex items-center gap-2"><div className="w-4 h-1" style={{ borderTop: '3px dashed #facc15' }} /> Đường cứu hộ</div>
                <div className="flex items-center gap-2"><div className="w-3 h-3 rounded-full bg-red-500 border border-white" /> Xe cứu thương</div>
                <div className="flex items-center gap-2"><div className="w-3 h-3 rounded-full bg-violet-600" /> UAV</div>
                <div className="flex items-center gap-2"><div className="w-3 h-3 rounded-full bg-green-500" /> Cứu hộ viên</div>
                <div className="flex items-center gap-2"><div className="w-3 h-3 rounded-full bg-yellow-400 border border-white" /> UAV phát hiện</div>
                <div className="flex items-center gap-2 col-span-2">
                  <div className="w-8 h-3 border-2 rounded opacity-70" style={{ borderColor: '#ef4444', background: 'rgba(239,68,68,0.1)', borderStyle: 'dashed' }} />
                  Vùng nguy hiểm
                </div>
              </div>
            )}
          </div>
        )}

        {/* Tab bar */}
        <div className="flex border-t border-slate-700 bg-slate-900">

          {/* Thiết bị */}
          <button
            onClick={() => toggleTab('devices')}
            className={`flex-1 flex flex-col items-center py-3 gap-0.5 text-[10px] transition-colors ${mobileTab === 'devices' ? 'text-amber-400 bg-slate-800/60' : 'text-slate-400'}`}
          >
            <span className="text-base leading-none">📡</span>
            <span>Thiết bị</span>
            <span className="text-[9px] bg-slate-700 px-1.5 rounded-full">{entityList.length}</span>
          </button>

          {/* Cảnh báo */}
          <button
            onClick={() => toggleTab('alerts')}
            className={`flex-1 flex flex-col items-center py-3 gap-0.5 text-[10px] transition-colors relative ${mobileTab === 'alerts' ? 'text-red-400 bg-slate-800/60' : 'text-slate-400'}`}
          >
            <span className="text-base leading-none">🚨</span>
            <span>Cảnh báo</span>
            {dangerCount > 0 && (
              <span className="absolute top-2 right-5 bg-red-500 text-white text-[9px] w-4 h-4 rounded-full flex items-center justify-center font-bold">
                {dangerCount}
              </span>
            )}
          </button>

          {/* Chú giải */}
          <button
            onClick={() => toggleTab('legend')}
            className={`flex-1 flex flex-col items-center py-3 gap-0.5 text-[10px] transition-colors ${mobileTab === 'legend' ? 'text-blue-400 bg-slate-800/60' : 'text-slate-400'}`}
          >
            <Layers size={16} />
            <span>Chú giải</span>
          </button>

          {/* Đặt vị trí */}
          <button
            onClick={() => { setSetting(s => !s); setMobileTab(null); }}
            className={`flex-1 flex flex-col items-center py-3 gap-0.5 text-[10px] transition-colors ${settingIncident ? 'text-red-400 animate-pulse' : 'text-slate-400'}`}
          >
            <Crosshair size={16} />
            <span>Vị trí CC</span>
          </button>
        </div>
      </div>

    </div>
  );
}