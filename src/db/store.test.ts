import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { openDB } from 'idb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BUILTIN_INSTRUCTIONS } from '../data/instructions';
import { BUILTIN_MODEL } from '../data/machines';
import type { InstalledMachine, MachineModel } from '../lib/machines';
import { isInServiceLog } from '../lib/proof';
import type { FieldReport, NewProof } from './store';

type Store = typeof import('./store');

// jeder test bekommt eine leere datenbank und ein frisch geladenes modul
let store: Store;
beforeEach(async () => {
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.resetModules();
  store = await import('./store');
});

const GUIDE = 'vm-200-knife';
const MACHINE = 'vm-200';
const photo = () => new Blob(['foto'], { type: 'image/jpeg' });
const knife = BUILTIN_INSTRUCTIONS.find((i) => i.id === GUIDE)!;
const heating = BUILTIN_INSTRUCTIONS.find((i) => i.id === 'vm-200-heating')!;
const report: FieldReport = { cause: 'wear', conditions: ['heat', 'dust'], solution: 'Sekrup dibersihkan' };
const proof = (stepId: string): NewProof => ({ kind: 'photo', stepId, blob: photo() });
const steps = async (sessionId: string) => (await store.listProofs(sessionId)).map((p) => p.stepId);

// alle pflichtnachweise einer anleitung ablegen
async function proveAll(sessionId: string, ins = knife) {
  for (const [i, s] of ins.steps.entries()) if (i === 0 || s.critical) await store.saveProof(sessionId, proof(s.id));
}

describe('nachweise gehören zu genau einer reparatursitzung', () => {
  it('foto einer abgeschlossenen reparatur gilt nicht für die nächste (regression)', async () => {
    const first = await store.startSession(GUIDE, MACHINE);
    await store.saveProof(first.id, proof('s1'));
    expect(await steps(first.id)).toEqual(['s1']);
    await proveAll(first.id);
    await store.saveCompletion(first.id, knife, report);

    const second = await store.startSession(GUIDE, MACHINE);
    expect(second.id).not.toBe(first.id);
    expect(await steps(second.id)).toEqual([]);
    // die nachweise der ersten reparatur bleiben erhalten
    expect(await steps(first.id)).toEqual(['s1', 's5', 's6']);
  });

  it('foto einer abgebrochenen reparatur gilt nicht für die nächste', async () => {
    const first = await store.startSession(GUIDE, MACHINE);
    await store.saveProof(first.id, proof('s1'));
    const second = await store.startSession(GUIDE, MACHINE);
    expect(await steps(second.id)).toEqual([]);
    expect((await store.findOpenSession(GUIDE, MACHINE))?.id).toBe(second.id);
  });

  it('foto einer anderen anleitung gilt nicht', async () => {
    const knife = await store.startSession(GUIDE, MACHINE);
    const cleaning = await store.startSession('vm-200-cleaning', MACHINE);
    await store.saveProof(knife.id, proof('s1'));
    expect(await steps(cleaning.id)).toEqual([]);
    // sitzungen verschiedener anleitungen beenden sich nicht gegenseitig
    expect((await store.findOpenSession(GUIDE, MACHINE))?.id).toBe(knife.id);
  });

  it('nimmt keine nachweise für beendete oder unbekannte sitzungen an', async () => {
    const s = await store.startSession(GUIDE, MACHINE);
    await proveAll(s.id);
    await store.saveCompletion(s.id, knife, report);
    await expect(store.saveProof(s.id, proof('s1'))).rejects.toThrow();
    await expect(store.saveProof('gibt-es-nicht', proof('s1'))).rejects.toThrow();
    expect(await steps(s.id)).toEqual(['s1', 's5', 's6']);
  });

  it('schließt eine sitzung nur einmal ab', async () => {
    const s = await store.startSession(GUIDE, MACHINE);
    await proveAll(s.id);
    await store.saveCompletion(s.id, knife, report);
    await expect(store.saveCompletion(s.id, knife, report)).rejects.toThrow();
    const done = await store.listCompletions();
    expect(done).toHaveLength(1);
    expect(done[0]).toMatchObject({ sessionId: s.id, instructionId: GUIDE, machineId: MACHINE });
    expect(await store.findOpenSession(GUIDE, MACHINE)).toBeUndefined();
  });

  it('zählt fotos bei der synchronisierung mit', async () => {
    const s = await store.startSession(GUIDE, MACHINE);
    await store.saveProof(s.id, proof('s1'));
    expect(await store.pendingCount()).toBe(1);
    await store.markAllSynced();
    expect(await store.pendingCount()).toBe(0);
    expect(await steps(s.id)).toEqual(['s1']);
  });
});

