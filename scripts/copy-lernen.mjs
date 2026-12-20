// legt die lernapp neben den server (dist-server/lernen), bewusst nicht in dist/: so ist sie weder im offline-speicher
// der app noch im statischen build für github pages. quelle ist die kopie lernen/ (scripts/sync-lernen.mjs).
import { cpSync, existsSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LERNEN_COPY } from './sync-lernen.mjs';

const target = join(resolve(fileURLToPath(import.meta.url), '../..'), 'dist-server', 'lernen');

rmSync(target, { recursive: true, force: true });
if (!existsSync(join(LERNEN_COPY, 'index.html'))) console.log('lernapp nicht gefunden, /lernen fehlt in diesem build.');
else {
  cpSync(LERNEN_COPY, target, { recursive: true });
  console.log('lernapp für /lernen kopiert');
}
