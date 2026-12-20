import type { ClientMsg, ClientRole, ServerMsg } from '../lib/relay';

export type LinkStatus = 'off' | 'connecting' | 'open';

export interface RelayHandlers {
  onStatus: (status: LinkStatus) => void;
  onMessage: (msg: ServerMsg) => void;
  // versatz der serveruhr zur eigenen uhr und laufzeit in millisekunden
  onClock: (offsetMs: number, rttMs: number) => void;
}

const PING_MS = 2000;
const RETRY_MS = [500, 1000, 2000, 4000];

export const relayUrl = (): string => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/relay`;

// verbindung zum lokalen relay mit selbstständigem neu verbinden
export class RelayClient {
  private socket: WebSocket | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private attempts = 0;
  private everOpen = false;
  private stopped = false;
  status: LinkStatus = 'connecting';

  constructor(
    private readonly role: ClientRole,
    private readonly handlers: RelayHandlers,
    private readonly name?: string,
    private readonly url: string = relayUrl(),
  ) {}

  start(): void {
    this.stopped = false;
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    if (this.pingTimer) clearInterval(this.pingTimer);
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.socket?.close();
    this.socket = null;
  }

  private set(status: LinkStatus): void {
    if (this.status === status) return;
    this.status = status;
    this.handlers.onStatus(status);
  }

  private connect(): void {
    if (this.stopped) return;
    let socket: WebSocket;
    try {
      socket = new WebSocket(this.url);
    } catch {
      this.fail();
      return;
    }
    this.socket = socket;
    socket.onopen = () => {
      this.attempts = 0;
      this.everOpen = true;
      this.send({ type: 'hello', role: this.role, name: this.name });
      this.set('open');
      this.ping();
      this.pingTimer = setInterval(() => this.ping(), PING_MS);
    };
    socket.onmessage = (e) => {
      let msg: ServerMsg;
      try {
        msg = JSON.parse(String(e.data)) as ServerMsg;
      } catch {
        return;
      }
      if (msg.type === 'pong') {
        const rtt = Date.now() - msg.t;
        this.handlers.onClock(msg.now + rtt / 2 - Date.now(), rtt);
        return;
      }
      if (msg.type === 'welcome') this.handlers.onClock(msg.now - Date.now(), 0);
      this.handlers.onMessage(msg);
    };
    socket.onclose = () => {
      if (this.pingTimer) clearInterval(this.pingTimer);
      this.fail();
    };
    socket.onerror = () => socket.close();
  }

  // ohne server (zum beispiel auf github pages) bleibt der status aus, damit die oberfläche in den wiedergabemodus geht
  private fail(): void {
    if (this.stopped) return;
    this.set(this.everOpen ? 'connecting' : 'off');
    const wait = RETRY_MS[Math.min(this.attempts++, RETRY_MS.length - 1)];
    this.retryTimer = setTimeout(() => this.connect(), wait);
  }

  private ping(): void {
    this.send({ type: 'ping', t: Date.now() });
  }

  send(msg: ClientMsg): boolean {
    if (this.socket?.readyState !== WebSocket.OPEN) return false;
    this.socket.send(JSON.stringify(msg));
    return true;
  }
}
