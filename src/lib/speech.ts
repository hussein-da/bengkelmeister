import { SPEECH_LANG } from './format';
import type { Lang } from './types';
import { audioPlayer, unlockAudio } from './audioUnlock';
import manifestJson from '../data/voice-manifest.json';
import { withBase } from '../router';
import type { VoiceManifest } from './voiceManifest';
import { textUtterance, voiceKey } from './voiceText';


// vorlesen: zuerst die vorab erzeugten ansagen (natürliche stimme, scripts/voice.ts), sonst die beste stimme des geräts.
// spracheingabe mit der web-speech-api

const MANIFEST = manifestJson as VoiceManifest;

// datei der vorab erzeugten ansage oder null
export function voiceFile(text: string, lang: Lang): string | null {
  const e = MANIFEST.entries[voiceKey(lang, textUtterance(text))];
  // die version (fingerabdruck von stimme und text) in der adresse: neu erzeugte ansagen kommen nie aus einem alten zwischenspeicher
  return e ? withBase(`/${voiceSrc(e)}`) : null;
}

const voiceSrc = (e: VoiceManifest['entries'][string]): string => `voice/${e.f}?v=${e.v}`;

// ansagen einer maschine in einer sprache, für „für offline laden“
export const voiceAssets = (group: string, lang: Lang): { src: string; bytes: number }[] =>
  Object.values(MANIFEST.entries)
    .filter((e) => e.g === group && e.l === lang)
    .map((e) => ({ src: voiceSrc(e), bytes: e.b }));

export const canSpeak = () => typeof window !== 'undefined' && ('speechSynthesis' in window || 'Audio' in window);
const canSynth = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

// die natürlichste stimme des geräts: neuronale und erweiterte stimmen zuerst, dann die des browsers, dann lokale
const QUALITY = [/natural|neural|premium|enhanced|erweitert|siri/i, /google|microsoft/i];
export function bestVoice(lang: Lang): SpeechSynthesisVoice | null {
  if (!canSynth()) return null;
  const tag = SPEECH_LANG[lang].toLowerCase();
  const prefix = tag.slice(0, 2);
  const voices = window.speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().replace('_', '-').startsWith(prefix));
  const score = (v: SpeechSynthesisVoice) =>
    (QUALITY[0].test(v.name) ? 8 : 0) + (QUALITY[1].test(v.name) ? 4 : 0) + (v.lang.toLowerCase().replace('_', '-') === tag ? 2 : 0) + (v.localService ? 1 : 0);
  return voices.sort((a, b) => score(b) - score(a))[0] ?? null;
}

function synthAvailable(lang: Lang): boolean {
  if (!canSynth()) return false;
  const voices = window.speechSynthesis.getVoices();
  // solange die liste leer ist, wird es einfach versucht
  if (voices.length === 0) return true;
  return bestVoice(lang) !== null;
}

// kann der text vorgelesen werden: jede ansage hat eine datei oder das gerät hat eine stimme
export function voiceAvailable(lang: Lang, parts?: string | string[]): boolean {
  const list = parts === undefined ? [] : Array.isArray(parts) ? parts : [parts];
  if (list.length > 0 && list.every((p) => !p || voiceFile(p, lang) !== null)) return true;
  return synthAvailable(lang);
}

let run = 0;

// ansagen über fetch laden statt direkt im audio-element: fetch schickt die anmeldung der demo mit (basic auth, cookie),
// geht über den offline-speicher und hängt nicht vom dateityp des servers ab. safari lädt medien sonst in einem eigenen prozess ohne anmeldung
const loaded = new Map<string, string>();
async function voiceBlob(src: string): Promise<string> {
  const hit = loaded.get(src);
  if (hit) return hit;
  const res = await fetch(src, { credentials: 'same-origin' });
  if (!res.ok) throw new Error(`${res.status} ${src}`);
  const url = URL.createObjectURL(new Blob([await res.arrayBuffer()], { type: 'audio/mpeg' }));
  loaded.set(src, url);
  return url;
}

function synth(text: string, lang: Lang, onEnd: () => void) {
  if (!canSynth()) return onEnd();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = SPEECH_LANG[lang];
  const voice = bestVoice(lang);
  if (voice) u.voice = voice;
  u.rate = 0.95;
  u.onend = onEnd;
  u.onerror = onEnd;
  window.speechSynthesis.speak(u);
}

function playFile(src: string, id: number, onEnd: () => void, onFail: (why: unknown) => void) {
  const a = unlockAudio();
  voiceBlob(src).then(
    (url) => {
      if (id !== run) return;
      a.onended = onEnd;
      a.onerror = () => onFail(a.error);
      a.src = url;
      a.play().catch(onFail);
    },
    (e) => id === run && onFail(e),
  );
}

// liest einen text oder mehrere nacheinander. jede ansage mit datei kommt als natürliche stimme, der rest vom gerät
// blocked: der browser hat das abspielen ohne tipp verhindert (zum beispiel automatisches vorlesen nach dem neuladen)
export function speak(parts: string | string[], lang: Lang, onEnd: () => void, blocked?: () => void): void {
  stopSpeaking();
  const id = ++run;
  const list = (Array.isArray(parts) ? parts : [parts]).map(textUtterance).filter(Boolean);
  const next = (i: number) => {
    if (id !== run) return;
    if (i >= list.length) return onEnd();
    const done = () => next(i + 1);
    const file = voiceFile(list[i], lang);
    if (file)
      playFile(file, id, done, (why) => {
        if (id !== run) return;
        // der browser blockiert ton ohne tipp (autoplay): still bleiben, die gerätestimme wäre genauso blockiert
        if (why instanceof DOMException && why.name === 'NotAllowedError') {
          run++;
          blocked?.();
          return onEnd();
        }
        // sichtbar machen, warum die gerätestimme spricht (zum beispiel fehlende anmeldung)
        console.warn('Ansage konnte nicht abgespielt werden, Gerätestimme übernimmt:', file, why);
        synth(list[i], lang, done);
      });
    else synth(list[i], lang, done);
  };
  next(0);
}

export function stopSpeaking(): void {
  run++;
  const audio = audioPlayer();
  if (audio) {
    audio.onended = null;
    audio.onerror = null;
    audio.pause();
  }
  if (canSynth()) window.speechSynthesis.cancel();
}

interface RecognitionLike {
  lang: string;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  start: () => void;
  stop: () => void;
}

type RecognitionCtor = new () => RecognitionLike;

function recognitionCtor(): RecognitionCtor | undefined {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

export const canListen = () => typeof window !== 'undefined' && recognitionCtor() !== undefined;

// startet die spracheingabe, gibt eine stop-funktion zurück
// onEnd bekommt bei einem fehler dessen art, zum beispiel „network“ (offline) oder „not-allowed“ (mikrofon gesperrt)
export function listen(lang: Lang, onText: (text: string) => void, onEnd: (error?: string) => void): () => void {
  const Ctor = recognitionCtor();
  if (!Ctor) {
    onEnd();
    return () => undefined;
  }
  const rec = new Ctor();
  rec.lang = SPEECH_LANG[lang];
  rec.interimResults = false;
  rec.onresult = (e) => {
    const parts: string[] = [];
    for (let i = 0; i < e.results.length; i++) parts.push(e.results[i][0].transcript);
    onText(parts.join(' ').trim());
  };
  let failed: string | undefined;
  rec.onerror = (e) => {
    failed = e?.error ?? 'error';
  };
  rec.onend = () => onEnd(failed);
  try {
    rec.start();
  } catch {
    onEnd('error');
  }
  return () => rec.stop();
}
