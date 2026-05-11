import { useState } from 'react';
import { Zap, Signal, WifiOff, Eye, EyeOff, AlertTriangle } from 'lucide-react';
import { ENTITY_COLORS } from '../map/icons';
import type { Entity } from '../../types';

const SIGNAL_META = {
  good: { text: 'Ổn định', cls: 'bg-green-600' },
  weak: { text: 'Yếu', cls: 'bg-amber-500' },
  lost: { text: 'Mất KN', cls: 'bg-red-600 animate-pulse' },
};

interface TaskInfo {
  rescueLat: number;
  rescueLng: number;
  rescueName: string;
}

interface Props {
  entityList: Entity[];
  incident: { lat: number; lng: number } | null;
  taskMap: Map<string, TaskInfo>;
  sosDeviceId: string | null;
  onTaskRoute: (deviceId: string, destLat: number, destLng: number) => void;
  onClearRoute: (deviceId: string) => void;
  onPingWarning: (deviceId: string) => void;
  mobile?: boolean;
}

export function DevicesPanel({
  entityList, taskMap, sosDeviceId,
  onTaskRoute, onClearRoute, onPingWarning, mobile,
}: Props) {
  const [activeRoutes, setActiveRoutes] = useState<Set<string>>(new Set());
  const [pinging, setPinging] = useState<Set<string>>(new Set());

  const toggleRoute = (deviceId: string, task: TaskInfo) => {
    if (activeRoutes.has(deviceId)) {
      setActiveRoutes(prev => { const s = new Set(prev); s.delete(deviceId); return s; });
      onClearRoute(deviceId);
    } else {
      setActiveRoutes(prev => new Set(prev).add(deviceId));
      onTaskRoute(deviceId, task.rescueLat, task.rescueLng);
    }
  };

  const handlePing = (deviceId: string) => {
    if (pinging.has(deviceId)) return;
    setPinging(prev => new Set(prev).add(deviceId));
    onPingWarning(deviceId);
    setTimeout(() => {
      setPinging(prev => { const s = new Set(prev); s.delete(deviceId); return s; });
    }, 5000);
  };

  const listContent = (
    <div
      className="space-y-2 overflow-y-auto pr-1"
      style={{ maxHeight: mobile ? '40vh' : '60vh' }}
    >
      {entityList.length === 0 ? (
        <p className="text-xs text-slate-500 italic text-center py-4">
          Đang chờ dữ liệu từ simulator...
        </p>
      ) : (
        entityList.map((e) => {
          const sig = SIGNAL_META[e.signal];
          const SigIcon = e.signal === 'lost' ? WifiOff : Signal;
          const task = taskMap.get(e.id);
          const isActive = activeRoutes.has(e.id);
          const isSos = e.id === sosDeviceId;
          const isPinging = pinging.has(e.id);
          const isGroundUnit = e.type !== 'uav';

          return (
            <div
              key={e.id}
              className={`flex flex-col gap-1 p-3 rounded-xl border transition-all ${isSos
                  ? 'border-red-500 bg-red-900/40 ring-2 ring-red-500'
                  : e.inDanger
                    ? 'bg-red-900/30 border-red-500/50'
                    : 'bg-slate-800/40 border-slate-700/50 hover:bg-slate-800/80'
                }`}
              style={isSos ? { animation: 'sos-blink 0.7s ease-in-out infinite' } : undefined}
            >
              <div className="flex justify-between items-center">
                <div className="flex items-center gap-2">
                  <div className="w-2.5 h-2.5 rounded-full" style={{ background: ENTITY_COLORS[e.type] }} />
                  <span className="text-xs font-mono font-medium">{e.id}</span>
                  {isSos && (
                    <span className="text-[10px] font-bold text-red-300 tracking-widest animate-pulse">
                      🆘 SOS
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <SigIcon
                    size={12}
                    className={
                      e.signal === 'good' ? 'text-green-400' :
                        e.signal === 'weak' ? 'text-amber-400 animate-pulse' :
                          'text-red-400 animate-pulse'
                    }
                  />
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full text-white ${sig.cls}`}>
                    {sig.text}
                  </span>
                </div>
              </div>

              <div className="flex gap-3 text-[11px] text-slate-400 pl-4 flex-wrap">
                <span>{e.speed} km/h</span>
                <span>•</span>
                <span>{e.distToIncident.toFixed(2)} km đến điểm cứu hộ</span>
                {e.inDanger && <span className="text-red-400 font-medium">• Nguy hiểm!</span>}
              </div>

              <div className="flex items-center gap-2 pl-4 mt-1 flex-wrap">
                {isGroundUnit && (
                  <button
                    onClick={() => handlePing(e.id)}
                    disabled={isPinging}
                    className={`flex items-center gap-1 text-[10px] px-2 py-1 rounded-lg border transition-all ${isPinging
                        ? 'border-slate-700 text-slate-600 cursor-not-allowed'
                        : 'border-red-500/50 text-red-400 hover:bg-red-500/10 hover:text-red-300'
                      }`}
                    title="Gửi cảnh báo nguy hiểm đến thiết bị"
                  >
                    <AlertTriangle size={9} />
                    {isPinging ? 'Đã gửi...' : 'Cảnh báo'}
                  </button>
                )}

                {task && !e.inDanger && (
                  <button
                    onClick={() => toggleRoute(e.id, task)}
                    className={`flex items-center gap-1 text-[10px] transition-colors ${isActive
                        ? 'text-yellow-300 hover:text-yellow-100'
                        : 'text-slate-500 hover:text-yellow-400'
                      }`}
                  >
                    {isActive ? <Eye size={10} /> : <EyeOff size={10} />}
                    {isActive ? `Ẩn đường → ${task.rescueName}` : `Gợi ý đường → ${task.rescueName}`}
                  </button>
                )}
              </div>
            </div>
          );
        })
      )}
    </div>
  );

  if (mobile) {
    return (
      <div className="w-full p-4">
        <h3 className="text-sm font-semibold mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Zap size={16} className="text-amber-400" />
            THIẾT BỊ ĐANG HOẠT ĐỘNG
          </div>
          <span className="text-xs bg-slate-800 px-2 py-0.5 rounded-full">{entityList.length}</span>
        </h3>
        {listContent}
      </div>
    );
  }

  return (
    <div className="absolute right-4 top-28 z-[1000] w-80 glass-panel p-5 rounded-2xl shadow-2xl">
      <h3 className="text-sm font-semibold mb-4 border-b border-slate-800 pb-3 flex justify-between items-center">
        <div className="flex items-center gap-2">
          <Zap size={18} className="text-amber-400" />
          THIẾT BỊ ĐANG HOẠT ĐỘNG
        </div>
        <span className="text-xs bg-slate-800 px-2.5 py-1 rounded-full">{entityList.length} thiết bị</span>
      </h3>
      {listContent}
    </div>
  );
}