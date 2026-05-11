import '@geoman-io/leaflet-geoman-free';
import '@geoman-io/leaflet-geoman-free/dist/leaflet-geoman.css';

import { useState, useEffect, useCallback } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import {
  ChevronLeft, RefreshCw, CheckCircle, MapPin,
  Plus, Trash2, Map, List,
} from 'lucide-react';
import { API_BASE, COMMAND_POS } from '../../constants/ws';
import type { Incident, IncidentSource, IncidentStatus, IncidentType } from '../../types';



function makeIcon(type: IncidentType, source: IncidentSource, status: IncidentStatus) {
  const isResolved = status === 'resolved';
  const color = isResolved
    ? '#6b7280'
    : type === 'incident'
      ? source === 'uav' ? '#eab308' : '#ef4444'
      : '#22c55e';
  const icon = type === 'incident'
    ? `<path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"/>`
    : `<path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z"/>`;
  return L.divIcon({
    className: '',
    html: `<div style="position:relative;width:36px;height:36px;display:flex;align-items:center;justify-content:center;opacity:${isResolved ? 0.5 : 1}">
      <div style="position:absolute;inset:0;border-radius:50%;background:${color};opacity:.2;"></div>
      <div style="position:relative;z-index:10;width:30px;height:30px;border-radius:50%;background:${color};border:2px solid white;display:flex;align-items:center;justify-content:center;">
        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="white">${icon}</svg>
      </div></div>`,
    iconSize: [36, 36], iconAnchor: [18, 18],
  });
}

function PlaceClickHandler({ active, onPlace }: { active: boolean; onPlace: (lat: number, lng: number) => void }) {
  useMapEvents({ click(e) { if (active) onPlace(e.latlng.lat, e.latlng.lng); } });
  return null;
}

function TypeBadge({ type }: { type: IncidentType }) {
  return type === 'incident'
    ? <span className="text-[10px] px-2 py-0.5 rounded-full bg-red-500/15 text-red-400 font-medium">Sự cố</span>
    : <span className="text-[10px] px-2 py-0.5 rounded-full bg-green-500/15 text-green-400 font-medium">Cứu hộ</span>;
}

function SourceBadge({ source, reportedBy }: { source: IncidentSource; reportedBy: string | null }) {
  if (source === 'uav') return <span className="text-[10px] px-2 py-0.5 rounded-full font-medium bg-yellow-500/15 text-yellow-400">{reportedBy ?? 'UAV'}</span>;
  if (source === 'entity') return <span className="text-[10px] px-2 py-0.5 rounded-full font-medium bg-violet-500/15 text-violet-400">{reportedBy ?? 'Thực thể'}</span>;
  return <span className="text-[10px] px-2 py-0.5 rounded-full font-medium bg-blue-500/15 text-blue-400">Thủ công</span>;
}

function ConfirmDelete({ name, onConfirm, onCancel }: { name: string; onConfirm: () => void; onCancel: () => void }) {
  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl p-6 w-full max-w-sm shadow-2xl space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-red-500/15 flex items-center justify-center flex-shrink-0">
            <Trash2 size={18} className="text-red-400" />
          </div>
          <div>
            <p className="font-semibold text-sm">Xoá điểm này?</p>
            <p className="text-xs text-slate-400 mt-0.5 line-clamp-2">{name}</p>
          </div>
        </div>
        <p className="text-xs text-slate-500">Hành động này không thể hoàn tác.</p>
        <div className="flex gap-2 pt-1">
          <button onClick={onCancel} className="flex-1 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-sm transition-colors">Huỷ</button>
          <button onClick={onConfirm} className="flex-1 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-sm font-medium transition-colors">Xoá</button>
        </div>
      </div>
    </div>
  );
}

type FilterType = 'all' | 'incident' | 'rescue';
const EMPTY_FORM = { name: '', type: 'rescue' as IncidentType, description: '' };

interface Props { onBack: () => void; onChanged?: () => void; }

