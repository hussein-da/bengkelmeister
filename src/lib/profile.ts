import { LEVELS, ROLES } from './types';
import type { Level, Profile, Role } from './types';

// feste demo-stufe: e-204 und messerwechsel sind offen, kategorie c ist sichtbar gesperrt
export const DEFAULT_PROFILE: Profile = { level: 2 };

// einzelschlüssel aus der zeit vor dem gemeinsamen profil
export interface LegacyProfile {
  role: string | null;
  level: string | null;
  k3: string | null;
}

function toRole(v: unknown): Role | undefined {
  // der meister hieß früher experte
  if (v === 'expert') return 'master';
  return ROLES.find((r) => r === v);
}

function toLevel(v: unknown): Level {
  return LEVELS.find((l) => l === Number(v)) ?? DEFAULT_PROFILE.level;
}

// liest das gespeicherte profil, ungültige werte fallen auf die vorgabe zurück
export function parseProfile(json: string | null, legacy: LegacyProfile): Profile {
  let raw: Record<string, unknown> = { role: legacy.role, level: legacy.level, k3LicenceNumber: legacy.k3 };
  if (json !== null) {
    try {
      const parsed: unknown = JSON.parse(json);
      if (typeof parsed === 'object' && parsed !== null) raw = parsed as Record<string, unknown>;
    } catch {
      // kaputter eintrag, es gilt der alte stand oder die vorgabe
    }
  }
  const profile: Profile = { level: toLevel(raw.level) };
  const role = toRole(raw.role);
  if (role) profile.role = role;
  if (typeof raw.k3LicenceNumber === 'string' && raw.k3LicenceNumber) profile.k3LicenceNumber = raw.k3LicenceNumber;
  return profile;
}
