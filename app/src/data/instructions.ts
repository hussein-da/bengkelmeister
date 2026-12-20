import { parseInstruction } from '../lib/instruction';
import type { Instruction, Step, Transform } from '../lib/instruction';
import { MIN_LEVEL } from '../lib/access';
import type { Category, L10n, PartId, Quat, Vec3 } from '../lib/types';
import { CAMERA_FOR_PART, HOME_POSES, IDENTITY } from './parts';
import { MACHINE_ID, MAINTENANCE_TASKS } from './errors';
import { lockoutStep } from './lockout';

// drehung um die x-achse als quaternion
const rotX = (deg: number): Quat => {
  const h = (deg * Math.PI) / 360;
  return [Math.sin(h), 0, 0, Math.cos(h)];
};

const key = (t: number, part: PartId, position: Vec3, rotation: Quat = IDENTITY): Transform => ({
  t,
  part,
  position,
  rotation,
});

const GUARD_HOME = HOME_POSES.guard.position;
const GUARD_OPEN: Quat = rotX(-75);
const SENSOR_HOME = HOME_POSES.photo_sensor.position;

const step = (id: string, part: PartId, content: Pick<Step, 'title' | 'text' | 'safety'>, extra?: Partial<Step>): Step => ({
  id,
  part,
  camera: CAMERA_FOR_PART[part],
  durationMs: 0,
  transforms: [],
  ...content,
  ...extra,
});

const rules = (category: Category, redLine = false): Pick<Instruction, 'category' | 'requiredLevel' | 'redLine'> => ({
  category,
  requiredLevel: MIN_LEVEL[category],
  redLine,
});

