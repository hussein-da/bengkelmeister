import { describe, expect, it } from 'vitest';
import { RelayHub } from './relay';
import type { ClientMsg, ClientRole, ServerMsg } from './relay';

class Fake {
  got: ServerMsg[] = [];
  send = (d: string) => void this.got.push(JSON.parse(d) as ServerMsg);
  last = <T extends ServerMsg['type']>(type: T) => [...this.got].reverse().find((m) => m.type === type) as Extract<ServerMsg, { type: T }> | undefined;
}

function setup() {
  let now = 1000;
  const hub = new RelayHub(() => now);
  const join = (role: ClientRole) => {
    const f = new Fake();
    const id = hub.connect(f);
    hub.receive(id, JSON.stringify({ type: 'hello', role }));
    return { f, id };
  };
  const send = (id: string, m: ClientMsg) => hub.receive(id, JSON.stringify(m));
  return { hub, join, send, tick: (n: number) => (now += n) };
}

describe('relay', () => {
  it('begrüßt neue geräte mit zustand und teilnehmern', () => {
    const { join } = setup();
    const a = join('regie');
    expect(a.f.last('welcome')?.state.phase).toBe('running');
    const b = join('technician');
    expect(b.f.last('welcome')?.peers.map((p) => p.role)).toEqual(['regie', 'technician']);
    expect(a.f.last('peers')?.peers).toHaveLength(2);
  });

  it('wendet befehle an und verteilt den zustand an alle', () => {
    const { join, send } = setup();
    const regie = join('regie');
    const phone = join('technician');
    send(regie.id, { type: 'cmd', cmd: { cmd: 'fault' } });
    expect(phone.f.last('state')?.state.phase).toBe('fault');
    // ohne partner kein meister
    send(phone.id, { type: 'cmd', cmd: { cmd: 'call' } });
    expect(regie.f.last('state')?.state.phase).toBe('fault');
    send(phone.id, { type: 'cmd', cmd: { cmd: 'partner' } });
    expect(regie.f.last('state')?.state.phase).toBe('partner');
    send(phone.id, { type: 'cmd', cmd: { cmd: 'call' } });
    expect(regie.f.last('state')?.state.phase).toBe('call');
  });

  it('leitet haltungen nur vom meister an handys und bühne weiter', () => {
    const { join, send } = setup();
    const meister = join('meister');
    const phone = join('technician');
    const stage = join('stage');
    const regie = join('regie');
    send(meister.id, { type: 'pose', frame: { t: 0 } });
    expect(phone.f.last('pose')).toBeDefined();
    expect(stage.f.last('pose')).toBeDefined();
    expect(regie.f.last('pose')).toBeUndefined();
    expect(meister.f.last('pose')).toBeUndefined();
    // ein handy darf keine haltungen einspeisen
    send(phone.id, { type: 'pose', frame: { t: 0 } });
    expect(stage.f.got.filter((m) => m.type === 'pose')).toHaveLength(1);
  });

  it('reicht signale gezielt weiter', () => {
    const { join, send } = setup();
    const meister = join('meister');
    const phone = join('technician');
    const other = join('technician');
    send(meister.id, { type: 'signal', to: phone.id, data: { kind: 'offer' } });
    expect(phone.f.last('signal')).toMatchObject({ from: meister.id, data: { kind: 'offer' } });
    expect(other.f.last('signal')).toBeUndefined();
  });

  it('speichert die anleitung für später dazukommende geräte', () => {
    const { join, send, hub } = setup();
    const meister = join('meister');
    const phone = join('technician');
    send(meister.id, { type: 'instruction', instruction: { steps: [1, 2, 3] } });
    expect(phone.f.last('instruction')).toBeDefined();
    expect(hub.stepCount).toBe(3);
    const late = join('technician');
    expect(late.f.last('welcome')?.instruction).toEqual({ steps: [1, 2, 3] });
  });

  it('nutzt die schrittzahl der anleitung für den ablauf', () => {
    const { join, send } = setup();
    const meister = join('meister');
    const regie = join('regie');
    send(meister.id, { type: 'instruction', instruction: { steps: [1, 2] } });
    for (let i = 0; i < 4; i++) send(regie.id, { type: 'cmd', cmd: { cmd: 'next' } });
    expect(regie.f.last('state')?.state.phase).toBe('published');
    expect(regie.f.last('state')?.state.step).toBe(0);
    send(regie.id, { type: 'cmd', cmd: { cmd: 'next' } });
    expect(regie.f.last('state')?.state.step).toBe(1);
    send(regie.id, { type: 'cmd', cmd: { cmd: 'next' } });
    expect(regie.f.last('state')?.state.phase).toBe('resolved');
  });

  it('verteilt rückmeldungen und löscht beim zurücksetzen alles', () => {
    const { join, send, hub } = setup();
    const phone = join('technician');
    const stage = join('stage');
    send(phone.id, { type: 'feedback', entry: { id: 'f1', at: 'x', errorCode: 'E-204', cause: 'moisture', solution: 'x', lang: 'de' } });
    expect(stage.f.last('feedback')?.entry.id).toBe('f1');
    expect(hub.feedback).toHaveLength(1);
    send(phone.id, { type: 'cmd', cmd: { cmd: 'reset' } });
    expect(hub.feedback).toHaveLength(0);
    expect(stage.f.last('cleared')).toBeDefined();
  });

  it('beantwortet ping mit der serverzeit und ignoriert ungültiges', () => {
    const { join, send, hub, tick } = setup();
    const a = join('regie');
    tick(500);
    send(a.id, { type: 'ping', t: 42 });
    expect(a.f.last('pong')).toEqual({ type: 'pong', t: 42, now: 1500 });
    hub.receive(a.id, '{kaputt');
    hub.receive(a.id, JSON.stringify({ type: 'unbekannt' }));
    hub.receive('gibt-es-nicht', JSON.stringify({ type: 'ping', t: 1 }));
    expect(hub.peers()).toHaveLength(1);
  });

  it('entfernt getrennte geräte', () => {
    const { join, hub } = setup();
    const a = join('regie');
    const b = join('technician');
    hub.disconnect(b.id);
    expect(a.f.last('peers')?.peers).toHaveLength(1);
  });

  it('nimmt befehle erst nach der anmeldung an', () => {
    const { hub, send } = setup();
    const f = new Fake();
    const id = hub.connect(f);
    send(id, { type: 'cmd', cmd: { cmd: 'fault' } });
    expect(hub.state.phase).toBe('running');
  });
});
