// demo zurücksetzen: alle schlüssel der app beginnen mit diesem präfix
export const PREFIX = 'bm.';

type KeyStore = Pick<Storage, 'length' | 'key' | 'removeItem'>;

// bleibt beim zurücksetzen erhalten: wer die entwicklerwerkzeuge mit ?dev=1 geöffnet hat, behält sie
// testsitzung und ergebnisse bleiben ebenfalls, sonst gingen ungesendete ergebnisse verloren
export const KEEP = ['bm.dev', 'bm.test', 'bm.testQueue', 'bm.testAll'];

// entfernt nur daten der app, andere seiten auf demselben server bleiben unberührt
export function clearAppKeys(storage: KeyStore, keep: readonly string[] = KEEP): number {
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key?.startsWith(PREFIX) && !keep.includes(key)) keys.push(key);
  }
  keys.forEach((k) => storage.removeItem(k));
  return keys.length;
}