// PRÜFUNG OFFEN: die indonesischen texte sind noch nicht von Telkom geprüft
const e204: Instruction = {
  formatVersion: 2,
  id: 'vm-200-e204',
  machineId: MACHINE_ID,
  errorCode: 'E-204',
  ...rules('B'),
  title: {
    en: 'E-204: Registration mark not detected',
    id: 'E-204: Tanda registrasi tidak terdeteksi',
    de: 'E-204: Registermarke wird nicht erkannt',
  },
  source: 'builtin',
  review: 'manufacturer_checked',
  author: 'Andreas Krämer',
  translationSimulated: false,
  placeholder: false,
  createdAt: '2026-11-15T00:00:00.000Z',
  steps: [
    lockoutStep('s1'),
    step(
      's2',
      'guard',
      {
        title: {
          en: 'Open the guard hood',
          id: 'Buka tutup pelindung',
          de: 'Schutzhaube öffnen',
        },
        text: {
          en: 'Lift the guard hood at the front handle until it stays open. Do not reach into the sealing area yet.',
          id: 'Angkat tutup pelindung pada pegangan depan sampai tetap terbuka. Jangan masukkan tangan ke area penyegelan dulu.',
          de: 'Schutzhaube am vorderen Griff anheben, bis sie offen bleibt. Noch nicht in den Siegelbereich greifen.',
        },
        safety: {
          en: 'Warning: The sealing jaws can still be hot. Let them cool down.',
          id: 'Peringatan: Rahang penyegel mungkin masih panas. Biarkan dingin.',
          de: 'Warnung: Die Siegelbacken können noch heiß sein. Abkühlen lassen.',
        },
      },
      {
        durationMs: 1500,
        transforms: [key(0, 'guard', GUARD_HOME), key(1200, 'guard', GUARD_HOME, GUARD_OPEN)],
      },
    ),
    step('s3', 'photo_sensor', {
      title: {
        en: 'Locate the light barrier',
        id: 'Temukan sensor fotoelektrik',
        de: 'Lichtschranke lokalisieren',
      },
      text: {
        en: 'The light barrier reads the registration mark on the film. It sits next to the film path above the sealing jaws. The camera shows it highlighted.',
        id: 'Sensor fotoelektrik membaca tanda registrasi pada film. Letaknya di samping jalur film, di atas rahang penyegel. Kamera menunjukkannya dengan sorotan.',
        de: 'Die Lichtschranke liest die Registermarke auf der Folie. Sie sitzt neben der Folienbahn über den Siegelbacken. Die Kamera zeigt sie hervorgehoben.',
      },
    }),
    step('s4', 'photo_sensor', {
      title: {
        en: 'Clean and dry the sensor lens',
        id: 'Bersihkan dan keringkan lensa sensor',
        de: 'Sensorlinse reinigen und trocknen',
      },
      text: {
        en: 'Wipe the lens gently with a clean, dry, lint-free cloth. In humid or tropical conditions, moisture or condensation on the lens is the usual cause of E-204. Let the lens dry completely. Do not use sharp tools.',
        id: 'Usap lensa dengan lembut memakai kain bersih, kering, dan tidak berbulu. Pada udara lembap atau tropis, embun atau kondensasi pada lensa sering menjadi penyebab E-204. Biarkan lensa kering sepenuhnya. Jangan gunakan benda tajam.',
        de: 'Linse vorsichtig mit einem sauberen, trockenen, fusselfreien Tuch abwischen. Bei hoher Luftfeuchtigkeit oder tropischem Klima sind Feuchtigkeit oder Kondensation auf der Linse die häufigste Ursache für E-204. Linse vollständig trocknen lassen. Keine scharfen Werkzeuge verwenden.',
      },
    }, { critical: true }),
    step(
      's5',
      'photo_sensor',
      {
        title: {
          en: 'Check cable and connector',
          id: 'Periksa kabel dan konektor',
          de: 'Kabel und Steckkontakt prüfen',
        },
        text: {
          en: 'Look for kinks, cracks or loose strands on the sensor cable. Check that the plug sits firmly and is dry and free of dust. Do not pull on the cable.',
          id: 'Periksa apakah kabel sensor tertekuk, retak, atau ada kawat yang terlepas. Pastikan konektor terpasang kuat, kering, dan bebas debu. Jangan menarik kabel.',
          de: 'Sensorkabel auf Knicke, Risse oder lose Adern prüfen. Prüfen, ob der Stecker fest sitzt, trocken und staubfrei ist. Nicht am Kabel ziehen.',
        },
      },
      {
        durationMs: 1800,
        transforms: [
          key(0, 'photo_sensor', SENSOR_HOME),
          key(800, 'photo_sensor', [SENSOR_HOME[0], SENSOR_HOME[1], SENSOR_HOME[2] + 0.12]),
          key(1600, 'photo_sensor', SENSOR_HOME),
        ],
      },
    ),
    step(
      's6',
      'guard',
      {
        title: {
          en: 'Close the hood and start a test run',
          id: 'Tutup pelindung dan mulai uji coba',
          de: 'Haube schließen und Testlauf starten',
        },
        text: {
          en: 'Close the guard hood completely. Remove your lock and tag, switch the main switch on and start a test run. Check that E-204 does not appear again.',
          id: 'Tutup pelindung sepenuhnya. Lepas gembok dan tanda Anda, nyalakan sakelar utama, lalu mulai uji coba. Pastikan E-204 tidak muncul lagi.',
          de: 'Schutzhaube vollständig schließen. Eigenes Schloss und Schild entfernen, Hauptschalter einschalten und Testlauf starten. Prüfen, dass E-204 nicht erneut erscheint.',
        },
        safety: {
          en: 'Warning: Make sure nobody is near the machine before switching on.',
          id: 'Peringatan: Pastikan tidak ada orang di dekat mesin sebelum menyalakan.',
          de: 'Warnung: Vor dem Einschalten sicherstellen, dass sich niemand an der Maschine befindet.',
        },
      },
      {
        critical: true,
        durationMs: 1500,
        transforms: [key(0, 'guard', GUARD_HOME, GUARD_OPEN), key(1200, 'guard', GUARD_HOME)],
      },
    ),
  ],
};

const placeholderNote: L10n = {
  en: 'A master is still writing this step. Ask your local partner if you need help.',
  id: 'Langkah ini masih disusun oleh Meister. Jika perlu bantuan, tanyakan mitra lokal.',
  de: 'Dieser Schritt wird noch von einem Meister ausgearbeitet. Bei Fragen hilft der lokale Partner.',
};

const placeholderGuide = (
  id: string,
  code: string,
  title: L10n,
  part: PartId,
  partTitle: L10n,
): Instruction => ({
  formatVersion: 2,
  id,
  machineId: MACHINE_ID,
  errorCode: code,
  ...rules('B'),
  title: {
    en: `${code}: ${title.en}`,
    id: `${code}: ${title.id}`,
    de: `${code}: ${title.de}`,
  },
  source: 'builtin',
  review: 'draft',
  author: 'Andreas Krämer',
  translationSimulated: false,
  placeholder: true,
  createdAt: '2026-11-15T00:00:00.000Z',
  steps: [
    lockoutStep('s1'),
    step(
      's2',
      part,
      { title: partTitle, text: placeholderNote },
    ),
  ],
});

