"""
Rescue Simulator – FastAPI Backend
Converts the original tkinter GUI to FastAPI + HTML.
Run: uvicorn rescue_sim_server:app --host 0.0.0.0 --port 8000 --reload
"""

from __future__ import annotations

import asyncio
import json
import math
import random
import threading
import time
from dataclasses import dataclass, field
from typing import Dict, List, Optional

import paho.mqtt.client as mqtt
from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse
from pydantic import BaseModel



BROKER  = "broker.hivemq.com"
PORT    = 8883
USE_TLS = True

TOPIC_POSITION = "rescue/devices/{uid}"
TOPIC_INCIDENT = "rescue/events/anomaly"
TOPIC_COMMAND  = "rescue/commands/{uid}"


class IncidentType:
    INCIDENT = "incident"
    RESCUE   = "rescue"
    SOS      = "sos"

    BY_ETYPE: dict = {
        "uav":       ["incident", "rescue"],
        "rescuer":   ["sos"],
        "ambulance": ["sos"],
    }

    @classmethod
    def options_for(cls, etype: str) -> list:
        return cls.BY_ETYPE.get(etype, [cls.INCIDENT, cls.RESCUE, cls.SOS])



@dataclass
class Waypoint:
    lat:   float
    lng:   float
    label: str = ""

    def to_dict(self):
        return {"lat": self.lat, "lng": self.lng, "label": self.label}


@dataclass
class IncidentTrigger:
    trigger_lat:    float
    trigger_lng:    float
    incident_lat:   float
    incident_lng:   float
    desc:           str
    incident_type:  str   = "incident"
    radius:         float = 0.0008
    fired:          bool  = field(default=False, repr=False)
    use_entity_pos: bool  = False

    def reset(self):
        self.fired = False

    def to_dict(self):
        return {
            "trigger_lat":    self.trigger_lat,
            "trigger_lng":    self.trigger_lng,
            "incident_lat":   self.incident_lat,
            "incident_lng":   self.incident_lng,
            "desc":           self.desc,
            "incident_type":  self.incident_type,
            "radius":         self.radius,
            "fired":          self.fired,
            "use_entity_pos": self.use_entity_pos,
        }


class WSManager:
    def __init__(self):
        self.conns: List[WebSocket] = []
        self._loop: Optional[asyncio.AbstractEventLoop] = None

    def set_loop(self, loop: asyncio.AbstractEventLoop):
        self._loop = loop

    async def connect(self, ws: WebSocket):
        await ws.accept()
        self.conns.append(ws)

    def remove(self, ws: WebSocket):
        if ws in self.conns:
            self.conns.remove(ws)

    async def broadcast(self, data: dict):
        dead = []
        for ws in self.conns:
            try:
                await ws.send_json(data)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.remove(ws)

    def broadcast_sync(self, data: dict):
        """Thread-safe broadcast from sync threads."""
        if self._loop and not self._loop.is_closed():
            asyncio.run_coroutine_threadsafe(self.broadcast(data), self._loop)


ws_manager = WSManager()



