import { describe, expect, it } from 'vitest';
import { FIXED_HOLIDAYS, MOVABLE_HOLIDAYS_ID } from '../data/holidays';
import { easterSunday } from './easter';
import {
  ZONE_DE,
  ZONE_ID,
  addDays,
  calendarDayIn,
  groupByDay,
  isHoliday,
  isRamadanLikely,
  isoDay,
  nextVisit,
  offsetMinutes,
  slotKey,
  slotsOn,
  suggestSlots,
  weekdayOf,
  zoneLabel,
  zonedTimeToUtc,
} from './time';
import type { CalendarDay, Interval } from './time';

const iso = (d: Date) => d.toISOString();
const day = (year: number, month: number, d: number): CalendarDay => ({ year, month, day: d });

// uhrzeit in einer zone, unabhängig von der eigenen umrechnung
const clock = (zone: string, at: Date) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at);
const wib = (slots: Interval[]) => slots.map((s) => clock(ZONE_ID, s.start));
const weekday = (zone: string, at: Date) => new Intl.DateTimeFormat('en-GB', { timeZone: zone, weekday: 'short' }).format(at);

const FULL_DAY = ['13:00', '13:30', '14:00', '16:00', '16:30'];
const FRIDAY = ['16:00', '16:30'];

describe('zeitzonen', () => {
  it('kennt die versätze im winter und sommer', () => {
    expect(offsetMinutes(ZONE_ID, new Date('2026-12-07T00:00:00Z'))).toBe(420);
    expect(offsetMinutes(ZONE_DE, new Date('2026-12-07T00:00:00Z'))).toBe(60);
    expect(offsetMinutes(ZONE_DE, new Date('2026-07-06T00:00:00Z'))).toBe(120);
    expect(offsetMinutes(ZONE_ID, new Date('2026-07-06T00:00:00Z'))).toBe(420);
  });

  it('rechnet wandzeit in utc um', () => {
    expect(iso(zonedTimeToUtc(day(2026, 12, 7), 8, 0, ZONE_DE))).toBe('2026-12-07T07:00:00.000Z');
    expect(iso(zonedTimeToUtc(day(2026, 12, 7), 14, 0, ZONE_ID))).toBe('2026-12-07T07:00:00.000Z');
  });

  it('beachtet die umstellung auf sommerzeit', () => {
    expect(iso(zonedTimeToUtc(day(2026, 3, 27), 8, 0, ZONE_DE))).toBe('2026-03-27T07:00:00.000Z');
    expect(iso(zonedTimeToUtc(day(2026, 3, 30), 8, 0, ZONE_DE))).toBe('2026-03-30T06:00:00.000Z');
  });

  it('nennt die kurznamen je sprache', () => {
    const winter = new Date('2026-12-07T00:00:00Z');
    const summer = new Date('2026-07-06T00:00:00Z');
    expect(zoneLabel(ZONE_ID, winter, 'de')).toBe('WIB');
    expect([zoneLabel(ZONE_DE, winter, 'de'), zoneLabel(ZONE_DE, summer, 'de')]).toEqual(['MEZ', 'MESZ']);
    for (const lang of ['en', 'id'] as const) {
      expect([zoneLabel(ZONE_DE, winter, lang), zoneLabel(ZONE_DE, summer, lang)]).toEqual(['CET', 'CEST']);
    }
  });

  it('liefert den kalendertag einer zone', () => {
    // 23 uhr utc ist in jakarta schon der nächste tag
    expect(calendarDayIn(ZONE_ID, new Date('2026-12-07T23:00:00Z'))).toEqual(day(2026, 12, 8));
  });
});