describe('abschluss und servicebuch', () => {
  it('verweigert den abschluss, solange nachweise fehlen', async () => {
    const s = await store.startSession(GUIDE, MACHINE);
    await expect(store.saveCompletion(s.id, knife, report)).rejects.toThrow('nachweise');
    // alles außer dem lockout-foto reicht nicht
    for (const id of ['s5', 's6']) await store.saveProof(s.id, proof(id));
    await expect(store.saveCompletion(s.id, knife, report)).rejects.toThrow('nachweise');
    expect(await store.listCompletions()).toEqual([]);
    expect(await store.listFeedback()).toEqual([]);
    expect((await store.findOpenSession(GUIDE, MACHINE))?.id).toBe(s.id);
    await store.saveProof(s.id, proof('s1'));
    expect(await store.saveCompletion(s.id, knife, report)).toBe('done');
  });

  it('speichert die abzeichnung mit name und zeit, aber ohne pin', async () => {
    const s = await store.startSession(GUIDE, MACHINE, { plantId: 'demo-plant', phoneBan: true });
    await store.saveProof(s.id, { kind: 'signoff', stepId: 's5', signedBy: 'Budi (Demo)' });
    const [p] = await store.listProofs(s.id);
    expect(p).toMatchObject({ kind: 'signoff', stepId: 's5', sessionId: s.id, signedBy: 'Budi (Demo)', phoneBan: true });
    expect(Number.isNaN(Date.parse(p.createdAt))).toBe(false);
    expect(Object.keys(p).join()).not.toMatch(/pin/i);
  });

  it('trägt bei handyverbot mit werksgerät und abzeichnung ein', async () => {
    const s = await store.startSession(GUIDE, MACHINE, { plantId: 'demo-plant', phoneBan: true });
    const sign = (stepId: string): NewProof => ({ kind: 'signoff', stepId, signedBy: 'Budi (Demo)' });
    // die abzeichnung ersetzt das lockout-foto nicht
    for (const id of ['s1', 's5', 's6']) await store.saveProof(s.id, sign(id));
    await expect(store.saveCompletion(s.id, knife, report)).rejects.toThrow('nachweise');
    await store.saveProof(s.id, { kind: 'photo', stepId: 's1', deviceNumber: 'WG-07', blob: photo() });
    expect(await store.saveCompletion(s.id, knife, report)).toBe('done');
    const [entry] = await store.listServiceLog(MACHINE);
    expect(entry).toMatchObject({ instructionId: GUIDE, status: 'done', photos: 1, signoffs: 2 });
    expect(entry.report).toEqual(report);
  });

  it('rote linie endet mit „wartet auf meisterabnahme“ und steht nicht im servicebuch', async () => {
    const s = await store.startSession(heating.id, MACHINE);
    await proveAll(s.id, heating);
    expect(await store.saveCompletion(s.id, heating, report)).toBe('awaitingAcceptance');
    const [entry] = await store.listServiceLog(MACHINE);
    expect(entry.status).toBe('awaitingAcceptance');
    expect(isInServiceLog(entry.status)).toBe(false);
    // befund c4: das servicebuch nennt den stand der kontrolle, nicht nur „wartet“
    expect(entry.acceptanceStatus).toBe('open');
    await store.submitAcceptance(s.id, { partnerId: 'cv-teknik-maju', measurements: [{ key: 'jawTemperature', value: '182', unit: '°C' }], parts: ['VM200-HE-01'], k3LicenceNumber: 'K3-1' });
    expect((await store.listServiceLog(MACHINE))[0].acceptanceStatus).toBe('submitted');
    // die sitzung ist nicht mehr offen und nimmt nichts mehr an
    expect(await store.findOpenSession(heating.id, MACHINE)).toBeUndefined();
    await expect(store.saveProof(s.id, proof('s1'))).rejects.toThrow();
    await expect(store.saveCompletion(s.id, heating, report)).rejects.toThrow();
  });

  it('nimmt keinen abschluss mit einer anderen anleitung an', async () => {
    const s = await store.startSession(heating.id, MACHINE);
    await proveAll(s.id, knife);
    await expect(store.saveCompletion(s.id, knife, report)).rejects.toThrow();
  });

  it('zeigt nur einträge der eigenen maschine, neueste zuerst', async () => {
    for (const machine of [MACHINE, 'andere']) {
      const s = await store.startSession(GUIDE, machine);
      await proveAll(s.id);
      await store.saveCompletion(s.id, knife, report);
    }
    expect(await store.listServiceLog(MACHINE)).toHaveLength(1);
    expect(await store.listServiceLog('gibt-es-nicht')).toEqual([]);
  });
});

describe('no-blame-meldung', () => {
  it('beschreibt maschine und schritt und enthält kein personenfeld', async () => {
    await store.saveFailedStep({ machineId: MACHINE, instructionId: GUIDE, stepId: 's3' });
    const [report] = await store.listFailedSteps();
    expect(Object.keys(report).sort()).toEqual(['createdAt', 'id', 'instructionId', 'machineId', 'stepId', 'synced']);
    expect(report).toMatchObject({ machineId: MACHINE, instructionId: GUIDE, stepId: 's3' });
  });
});