const e101 = placeholderGuide(
  'vm-200-e101',
  'E-101',
  { en: 'Sealing seam leaking', id: 'Sambungan segel bocor', de: 'Siegelnaht undicht' },
  'sealing_jaws',
  {
    en: 'Inspect the sealing jaws',
    id: 'Periksa rahang penyegel',
    de: 'Siegelbacken prüfen',
  },
);

const e310 = placeholderGuide(
  'vm-200-e310',
  'E-310',
  { en: 'Film feed blocked', id: 'Pengumpanan film macet', de: 'Folienvorschub blockiert' },
  'foil_roll',
  {
    en: 'Check the film path at the foil roll',
    id: 'Periksa jalur film pada gulungan film',
    de: 'Folienbahn an der Folienrolle prüfen',
  },
);

// wartungsaufgabe ohne fehlercode, der titel steht in der aufgabenliste
const taskGuide = (id: string, taskRules: ReturnType<typeof rules>, steps: Step[]): Instruction => {
  const task = MAINTENANCE_TASKS.find((m) => m.instructionId === id)!;
  return {
    formatVersion: 2,
    id,
    machineId: MACHINE_ID,
    ...taskRules,
    title: task.title,
    source: 'builtin',
    review: 'manufacturer_checked',
    author: 'Andreas Krämer',
    translationSimulated: false,
    placeholder: false,
    createdAt: '2026-11-29T00:00:00.000Z',
    steps,
  };
};

// bauteil von der grundpose um einen versatz bewegen und wieder zurück
const shifted = (part: PartId, [dx, dy, dz]: Vec3): Vec3 => {
  const [x, y, z] = HOME_POSES[part].position;
  return [x + dx, y + dy, z + dz];
};
const moveOut = (part: PartId, to: Vec3): Partial<Step> => ({
  durationMs: 1500,
  transforms: [key(0, part, HOME_POSES[part].position), key(1200, part, to)],
});
const moveBack = (part: PartId, from: Vec3): Partial<Step> => ({
  durationMs: 1500,
  transforms: [key(0, part, from), key(1200, part, HOME_POSES[part].position)],
});
const openGuard: Partial<Step> = {
  durationMs: 1500,
  transforms: [key(0, 'guard', GUARD_HOME), key(1200, 'guard', GUARD_HOME, GUARD_OPEN)],
};
const closeGuard: Partial<Step> = {
  durationMs: 1500,
  transforms: [key(0, 'guard', GUARD_HOME, GUARD_OPEN), key(1200, 'guard', GUARD_HOME)],
};

const restartSafety: L10n = {
  en: 'Warning: Make sure nobody is near the machine before switching on.',
  id: 'Peringatan: Pastikan tidak ada orang di dekat mesin sebelum menyalakan.',
  de: 'Warnung: Vor dem Einschalten sicherstellen, dass sich niemand an der Maschine befindet.',
};
const hotSafety: L10n = {
  en: 'Warning: The sealing jaws can still be hot. Let them cool down.',
  id: 'Peringatan: Rahang penyegel mungkin masih panas. Biarkan dingin.',
  de: 'Warnung: Die Siegelbacken können noch heiß sein. Abkühlen lassen.',
};

