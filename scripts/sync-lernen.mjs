// spiegelt docs/bengkel-lernen nach prototype/lernen. railway baut nur prototype/, deshalb liegt dort eine kopie
// (git speichert gleiche dateien nur einmal). nur in docs/ bearbeiten. läuft bei jedem „npm run bump“ mit.
import { cpSync, existsSync, rmSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(import.meta.url), '../..');
export const LERNEN_SOURCE = resolve(root, '../docs/bengkel-lernen');
export const LERNEN_COPY = join(root, 'lernen');

// werkzeuge, anleitung und versteckte dateien gehören nicht auf den server
export const lernenIncluded = (file) => !['werkzeug', 'README.md'].includes(basename(file)) && !basename(file).startsWith('.');

export function syncLernen() {
  if (!existsSync(join(LERNEN_SOURCE, 'index.html'))) return false;
  rmSync(LERNEN_COPY, { recursive: true, force: true });
  cpSync(LERNEN_SOURCE, LERNEN_COPY, { recursive: true, filter: lernenIncluded });
  return true;
}
