import { useEffect, useRef } from 'react';
import { Marker, Popup } from 'react-leaflet';
import L from 'leaflet';
import { createEntityIcon, ENTITY_COLORS } from './icons';
import { INTERPOLATION_DURATION } from '../../constants/ws';
import type { Entity } from '../../types';

function easeInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

const SIGNAL_LABEL = { good: 'Ổn định', weak: 'Yếu', lost: 'Mất kết nối' };

const UAV_STATUS_LABEL: Record<string, { label: string; cls: string }> = {
  patrolling: { label: 'Tuần tra',  cls: 'text-blue-400' },
  incident:   { label: 'Báo sự cố', cls: 'text-red-400'  },
  returning:  { label: 'Quay về',   cls: 'text-amber-400' },
};

function BatteryBar({ value }: { value: number }) {
  const color = value > 50 ? '#22c55e' : value > 20 ? '#f59e0b' : '#ef4444';
  return (
    <div className="flex items-center gap-1.5">
      <div className="flex-1 h-1.5 rounded-full bg-slate-600 overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{ width: `${value}%`, background: color }}
        />
      </div>
      <span className="text-[10px] font-mono w-7 text-right" style={{ color }}>
        {value}%
      </span>
    </div>
  );
}

function createSosIcon(): L.DivIcon {
  return L.divIcon({
    className: '',
    html: `
      <div style="
        width: 28px; height: 28px;
        border-radius: 50%;
        background: #ef4444;
        border: 3px solid #fff;
        box-shadow: 0 0 0 2px #ef4444;
        display: flex; align-items: center; justify-content: center;
        font-size: 13px; line-height: 1;
      ">🆘</div>
    `,
    iconSize:   [28, 28],
    iconAnchor: [14, 14],
  });
}

interface Props {
  entity: Entity;
  isSos:  boolean;
}

export function MovingMarker({ entity, isSos }: Props) {
  const markerRef  = useRef<L.Marker>(null);
  const animRef    = useRef<number>(0);
  const currentPos = useRef<[number, number]>(entity.pos);
  const startPos   = useRef<[number, number]>(entity.pos);
  const targetPos  = useRef<[number, number]>(entity.pos);
  const startTime  = useRef<number>(performance.now());

  useEffect(() => {
    startPos.current  = currentPos.current;
    targetPos.current = entity.pos;
    startTime.current = performance.now();
    cancelAnimationFrame(animRef.current);

    const animate = (now: number) => {
      const t    = Math.min((now - startTime.current) / INTERPOLATION_DURATION, 1);
      const ease = easeInOut(t);
      const lat  = startPos.current[0] + (targetPos.current[0] - startPos.current[0]) * ease;
      const lng  = startPos.current[1] + (targetPos.current[1] - startPos.current[1]) * ease;
      currentPos.current = [lat, lng];
      markerRef.current?.setLatLng([lat, lng]);
      if (t < 1) animRef.current = requestAnimationFrame(animate);
    };

    animRef.current = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(animRef.current);
  }, [entity.pos]);

  // icon: SOS > inDanger > bình thường
  useEffect(() => {
    markerRef.current?.setIcon(
      isSos
        ? createSosIcon()
        : createEntityIcon(entity.type, entity.signal, entity.inDanger),
    );
  }, [isSos, entity.signal, entity.inDanger, entity.type]);

  // blink class trên DOM element của marker
  useEffect(() => {
    const el = markerRef.current?.getElement();
    if (!el) return;
    if (isSos) {
      el.classList.add('sos-marker-blink');
    } else {
      el.classList.remove('sos-marker-blink');
    }
  }, [isSos]);

  const isUav     = entity.type === 'uav';
  const uavStatus = isUav
    ? (UAV_STATUS_LABEL[entity.uavStatus ?? 'patrolling'] ?? UAV_STATUS_LABEL.patrolling)
    : null;

  return (
    <Marker
      ref={markerRef}
      position={entity.pos}
      icon={isSos ? createSosIcon() : createEntityIcon(entity.type, entity.signal, entity.inDanger)}
      zIndexOffset={isSos ? 2000 : 1000}
    >
      <Popup>
        <div className="text-xs space-y-1.5 min-w-[190px]">

          <p className="font-bold text-sm flex items-center gap-1.5">
            <span
              className="inline-block w-2.5 h-2.5 rounded-full flex-shrink-0"
              style={{ background: ENTITY_COLORS[entity.type] }}
            />
            {entity.id}
            {isSos && (
              <span className="text-red-500 font-bold ml-1">🆘 SOS</span>
            )}
          </p>

          {isUav && (
            <>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Hoạt động:</span>
                <span className={`font-semibold ${uavStatus!.cls}`}>{uavStatus!.label}</span>
              </div>
              <div className="space-y-0.5">
                <span className="text-slate-400">Pin:</span>
                <BatteryBar value={entity.battery ?? 0} />
              </div>
            </>
          )}

          <div className="flex items-center justify-between">
            <span className="text-slate-400">Tốc độ:</span>
            <span className="font-medium">{entity.speed} km/h</span>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-slate-400">Tọa độ:</span>
            <span className="font-medium">[{entity.pos[0].toFixed(4)}, {entity.pos[1].toFixed(4)}]</span>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-slate-400">Cách sự cố:</span>
            <span className="font-medium">{entity.distToIncident.toFixed(2)} km</span>
          </div>

          {entity.nearestRescue && entity.inDanger && (
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Cứu hộ gần nhất:</span>
              <span className="font-medium text-yellow-500">{entity.nearestRescue.id}</span>
            </div>
          )}

          <div className="flex items-center justify-between">
            <span className="text-slate-400">Tín hiệu:</span>
            <span className={`font-semibold ${
              entity.signal === 'good' ? 'text-green-500' :
              entity.signal === 'weak' ? 'text-amber-400' : 'text-red-400'
            }`}>
              {SIGNAL_LABEL[entity.signal]}
            </span>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-slate-400">Trạng thái:</span>
            <span className={`font-semibold ${
              isSos ? 'text-red-400' : entity.inDanger ? 'text-red-400' : 'text-green-500'
            }`}>
              {isSos ? '🆘 Đang phát SOS' : entity.inDanger ? '🚨 Nguy hiểm' : '✅ An toàn'}
            </span>
          </div>

          <p className="text-slate-500 text-[10px] pt-0.5 border-t border-slate-700">
            Cập nhật: {new Date(entity.lastSeen * 1000).toLocaleTimeString('vi-VN')}
          </p>
        </div>
      </Popup>
    </Marker>
  );
}