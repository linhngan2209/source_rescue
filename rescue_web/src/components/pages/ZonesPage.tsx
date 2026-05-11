import '@geoman-io/leaflet-geoman-free';
import '@geoman-io/leaflet-geoman-free/dist/leaflet-geoman.css';

import { useState, useEffect, useCallback, useRef } from 'react';
import { MapContainer, TileLayer, Polygon, Popup, useMap } from 'react-leaflet';
import { ChevronLeft, RefreshCw, Trash2, Eye, EyeOff, Map, List } from 'lucide-react';
import { API_BASE, COMMAND_POS } from '../../constants/ws';
import type { Zone } from '../../types';

interface Props { onBack: () => void; onZonesChanged: () => void; }

interface MapInitProps {
  newNameRef: React.MutableRefObject<string>;
  onCreated: (name: string, coords: [number, number][]) => Promise<void>;
  onSetError: (msg: string) => void;
}

function MapInit({ newNameRef, onCreated, onSetError }: MapInitProps) {
  const map = useMap();
  const readyRef = useRef(false);

  useEffect(() => {
    if (readyRef.current) return;
    readyRef.current = true;
    map.doubleClickZoom.disable();
    map.pm.addControls({
      position: 'topleft', drawMarker: false, drawCircle: false,
      drawPolyline: false, drawCircleMarker: false, drawText: false,
      drawPolygon: true, editMode: true, dragMode: false,
      cutPolygon: false, removalMode: true,
    });
    map.on('pm:create', async ({ layer }: any) => {
      const name = newNameRef.current.trim() || `Vùng ${Date.now()}`;
      const raw: [number, number][] = layer.getLatLngs()[0].map((p: any) => [p.lat, p.lng] as [number, number]);
      const coords = raw.filter((p, i) => i === 0 || !(p[0] === raw[i - 1][0] && p[1] === raw[i - 1][1]));
      map.removeLayer(layer);
      if (coords.length < 3) { onSetError('Polygon cần ít nhất 3 đỉnh — thử vẽ lại'); return; }
      await onCreated(name, coords);
    });
  }, [map]);

  return null;
}