export function IncidentsPage({ onBack, onChanged }: Props) {
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<FilterType>('all');
  const [placing, setPlacing] = useState(false);
  const [pendingPos, setPending] = useState<[number, number] | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [selected, setSelected] = useState<Incident | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Incident | null>(null);
  const [mobileView, setMobileView] = useState<'map' | 'list'>('map');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const r = await fetch(`${API_BASE}/incidents`);
      const d = await r.json();
      if (Array.isArray(d)) setIncidents(d);
    } catch { setError('Không thể tải dữ liệu'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const filtered = incidents.filter(i => filter === 'all' || i.type === filter);
  const activeCount = incidents.filter(i => i.status === 'active').length;
  const incidentCount = incidents.filter(i => i.type === 'incident' && i.status === 'active').length;
  const rescueCount = incidents.filter(i => i.type === 'rescue' && i.status === 'active').length;

  const handlePlace = (lat: number, lng: number) => { setPending([lat, lng]); setPlacing(false); };

  const handleSave = async () => {
    if (!form.name.trim()) { setError('Tên không được trống'); return; }
    if (!pendingPos) { setError('Chưa chọn vị trí trên bản đồ'); return; }
    setSaving(true); setError('');
    try {
      const r = await fetch(`${API_BASE}/incidents`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: form.name.trim(), lat: pendingPos[0], lng: pendingPos[1], type: form.type, description: form.description.trim() || null }),
      });
      if (!r.ok) throw new Error(await r.text());
      await load(); onChanged?.(); setForm(EMPTY_FORM); setPending(null);
    } catch (e: any) { setError(e.message ?? 'Tạo thất bại'); }
    finally { setSaving(false); }
  };

  const handleResolve = async (id: number) => {
    try {
      await fetch(`${API_BASE}/incidents/${id}/resolve`, { method: 'PATCH' });
      setIncidents(prev => prev.map(i => i.id === id ? { ...i, status: 'resolved' as IncidentStatus, resolvedAt: new Date().toISOString() } : i));
      if (selected?.id === id) setSelected(s => s ? { ...s, status: 'resolved' } : null);
      onChanged?.();
    } catch { setError('Không thể đóng sự cố'); }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    try {
      const r = await fetch(`${API_BASE}/incidents/${deleteTarget.id}`, { method: 'DELETE' });
      if (!r.ok) throw new Error(await r.text());
      setIncidents(prev => prev.filter(i => i.id !== deleteTarget.id));
      if (selected?.id === deleteTarget.id) setSelected(null);
      onChanged?.();
    } catch (e: any) { setError(e.message ?? 'Xoá thất bại'); }
    finally { setDeleteTarget(null); }
  };

  const ListContent = (
    <>
      <div className="flex border-b border-slate-800 shrink-0">
        {([
          { key: 'all', label: `Tất cả (${incidents.length})` },
          { key: 'incident', label: `Sự cố (${incidents.filter(i => i.type === 'incident').length})` },
          { key: 'rescue', label: `Cứu hộ (${incidents.filter(i => i.type === 'rescue').length})` },
        ] as { key: FilterType; label: string }[]).map(tab => (
          <button key={tab.key} onClick={() => setFilter(tab.key)}
            className={`flex-1 py-2.5 text-xs font-medium transition-colors border-b-2 ${filter === tab.key ? 'border-blue-500 text-blue-400' : 'border-transparent text-slate-400 hover:text-slate-300'}`}>
            {tab.label}
          </button>
        ))}
      </div>

      <div className="px-3 py-2 border-b border-slate-800 flex flex-wrap gap-2 shrink-0">
        <span className="flex items-center gap-1 text-[10px] text-slate-400"><div className="w-2.5 h-2.5 rounded-full bg-yellow-400" /> UAV phát hiện</span>
        <span className="flex items-center gap-1 text-[10px] text-slate-400"><div className="w-2.5 h-2.5 rounded-full bg-red-500" /> Sự cố thủ công</span>
        <span className="flex items-center gap-1 text-[10px] text-slate-400"><div className="w-2.5 h-2.5 rounded-full bg-green-500" /> Điểm cứu hộ</span>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {filtered.length === 0
          ? <p className="text-slate-500 text-xs text-center py-8">Chưa có dữ liệu</p>
          : filtered.map(inc => (
            <div key={inc.id} onClick={() => setSelected(inc)}
              className={`p-3 rounded-xl border cursor-pointer transition-all ${selected?.id === inc.id ? 'border-blue-500/50 bg-blue-500/5' : inc.status === 'resolved' ? 'border-slate-800 bg-slate-900/40 opacity-50' : inc.type === 'incident' ? 'border-red-500/20 bg-slate-800/60 hover:bg-slate-800' : 'border-green-500/20 bg-slate-800/60 hover:bg-slate-800'}`}>
              <div className="flex items-center gap-1.5 mb-1.5 flex-wrap">
                <TypeBadge type={inc.type} />
                <SourceBadge source={inc.source} reportedBy={inc.reportedBy} />
                {inc.status === 'resolved' && <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-500/20 text-slate-500">Đã đóng</span>}
              </div>
              <p className="text-sm font-medium truncate">{inc.name}</p>
              {inc.description && <p className="text-[10px] text-slate-400 truncate mt-0.5">{inc.description}</p>}
              <div className="flex items-center justify-between mt-1.5">
                <p className="text-[10px] text-slate-500 font-mono">{inc.lat.toFixed(4)}, {inc.lng.toFixed(4)}</p>
                <p className="text-[10px] text-slate-500">{new Date(inc.createdAt).toLocaleTimeString('vi-VN')}</p>
              </div>
              <div className="flex gap-1.5 mt-2">
                {inc.status === 'active' && (
                  <button onClick={e => { e.stopPropagation(); handleResolve(inc.id); }}
                    className="flex items-center gap-1 px-2 py-1 rounded bg-green-600/15 hover:bg-green-600/25 text-green-400 text-[10px] transition-colors">
                    <CheckCircle size={10} /> Đã xử lý
                  </button>
                )}
                <button onClick={e => { e.stopPropagation(); setDeleteTarget(inc); }}
                  className="flex items-center gap-1 px-2 py-1 rounded bg-red-600/15 hover:bg-red-600/25 text-red-400 text-[10px] transition-colors">
                  <Trash2 size={10} /> Xoá
                </button>
              </div>
            </div>
          ))
        }
      </div>

      {selected && (
        <div className="border-t border-slate-700 p-3 bg-slate-900/80 shrink-0">
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs font-semibold text-slate-300">Chi tiết</p>
            <button onClick={() => setDeleteTarget(selected)}
              className="flex items-center gap-1 px-2 py-1 rounded bg-red-600/15 hover:bg-red-600/25 text-red-400 text-[10px] transition-colors">
              <Trash2 size={10} /> Xoá
            </button>
          </div>
          <div className="space-y-1 text-xs text-slate-400">
            <p><span className="text-slate-300">Tên:</span> {selected.name}</p>
            <p><span className="text-slate-300">Tạo bởi:</span> {selected.reportedBy ?? 'Chỉ huy'}</p>
            <p><span className="text-slate-300">Tọa độ:</span> {selected.lat.toFixed(5)}, {selected.lng.toFixed(5)}</p>
            <p><span className="text-slate-300">Tạo lúc:</span> {new Date(selected.createdAt).toLocaleString('vi-VN')}</p>
            {selected.resolvedAt && <p><span className="text-slate-300">Đóng lúc:</span> {new Date(selected.resolvedAt).toLocaleString('vi-VN')}</p>}
          </div>
        </div>
      )}
    </>
  );

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col">
      {deleteTarget && <ConfirmDelete name={deleteTarget.name} onConfirm={handleDeleteConfirm} onCancel={() => setDeleteTarget(null)} />}

      <div className="flex items-center justify-between px-3 sm:px-4 py-3 border-b border-slate-800 gap-2 flex-wrap shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button onClick={onBack} className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 transition-colors shrink-0">
            <ChevronLeft size={20} />
          </button>
          <div className="min-w-0">
            <h1 className="text-base sm:text-xl font-bold truncate">Điểm sự cố & Cứu hộ</h1>
            <p className="text-xs text-slate-400">{activeCount} active · {incidentCount} sự cố · {rescueCount} cứu hộ</p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0 ml-auto">
          {/* Mobile tab toggle */}
          <div className="flex sm:hidden gap-1">
            <button onClick={() => setMobileView('map')}
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs border transition-colors ${mobileView === 'map' ? 'bg-blue-600 border-blue-500 text-white' : 'bg-slate-800 border-slate-700 text-slate-400'}`}>
              <Map size={12} /> Bản đồ
            </button>
            <button onClick={() => setMobileView('list')}
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs border transition-colors ${mobileView === 'list' ? 'bg-blue-600 border-blue-500 text-white' : 'bg-slate-800 border-slate-700 text-slate-400'}`}>
              <List size={12} /> DS ({incidents.length})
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
        <div className="mx-3 sm:mx-4 mt-3 p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-sm flex justify-between items-center shrink-0">
          {error}
          <button onClick={() => setError('')} className="text-red-300 hover:text-red-100 ml-2">✕</button>
        </div>
      )}

      <div className="flex flex-1 overflow-hidden">

        {/* Map panel */}
        <div className={`flex-col flex-1 overflow-hidden ${mobileView === 'list' ? 'hidden sm:flex' : 'flex'}`}>
          {/* Toolbar */}
          <div className="flex flex-wrap items-center gap-2 px-3 sm:px-4 py-2.5 border-b border-slate-800 bg-slate-900 shrink-0">
            <select value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value as IncidentType }))}
              className="bg-slate-800 border border-slate-600 rounded-lg px-2.5 py-1.5 text-sm focus:outline-none focus:border-blue-500">
              <option value="rescue">Điểm cứu hộ</option>
              <option value="incident">Điểm sự cố</option>
            </select>
            <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Tên điểm..."
              className="flex-1 min-w-[120px] bg-slate-800 border border-slate-600 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:border-blue-500" />
            <input value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="Mô tả (tuỳ chọn)"
              className="w-full sm:w-40 bg-slate-800 border border-slate-600 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:border-blue-500" />
            <div className="flex gap-2 w-full sm:w-auto">
              <button onClick={() => { setPlacing(p => !p); setPending(null); }}
                className={`flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${placing ? 'bg-amber-500 text-black' : 'bg-blue-600 hover:bg-blue-500 text-white'}`}>
                <MapPin size={14} />{placing ? 'Đang chọn...' : 'Chọn vị trí'}
              </button>
              {pendingPos && !placing && (
                <button onClick={handleSave} disabled={saving}
                  className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-green-600 hover:bg-green-500 text-sm font-medium disabled:opacity-50">
                  <Plus size={14} />{saving ? 'Lưu...' : 'Lưu điểm'}
                </button>
              )}
            </div>
          </div>

          {placing && <div className="px-4 py-2 bg-amber-500/10 border-b border-amber-500/20 text-amber-400 text-xs shrink-0">Click trên bản đồ để đặt điểm</div>}
          {pendingPos && !placing && <div className="px-4 py-2 bg-green-500/10 border-b border-green-500/20 text-green-400 text-xs shrink-0">Vị trí: {pendingPos[0].toFixed(5)}, {pendingPos[1].toFixed(5)} — Điền tên rồi nhấn "Lưu điểm"</div>}

          <div className="flex-1">
            <MapContainer center={COMMAND_POS} zoom={13} style={{ height: '100%', width: '100%' }}>
              <TileLayer url="https://{s}.google.com/vt/lyrs=s,h&x={x}&y={y}&z={z}" subdomains={['mt0', 'mt1', 'mt2', 'mt3']} attribution="&copy; Google Maps Satellite" />
              <PlaceClickHandler active={placing} onPlace={handlePlace} />
              {pendingPos && (
                <Marker position={pendingPos} icon={makeIcon(form.type, 'manual', 'active')}>
                  <Popup><p className="text-xs font-bold">{form.name || '(chưa đặt tên)'}</p><p className="text-[10px] text-slate-400">Chờ lưu...</p></Popup>
                </Marker>
              )}
              {filtered.map(inc => (
                <Marker key={inc.id} position={[inc.lat, inc.lng]} icon={makeIcon(inc.type, inc.source, inc.status)} eventHandlers={{ click: () => setSelected(inc) }}>
                  <Popup>
                    <div className="text-xs space-y-1.5 min-w-[180px]">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <TypeBadge type={inc.type} />
                        <SourceBadge source={inc.source} reportedBy={inc.reportedBy} />
                        {inc.status === 'resolved' && <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-500/20 text-slate-400">Đã đóng</span>}
                      </div>
                      <p className="font-bold text-sm">{inc.name}</p>
                      {inc.description && <p className="text-slate-400">{inc.description}</p>}
                      {inc.reportedBy && <p className="text-slate-500">Bởi: {inc.reportedBy}</p>}
                      <p className="text-slate-500 text-[10px]">{new Date(inc.createdAt).toLocaleString('vi-VN')}</p>
                      <div className="flex gap-1.5 mt-1">
                        {inc.status === 'active' && (
                          <button onClick={() => handleResolve(inc.id)}
                            className="flex items-center gap-1 px-2 py-1 rounded bg-green-600/20 hover:bg-green-600/30 text-green-400 text-[10px] transition-colors">
                            <CheckCircle size={10} /> Đã xử lý
                          </button>
                        )}
                        <button onClick={e => { e.stopPropagation(); setDeleteTarget(inc); }}
                          className="flex items-center gap-1 px-2 py-1 rounded bg-red-600/20 hover:bg-red-600/30 text-red-400 text-[10px] transition-colors">
                          <Trash2 size={10} /> Xoá
                        </button>
                      </div>
                    </div>
                  </Popup>
                </Marker>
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