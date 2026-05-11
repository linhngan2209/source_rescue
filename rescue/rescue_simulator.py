#!/usr/bin/env python3
"""
Rescue Simulator – GUI Control Panel
"""

from __future__ import annotations

import json
import math
import random
import threading
import time
import tkinter as tk
from tkinter import ttk, messagebox
from dataclasses import dataclass, field
from typing import Callable, List, Optional

import paho.mqtt.client as mqtt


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

    BY_ETYPE: dict[str, list[str]] = {
        "uav":       ["incident", "rescue"],
        "rescuer":   ["sos"],
        "ambulance": ["sos"],
    }

    @classmethod
    def options_for(cls, etype: str) -> list[str]:
        return cls.BY_ETYPE.get(etype, [cls.INCIDENT, cls.RESCUE, cls.SOS])

    @classmethod
    def default_for(cls, etype: str) -> str:
        return cls.options_for(etype)[0]




@dataclass
class Waypoint:
    lat:   float
    lng:   float
    label: str = ""

    def __str__(self):
        lbl = f" ({self.label})" if self.label else ""
        return f"{self.lat:.6f}, {self.lng:.6f}{lbl}"


@dataclass
class IncidentTrigger:
    trigger_lat:   float
    trigger_lng:   float
    incident_lat:  float
    incident_lng:  float
    desc:          str
    incident_type: str   = IncidentType.INCIDENT
    radius:        float = 0.0008
    fired:         bool  = field(default=False, repr=False)
    use_entity_pos: bool = False  

    def reset(self):
        self.fired = False




class Entity:
    def __init__(
        self,
        uid:       str,
        etype:     str,
        start_lat: float,
        start_lng: float,
        interval:  float = 4.0,
        step_deg:  float = 0.000150,
    ):
        self.uid      = uid
        self.etype    = etype
        self.lat      = start_lat
        self.lng      = start_lng
        self.interval = interval
        self.step_deg = step_deg
        self.on_warning: Optional[Callable[[str, str, float, float], None]] = None

        self.waypoints: List[Waypoint]        = []
        self.incidents: List[IncidentTrigger] = []

        self._wp_idx  = 0
        self._stop    = threading.Event()
        self._thread: Optional[threading.Thread] = None
        self._client: Optional[mqtt.Client]      = None
        self._lock    = threading.Lock()

        self.connected = False
        self.status    = "idle"
        self.log: Callable[[str], None] = print


    def start(self):
        if self._thread and self._thread.is_alive():
            return
        self._stop.clear()
        self._thread = threading.Thread(target=self._run, name=self.uid, daemon=True)
        self._thread.start()

    def stop(self):
        self._stop.set()
        self._disconnect_client()
        if self._thread:
            self._thread.join(timeout=5)
        self.status    = "stopped"
        self.connected = False


    def connect(self):
        if self.connected:
            return
        try:
            cid = f"Sim_{self.uid}_{int(time.time())}"
            c   = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id=cid)
            c.on_connect    = self._on_connect
            c.on_disconnect = self._on_disconnect
            c.on_message    = self._on_message   # ← nhận lệnh từ backend
            if USE_TLS:
                c.tls_set()
            c.connect(BROKER, PORT, keepalive=60)
            c.loop_start()
            with self._lock:
                self._client = c
        except Exception as exc:
            self.log(f"[{self.uid}] ❌ Connect error: {exc}")

    def disconnect(self):
        self._disconnect_client()
        self.status = "disconnected"

    def _disconnect_client(self):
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
            self.log(f"[{self.uid}] ✅ Connected")
            _c.subscribe(TOPIC_COMMAND.format(uid=self.uid), qos=1)
            self.log(f"[{self.uid}] 📡 Subscribed: {TOPIC_COMMAND.format(uid=self.uid)}")
        else:
            self.log(f"[{self.uid}] ⚠️  Connect failed rc={rc}")

    def _on_disconnect(self, _c, _u, _f, rc, _p=None):
        self.connected = False
        if rc and not self._stop.is_set():
            self.log(f"[{self.uid}] 🔄 Disconnected (rc={rc}) – will retry")

    def _on_message(self, _c, _u, msg):
        """Nhận lệnh / cảnh báo từ backend."""
        try:
            data    = json.loads(msg.payload.decode())
            command = data.get("command", "")

            if command == "danger_zone_warning":
                zone = data.get("zoneName", "unknown")
                lat  = data.get("lat", "?")
                lng  = data.get("lng", "?")
                self.log(
                    f"[{self.uid}] ⚠️  CẢNH BÁO: Đang vào vùng nguy hiểm "
                    f"'{zone}' @ ({lat}, {lng})"
                )
                if self.on_warning:
                    self.on_warning(self.uid, zone, lat, lng)
        except Exception as exc:
            self.log(f"[{self.uid}] message parse error: {exc}")


    def _publish(self, topic: str, payload: dict):
        with self._lock:
            c = self._client
        if c and self.connected:
            try:
                c.publish(topic, json.dumps(payload), qos=1)
            except Exception as exc:
                self.log(f"[{self.uid}] publish error: {exc}")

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
        self.log(
            f"[{self.uid}] {icon} {incident_type.upper()} "
            f"@ ({inc_lat:.5f},{inc_lng:.5f}): {desc}"
        )

    def trigger_incident_manual(self, lat: float, lng: float, desc: str, incident_type: str):
        """Gọi từ GUI để fire incident thủ công."""
        self._publish_incident(lat, lng, desc, incident_type)


    def _move_toward(self, tgt_lat: float, tgt_lng: float):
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


    def _run(self):
        self.status = "connecting"
        self.connect()
        time.sleep(1.5)

        while not self._stop.is_set():
            if self.connected:
                self._tick()
                self._check_incidents()
                self._publish_position()
                self.log(f"[{self.uid}] 📤 {self.lat:.6f},{self.lng:.6f} | {self.status}")
            else:
                self.log(f"[{self.uid}] ⏸  offline – skipping tick")
            self._stop.wait(self.interval)



