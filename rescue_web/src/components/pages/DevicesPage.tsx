import { useState, useEffect, useCallback } from 'react';
import {
  Plus, RefreshCw, Power, PowerOff,
  ChevronLeft, Pencil, Check, X, Trash2,
  Target, MapPin, CheckCircle2, XCircle, ClipboardList,
} from 'lucide-react';
import { API_BASE } from '../../constants/ws';
import type { DeviceTask, Incident } from '../../types';

type DeviceType = 'ambulance' | 'uav' | 'rescuer';

interface Device {
  id: string;
  type: DeviceType;
  description: string;
  active: boolean;
}

interface CreateForm { id: string; type: DeviceType; description: string }
interface EditForm { description: string }

const TYPE_LABEL: Record<DeviceType, string> = {
  ambulance: 'Xe cứu thương',
  uav: 'UAV',
  rescuer: 'Nhân viên cứu hộ',
};

const TYPE_COLOR: Record<DeviceType, string> = {
  ambulance: 'bg-red-500',
  uav: 'bg-violet-600',
  rescuer: 'bg-green-500',
};

const TYPE_PREFIX: Record<DeviceType, string> = {
  ambulance: 'AMB',
  uav: 'UAV',
  rescuer: 'RES',
};

const DEFAULT_FORM: CreateForm = { id: '', type: 'ambulance', description: '' };

function Field({ label, value, onChange, placeholder, hint, readOnly }: {
  label: string;
  value: string;
  onChange?: (v: string) => void;
  placeholder?: string;
  hint?: string;
  readOnly?: boolean;
}) {
  return (
    <div>
      <label className="text-xs text-slate-400 mb-1 block">{label}</label>
      <input
        value={value}
        readOnly={readOnly}
        onChange={(e) => onChange?.(e.target.value)}
        placeholder={placeholder}
        className={`w-full border rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:border-blue-500
          ${readOnly
            ? 'bg-slate-900 border-slate-700 text-slate-500 cursor-not-allowed'
            : 'bg-slate-800 border-slate-600 text-white'
          }`}
      />
      {hint && <p className="text-[10px] text-slate-500 mt-1">{hint}</p>}
    </div>
  );
}

function ConfirmDelete({ device, onConfirm, onCancel }: {
  device: Device;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl p-6 w-80 shadow-2xl space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-red-500/15 flex items-center justify-center flex-shrink-0">
            <Trash2 size={18} className="text-red-400" />
          </div>
          <div>
            <p className="font-semibold text-sm">Xoá thiết bị này?</p>
            <p className="text-xs text-slate-400 mt-0.5 font-mono">{device.id}</p>
            <p className="text-[10px] text-slate-500 mt-0.5">{device.description || TYPE_LABEL[device.type]}</p>
          </div>
        </div>
        <p className="text-xs text-slate-500">
          Thiết bị sẽ bị xoá khỏi hệ thống. Hành động này không thể hoàn tác.
        </p>
        <div className="flex gap-2 pt-1">
          <button
            onClick={onCancel}
            className="flex-1 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-sm transition-colors"
          >
            Huỷ
          </button>
          <button
            onClick={onConfirm}
            className="flex-1 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-sm font-medium transition-colors"
          >
            Xoá
          </button>
        </div>
      </div>
    </div>
  );
}

