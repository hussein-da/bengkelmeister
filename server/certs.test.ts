import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readCert, saveCert } from './certs.ts';

const cert = { checkId: 'cert-ab12cd34-L3', number: 'BM-2026-AB12-3', level: 3, name: 'Rina', issuedAt: '2026-12-09T08:00:00.000Z', modelId: 'bs-1' };

describe('zertifikate für die prüfseite', () => {
  let dir = '';
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'certs-'));
  });
  afterEach(async () => rm(dir, { recursive: true, force: true }));

  it('speichert und liefert ein zertifikat, ein zweites senden ersetzt es', async () => {
    expect(await readCert(dir, cert.checkId)).toBeNull();
    await saveCert(dir, cert);
    expect(await readCert(dir, cert.checkId)).toEqual(cert);
    await saveCert(dir, { ...cert, name: 'Rina S.' });
    expect((await readCert(dir, cert.checkId))?.name).toBe('Rina S.');
  });

  it('nimmt nichts an, was nicht zum zertifikat passt', async () => {
    for (const bad of [null, {}, { ...cert, level: 2 }, { ...cert, checkId: '../x' }, { ...cert, name: 'x'.repeat(81) }, { ...cert, modelId: 'BS 1' }, { ...cert, issuedAt: 'gestern' }]) {
      expect(await saveCert(dir, bad)).toBeNull();
    }
    expect(await readCert(dir, cert.checkId)).toBeNull();
  });

  it('verliert bei gleichzeitigen meldungen nichts', async () => {
    await Promise.all(['a', 'b', 'c', 'd'].map((x) => saveCert(dir, { ...cert, checkId: `cert-${x}1234567-L3` })));
    for (const x of ['a', 'b', 'c', 'd']) expect(await readCert(dir, `cert-${x}1234567-L3`)).not.toBeNull();
  });
});
