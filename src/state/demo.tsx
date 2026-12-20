import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { SAMPLE_INSTRUCTION } from '../data/sample';
import { DEFAULT_SERIAL } from '../data/machines';
import { CAUSES, saveLiveFeedback, saveRecording } from '../db/store';
import { initialDemo, reduceDemo } from '../lib/demo';
import type { DemoCommand, DemoMode, DemoState } from '../lib/demo';
import { parseInstruction } from '../lib/instruction';
import type { Instruction } from '../lib/instruction';
import { LiveBuffer } from '../lib/liveBuffer';
import type { ClientRole, LiveFeedback, PeerInfo, ServerMsg } from '../lib/relay';
import type { GhostFrame } from '../lib/recordingSession';
import { RelayClient } from './relay';
import type { LinkStatus } from './relay';
import { useSettings } from './settings';

export type SignalHandler = (from: string, data: unknown) => void;

export interface DemoLink {
  status: LinkStatus;
  id: string | null;
  peers: PeerInfo[];
  rttMs: number | null;
}

// gemeinsame demo-zustände für bühne, regie, handy und quest
export interface DemoApi {
  state: DemoState;
  dispatch: (c: DemoCommand) => void;
  // gemeinsame uhr in millisekunden, bei verbundenem relay nach der serveruhr
  now: () => number;
  // die gespeicherte anleitung, sobald sie nach dem call vorliegt
  instruction: Instruction | null;
  link: DemoLink;
  // live nur, wenn der relay läuft, sonst gilt die wiedergabe der vorbereiteten aufnahme
  effectiveMode: DemoMode;
  meisterPresent: boolean;
  liveBuffer: LiveBuffer;
  feedback: LiveFeedback[];
  sendFeedback: (entry: LiveFeedback) => void;
  publishInstruction: (ins: Instruction) => void;
  sendPose: (frame: GhostFrame) => void;
  sendSignal: (to: string, data: unknown) => void;
  subscribeSignal: (handler: SignalHandler) => () => void;
  // ob dieses gerät als zuschauer im lokalen probiermodus läuft
  audience: boolean;
}

const Ctx = createContext<DemoApi | null>(null);

export const isAudience = (): boolean => typeof location !== 'undefined' && new URLSearchParams(location.search).get('audience') === '1';