class EntityDialog(tk.Toplevel):
    ETYPES = ["uav", "rescuer", "ambulance", "boat", "truck", "other"]

    def __init__(self, parent, on_save: Callable[[dict], None], entity: Optional[Entity] = None):
        super().__init__(parent)
        self.title("Edit Entity" if entity else "Add Entity")
        self.resizable(False, False)
        self.grab_set()
        self.on_save = on_save
        self.entity  = entity
        self._waypoints: List[Waypoint] = list(entity.waypoints) if entity else []
        self._build()

    def _build(self):
        e   = self.entity
        pad = {"padx": 10, "pady": 5}

        form = tk.Frame(self, padx=10, pady=10)
        form.pack(fill=tk.X)

        fields: list[tuple[str, str, str]] = [
            ("ID",           "uid",      e.uid            if e else ""),
            ("Start Lat",    "lat",      str(e.lat)       if e else "21.5948"),
            ("Start Lng",    "lng",      str(e.lng)       if e else "105.8406"),
            ("Interval (s)", "interval", str(e.interval)  if e else "4"),
            ("Step (deg)",   "step",     str(e.step_deg)  if e else "0.000150"),
        ]
        self.vars: dict[str, tk.StringVar] = {}
        for row, (label, key, default) in enumerate(fields):
            tk.Label(form, text=label + ":", width=14, anchor="e").grid(row=row, column=0, **pad, sticky="e")
            v     = tk.StringVar(value=default)
            self.vars[key] = v
            state = "disabled" if (key == "uid" and e) else "normal"
            tk.Entry(form, textvariable=v, width=22, state=state).grid(row=row, column=1, **pad, sticky="w")

        r = len(fields)
        tk.Label(form, text="Type:", width=14, anchor="e").grid(row=r, column=0, **pad, sticky="e")
        self.etype_var = tk.StringVar(value=e.etype if e else "rescuer")
        ttk.Combobox(
            form, textvariable=self.etype_var,
            values=self.ETYPES, width=20, state="readonly",
        ).grid(row=r, column=1, **pad, sticky="w")

        wp_frame = tk.LabelFrame(self, text="Waypoints", padx=8, pady=6)
        wp_frame.pack(fill=tk.BOTH, expand=True, padx=10, pady=4)

        listbox_frame = tk.Frame(wp_frame)
        listbox_frame.pack(fill=tk.BOTH, expand=True)

        self.wp_list = tk.Listbox(listbox_frame, height=6, width=42, selectmode=tk.SINGLE)
        sb = tk.Scrollbar(listbox_frame, command=self.wp_list.yview)
        self.wp_list.configure(yscrollcommand=sb.set)
        self.wp_list.pack(side=tk.LEFT, fill=tk.BOTH, expand=True)
        sb.pack(side=tk.LEFT, fill=tk.Y)
        self._refresh_wp_list()

        wp_btns = tk.Frame(wp_frame)
        wp_btns.pack(fill=tk.X, pady=4)
        tk.Button(wp_btns, text="+ Thêm WP", command=self._add_wp).pack(side=tk.LEFT, padx=3)
        tk.Button(wp_btns, text="✏ Sửa",     command=self._edit_wp).pack(side=tk.LEFT, padx=3)
        tk.Button(wp_btns, text="🗑 Xóa",    command=self._del_wp).pack(side=tk.LEFT, padx=3)
        tk.Button(wp_btns, text="▲",          command=self._move_up).pack(side=tk.LEFT, padx=2)
        tk.Button(wp_btns, text="▼",          command=self._move_dn).pack(side=tk.LEFT, padx=2)

        btn_frame = tk.Frame(self)
        btn_frame.pack(pady=10)
        tk.Button(btn_frame, text="💾 Lưu", command=self._save, bg="#22c55e", fg="white", width=10).pack(side=tk.LEFT, padx=6)
        tk.Button(btn_frame, text="Hủy", command=self.destroy, width=10).pack(side=tk.LEFT, padx=6)

    def _refresh_wp_list(self):
        self.wp_list.delete(0, tk.END)
        for i, wp in enumerate(self._waypoints):
            self.wp_list.insert(tk.END, f"{i+1}. {wp}")

    def _wp_form(self, title: str, lat="21.5850", lng="105.8580", label=""):
        result = {}
        dlg    = tk.Toplevel(self)
        dlg.title(title)
        dlg.grab_set()
        dlg.resizable(False, False)

        fields_ = [("Lat", lat), ("Lng", lng), ("Label", label)]
        vars_   = {}
        for r, (lbl, default) in enumerate(fields_):
            tk.Label(dlg, text=lbl + ":", width=8, anchor="e").grid(row=r, column=0, padx=8, pady=6)
            v = tk.StringVar(value=default)
            vars_[lbl.lower()] = v
            tk.Entry(dlg, textvariable=v, width=22).grid(row=r, column=1, padx=8)

        def _ok():
            try:
                result["wp"] = Waypoint(float(vars_["lat"].get()), float(vars_["lng"].get()), vars_["label"].get())
                dlg.destroy()
            except ValueError:
                messagebox.showerror("Lỗi", "Lat/Lng phải là số thực", parent=dlg)

        tk.Button(dlg, text="OK", command=_ok, width=8).grid(row=3, column=0, columnspan=2, pady=10)
        dlg.wait_window()
        return result.get("wp")

    def _add_wp(self):
        wp = self._wp_form("Thêm Waypoint")
        if wp:
            self._waypoints.append(wp)
            self._refresh_wp_list()

    def _edit_wp(self):
        sel = self.wp_list.curselection()
        if not sel:
            return
        idx = sel[0]
        old = self._waypoints[idx]
        wp  = self._wp_form("Sửa Waypoint", str(old.lat), str(old.lng), old.label)
        if wp:
            self._waypoints[idx] = wp
            self._refresh_wp_list()

    def _del_wp(self):
        sel = self.wp_list.curselection()
        if not sel:
            return
        self._waypoints.pop(sel[0])
        self._refresh_wp_list()

    def _move_up(self):
        sel = self.wp_list.curselection()
        if not sel or sel[0] == 0:
            return
        i = sel[0]
        self._waypoints[i - 1], self._waypoints[i] = self._waypoints[i], self._waypoints[i - 1]
        self._refresh_wp_list()
        self.wp_list.selection_set(i - 1)

    def _move_dn(self):
        sel = self.wp_list.curselection()
        if not sel or sel[0] >= len(self._waypoints) - 1:
            return
        i = sel[0]
        self._waypoints[i + 1], self._waypoints[i] = self._waypoints[i], self._waypoints[i + 1]
        self._refresh_wp_list()
        self.wp_list.selection_set(i + 1)

    def _save(self):
        try:
            uid = self.vars["uid"].get().strip()
            if not uid:
                raise ValueError("ID không được để trống")
            self.on_save({
                "uid":       uid,
                "etype":     self.etype_var.get(),
                "lat":       float(self.vars["lat"].get()),
                "lng":       float(self.vars["lng"].get()),
                "interval":  float(self.vars["interval"].get()),
                "step":      float(self.vars["step"].get()),
                "waypoints": list(self._waypoints),
            })
            self.destroy()
        except ValueError as exc:
            messagebox.showerror("Lỗi", str(exc), parent=self)




