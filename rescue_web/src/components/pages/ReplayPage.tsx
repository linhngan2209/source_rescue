import { useState, useRef, useEffect } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Polyline, Polygon } from 'react-leaflet';
import { ChevronLeft, Play, Pause, SkipBack, ChevronDown, ChevronUp } from 'lucide-react';
import { Fragment } from 'react';
import { API_BASE, COMMAND_POS } from '../../constants/ws';
import { createEntityIcon } from '../map/icons';
import type { Device, EntityType, PositionLog, ReplaySummary, Zone } from '../../types';

function getType(id: string): EntityType {
  if (id.startsWith('AMB')) return 'ambulance';
  if (id.startsWith('UAV')) return 'uav';
  return 'rescuer';
}

function getTrailColor(id: string): string {
  if (id.startsWith('AMB')) return '#f87171';
  if (id.startsWith('UAV')) return '#38bdf8';
  return '#4ade80';
}

interface Props { onBack: () => void; }
const SPEEDS = [1, 2, 5, 10];

export function ReplayPage({ onBack }: Props) {
  const [from, setFrom] = useState(() => { const d = new Date(); d.setHours(d.getHours() - 1); return d.toISOString().slice(0, 16); });
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 16));
  const [deviceId, setDeviceId] = useState('');
  const [devices, setDevices] = useState<Device[]>([]);
  const [logs, setLogs] = useState<PositionLog[]>([]);
  const [summary, setSummary] = useState<ReplaySummary[]>([]);
  const [zones, setZones] = useState<Zone[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [playing, setPlaying] = useState(false);
  const [frameIdx, setFrameIdx] = useState(0);
  const [speed, setSpeed] = useState(2);
  const [showControls, setShowControls] = useState(true);
  const intervalRef = useRef<ReturnType<typeof setInterval> | undefined>(undefined);

  const grouped = logs.reduce<Record<string, PositionLog[]>>((acc, log) => {
    (acc[log.deviceId] ??= []).push(log); return acc;
  }, {});

  const latestByDevice = logs.slice(0, frameIdx + 1).reduce<Record<string, PositionLog>>((acc, log) => {
    acc[log.deviceId] = log; return acc;
  }, {});

  useEffect(() => {
    fetch(`${API_BASE}/zones/active`).then(r => r.json()).then(d => Array.isArray(d) && setZones(d)).catch(() => { });
  }, []);

  useEffect(() => {
    fetch(`${API_BASE}/devices`).then(r => r.json()).then(d => Array.isArray(d) && setDevices(d)).catch(() => { });
  }, []);

  const handleQuery = async () => {
    setLoading(true); setError(''); setPlaying(false); setFrameIdx(0);
    try {
      const params = new URLSearchParams({
        from: new Date(from).toISOString(),
        to: new Date(to).toISOString(),
        ...(deviceId ? { deviceId } : {}),
      });
      const [logsRes, summaryRes] = await Promise.all([
        fetch(`${API_BASE}/replay?${params}`).then(r => r.json()),
        fetch(`${API_BASE}/replay/summary?${params}`).then(r => r.json()),
      ]);
      if (Array.isArray(logsRes)) setLogs(logsRes);
      if (Array.isArray(summaryRes)) setSummary(summaryRes);
      if (!logsRes.length) setError('Không có dữ liệu trong khoảng thời gian này');
      else setShowControls(false);
    } catch { setError('Không thể tải dữ liệu replay'); }
    finally { setLoading(false); }
  };

  useEffect(() => {
    clearInterval(intervalRef.current);
    if (!playing || !logs.length) return;
    intervalRef.current = setInterval(() => {
      setFrameIdx(prev => {
        if (prev >= logs.length - 1) { setPlaying(false); return prev; }
        return prev + 1;
      });
    }, 500 / speed);
    return () => clearInterval(intervalRef.current);
  }, [playing, speed, logs.length]);

  const reset = () => { setPlaying(false); setFrameIdx(0); };
  const currentTime = logs[frameIdx]?.timestamp
    ? new Date(logs[frameIdx].timestamp).toLocaleTimeString('vi-VN')
    : '--:--:--';

  const ControlsContent = (
    <div className="overflow-y-auto flex-1">
      <div className="p-3 sm:p-4 space-y-3 border-b border-slate-800">
        <h2 className="text-xs font-semibold text-slate-400 uppercase">Chọn khoảng thời gian</h2>
        <div className="grid grid-cols-2 sm:grid-cols-1 gap-3">
          <div>
            <label className="text-xs text-slate-400 mb-1 block">Từ</label>
            <input type="datetime-local" value={from} onChange={e => setFrom(e.target.value)}
              className="w-full bg-slate-800 border border-slate-600 rounded-lg px-2.5 py-1.5 text-xs sm:text-sm focus:outline-none focus:border-blue-500" />
          </div>
          <div>
            <label className="text-xs text-slate-400 mb-1 block">Đến</label>
            <input type="datetime-local" value={to} onChange={e => setTo(e.target.value)}
              className="w-full bg-slate-800 border border-slate-600 rounded-lg px-2.5 py-1.5 text-xs sm:text-sm focus:outline-none focus:border-blue-500" />
          </div>
        </div>
        <div>
          <label className="text-xs text-slate-400 mb-1 block">Thiết bị</label>
          <select value={deviceId} onChange={e => setDeviceId(e.target.value)}
            className="w-full bg-slate-800 border border-slate-600 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:border-blue-500 text-white">
            <option value="">— Tất cả thiết bị —</option>
            {devices.map(d => (
              <option key={d.id} value={d.id}>{d.name ? `${d.id} · ${d.name}` : d.id}</option>
            ))}
          </select>
        </div>
        <button onClick={handleQuery} disabled={loading}
          className="w-full py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-sm font-medium transition-colors disabled:opacity-50">
          {loading ? 'Đang tải...' : 'Tải dữ liệu'}
        </button>
        {error && <p className="text-red-400 text-xs">{error}</p>}
      </div>

      {logs.length > 0 && (
        <div className="p-3 sm:p-4 border-b border-slate-800 space-y-3">
          <h2 className="text-xs font-semibold text-slate-400 uppercase">Phát lại</h2>
          <div className="flex items-center gap-2">
            <button onClick={reset} className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 transition-colors shrink-0">
              <SkipBack size={16} />
            </button>
            <button onClick={() => setPlaying(p => !p)}
              className="flex-1 flex items-center justify-center gap-2 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-sm font-medium transition-colors">
              {playing ? <><Pause size={15} /> Dừng</> : <><Play size={15} /> Phát</>}
            </button>
            <div className="flex items-center gap-1 shrink-0">
              {SPEEDS.map(s => (
                <button key={s} onClick={() => setSpeed(s)}
                  className={`px-2 py-1 rounded text-xs transition-colors ${speed === s ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-400 hover:bg-slate-700'}`}>
                  {s}x
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="flex justify-between text-[10px] text-slate-500 mb-1">
              <span>{currentTime}</span>
              <span>{frameIdx + 1} / {logs.length}</span>
            </div>
            <input type="range" min={0} max={logs.length - 1} value={frameIdx}
              onChange={e => { setPlaying(false); setFrameIdx(+e.target.value); }}
              className="w-full accent-blue-500" />
          </div>
        </div>
      )}

      {summary.length > 0 && (
        <div className="p-3 sm:p-4 space-y-2">
          <h2 className="text-xs font-semibold text-slate-400 uppercase mb-2">Tóm tắt</h2>
          {summary.map(s => (
            <div key={s.deviceId} className="p-3 rounded-xl bg-slate-800/60 border border-slate-700 text-xs space-y-1">
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full shrink-0" style={{ background: getTrailColor(s.deviceId) }} />
                <p className="font-mono font-medium">{s.deviceId}</p>
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-slate-400">
                <p>Tổng điểm: <span className="text-white">{s.totalPoints}</span></p>
                <p>Nguy hiểm: <span className="text-red-400">{s.dangerPoints}</span></p>
                <p className="col-span-2">Quãng đường: <span className="text-white">{s.totalDistKm} km</span></p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div className="h-screen bg-slate-950 text-white flex flex-col overflow-hidden">

      <div className="flex items-center gap-3 px-3 sm:px-4 py-3 border-b border-slate-800 shrink-0">
        <button onClick={onBack} className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 transition-colors shrink-0">
          <ChevronLeft size={20} />
        </button>
        <div className="min-w-0">
          <h1 className="text-base sm:text-xl font-bold">Replay sự cố</h1>
          <p className="text-xs text-slate-400">Tua lại diễn biến từ lịch sử</p>
        </div>
        <button onClick={() => setShowControls(s => !s)}
          className="sm:hidden ml-auto flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 border border-slate-700 shrink-0">
          {showControls ? <><ChevronUp size={13} /> Ẩn</> : <><ChevronDown size={13} /> Điều khiển</>}
          {logs.length > 0 && (
            <span className="bg-blue-600 text-white px-1.5 py-0.5 rounded-full text-[10px] leading-none">{logs.length}</span>
          )}
        </button>
      </div>

      <div className="flex flex-1 overflow-hidden flex-col sm:flex-row">

        <div className={`
          bg-slate-900 border-slate-800 flex flex-col overflow-hidden
          sm:w-80 sm:border-r sm:flex sm:max-h-none
          ${showControls ? 'flex border-b' : 'hidden sm:flex'}
          sm:h-full
        `}
          style={{ maxHeight: showControls ? '45vh' : undefined }}
        >
          {ControlsContent}
        </div>

        <div className="flex-1 relative" style={{ minHeight: 0 }}>
          <MapContainer
            center={COMMAND_POS}
            zoom={13}
            style={{ position: 'absolute', inset: 0, height: '100%', width: '100%' }}
            zoomControl={false}
          >
            <TileLayer
              url="https://{s}.google.com/vt/lyrs=s,h&x={x}&y={y}&z={z}"
              subdomains={['mt0', 'mt1', 'mt2', 'mt3']}
              attribution="&copy; Google Maps Satellite"
            />

            {zones.map(z => (
              <Polygon key={z.id} positions={z.coords}
                pathOptions={{ color: '#ef4444', fillColor: '#ef4444', fillOpacity: 0.08, weight: 2, dashArray: '8 5' }} />
            ))}

            {Object.entries(grouped).map(([id, trail]) => {
              const visible = trail.slice(0, frameIdx + 1);
              if (visible.length < 2) return null;
              const color = getTrailColor(id);
              const positions: [number, number][] = visible.map(p => [p.lat, p.lng]);
              return (
                <Fragment key={id}>
                  <Polyline positions={positions} pathOptions={{ color: '#000', weight: 6, opacity: 0.35 }} />
                  <Polyline positions={positions} pathOptions={{ color, weight: 3.5, opacity: 0.95 }} />
                </Fragment>
              );
            })}

            {Object.values(latestByDevice).map(log => (
              <Marker key={log.deviceId} position={[log.lat, log.lng]}
                icon={createEntityIcon(getType(log.deviceId), 'good', log.inDanger)}>
                <Popup>
                  <div className="text-xs space-y-1">
                    <p className="font-bold">{log.deviceId}</p>
                    <p>Tốc độ: {log.speed} km/h</p>
                    <p>Cách sự cố: {log.distToIncident?.toFixed(2)} km</p>
                    <p className={log.inDanger ? 'text-red-500' : 'text-green-600'}>
                      {log.inDanger ? '🚨 Nguy hiểm' : '✅ An toàn'}
                    </p>
                    <p className="text-slate-400">{new Date(log.timestamp).toLocaleTimeString('vi-VN')}</p>
                  </div>
                </Popup>
              </Marker>
            ))}
          </MapContainer>
        </div>

      </div>
    </div>
  );
}