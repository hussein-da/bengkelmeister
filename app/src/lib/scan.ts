// inhalt eines gescannten codes → maschinennummer. erwartet wird der link vom typenschild
// (…/machine/200-2023-00417?lang=id) oder die nummer selbst
const SERIAL = /^[A-Za-z0-9-]{3,24}$/;

export function serialFromCode(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;
  try {
    const url = new URL(text);
    const m = /\/machine\/([^/?#]+)\/?$/.exec(url.pathname);
    if (!m) return null;
    const serial = decodeURIComponent(m[1]);
    return SERIAL.test(serial) ? serial : null;
  } catch {
    // kein link: die nummer selbst, zum beispiel von hand eingegeben
    return SERIAL.test(text) ? text : null;
  }
}

// baujahr aus der nummer im format modell-baujahr-laufende nummer, sonst unbekannt
export function buildYear(serial: string): number | null {
  const m = /^[A-Za-z0-9]+-((?:19|20)\d{2})-\d+$/.exec(serial);
  return m ? Number(m[1]) : null;
}
