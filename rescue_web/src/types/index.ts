export type SignalStatus = 'good' | 'weak' | 'lost';
export type EntityType = 'ambulance' | 'uav' | 'rescuer';

export interface Entity {
  id: string;
  type: EntityType;
  pos: [number, number];
  speed: number;
  inDanger: boolean;
  distToIncident: number;
  nearestRescue: { id: string; lat: number; lng: number } | null;
  lastSeen: number; // Unix seconds
  signal: SignalStatus;
  battery?: number;
  uavStatus?: 'patrolling' | 'incident' | 'returning';
}

export interface AlertLog {
  id: string; // uuid client-side
  deviceId: string;
  zoneName: string | null;
  type: 'entered' | 'exited' | 'recalled';
  time: string; // formatted
}

export interface Zone {
  id: number;
  name: string;
  coords: [number, number][];
  active: boolean;
}

export interface DeviceUpdatePayload {
  deviceId: string;
  lat: number;
  lng: number;
  speed: number;
  battery?: number;
  uavStatus?: 'patrolling' | 'incident' | 'returning';
  inDanger: boolean;
  distToIncident: number;
  nearestRescue: { id: string; lat: number; lng: number } | null;
  timestamp: string;
}



export interface AlertPayload {
  alertId: number;
  deviceId: string;
  zoneName: string | null;
  type: AlertType;
  lat: number;
  lng: number;
  timestamp: string;
}

export interface AnomalyEvent {
  lat: number;
  lng: number;
  description?: string;
  confidence?: number;
  timestamp: string;
  deviceId?: string;
}



export interface DeviceTask {
  id: number;
  deviceId: string;
  incidentId: number;
  status: 'active' | 'completed' | 'cancelled';
  incident?: Incident;
}

export type IncidentType = 'incident' | 'rescue';
export type IncidentSource = 'uav' | 'manual' | 'entity';
export type IncidentStatus = 'active' | 'resolved';

export interface Incident {
  id: number;
  name: string;
  lat: number;
  lng: number;
  type: IncidentType;
  source: IncidentSource;
  reportedBy: string | null;
  description: string | null;
  status: IncidentStatus;
  createdAt: string;
  resolvedAt: string | null;
}

export interface PositionLog { deviceId: string; lat: number; lng: number; speed: number; inDanger: boolean; distToIncident: number; timestamp: string; }
export interface ReplaySummary { deviceId: string; totalPoints: number; dangerPoints: number; totalDistKm: number; firstSeen: string; lastSeen: string; }
export interface Device { id: string; name?: string; }


export const AlertType = {
  ENTERED: 'entered',
  EXITED: 'exited',
  RECALLED: 'recalled',
  ENTITY_INCIDENT: 'entity_incident',
  ENTITY_RESCUE: 'entity_rescue',
  ENTITY_SOS: 'entity_sos',
  SIGNAL_LOST: 'signal_lost',
  SIGNAL_RECOVERED: 'signal_recovered',
} as const;

export type AlertType = typeof AlertType[keyof typeof AlertType];

export const TYPE_LABEL: Record<AlertType, string> = {
  [AlertType.ENTERED]: '🚨 vào vùng nguy hiểm',
  [AlertType.EXITED]: '✅ ra khỏi vùng nguy hiểm',
  [AlertType.RECALLED]: '🔴 bị triệu hồi',
  [AlertType.ENTITY_INCIDENT]: '🔥 điểm sự cố nguy hiểm',
  [AlertType.ENTITY_RESCUE]: '🛟 điểm cần cứu hộ',
  [AlertType.ENTITY_SOS]: '🆘 tín hiệu SOS',
  [AlertType.SIGNAL_LOST]: '📵 mất kết nối',
  [AlertType.SIGNAL_RECOVERED]: '📶 đã kết nối lại',
};

export const ALERT_STYLE: Record<AlertType, string> = {
  [AlertType.ENTERED]: 'bg-red-500/10 border-red-500/20 text-red-300',
  [AlertType.EXITED]: 'bg-red-500/10 border-red-500/20 text-red-300',
  [AlertType.RECALLED]: 'bg-red-500/10 border-red-500/20 text-red-300',
  [AlertType.ENTITY_INCIDENT]: 'bg-red-500/10 border-red-500/20 text-red-300',
  [AlertType.ENTITY_RESCUE]: 'bg-red-500/10 border-red-500/20 text-red-300',
  [AlertType.ENTITY_SOS]: 'bg-red-500/10 border-red-500/20 text-red-300',
  [AlertType.SIGNAL_LOST]: 'bg-red-500/10 border-red-500/20 text-red-300',
  [AlertType.SIGNAL_RECOVERED]: 'bg-green-500/10 border-green-500/20 text-green-300',
};


export interface IncidentPoint {
  id: number;
  name: string;
  lat: number;
  lng: number;
  type: 'incident' | 'rescue';
  source: 'uav' | 'manual' | 'entity';
  status: 'active' | 'resolved';
}


type DeviceType = 'ambulance' | 'uav' | 'rescuer';



export interface CreateForm { id: string; type: DeviceType; description: string }
export interface EditForm { description: string }


// ── Constants ─────────────────────────────────────────────────────────────────


export const TYPE_COLOR: Record<DeviceType, string> = {
  ambulance: 'bg-red-500',
  uav: 'bg-violet-600',
  rescuer: 'bg-green-500',
};

export const TYPE_PREFIX: Record<DeviceType, string> = {
  ambulance: 'AMB',
  uav: 'UAV',
  rescuer: 'RES',
}