import {
  useMapEvents, MapContainer, TileLayer,
  Marker, Popup, Polygon, Polyline, Circle,
} from 'react-leaflet';
import type { Entity, Zone, AnomalyEvent, IncidentPoint } from '../../types';
import type { Incident } from '../../hooks/useIncident';
import { COMMAND_POS } from '../../constants/ws';
import { MovingMarker } from './MovingMarker';
import { commandIcon, incidentIcon, rescueIcon } from './icons';

interface Props {
  entityList: Entity[];
  zones: Zone[];
  incident: Incident | null;
  incidentPoints: IncidentPoint[];
  anomalies: AnomalyEvent[];
  rerouteLines: Record<string, [number, number][]>;
  settingIncident: boolean;
  sosDeviceId: string | null;

  taskRouteLines: Record<string, [number, number][]>;
  onIncidentSet: (lat: number, lng: number) => void;
  onReroute: (
    deviceId: string,
    fromLat: number, fromLng: number,
    toLat: number, toLng: number,
  ) => void;
}

function IncidentSetter({
  active, onSet,
}: {
  active: boolean;
  onSet: (lat: number, lng: number) => void;
}) {
  useMapEvents({
    click(e) {
      if (active) onSet(e.latlng.lat, e.latlng.lng);
    },
  });

  return null;
}

export function MapView({
  entityList,
  zones,
  incident,
  incidentPoints,
  anomalies,
  rerouteLines,
  settingIncident,
  onIncidentSet,
  sosDeviceId,
  taskRouteLines,
}: Props) {
  const commandPos: [number, number] = incident
    ? [incident.lat, incident.lng]
    : COMMAND_POS;

  return (
    <MapContainer
      center={COMMAND_POS}
      zoom={13}
      style={{
        height: '100%',
        width: '100%',
        cursor: settingIncident ? 'crosshair' : 'grab',
      }}
      zoomControl={false}
    >
      <TileLayer
        url="https://{s}.google.com/vt/lyrs=s,h&x={x}&y={y}&z={z}"
        subdomains={['mt0', 'mt1', 'mt2', 'mt3']}
        attribution="&copy; Google Maps Satellite"
      />

      <IncidentSetter
        active={settingIncident}
        onSet={onIncidentSet}
      />

      {zones.map((z) => (
        <Polygon
          key={z.id}
          positions={z.coords}
          pathOptions={{
            color: '#ef4444',
            fillColor: '#ef4444',
            fillOpacity: 0.1,
            weight: 2.5,
            dashArray: '8 5',
          }}
        />
      ))}

      <Marker position={commandPos} icon={commandIcon}>
        <Popup>
          <div className="text-xs font-bold text-blue-600">
            Trung tâm chỉ huy
            {!incident && (
              <span className="font-normal text-slate-400">
                {' '}
                (mặc định)
              </span>
            )}
          </div>
        </Popup>
      </Marker>

      {incidentPoints.map((p) => (
        <Marker
          key={p.id}
          position={[p.lat, p.lng]}
          icon={p.type === 'incident' ? incidentIcon : rescueIcon}
        >
          <Popup>
            <div className="text-xs space-y-1">
              <div className="font-bold">{p.name}</div>
              <div>
                Loại:
                {' '}
                {p.type === 'incident' ? '🔴 Sự cố' : '🟢 Cứu hộ'}
              </div>
              <div>
                Nguồn:
                {' '}
                {p.source}
              </div>
              <div>
                Trạng thái:
                {' '}
                {p.status}
              </div>
              <div>
                Tọa độ:
                {' '}
                {p.lat.toFixed(4)}
                ,
                {' '}
                {p.lng.toFixed(4)}
              </div>
            </div>
          </Popup>
        </Marker>
      ))}

      {anomalies.map((a, i) => (
        <Circle
          key={i}
          center={[a.lat, a.lng]}
          radius={30}
          pathOptions={{
            color: '#facc15',
            fillColor: '#facc15',
            fillOpacity: 0.35,
            weight: 2,
          }}
        >
          <Popup>
            <div className="text-xs">
              <div className="font-bold text-yellow-600">
                ⚠ UAV phát hiện
              </div>
            </div>
          </Popup>
        </Circle>
      ))}

      {entityList
        .filter((e) => !e.inDanger)
        .map((e) => (
          <Polyline
            key={`safe-${e.id}`}
            positions={[e.pos, commandPos]}
            pathOptions={{
              color: '#22c55e',
              weight: 1.5,
              opacity: 0.55,
            }}
          />
        ))}

      {Object.entries(rerouteLines).map(([deviceId, waypoints]) => (
        <Polyline
          key={`reroute-${deviceId}`}
          positions={waypoints}
          pathOptions={{
            color: '#a78bfa',
            weight: 2.5,
            opacity: 0.9,
            dashArray: '8 4',
          }}
        />
      ))}

      {Object.entries(taskRouteLines).map(([deviceId, waypoints]) => {
        const entity = entityList.find((e) => e.id === deviceId);

        const positions: [number, number][] = entity
          ? [entity.pos, ...waypoints.slice(1)]
          : waypoints;

        return (
          <Polyline
            key={`task-route-${deviceId}`}
            positions={positions}
            pathOptions={{
              color: '#facc15',
              weight: 3,
              opacity: 0.95,
              dashArray: '10 6',
            }}
          />
        );
      })}

      {entityList.map((e) => (
        <MovingMarker
          key={e.id}
          entity={e}
          isSos={e.id === sosDeviceId}
        />
      ))}
    </MapContainer>
  );
}