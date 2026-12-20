// kurze rückmeldetöne im training: greifen, geschafft, daneben. erzeugt mit webaudio, keine dateien.
// der browser gibt ton erst nach einem tipp frei: prime() beim tipp auf „vr-sitzung starten“ aufrufen

export type Cue = 'grab' | 'ok' | 'miss' | 'press' | 'alarm' | 'near';

// tonfolgen: frequenz in hertz, beginn und dauer in sekunden
const CUES: Record<Cue, { f: number; at: number; len: number; type: OscillatorType; gain: number }[]> = {
  grab: [{ f: 520, at: 0, len: 0.05, type: 'triangle', gain: 0.18 }],
  press: [{ f: 880, at: 0, len: 0.04, type: 'triangle', gain: 0.12 }],
  ok: [
    { f: 660, at: 0, len: 0.12, type: 'sine', gain: 0.22 },
    { f: 990, at: 0.11, len: 0.2, type: 'sine', gain: 0.22 },
  ],
  miss: [
    { f: 220, at: 0, len: 0.14, type: 'square', gain: 0.08 },
    { f: 180, at: 0.13, len: 0.2, type: 'square', gain: 0.08 },
  ],
  // gefahrenbereich: schneller zweiklang wie ein warnsignal
  alarm: [
    { f: 1040, at: 0, len: 0.12, type: 'square', gain: 0.07 },
    { f: 780, at: 0.14, len: 0.12, type: 'square', gain: 0.07 },
    { f: 1040, at: 0.28, len: 0.12, type: 'square', gain: 0.07 },
    { f: 780, at: 0.42, len: 0.16, type: 'square', gain: 0.07 },
  ],
  // bauteil ist in der zielzone, jetzt loslassen
  near: [{ f: 1320, at: 0, len: 0.06, type: 'sine', gain: 0.12 }],
};

let ctx: AudioContext | null = null;

function context(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  ctx ??= new Ctor();
  if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
  return ctx;
}

// beim tipp aufrufen, damit spätere töne ohne tipp spielen dürfen
export function prime(): void {
  context();
}

export function cue(name: Cue): void {
  const c = context();
  if (!c) return;
  const now = c.currentTime;
  for (const n of CUES[name]) {
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = n.type;
    osc.frequency.value = n.f;
    // weicher ein- und ausklang, sonst knackt es
    g.gain.setValueAtTime(0, now + n.at);
    g.gain.linearRampToValueAtTime(n.gain, now + n.at + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + n.at + n.len);
    osc.connect(g).connect(c.destination);
    osc.start(now + n.at);
    osc.stop(now + n.at + n.len + 0.02);
  }
}

// stärke 0 bis 1, dauer in millisekunden je cue
export const HAPTIC: Record<Cue, [number, number]> = { grab: [0.4, 40], press: [0.3, 25], ok: [0.8, 120], miss: [0.6, 200], alarm: [1, 400], near: [0.25, 30] };

interface Actuator {
  pulse?: (value: number, duration: number) => Promise<boolean>;
  playEffect?: (type: string, params: { duration: number; strongMagnitude: number; weakMagnitude: number }) => Promise<unknown>;
}

// vibration im controller, falls er sie kann (quest: hapticActuators[0].pulse)
export function buzz(source: XRInputSource | undefined, name: Cue): void {
  const pad = source?.gamepad as (Gamepad & { hapticActuators?: Actuator[] }) | undefined;
  const [value, ms] = HAPTIC[name];
  const a = (pad?.hapticActuators?.[0] ?? (pad as unknown as { vibrationActuator?: Actuator } | undefined)?.vibrationActuator) as Actuator | undefined;
  try {
    if (a?.pulse) void a.pulse(value, ms).catch(() => undefined);
    else if (a?.playEffect) void a.playEffect('dual-rumble', { duration: ms, strongMagnitude: value, weakMagnitude: value }).catch(() => undefined);
  } catch {
    // ohne vibration geht es auch
  }
}

// alle controller einer sitzung, zum beispiel für „geschafft“
export function buzzAll(session: XRSession | null | undefined, name: Cue): void {
  if (!session) return;
  for (const s of session.inputSources) buzz(s, name);
}

