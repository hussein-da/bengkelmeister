import { networkInterfaces } from 'node:os';
import type { IncomingMessage, Server } from 'node:http';
import type { Http2SecureServer } from 'node:http2';
import type { Duplex } from 'node:stream';
import { WebSocketServer } from 'ws';
import type { WebSocket } from 'ws';
import { RelayHub } from '../src/lib/relay.ts';

// gemeinsamer relay für den dev-server (vite) und den produktionsserver

export const RELAY_PATH = '/relay';
export const DEFAULT_STUN = 'stun:stun.l.google.com:19302';

// adressen des rechners im lokalen netz, für den qr-code auf dem publikumsbildschirm
export function lanAddresses(): string[] {
  const out: string[] = [];
  for (const list of Object.values(networkInterfaces())) {
    for (const i of list ?? []) if (i.family === 'IPv4' && !i.internal) out.push(i.address);
  }
  return out;
}

// stun-server für webrtc aus STUN_URLS, durch komma getrennt. leer gesetzt heißt: keiner, nur lokales netz
export function iceConfig(value: string | undefined = process.env.STUN_URLS): { iceServers: { urls: string[] }[] } {
  const urls = (value ?? DEFAULT_STUN)
    .split(',')
    .map((u) => u.trim())
    .filter((u) => /^stuns?:[^\s]+$/.test(u));
  return { iceServers: urls.length ? [{ urls }] : [] };
}

export interface RelayOptions {
  // false lehnt den handshake ab, zum beispiel ohne passwort oder von fremder herkunft
  verify?: (req: IncomingMessage) => { ok: true } | { ok: false; status: number; headers?: Record<string, string> };
  maxClients?: number;
  // regelmäßiger ping, damit tote verbindungen hinter einem proxy auffallen
  pingMs?: number;
}

const reject = (socket: Duplex, status: number, headers: Record<string, string> = {}) => {
  const lines = Object.entries(headers).map(([k, v]) => `${k}: ${v}\r\n`).join('');
  socket.end(`HTTP/1.1 ${status} ${status === 401 ? 'Unauthorized' : status === 403 ? 'Forbidden' : 'Service Unavailable'}\r\n${lines}Connection: close\r\nContent-Length: 0\r\n\r\n`);
};

// hängt den relay an einen http-server, er teilt sich port und zertifikat mit der seite
export function attachRelay(http: Server | Http2SecureServer, options: RelayOptions = {}): { hub: RelayHub; close: () => void } {
  const hub = new RelayHub();
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1_000_000 });
  const alive = new WeakMap<WebSocket, boolean>();

  wss.on('connection', (socket: WebSocket) => {
    alive.set(socket, true);
    const id = hub.connect({ send: (data) => socket.readyState === socket.OPEN && socket.send(data) });
    socket.on('pong', () => alive.set(socket, true));
    socket.on('message', (data) => hub.receive(id, data.toString()));
    socket.on('close', () => hub.disconnect(id));
    socket.on('error', () => hub.disconnect(id));
  });

  const ping = options.pingMs
    ? setInterval(() => {
        for (const socket of wss.clients) {
          if (!alive.get(socket)) {
            socket.terminate();
            continue;
          }
          alive.set(socket, false);
          socket.ping();
        }
      }, options.pingMs)
    : undefined;
  ping?.unref();

  http.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const path = (req.url ?? '').split('?')[0];
    if (path !== RELAY_PATH) return;
    const check = options.verify?.(req) ?? { ok: true };
    if (!check.ok) return reject(socket, check.status, check.headers);
    if (options.maxClients && wss.clients.size >= options.maxClients) return reject(socket, 503);
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });

  return {
    hub,
    close: () => {
      if (ping) clearInterval(ping);
      for (const socket of wss.clients) socket.terminate();
      wss.close();
    },
  };
}
