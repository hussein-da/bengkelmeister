// lesbare, eindeutige zertifikatsnummer, zum beispiel BM-2026-ID-000123: aussteller, jahr, land des inhabers, laufende nummer.
// die nummer entsteht aus der gerätekennung des zertifikats und der stufe, sie bleibt also gleich
export function certNumber(certId: string, level: number, issuedAt: string, country = 'ID'): string {
  let h = 0;
  for (const ch of `${certId}:${level}`) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return `BM-${issuedAt.slice(0, 4)}-${country}-${String(h % 1_000_000).padStart(6, '0')}`;
}

// lesbare nummer eines siegels, zum beispiel BM-S-2026-ID-000123, aus der werkstatt und dem ausstellungstag
export function sealNumber(partnerId: string, issuedAt: string, country = 'ID'): string {
  let h = 0;
  for (const ch of `seal:${partnerId}`) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return `BM-S-${issuedAt.slice(0, 4)}-${country}-${String(h % 1_000_000).padStart(6, '0')}`;
}