class IncidentDialog(tk.Toplevel):
    """
    Dialog fire incident thủ công.
    - UAV: nhập tọa độ sự cố
    - RES/AMB + SOS: dùng tọa độ hiện tại của entity, không cho nhập
    """

    def __init__(self, parent, uid: str, etype: str, entity: Entity, on_fire: Callable[[float, float, str, str], None]):
        super().__init__(parent)
        self.title(f"🚨  Trigger Incident – {uid}")
        self.resizable(False, False)
        self.grab_set()

        available_types = IncidentType.options_for(etype)
        self._entity    = entity
        self._on_fire   = on_fire

        desc_hints: dict[str, str] = {
            "incident": "Phát hiện sự cố / điểm cần cứu hộ",
            "rescue":   "Đang tiến hành cứu hộ tại hiện trường",
            "sos":      "Cần hỗ trợ khẩn – nguy hiểm cao",
        }

        self.vars: dict[str, tk.StringVar] = {}
        self.type_var = tk.StringVar(value=available_types[0])

        tk.Label(self, text="Loại sự cố:", width=13, anchor="e").grid(row=0, column=0, padx=10, pady=8)

        type_labels = {
            "incident": "🔴  incident – phát hiện sự cố",
            "rescue":   "🟡  rescue  – điểm cứu hộ",
            "sos":      "🆘  sos     – cần hỗ trợ khẩn",
        }
        self._label_to_type = {type_labels[t]: t for t in available_types}
        cb = ttk.Combobox(
            self,
            textvariable=self.type_var,
            values=[type_labels[t] for t in available_types],
            state="readonly",
            width=34,
        )
        cb.grid(row=0, column=1, padx=10)
        cb.set(type_labels[available_types[0]])

        self._coord_frame = tk.Frame(self)
        self._coord_frame.grid(row=1, column=0, columnspan=2)

        v_lat = tk.StringVar(value=str(round(entity.lat, 7)))
        v_lng = tk.StringVar(value=str(round(entity.lng, 7)))
        self.vars["lat"] = v_lat
        self.vars["lng"] = v_lng

        tk.Label(self._coord_frame, text="Lat sự cố:", width=13, anchor="e").grid(row=0, column=0, padx=10, pady=8)
        tk.Entry(self._coord_frame, textvariable=v_lat, width=36).grid(row=0, column=1, padx=10)
        tk.Label(self._coord_frame, text="Lng sự cố:", width=13, anchor="e").grid(row=1, column=0, padx=10, pady=8)
        tk.Entry(self._coord_frame, textvariable=v_lng, width=36).grid(row=1, column=1, padx=10)

        self._pos_label = tk.Label(
            self,
            text=f"📍 Dùng vị trí hiện tại: {round(entity.lat,5)}, {round(entity.lng,5)}",
            fg="#f59e0b",
            font=("Helvetica", 9),
        )

        v_desc = tk.StringVar(value=desc_hints.get(available_types[0], ""))
        self.vars["desc"] = v_desc
        tk.Label(self, text="Mô tả:", width=13, anchor="e").grid(row=3, column=0, padx=10, pady=8)
        tk.Entry(self, textvariable=v_desc, width=36).grid(row=3, column=1, padx=10)

        def _on_type_change(*_):
            selected = self._label_to_type.get(self.type_var.get(), available_types[0])
            v_desc.set(desc_hints.get(selected, ""))
            is_sos = selected == IncidentType.SOS and etype in ("rescuer", "ambulance")
            if is_sos:
                self._coord_frame.grid_remove()
                self._pos_label.grid(row=1, column=0, columnspan=2, pady=4)
            else:
                self._pos_label.grid_remove()
                self._coord_frame.grid()

        self.type_var.trace_add("write", _on_type_change)
        _on_type_change() 

        tk.Button(
            self,
            text="🚨  Fire Incident",
            command=self._fire,
            bg="#7c3aed", fg="white",
            font=("Helvetica", 10, "bold"),
            padx=10, pady=4,
        ).grid(row=4, column=0, columnspan=2, pady=14)

    def _fire(self):
        try:
            selected = self._label_to_type.get(self.type_var.get(), IncidentType.INCIDENT)
            is_sos   = selected == IncidentType.SOS and self._entity.etype in ("rescuer", "ambulance")

            if is_sos:
                lat = self._entity.lat
                lng = self._entity.lng
            else:
                lat = float(self.vars["lat"].get())
                lng = float(self.vars["lng"].get())

            self._on_fire(lat, lng, self.vars["desc"].get(), selected)
            self.destroy()
        except ValueError:
            messagebox.showerror("Lỗi", "Lat/Lng phải là số thực", parent=self)