class Entity:
    def __init__(self, uid: str, etype: str, lat: float, lng: float,
                 interval: float = 4.0, step_deg: float = 0.000150):
        self.uid      = uid
        self.etype    = etype
        self.lat      = lat
        self.lng      = lng
        self.interval = interval
        self.step_deg = step_deg

        self.waypoints: List[Waypoint]        = []
        self.incidents: List[IncidentTrigger] = []

        self._wp_idx  = 0
        self._stop    = threading.Event()
        self._thread: Optional[threading.Thread] = None
        self._client: Optional[mqtt.Client]      = None
        self._lock    = threading.Lock()

        self.connected = False
        self.status    = "idle"


    def _log(self, msg: str):
        ws_manager.broadcast_sync({"type": "log", "msg": msg})

    def _warn(self, uid: str, zone: str, lat, lng):
        ws_manager.broadcast_sync({
            "type": "warning",
            "uid": uid, "zone": zone,
            "lat": lat, "lng": lng,
        })

    def _broadcast_self(self):
        ws_manager.broadcast_sync({"type": "entity_update", "entity": self.to_dict()})

    def to_dict(self):
        return {
            "uid":       self.uid,
            "etype":     self.etype,
            "lat":       round(self.lat, 7),
            "lng":       round(self.lng, 7),
            "interval":  self.interval,
            "step_deg":  self.step_deg,
            "status":    self.status,
            "connected": self.connected,
            "waypoints": [w.to_dict() for w in self.waypoints],
            "incidents": [i.to_dict() for i in self.incidents],
        }


    def connect_mqtt(self):
        if self.connected:
            return
        try:
            cid = f"Sim_{self.uid}_{int(time.time())}"
            c   = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id=cid)
            c.on_connect    = self._on_connect
            c.on_disconnect = self._on_disconnect
            c.on_message    = self._on_message
            if USE_TLS:
                c.tls_set()
            c.connect(BROKER, PORT, keepalive=60)
            c.loop_start()
            with self._lock:
                self._client = c
        except Exception as exc:
            self._log(f"[{self.uid}] ❌ Connect error: {exc}")

    def disconnect_mqtt(self):
        with self._lock:
            c            = self._client
            self._client = None
        if c:
            try:
                c.loop_stop()
                c.disconnect()
            except Exception:
                pass
        self.connected = False

    def _on_connect(self, _c, _u, _f, rc, _p=None):
        if rc == 0:
            self.connected = True
            self.status    = "online"
            self._log(f"[{self.uid}] ✅ Connected")
            _c.subscribe(TOPIC_COMMAND.format(uid=self.uid), qos=1)
            self._log(f"[{self.uid}] 📡 Subscribed: {TOPIC_COMMAND.format(uid=self.uid)}")
        else:
            self._log(f"[{self.uid}] ⚠️  Connect failed rc={rc}")

    def _on_disconnect(self, _c, _u, _f, rc, _p=None):
        self.connected = False
        if rc and not self._stop.is_set():
            self._log(f"[{self.uid}] 🔄 Disconnected (rc={rc}) – will retry")

    def _on_message(self, _c, _u, msg):
        try:
            data    = json.loads(msg.payload.decode())
            command = data.get("command", "")
            if command == "danger_zone_warning":
                zone = data.get("zoneName", "unknown")
                lat  = data.get("lat", "?")
                lng  = data.get("lng", "?")
                self._log(
                    f"[{self.uid}] ⚠️  CẢNH BÁO: Đang vào vùng nguy hiểm "
                    f"'{zone}' @ ({lat}, {lng})"
                )
                self._warn(self.uid, zone, lat, lng)
        except Exception as exc:
            self._log(f"[{self.uid}] message parse error: {exc}")


    def _publish(self, topic: str, payload: dict):
        with self._lock:
            c = self._client
        if c and self.connected:
            try:
                c.publish(topic, json.dumps(payload), qos=1)
            except Exception as exc:
                self._log(f"[{self.uid}] publish error: {exc}")

    def _publish_position(self):
        self._publish(
            TOPIC_POSITION.format(uid=self.uid),
            {
                "deviceId":   self.uid,
                "entityType": self.etype,
                "lat":        round(self.lat, 7),
                "lng":        round(self.lng, 7),
                "speed":      random.randint(3, 30),
                "status":     self.status,
                "timestamp":  int(time.time()),
            },
        )

    def _publish_incident(self, inc_lat: float, inc_lng: float, desc: str, incident_type: str):
        self._publish(
            TOPIC_INCIDENT,
            {
                "deviceId":   self.uid,
                "entityType": self.etype,
                "type":       incident_type,
                "lat":        round(inc_lat, 7),
                "lng":        round(inc_lng, 7),
                "desc":       desc,
                "timestamp":  int(time.time()),
            },
        )
        icon = {"incident": "🔴", "rescue": "🟡", "sos": "🆘"}.get(incident_type, "🚨")
        self._log(
            f"[{self.uid}] {icon} {incident_type.upper()} "
            f"@ ({inc_lat:.5f},{inc_lng:.5f}): {desc}"
        )

    def fire_manual(self, lat: float, lng: float, desc: str, incident_type: str):
        self._publish_incident(lat, lng, desc, incident_type)


    def _move_toward(self, tgt_lat: float, tgt_lng: float) -> bool:
        d = math.sqrt((tgt_lat - self.lat) ** 2 + (tgt_lng - self.lng) ** 2)
        if d <= self.step_deg:
            self.lat, self.lng = tgt_lat, tgt_lng
            return True
        ratio  = self.step_deg / d
        jitter = self.step_deg * 0.08
        self.lat += (tgt_lat - self.lat) * ratio + random.uniform(-jitter, jitter)
        self.lng += (tgt_lng - self.lng) * ratio + random.uniform(-jitter, jitter)
        return False

    def _tick(self):
        if not self.waypoints:
            return
        wp      = self.waypoints[self._wp_idx]
        arrived = self._move_toward(wp.lat, wp.lng)
        if arrived:
            self._wp_idx = (self._wp_idx + 1) % len(self.waypoints)
            if self._wp_idx == 0:
                for inc in self.incidents:
                    inc.reset()

    def _check_incidents(self):
        for inc in self.incidents:
            if inc.fired:
                continue
            d = math.sqrt(
                (self.lat - inc.trigger_lat) ** 2
                + (self.lng - inc.trigger_lng) ** 2
            )
            if d <= inc.radius:
                if inc.use_entity_pos or inc.incident_type == IncidentType.SOS:
                    fire_lat, fire_lng = self.lat, self.lng
                else:
                    fire_lat, fire_lng = inc.incident_lat, inc.incident_lng
                self._publish_incident(fire_lat, fire_lng, inc.desc, inc.incident_type)
                inc.fired = True


    def start(self):
        if self._thread and self._thread.is_alive():
            return
        self._stop.clear()
        self._thread = threading.Thread(target=self._run, name=self.uid, daemon=True)
        self._thread.start()

    def stop(self):
        self._stop.set()
        self.disconnect_mqtt()
        if self._thread:
            self._thread.join(timeout=5)
        self.status    = "stopped"
        self.connected = False

    def _run(self):
        self.status = "connecting"
        self.connect_mqtt()
        time.sleep(1.5)
        while not self._stop.is_set():
            if self.connected:
                self._tick()
                self._check_incidents()
                self._publish_position()
                self._log(f"[{self.uid}] 📤 {self.lat:.6f},{self.lng:.6f} | {self.status}")
            else:
                self._log(f"[{self.uid}] ⏸  offline – skipping tick")
            self._broadcast_self()
            self._stop.wait(self.interval)




