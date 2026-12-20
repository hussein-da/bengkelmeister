// prüft den relay über echte websockets, der dev-server muss laufen (RELAY_URL und HTTP_URL anpassbar)
const RELAY = process.env.RELAY_URL ?? 'ws://localhost:5173/relay';
const HTTP = process.env.HTTP_URL ?? 'http://localhost:5173';
const open = (role) =>
  new Promise((resolve, reject) => {
    const ws = new WebSocket(RELAY);
    const got = [];
    ws.onmessage = (e) => got.push(JSON.parse(e.data));
    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'hello', role }));
      resolve({ ws, got });
    };
    ws.onerror = reject;
  });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const regie = await open('regie');
const meister = await open('meister');
const phone = await open('technician');
await sleep(200);
// von einem bekannten stand aus, auch wenn die demo schon lief
regie.ws.send(JSON.stringify({ type: 'cmd', cmd: { cmd: 'reset' } }));
regie.ws.send(JSON.stringify({ type: 'cmd', cmd: { cmd: 'fault' } }));
// der meister kommt nur über den lokalen partner ins spiel
phone.ws.send(JSON.stringify({ type: 'cmd', cmd: { cmd: 'partner' } }));
phone.ws.send(JSON.stringify({ type: 'cmd', cmd: { cmd: 'call' } }));
meister.ws.send(JSON.stringify({ type: 'pose', frame: { t: 1, head: { position: [0, 1, 0], rotation: [0, 0, 0, 1] } } }));
await sleep(300);
const res = await fetch(`${HTTP}/api/network`).then((r) => r.json());
console.log(JSON.stringify({
  phase: regie.got.filter((m) => m.type === 'state').at(-1)?.state.phase,
  phonePose: phone.got.some((m) => m.type === 'pose'),
  regiePose: regie.got.some((m) => m.type === 'pose'),
  peers: phone.got.filter((m) => m.type === 'peers').at(-1)?.peers.map((p) => p.role),
  network: res,
}));
process.exit(0);