const cleaning = taskGuide('vm-200-cleaning', rules('A'), [
  lockoutStep('s1'),
  step(
    's2',
    'guard',
    {
      title: { en: 'Open and wipe the guard hood', id: 'Buka dan usap tutup pelindung', de: 'Schutzhaube öffnen und abwischen' },
      text: {
        en: 'Open the guard hood and wipe it with a clean, dry cloth.',
        id: 'Buka tutup pelindung dan usap dengan kain bersih dan kering.',
        de: 'Schutzhaube öffnen und mit einem sauberen, trockenen Tuch abwischen.',
      },
      safety: hotSafety,
    },
    openGuard,
  ),
  step('s3', 'photo_sensor', {
    title: { en: 'Clean the sensor lens', id: 'Bersihkan lensa sensor', de: 'Sensorlinse reinigen' },
    text: {
      en: 'Wipe the lens gently with a lint-free cloth. Let it dry.',
      id: 'Usap lensa dengan lembut memakai kain tidak berbulu. Biarkan kering.',
      de: 'Linse vorsichtig mit einem fusselfreien Tuch abwischen. Trocknen lassen.',
    },
  }),
  step('s4', 'foil_roll', {
    title: { en: 'Check the film path', id: 'Periksa jalur film', de: 'Folienbahn prüfen' },
    text: {
      en: 'Check that the film runs straight and has no tears.',
      id: 'Periksa apakah film lurus dan tidak sobek.',
      de: 'Prüfen, ob die Folie gerade läuft und keine Risse hat.',
    },
  }),
  step('s5', 'conveyor', {
    title: { en: 'Check the conveyor belt', id: 'Periksa ban berjalan', de: 'Förderband prüfen' },
    text: {
      en: 'Look for damage and loose parts. Report anything unusual.',
      id: 'Periksa kerusakan dan bagian yang longgar. Laporkan jika ada yang tidak biasa.',
      de: 'Auf Schäden und lose Teile achten. Auffälligkeiten melden.',
    },
  }, { critical: true }),
  step(
    's6',
    'guard',
    {
      title: { en: 'Close the hood and switch on', id: 'Tutup pelindung dan nyalakan', de: 'Haube schließen und einschalten' },
      text: {
        en: 'Close the guard hood and remove your lock. Switch the main switch on.',
        id: 'Tutup pelindung dan lepas gembok Anda. Nyalakan sakelar utama.',
        de: 'Schutzhaube schließen und eigenes Schloss entfernen. Hauptschalter einschalten.',
      },
      safety: restartSafety,
    },
    { ...closeGuard, critical: true },
  ),
]);

const COVER_OFF = shifted('knife_cover', [0, 0, 0.5]);
const KNIFE_OFF = shifted('knife', [0, 0, 0.45]);

// texte en und id wörtlich aus task 8 der case study
const knife = taskGuide('vm-200-knife', rules('B'), [
  lockoutStep('s1', {
    text: {
      en: 'Switch off the main switch and lock it (lockout).',
      id: 'Matikan sakelar utama dan kunci (lockout).',
      de: 'Hauptschalter ausschalten und mit Schloss sichern (Lockout).',
    },
  }),
  step(
    's2',
    'knife_cover',
    {
      title: { en: 'Remove the cover', id: 'Lepaskan penutup', de: 'Abdeckung abnehmen' },
      text: { en: 'Remove the knife cover.', id: 'Lepaskan penutup pisau.', de: 'Messerabdeckung abnehmen.' },
    },
    moveOut('knife_cover', COVER_OFF),
  ),
  step('s3', 'knife', {
    title: { en: 'Loosen the screws', id: 'Kendurkan sekrup', de: 'Schrauben lösen' },
    text: {
      en: 'Loosen the two screws with a 5 mm hex key.',
      id: 'Kendurkan dua sekrup dengan kunci L 5 mm.',
      de: 'Die zwei Schrauben mit einem 5-mm-Innensechskantschlüssel lösen.',
    },
  }),
  step(
    's4',
    'knife',
    {
      title: { en: 'Take out the old knife', id: 'Keluarkan pisau lama', de: 'Altes Messer herausnehmen' },
      text: {
        en: 'Take out the old knife. Wear cut-resistant gloves.',
        id: 'Keluarkan pisau lama. Gunakan sarung tangan anti potong.',
        de: 'Altes Messer herausnehmen. Schnittfeste Handschuhe tragen.',
      },
      safety: {
        en: 'Warning: The blade is sharp. Risk of cuts.',
        id: 'Peringatan: Pisau tajam. Risiko luka potong.',
        de: 'Warnung: Die Klinge ist scharf. Schnittgefahr.',
      },
    },
    moveOut('knife', KNIFE_OFF),
  ),
  step(
    's5',
    'knife',
    {
      title: { en: 'Insert the new knife', id: 'Pasang pisau baru', de: 'Neues Messer einsetzen' },
      text: {
        en: 'Insert the new knife (part number from the app) and tighten the screws.',
        id: 'Pasang pisau baru (nomor part dari aplikasi) dan kencangkan sekrup.',
        de: 'Neues Messer einsetzen (Teilenummer aus der App) und Schrauben festziehen.',
      },
    },
    { ...moveBack('knife', KNIFE_OFF), critical: true, partNumber: 'VM200-KN-01' },
  ),
  step(
    's6',
    'knife_cover',
    {
      title: { en: 'Close the cover and test', id: 'Tutup penutup dan uji', de: 'Abdeckung schließen und testen' },
      text: {
        en: 'Close the cover, remove the lock and run a test cycle.',
        id: 'Tutup penutup, lepas gembok, lalu jalankan siklus uji.',
        de: 'Abdeckung schließen, Schloss entfernen und einen Testzyklus fahren.',
      },
      safety: restartSafety,
    },
    { ...moveBack('knife_cover', COVER_OFF), critical: true },
  ),
]);