class WaypointModel(BaseModel):
    lat:   float
    lng:   float
    label: str = ""


class IncidentTriggerModel(BaseModel):
    trigger_lat:    float
    trigger_lng:    float
    incident_lat:   float = 0.0
    incident_lng:   float = 0.0
    desc:           str
    incident_type:  str   = "incident"
    radius:         float = 0.0008
    use_entity_pos: bool  = False


class EntityModel(BaseModel):
    uid:       str
    etype:     str
    lat:       float
    lng:       float
    interval:  float = 4.0
    step_deg:  float = 0.000150
    waypoints: List[WaypointModel] = []


class FireModel(BaseModel):
    lat:           float
    lng:           float
    desc:          str
    incident_type: str




app     = FastAPI(title="Rescue Simulator")
entities: Dict[str, Entity] = {}


@app.on_event("startup")
async def startup():
    ws_manager.set_loop(asyncio.get_event_loop())
    _load_defaults()



@app.get("/")
async def index():
    return FileResponse("index.html")



@app.get("/api/entities")
async def get_entities():
    return [e.to_dict() for e in entities.values()]


@app.post("/api/entities")
async def add_entity(d: EntityModel):
    uid = d.uid.strip()
    if not uid:
        raise HTTPException(400, "ID không được để trống")
    if uid in entities:
        raise HTTPException(400, f"Entity '{uid}' đã tồn tại")
    e           = Entity(uid, d.etype, d.lat, d.lng, d.interval, d.step_deg)
    e.waypoints = [Waypoint(w.lat, w.lng, w.label) for w in d.waypoints]
    entities[uid] = e
    await ws_manager.broadcast({"type": "log", "msg": f"➕ Added entity {uid} ({d.etype})"})
    await ws_manager.broadcast({"type": "entity_added", "entity": e.to_dict()})
    return e.to_dict()


@app.put("/api/entities/{uid}")
async def update_entity(uid: str, d: EntityModel):
    if uid not in entities:
        raise HTTPException(404, "Entity not found")
    e           = entities[uid]
    e.etype     = d.etype
    e.interval  = d.interval
    e.step_deg  = d.step_deg
    e.waypoints = [Waypoint(w.lat, w.lng, w.label) for w in d.waypoints]
    await ws_manager.broadcast({"type": "log", "msg": f"✏️  Updated {uid}"})
    await ws_manager.broadcast({"type": "entity_update", "entity": e.to_dict()})
    return e.to_dict()