function AssignTaskDialog({ device, incidents, onAssign, onClose }: {
  device: Device;
  incidents: Incident[];
  onAssign: (incidentId: number) => Promise<void>;
  onClose: () => void;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  const assignable = incidents.filter(i => i.type === 'rescue');

  const handleAssign = async () => {
    if (!selected) return;
    setSaving(true);
    await onAssign(selected);
    setSaving(false);
  };

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl p-6 w-96 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Target size={16} className="text-blue-400" />
            <span className="font-semibold text-sm">Giao nhiệm vụ</span>
          </div>
          <button onClick={onClose} className="p-1 rounded hover:bg-slate-700 text-slate-400">
            <X size={16} />
          </button>
        </div>

        <div className="flex items-center gap-2 mb-4 p-3 rounded-lg bg-slate-800 border border-slate-700">
          <div className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${TYPE_COLOR[device.type]}`} />
          <span className="font-mono text-sm font-medium">{device.id}</span>
          <span className="text-xs text-slate-400">— {TYPE_LABEL[device.type]}</span>
        </div>

        <p className="text-xs text-slate-400 mb-2">Chọn điểm cứu hộ:</p>
        {assignable.length === 0 ? (
          <div className="text-center py-6 text-slate-500 text-xs">
            Không có điểm cứu hộ nào đang active
          </div>
        ) : (
          <div className="space-y-2 max-h-64 overflow-y-auto pr-1 mb-4">
            {assignable.map((inc) => (
              <button
                key={inc.id}
                onClick={() => setSelected(inc.id)}
                className={`w-full text-left p-3 rounded-xl border transition-all ${selected === inc.id
                  ? 'border-blue-500 bg-blue-500/10'
                  : 'border-slate-700 bg-slate-800/50 hover:bg-slate-800'
                  }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <MapPin size={13} className="text-green-400" />
                    <span className="text-sm font-medium">{inc.name}</span>
                  </div>
                  <span className="text-[10px] text-slate-400">🟢 Điểm cứu hộ</span>
                </div>
                {inc.lat != null && inc.lng != null && (
                  <p className="text-[11px] text-slate-500 mt-1 pl-5">
                    {inc.lat.toFixed(5)}, {inc.lng.toFixed(5)}
                  </p>
                )}
              </button>
            ))}
          </div>
        )}

        <div className="flex gap-2">
          <button
            onClick={handleAssign}
            disabled={!selected || saving}
            className="flex-1 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-sm font-medium transition-colors flex items-center justify-center gap-1.5"
          >
            {saving
              ? <RefreshCw size={13} className="animate-spin" />
              : <Check size={13} />
            }
            {saving ? 'Đang giao...' : 'Giao nhiệm vụ'}
          </button>
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-sm transition-colors"
          >
            Huỷ
          </button>
        </div>
      </div>
    </div>
  );
}

interface Props { onBack: () => void; onChanged?: () => void; onTaskRoute?: (deviceId: string, destLat: number, destLng: number) => void }