describe('meister-slots', () => {
  it('liegen an normalen werktagen in beiden fenstern', () => {
    // montag bis donnerstag
    for (const d of [7, 8, 9, 10]) expect(wib(slotsOn(day(2026, 12, d)))).toEqual(FULL_DAY);
  });

  it('gibt es freitags nur um 16:00 und 16:30', () => {
    expect(weekdayOf(day(2026, 12, 11))).toBe(5);
    expect(wib(slotsOn(day(2026, 12, 11)))).toEqual(FRIDAY);
  });

  it('gibt es samstags und sonntags nicht', () => {
    expect(slotsOn(day(2026, 12, 12))).toEqual([]);
    expect(slotsOn(day(2026, 12, 13))).toEqual([]);
  });

  it('dauern 30 minuten und enden im fenster, über ein ganzes jahr geprüft', () => {
    let count = 0;
    for (let i = 0; i < 365; i++) {
      for (const s of slotsOn(addDays(day(2027, 1, 1), i))) {
        count++;
        expect(s.end.getTime() - s.start.getTime()).toBe(30 * 60000);
        const from = clock(ZONE_ID, s.start);
        const to = clock(ZONE_ID, s.end);
        const early = from >= '13:00' && to <= '14:30';
        const late = from >= '16:00' && to <= '17:00';
        expect(early || late, `${iso(s.start)} ${from}-${to}`).toBe(true);
        const wd = weekday(ZONE_ID, s.start);
        expect(['Sat', 'Sun']).not.toContain(wd);
        if (wd === 'Fri') expect(late).toBe(true);
      }
    }
    expect(count).toBeGreaterThan(1000);
    // viele datumsrechnungen, auf ausgelasteten rechnern langsam
  }, 30000);

  it('zeigen im winter wib minus sechs, im sommer wib minus fünf stunden', () => {
    const german = (d: CalendarDay) => slotsOn(d).map((s) => clock(ZONE_DE, s.start));
    expect(german(day(2026, 12, 7))).toEqual(['07:00', '07:30', '08:00', '10:00', '10:30']);
    expect(german(day(2027, 7, 5))).toEqual(['08:00', '08:30', '09:00', '11:00', '11:30']);
  });

  it('bleiben bei der umstellung ende märz in wib gleich', () => {
    // umstellung in deutschland am sonntag, 28. märz 2027
    const before = slotsOn(day(2027, 3, 16));
    // montag, 29. märz ist ostermontag, daher dienstag
    const after = slotsOn(day(2027, 3, 30));
    expect(wib(before)).toEqual(FULL_DAY);
    expect(wib(after)).toEqual(FULL_DAY);
    expect(clock(ZONE_DE, before[0].start)).toBe('07:00');
    expect(clock(ZONE_DE, after[0].start)).toBe('08:00');
    expect([zoneLabel(ZONE_DE, before[0].start, 'de'), zoneLabel(ZONE_DE, after[0].start, 'de')]).toEqual(['MEZ', 'MESZ']);
  });

  it('bleiben bei der umstellung ende oktober in wib gleich', () => {
    // umstellung in deutschland am sonntag, 25. oktober 2026
    const before = slotsOn(day(2026, 10, 23));
    const after = slotsOn(day(2026, 10, 26));
    expect(wib(before)).toEqual(FRIDAY);
    expect(wib(after)).toEqual(FULL_DAY);
    expect(clock(ZONE_DE, before[0].start)).toBe('11:00');
    expect(clock(ZONE_DE, after[0].start)).toBe('07:00');
    expect([zoneLabel(ZONE_DE, before[0].start, 'de'), zoneLabel(ZONE_DE, after[0].start, 'de')]).toEqual(['MESZ', 'MEZ']);
  });
});