const ELEMENT_OFF = shifted('heating_element', [-0.55, 0, 0.35]);

// lehrinhalt ohne technische werte, kein ersatz für eine echte arbeitsanweisung
const heating = taskGuide('vm-200-heating', rules('C', true), [
  lockoutStep('s1'),
  step(
    's2',
    'guard',
    {
      title: { en: 'Open the hood and let it cool down', id: 'Buka pelindung dan biarkan dingin', de: 'Haube öffnen und abkühlen lassen' },
      text: {
        en: 'Open the guard hood. Wait until the sealing jaws are cold.',
        id: 'Buka tutup pelindung. Tunggu sampai rahang penyegel dingin.',
        de: 'Schutzhaube öffnen. Warten, bis die Siegelbacken kalt sind.',
      },
      safety: hotSafety,
    },
    openGuard,
  ),
  step('s3', 'heating_element', {
    title: { en: 'Check that there is no voltage', id: 'Pastikan tidak ada tegangan', de: 'Spannungsfreiheit prüfen' },
    text: {
      en: 'Measure at the connection of the heating element. Note the measured value.',
      id: 'Ukur pada sambungan elemen pemanas. Catat nilai ukurnya.',
      de: 'Am Anschluss des Heizelements messen. Messwert notieren.',
    },
    safety: {
      en: 'Danger: Electrical voltage. Only for technicians with a K3 licence.',
      id: 'Bahaya: Tegangan listrik. Hanya untuk teknisi dengan lisensi K3.',
      de: 'Gefahr: Elektrische Spannung. Nur für Techniker mit K3-Lizenz.',
    },
  }, { critical: true }),
  step(
    's4',
    'heating_element',
    {
      title: { en: 'Take out the old heating element', id: 'Keluarkan elemen pemanas lama', de: 'Altes Heizelement herausnehmen' },
      text: {
        en: 'Disconnect the cable. Pull out the heating element.',
        id: 'Lepaskan kabel. Tarik keluar elemen pemanas.',
        de: 'Kabel abklemmen. Heizelement herausziehen.',
      },
    },
    moveOut('heating_element', ELEMENT_OFF),
  ),
  step(
    's5',
    'heating_element',
    {
      title: { en: 'Insert the new heating element', id: 'Pasang elemen pemanas baru', de: 'Neues Heizelement einsetzen' },
      text: {
        en: 'Insert the original part (part number from the app). Connect the cable.',
        id: 'Pasang part asli (nomor part dari aplikasi). Sambungkan kabel.',
        de: 'Originalteil einsetzen (Teilenummer aus der App). Kabel anschließen.',
      },
    },
    { ...moveBack('heating_element', ELEMENT_OFF), critical: true, partNumber: 'VM200-HE-01' },
  ),
  step(
    's6',
    'guard',
    {
      title: { en: 'Close the hood and wait for the inspection', id: 'Tutup pelindung dan tunggu pemeriksaan', de: 'Haube schließen und Kontrolle abwarten' },
      text: {
        en: 'Close the guard hood. Do not start production before a master has checked the work.',
        id: 'Tutup pelindung. Jangan mulai produksi sebelum Meister menyetujui pekerjaan.',
        de: 'Schutzhaube schließen. Produktion erst starten, wenn ein Meister die Arbeit kontrolliert hat.',
      },
      safety: restartSafety,
    },
    { ...closeGuard, critical: true },
  ),
]);

// beim laden prüfen, damit fehler im eingebauten inhalt sofort auffallen
export const BUILTIN_INSTRUCTIONS: Instruction[] = [e101, e204, e310, cleaning, knife, heating].map((i) => parseInstruction(i));
