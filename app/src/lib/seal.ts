import type { Acceptance } from './acceptance';
import { addMonths } from './machines';

// siegel der partnerwerkstatt und mikro-zertifikate, geprüft über /check/:id

// gültigkeit in monaten, für die demo gleich bei siegel und zertifikat
export const VALID_MONTHS = 24;

export const validUntil = (issuedAt: string): string => addMonths(issuedAt.slice(0, 10), VALID_MONTHS);

export type SealStatus = 'valid' | 'expired' | 'withdrawn';

// ---- demo-regel: entzug nach drei abgelehnten abnahmen in 90 tagen ----

export const WITHDRAW_COUNT = 3;
export const WITHDRAW_DAYS = 90;
const DAY_MS = 86400000;

// zeitpunkte der ablehnungen dieses partners. korrekturanforderungen zählen nicht
export function rejections(acceptances: Acceptance[], partnerId: string): string[] {
  return acceptances
    .filter((a) => a.submission?.partnerId === partnerId)
    .flatMap((a) => a.history.filter((h) => h.action === 'reject').map((h) => h.at))
    .sort();
}

// tag des entzugs oder null. ein entzug bleibt bestehen, bis das siegel erneuert wird
export function withdrawnAt(rejected: string[]): string | null {
  for (let i = WITHDRAW_COUNT - 1; i < rejected.length; i++) {
    const span = new Date(rejected[i]).getTime() - new Date(rejected[i - WITHDRAW_COUNT + 1]).getTime();
    if (span <= WITHDRAW_DAYS * DAY_MS) return rejected[i];
  }
  return null;
}

// was über ein siegel bekannt ist
export interface SealFacts {
  issuedAt: string;
  // abschlüsse des auffrischungsmoduls, jeder beginnt zwei neue jahre
  renewals?: string[];
  rejected?: string[];
}

export interface SealState {
  status: SealStatus;
  // letzte ausstellung oder erneuerung
  issuedAt: string;
  validUntil: string;
  withdrawnAt: string | null;
  // ablehnungen seit der letzten erneuerung innerhalb der letzten 90 tage: genau die, die für den entzug zählen (befund d4)
  counted: number;
}

export function sealState({ issuedAt, renewals = [], rejected = [] }: SealFacts, now: Date): SealState {
  const renewed = [...renewals].sort().at(-1);
  const issued = renewed ?? issuedAt;
  // mit der erneuerung beginnt die zählung von vorn
  const since = renewed === undefined ? rejected : rejected.filter((at) => at > renewed);
  const withdrawn = withdrawnAt(since);
  const until = validUntil(issued);
  const status = withdrawn !== null ? 'withdrawn' : now.toISOString().slice(0, 10) > until ? 'expired' : 'valid';
  const windowStart = now.getTime() - WITHDRAW_DAYS * DAY_MS;
  const counted = since.filter((at) => new Date(at).getTime() > windowStart).length;
  return { status, issuedAt: issued, validUntil: until, withdrawnAt: withdrawn, counted };
}

// eine werkstatt hilft technikern und meldet kontrollen nur mit gültigem siegel.
// abgelaufen oder entzogen: erst das auffrischungsmodul, bis dahin hilft der meister
export const sealAllowsWork = (status: SealStatus): boolean => status === 'valid';

// erneuern lässt sich nur, was abgelaufen oder entzogen ist
export const canRenew = (status: SealStatus): boolean => status !== 'valid';

export type Renewals = Record<string, string[]>;

// gespeicherte erneuerungen je werkstatt, kaputte einträge entfallen
export function parseRenewals(json: string | null): Renewals {
  if (json === null) return {};
  try {
    const raw: unknown = JSON.parse(json);
    if (typeof raw !== 'object' || raw === null) return {};
    return Object.fromEntries(
      Object.entries(raw as Record<string, unknown>)
        .filter((e): e is [string, unknown[]] => Array.isArray(e[1]))
        .map(([id, list]) => [id, list.filter((x): x is string => typeof x === 'string' && !Number.isNaN(Date.parse(x)))]),
    );
  } catch {
    return {};
  }
}

// abschluss des auffrischungsmoduls. solange das siegel gilt, ändert sich nichts
export const renew = (renewals: Renewals, partnerId: string, status: SealStatus, at: string): Renewals =>
  canRenew(status) ? { ...renewals, [partnerId]: [...(renewals[partnerId] ?? []), at] } : renewals;

// ---- kennungen der prüfseite ----

export const sealCheckId = (partnerId: string): string => `seal-${partnerId}`;
export const certCheckId = (certId: string, level: number): string => `cert-${certId}-L${level}`;

export type CheckTarget = { kind: 'seal'; partnerId: string } | { kind: 'cert'; certId: string; level: number } | null;

export function parseCheckId(id: string): CheckTarget {
  const seal = /^seal-([a-z0-9-]+)$/.exec(id);
  if (seal) return { kind: 'seal', partnerId: seal[1] };
  const cert = /^cert-([a-z0-9]+)-L([1-3])$/.exec(id);
  if (cert) return { kind: 'cert', certId: cert[1], level: Number(cert[2]) };
  return null;
}

export const checkUrl = (origin: string, id: string): string => `${origin}/check/${id}`;