export function ZonesPage({ onBack, onZonesChanged }: Props) {
  const [zones, setZones] = useState<Zone[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [newName, setNewName] = useState('');
  const [mobileView, setMobileView] = useState<'map' | 'list'>('map');

  const newNameRef = useRef(newName);
  useEffect(() => { newNameRef.current = newName; }, [newName]);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const r = await fetch(`${API_BASE}/zones/active`);
      const d = await r.json();
      if (Array.isArray(d)) setZones(d);
    } catch { setError('Không thể tải danh sách vùng'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleCreated = useCallback(async (name: string, coords: [number, number][]) => {
    try {
      await fetch(`${API_BASE}/zones`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, coords }),
      });
      await load(); onZonesChanged();
    } catch { setError('Tạo vùng thất bại'); }
  }, [load, onZonesChanged]);

  const toggleZone = async (zone: Zone) => {
    try {
      await fetch(`${API_BASE}/zones/${zone.id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: !zone.active }),
      });
      setZones(prev => prev.map(z => z.id === zone.id ? { ...z, active: !z.active } : z));
      onZonesChanged();
    } catch { setError('Không thể cập nhật vùng'); }
  };

  const deleteZone = async (zone: Zone) => {
    if (!confirm(`Xóa vùng "${zone.name}"?`)) return;
    try {
      await fetch(`${API_BASE}/zones/${zone.id}`, { method: 'DELETE' });
      setZones(prev => prev.filter(z => z.id !== zone.id));
      onZonesChanged();
    } catch { setError('Không thể xóa vùng'); }
  };

  const activeCount = zones.filter(z => z.active).length;

  const ListContent = (
    <>
      <div className="p-3 sm:p-4 border-b border-slate-800 shrink-0">
        <h2 className="text-sm font-semibold text-slate-300">
          Danh sách vùng <span className="text-slate-500 font-normal">({zones.length})</span>
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">{activeCount} đang hiệu lực</p>
      </div>
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {zones.length === 0
          ? <p className="text-slate-500 text-xs text-center py-8">Chưa có vùng nào. Dùng công cụ polygon ở góc trái bản đồ để vẽ.</p>
          : zones.map(z => (
            <div key={z.id}
              className={`p-3 rounded-xl border transition-all ${z.active ? 'bg-slate-800/60 border-red-500/30' : 'bg-slate-900/60 border-slate-700 opacity-60'}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{z.name}</p>
                  <p className="text-[10px] text-slate-500 mt-0.5">
                    {z.coords.length} đỉnh · <span className={z.active ? 'text-green-400' : 'text-slate-500'}>{z.active ? 'Hiệu lực' : 'Tắt'}</span>
                  </p>
                </div>
                <div className="flex gap-1.5 shrink-0">
                  <button onClick={() => toggleZone(z)}
                    className={`p-1.5 rounded-lg transition-colors ${z.active ? 'bg-slate-700 hover:bg-slate-600 text-slate-300' : 'bg-green-500/10 hover:bg-green-500/20 text-green-400'}`}
                    title={z.active ? 'Tắt vùng' : 'Bật vùng'}>
                    {z.active ? <EyeOff size={13} /> : <Eye size={13} />}
                  </button>
                  <button onClick={() => deleteZone(z)}
                    className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 transition-colors" title="Xóa vùng">
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            </div>
          ))
        }
      </div>
    </>
  );

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col">

      <div className="flex items-center justify-between p-3 sm:p-4 border-b border-slate-800 gap-2 flex-wrap shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button onClick={onBack} className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 transition-colors shrink-0">
            <ChevronLeft size={20} />
          </button>
          <div className="min-w-0">
            <h1 className="text-base sm:text-xl font-bold truncate">Quản lý vùng nguy hiểm</h1>
            <p className="text-xs text-slate-400">{activeCount} vùng đang hiệu lực</p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0 ml-auto">
          <div className="flex sm:hidden gap-1">
            <button onClick={() => setMobileView('map')}
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs border transition-colors ${mobileView === 'map' ? 'bg-blue-600 border-blue-500 text-white' : 'bg-slate-800 border-slate-700 text-slate-400'}`}>
              <Map size={12} /> Bản đồ
            </button>
            <button onClick={() => setMobileView('list')}
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs border transition-colors ${mobileView === 'list' ? 'bg-blue-600 border-blue-500 text-white' : 'bg-slate-800 border-slate-700 text-slate-400'}`}>
              <List size={12} /> Vùng ({zones.length})
            </button>
          </div>
          <button onClick={load} disabled={loading}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-sm transition-colors">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span className="hidden sm:inline">Làm mới</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="mx-3 sm:mx-4 mt-3 p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-sm flex justify-between shrink-0">
          {error}
          <button onClick={() => setError('')} className="ml-2 text-red-300 hover:text-red-200">✕</button>
        </div>
      )}

      <div className="flex flex-1 overflow-hidden">

        <div className={`flex-col flex-1 overflow-hidden ${mobileView === 'list' ? 'hidden sm:flex' : 'flex'}`}>
          <div className="flex flex-wrap items-center gap-2 px-3 sm:px-4 py-3 border-b border-slate-800 bg-slate-900 shrink-0">
            <input value={newName} onChange={e => setNewName(e.target.value)} placeholder="Tên vùng nguy hiểm..."
              className="flex-1 min-w-[160px] bg-slate-800 border border-slate-600 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:border-blue-500" />
            <p className="text-xs text-slate-400 w-full sm:w-auto">Nhấn icon polygon ở góc trái bản đồ để vẽ</p>
          </div>
          <div className="px-3 sm:px-4 py-2 bg-blue-500/10 border-b border-blue-500/20 text-blue-400 text-xs shrink-0">
            Click từng điểm để tạo đỉnh → Double-click để hoàn thành
          </div>

          <div className="flex-1">
            <MapContainer center={COMMAND_POS} zoom={13} style={{ height: '100%', width: '100%' }}>
              <TileLayer url="https://{s}.google.com/vt/lyrs=s,h&x={x}&y={y}&z={z}" subdomains={['mt0', 'mt1', 'mt2', 'mt3']} attribution="&copy; Google Maps Satellite" />
              <MapInit newNameRef={newNameRef} onCreated={handleCreated} onSetError={setError} />
              {zones.map(z => (
                <Polygon key={z.id} positions={z.coords}
                  pathOptions={{ color: z.active ? '#ef4444' : '#6b7280', fillColor: z.active ? '#ef4444' : '#6b7280', fillOpacity: z.active ? 0.12 : 0.05, weight: 2.5, dashArray: '8 5' }}>
                  <Popup>
                    <div className="text-xs space-y-1">
                      <p className="font-bold">{z.name}</p>
                      <p className="text-slate-500">{z.coords.length} đỉnh</p>
                      <p className={z.active ? 'text-green-600' : 'text-gray-400'}>{z.active ? 'Đang hiệu lực' : 'Tắt'}</p>
                    </div>
                  </Popup>
                </Polygon>
              ))}
            </MapContainer>
          </div>
        </div>

        <div className={`
          border-slate-800 flex flex-col bg-slate-900 overflow-hidden
          ${mobileView === 'map'
            ? 'hidden sm:flex sm:w-80 sm:border-l'
            : 'flex w-full sm:w-80 sm:border-l'}
        `}>
          {ListContent}
        </div>

      </div>
    </div>
  );
}