describe('handyverbot je werk', () => {
  const sign = (stepId: string): NewProof => ({ kind: 'signoff', stepId, signedBy: 'Budi (Demo)' });

  it('die sitzung übernimmt die regel des werks und gibt sie an die nachweise weiter', async () => {
    const ban = await store.startSession(GUIDE, '200-2023-00452', { plantId: 'plant-karawang', phoneBan: true });
    const free = await store.startSession(GUIDE, '200-2023-00417', { plantId: 'demo-plant', phoneBan: false });
    expect(await store.getSession(ban.id)).toMatchObject({ plantId: 'plant-karawang', phoneBan: true });
    expect((await store.saveProof(ban.id, proof('s1'))).phoneBan).toBe(true);
    expect((await store.saveProof(free.id, proof('s1'))).phoneBan).toBe(false);
  });

  it('die abzeichnung zählt nur im werk mit handyverbot', async () => {
    for (const phoneBan of [true, false]) {
      const s = await store.startSession(GUIDE, MACHINE, { plantId: 'x', phoneBan });
      await store.saveProof(s.id, { kind: 'photo', stepId: 's1', deviceNumber: 'WG-07', blob: photo() });
      for (const id of ['s5', 's6']) await store.saveProof(s.id, sign(id));
      if (phoneBan) expect(await store.saveCompletion(s.id, knife, report)).toBe('done');
      else await expect(store.saveCompletion(s.id, knife, report)).rejects.toThrow('nachweise');
    }
  });

  it('ein foto ohne werksgerät reicht im werk mit handyverbot nicht', async () => {
    const s = await store.startSession(GUIDE, MACHINE, { plantId: 'x', phoneBan: true });
    await proveAll(s.id);
    await expect(store.saveCompletion(s.id, knife, report)).rejects.toThrow('nachweise');
  });
});

describe('fernabnahme', () => {
  const submission = { partnerId: 'cv-teknik-maju', measurements: [{ key: 'jawTemperature' as const, value: '148,5', unit: '°C' }], parts: ['HE-01'], k3LicenceNumber: 'K3-DEMO-0001' };
  const finished = async () => {
    const s = await store.startSession(heating.id, MACHINE);
    await proveAll(s.id, heating);
    await store.saveCompletion(s.id, heating, report);
    return s.id;
  };
  const status = async (id: string) => (await store.listAcceptances()).find((a) => a.id === id)?.status;

  it('führt c-aufgaben als offen, andere gar nicht', async () => {
    const id = await finished();
    const k = await store.startSession(GUIDE, MACHINE);
    await proveAll(k.id);
    await store.saveCompletion(k.id, knife, report);
    expect((await store.listAcceptances()).map((a) => [a.id, a.status])).toEqual([[id, 'open']]);
  });

  it('geht zum partner zurück und bleibt offen, bis der meister annimmt', async () => {
    const id = await finished();
    await store.submitAcceptance(id, submission);
    await store.requestCorrection(id, [{ key: 'photo', step: 4 }]);
    expect(await status(id)).toBe('correction');
    expect((await store.listServiceLog(MACHINE))[0].status).toBe('awaitingAcceptance');
    await store.addAcceptancePhoto(id, 's5', photo());
    await store.submitAcceptance(id, submission);
    await store.acceptRepair(id);
    expect(await status(id)).toBe('accepted');
    const [entry] = await store.listServiceLog(MACHINE);
    expect(entry.status).toBe('accepted');
    expect(isInServiceLog(entry.status)).toBe(true);
    expect(entry.acceptedAt).toBeTruthy();
    expect((await store.getSession(id))?.state).toBe('done');
  });

  it('eine abgelehnte arbeit steht nicht im servicebuch und beginnt mit einer neuen sitzung', async () => {
    const id = await finished();
    await store.submitAcceptance(id, submission);
    await expect(store.rejectRepair(id, [])).rejects.toThrow('begründung');
    await store.rejectRepair(id, [{ key: 'redoStep', step: 4 }]);
    expect(await status(id)).toBe('rejected');
    expect((await store.getSession(id))?.state).toBe('rejected');
    const [entry] = await store.listServiceLog(MACHINE);
    expect(entry).toMatchObject({ status: 'rejected', rejectedNotes: [{ key: 'redoStep', step: 4 }] });
    expect(isInServiceLog(entry.status)).toBe(false);
    for (const again of [store.acceptRepair(id), store.submitAcceptance(id, submission), store.addAcceptancePhoto(id, 's5', photo())]) await expect(again).rejects.toThrow();
    // wiederholt: die alte arbeit entfällt, die nachweise sind neu
    const second = await finished();
    expect(second).not.toBe(id);
    expect((await store.listServiceLog(MACHINE)).map((e) => e.status)).toEqual(['awaitingAcceptance']);
    expect((await store.listAcceptances()).map((a) => a.status).sort()).toEqual(['open', 'rejected']);
  });

  it('lehnt doppelte und verfrühte schritte ab, ohne etwas zu ändern', async () => {
    const id = await finished();
    await expect(store.acceptRepair(id)).rejects.toThrow();
    await expect(store.submitAcceptance(id, { ...submission, parts: [] })).rejects.toThrow('angaben');
    expect(await status(id)).toBe('open');
    await store.submitAcceptance(id, submission);
    await expect(store.submitAcceptance(id, submission)).rejects.toThrow();
    await store.acceptRepair(id);
    await expect(store.acceptRepair(id)).rejects.toThrow();
    await expect(store.requestCorrection(id, [{ key: 'part' }])).rejects.toThrow();
    await expect(store.submitAcceptance('gibt-es-nicht', submission)).rejects.toThrow();
  });

  it('nimmt ergänzte fotos nur an, solange die anfrage beim partner liegt', async () => {
    const id = await finished();
    const before = (await store.listProofs(id)).length;
    await store.addAcceptancePhoto(id, 's5', photo());
    const after = await store.listProofs(id);
    // die nachweise der reparatur bleiben daneben bestehen
    expect(after).toHaveLength(before + 1);
    expect(after.filter((p) => p.stepId === 's5').map((p) => p.addedLater)).toEqual([undefined, true]);
    await store.submitAcceptance(id, submission);
    await expect(store.addAcceptancePhoto(id, 's5', photo())).rejects.toThrow();
    await store.acceptRepair(id);
    await expect(store.addAcceptancePhoto(id, 's5', photo())).rejects.toThrow();
  });

  it('verlangt bei handyverbot auch für ergänzte fotos das werksgerät', async () => {
    const s = await store.startSession(heating.id, MACHINE, { plantId: 'x', phoneBan: true });
    for (const [i, x] of heating.steps.entries()) if (i === 0 || x.critical) await store.saveProof(s.id, { kind: 'photo', stepId: x.id, deviceNumber: 'WG-07', blob: photo() });
    await store.saveCompletion(s.id, heating, report);
    await expect(store.addAcceptancePhoto(s.id, 's5', photo())).rejects.toThrow();
    await store.addAcceptancePhoto(s.id, 's5', photo(), 'WG-07');
  });
});

