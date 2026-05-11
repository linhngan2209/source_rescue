import { AlertTriangle } from 'lucide-react';
import { ALERT_STYLE, AlertType, TYPE_LABEL, type AlertLog } from '../../types';

interface Props {
  alerts: AlertLog[];
  dangerCount: number;
  mobile?: boolean;
}

export function AlertsPanel({ alerts, dangerCount, mobile }: Props) {
  const logContent = (
    <div className="space-y-2 overflow-y-auto pr-1" style={{ maxHeight: mobile ? '40vh' : '18rem' }}>
      {alerts.length === 0 ? (
        <p className="text-xs text-slate-500 italic">Chưa có cảnh báo...</p>
      ) : (
        alerts.map((a) => (
          <div
            key={a.id}
            className={`text-xs border rounded-lg px-3 py-2 ${ALERT_STYLE[a.type as AlertType] ?? 'bg-slate-500/10 border-slate-500/20 text-slate-300'}`}
          >
            <span className="font-mono font-medium">{a.deviceId}</span>{' '}
            {TYPE_LABEL[a.type as AlertType] ?? a.type}
            {a.zoneName && <span className="text-slate-400"> ({a.zoneName})</span>}
            <div className="text-[10px] text-slate-500 mt-0.5">{a.time}</div>
          </div>
        ))
      )}
    </div>
  );

  if (mobile) {
    return (
      <div className="w-full p-4">
        <h3 className="text-sm font-semibold mb-3 flex items-center gap-2 text-red-300">
          <AlertTriangle size={16} /> NHẬT KÝ CẢNH BÁO
        </h3>
        {logContent}
      </div>
    );
  }

  return (
    <>
      {dangerCount > 0 && (
        <div className="absolute top-20 left-1/2 -translate-x-1/2 z-[2000] bg-red-600/90 text-white px-8 py-3 rounded-full border-2 border-white animate-bounce shadow-2xl flex items-center gap-4">
          <AlertTriangle className="animate-pulse" size={28} />
          <div className="text-center">
            <h2 className="font-bold text-xl uppercase">Cảnh báo vùng nguy hiểm</h2>
            <p className="text-sm">{dangerCount} thực thể cần hỗ trợ ngay!</p>
          </div>
          <AlertTriangle className="animate-pulse" size={28} />
        </div>
      )}

      <div className="absolute left-4 top-28 z-[1000] w-80 glass-panel p-5 rounded-2xl shadow-2xl">
        <h3 className="text-sm font-semibold mb-3 flex items-center gap-2 text-red-300">
          <AlertTriangle size={16} /> NHẬT KÝ CẢNH BÁO
        </h3>
        {logContent}
      </div>
    </>
  );
}