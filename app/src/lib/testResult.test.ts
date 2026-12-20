import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cleanPage, deviceKind, parseTestCode, parseTestConfig, toCsv, validateResult } from './testResult';

const good = {
  v: 1,
  code: 'T1-03',
  test: 'T1',
  taskId: 't1-scan',
  start: '2026-12-10T08:00:00.000Z',
  end: '2026-12-10T08:01:30.000Z',
  durationS: 90.4,
  outcome: 'yes',
  helpCount: 1,
  failedSteps: 0,
  pages: ['/', '/machine/BS1-2021-00088', '/guide/bs-1-maintenance'],
  device: 'phone',
  lang: 'id',
  app: 'abc1234',
};

describe('testmodus', () => {
  it('erkennt teilnehmer-codes', () => {
    expect(parseTestCode('t1-03')).toEqual({ code: 'T1-03', test: 'T1' });
    expect(parseTestCode('T2-5')).toEqual({ code: 'T2-5', test: 'T2' });
    for (const bad of ['Rina', 'T1', 'T1-03; DROP', '', null]) expect(parseTestCode(bad)).toBeNull();
  });

  it('nimmt nur gültige ergebnisse ohne zusätzliche felder', () => {
    const r = validateResult({ ...good, name: 'Rina', photo: 'data:image/png;base64,xx', note: 'freitext' });
    expect(r).not.toBeNull();
    expect(Object.keys(r!)).not.toContain('name');
    expect(Object.keys(r!)).not.toContain('photo');
    expect(Object.keys(r!)).not.toContain('note');
    expect(r!.durationS).toBe(90);
  });

  it('lehnt ergebnisse mit freitext oder fremden werten ab', () => {
    expect(validateResult({ ...good, test: 'T2' })).toBeNull();
    expect(validateResult({ ...good, outcome: 'super' })).toBeNull();
    expect(validateResult({ ...good, pages: ['/machine?key=geheim'] })).toBeNull();
    expect(validateResult({ ...good, pages: ['Rina hat geweint'] })).toBeNull();
    expect(validateResult({ ...good, taskId: 'Hallo Welt' })).toBeNull();
    expect(validateResult({ ...good, end: '2026-12-10T07:00:00.000Z' })).toBeNull();
    expect(validateResult({ ...good, helpCount: -1 })).toBeNull();
  });

  it('schneidet query und anker von seiten ab', () => {
    expect(cleanPage('/machine/BS1-2021-00088?key=abc#x')).toBe('/machine/BS1-2021-00088');
    expect(cleanPage('javascript:alert(1)')).toBeNull();
  });

  it('erkennt das gerät grob', () => {
    expect(deviceKind('Mozilla/5.0 (X11; Linux x86_64; Quest 3) OculusBrowser/35', true, 1000)).toBe('quest');
    expect(deviceKind('Mozilla/5.0 (Linux; Android 14)', true, 390)).toBe('phone');
    expect(deviceKind('Mozilla/5.0 (Linux; Android 14)', true, 820)).toBe('tablet');
    expect(deviceKind('Mozilla/5.0 (Windows NT 10.0)', false, 900)).toBe('pc');
  });

  it('schreibt csv ohne formeln', () => {
    const csv = toCsv([validateResult(good)!]);
    expect(csv.split('\n')[0]).toBe('code,test,taskId,start,end,durationS,outcome,helpCount,failedSteps,pages,device,lang,app');
    expect(csv).toContain('/ > /machine/BS1-2021-00088 > /guide/bs-1-maintenance');
    expect(toCsv([{ ...validateResult(good)!, app: '-1+1' }])).toContain("'-1+1");
  });

  it('liest die aufgaben-datei des repos', () => {
    const config = parseTestConfig(JSON.parse(readFileSync('public/test-tasks.json', 'utf8')));
    expect(Object.keys(config)).toEqual(['T1', 'T2']);
    expect(config.T1.tasks.length).toBeGreaterThanOrEqual(4);
    expect(config.T2.tasks.find((t) => t.id === 't2-machine')).toMatchObject({ role: 'manufacturer', lang: 'en' });
    for (const plan of Object.values(config)) for (const t of plan.tasks) for (const l of ['en', 'id', 'de'] as const) expect(t.title[l].length).toBeGreaterThan(0);
  });
});
