// quellen fremder inhalte, sichtbar unter einstellungen → credits.
// modelle: cc by 4.0 verlangt urheber, link zum werk, lizenz mit link und den hinweis auf änderungen, den titel nicht.
// er steht deshalb nicht in der app (ein titel nennt eine echte marke), nur in CREDITS.md des öffentlichen repos.
export interface ModelCredit {
  machine: string;
  by: string;
  url: string;
}

const model = (machine: string, by: string, uid: string): ModelCredit => ({ machine, by, url: `https://sketchfab.com/3d-models/${uid}` });

export const MODEL_LICENCE = { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' };

export const MODEL_CREDITS: ModelCredit[] = [
  model('BS-1', 'Pixel', '80c7d78147ed4af99e490e26adf3f76e'),
  model('RA-6', 're1monsen', 'c50671f2a8e74de2a2e687103fdc93ab'),
  model('SG-4000', 'YoeriBervoets', '9127ac84a3c84d56be6e3993ed350eff'),
  model('LC-3015', 'vexhibition', 'dbee83a03ccb4a2c9d78d85ddfc4cada'),
];

export interface Credit {
  id: 'inter' | 'osm' | 'xr' | 'voice';
  title: string;
  by: string;
  licence?: string;
  url: string;
}

export const CREDITS: Credit[] = [
  { id: 'inter', title: 'Inter', by: 'Rasmus Andersson', licence: 'SIL OFL 1.1', url: 'https://rsms.me/inter/' },
  { id: 'osm', title: 'OpenStreetMap', by: '© OpenStreetMap contributors', licence: 'ODbL', url: 'https://www.openstreetmap.org/copyright' },
  { id: 'xr', title: 'webxr-input-profiles', by: 'Immersive Web, Amazon', licence: 'MIT', url: 'https://github.com/immersive-web/webxr-input-profiles' },
  { id: 'voice', title: 'ElevenLabs', by: 'eleven_multilingual_v2', url: 'https://elevenlabs.io' },
];
