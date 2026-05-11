// Phải khớp với events.constants.ts ở backend
export const WS_TOPIC = {
    TRACKING: 1,
    ALERT: 2,
    INCIDENT: 3,
    SIGNAL: 4,

} as const;

export const WS_MESSAGE = {
    DEVICE_UPDATE: 1,
    ENTERED_ZONE: 1,
    EXITED_ZONE: 2,
    RECALLED: 3,
    ENTITY_INCIDENT: 4,
    ENTITY_RESCUE: 5,
    ENTITY_SOS: 6,
    SIGNAL_LOST: 7,
    SIGNAL_RECOVERED: 8,
} as const;

export const SOCKET_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:8000';
export const API_BASE = `${SOCKET_URL}/api/v1`;
export const COMMAND_POS: [number, number] = [21.5948, 105.8406];
export const INTERPOLATION_DURATION = 2000; 