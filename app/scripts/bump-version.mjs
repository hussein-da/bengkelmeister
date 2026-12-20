// erhöht die app-version um 0,1 (5.5 → 5.6 … 5.9 → 6.0). vor jedem push ausführen und mitcommitten (CLAUDE.md).
//   npm run bump            nächste version
//   npm run bump -- 5.5     version setzen
import { readFileSync, writeFileSync } from 'node:fs';
import { syncLernen } from './sync-lernen.mjs';

const files = ['package.json', 'package-lock.json'];
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const tenths = (v) => {
  const m = /^(\d+)\.(\d)(?:\.0)?$/.exec(v);
  if (!m) throw new Error(`Version „${v}“ hat nicht die Form 5.5 oder 5.5.0`);
  return Number(m[1]) * 10 + Number(m[2]);
};
const target = process.argv[2] ? tenths(process.argv[2]) : tenths(pkg.version) + 1;
const next = `${Math.floor(target / 10)}.${target % 10}.0`;
for (const f of files) {
  const json = JSON.parse(readFileSync(f, 'utf8'));
  json.version = next;
  if (json.packages?.['']) json.packages[''].version = next;
  writeFileSync(f, `${JSON.stringify(json, null, 2)}\n`);
}
console.log(`Version ${pkg.version.replace(/\.0$/, '')} → ${next.replace(/\.0$/, '')}`);
// die kopie der lernapp für den server gleich mit auf den neuesten stand bringen
if (syncLernen()) console.log('lernapp nach prototype/lernen gespiegelt, mitcommitten');
