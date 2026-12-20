import type { Instruction, Step } from '../lib/instruction';
import { CAMERA_FOR_PART } from './parts';

// standardtext des lockout-schritts für alle anleitungen
export const LOCKOUT_CONTENT: Pick<Step, 'title' | 'text' | 'safety'> = {
  title: {
    en: 'Stop the machine and secure it against restart',
    id: 'Hentikan mesin dan amankan agar tidak menyala kembali',
    de: 'Maschine stoppen und gegen Wiedereinschalten sichern',
  },
  text: {
    en: 'Press the stop button and switch off the main switch at the control cabinet. Lock the main switch with your own padlock and attach a tag.',
    id: 'Tekan tombol berhenti dan matikan sakelar utama di panel kontrol. Kunci sakelar utama dengan gembok Anda sendiri dan pasang tanda.',
    de: 'Stopp-Taster drücken und Hauptschalter am Schaltschrank ausschalten. Hauptschalter mit dem eigenen Schloss sichern und ein Schild anbringen.',
  },
  safety: {
    en: 'Danger: Only continue when the machine is switched off and locked. Wait until all movements have stopped.',
    id: 'Bahaya: Lanjutkan hanya jika mesin sudah mati dan terkunci. Tunggu sampai semua gerakan berhenti.',
    de: 'Gefahr: Nur weiterarbeiten, wenn die Maschine ausgeschaltet und gesichert ist. Warten, bis alle Bewegungen stehen.',
  },
};

export const lockoutStep = (id: string, content: Partial<Pick<Step, 'title' | 'text' | 'safety'>> = {}): Step => ({
  id,
  part: 'cabinet',
  camera: CAMERA_FOR_PART.cabinet,
  durationMs: 0,
  transforms: [],
  ...LOCKOUT_CONTENT,
  ...content,
  lockout: true,
});

// aufnahmen des meisters bekommen den lockout immer als ersten schritt (nfr09)
export function withLockout(ins: Instruction): Instruction {
  if (ins.steps[0].lockout) return ins;
  return { ...ins, steps: [lockoutStep('lockout'), ...ins.steps] };
}
