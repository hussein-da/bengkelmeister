// liefert den statischen build so aus wie github pages: unter dem unterpfad, unbekannte adressen bekommen 404.html
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';

const BASE = process.env.BASE_PATH ?? '/gikm/';
const PORT = Number(process.env.PORT ?? 4174);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff', '.webmanifest': 'application/manifest+json' };
const ROOT = 'dist';

createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (!path.startsWith(BASE)) {
    res.writeHead(302, { location: BASE }).end();
    return;
  }
  const rel = normalize(path.slice(BASE.length)).replace(/^([.][.][\\/])+/, '');
  const file = join(ROOT, rel === '.' || rel === '' ? 'index.html' : rel);
  const found = existsSync(file) && statSync(file).isFile();
  const send = found ? file : join(ROOT, '404.html');
  res.writeHead(found ? 200 : 404, { 'content-type': TYPES[extname(send)] ?? 'application/octet-stream' });
  createReadStream(send).pipe(res);
}).listen(PORT, '127.0.0.1', () => console.log(`http://localhost:${PORT}${BASE}`));