class IncidentManagerDialog(tk.Toplevel):
    def __init__(self, parent, entity: Entity):
        super().__init__(parent)
        self.title(f"Auto Incidents – {entity.uid}")
        self.grab_set()
        self.entity = entity
        self._build()

    def _build(self):
        tk.Label(self, text="Danh sách trigger tự động:", font=("Helvetica", 10, "bold")).pack(anchor="w", padx=10, pady=(10, 2))

        cols = ("trigger", "incident", "type", "desc", "radius", "fired")
        self.tree = ttk.Treeview(self, columns=cols, show="headings", height=8)
        widths = {"trigger": 145, "incident": 145, "type": 72, "desc": 200, "radius": 55, "fired": 36}
        for c in cols:
            self.tree.heading(c, text=c.capitalize())
            self.tree.column(c, width=widths[c], anchor="center")
        self.tree.pack(fill=tk.BOTH, expand=True, padx=10, pady=4)
        self._refresh()

        btns = tk.Frame(self)
        btns.pack(fill=tk.X, padx=10, pady=6)
        tk.Button(btns, text="+ Thêm",          command=self._add).pack(side=tk.LEFT, padx=4)
        tk.Button(btns, text="🗑 Xóa",          command=self._del).pack(side=tk.LEFT, padx=4)
        tk.Button(btns, text="🔄 Reset tất cả", command=self._reset_all).pack(side=tk.LEFT, padx=4)
        tk.Button(btns, text="Đóng",             command=self.destroy).pack(side=tk.RIGHT, padx=4)

    def _refresh(self):
        self.tree.delete(*self.tree.get_children())
        type_icons = {"incident": "🔴", "rescue": "🟡", "sos": "🆘"}
        for i, inc in enumerate(self.entity.incidents):
            icon     = type_icons.get(inc.incident_type, "")
            inc_pos  = "📍 Vị trí hiện tại" if inc.use_entity_pos or inc.incident_type == IncidentType.SOS else f"{inc.incident_lat:.5f},{inc.incident_lng:.5f}"
            self.tree.insert("", tk.END, iid=str(i), values=(
                f"{inc.trigger_lat:.5f},{inc.trigger_lng:.5f}",
                inc_pos,
                f"{icon} {inc.incident_type}",
                inc.desc[:28] + ("…" if len(inc.desc) > 28 else ""),
                inc.radius,
                "✅" if inc.fired else "—",
            ))

    def _add(self):
        dlg = tk.Toplevel(self)
        dlg.title("Thêm Auto Incident Trigger")
        dlg.grab_set()
        dlg.resizable(False, False)

        available = IncidentType.options_for(self.entity.etype)
        type_var  = tk.StringVar(value=available[0])

        tk.Label(dlg, text="Loại:", width=15, anchor="e").grid(row=0, column=0, padx=8, pady=6)
        ttk.Combobox(dlg, textvariable=type_var, values=available, state="readonly", width=26).grid(row=0, column=1, padx=8)

        t_fields = [("Trigger Lat", "t_lat", "21.5880"), ("Trigger Lng", "t_lng", "105.8550")]
        vs: dict[str, tk.StringVar] = {}
        for r, (lbl, key, default) in enumerate(t_fields, start=1):
            tk.Label(dlg, text=lbl + ":", width=15, anchor="e").grid(row=r, column=0, padx=8, pady=6)
            v = tk.StringVar(value=default)
            vs[key] = v
            tk.Entry(dlg, textvariable=v, width=28).grid(row=r, column=1, padx=8)

        inc_frame = tk.Frame(dlg)
        inc_frame.grid(row=3, column=0, columnspan=2)

        i_lat_var = tk.StringVar(value="21.5875")
        i_lng_var = tk.StringVar(value="105.8560")
        vs["i_lat"] = i_lat_var
        vs["i_lng"] = i_lng_var

        tk.Label(inc_frame, text="Incident Lat:", width=15, anchor="e").grid(row=0, column=0, padx=8, pady=6)
        tk.Entry(inc_frame, textvariable=i_lat_var, width=28).grid(row=0, column=1, padx=8)
        tk.Label(inc_frame, text="Incident Lng:", width=15, anchor="e").grid(row=1, column=0, padx=8, pady=6)
        tk.Entry(inc_frame, textvariable=i_lng_var, width=28).grid(row=1, column=1, padx=8)

        pos_label = tk.Label(dlg, text="📍 Sẽ dùng vị trí hiện tại của entity", fg="#f59e0b", font=("Helvetica", 9))

        desc_var   = tk.StringVar(value="Phát hiện ngập")
        radius_var = tk.StringVar(value="0.0008")

        tk.Label(dlg, text="Mô tả:",        width=15, anchor="e").grid(row=4, column=0, padx=8, pady=6)
        tk.Entry(dlg, textvariable=desc_var, width=28).grid(row=4, column=1, padx=8)
        tk.Label(dlg, text="Radius (deg):", width=15, anchor="e").grid(row=5, column=0, padx=8, pady=6)
        tk.Entry(dlg, textvariable=radius_var, width=28).grid(row=5, column=1, padx=8)

        def _on_type(*_):
            is_sos = type_var.get() == IncidentType.SOS and self.entity.etype in ("rescuer", "ambulance")
            if is_sos:
                inc_frame.grid_remove()
                pos_label.grid(row=3, column=0, columnspan=2, pady=4)
            else:
                pos_label.grid_remove()
                inc_frame.grid()

        type_var.trace_add("write", _on_type)
        _on_type()

        def _save():
            try:
                is_sos = type_var.get() == IncidentType.SOS and self.entity.etype in ("rescuer", "ambulance")
                self.entity.incidents.append(IncidentTrigger(
                    trigger_lat=float(vs["t_lat"].get()),
                    trigger_lng=float(vs["t_lng"].get()),
                    incident_lat=float(vs["i_lat"].get()) if not is_sos else 0.0,
                    incident_lng=float(vs["i_lng"].get()) if not is_sos else 0.0,
                    desc=desc_var.get(),
                    radius=float(radius_var.get()),
                    incident_type=type_var.get(),
                    use_entity_pos=is_sos,
                ))
                dlg.destroy()
                self._refresh()
            except ValueError:
                messagebox.showerror("Lỗi", "Giá trị số không hợp lệ", parent=dlg)

        tk.Button(dlg, text="Lưu", command=_save, bg="#22c55e", fg="white", width=10).grid(row=6, column=0, columnspan=2, pady=10)
        dlg.wait_window()

    def _del(self):
        sel = self.tree.selection()
        if not sel:
            return
        self.entity.incidents.pop(int(sel[0]))
        self._refresh()

    def _reset_all(self):
        for inc in self.entity.incidents:
            inc.reset()
        self._refresh()
        messagebox.showinfo("Reset", "Đã reset tất cả incident triggers", parent=self)



