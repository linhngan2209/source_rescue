import { useEffect, useRef, useState, useCallback } from 'react';
import { io, Socket } from 'socket.io-client';
import { SOCKET_URL, WS_TOPIC, WS_MESSAGE } from '../constants/ws';
import type { DeviceUpdatePayload, AlertPayload, AnomalyEvent } from '../types';

interface SignalPayload {
  deviceId: string;
  lat: number;
  lng: number;
}

interface UseSocketOptions {
  onDeviceUpdate:  (data: DeviceUpdatePayload) => void;
  onAlert:         (data: AlertPayload) => void;
  onAnomaly?:      (data: AnomalyEvent) => void;
  onSignalChange?: (deviceId: string, type: 'signal_lost' | 'signal_recovered', lat: number, lng: number) => void;
}

export function useSocket({ onDeviceUpdate, onAlert, onAnomaly, onSignalChange }: UseSocketOptions) {
  const [connected, setConnected] = useState(false);
  const socketRef = useRef<Socket | null>(null);

  const onDeviceUpdateRef = useRef(onDeviceUpdate);
  const onAlertRef        = useRef(onAlert);
  const onAnomalyRef      = useRef(onAnomaly);
  const onSignalChangeRef = useRef(onSignalChange);

  onDeviceUpdateRef.current = onDeviceUpdate;
  onAlertRef.current        = onAlert;
  onAnomalyRef.current      = onAnomaly;
  onSignalChangeRef.current = onSignalChange;

  useEffect(() => {
    const socket = io(SOCKET_URL, { transports: ['websocket'] });
    socketRef.current = socket;

    socket.on('connect',    () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));

    socket.on('notification', (payload: {
      topic:   number;
      message: number;
      data:    unknown;
    }) => {
      const { topic, message, data } = payload;

      if (topic === WS_TOPIC.TRACKING && message === WS_MESSAGE.DEVICE_UPDATE) {
        onDeviceUpdateRef.current(data as DeviceUpdatePayload);
        return;
      }

      if (topic === WS_TOPIC.ALERT) {
        onAlertRef.current(data as AlertPayload);
        return;
      }

      if (topic === WS_TOPIC.INCIDENT) {
        onAnomalyRef.current?.(data as AnomalyEvent);
        return;
      }

      if (topic === WS_TOPIC.SIGNAL) {
        const d = data as SignalPayload;
        if (message === WS_MESSAGE.SIGNAL_LOST) {
          onSignalChangeRef.current?.(d.deviceId, 'signal_lost', d.lat, d.lng);
        }
        if (message === WS_MESSAGE.SIGNAL_RECOVERED) {
          onSignalChangeRef.current?.(d.deviceId, 'signal_recovered', d.lat, d.lng);
        }
        return;
      }
    });

    return () => { socket.disconnect(); };
  }, []);

  const publish = useCallback((event: string, data: unknown) => {
    socketRef.current?.emit(event, data);
  }, []);

  return { connected, publish };
}