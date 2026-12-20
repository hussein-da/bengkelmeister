import { describe, expect, it } from 'vitest';
import { validateCert } from './certRegistry';
import { certNumber } from './certnumber';
import { certCheckId, parseCheckId } from './seal';

describe('zertifikats-register (d2)', () => {
  const issuedAt = '2026-11-20T09:00:00.000Z';
  const cert = { checkId: certCheckId('k3x9a2bq', 3), number: certNumber('k3x9a2bq', 3, issuedAt), level: 3, name: ' Dedi ', issuedAt, modelId: 'bs-1' };

  it('nimmt an, was das zertifikat der app erzeugt', () => {
    expect(validateCert(cert)).toEqual({ ...cert, name: 'Dedi' });
    // die prüfseite findet die kennung wieder
    expect(parseCheckId(cert.checkId)).toEqual({ kind: 'cert', certId: 'k3x9a2bq', level: 3 });
  });

  it('weist abweichende stufe, fremde felder und kaputte daten ab', () => {
    expect(validateCert({ ...cert, level: 2 })).toBeNull();
    expect(validateCert({ ...cert, issuedAt: 'gestern' })).toBeNull();
    expect(validateCert({ ...cert, name: 'x'.repeat(81) })).toBeNull();
    expect(validateCert({ ...cert, modelId: '../etc' })).toBeNull();
    expect(validateCert({ ...cert, checkId: 'seal-cv-teknik-maju' })).toBeNull();
    expect(validateCert(null)).toBeNull();
    // nur die bekannten felder bleiben
    expect(validateCert({ ...cert, photo: 'data:…' })).not.toHaveProperty('photo');
  });
});