describe('anfragen an den partner', () => {
  const thread = (partner: string, step = 's3') => `200-2023-00417|${GUIDE}|${step}|sess|${partner}`;
  const opening = [{ from: 'user' as const, key: 'context' as const }];

  it('zeigen nur verläufe der eigenen werkstatt, die antwort steht im selben verlauf', async () => {
    await store.openThread(thread('a'), opening);
    await store.openThread(thread('b'), opening);
    await store.openThread('alt|ohne|werkstatt|-', opening);
    expect((await store.listThreads('a')).map((x) => x.threadId)).toEqual([thread('a')]);
    expect((await store.listThreads('a'))[0].last.from).toBe('user');
    await store.addMessage(thread('a'), { from: 'partner', key: 'free', text: 'Halo' });
    expect((await store.listMessages(thread('a'))).at(-1)).toMatchObject({ from: 'partner', text: 'Halo' });
    expect((await store.listThreads('a'))[0].last.from).toBe('partner');
  });

  it('merken, ob an den meister weitergegeben wurde', async () => {
    await store.openThread(thread('a'), opening);
    await store.addMessage(thread('a'), { from: 'system', key: 'escalated' });
    await store.addMessage(thread('a'), { from: 'partner', key: 'free', text: 'Baik' });
    expect((await store.listThreads('a'))[0].escalated).toBe(true);
  });
});

describe('rückmeldung aus der live-demo', () => {
  const entry = { id: 'fb-1', at: '2026-12-18T09:00:00.000Z', errorCode: 'E-204', cause: 'moisture' as const, solution: 'Silica-Gel', instructionId: 'rec-sample-e204', machineId: '200-2023-00417' };

  it('steht im selben speicher wie die feldberichte und zählt je gerät einmal', async () => {
    await store.saveLiveFeedback(entry);
    await store.saveLiveFeedback(entry);
    await store.saveLiveFeedback({ ...entry, id: 'fb-2', solution: '' });
    const list = await store.listFeedback();
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({ liveId: 'fb-1', createdAt: entry.at, machineId: '200-2023-00417', cause: 'moisture', solution: 'Silica-Gel' });
    // der hersteller kann die lösung wie jede andere übernehmen
    await store.setSolutionAdopted(list[0].id!, true);
    expect((await store.listFeedback())[0].adoptedAt).toBeTruthy();
    // kein eintrag im servicebuch
    expect(await store.listServiceLog('200-2023-00417')).toEqual([]);
  });
});