// brummen der laufenden maschine: zwei tiefe töne durch einen tiefpass, leicht schwankend.
// beim lockout läuft der motor hörbar aus (tonhöhe und lautstärke fallen)
let hum: { stop: () => void } | null = null;

export function startHum(): void {
  const c = context();
  if (!c || hum) return;
  const now = c.currentTime;
  const out = c.createGain();
  out.gain.setValueAtTime(0, now);
  out.gain.linearRampToValueAtTime(0.09, now + 0.8);
  const filter = c.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 420;
  filter.connect(out).connect(c.destination);
  const oscs = [
    [50, 'sawtooth', 0.6],
    [100, 'sawtooth', 0.35],
    [148, 'triangle', 0.25],
  ].map(([f, type, g]) => {
    const o = c.createOscillator();
    o.type = type as OscillatorType;
    o.frequency.value = f as number;
    const gain = c.createGain();
    gain.gain.value = g as number;
    o.connect(gain).connect(filter);
    o.start(now);
    return o;
  });
  // langsames schwanken wie ein laufender antrieb
  const lfo = c.createOscillator();
  const depth = c.createGain();
  lfo.frequency.value = 6;
  depth.gain.value = 0.02;
  lfo.connect(depth).connect(out.gain);
  lfo.start(now);
  hum = {
    stop: () => {
      const t = c.currentTime;
      for (const o of oscs) {
        o.frequency.setValueAtTime(o.frequency.value, t);
        o.frequency.exponentialRampToValueAtTime(Math.max(8, o.frequency.value * 0.25), t + 1.6);
      }
      out.gain.cancelScheduledValues(t);
      out.gain.setValueAtTime(out.gain.value, t);
      out.gain.linearRampToValueAtTime(0, t + 1.6);
      for (const o of [...oscs, lfo]) o.stop(t + 1.7);
    },
  };
}

export function stopHum(): void {
  hum?.stop();
  hum = null;
}

// ---- hallengeräusche (jury-modus /uji): grundrauschen der halle, entfernte presse im takt, ab und zu
// metallklirren, druckluft und ein kurzer winkelschleifer. alles leise unter den ansagen, ohne dateien ----

// pausen zwischen den ereignissen in sekunden: [kürzeste, längste]
export const AMBIENCE_GAPS = { press: [3.2, 3.2], clank: [5, 12], hiss: [12, 24], grinder: [28, 50] } as const;
export const AMBIENCE_LEVEL = 0.55;

export const gapIn = ([lo, hi]: readonly [number, number], r = Math.random()): number => lo + (hi - lo) * r;

let ambience: { stop: () => void } | null = null;

function noiseBuffer(c: AudioContext, seconds: number, brown: boolean): AudioBuffer {
  const buf = c.createBuffer(1, Math.floor(seconds * c.sampleRate), c.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < d.length; i++) {
    const white = Math.random() * 2 - 1;
    if (brown) {
      last = (last + 0.02 * white) / 1.02;
      d[i] = last * 3.5;
    } else d[i] = white;
  }
  return buf;
}

