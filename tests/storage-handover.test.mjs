// storage.md §19: a server counts a record as given to another server only once that server has it
// (Dec 27: a server that was off, or whose link broke, was never given what it missed and served the old record).
import test from 'node:test';
import assert from 'node:assert/strict';
import { StorageServer, MemoryServerRecordStore, STORAGE_SERVER_ROLE } from '../dist/index.js';

const hex = (c) => c.repeat(64);
const settle = (ms = 50) => new Promise((r) => setTimeout(r, ms));
const until = async (what, check, ms = 30_000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (await check()) return Date.now() - t0; await settle(50); }
  assert.fail(`not within ${ms} ms: ${what}`);
};

/** Nodes linked by hand. `lose(from, to, msg)` true: that message is lost on the way (the sender isn't told). */
function makeScope() {
  const nodes = new Map();
  const scope = { lose: () => false, seen: [], auto: true };
  scope.link = (a, b) => {
    if (a.links.has(b.id)) return;
    a.links.add(b.id); b.links.add(a.id);
    queueMicrotask(() => { a.emit('peerConnected', b.id); b.emit('peerConnected', a.id); });
  };
  scope.cut = (a, b) => { a.links.delete(b.id); b.links.delete(a.id); a.emit('peerDisconnected', b.id); b.emit('peerDisconnected', a.id); };
  scope.node = (id, role = null) => {
    const listeners = new Map();
    const n = {
      id, role, links: new Set(),
      on(event, cb) { if (!listeners.has(event)) listeners.set(event, new Set()); listeners.get(event).add(cb); },
      emit(event, data) { for (const cb of listeners.get(event) ?? []) cb(data); },
      async start() {}, async destroy() {},
      getClientId: () => id,
      getDiscoveredPeers: () => [...nodes.keys()].filter((k) => k !== id),
      getConnectedPeers: () => [...n.links],
      getPeerRole: (peer) => nodes.get(peer)?.role ?? null,
      connectToPeer: (peer) => { const o = nodes.get(peer); if (o && scope.auto) scope.link(n, o); },
      sendDirect(to, data) {
        if (!n.links.has(to)) return null;
        const copy = JSON.parse(JSON.stringify(data));
        scope.seen.push({ from: id, to, msg: copy });
        if (!scope.lose(id, to, copy)) queueMicrotask(() => nodes.get(to)?.emit('message', { kind: 'direct', fromPeerId: id, data: copy }));
        return 'ok';
      },
      sendBytes: () => false,
      sendBuffered: (to) => (n.links.has(to) ? 0 : null),
    };
    nodes.set(id, n);
    return n;
  };
  scope.remove = (n) => nodes.delete(n.id);
  return scope;
}
const PP = 'pp-ss-v1';
const room = hex('a');
let reqs = 0;
/** A device's write, straight to one server. */
const put = (device, server, slot, at) => device.sendDirect(server.id, { pp: PP, t: 'put', req: `p${++reqs}`, write: hex('b'), rec: { room, slot, tag: 'c'.repeat(16), at, blob: { iv: 'x', data: `v${at}` } } });
const at = async (store, slot) => (await store.get(room, slot))?.at ?? 0;
async function two(scope) {
  const a = scope.node(hex('1'), STORAGE_SERVER_ROLE), b = scope.node(hex('2'), STORAGE_SERVER_ROLE), device = scope.node(hex('3'));
  const as = new MemoryServerRecordStore(), bs = new MemoryServerRecordStore();
  const A = new StorageServer(a, as), B = new StorageServer(b, bs);
  await A.start(); await B.start();
  scope.link(device, a);
  return { a, b, device, as, bs, close: async () => { await A.close(); await B.close(); } };
}

test('§19.1 §19.2 what is lost while the link opens is sent again until the other server has it', { timeout: 60_000 }, async () => {
  const scope = makeScope(); scope.auto = false;
  const s = await two(scope);
  try {
    await s.as.put({ room, slot: hex('d'), tag: 'c'.repeat(16), at: 5, wh: hex('b'), blob: { iv: 'x', data: 'y' } });
    // The returning server isn't listening yet when the first one's side of the link opens.
    let deaf = true, lost = 0;
    scope.lose = (from, to) => deaf && to === s.b.id && ++lost > 0;
    scope.link(s.a, s.b);
    await settle(300);
    deaf = false;
    assert.ok(lost >= 1, 'something was sent and lost');
    await until('the record reaches the server that came back', async () => (await at(s.bs, hex('d'))) === 5);
  } finally { await s.close(); }
});