@app.delete("/api/entities/{uid}")
async def delete_entity(uid: str):
    if uid not in entities:
        raise HTTPException(404, "Entity not found")
    entities[uid].stop()
    del entities[uid]
    await ws_manager.broadcast({"type": "log", "msg": f"🗑 Deleted {uid}"})
    await ws_manager.broadcast({"type": "entity_deleted", "uid": uid})
    return {"ok": True}



@app.post("/api/entities/{uid}/start")
async def start_entity(uid: str):
    if uid not in entities:
        raise HTTPException(404)
    entities[uid].start()
    await ws_manager.broadcast({"type": "log", "msg": f"▶ Started {uid}"})
    return {"ok": True}


@app.post("/api/entities/{uid}/stop")
async def stop_entity(uid: str):
    if uid not in entities:
        raise HTTPException(404)
    entities[uid].stop()
    await ws_manager.broadcast({"type": "log", "msg": f"⏹ Stopped {uid}"})
    await ws_manager.broadcast({"type": "entity_update", "entity": entities[uid].to_dict()})
    return {"ok": True}


@app.post("/api/entities/{uid}/connect")
async def reconnect_entity(uid: str):
    if uid not in entities:
        raise HTTPException(404)
    entities[uid].connect_mqtt()
    await ws_manager.broadcast({"type": "log", "msg": f"📶 Reconnecting {uid}…"})
    return {"ok": True}


@app.post("/api/entities/{uid}/disconnect")
async def disconnect_entity(uid: str):
    if uid not in entities:
        raise HTTPException(404)
    entities[uid].disconnect_mqtt()
    entities[uid].status = "disconnected"
    await ws_manager.broadcast({"type": "log", "msg": f"🔌 Disconnected {uid}"})
    await ws_manager.broadcast({"type": "entity_update", "entity": entities[uid].to_dict()})
    return {"ok": True}



@app.post("/api/entities/{uid}/fire")
async def fire_incident(uid: str, d: FireModel):
    if uid not in entities:
        raise HTTPException(404)
    entities[uid].fire_manual(d.lat, d.lng, d.desc, d.incident_type)
    icon = {"incident": "🔴", "rescue": "🟡", "sos": "🆘"}.get(d.incident_type, "🚨")
    await ws_manager.broadcast({
        "type": "log",
        "msg": f"🚨 [{d.incident_type}] fired by {uid} @ ({d.lat:.5f},{d.lng:.5f})"
    })
    return {"ok": True}



@app.get("/api/entities/{uid}/incidents")
async def get_incidents(uid: str):
    if uid not in entities:
        raise HTTPException(404)
    return [i.to_dict() for i in entities[uid].incidents]


@app.post("/api/entities/{uid}/incidents")
async def add_incident(uid: str, d: IncidentTriggerModel):
    if uid not in entities:
        raise HTTPException(404)
    entities[uid].incidents.append(IncidentTrigger(
        trigger_lat=d.trigger_lat,
        trigger_lng=d.trigger_lng,
        incident_lat=d.incident_lat,
        incident_lng=d.incident_lng,
        desc=d.desc,
        incident_type=d.incident_type,
        radius=d.radius,
        use_entity_pos=d.use_entity_pos,
    ))
    return {"ok": True}


@app.delete("/api/entities/{uid}/incidents/{idx}")
async def delete_incident(uid: str, idx: int):
    if uid not in entities:
        raise HTTPException(404)
    e = entities[uid]
    if idx < 0 or idx >= len(e.incidents):
        raise HTTPException(400, "Index out of range")
    e.incidents.pop(idx)
    return {"ok": True}


@app.post("/api/entities/{uid}/incidents/reset-all")
async def reset_incidents(uid: str):
    if uid not in entities:
        raise HTTPException(404)
    for inc in entities[uid].incidents:
        inc.reset()
    return {"ok": True}



@app.post("/api/stop-all")
async def stop_all():
    for e in entities.values():
        e.stop()
    await ws_manager.broadcast({"type": "log", "msg": "⏹ Stopped ALL entities"})
    for e in entities.values():
        await ws_manager.broadcast({"type": "entity_update", "entity": e.to_dict()})
    return {"ok": True}



