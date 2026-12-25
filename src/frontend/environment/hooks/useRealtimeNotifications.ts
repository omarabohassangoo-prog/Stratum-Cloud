import { useEffect, useRef, useState } from 'react';
import { emsApi } from '../services/emsApi.ts';
import type { SystemStatusPayload } from '../services/enterpriseApi.ts';

export interface RealtimeNotificationEvent {
  id: string;
  category: string;
  severity: string;
  titleEn: string;
  titleAr: string;
  sourceService: string;
  createdAt: string;
}

interface RealtimeHookOptions {
  enabled: boolean;
  onNotification?: (item: RealtimeNotificationEvent) => void;
  onSystemStatus?: (status: SystemStatusPayload) => void;
  onSessionRevoked?: () => void;
}

export function useRealtimeNotifications(options: RealtimeHookOptions) {
  const [connected, setConnected] = useState(false);
  const [lastEventAt, setLastEventAt] = useState<string | null>(null);
  const callbacksRef = useRef(options);
  callbacksRef.current = options;

  useEffect(() => {
    if (!options.enabled) {
      setConnected(false);
      return;
    }

    let disposed = false;
    let ws: WebSocket | null = null;
    let retryTimer: number | null = null;
    let pingTimer: number | null = null;
    let retryCount = 0;

    const connect = () => {
      if (disposed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const token = emsApi.getToken();
      const qs = new URLSearchParams({ channels: 'notifications,status,services' });
      if (token) qs.set('token', token);
      const url = `${proto}//${window.location.host}/ws?${qs.toString()}`;

      try {
        ws = new WebSocket(url);
      } catch {
        return;
      }

      ws.onopen = () => {
        if (disposed) return;
        retryCount = 0;
        setConnected(true);
        pingTimer = window.setInterval(() => {
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 25_000);
      };

      ws.onmessage = (msg) => {
        if (disposed) return;
        try {
          const payload = JSON.parse(String(msg.data)) as { event?: string; data?: Record<string, unknown>; timestamp?: string };
          if (payload.timestamp) setLastEventAt(payload.timestamp);
          if (payload.event === 'notification:new' && payload.data) {
            callbacksRef.current.onNotification?.(payload.data as unknown as RealtimeNotificationEvent);
          } else if (payload.event === 'system:mode_changed' && payload.data) {
            callbacksRef.current.onSystemStatus?.(payload.data as unknown as SystemStatusPayload);
          } else if (payload.event === 'session:revoked') {
            callbacksRef.current.onSessionRevoked?.();
          }
        } catch {
          // Ignore malformed WS messages
        }
      };

      ws.onclose = () => {
        setConnected(false);
        if (pingTimer) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        if (!disposed) {
          const delay = Math.min(20_000, 1500 * 2 ** Math.min(retryCount, 4));
          retryCount += 1;
          retryTimer = window.setTimeout(connect, delay);
        }
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    connect();

    return () => {
      disposed = true;
      setConnected(false);
      if (retryTimer) window.clearTimeout(retryTimer);
      if (pingTimer) window.clearInterval(pingTimer);
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        ws.close();
      }
    };
  }, [options.enabled]);

  return { connected, lastEventAt };
}