describe('demo zurücksetzen', () => {
  it('löscht alle speicher und lässt sich danach sofort weiter nutzen', async () => {
    const s = await store.startSession(GUIDE, MACHINE);
    await proveAll(s.id);
    await store.saveCompletion(s.id, knife, report);
    await store.setMeta('assignments', '{}');
    await store.openThread('a|b|c|d|e', [{ from: 'user', key: 'context' }]);
    await store.resetDatabase();
    expect(await store.listCompletions()).toEqual([]);
    expect(await store.listFeedback()).toEqual([]);
    expect(await store.listAcceptances()).toEqual([]);
    expect(await store.getMeta('assignments')).toBeUndefined();
    expect(await store.listMessages('a|b|c|d|e')).toEqual([]);
    expect(await store.pendingCount()).toBe(0);
    // noch einmal ohne daten
    await store.resetDatabase();
    expect((await store.startSession(GUIDE, MACHINE)).state).toBe('open');
  });
});

describe('mehrere maschinen', () => {
  it('trennt sitzungen und nachweise gleicher anleitungen an verschiedenen maschinen', async () => {
    const a = await store.startSession(GUIDE, '200-2023-00417');
    await store.saveProof(a.id, proof('s1'));
    const b = await store.startSession(GUIDE, '200-2023-00452');
    expect((await store.findOpenSession(GUIDE, '200-2023-00417'))?.id).toBe(a.id);
    expect((await store.findOpenSession(GUIDE, '200-2023-00452'))?.id).toBe(b.id);
    expect(await steps(b.id)).toEqual([]);
  });

  it('führt das servicebuch je seriennummer, alte einträge zählen zur ersten maschine', async () => {
    for (const machine of ['vm-200', '200-2023-00417', '200-2023-00452']) {
      const s = await store.startSession(GUIDE, machine);
      await proveAll(s.id);
      await store.saveCompletion(s.id, knife, report);
    }
    expect(await store.listServiceLog('200-2023-00417')).toHaveLength(2);
    expect(await store.listServiceLog('200-2023-00452')).toHaveLength(1);
    expect(await store.listServiceLog('200-2022-00318')).toEqual([]);
  });

  it('speichert ein modell mit seinen maschinen und lehnt vergebene seriennummern ganz ab', async () => {
    const model: MachineModel = { ...BUILTIN_MODEL, id: 'm-1' };
    const machine = (serial: string): InstalledMachine => ({ serial, modelId: 'm-1', plantId: 'demo-plant', warrantyUntil: '2028-11-29', createdAt: '2026-11-29T00:00:00.000Z' });
    await store.saveModel(model, [machine('VM300-1'), machine('VM300-2')]);
    expect((await store.listModels()).map((m) => m.id)).toEqual(['m-1']);
    expect((await store.listMachines()).map((m) => m.serial)).toEqual(['VM300-1', 'VM300-2']);
    for (const serial of ['VM300-1', '200-2023-00417']) {
      await expect(store.saveModel({ ...model, id: 'm-2' }, [machine('VM300-9'), machine(serial)])).rejects.toThrow();
    }
    // nichts bleibt halb gespeichert
    expect(await store.listModels()).toHaveLength(1);
    expect(await store.listMachines()).toHaveLength(2);
  });
});

describe('antwort auf eine lokale lösung', () => {
  it('erscheint im servicebuch des technikers und lässt sich zurücknehmen', async () => {
    const s = await store.startSession(GUIDE, MACHINE);
    await proveAll(s.id);
    await store.saveCompletion(s.id, knife, report);
    const [f] = await store.listFeedback();
    expect((await store.listServiceLog(MACHINE))[0].adoptedAt).toBeUndefined();
    await store.setSolutionAdopted(f.id!, true);
    expect((await store.listServiceLog(MACHINE))[0].adoptedAt).toBeTruthy();
    // der bericht selbst bleibt unverändert
    expect((await store.listFeedback())[0]).toMatchObject(report);
    await store.setSolutionAdopted(f.id!, false);
    expect((await store.listServiceLog(MACHINE))[0].adoptedAt).toBeUndefined();
  });
});

