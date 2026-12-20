import { describe, expect, it } from 'vitest';
import { DISTRIBUTOR, PARTNERS, partnerFor } from '../data/partners';
import { PLANTS } from '../data/plants';
import { BUILTIN_MODEL, MANUFACTURER } from '../data/machines';
import { de } from '../i18n/de';
import { en } from '../i18n/en';
import { id } from '../i18n/id';
import { CHAT_KEYS, openingMessages, parseThreadId, partnerThreadId, threadIdOf } from './help';
import { DEMO_PLANT_ID } from './plant';
import { LANGS } from './types';

describe('zugeordneter partner', () => {
  it('kommt vom distributor und hat stufe 3 mit zwei technikern', () => {
    const partner = partnerFor(DEMO_PLANT_ID)!;
    expect(partner.id).toBe(DISTRIBUTOR.assignments[DEMO_PLANT_ID]);
    expect(partner.level).toBe(3);
    expect(partner.technicians).toHaveLength(2);
    expect(partner.technicians.map((t) => t.k3).sort()).toEqual([false, true]);
    expect(partnerFor('unbekannt')).toBeUndefined();
  });

  it('trägt in keiner sprache hinweise auf demo, platzhalter oder fiktion', () => {
    // der pitch tritt auf wie ein echtes projekt (claude.md), namen bleiben trotzdem erfunden
    const names = [MANUFACTURER, BUILTIN_MODEL.name, DISTRIBUTOR.name, ...PLANTS.map((p) => p.name), ...PARTNERS.flatMap((p) => [p.name, ...p.technicians.map((t) => t.name)])];
    for (const name of names) for (const lang of LANGS) expect(name[lang]).not.toMatch(/fiktiv|fiktif|fictional|demo|contoh|muster|beispiel|anonymis|dianonimkan/i);
  });
});

describe('chat-verlauf', () => {
  const topic = { machineId: 'vm-200', instructionId: 'vm-200-knife', stepId: 's3', step: 2, sessionId: 'a' };

  it('ist je reparatur und schritt getrennt', () => {
    const ids = [
      topic,
      { ...topic, sessionId: 'b' },
      { ...topic, stepId: 's4' },
      { ...topic, instructionId: 'vm-200-e204' },
      { machineId: 'vm-200' },
    ].map(threadIdOf);
    expect(new Set(ids).size).toBe(ids.length);
    expect(threadIdOf({ ...topic })).toBe(ids[0]);
  });

  it('trägt thema und werkstatt in der kennung', () => {
    const { step: _step, ...rest } = topic;
    expect(parseThreadId(partnerThreadId(topic, 'cv-teknik-maju'))).toEqual({ topic: rest, partnerId: 'cv-teknik-maju' });
    expect(parseThreadId(partnerThreadId({ machineId: '200-2023-00417' }, 'p'))?.topic).toEqual({ machineId: '200-2023-00417' });
    // verläufe ohne werkstatt stammen aus einer älteren fassung
    expect(parseThreadId(threadIdOf(topic))).toBeNull();
  });

  it('beginnt mit dem kontext, danach antwortet der partner', () => {
    expect(openingMessages(topic).map((m) => [m.from, m.key])).toEqual([
      ['user', 'context'],
      ['partner', 'greeting'],
      ['partner', 'explain'],
    ]);
    expect(openingMessages({ machineId: 'vm-200' }).at(-1)!.key).toBe('askGeneral');
  });

  it('hat jede nachricht in allen sprachen', () => {
    for (const dict of [en, id, de]) {
      for (const key of CHAT_KEYS) expect(dict.chat.messages[key], key).toBeTruthy();
    }
  });
});