class SimApp(tk.Tk):
    COLORS = {
        "bg":      "#0f172a",
        "panel":   "#1e293b",
        "accent":  "#38bdf8",
        "green":   "#22c55e",
        "red":     "#ef4444",
        "orange":  "#f59e0b",
        "purple":  "#7c3aed",
        "text":    "#e2e8f0",
        "subtext": "#94a3b8",
    }

    def __init__(self):
        super().__init__()
        self.title("🚁 Rescue Simulator")
        self.geometry("1100x720")
        self.configure(bg=self.COLORS["bg"])

        self.entities: dict[str, Entity] = {}
        self._refresh_job: Optional[str] = None

        self._build_ui()
        self._load_defaults()
        self._start_auto_refresh()
        self.protocol("WM_DELETE_WINDOW", self._on_close)

    def _build_ui(self):
        bar = tk.Frame(self, bg=self.COLORS["panel"], pady=8)
        bar.pack(fill=tk.X)
        tk.Label(bar, text="🚁  Rescue Simulator", bg=self.COLORS["panel"], fg=self.COLORS["accent"], font=("Helvetica", 15, "bold")).pack(side=tk.LEFT, padx=16)
        tk.Label(bar, text=f"broker: {BROKER}:{PORT}", bg=self.COLORS["panel"], fg=self.COLORS["subtext"], font=("Helvetica", 9)).pack(side=tk.RIGHT, padx=16)

        pane = tk.PanedWindow(self, orient=tk.HORIZONTAL, sashwidth=5, bg=self.COLORS["bg"])
        pane.pack(fill=tk.BOTH, expand=True)

        left = tk.Frame(pane, bg=self.COLORS["bg"], width=360)
        pane.add(left, minsize=320)

        tk.Label(left, text="Entities", bg=self.COLORS["bg"], fg=self.COLORS["text"], font=("Helvetica", 11, "bold")).pack(anchor="w", padx=10, pady=(10, 2))

        style = ttk.Style()
        style.theme_use("default")
        style.configure("Sim.Treeview", background="#1e293b", foreground=self.COLORS["text"], fieldbackground="#1e293b", rowheight=24)
        style.configure("Sim.Treeview.Heading", background="#334155", foreground=self.COLORS["accent"])
        style.map("Sim.Treeview", background=[("selected", "#334155")])

        cols = ("uid", "type", "status", "conn")
        self.tree = ttk.Treeview(left, columns=cols, show="headings", style="Sim.Treeview", height=16)
        w = {"uid": 90, "type": 80, "status": 90, "conn": 50}
        h = {"uid": "ID", "type": "Type", "status": "Status", "conn": "🔗"}
        for c in cols:
            self.tree.heading(c, text=h[c])
            self.tree.column(c, width=w[c], anchor="center")

        sb_tree = tk.Scrollbar(left, command=self.tree.yview)
        self.tree.configure(yscrollcommand=sb_tree.set)
        self.tree.pack(side=tk.LEFT, fill=tk.BOTH, expand=True, padx=(10, 0), pady=4)
        sb_tree.pack(side=tk.LEFT, fill=tk.Y, pady=4)
        self.tree.bind("<<TreeviewSelect>>", self._on_select)

        right = tk.Frame(pane, bg=self.COLORS["bg"])
        pane.add(right, minsize=500)

        ctrl = tk.Frame(right, bg=self.COLORS["panel"], padx=10, pady=8)
        ctrl.pack(fill=tk.X, padx=8, pady=8)

        def _btn(parent, text, cmd, bg="#334155", fg="white", **kw):
            return tk.Button(parent, text=text, command=cmd, bg=bg, fg=fg, relief=tk.FLAT, padx=8, pady=4, cursor="hand2", **kw)

        row1 = tk.Frame(ctrl, bg=self.COLORS["panel"])
        row1.pack(fill=tk.X, pady=3)
        _btn(row1, "➕ Thêm entity",     self._add_entity,       bg="#0ea5e9").pack(side=tk.LEFT, padx=4)
        _btn(row1, "✏️ Sửa entity",     self._edit_entity,      bg="#0ea5e9").pack(side=tk.LEFT, padx=4)
        _btn(row1, "🗑 Xóa entity",     self._delete_entity,    bg=self.COLORS["red"]).pack(side=tk.LEFT, padx=4)
        _btn(row1, "📍 Auto Incidents", self._manage_incidents, bg=self.COLORS["purple"]).pack(side=tk.LEFT, padx=4)

        row2 = tk.Frame(ctrl, bg=self.COLORS["panel"])
        row2.pack(fill=tk.X, pady=3)
        _btn(row2, "▶ Start",         self._start_entity, bg=self.COLORS["green"]).pack(side=tk.LEFT, padx=4)
        _btn(row2, "⏹ Stop",          self._stop_entity,  bg=self.COLORS["red"]).pack(side=tk.LEFT, padx=4)
        _btn(row2, "🔌 Ngắt kết nối", self._disconnect,   bg=self.COLORS["orange"]).pack(side=tk.LEFT, padx=4)
        _btn(row2, "📶 Kết nối lại",  self._reconnect,    bg="#10b981").pack(side=tk.LEFT, padx=4)

        row3 = tk.Frame(ctrl, bg=self.COLORS["panel"])
        row3.pack(fill=tk.X, pady=3)
        _btn(row3, "🚨 Fire Incident (thủ công)", self._trigger_incident, bg=self.COLORS["purple"], width=30).pack(side=tk.LEFT, padx=4)
        _btn(row3, "⏹ Stop ALL", self._stop_all, bg=self.COLORS["red"]).pack(side=tk.RIGHT, padx=4)

        detail = tk.LabelFrame(right, text="Entity hiện tại", bg=self.COLORS["panel"], fg=self.COLORS["accent"], padx=12, pady=8)
        detail.pack(fill=tk.X, padx=8, pady=4)

        self._detail: dict[str, tk.StringVar] = {}
        detail_fields = [("ID", "uid"), ("Type", "etype"), ("Lat", "lat"), ("Lng", "lng"), ("Status", "status"), ("Interval", "interval")]
        for row_i, (lbl, key) in enumerate(detail_fields):
            r, c = divmod(row_i, 2)
            tk.Label(detail, text=lbl + ":", bg=self.COLORS["panel"], fg=self.COLORS["subtext"], width=8, anchor="e").grid(row=r, column=c * 2, sticky="e", padx=(0, 4), pady=2)
            v = tk.StringVar(value="—")
            self._detail[key] = v
            tk.Label(detail, textvariable=v, bg=self.COLORS["panel"], fg=self.COLORS["text"], anchor="w", width=18).grid(row=r, column=c * 2 + 1, sticky="w")

        log_frame = tk.LabelFrame(right, text="Log", bg=self.COLORS["bg"], fg=self.COLORS["accent"])
        log_frame.pack(fill=tk.BOTH, expand=True, padx=8, pady=4)

        self.log_text = tk.Text(log_frame, state=tk.DISABLED, font=("Courier", 9), bg="#020617", fg=self.COLORS["subtext"], wrap=tk.WORD, relief=tk.FLAT)
        sb_log = tk.Scrollbar(log_frame, command=self.log_text.yview)
        self.log_text.configure(yscrollcommand=sb_log.set)
        sb_log.pack(side=tk.RIGHT, fill=tk.Y)
        self.log_text.pack(fill=tk.BOTH, expand=True)

    def _log(self, msg: str):
        ts = time.strftime("%H:%M:%S")
        def _append():
            self.log_text.configure(state=tk.NORMAL)
            self.log_text.insert(tk.END, f"[{ts}] {msg}\n")
            self.log_text.see(tk.END)
            self.log_text.configure(state=tk.DISABLED)
        self.after(0, _append)

    def _show_warning(self, uid: str, zone: str, lat, lng):
        """Hiện popup cảnh báo, tự đóng sau 30s."""
        win = tk.Toplevel(self)
        win.title("⚠️  CẢNH BÁO VÙNG NGUY HIỂM")
        win.configure(bg="#1e293b")
        win.resizable(False, False)
        win.attributes("-topmost", True)

        win.update_idletasks()
        w, h = 420, 220
        x = (win.winfo_screenwidth()  - w) // 2
        y = (win.winfo_screenheight() - h) // 2
        win.geometry(f"{w}x{h}+{x}+{y}")

        tk.Label(
            win, text="⚠️  CẢNH BÁO",
            bg="#1e293b", fg="#ef4444",
            font=("Helvetica", 18, "bold"),
        ).pack(pady=(20, 4))

        tk.Label(
            win, text=f"Thiết bị:  {uid}",
            bg="#1e293b", fg="#e2e8f0",
            font=("Helvetica", 11),
        ).pack()

        tk.Label(
            win, text=f"Vùng nguy hiểm:  {zone}",
            bg="#1e293b", fg="#f59e0b",
            font=("Helvetica", 11, "bold"),
        ).pack(pady=2)

        tk.Label(
            win, text=f"Tọa độ:  {lat}, {lng}",
            bg="#1e293b", fg="#94a3b8",
            font=("Helvetica", 10),
        ).pack()

        countdown_var = tk.StringVar(value="Tự đóng sau 30s")
        tk.Label(
            win, textvariable=countdown_var,
            bg="#1e293b", fg="#64748b",
            font=("Helvetica", 9),
        ).pack(pady=(8, 4))

        tk.Button(
            win, text="Đã hiểu — Đóng",
            command=win.destroy,
            bg="#ef4444", fg="white",
            relief=tk.FLAT, padx=16, pady=6,
            cursor="hand2", font=("Helvetica", 10, "bold"),
        ).pack()

        def _countdown(remaining: int):
            if not win.winfo_exists():
                return
            if remaining <= 0:
                win.destroy()
                return
            countdown_var.set(f"Tự đóng sau {remaining}s")
            win.after(1000, _countdown, remaining - 1)

        _countdown(30)

    def _refresh_tree(self):
        selected = self.tree.selection()
        self.tree.delete(*self.tree.get_children())
        for uid, e in self.entities.items():
            conn_icon = "🟢" if e.connected else "🔴"
            self.tree.insert("", tk.END, iid=uid, values=(uid, e.etype, e.status, conn_icon))
        if selected and selected[0] in self.entities:
            self.tree.selection_set(selected[0])

    def _start_auto_refresh(self):
        self._refresh_tree()
        self._update_detail()
        self._refresh_job = self.after(1500, self._start_auto_refresh)

    def _selected_uid(self) -> Optional[str]:
        sel = self.tree.selection()
        return sel[0] if sel else None

    def _on_select(self, _event):
        self._update_detail()

    def _update_detail(self):
        uid = self._selected_uid()
        if not uid or uid not in self.entities:
            return
        e = self.entities[uid]
        self._detail["uid"].set(e.uid)
        self._detail["etype"].set(e.etype)
        self._detail["lat"].set(f"{e.lat:.6f}")
        self._detail["lng"].set(f"{e.lng:.6f}")
        self._detail["status"].set(e.status)
        self._detail["interval"].set(f"{e.interval}s")

    def _add_entity(self):
        EntityDialog(self, on_save=self._save_entity)

    def _edit_entity(self):
        uid = self._selected_uid()
        if not uid:
            return messagebox.showinfo("Chú ý", "Hãy chọn một entity trước")
        EntityDialog(self, on_save=self._save_entity, entity=self.entities[uid])

    def _save_entity(self, data: dict):
        uid = data["uid"]
        if uid in self.entities:
            e           = self.entities[uid]
            e.etype     = data["etype"]
            e.interval  = data["interval"]
            e.step_deg  = data["step"]
            e.waypoints = data["waypoints"]
            self._log(f"✏️  Updated {uid}")
        else:
            e           = Entity(uid, data["etype"], data["lat"], data["lng"], interval=data["interval"], step_deg=data["step"])
            e.waypoints = data["waypoints"]
            e.log       = self._log
            e.on_warning = self._show_warning
            self.entities[uid] = e
            self._log(f"➕ Added entity {uid} ({data['etype']})")
        self._refresh_tree()

    def _delete_entity(self):
        uid = self._selected_uid()
        if not uid:
            return
        if messagebox.askyesno("Xóa entity", f"Xóa {uid}?"):
            self.entities[uid].stop()
            del self.entities[uid]
            self._log(f"🗑 Deleted {uid}")
            self._refresh_tree()

    def _start_entity(self):
        uid = self._selected_uid()
        if not uid:
            return
        self.entities[uid].start()
        self._log(f"▶ Started {uid}")

    def _stop_entity(self):
        uid = self._selected_uid()
        if not uid:
            return
        self.entities[uid].stop()
        self._log(f"⏹ Stopped {uid}")

    def _disconnect(self):
        uid = self._selected_uid()
        if not uid:
            return
        self.entities[uid].disconnect()
        self._log(f"🔌 Disconnected {uid}")

    def _reconnect(self):
        uid = self._selected_uid()
        if not uid:
            return
        self.entities[uid].connect()
        self._log(f"📶 Reconnecting {uid}…")

    def _stop_all(self):
        if not messagebox.askyesno("Stop ALL", "Dừng tất cả entities?"):
            return
        for e in self.entities.values():
            e.stop()
        self._log("⏹ Stopped ALL entities")

    def _trigger_incident(self):
        uid = self._selected_uid()
        if not uid:
            return messagebox.showinfo("Chú ý", "Hãy chọn entity trước")

        entity = self.entities[uid]

        def _fire(lat: float, lng: float, desc: str, incident_type: str):
            entity.trigger_incident_manual(lat, lng, desc, incident_type)
            self._log(f"🚨 [{incident_type}] fired by {uid} @ ({lat:.5f},{lng:.5f})")

        IncidentDialog(self, uid=uid, etype=entity.etype, entity=entity, on_fire=_fire)

    def _manage_incidents(self):
        uid = self._selected_uid()
        if not uid:
            return messagebox.showinfo("Chú ý", "Hãy chọn entity trước")
        IncidentManagerDialog(self, entity=self.entities[uid])

    def _load_defaults(self):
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
                        trigger_lat=21.5880,  trigger_lng=105.8550,
                        incident_lat=21.5875, incident_lng=105.8560,
                        desc="Sạt lở taluy – đường CM Tháng Tám bị chặn hoàn toàn",
                        incident_type=IncidentType.INCIDENT,
                    ),
                    IncidentTrigger(
                        trigger_lat=21.5865,  trigger_lng=105.8530,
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
                        trigger_lat=21.5858,  trigger_lng=105.8545,
                        incident_lat=0.0,     incident_lng=0.0,  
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
                        trigger_lat=21.5855,  trigger_lng=105.8575,
                        incident_lat=0.0,     incident_lng=0.0, 
                        desc="AMB_01 bị chặn đường – không tiếp cận được bệnh nhân",
                        incident_type=IncidentType.SOS,
                        use_entity_pos=True,  
                    ),
                ],
            },
        ]

        for d in defaults:
            e           = Entity(d["uid"], d["etype"], d["lat"], d["lng"], interval=d["interval"], step_deg=d["step"])
            e.waypoints = d["waypoints"]
            e.incidents = d.get("incidents", [])
            e.log       = self._log
            e.on_warning = self._show_warning
            self.entities[d["uid"]] = e
            self._log(f"📋 Loaded default entity: {d['uid']} ({d['etype']})")

        self._refresh_tree()

    def _on_close(self):
        if self._refresh_job:
            self.after_cancel(self._refresh_job)
        for e in self.entities.values():
            e.stop()
        self.destroy()


if __name__ == "__main__":
    app = SimApp()
    app.mainloop()