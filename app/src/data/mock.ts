// meister des herstellers (erfunden). kennzahlen des dashboards kommen aus den daten der app, nicht von hier

export interface Expert {
  id: string;
  name: string;
  langs: ('en' | 'id' | 'de')[];
}

// meister in deutschland (erfundene personen, claude.md)
export const EXPERTS: Expert[] = [
  { id: 'a', name: 'Andreas Krämer', langs: ['de', 'en'] },
  { id: 'b', name: 'Jonas Weber', langs: ['de', 'en', 'id'] },
];
