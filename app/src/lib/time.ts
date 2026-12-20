import { EASTER_HOLIDAYS, FIXED_HOLIDAYS, MOVABLE_HOLIDAYS_ID } from '../data/holidays';
import { easterSunday } from './easter';
import type { Lang } from './types';

// zeitzonenlogik für den meister-call, nur mit der intl-api
export const ZONE_ID = 'Asia/Jakarta';
export const ZONE_DE = 'Europe/Berlin';

// zonen indonesiens: die meister-slots sind in wib festgelegt, angezeigt wird in der zone des werks
export const ID_ZONES = ['Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura'] as const;
export type IdZone = (typeof ID_ZONES)[number];
export const isIdZone = (z: string | null | undefined): z is IdZone => (ID_ZONES as readonly string[]).includes(z ?? '');
// vorgabe: die zone des geräts, wenn sie in indonesien liegt, sonst wib
export function deviceIdZone(): IdZone {
  try {
    const z = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return isIdZone(z) ? z : ZONE_ID;
  } catch {
    return ZONE_ID;
  }
}

export interface CalendarDay {
  year: number;
  month: number; // 1 bis 12
  day: number;
}

export interface Interval {
  start: Date;
  end: Date;
}

const partsFormat = (zone: string) =>
  new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  });

// versatz der zone zu utc in minuten für einen zeitpunkt
export function offsetMinutes(zone: string, at: Date): number {
  const map: Record<string, number> = {};
  for (const p of partsFormat(zone).formatToParts(at)) {
    if (p.type !== 'literal') map[p.type] = Number(p.value);
  }
  const asUtc = Date.UTC(map.year, map.month - 1, map.day, map.hour, map.minute, map.second);
  return Math.round((asUtc - Math.floor(at.getTime() / 1000) * 1000) / 60000);
}

// wandzeit in einer zone in einen utc-zeitpunkt umrechnen
export function zonedTimeToUtc(day: CalendarDay, hour: number, minute: number, zone: string): Date {
  const guess = Date.UTC(day.year, day.month - 1, day.day, hour, minute);
  // zweimal angleichen, damit auch die sommerzeit-grenze stimmt
  let result = guess - offsetMinutes(zone, new Date(guess)) * 60000;
  result = guess - offsetMinutes(zone, new Date(result)) * 60000;
  return new Date(result);
}

// kalendertag einer zone zu einem zeitpunkt
export function calendarDayIn(zone: string, at: Date): CalendarDay {
  const map: Record<string, number> = {};
  for (const p of partsFormat(zone).formatToParts(at)) {
    if (p.type !== 'literal') map[p.type] = Number(p.value);
  }
  return { year: map.year, month: map.month, day: map.day };
}

export function weekdayOf(day: CalendarDay): number {
  // 0 sonntag bis 6 samstag
  return new Date(Date.UTC(day.year, day.month - 1, day.day)).getUTCDay();
}

export function addDays(day: CalendarDay, n: number): CalendarDay {
  const d = new Date(Date.UTC(day.year, day.month - 1, day.day + n));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

// kurzname der zone: deutsch mez und mesz, sonst cet und cest
export function zoneLabel(zone: string, at: Date, lang: Lang): string {
  if (zone === ZONE_ID) return 'WIB';
  if (zone === 'Asia/Makassar') return 'WITA';
  if (zone === 'Asia/Jayapura') return 'WIT';
  if (zone === ZONE_DE) {
    const summer = offsetMinutes(zone, at) === 120;
    if (lang === 'de') return summer ? 'MESZ' : 'MEZ';
    return summer ? 'CEST' : 'CET';
  }
  return zone;
}

// voraussichtlich ramadan, nach dem islamischen kalender umm al-qura des browsers. kann um einen tag abweichen,
// indonesien legt den beginn per beschluss des religionsministeriums fest. darum nur für einen hinweis, nie für sperren
export function isRamadanLikely(at: Date): boolean {
  try {
    return new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { month: 'numeric', timeZone: ZONE_ID }).format(at) === '9';
  } catch {
    return false;
  }
}

