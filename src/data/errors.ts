import type { L10n } from '../lib/types';

export const MACHINE_ID = 'vm-200';

export interface ErrorCode {
  code: string;
  instructionId: string;
  title: L10n;
  description: L10n;
  // suchbegriffe in allen sprachen für die freitextsuche
  keywords: L10n;
}

export const ERROR_CODES: ErrorCode[] = [
  {
    code: 'E-101',
    instructionId: 'vm-200-e101',
    title: {
      en: 'Sealing seam leaking',
      id: 'Sambungan segel bocor',
      de: 'Siegelnaht undicht',
    },
    description: {
      en: 'The sealed seam of the bag is not tight.',
      id: 'Sambungan segel kantong tidak rapat.',
      de: 'Die Siegelnaht des Beutels ist nicht dicht.',
    },
    keywords: {
      en: 'seal seam leak bag open jaws temperature',
      id: 'segel sambungan bocor kantong rahang suhu',
      de: 'siegel naht undicht beutel backen temperatur',
    },
  },
  {
    code: 'E-204',
    instructionId: 'vm-200-e204',
    title: {
      en: 'Registration mark not detected',
      id: 'Tanda registrasi tidak terdeteksi',
      de: 'Registermarke wird nicht erkannt',
    },
    description: {
      en: 'The light barrier does not see the print mark on the film. Often caused by moisture or condensation on the sensor lens in tropical climate.',
      id: 'Sensor fotoelektrik tidak melihat tanda cetak pada film. Sering disebabkan oleh kelembapan atau kondensasi pada lensa sensor di iklim tropis.',
      de: 'Die Lichtschranke erkennt die Druckmarke auf der Folie nicht. Ursache oft Feuchtigkeit oder Kondensation an der Sensorlinse durch tropisches Klima.',
    },
    keywords: {
      en: 'registration mark sensor light barrier lens moisture condensation humidity humid film print',
      id: 'tanda registrasi sensor fotoelektrik lensa lembap kelembapan kondensasi embun film cetak',
      de: 'registermarke sensor lichtschranke linse feuchtigkeit feucht kondensation folie druckmarke',
    },
  },
  {
    code: 'E-310',
    instructionId: 'vm-200-e310',
    title: {
      en: 'Film feed blocked',
      id: 'Pengumpanan film macet',
      de: 'Folienvorschub blockiert',
    },
    description: {
      en: 'The film does not move forward as expected.',
      id: 'Film tidak bergerak maju seperti seharusnya.',
      de: 'Die Folie läuft nicht wie vorgesehen weiter.',
    },
    keywords: {
      en: 'film feed blocked stuck jam roll transport',
      id: 'film pengumpanan macet tersangkut gulungan transport',
      de: 'folie vorschub blockiert klemmt stau rolle transport',
    },
  },
];

// geplante wartungsaufgaben ohne fehlercode
export interface MaintenanceTask {
  instructionId: string;
  title: L10n;
  description: L10n;
  keywords: L10n;
}

export const MAINTENANCE_TASKS: MaintenanceTask[] = [
  {
    instructionId: 'vm-200-cleaning',
    title: {
      en: 'Daily cleaning and visual check',
      id: 'Pembersihan harian dan pemeriksaan visual',
      de: 'Tägliche Reinigung und Sichtprüfung',
    },
    description: {
      en: 'Daily care of the machine before the shift.',
      id: 'Perawatan harian mesin sebelum shift.',
      de: 'Tägliche Pflege der Maschine vor der Schicht.',
    },
    keywords: {
      en: 'clean cleaning daily care inspection dust lens film conveyor',
      id: 'bersih pembersihan harian perawatan pemeriksaan debu lensa film ban',
      de: 'reinigen reinigung täglich pflege sichtprüfung staub linse folie förderband',
    },
  },
  {
    instructionId: 'vm-200-knife',
    title: {
      en: 'Replace the cutting knife of the VM-200',
      id: 'Ganti pisau potong VM-200',
      de: 'Messer der VM-200 wechseln',
    },
    description: {
      en: 'The film is no longer cut cleanly. The knife cuts film and has no product contact.',
      id: 'Film tidak lagi terpotong rapi. Pisau memotong film dan tidak bersentuhan dengan produk.',
      de: 'Die Folie wird nicht mehr sauber getrennt. Das Messer schneidet Folie und hat keinen Produktkontakt.',
    },
    keywords: {
      en: 'knife blade cut cutting replace film',
      id: 'pisau potong ganti film',
      de: 'messer klinge schneiden wechseln folie',
    },
  },
  {
    instructionId: 'vm-200-heating',
    title: {
      en: 'Replace the heating element of the sealing jaw',
      id: 'Ganti elemen pemanas rahang penyegel',
      de: 'Heizelement der Siegelbacke tauschen',
    },
    description: {
      en: 'The sealing jaw no longer heats up. Work on electrical and safety-relevant parts.',
      id: 'Rahang penyegel tidak lagi panas. Pekerjaan pada bagian listrik dan bagian yang terkait keselamatan.',
      de: 'Die Siegelbacke wird nicht mehr warm. Arbeit an elektrischen und sicherheitsrelevanten Teilen.',
    },
    keywords: {
      en: 'heating element heater sealing jaw temperature cold replace',
      id: 'elemen pemanas rahang penyegel suhu dingin ganti',
      de: 'heizelement heizung siegelbacke temperatur kalt tauschen',
    },
  },
];

export const findError = (code: string) => ERROR_CODES.find((e) => e.code === code);
