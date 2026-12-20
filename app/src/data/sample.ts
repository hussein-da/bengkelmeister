import { parseSession } from '../lib/recordingSession';
import { sessionToInstruction } from '../lib/segment';
import sampleJson from './sample-session.json';

// vorbereitete beispielaufnahme des meisters und die daraus erzeugte anleitung
export const SAMPLE_SESSION = parseSession(sampleJson);

export const SAMPLE_INSTRUCTION_ID = 'rec-sample-e204';

export const SAMPLE_INSTRUCTION = sessionToInstruction(SAMPLE_SESSION, {
  id: SAMPLE_INSTRUCTION_ID,
  title: {
    en: 'E-204: Registration mark not detected',
    id: 'E-204: Tanda registrasi tidak terdeteksi',
    de: 'E-204: Registermarke wird nicht erkannt',
  },
  author: 'Andreas Krämer',
  createdAt: SAMPLE_SESSION.createdAt,
});