// ---- feiertage ----

const two = (n: number) => String(n).padStart(2, '0');
export const isoDay = (d: CalendarDay) => `${d.year}-${two(d.month)}-${two(d.day)}`;

// die beweglichen feiertage sind übergebbar, damit tests ohne echte daten auskommen
export function isHoliday(country: 'de' | 'id', day: CalendarDay, movableId: readonly string[] = MOVABLE_HOLIDAYS_ID): boolean {
  const iso = isoDay(day);
  if ((FIXED_HOLIDAYS[country] as readonly string[]).includes(iso.slice(5))) return true;
  // feiertage, die sich nach ostern richten
  const easter = { year: day.year, ...easterSunday(day.year) };
  if (EASTER_HOLIDAYS[country].some((offset) => isoDay(addDays(easter, offset)) === iso)) return true;
  return country === 'id' && movableId.includes(iso);
}

// ---- meister-slots ----

export const SLOT_MINUTES = 30;
export const SLOT_DAYS = 7;

// beginn der slots in wib: 13:00 bis 14:30 und 16:00 bis 17:00, dazwischen liegt das ashar-gebet
const WINDOW_EARLY: [number, number][] = [
  [13, 0],
  [13, 30],
  [14, 0],
];
const WINDOW_LATE: [number, number][] = [
  [16, 0],
  [16, 30],
];

// freitags nur der späte slot wegen des freitagsgebets, am wochenende keiner
function startTimes(day: CalendarDay): [number, number][] {
  const wd = weekdayOf(day);
  if (wd === 0 || wd === 6) return [];
  return wd === 5 ? WINDOW_LATE : [...WINDOW_EARLY, ...WINDOW_LATE];
}

// alle slots eines tages in jakarta, feiertage beider länder fallen weg
export function slotsOn(day: CalendarDay, movableId?: readonly string[]): Interval[] {
  if (isHoliday('id', day, movableId)) return [];
  return startTimes(day)
    .map(([h, m]) => zonedTimeToUtc(day, h, m, ZONE_ID))
    .filter((start) => !isHoliday('de', calendarDayIn(ZONE_DE, start)))
    .map((start) => ({ start, end: new Date(start.getTime() + SLOT_MINUTES * 60000) }));
}

export interface SlotOptions {
  days?: number;
  // beginn als iso-zeit, gesperrt oder schon gebucht
  unavailable?: ReadonlySet<string>;
  movableId?: readonly string[];
}

export const slotKey = (slot: Interval): string => slot.start.toISOString();

// vorschläge für die nächsten tage, heute in jakarta zählt mit
export function suggestSlots(from: Date, { days = SLOT_DAYS, unavailable, movableId }: SlotOptions = {}): Interval[] {
  const today = calendarDayIn(ZONE_ID, from);
  return Array.from({ length: days }, (_, i) => slotsOn(addDays(today, i), movableId))
    .flat()
    .filter((s) => s.start > from && !unavailable?.has(slotKey(s)));
}

export interface SlotDay {
  key: string;
  slots: Interval[];
}

// nach dem tag in jakarta gruppiert
export function groupByDay(slots: Interval[]): SlotDay[] {
  const days: SlotDay[] = [];
  for (const s of slots) {
    const key = isoDay(calendarDayIn(ZONE_ID, s.start));
    const last = days.at(-1);
    if (last?.key === key) last.slots.push(s);
    else days.push({ key, slots: [s] });
  }
  return days;
}

// ---- besuch des partners ----

const VISIT_HOUR = 9;

// simulierter termin: nächster werktag um 9 uhr wib
export function nextVisit(from: Date, movableId?: readonly string[]): Date {
  let day = calendarDayIn(ZONE_ID, from);
  for (;;) {
    const at = zonedTimeToUtc(day, VISIT_HOUR, 0, ZONE_ID);
    const wd = weekdayOf(day);
    if (at > from && wd !== 0 && wd !== 6 && !isHoliday('id', day, movableId)) return at;
    day = addDays(day, 1);
  }
}
