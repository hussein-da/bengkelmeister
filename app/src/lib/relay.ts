import { SAMPLE_STEP_COUNT, initialDemo, reduceDemo } from './demo.ts';
import type { DemoCommand, DemoState } from './demo.ts';
import type { GhostFrame } from './recordingSession';
import type { Lang } from './types';

// nachrichten zwischen den geräten der demo und dem lokalen relay
export type ClientRole = 'meister' | 'technician' | 'regie' | 'stage' | 'viewer';

export interface PeerInfo {
  id: string;
  role: ClientRole;
  name?: string;
}

// rückmeldung der technikerin, erscheint live im dashboard
export interface LiveFeedback {
  id: string;
  at: string;
  errorCode: string;
  cause: string;
  solution: string;
  lang: Lang;
}

export type ClientMsg =
  | { type: 'hello'; role: ClientRole; name?: string }
  | { type: 'cmd'; cmd: DemoCommand }
  | { type: 'pose'; frame: GhostFrame }
  | { type: 'signal'; to: string; data: unknown }
  | { type: 'instruction'; instruction: unknown }
  | { type: 'feedback'; entry: LiveFeedback }
  | { type: 'ping'; t: number };

export type ServerMsg =
  | { type: 'welcome'; id: string; state: DemoState; peers: PeerInfo[]; now: number; instruction: unknown | null; feedback: LiveFeedback[] }
  | { type: 'peers'; peers: PeerInfo[] }
  | { type: 'state'; state: DemoState; now: number }
  | { type: 'pose'; from: string; frame: GhostFrame }
  | { type: 'signal'; from: string; data: unknown }
  | { type: 'instruction'; instruction: unknown }
  | { type: 'feedback'; entry: LiveFeedback }
  | { type: 'cleared' }
  | { type: 'pong'; t: number; now: number };

export interface Sink {
  send(data: string): void;
}

const ROLES: ClientRole[] = ['meister', 'technician', 'regie', 'stage', 'viewer'];
const MAX_MESSAGE = 600_000;
const MAX_FEEDBACK = 50;

interface Client {
  id: string;
  sink: Sink;
  role: ClientRole | null;
  name?: string;
}

// kern des relays ohne netzwerk, damit er sich testen lässt
export class RelayHub {
  private clients = new Map<string, Client>();
  private counter = 0;
  state: DemoState = initialDemo('en');
  instruction: unknown | null = null;
  stepCount = SAMPLE_STEP_COUNT;
  feedback: LiveFeedback[] = [];

  constructor(private readonly now: () => number = Date.now) {}

  connect(sink: Sink): string {
    const id = `c${++this.counter}`;
    this.clients.set(id, { id, sink, role: null });
    return id;
  }

  disconnect(id: string): void {
    if (this.clients.delete(id)) this.broadcastPeers();
  }

  peers(): PeerInfo[] {
    return [...this.clients.values()].filter((c) => c.role).map((c) => ({ id: c.id, role: c.role!, name: c.name }));
  }

  private to(id: string, msg: ServerMsg): void {
    this.clients.get(id)?.sink.send(JSON.stringify(msg));
  }

  private broadcast(msg: ServerMsg, except?: string, roles?: ClientRole[]): void {
    const text = JSON.stringify(msg);
    for (const c of this.clients.values()) {
      if (c.id === except || !c.role) continue;
      if (roles && !roles.includes(c.role)) continue;
      c.sink.send(text);
    }
  }

  private broadcastPeers(): void {
    this.broadcast({ type: 'peers', peers: this.peers() });
  }

  // verarbeitet eine nachricht eines clients, ungültiges wird ignoriert
  receive(id: string, raw: string): void {
    const c = this.clients.get(id);
    if (!c || raw.length > MAX_MESSAGE) return;
    let msg: ClientMsg;
    try {
      msg = JSON.parse(raw) as ClientMsg;
    } catch {
      return;
    }
    if (typeof msg !== 'object' || msg === null || typeof msg.type !== 'string') return;
    switch (msg.type) {
      case 'hello': {
        if (!ROLES.includes(msg.role)) return;
        c.role = msg.role;
        c.name = typeof msg.name === 'string' ? msg.name.slice(0, 40) : undefined;
        this.to(id, { type: 'welcome', id, state: this.state, peers: this.peers(), now: this.now(), instruction: this.instruction, feedback: this.feedback });
        this.broadcastPeers();
        return;
      }
      case 'ping':
        this.to(id, { type: 'pong', t: msg.t, now: this.now() });
        return;
    }
    // alles andere nur für geräte, die sich angemeldet haben
    if (!c.role) return;
    switch (msg.type) {
      case 'cmd': {
        this.state = reduceDemo(this.state, msg.cmd, this.now(), this.stepCount);
        if (msg.cmd.cmd === 'reset') {
          this.instruction = null;
          this.feedback = [];
          this.stepCount = SAMPLE_STEP_COUNT;
          this.broadcast({ type: 'cleared' });
        }
        this.broadcast({ type: 'state', state: this.state, now: this.now() });
        return;
      }
      case 'pose':
        // haltungen gehen vom meister an handys und bühne
        if (c.role === 'meister') this.broadcast({ type: 'pose', from: id, frame: msg.frame }, id, ['technician', 'stage']);
        return;
      case 'signal':
        if (typeof msg.to === 'string') this.to(msg.to, { type: 'signal', from: id, data: msg.data });
        return;
      case 'instruction': {
        const steps = (msg.instruction as { steps?: unknown[] } | null)?.steps;
        if (!Array.isArray(steps) || steps.length === 0) return;
        this.instruction = msg.instruction;
        this.stepCount = steps.length;
        this.broadcast({ type: 'instruction', instruction: msg.instruction }, id);
        return;
      }
      case 'feedback':
        this.feedback = [...this.feedback, msg.entry].slice(-MAX_FEEDBACK);
        this.broadcast({ type: 'feedback', entry: msg.entry }, id);
        return;
    }
  }
}