describe('chat mit dem partner', () => {
  const opening = [
    { from: 'user' as const, key: 'context' as const },
    { from: 'partner' as const, key: 'greeting' as const },
  ];

  it('schickt den kontext nur einmal mit und behält die reihenfolge', async () => {
    expect((await store.openThread('a', opening)).map((m) => m.key)).toEqual(['context', 'greeting']);
    await store.addMessage('a', { from: 'user', key: 'explained' });
    expect((await store.openThread('a', opening)).map((m) => m.key)).toEqual(['context', 'greeting', 'explained']);
  });

  it('legt den verlauf auch bei gleichzeitigem öffnen nur einmal an', async () => {
    await Promise.all([store.openThread('a', opening), store.openThread('a', opening)]);
    expect(await store.listMessages('a')).toHaveLength(2);
  });

  it('trennt die verläufe', async () => {
    await store.openThread('a', opening);
    expect(await store.listMessages('b')).toEqual([]);
  });

  it('legt je verlauf nur einen besuch an, sichtbar bei der maschine', async () => {
    const visit = { threadId: 'a', machineId: MACHINE, partnerId: 'p', at: '2026-12-08T02:00:00.000Z' };
    const first = await store.bookVisit(visit);
    const again = await store.bookVisit({ ...visit, at: '2026-12-09T02:00:00.000Z' });
    expect(again.id).toBe(first.id);
    expect(again.at).toBe(visit.at);
    expect(await store.listVisits(MACHINE)).toHaveLength(1);
    expect(await store.listVisits('andere')).toEqual([]);
  });
});

describe('meister-call', () => {
  const start = '2026-12-08T06:00:00.000Z';
  const call = { masterId: 'a', plantId: 'demo-plant', start, topic: { machineId: MACHINE, instructionId: GUIDE, stepId: 's3', step: 2 } };

  it('speichert den call mit maschine, schritt und werk', async () => {
    await store.bookCall(call);
    expect((await store.listCalls('a'))[0]).toMatchObject({ ...call, status: 'booked' });
    expect(await store.listCalls('b')).toEqual([]);
  });

  it('g2/g3: merkt sich den verlauf mit der werkstatt und wann der vorschlag aufgenommen wurde', async () => {
    const booked = await store.bookCall({ ...call, threadId: 'vm-200|vm-200-knife|s3|-|cv-teknik-maju' });
    await store.updateCall(booked.id!, { status: 'done', proposed: true });
    expect(await store.getCall(booked.id!)).toMatchObject({ threadId: 'vm-200|vm-200-knife|s3|-|cv-teknik-maju', proposed: true });
    expect((await store.getCall(booked.id!))?.recordedAt).toBeUndefined();
    await store.updateCall(booked.id!, { recordedAt: '2026-12-09T08:00:00.000Z' });
    expect((await store.getCall(booked.id!))?.recordedAt).toBe('2026-12-09T08:00:00.000Z');
  });

  it('vergibt einen slot je meister nur einmal', async () => {
    const results = await Promise.allSettled([store.bookCall(call), store.bookCall(call)]);
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    // der andere meister ist zur selben zeit frei
    await store.bookCall({ ...call, masterId: 'b' });
    expect(await store.listCalls('a')).toHaveLength(1);
  });

  it('lehnt gesperrte slots ab, bis sie wieder frei sind', async () => {
    await store.setSlotBlocked('a', start, true);
    expect(await store.listBlockedSlots('a')).toEqual([start]);
    expect(await store.listBlockedSlots('b')).toEqual([]);
    await expect(store.bookCall(call)).rejects.toThrow();
    await store.setSlotBlocked('a', start, false);
    await store.bookCall(call);
  });

  it('sperrt keinen gebuchten slot', async () => {
    await store.bookCall(call);
    await store.setSlotBlocked('a', start, true);
    expect(await store.listBlockedSlots('a')).toEqual([]);
  });

  it('merkt abschluss und vorschlag und sortiert nach zeit', async () => {
    const late = await store.bookCall({ ...call, start: '2026-12-09T06:00:00.000Z' });
    const early = await store.bookCall(call);
    await store.updateCall(early.id!, { status: 'done', proposed: true });
    const calls = await store.listCalls('a');
    expect(calls.map((c) => c.id)).toEqual([early.id, late.id]);
    expect(calls[0]).toMatchObject({ status: 'done', proposed: true, topic: call.topic });
    expect(calls[1].status).toBe('booked');
  });
});

describe('umstieg von datenbankversion 2', () => {
  it('behält sitzungen und nachweise und ergänzt chat und calls', async () => {
    const old = await openDB('bengkelmeister', 2, {
      upgrade(d) {
        d.createObjectStore('recordings', { keyPath: 'id' });
        for (const name of ['feedback', 'failedSteps', 'completions']) d.createObjectStore(name, { keyPath: 'id', autoIncrement: true });
        d.createObjectStore('meta');
        d.createObjectStore('sessions', { keyPath: 'id' }).createIndex('instruction', 'instructionId');
        d.createObjectStore('proofs', { keyPath: 'key' }).createIndex('session', 'sessionId');
      },
    });
    await old.put('sessions', { id: 'x', instructionId: GUIDE, machineId: MACHINE, startedAt: '2026-11-29T00:00:00.000Z', state: 'open' });
    await old.put('proofs', { key: 'x:s1', sessionId: 'x', stepId: 's1', createdAt: '2026-11-29T00:00:00.000Z', blob: photo(), synced: true });
    old.close();
    expect((await store.findOpenSession(GUIDE, MACHINE))?.id).toBe('x');
    expect(await steps('x')).toEqual(['s1']);
    expect(await store.listMessages('a')).toEqual([]);
    expect(await store.listCalls('a')).toEqual([]);
  });
});