describe('feiertage', () => {
  it('sperren slots in beiden ländern', () => {
    // 25.12.2026 ist ein freitag, beide länder
    expect(slotsOn(day(2026, 12, 25))).toEqual([]);
    // 1.1.2027 ist ein freitag, indonesien
    expect(slotsOn(day(2027, 1, 1))).toEqual([]);
    // 26.12.2028 ist ein dienstag, nur deutschland
    expect(weekdayOf(day(2028, 12, 26))).toBe(2);
    expect(isHoliday('id', day(2028, 12, 26))).toBe(false);
    expect(slotsOn(day(2028, 12, 26))).toEqual([]);
    expect(slotsOn(day(2028, 12, 27))).toHaveLength(5);
  });

  it('enthalten die festen tage beider länder, bewegliche werden nicht erfunden', () => {
    expect(FIXED_HOLIDAYS).toEqual({
      de: ['01-01', '05-01', '10-03', '12-25', '12-26'],
      id: ['01-01', '05-01', '06-01', '08-17', '12-25'],
    });
    // bewegliche tage stammen aus dem SKB: gültiges datum, sortiert, ohne doppelte
    expect(MOVABLE_HOLIDAYS_ID.every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)))).toBe(true);
    expect([...MOVABLE_HOLIDAYS_ID].sort()).toEqual(MOVABLE_HOLIDAYS_ID);
    expect(new Set(MOVABLE_HOLIDAYS_ID).size).toBe(MOVABLE_HOLIDAYS_ID.length);
  });

  it('gelten je land', () => {
    // 2026: 1.6. montag (nur indonesien), 17.8. montag (nur indonesien), 3.10. samstag (nur deutschland)
    expect([isHoliday('id', day(2026, 6, 1)), isHoliday('de', day(2026, 6, 1))]).toEqual([true, false]);
    expect([isHoliday('id', day(2026, 8, 17)), isHoliday('de', day(2026, 8, 17))]).toEqual([true, false]);
    expect([isHoliday('id', day(2028, 10, 3)), isHoliday('de', day(2028, 10, 3))]).toEqual([false, true]);
    expect([isHoliday('id', day(2028, 5, 1)), isHoliday('de', day(2028, 5, 1))]).toEqual([true, true]);
    // ein feiertag in einem der beiden länder sperrt den tag
    for (const d of [day(2026, 6, 1), day(2026, 8, 17), day(2028, 10, 3), day(2028, 5, 1)]) expect(slotsOn(d)).toEqual([]);
    expect(slotsOn(day(2026, 8, 18))).toHaveLength(5);
  });

  it('berechnen den ostersonntag', () => {
    expect(easterSunday(2026)).toEqual({ month: 4, day: 5 });
    expect(easterSunday(2027)).toEqual({ month: 3, day: 28 });
    expect(easterSunday(2028)).toEqual({ month: 4, day: 16 });
    // ostern ist immer ein sonntag
    for (let y = 2024; y <= 2040; y++) expect(weekdayOf({ year: y, ...easterSunday(y) }), String(y)).toBe(0);
  });

  it('leiten die tage um ostern ab, 2026 bis 2028', () => {
    // karfreitag, ostermontag, christi himmelfahrt, pfingstmontag
    const expected: [CalendarDay, CalendarDay, CalendarDay, CalendarDay][] = [
      [day(2026, 4, 3), day(2026, 4, 6), day(2026, 5, 14), day(2026, 5, 25)],
      [day(2027, 3, 26), day(2027, 3, 29), day(2027, 5, 6), day(2027, 5, 17)],
      [day(2028, 4, 14), day(2028, 4, 17), day(2028, 5, 25), day(2028, 6, 5)],
    ];
    for (const [goodFriday, easterMonday, ascension, whitMonday] of expected) {
      for (const d of [goodFriday, easterMonday, ascension, whitMonday]) {
        expect(isHoliday('de', d), isoDay(d)).toBe(true);
        expect(slotsOn(d), isoDay(d)).toEqual([]);
      }
      // indonesien kennt davon nur karfreitag und christi himmelfahrt. der pfingstmontag 2027 fällt zufällig auf iduladha
      const whitIsHoliday = isoDay(whitMonday) === '2027-05-17';
      expect([goodFriday, easterMonday, ascension, whitMonday].map((d) => isHoliday('id', d))).toEqual([true, false, true, whitIsHoliday]);
      expect([goodFriday, easterMonday, ascension, whitMonday].map(weekdayOf)).toEqual([5, 1, 4, 1]);
    }
    // 16.3.2027 ist ein normaler werktag (der 25.3. ist cuti bersama)
    expect(slotsOn(day(2027, 3, 16))).toHaveLength(5);
  });

  it('wirken, sobald ein beweglicher tag eingetragen ist', () => {
    // beliebiger werktag als testwert, kein echter feiertag
    const movable = ['2026-12-09'];
    expect(slotsOn(day(2026, 12, 9), movable)).toEqual([]);
    expect(slotsOn(day(2026, 12, 8), movable)).toHaveLength(5);
    const slots = suggestSlots(new Date('2026-12-07T00:00:00Z'), { movableId: movable });
    expect(slots.some((s) => isoDay(calendarDayIn(ZONE_ID, s.start)) === '2026-12-09')).toBe(false);
  });
});