test('§19.1 a record written while the link to a server is down reaches it when the link is back', { timeout: 60_000 }, async () => {
  const scope = makeScope();
  const s = await two(scope);
  try {
    scope.link(s.a, s.b);
    put(s.device, s.a, hex('d'), 5);
    await until('both have it', async () => (await at(s.bs, hex('d'))) === 5);
    await settle(200);
    // The same server, the same id, still listed by the relay: only the link breaks.
    scope.auto = false; scope.cut(s.a, s.b);
    put(s.device, s.a, hex('d'), 6); put(s.device, s.a, hex('e'), 7);
    await settle(200);
    assert.equal(await at(s.bs, hex('d')), 5);
    scope.seen.length = 0; scope.link(s.a, s.b);
    await until('it has both', async () => (await at(s.bs, hex('d'))) === 6 && (await at(s.bs, hex('e'))) === 7);
  } finally { await s.close(); }
});

test('§19.1 one message lost on an open link is sent again', { timeout: 60_000 }, async () => {
  const scope = makeScope();
  const s = await two(scope);
  try {
    scope.link(s.a, s.b);
    put(s.device, s.a, hex('d'), 5);
    await until('both have the first', async () => (await at(s.bs, hex('d'))) === 5);
    await settle(200);
    let lost = 0;
    scope.lose = (from, to, m) => m.t === 'sync' && m.recs.some((r) => r.at === 9) && lost++ < 1;
    put(s.device, s.a, hex('d'), 9);
    await until('the record arrives', async () => (await at(s.bs, hex('d'))) === 9);
    assert.ok(lost >= 1);
    // And then it isn't sent any more.
    await settle(500); scope.seen.length = 0; await settle(11_000);
    assert.equal(scope.seen.filter((x) => x.msg.t === 'sync' && x.from === s.a.id).length, 0, 'nothing is owed once it was answered');
  } finally { await s.close(); }
});

test('§19.2 a full server says so, and is owed the record until it has room', { timeout: 60_000 }, async () => {
  const scope = makeScope();
  const s = await two(scope);
  try {
    let full = true;
    const keep = s.bs.put.bind(s.bs);
    s.bs.put = async (rec) => { if (full) throw new Error('full'); return keep(rec); };
    scope.link(s.a, s.b);
    put(s.device, s.a, hex('d'), 5);
    await until('it answers that it is full', async () => scope.seen.some((x) => x.from === s.b.id && x.msg.t === 'back' && x.msg.ok === false), 10_000);
    full = false;
    // The minute's wait, passed.
    const now = Date.now; Date.now = () => now() + 61_000;
    try { await until('it takes it once it has room', async () => (await at(s.bs, hex('d'))) === 5, 20_000); } finally { Date.now = now; }
  } finally { await s.close(); }
});

test('§19.3 a server from before this revision, which answers no sync, still gets what was lost, and is not asked for ever', { timeout: 60_000 }, async () => {
  const scope = makeScope(); scope.auto = false;
  const s = await two(scope);
  try {
    // As the old one does: it takes a sync and says nothing.
    const emit = s.b.emit;
    s.b.emit = (event, d) => { if (event === 'message' && d.data?.t === 'sync') delete d.data.req; emit(event, d); };
    await s.as.put({ room, slot: hex('d'), tag: 'c'.repeat(16), at: 5, wh: hex('b'), blob: { iv: 'x', data: 'y' } });
    let lost = 0;
    scope.lose = (from, to, m) => m.t === 'sync' && from === s.a.id && lost++ < 1;
    scope.link(s.a, s.b);
    await until('the record arrives', async () => (await at(s.bs, hex('d'))) === 5);
    await settle(5_000); scope.seen.length = 0; await settle(11_000);
    assert.equal(scope.seen.filter((x) => x.msg.t === 'sync' && x.from === s.a.id).length, 0, 'asked for the record, found it there, and stopped');
  } finally { await s.close(); }
});