describe('umstieg von datenbankversion 1', () => {
  it('verwirft fotos ohne sitzung und behält die übrigen daten', async () => {
    const old = await openDB('bengkelmeister', 1, {
      upgrade(d) {
        d.createObjectStore('recordings', { keyPath: 'id' });
        for (const name of ['feedback', 'failedSteps', 'completions']) {
          d.createObjectStore(name, { keyPath: 'id', autoIncrement: true });
        }
        d.createObjectStore('photos', { keyPath: 'key' });
        d.createObjectStore('meta');
      },
    });
    await old.put('photos', { key: `${GUIDE}:s1`, createdAt: '2026-11-15T00:00:00.000Z', blob: photo() });
    await old.add('completions', { createdAt: '2026-11-15T00:00:00.000Z', instructionId: GUIDE, errorCode: '', synced: true });
    old.close();

    const s = await store.startSession(GUIDE, MACHINE);
    expect(await steps(s.id)).toEqual([]);
    expect(await store.listCompletions()).toHaveLength(1);
  });
});

// nur anschauen ist keine reparatur (befund b2, 08.12.)
describe('alte seriennummern', () => {
  it('sind beim anlegen einer maschine vergeben, damit der scan nicht umgeleitet wird (befund h1)', async () => {
    const model = { ...BUILTIN_MODEL, id: 'm-neu', createdAt: '2026-12-08T00:00:00.000Z' } as MachineModel;
    const machine = { serial: 'BS1-0001', modelId: 'm-neu', plantId: 'plant-karawang', warrantyUntil: '2028-12-31', lastService: '2026-12-01', createdAt: '2026-12-08T00:00:00.000Z' } as InstalledMachine;
    await expect(store.saveModel(model, [machine])).rejects.toThrow();
  });
});

describe('reparatur fortsetzen', () => {
  it('bietet eine geöffnete anleitung ohne nachweis nicht zum fortsetzen an, mit lockout-foto schon', async () => {
    const s = await store.startSession(GUIDE, MACHINE);
    expect(await store.listOpenSessions()).toHaveLength(1);
    expect(await store.listResumableSessions()).toEqual([]);
    await store.saveProof(s.id, proof('s1'));
    expect((await store.listResumableSessions()).map((x) => x.id)).toEqual([s.id]);
  });
});

describe('ausgangsstand der partner-rolle', () => {
  // entscheidung 08.12.: kontrollen nur dort, wo die werkstatt zuständig ist. vorher hatte jede werkstatt eine kontrolle,
  // aber an der vm-200 im werk einer anderen. sinar servis (karawang) hat keine maschine mit kat.-c-aufgabe, also keine kontrolle
  it('jede werkstatt hat 1–2 anfragen, jede kontrolle liegt im werk ihrer werkstatt, auch bei mehrfachem aufruf', async () => {
    await Promise.all([store.ensurePartnerDemo(), store.ensurePartnerDemo()]);
    await store.ensurePartnerDemo();
    const { PARTNERS, partnerFor, DISTRIBUTOR } = await import('../data/partners');
    const { BUILTIN_MACHINES, BUILTIN_MODELS } = await import('../data/machines');
    for (const p of PARTNERS) {
      const threads = await store.listThreads(p.id);
      expect(threads.length, p.id).toBeGreaterThanOrEqual(1);
      expect(threads.length, p.id).toBeLessThanOrEqual(2);
    }
    const all = await store.listAcceptances();
    expect(all.length).toBeGreaterThanOrEqual(3);
    for (const a of all) {
      const m = BUILTIN_MACHINES.find((x) => x.serial === a.machineId)!;
      const responsible = partnerFor(m.plantId, DISTRIBUTOR.assignments, BUILTIN_MODELS.find((x) => x.id === m.modelId)?.partnerId);
      expect(responsible?.id, a.id).toBe(a.submission?.partnerId);
    }
    expect(new Set(all.map((a) => a.instructionId)).size).toBeGreaterThanOrEqual(2);
  });

  it('eine eingereichte kontrolle lässt sich vom meister annehmen', async () => {
    await store.ensurePartnerDemo();
    await store.acceptRepair('demo-tm-2');
    expect((await store.listAcceptances()).find((a) => a.id === 'demo-tm-2')?.status).toBe('accepted');
  });

  it('nach dem zurücksetzen entsteht der ausgangsstand neu', async () => {
    await store.ensurePartnerDemo();
    await store.resetDatabase();
    expect(await store.listAcceptances()).toEqual([]);
    await store.ensurePartnerDemo();
    expect((await store.listAcceptances()).length).toBeGreaterThan(0);
  });
});