@app.get("/api/incident-types/{etype}")
async def incident_types(etype: str):
    return IncidentType.options_for(etype)



@app.websocket("/ws")
async def websocket_endpoint(ws: WebSocket):
    await ws_manager.connect(ws)
    await ws.send_json({
        "type": "init",
        "entities": [e.to_dict() for e in entities.values()],
    })
    try:
        while True:
            await ws.receive_text()   
    except WebSocketDisconnect:
        ws_manager.remove(ws)



def _load_defaults():
    CMD_LAT,  CMD_LNG  = 21.5948, 105.8406
    TGT_LAT,  TGT_LNG  = 21.5850, 105.8580
    HOSP_LAT, HOSP_LNG = 21.5852, 105.8285

    defaults = [
        {
            "uid": "UAV_01", "etype": "uav",
            "lat": CMD_LAT, "lng": CMD_LNG,
            "interval": 1.0, "step": 0.000062,
            "waypoints": [
                Waypoint(21.6620, 105.8406, "Bắc – Đồng Hỷ"),
                Waypoint(21.6620, 105.8600, "Bắc-Đông"),
                Waypoint(21.5850, 105.8600, "Nam-Đông"),
                Waypoint(21.5250, 105.8406, "Nam – Phổ Yên"),
                Waypoint(21.5250, 105.8200, "Nam-Tây"),
                Waypoint(21.6620, 105.8200, "Bắc-Tây"),
            ],
            "incidents": [
                IncidentTrigger(
                    trigger_lat=21.5880, trigger_lng=105.8550,
                    incident_lat=21.5875, incident_lng=105.8560,
                    desc="Sạt lở taluy – đường CM Tháng Tám bị chặn hoàn toàn",
                    incident_type=IncidentType.INCIDENT,
                ),
                IncidentTrigger(
                    trigger_lat=21.5865, trigger_lng=105.8530,
                    incident_lat=21.5858, incident_lng=105.8545,
                    desc="Khu dân cư Gia Sàng – ~30 hộ bị cô lập, cần xuồng",
                    incident_type=IncidentType.RESCUE,
                ),
            ],
        },
        {
            "uid": "RES_01", "etype": "rescuer",
            "lat": CMD_LAT, "lng": CMD_LNG,
            "interval": 4.0, "step": 0.000150,
            "waypoints": [
                Waypoint(21.5890, 105.8500, "Checkpoint"),
                Waypoint(TGT_LAT, TGT_LNG,  "Gia Sàng"),
                Waypoint(CMD_LAT, CMD_LNG,   "CC"),
            ],
            "incidents": [
                IncidentTrigger(
                    trigger_lat=21.5858, trigger_lng=105.8545,
                    incident_lat=0.0,    incident_lng=0.0,
                    desc="Đội RES_01 bị kẹt – nước dâng nhanh",
                    incident_type=IncidentType.SOS,
                    use_entity_pos=True,
                ),
            ],
        },
        {
            "uid": "AMB_01", "etype": "ambulance",
            "lat": CMD_LAT, "lng": CMD_LNG,
            "interval": 2.0, "step": 0.000125,
            "waypoints": [
                Waypoint(21.5900, 105.8470, "Checkpoint"),
                Waypoint(TGT_LAT,  TGT_LNG,  "Gia Sàng – đón BN"),
                Waypoint(HOSP_LAT, HOSP_LNG, "BV Đa khoa TW"),
                Waypoint(CMD_LAT,  CMD_LNG,  "CC"),
            ],
            "incidents": [
                IncidentTrigger(
                    trigger_lat=21.5855, trigger_lng=105.8575,
                    incident_lat=0.0,    incident_lng=0.0,
                    desc="AMB_01 bị chặn đường – không tiếp cận được bệnh nhân",
                    incident_type=IncidentType.SOS,
                    use_entity_pos=True,
                ),
            ],
        },
    ]

    for d in defaults:
        e           = Entity(d["uid"], d["etype"], d["lat"], d["lng"],
                             d["interval"], d["step"])
        e.waypoints = d["waypoints"]
        e.incidents = d.get("incidents", [])
        entities[d["uid"]] = e
        print(f"📋 Loaded default: {d['uid']} ({d['etype']})")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000, reload=False)