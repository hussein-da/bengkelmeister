// regeln je werk, sie gehören zum werk der gescannten maschine und nicht zum gerät
export const DEMO_PLANT_ID = 'demo-plant';

export interface PlantRules {
  // private handys sind in der produktion verboten (nfr11)
  phoneBan: boolean;
}

export const DEFAULT_PLANT: PlantRules = { phoneBan: false };

export type PlantStore = Record<string, PlantRules>;

// gespeicherte regeln aller werke, kaputte einträge fallen auf die vorgabe zurück
export function parsePlants(json: string | null): PlantStore {
  const out: PlantStore = {};
  try {
    const raw: unknown = JSON.parse(json ?? '{}');
    if (typeof raw !== 'object' || raw === null) return out;
    for (const [id, rules] of Object.entries(raw as Record<string, unknown>)) {
      const phoneBan = typeof rules === 'object' && rules !== null && (rules as Partial<PlantRules>).phoneBan === true;
      out[id] = { phoneBan };
    }
  } catch {
    // kaputter eintrag
  }
  return out;
}

export const plantRules = (plants: PlantStore, id: string): PlantRules => plants[id] ?? DEFAULT_PLANT;