test('§19.3 a room the other server gives no answer about does not keep the other rooms from it', { timeout: 60_000 }, async () => {
  const scope = makeScope(); scope.auto = false;
  const s = await two(scope);
  try {
    const bad = hex('0'), rec = { slot: hex('d'), tag: 'c'.repeat(16), at: 5, wh: hex('b'), blob: { iv: 'x', data: 'y' } };
    await s.as.put({ ...rec, room: bad }); // first in line
    await s.as.put({ ...rec, room });
    const get = s.bs.get.bind(s.bs);
    s.bs.get = async (r, slot) => { if (r === bad) throw new Error('a damaged file'); return get(r, slot); };
    scope.link(s.a, s.b);
    await until('the other room arrives', async () => (await at(s.bs, hex('d'))) === 5, 40_000);
  } finally { await s.close(); }
});

test('§19.4 a new server is handed a big room one part at a time, and a write meanwhile does not wait', { timeout: 60_000 }, async () => {
  const scope = makeScope(); scope.auto = false;
  const s = await two(scope);
  try {
    for (let i = 0; i < 400; i++) await s.as.put({ room, slot: i.toString(16).padStart(64, '0'), tag: 'c'.repeat(16), at: 1, wh: hex('b'), blob: { iv: 'x', data: 'y'.repeat(2000) } });
    let waiting = 0, most = 0;
    scope.lose = (from, to, m) => {
      if (from === s.a.id && m.t === 'sync' && m.req && m.recs.every((r) => r.at === 1)) most = Math.max(most, ++waiting);
      if (from === s.b.id && m.t === 'back') waiting = Math.max(0, waiting - 1);
      return false;
    };
    scope.link(s.a, s.b);
    put(s.device, s.a, hex('f'), 50);
    await until('the write is there', async () => (await at(s.bs, hex('f'))) === 50, 5_000);
    await until('all of the room is there', async () => (await s.bs.list(room)).length === 401);
    assert.equal(most, 1, `one unanswered part at a time (saw ${most})`);
  } finally { await s.close(); }
});

test('§19.5 records are handed over while blobs are still being copied', { timeout: 60_000 }, async () => {
  const scope = makeScope(); scope.auto = false;
  const s = await two(scope);
  try {
    for (let i = 0; i < 50; i++) await s.as.putBlob((i + 1).toString(16).padStart(64, '0'), new Uint8Array(100).fill(i));
    // The other server never answers a blob, so the copy goes on and on (8 s a blob).
    scope.lose = (from, to, m) => m.t === 'bput';
    scope.link(s.a, s.b);
    await settle(1_000);
    scope.auto = false; scope.cut(s.a, s.b);
    put(s.device, s.a, hex('d'), 5);
    await settle(100);
    scope.link(s.a, s.b);
    await until('the record arrives meanwhile', async () => (await at(s.bs, hex('d'))) === 5, 7_000);
  } finally { await s.close(); }
});

test('§19.6 a forged record in a sync is refused, the others in it are kept, and it is answered', { timeout: 30_000 }, async () => {
  const scope = makeScope(); scope.auto = false;
  const s = await two(scope);
  try {
    scope.link(s.a, s.b);
    const good = { room, slot: hex('d'), tag: 'c'.repeat(16), at: 5, wh: hex('b'), blob: { iv: 'x', data: 'y' } };
    const forged = { ...good, slot: hex('e'), owner: 'someone', osig: 'not theirs' };
    s.a.sendDirect(s.b.id, { pp: PP, t: 'sync', req: 'forged', recs: [forged, good] });
    await until('the good one is kept', async () => (await at(s.bs, hex('d'))) === 5, 5_000);
    assert.equal(await at(s.bs, hex('e')), 0);
    await until('it is answered', async () => scope.seen.some((x) => x.msg.t === 'back' && x.msg.req === 'forged' && x.msg.ok === true), 5_000);
  } finally { await s.close(); }
});