// der ausgangsstand altert nicht: an einem späteren tag rücken seine zeiten auf heute (befund i1, 08.12.)
describe('ausgangsstand über mehrere tage', () => {
  const day1 = new Date('2026-12-08T03:00:00.000Z');
  const later = new Date('2026-12-11T03:00:00.000Z');
  const withClock = async (at: Date, fn: () => Promise<void>) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(at);
    try {
      await fn();
    } finally {
      vi.useRealTimers();
    }
  };

  it('ist drei tage später weder überfällig noch mit einem call in der vergangenheit', async () => {
    const { isOverdue } = await import('../lib/acceptance');
    const { EXPERTS } = await import('../data/mock');
    const { suggestSlots } = await import('../lib/time');
    await withClock(day1, async () => {
      await store.ensurePartnerDemo();
      await store.ensureMasterDemo();
    });
    await withClock(later, async () => {
      await store.ensurePartnerDemo();
      await store.ensureMasterDemo();
      const tm2 = (await store.listAcceptances()).find((a) => a.id === 'demo-tm-2')!;
      expect(isOverdue(tm2, new Date())).toBe(false);
      expect(new Date(tm2.submittedAt!).getTime()).toBeGreaterThan(Date.now() - 3 * 3_600_000);
      const booked = (await store.listCalls(EXPERTS[0].id)).filter((c) => c.status === 'booked');
      expect(booked).toHaveLength(1);
      expect(suggestSlots(new Date()).some((x) => x.start.toISOString() === booked[0].start)).toBe(true);
    });
  });

  it('behält entscheidungen aus der probe und legt nichts doppelt an', async () => {
    await withClock(day1, async () => {
      await store.ensurePartnerDemo();
      await store.acceptRepair('demo-tm-2');
    });
    await withClock(later, async () => {
      await store.ensurePartnerDemo();
      await store.ensurePartnerDemo();
      const all = await store.listAcceptances();
      expect(all.find((a) => a.id === 'demo-tm-2')?.status).toBe('accepted');
      expect(all.filter((a) => a.id.startsWith('demo-'))).toHaveLength(3);
    });
  });

  it('zählt die reparaturen des ausgangsstands nicht als eigene', async () => {
    const { ownRepairs } = await import('../lib/overview');
    await store.ensurePartnerDemo();
    const all = await store.listCompletions();
    expect(all.length).toBeGreaterThan(0);
    expect(ownRepairs(all)).toEqual([]);
  });

  it('ersetzt den alten ausgangsstand ohne datum, ohne doppelte einträge', async () => {
    await store.ensurePartnerDemo();
    await store.setMeta('seed.partners.v6', new Date(Date.now() - 86_400_000).toISOString());
    const db = await openDB('bengkelmeister');
    await db.delete('meta', 'seed.partners.v7');
    db.close();
    await store.ensurePartnerDemo();
    expect((await store.listAcceptances()).filter((a) => a.id.startsWith('demo-'))).toHaveLength(3);
    expect((await store.listCompletions()).filter((c) => c.seeded)).toHaveLength(3);
  });
});

describe('ausgangsstand des meisters', () => {
  it('hat einen gebuchten call und eine vorgeschlagene, noch aufzunehmende anleitung, nur einmal', async () => {
    const { EXPERTS } = await import('../data/mock');
    await Promise.all([store.ensureMasterDemo(), store.ensureMasterDemo()]);
    await store.ensureMasterDemo();
    const calls = await store.listCalls(EXPERTS[0].id);
    expect(calls).toHaveLength(2);
    const proposed = calls.filter((c) => c.proposed && !c.recordedAt);
    expect(proposed).toHaveLength(1);
    expect(calls.filter((c) => c.status === 'booked')).toHaveLength(1);
    // auch der beendete call lag in einer sprechzeit des meisters, nicht irgendwann
    const { suggestSlots } = await import('../lib/time');
    const held = calls.find((c) => c.status === 'done')!;
    const around = suggestSlots(new Date(new Date(held.start).getTime() - 86_400_000), { days: 3 });
    expect(around.some((x) => x.start.toISOString() === held.start)).toBe(true);
    await store.updateCall(proposed[0].id!, { recordedAt: new Date().toISOString() });
    expect((await store.listCalls(EXPERTS[0].id)).filter((c) => c.proposed && !c.recordedAt)).toHaveLength(0);
  });
});

describe('mehrere fenster (i3)', () => {
  it('meldet jede änderung auch an andere fenster derselben app', async () => {
    const other = new BroadcastChannel('bm-data');
    const heard = new Promise<boolean>((resolve) => (other.onmessage = () => resolve(true)));
    await store.addMessage('vm-200|-|-|-|cv-teknik-maju', { from: 'user', key: 'context' });
    expect(await heard).toBe(true);
    other.close();
  });
});
