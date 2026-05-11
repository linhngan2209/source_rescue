import L from 'leaflet';
import type { EntityType, SignalStatus } from '../../types';

export const ENTITY_COLORS: Record<EntityType, string> = {
  ambulance: '#ef4444',
  uav: '#7c3aed',
  rescuer: '#22c55e',
};

const ICON_SVG: Record<EntityType, string> = {
  ambulance: `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 10H6"/><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.28a1 1 0 0 0-.684-.948l-1.923-.641a1 1 0 0 1-.578-.502l-1.539-3.076A1 1 0 0 0 16.382 9H14"/><path d="M8 8v4"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/></svg>`,
  uav: `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="white" stroke="white" stroke-width="0.5"><path d="M21 16v-2l-8-5V3.5A1.5 1.5 0 0 0 11.5 2 1.5 1.5 0 0 0 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z"/></svg>`,
  rescuer: `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="white">
  <circle cx="12" cy="4" r="2.5"/>
  <line x1="12" y1="7" x2="12" y2="15" stroke="white" stroke-width="2" stroke-linecap="round"/>
  <line x1="8" y1="10" x2="16" y2="10" stroke="white" stroke-width="2" stroke-linecap="round"/>
  <line x1="12" y1="15" x2="9" y2="21" stroke="white" stroke-width="2" stroke-linecap="round"/>
  <line x1="12" y1="15" x2="15" y2="21" stroke="white" stroke-width="2" stroke-linecap="round"/>
</svg>`,
};

export function createEntityIcon(
  type: EntityType,
  signal: SignalStatus,
  inDanger: boolean,
): L.DivIcon {
  const color = ENTITY_COLORS[type];
  const isAlert = signal !== 'good' || inDanger;
  const ringColor = inDanger ? '#ef4444' : signal === 'weak' ? '#f59e0b' : '#ef4444';

  return L.divIcon({
    className: '',
    html: `
      <style>
        @keyframes ripple{0%{transform:scale(1);opacity:.6}100%{transform:scale(2.5);opacity:0}}
        @keyframes blink{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.5;transform:scale(1.1)}}
      </style>
      <div style="position:relative;width:40px;height:40px;display:flex;align-items:center;justify-content:center;">
        <div style="position:absolute;width:100%;height:100%;border-radius:50%;background:${color};animation:ripple 2s infinite ease-out;z-index:0;"></div>
        <div style="position:absolute;width:100%;height:100%;border-radius:50%;background:${color}44;z-index:1;"></div>
        <div style="position:relative;z-index:10;width:32px;height:32px;border-radius:50%;background:${color};border:2px solid ${isAlert ? ringColor : 'white'};display:flex;align-items:center;justify-content:center;box-shadow:0 4px 10px rgba(0,0,0,.5);${isAlert ? 'animation:blink .6s infinite;' : ''}">
          ${ICON_SVG[type]}
        </div>
      </div>`,
    iconSize: [40, 40],
    iconAnchor: [20, 20],
  });
}

export const commandIcon = L.divIcon({
  className: '',
  html: `
    <style>@keyframes radar{from{transform:rotate(0)}to{transform:rotate(360deg)}}</style>
    <div style="position:relative;width:48px;height:48px;">
      <div style="position:absolute;inset:-10px;border-radius:50%;border:1.5px dashed rgba(96,165,250,.45);animation:radar 4s linear infinite;"></div>
      <div style="position:absolute;inset:0;border-radius:8px;background:linear-gradient(145deg,#1e3a5f,#0f2040);border:2px solid #60a5fa;display:flex;align-items:center;justify-content:center;">
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="26" height="26">
          <rect x="2" y="3" width="20" height="13" rx="2" fill="#1d4ed8" opacity=".5"/>
          <rect x="3" y="4" width="18" height="11" rx="1" fill="#1e40af"/>
          <polyline points="4,12 6,9 8,11 10,7 12,10 14,8 16,10 18,9 20,11" stroke="#60a5fa" stroke-width="1.2" fill="none"/>
        </svg>
      </div>
    </div>`,
  iconSize: [48, 48],
  iconAnchor: [24, 24],
});


export const incidentIcon = L.divIcon({
  className: '',
  html: `
    <style>@keyframes incidentPulse{0%,100%{transform:scale(1);opacity:1}50%{transform:scale(1.2);opacity:.8}}</style>
    <div style="position:relative;width:36px;height:36px;display:flex;align-items:center;justify-content:center;">
      <div style="position:absolute;inset:0;border-radius:50%;background:rgba(239,68,68,0.25);animation:incidentPulse 1.2s infinite;"></div>
      <div style="position:relative;z-index:10;width:28px;height:28px;border-radius:50%;background:#dc2626;border:2.5px solid white;display:flex;align-items:center;justify-content:center;box-shadow:0 0 12px rgba(239,68,68,0.7);">
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="white">
          <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
          <line x1="12" y1="9" x2="12" y2="13" stroke="#dc2626" stroke-width="2" stroke-linecap="round"/>
          <line x1="12" y1="17" x2="12.01" y2="17" stroke="#dc2626" stroke-width="2" stroke-linecap="round"/>
        </svg>
      </div>
    </div>`,
  iconSize: [36, 36],
  iconAnchor: [18, 18],
});

export const rescueIcon = L.divIcon({
  className: '',
  html: `
    <style>@keyframes rescuePulse{0%,100%{box-shadow:0 0 0 0 rgba(34,197,94,0.5)}50%{box-shadow:0 0 0 8px rgba(34,197,94,0)}}</style>
    <div style="position:relative;width:38px;height:38px;display:flex;align-items:center;justify-content:center;">
      <!-- Vòng ngoài nhấp nháy -->
      <div style="position:absolute;inset:0;border-radius:50%;background:rgba(34,197,94,0.15);border:2px solid rgba(34,197,94,0.4);"></div>
      <!-- Nền tròn xanh -->
      <div style="position:relative;z-index:10;width:30px;height:30px;border-radius:50%;background:#15803d;border:2.5px solid #86efac;display:flex;align-items:center;justify-content:center;animation:rescuePulse 2s infinite;">
        <!-- Chữ thập trắng -->
        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24">
          <rect x="9" y="2" width="6" height="20" rx="1.5" fill="white"/>
          <rect x="2" y="9" width="20" height="6" rx="1.5" fill="white"/>
        </svg>
      </div>
    </div>`,
  iconSize: [38, 38],
  iconAnchor: [19, 19],
});
export const anomalyIcon = L.divIcon({
  className: '',
  html: `
    <style>@keyframes anomalySpin{from{transform:rotate(0)}to{transform:rotate(360deg)}}</style>
    <div style="position:relative;width:32px;height:32px;display:flex;align-items:center;justify-content:center;">
      <div style="position:absolute;inset:0;border-radius:50%;border:2px dashed #facc15;animation:anomalySpin 3s linear infinite;"></div>
      <div style="position:relative;z-index:10;width:22px;height:22px;border-radius:50%;background:#854d0e;border:2px solid #facc15;display:flex;align-items:center;justify-content:center;box-shadow:0 0 8px rgba(250,204,21,0.5);">
        <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="#facc15">
          <circle cx="12" cy="12" r="10"/>
          <line x1="12" y1="8" x2="12" y2="12" stroke="#1c1917" stroke-width="2.5" stroke-linecap="round"/>
          <line x1="12" y1="16" x2="12.01" y2="16" stroke="#1c1917" stroke-width="2.5" stroke-linecap="round"/>
        </svg>
      </div>
    </div>`,
  iconSize: [32, 32],
  iconAnchor: [16, 16],
});