export function DevicesPage({ onBack, onChanged, onTaskRoute }: Props) {
  const [devices, setDevices] = useState<Device[]>([]);
  const [loading, setLoading] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<CreateForm>(DEFAULT_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<EditForm>({ description: '' });
  const [editSaving, setEditSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Device | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [taskMap, setTaskMap] = useState<Map<string, DeviceTask>>(new Map());
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [assignTarget, setAssignTarget] = useState<Device | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch(`${API_BASE}/devices`);
      const d = await r.json();
      if (Array.isArray(d)) setDevices(d);
    } catch {
      setError('Không thể tải danh sách thiết bị');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadTasks = useCallback(async () => {
    try {
      const r = await fetch(`${API_BASE}/tasks/active`);
      const d: DeviceTask[] = await r.json();
      if (!Array.isArray(d)) return;
      setTaskMap(new Map(d.map(t => [t.deviceId, t])));
    } catch { }
  }, []);

  const loadIncidents = useCallback(async () => {
    try {
      const r = await fetch(`${API_BASE}/incidents/active`);
      const d: Incident[] = await r.json();
      if (Array.isArray(d)) setIncidents(d);
    } catch { }
  }, []);

  useEffect(() => {
    load();
    loadTasks();
    loadIncidents();
  }, [load, loadTasks, loadIncidents]);

  const handleAssign = async (incidentId: number) => {
    if (!assignTarget) return;
    await fetch(`${API_BASE}/tasks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: assignTarget.id, incidentId }),
    });
    const inc = incidents.find(i => i.id === incidentId)
    if (inc && onTaskRoute) {
      onTaskRoute(assignTarget.id, inc.lat, inc.lng)
    }
    await loadTasks();
    setAssignTarget(null);
  };

  const handleCompleteTask = async (taskId: number) => {
    await fetch(`${API_BASE}/tasks/${taskId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'completed' }),
    });
    await loadTasks();
  };

  const handleCancelTask = async (taskId: number) => {
    await fetch(`${API_BASE}/tasks/${taskId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'cancelled' }),
    });
    await loadTasks();
  };

  const handleTypeChange = (type: DeviceType) => {
    const prefix = TYPE_PREFIX[type];
    const count = devices.filter(d => d.id.startsWith(prefix)).length + 1;
    setForm(f => ({ ...f, type, id: `${prefix}_${String(count).padStart(2, '0')}` }));
  };

  const handleCreate = async () => {
    if (!form.id.trim()) { setError('ID không được trống'); return; }
    if (!form.description.trim()) { setError('Mô tả không được trống'); return; }
    setSaving(true); setError('');
    try {
      const r = await fetch(`${API_BASE}/devices`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: form.id.toUpperCase().trim(),
          type: form.type,
          description: form.description.trim(),
        }),
      });
      if (!r.ok) throw new Error(await r.text());
      await load();
      window.dispatchEvent(new CustomEvent('devices-changed'));
      onChanged?.();
      setShowForm(false);
      setForm(DEFAULT_FORM);
    } catch (e: any) {
      setError(e.message ?? 'Tạo thiết bị thất bại');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (device: Device) => {
    try {
      await fetch(`${API_BASE}/devices/${device.id}/active`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: !device.active }),
      });
      setDevices(prev => prev.map(d =>
        d.id === device.id ? { ...d, active: !d.active } : d
      ));
      onChanged?.();
    } catch {
      setError('Không thể cập nhật trạng thái');
    }
  };

  const startEdit = (device: Device) => {
    setEditingId(device.id);
    setEditForm({ description: device.description });
  };
  const cancelEdit = () => { setEditingId(null); setEditForm({ description: '' }); };

  const saveEdit = async (id: string) => {
    setEditSaving(true);
    try {
      const r = await fetch(`${API_BASE}/devices/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ description: editForm.description.trim() }),
      });
      if (!r.ok) throw new Error(await r.text());
      setDevices(prev => prev.map(d =>
        d.id === id ? { ...d, description: editForm.description } : d
      ));
      setEditingId(null);
    } catch (e: any) {
      setError(e.message ?? 'Cập nhật thất bại');
    } finally {
      setEditSaving(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true); setError('');
    try {
      const r = await fetch(
        `${API_BASE}/devices/delete-device/${deleteTarget.id}`,
        { method: 'DELETE' },
      );
      if (!r.ok) throw new Error(await r.text());
      setDevices(prev => prev.filter(d => d.id !== deleteTarget.id));
      if (editingId === deleteTarget.id) cancelEdit();
      window.dispatchEvent(new CustomEvent('devices-changed'));
      onChanged?.();
    } catch (e: any) {
      setError(e.message ?? 'Xoá thất bại');
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-white p-6">
      {deleting && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl px-8 py-6 flex items-center gap-3">
            <RefreshCw size={18} className="animate-spin text-blue-400" />
            <span className="text-sm text-slate-300">Đang xoá thiết bị...</span>
          </div>
        </div>
      )}

      {deleteTarget && (
        <ConfirmDelete
          device={deleteTarget}
          onConfirm={handleDeleteConfirm}
          onCancel={() => setDeleteTarget(null)}
        />
      )}

      {assignTarget && (
        <AssignTaskDialog
          device={assignTarget}
          incidents={incidents}
          onAssign={handleAssign}
          onClose={() => setAssignTarget(null)}
        />
      )}

      <div className="flex items-center justify-between mb-6 gap-3 flex-wrap">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={onBack}
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 transition-colors shrink-0"
          >
            <ChevronLeft size={20} />
          </button>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold truncate">Quản lý thiết bị</h1>
            <p className="text-xs text-slate-400">
              {devices.filter(d => d.active).length}/{devices.length} đang hoạt động
              {' · '}
              {taskMap.size} đang có nhiệm vụ
            </p>
          </div>
        </div>
        <div className="flex gap-2 shrink-0">
          <button
            onClick={() => { load(); loadTasks(); }}
            disabled={loading}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-sm transition-colors"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span className="hidden sm:inline">Làm mới</span>
          </button>
          <button
            onClick={() => { setShowForm(true); setError(''); handleTypeChange('ambulance'); }}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-sm transition-colors"
          >
            <Plus size={14} />
            <span className="hidden xs:inline">Thêm</span>
            <span className="hidden sm:inline"> thiết bị</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-4 p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-sm flex justify-between items-center">
          {error}
          <button onClick={() => setError('')}><X size={14} /></button>
        </div>
      )}

      {showForm && (
        <div className="mb-6 p-5 rounded-2xl border border-slate-700 bg-slate-900">
          <h2 className="font-semibold mb-4 text-sm text-slate-300">Thêm thiết bị mới</h2>
          <div className="grid grid-cols-2 gap-3 mb-3">
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Loại thiết bị *</label>
              <select
                value={form.type}
                onChange={(e) => handleTypeChange(e.target.value as DeviceType)}
                className="w-full bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
              >
                <option value="ambulance">Xe cứu thương</option>
                <option value="uav">UAV</option>
                <option value="rescuer">Nhân viên cứu hộ</option>
              </select>
            </div>
            <Field
              label="ID thiết bị *"
              value={form.id}
              onChange={(v) => setForm(f => ({ ...f, id: v.toUpperCase() }))}
              placeholder="AMB_03..."
              hint="Tự sinh theo loại, có thể sửa"
            />
            <div className="col-span-2">
              <Field
                label="Mô tả *"
                value={form.description}
                onChange={(v) => setForm(f => ({ ...f, description: v }))}
                placeholder="Xe cứu thương số 3 – tiếp cận từ phía nam"
              />
            </div>
          </div>
          <div className="flex gap-2">
            <button
              onClick={handleCreate}
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-sm font-medium transition-colors disabled:opacity-50"
            >
              {saving ? 'Đang lưu...' : 'Tạo thiết bị'}
            </button>
            <button
              onClick={() => { setShowForm(false); setForm(DEFAULT_FORM); setError(''); }}
              className="px-4 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-sm transition-colors"
            >
              Huỷ
            </button>
          </div>
        </div>
      )}

      <div className="space-y-3">
        {loading && devices.length === 0 ? (
          <p className="text-slate-500 text-sm text-center py-8">Đang tải...</p>
        ) : devices.length === 0 ? (
          <p className="text-slate-500 text-sm text-center py-8">
            Chưa có thiết bị. Chạy simulator hoặc nhấn "Thêm thiết bị".
          </p>
        ) : (
          devices.map((d) => {
            const isEditing = editingId === d.id;
            const task = taskMap.get(d.id);
            const taskInc = task?.incident ?? null;

            return (
              <div
                key={d.id}
                className={`rounded-xl border transition-all ${d.active
                  ? 'bg-slate-800/60 border-slate-700'
                  : 'bg-slate-900/40 border-slate-800 opacity-60'
                  }`}
              >
                <div className="flex items-center justify-between p-4">
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <div className={`w-3 h-3 rounded-full flex-shrink-0 ${TYPE_COLOR[d.type]} ${!d.active ? 'opacity-40' : ''}`} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-medium text-sm">{d.id}</span>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-700 text-slate-300">
                          {TYPE_LABEL[d.type]}
                        </span>
                        {!d.active && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-red-900/50 text-red-400">
                            Tắt
                          </span>
                        )}
                        {task && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-900/50 text-blue-300 flex items-center gap-1">
                            <ClipboardList size={9} /> Đang có nhiệm vụ
                          </span>
                        )}
                      </div>
                      {!isEditing && (
                        <p className="text-xs text-slate-400 mt-0.5 truncate">
                          {d.description || '—'}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-shrink-0 ml-3">
                    {d.active && d.type !== 'uav' && (
                      <button
                        onClick={() => { setAssignTarget(d); loadIncidents(); }}
                        className="p-2 rounded-lg bg-blue-500/10 hover:bg-blue-500/20 text-blue-400 transition-colors"
                        title="Giao nhiệm vụ"
                      >
                        <Target size={14} />
                      </button>
                    )}
                    {!isEditing && (
                      <button
                        onClick={() => startEdit(d)}
                        className="p-2 rounded-lg bg-slate-700/50 hover:bg-slate-600 text-slate-300 transition-colors"
                        title="Sửa thông tin"
                      >
                        <Pencil size={14} />
                      </button>
                    )}
                    <button
                      onClick={() => toggleActive(d)}
                      className={`p-2 rounded-lg transition-colors ${d.active
                        ? 'bg-red-500/10 hover:bg-red-500/20 text-red-400'
                        : 'bg-green-500/10 hover:bg-green-500/20 text-green-400'
                        }`}
                      title={d.active ? 'Tắt thiết bị' : 'Bật thiết bị'}
                    >
                      {d.active ? <PowerOff size={15} /> : <Power size={15} />}
                    </button>
                    <button
                      onClick={() => setDeleteTarget(d)}
                      className="p-2 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 transition-colors"
                      title="Xoá thiết bị"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>

                {task && (
                  <div className="mx-4 mb-3 p-3 rounded-xl bg-blue-950/40 border border-blue-800/40">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 min-w-0">
                        <MapPin size={12} className="text-green-400 flex-shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-white truncate">
                            {taskInc?.name ?? `Điểm cứu hộ #${task.incidentId}`}
                          </p>
                          {taskInc?.lat != null && taskInc?.lng != null && (
                            <p className="text-[10px] text-slate-500">
                              {taskInc.lat.toFixed(5)}, {taskInc.lng.toFixed(5)}
                              {' · '}🟢 Điểm cứu hộ
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="flex gap-1.5 flex-shrink-0 ml-2">
                        <button
                          onClick={() => handleCompleteTask(task.id)}
                          className="flex items-center gap-1 px-2 py-1 rounded-lg bg-green-600/20 hover:bg-green-600/30 text-green-400 text-[10px] transition-colors"
                          title="Hoàn thành nhiệm vụ"
                        >
                          <CheckCircle2 size={11} /> Xong
                        </button>
                        <button
                          onClick={() => handleCancelTask(task.id)}
                          className="flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-700/50 hover:bg-slate-700 text-slate-400 text-[10px] transition-colors"
                          title="Huỷ nhiệm vụ"
                        >
                          <XCircle size={11} /> Huỷ
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {isEditing && (
                  <div className="px-4 pb-4 border-t border-slate-700 pt-3">
                    <div className="mb-3">
                      <Field
                        label="Mô tả"
                        value={editForm.description}
                        onChange={(v) => setEditForm(f => ({ ...f, description: v }))}
                        placeholder="Nhập mô tả..."
                      />
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => saveEdit(d.id)}
                        disabled={editSaving}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-green-600 hover:bg-green-500 text-xs font-medium transition-colors disabled:opacity-50"
                      >
                        <Check size={13} />
                        {editSaving ? 'Đang lưu...' : 'Lưu'}
                      </button>
                      <button
                        onClick={cancelEdit}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-xs transition-colors"
                      >
                        <X size={13} /> Huỷ
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}