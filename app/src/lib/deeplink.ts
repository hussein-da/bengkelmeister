import { LANGS } from './types';
import type { Lang, Role } from './types';

// schalter in links und qr-codes, zum beispiel /machine/BS1-2021-00088?lang=id&role=technician

const ROLE_NAMES: Record<string, Role> = {
  technician: 'technician',
  techniker: 'technician',
  teknisi: 'technician',
  partner: 'partner',
  master: 'master',
  meister: 'master',
  manufacturer: 'manufacturer',
  hersteller: 'manufacturer',
};

export interface LinkParams {
  lang?: Lang;
  role?: Role;
}

export function readLinkParams(search: string): LinkParams {
  const q = new URLSearchParams(search);
  const out: LinkParams = {};
  const lang = q.get('lang')?.toLowerCase();
  if (lang && (LANGS as readonly string[]).includes(lang)) out.lang = lang as Lang;
  const role = ROLE_NAMES[q.get('role')?.toLowerCase() ?? ''];
  if (role) out.role = role;
  return out;
}

// entfernt ausgewertete schalter, alle anderen bleiben stehen
export function stripParams(search: string, names: readonly string[]): string {
  const q = new URLSearchParams(search);
  for (const n of names) q.delete(n);
  const rest = q.toString();
  return rest ? `?${rest}` : '';
}

// schalter, die beim start ausgewertet und danach aus der adresse entfernt werden.
// key setzt der server als cookie, er soll nicht in der adresse stehen bleiben
export const CONSUMED_PARAMS = ['lang', 'role', 'key', 'test'] as const;