export function DemoProvider({ role, children }: { role: ClientRole | null; children: ReactNode }) {
  const { lang } = useSettings();
  // ohne relay (statischer build) und im probiermodus des publikums läuft alles nur auf diesem gerät
  const audience = useMemo(() => isAudience() || import.meta.env.VITE_STATIC === '1', []);
  const [state, setState] = useState<DemoState>(() => initialDemo(lang));
  const [link, setLink] = useState<DemoLink>({ status: 'off', id: null, peers: [], rttMs: null });
  const [serverInstruction, setServerInstruction] = useState<Instruction | null>(null);
  const [feedback, setFeedback] = useState<LiveFeedback[]>([]);
  const client = useRef<RelayClient | null>(null);
  const offset = useRef(0);
  const signals = useRef(new Set<SignalHandler>());
  const liveBuffer = useMemo(() => new LiveBuffer(120), []);
  const idRef = useRef<string | null>(null);

  useEffect(() => {
    if (!role || audience) {
      setLink({ status: 'off', id: null, peers: [], rttMs: null });
      return;
    }
    const parse = (raw: unknown): Instruction | null => {
      try {
        return parseInstruction(raw);
      } catch {
        return null;
      }
    };
    const onMessage = (msg: ServerMsg) => {
      switch (msg.type) {
        case 'welcome':
          idRef.current = msg.id;
          setState(msg.state);
          setLink((l) => ({ ...l, id: msg.id, peers: msg.peers }));
          setServerInstruction(msg.instruction ? parse(msg.instruction) : null);
          setFeedback(msg.feedback);
          break;
        case 'peers':
          setLink((l) => ({ ...l, peers: msg.peers }));
          break;
        case 'state':
          setState(msg.state);
          break;
        case 'pose':
          liveBuffer.push(msg.frame, performance.now());
          break;
        case 'signal':
          signals.current.forEach((h) => h(msg.from, msg.data));
          break;
        case 'instruction':
          setServerInstruction(parse(msg.instruction));
          break;
        case 'feedback':
          setFeedback((f) => [...f.filter((x) => x.id !== msg.entry.id), msg.entry]);
          break;
        case 'cleared':
          setServerInstruction(null);
          setFeedback([]);
          liveBuffer.clear();
          break;
      }
    };
    const c = new RelayClient(role, {
      onStatus: (status) => setLink((l) => ({ ...l, status, ...(status === 'open' ? {} : { id: null, peers: [] }) })),
      onMessage,
      onClock: (off, rtt) => {
        offset.current = off;
        if (rtt > 0) setLink((l) => ({ ...l, rttMs: Math.round(rtt) }));
      },
    });
    client.current = c;
    c.start();
    return () => {
      c.stop();
      client.current = null;
    };
  }, [role, audience, liveBuffer]);

  const now = useCallback(() => Date.now() + offset.current, []);

  const dispatch = useCallback(
    (c: DemoCommand) => {
      // mit relay entscheidet der server, sonst gilt der lokale ablauf
      if (client.current?.status === 'open' && client.current.send({ type: 'cmd', cmd: c })) return;
      setState((s) => reduceDemo(s, c, Date.now()));
    },
    [],
  );

  const effectiveMode: DemoMode = link.status === 'open' && state.mode === 'live' ? 'live' : 'playback';
  const meisterPresent = link.peers.some((p) => p.role === 'meister');

  // nach dem call: die live aufgenommene anleitung, sonst die aus der beispielaufnahme
  const instruction =
    state.phase === 'published' || state.phase === 'resolved' ? (effectiveMode === 'live' && serverInstruction ? serverInstruction : SAMPLE_INSTRUCTION) : null;

  // vor dem nächsten durchlauf verwerfen
  useEffect(() => {
    if (state.phase === 'running') setServerInstruction(null);
  }, [state.phase]);

  // jedes gerät legt die neue anleitung bei sich ab, damit sie unter meine anleitungen erscheint
  useEffect(() => {
    if (instruction) void saveRecording(instruction).catch(() => undefined);
  }, [instruction]);

  // rückmeldungen landen im selben speicher wie die feldberichte, damit sie im feldwissen erscheinen
  useEffect(() => {
    for (const f of feedback) {
      const cause = CAUSES.find((c) => c === f.cause) ?? 'other';
      void saveLiveFeedback({ id: f.id, at: f.at, errorCode: f.errorCode, cause, solution: f.solution, instructionId: SAMPLE_INSTRUCTION.id, machineId: DEFAULT_SERIAL }).catch(() => undefined);
    }
  }, [feedback]);

  const sendFeedback = useCallback((entry: LiveFeedback) => {
    setFeedback((f) => [...f.filter((x) => x.id !== entry.id), entry]);
    client.current?.send({ type: 'feedback', entry });
  }, []);
  const publishInstruction = useCallback((ins: Instruction) => {
    client.current?.send({ type: 'instruction', instruction: ins });
    setServerInstruction(ins);
  }, []);
  const sendPose = useCallback((frame: GhostFrame) => void client.current?.send({ type: 'pose', frame }), []);
  const sendSignal = useCallback((to: string, data: unknown) => void client.current?.send({ type: 'signal', to, data }), []);
  const subscribeSignal = useCallback((h: SignalHandler) => {
    signals.current.add(h);
    return () => void signals.current.delete(h);
  }, []);

  const value = useMemo<DemoApi>(
    () => ({
      state,
      dispatch,
      now,
      instruction,
      link,
      effectiveMode,
      meisterPresent,
      liveBuffer,
      feedback,
      sendFeedback,
      publishInstruction,
      sendPose,
      sendSignal,
      subscribeSignal,
      audience,
    }),
    [state, dispatch, now, instruction, link, effectiveMode, meisterPresent, liveBuffer, feedback, sendFeedback, publishInstruction, sendPose, sendSignal, subscribeSignal, audience],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useDemo(): DemoApi {
  const v = useContext(Ctx);
  if (!v) throw new Error('DemoProvider fehlt');
  return v;
}

// aktuelle zeit mit festem takt, für zähler und untertitel
export function useNow(intervalMs = 200): number {
  const demo = useDemo();
  const [t, setT] = useState(() => demo.now());
  useEffect(() => {
    const id = setInterval(() => setT(demo.now()), intervalMs);
    return () => clearInterval(id);
  }, [demo, intervalMs]);
  return t;
}

// übernimmt die sprache der regie in die oberfläche dieses geräts
export function useFollowDemoLang(): void {
  const { state } = useDemo();
  const { lang, setLang } = useSettings();
  useEffect(() => {
    if (state.lang !== lang) setLang(state.lang);
    // nur auf änderungen der regie reagieren
  }, [state.lang]);
}

