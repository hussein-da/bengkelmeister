import { fictional } from '../lib/fictional';
import { DEMO_PLANT_ID } from '../lib/plant';
import type { L10n } from '../lib/types';

// erfundene werke in echten industriegebieten
export interface Plant {
  id: string;
  name: L10n;
  region: string;
}

export const PLANTS: Plant[] = [
  { id: DEMO_PLANT_ID, name: { en: 'Food plant Cikarang', id: 'Pabrik Makanan Cikarang', de: 'Lebensmittelwerk Cikarang' }, region: 'Jababeka Cikarang' },
  { id: 'plant-karawang', name: fictional('Pabrik Minuman Karawang'), region: 'KIIC Karawang' },
  { id: 'plant-bekasi', name: fictional('Pabrik Kemasan Bekasi'), region: 'MM2100 Bekasi' },
  // echte werkstatt, anonymisiert: kein name, nur die stadt (claude.md)
  { id: 'plant-bandung', name: { en: 'Workshop Bandung', id: 'Bengkel Bandung', de: 'Werkstatt Bandung' }, region: 'Bandung' },
];

export const plantById = (id: string): Plant | undefined => PLANTS.find((p) => p.id === id);
