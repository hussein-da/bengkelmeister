import { describe, expect, it } from 'vitest';
import type { ThreadSummary } from '../db/store';
import type { Acceptance } from './acceptance';
import type { MasterCall } from './help';
import { fieldKpis, masterQueue, ownRepairs, partnerWork, sealCount, toRecord, upcomingCalls, warrantyDue } from './overview';
import { PARTNERS } from '../data/partners';
import { certifiedPeople } from '../state/certificate';

const thread = (id: string, from: 'user' | 'partner', at: string): ThreadSummary => ({
  threadId: id,
  escalated: false,
  last: { threadId: id, from, key: 'context', createdAt: at },
});
const acceptance = (id: string, status: Acceptance['status'], extra: Partial<Acceptance> = {}): Acceptance => ({
  id,
  instructionId: 'vm-200-heating',
  machineId: '200-2023-00417',
  status,
  history: [],
  createdAt: '2026-12-01T08:00:00.000Z',
  synced: true,
  ...extra,
});

describe('übersicht der werkstatt', () => {
  it('zählt nur anfragen, deren letzte nachricht vom techniker kommt, die älteste zuerst', () => {
    const work = partnerWork([thread('a', 'user', '2026-12-02T10:00:00Z'), thread('b', 'partner', '2026-12-02T09:00:00Z'), thread('c', 'user', '2026-12-01T10:00:00Z')], []);
    expect(work.unread.map((x) => x.threadId)).toEqual(['c', 'a']);
  });
  it('trennt kontrollen zum ergänzen von denen beim meister', () => {
    const work = partnerWork([], [acceptance('1', 'open'), acceptance('2', 'correction'), acceptance('3', 'submitted'), acceptance('4', 'accepted')]);
    expect(work.todo.map((a) => a.id)).toEqual(['1', '2']);
    expect(work.waiting.map((a) => a.id)).toEqual(['3']);
  });
  it('zählt gültige siegel', () => {
    expect(sealCount(['valid', 'expired', 'valid', 'withdrawn'])).toEqual({ valid: 2, total: 4 });
    expect(sealCount([])).toEqual({ valid: 0, total: 0 });
  });
});

describe('übersicht des meisters', () => {
  const now = new Date('2026-12-08T12:00:00Z');
  it('sortiert die warteschlange nach eingang und zählt überfällige', () => {
    const { queue, overdue } = masterQueue(
      [
        acceptance('neu', 'submitted', { submittedAt: '2026-12-08T10:00:00Z' }),
        acceptance('alt', 'submitted', { submittedAt: '2026-12-06T10:00:00Z' }),
        acceptance('korrektur', 'correction'),
      ],
      now,
    );
    expect(queue.map((a) => a.id)).toEqual(['alt', 'neu']);
    expect(overdue).toBe(1);
  });
});

describe('übersicht des herstellers', () => {
  const now = new Date('2026-12-08T12:00:00Z');
  it('findet garantien, die in 90 tagen enden, nicht abgelaufene und nicht ferne', () => {
    const due = warrantyDue(
      [
        { serial: 'abgelaufen', warrantyUntil: '2026-12-07' },
        { serial: 'heute', warrantyUntil: '2026-12-08' },
        { serial: 'bald', warrantyUntil: '2027-02-01' },
        { serial: 'fern', warrantyUntil: '2027-06-30' },
      ],
      now,
    );
    expect(due.map((m) => m.serial)).toEqual(['heute', 'bald']);
  });
});

describe('aufnahmen des meisters', () => {
  const call = (id: number, extra: Partial<MasterCall>): MasterCall => ({ id, masterId: 'a', plantId: 'p', start: `2026-12-0${id}T10:00:00Z`, topic: { machineId: 'm' }, status: 'done', createdAt: '', synced: true, ...extra });
  it('nennt nur vorgeschlagene, noch nicht aufgenommene Anleitungen, die älteste zuerst', () => {
    const list = toRecord([call(3, { proposed: true }), call(2, { proposed: true, recordedAt: '2026-12-05T00:00:00Z' }), call(4, {}), call(1, { proposed: true })]);
    expect(list.map((c) => c.id)).toEqual([1, 3]);
  });
});

// kachel = liste: jede kachel und ihre liste rechnen mit derselben funktion (befunde j1, j3, j4, 08.12.)
describe('kachelzahl gleich liste', () => {
  it('zählt nur eigene reparaturen, keine einträge aus dem ausgangsstand', () => {
    const list = [
      { createdAt: '2026-12-01T08:00:00Z' },
      { createdAt: '2026-12-03T08:00:00Z', seeded: true },
      { createdAt: '2026-12-02T08:00:00Z', seeded: false },
    ];
    expect(ownRepairs(list).map((x) => x.createdAt)).toEqual(['2026-12-02T08:00:00Z', '2026-12-01T08:00:00Z']);
    expect(ownRepairs([])).toEqual([]);
  });

  it('zählt als gebuchte calls nur die noch nicht beendeten, der früheste zuerst', () => {
    const call = (start: string, status: MasterCall['status']): MasterCall => ({ masterId: 'm', plantId: 'p', start, topic: { machineId: 'x' }, status, createdAt: start, synced: true });
    const list = [call('2026-12-10T09:00:00Z', 'booked'), call('2026-12-01T09:00:00Z', 'done'), call('2026-12-09T09:00:00Z', 'booked')];
    expect(upcomingCalls(list).map((c) => c.start)).toEqual(['2026-12-09T09:00:00Z', '2026-12-10T09:00:00Z']);
  });

  it('zählt je person eine zeile: das gerät und alle techniker der partner-werkstätten', () => {
    const people = certifiedPeople(2, 'Techniker');
    expect(people.length).toBe(1 + PARTNERS.reduce((n, p) => n + p.technicians.length, 0));
    expect(new Set(people.map((p) => p.key)).size).toBe(people.length);
    expect(people[0].number).toBeDefined();
  });
});

// kennzahlen des herstellers nur aus daten der app, ohne daten kein wert (entscheidung 08.12.: keine szenariowerte als messung)
describe('kennzahlen des herstellers', () => {
  it('hat ohne abgeschlossene reparatur keinen wert', () => {
    expect(fieldKpis([], [], [])).toEqual({ closed: 0, firstFix: null, mttrHours: null });
    expect(fieldKpis([{ sessionId: 's', createdAt: '2026-12-08T10:00:00Z', status: 'awaitingAcceptance' }], [], []).firstFix).toBeNull();
  });
  it('zählt eine reparatur mit meister-call nicht als erstlösung und mittelt die reparaturzeit', () => {
    const completions = [
      { sessionId: 'a', createdAt: '2026-12-08T10:00:00Z', status: 'done' },
      { sessionId: 'b', createdAt: '2026-12-08T12:00:00Z', status: 'accepted' },
    ];
    const sessions = [
      { id: 'a', startedAt: '2026-12-08T09:00:00Z' },
      { id: 'b', startedAt: '2026-12-08T09:00:00Z' },
    ];
    const k = fieldKpis(completions, sessions, [{ topic: { sessionId: 'b' } }]);
    expect(k.firstFix).toBe(0.5);
    expect(k.mttrHours).toBe(2);
  });
});
