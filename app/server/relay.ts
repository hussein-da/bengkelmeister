import type { Plugin, PreviewServer, ViteDevServer } from 'vite';
import { attachRelay, iceConfig, lanAddresses } from './relayServer.ts';
import { acceptResults, appendResults, dataDir, resultsCsv } from './results.ts';
import { readCert, saveCert } from './certs.ts';
import { juryResultsCsv, saveJury } from './jury.ts';

type AnyServer = ViteDevServer | PreviewServer;

const json = (res: { setHeader: (k: string, v: string) => void; end: (s: string) => void }, body: unknown) => {
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify(body));
};

function attach(server: AnyServer): void {
  const http = server.httpServer;
  if (!http) return;
  // der relay hängt am selben https-port wie die seite, so gilt eine zertifikatsbestätigung für beides
  attachRelay(http);

  server.middlewares.use('/api/network', (_req, res) => {
    const addr = http.address();
    json(res, { addresses: lanAddresses(), port: typeof addr === 'object' && addr ? addr.port : null });
  });
  server.middlewares.use('/api/config', (_req, res) => json(res, iceConfig()));
  // testergebnisse auch lokal, ablage in ./data. im dev-server ohne passwort für den abruf
  server.middlewares.use('/api/test-results.csv', (_req, res) => {
    void resultsCsv(dataDir()).then((csv) => {
      res.setHeader('content-type', 'text/csv; charset=utf-8');
      res.end(csv);
    });
  });
  // zertifikate für die prüfseite, wie im produktionsserver
  server.middlewares.use('/api/certs', (req, res, next) => {
    if (req.method === 'GET') {
      const id = (req.url ?? '').replace(/^\//, '').split('?')[0];
      return void readCert(dataDir(), id).then((c) => {
        if (!c) {
          res.statusCode = 404;
          return res.end();
        }
        json(res, c);
      });
    }
    if (req.method !== 'POST') return next();
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      let body: unknown = null;
      try {
        body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        body = null;
      }
      void saveCert(dataDir(), body).then((c) => {
        res.statusCode = c ? 200 : 400;
        json(res, { saved: c?.checkId ?? null });
      });
    });
  });
  // läufe des vr-testmodus der jury (/uji), wie im produktionsserver
  server.middlewares.use('/api/jury-results.csv', (_req, res) => {
    void juryResultsCsv(dataDir()).then((csv) => {
      res.setHeader('content-type', 'text/csv; charset=utf-8');
      res.end(csv);
    });
  });
  server.middlewares.use('/api/jury-results', (req, res, next) => {
    if (req.method !== 'POST') return next();
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      let body: unknown = null;
      try {
        body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        body = null;
      }
      void saveJury(dataDir(), body).then((code) => {
        res.statusCode = code ? 200 : 400;
        json(res, { code });
      });
    });
  });
  server.middlewares.use('/api/test-results', (req, res, next) => {
    if (req.method !== 'POST') return next();
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      let rows: ReturnType<typeof acceptResults> = [];
      try {
        rows = acceptResults(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        res.statusCode = 400;
        return res.end();
      }
      void appendResults(dataDir(), rows).then(() => json(res, { accepted: rows.length }));
    });
  });
}

// lokaler relay für die live-demo: haltungen, zustand, signalisierung. im betrieb übernimmt server/prod.ts
export function relayPlugin(): Plugin {
  return {
    name: 'bengkelmeister-relay',
    configureServer: attach,
    configurePreviewServer: attach,
  };
}
