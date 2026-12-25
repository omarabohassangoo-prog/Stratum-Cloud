import type { IncomingMessage, Server as HttpServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import type { ActorContext } from '../environment/types.ts';
import type { EmsAuthStore } from '../../modules/environment/authStore.ts';

export interface RealtimeMessage {
  event: string;
  data: Record<string, unknown>;
  timestamp: string;
}

interface ConnectedClient {
  ws: WebSocket;
  actor: ActorContext | null;
  channels: Set<string>;
}

/**
 * Real WebSocket broadcast hub mounted on `/ws` via HTTP server upgrade.
 * Never touches Vite HMR; pushes live operation notifications, service transitions,
 * operational mode updates, and session revocation signals.
 */
export class RealtimeHub {
  private readonly wss: WebSocketServer;
  private readonly clients = new Set<ConnectedClient>();
  private readonly authStore?: EmsAuthStore;

  constructor(authStore?: EmsAuthStore) {
    this.authStore = authStore;
    this.wss = new WebSocketServer({ noServer: true });
    this.wss.on('connection', (ws: WebSocket, req: IncomingMessage, actor: ActorContext | null) => {
      const url = new URL(req.url || '/ws', 'http://localhost');
      const requestedChannels = (url.searchParams.get('channels') || 'notifications,status,services')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const client: ConnectedClient = {
        ws,
        actor,
        channels: new Set(actor ? requestedChannels : ['status']),
      };
      this.clients.add(client);

      ws.send(
        JSON.stringify({
          event: 'connected',
          data: {
            authenticated: Boolean(actor),
            role: actor?.role ?? 'public',
            channels: Array.from(client.channels),
          },
          timestamp: new Date().toISOString(),
        })
      );

      ws.on('message', (raw) => {
        try {
          const parsed = JSON.parse(raw.toString('utf8')) as { type?: string };
          if (parsed.type === 'ping') {
            ws.send(JSON.stringify({ event: 'pong', data: {}, timestamp: new Date().toISOString() }));
          }
        } catch {
          // Ignore malformed client frames
        }
      });

      ws.on('close', () => {
        this.clients.delete(client);
      });
    });
  }

  public attachToServer(server: HttpServer): void {
    server.on('upgrade', (req, socket, head) => {
      try {
        const url = new URL(req.url || '/', 'http://localhost');
        if (url.pathname !== '/ws') {
          return;
        }
        const tokenParam = url.searchParams.get('token') || '';
        const authHeader = req.headers.authorization?.startsWith('Bearer ')
          ? req.headers.authorization.slice('Bearer '.length).trim()
          : '';
        const rawToken = tokenParam || authHeader;
        const actor = rawToken && this.authStore ? this.authStore.verifyToken(rawToken) : null;

        this.wss.handleUpgrade(req, socket, head, (ws) => {
          this.wss.emit('connection', ws, req, actor);
        });
      } catch {
        socket.destroy();
      }
    });
  }

  public broadcast(channel: string, event: string, data: Record<string, unknown>, targetUserId?: string): number {
    const payload = JSON.stringify({
      event,
      data,
      timestamp: new Date().toISOString(),
    } satisfies RealtimeMessage);

    let sent = 0;
    for (const client of this.clients) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;
      if (!client.channels.has(channel) && channel !== 'all') continue;
      if (channel !== 'status' && !client.actor) continue;
      if (targetUserId && client.actor?.id !== targetUserId && client.actor?.role !== 'super_admin') continue;
      try {
        client.ws.send(payload);
        sent++;
      } catch {
        // Ignore broken sockets
      }
    }
    return sent;
  }

  public disconnectUserSessions(userId: string): number {
    let closed = 0;
    for (const client of this.clients) {
      if (client.actor?.id === userId) {
        try {
          client.ws.send(
            JSON.stringify({
              event: 'session:revoked',
              data: { userId, reason: 'Session terminated remotely or logged out.' },
              timestamp: new Date().toISOString(),
            })
          );
          client.ws.close(4001, 'Session revoked');
          closed++;
        } catch {
          // Ignore close error
        }
      }
    }
    return closed;
  }

  public getStats(): { connectedClients: number; authenticatedClients: number } {
    let authCount = 0;
    for (const c of this.clients) {
      if (c.actor) authCount++;
    }
    return {
      connectedClients: this.clients.size,
      authenticatedClients: authCount,
    };
  }
}