describe('vorschläge', () => {
  it('umfassen die nächsten sieben tage', () => {
    // montag früh: vier volle tage und ein freitag
    const slots = suggestSlots(new Date('2026-12-07T00:00:00Z'));
    expect(slots).toHaveLength(4 * 5 + 2);
    expect(groupByDay(slots).map((d) => d.key)).toEqual(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11']);
    expect(slots.map(slotKey)).toEqual([...slots.map(slotKey)].sort());
  });

  it('lassen vergangene und laufende slots weg', () => {
    // 13:30 wib: der slot ab 13:30 hat gerade begonnen
    expect(wib(suggestSlots(new Date('2026-12-07T06:30:00Z'), { days: 1 }))).toEqual(['14:00', '16:00', '16:30']);
    expect(suggestSlots(new Date('2026-12-07T10:00:00Z'), { days: 1 })).toEqual([]);
  });

  it('springen nach freitagabend auf montag', () => {
    const slots = suggestSlots(new Date('2026-12-04T12:00:00Z'));
    expect(iso(slots[0].start)).toBe('2026-12-07T06:00:00.000Z');
  });

  it('rechnen den tag in jakarta, nicht in utc', () => {
    // sonntag 20 uhr utc ist in jakarta schon montag
    expect(groupByDay(suggestSlots(new Date('2026-12-06T20:00:00Z')))[0].key).toBe('2026-12-07');
  });

  it('bieten gesperrte und gebuchte slots nicht an', () => {
    const from = new Date('2026-12-07T00:00:00Z');
    const all = suggestSlots(from);
    const unavailable = new Set([slotKey(all[0]), slotKey(all[7])]);
    const rest = suggestSlots(from, { unavailable });
    expect(rest).toHaveLength(all.length - 2);
    expect(rest.some((s) => unavailable.has(slotKey(s)))).toBe(false);
  });

  it('liegen auch über die feiertage im fenster', () => {
    const slots = suggestSlots(new Date('2026-12-23T00:00:00Z'));
    expect(groupByDay(slots).map((d) => d.key)).toEqual(['2026-12-23', '2026-12-28', '2026-12-29']);
  });
});

describe('besuch des partners', () => {
  it('ist am nächsten werktag um 9 uhr wib', () => {
    expect(iso(nextVisit(new Date('2026-12-07T06:00:00Z')))).toBe('2026-12-08T02:00:00.000Z');
    // vor 9 uhr noch am selben tag
    expect(iso(nextVisit(new Date('2026-12-07T00:30:00Z')))).toBe('2026-12-07T02:00:00.000Z');
  });

  it('überspringt wochenende und indonesische feiertage', () => {
    expect(iso(nextVisit(new Date('2026-12-04T06:00:00Z')))).toBe('2026-12-07T02:00:00.000Z');
    // donnerstag, 24.12.: freitag ist feiertag, dann wochenende
    expect(iso(nextVisit(new Date('2026-12-24T06:00:00Z')))).toBe('2026-12-28T02:00:00.000Z');
  });
});

describe('beweglichen feiertage und zonen', () => {
  it('kennen idulfitri 2027 und cuti bersama, dann gibt es keine slots', () => {
    // 10.3.2027 mittwoch, 9.3. dienstag cuti bersama, 25.3. donnerstag cuti bersama
    for (const d of [day(2027, 3, 10), day(2027, 3, 9), day(2027, 3, 25), day(2026, 12, 24)]) {
      expect(isHoliday('id', d), isoDay(d)).toBe(true);
      expect(slotsOn(d)).toEqual([]);
    }
    expect(isHoliday('id', day(2027, 3, 16))).toBe(false);
  });

  it('beschriften wita und wit', () => {
    const at = new Date('2026-12-09T06:00:00Z');
    expect(zoneLabel('Asia/Makassar', at, 'id')).toBe('WITA');
    expect(zoneLabel('Asia/Jayapura', at, 'id')).toBe('WIT');
    expect(clock('Asia/Makassar', at)).toBe('14:00');
    expect(clock('Asia/Jayapura', at)).toBe('15:00');
  });

  it('erkennen den ramadan 2027 nur als vermutung', () => {
    expect(isRamadanLikely(new Date('2027-02-20T05:00:00Z'))).toBe(true);
    expect(isRamadanLikely(new Date('2027-01-15T05:00:00Z'))).toBe(false);
    expect(isRamadanLikely(new Date('2027-04-15T05:00:00Z'))).toBe(false);
  });
});