export function startAmbience(): void {
  const c = context();
  if (!c || ambience) return;
  const now = c.currentTime;
  const out = c.createGain();
  out.gain.setValueAtTime(0, now);
  out.gain.linearRampToValueAtTime(AMBIENCE_LEVEL, now + 2.5);
  out.connect(c.destination);
  const white = noiseBuffer(c, 2, false);

  // grundrauschen: braunes rauschen durch einen tiefpass, dazu ein ganz tiefer netzbrumm
  const bed = c.createBufferSource();
  bed.buffer = noiseBuffer(c, 4, true);
  bed.loop = true;
  const bedLp = c.createBiquadFilter();
  bedLp.type = 'lowpass';
  bedLp.frequency.value = 360;
  const bedGain = c.createGain();
  bedGain.gain.value = 0.11;
  bed.connect(bedLp).connect(bedGain).connect(out);
  bed.start(now);
  const mains = c.createOscillator();
  mains.frequency.value = 100;
  const mainsGain = c.createGain();
  mainsGain.gain.value = 0.006;
  mains.connect(mainsGain).connect(out);
  mains.start(now);

  const panned = (pan: number) => {
    const p = c.createStereoPanner();
    p.pan.value = pan;
    p.connect(out);
    return p;
  };
  const burst = (at: number, len: number, filter: BiquadFilterType, freq: number, gain: number, dest: AudioNode) => {
    const s = c.createBufferSource();
    s.buffer = white;
    const f = c.createBiquadFilter();
    f.type = filter;
    f.frequency.value = freq;
    const g = c.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gain, at + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    s.connect(f).connect(g).connect(dest);
    s.start(at, Math.random());
    s.stop(at + len + 0.05);
  };

  // entfernte presse in der nachbarhalle: dumpfer schlag
  const pressAt = panned(-0.35);
  const press = () => {
    const t = c.currentTime + 0.05;
    const o = c.createOscillator();
    o.frequency.setValueAtTime(75, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.28);
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.16, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    o.connect(g).connect(pressAt);
    o.start(t);
    o.stop(t + 0.4);
    burst(t, 0.18, 'lowpass', 500, 0.08, pressAt);
  };
  // metallklirren irgendwo in der halle: unharmonische teiltöne, die ausklingen
  const clank = () => {
    const t = c.currentTime + 0.05;
    const dest = panned(Math.random() * 1.6 - 0.8);
    const base = 650 + Math.random() * 500;
    [1, 1.53, 2.31, 3.07].forEach((k, i) => {
      const o = c.createOscillator();
      o.frequency.value = base * k;
      const g = c.createGain();
      const len = 0.7 - i * 0.12;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.022 / (i + 1), t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g).connect(dest);
      o.start(t);
      o.stop(t + len + 0.05);
    });
    burst(t, 0.05, 'highpass', 2000, 0.03, dest);
  };
  // druckluft: kurzes zischen
  const hiss = () => burst(c.currentTime + 0.05, 0.6, 'highpass', 2800, 0.035, panned(Math.random() * 1.6 - 0.8));
  // winkelschleifer weit weg: heller ton mit rauschen, läuft an und aus
  const grinder = () => {
    const t = c.currentTime + 0.05;
    const len = 2 + Math.random() * 2;
    const dest = panned(Math.random() > 0.5 ? 0.7 : -0.7);
    const env = c.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.012, t + 0.4);
    env.gain.setValueAtTime(0.012, t + len - 0.6);
    env.gain.linearRampToValueAtTime(0, t + len);
    env.connect(dest);
    const o = c.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(1800, t);
    o.frequency.linearRampToValueAtTime(2900, t + 0.4);
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 3200;
    o.connect(bp).connect(env);
    o.start(t);
    o.stop(t + len + 0.05);
    const s = c.createBufferSource();
    s.buffer = white;
    s.loop = true;
    const hp = c.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 4000;
    s.connect(hp).connect(env);
    s.start(t);
    s.stop(t + len + 0.05);
  };

  const timers = new Set<ReturnType<typeof setTimeout>>();
  const every = (gaps: readonly [number, number], play: () => void, first: number) => {
    const next = (delay: number) => {
      const id = setTimeout(() => {
        timers.delete(id);
        play();
        next(gapIn(gaps));
      }, delay * 1000);
      timers.add(id);
    };
    next(first);
  };
  every(AMBIENCE_GAPS.press, press, 1.5);
  every(AMBIENCE_GAPS.clank, clank, 3);
  every(AMBIENCE_GAPS.hiss, hiss, 8);
  every(AMBIENCE_GAPS.grinder, grinder, 20);

  ambience = {
    stop: () => {
      for (const id of timers) clearTimeout(id);
      timers.clear();
      const t = c.currentTime;
      out.gain.cancelScheduledValues(t);
      out.gain.setValueAtTime(out.gain.value, t);
      out.gain.linearRampToValueAtTime(0, t + 0.8);
      bed.stop(t + 0.9);
      mains.stop(t + 0.9);
      setTimeout(() => out.disconnect(), 1000);
    },
  };
}

export function stopAmbience(): void {
  ambience?.stop();
  ambience = null;
}
