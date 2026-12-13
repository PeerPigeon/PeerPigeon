import assert from 'node:assert/strict';
import test from 'node:test';
import { PeerPigeonStorage, StorageServerLink, StorageServer, STORAGE_SERVER_ROLE } from '../dist/index.js';

// storage.md §15: what a node brings in when its room's servers link comes from the room's pages store and
// only what came after it, under what it replicates or watches; never a listing of the whole room.

function makeScope() {
  const nodes = new Map();
  const link = (a, b) => {
    if (a.links.has(b.id)) return;
    a.links.add(b.id); b.links.add(a.id);
    queueMicrotask(() => { a.emit('peerConnected', b.id); b.emit('peerConnected', a.id); });
  };
  const node = (id, role = null) => {
    const listeners = new Map();
    const n = {
      id, role, links: new Set(),
      on(event, cb) { if (!listeners.has(event)) listeners.set(event, new Set()); listeners.get(event).add(cb); },
      emit(event, data) { for (const cb of listeners.get(event) ?? []) cb(data); },
      async start() {},
      async destroy() { nodes.delete(id); },
      getClientId: () => id,
      getDiscoveredPeers: () => [...nodes.keys()].filter((k) => k !== id),
      getConnectedPeers: () => [...n.links],
      getPeerRole: (peer) => nodes.get(peer)?.role ?? null,
      connectToPeer: (peer) => { const o = nodes.get(peer); if (o) link(n, o); },
      sendDirect(to, data) {
        if (!n.links.has(to)) return null;
        const copy = JSON.parse(JSON.stringify(data));
        queueMicrotask(() => nodes.get(to)?.emit('message', { kind: 'direct', fromPeerId: id, data: copy }));
        return 'ok';
      },
      sendBytes() { return false; },
    };
    nodes.set(id, n);
    return n;
  };
  return { node };
}

const hex = (c) => c.repeat(64);
const settle = (ms = 50) => new Promise((r) => setTimeout(r, ms));
const options = { sessionId: 'net:room', syncSecret: 's3cret', fold: { records: 1_000_000, everyMs: 3_600_000 } };

async function peer(scope, id, extra = {}) {
  const storage = new PeerPigeonStorage({ ...options, userId: `user-${id}`, peerId: id, moveToServers: true, ...extra });
  await storage.init();
  const link = new StorageServerLink(scope.node(hex(id)));
  await storage.attachServers(link);
  // How many records the servers send when the room is listed (both ways of listing), and how many asks.
  link.listed = 0; link.asks = 0;
  const listSince = link.listSince.bind(link);
  link.listSince = async (...a) => { link.asks++; const r = await listSince(...a); link.listed += r.recs.length; return r; };
  const list = link.list.bind(link);
  link.list = async (...a) => { link.asks++; const r = await list(...a); link.listed += r.length; return r; };
  await link.start();
  return { storage, link };
}
async function server(scope, id) {
  const s = new StorageServer(scope.node(hex(id), STORAGE_SERVER_ROLE));
  await s.start();
  return s;
}
const keys = (list) => list.map((r) => r.key).sort();

/** Whether a node holds a record itself (not by asking the servers). */
const holds = async (p, space, key) => !!(await p.storage['requireDriver']().get(`${space}:${key}`));
/** Waits (up to 5 s) until the node holds a record itself. */
const comes = async (p, space, key) => { for (let i = 0; i < 100 && !(await holds(p, space, key)); i++) await settle(50); return holds(p, space, key); };

test('§15.1 on linking, a node reads what it replicates from the pages store, and only what came after it from the servers', async () => {
  const scope = makeScope();
  await server(scope, '1');
  const a = await peer(scope, 'a');
  await settle();
  for (let i = 0; i < 300; i++) await a.storage.put('public', `game/${String(i).padStart(3, '0')}`, { i });
  for (let i = 0; i < 5; i++) await a.storage.put('public', `chat/${i}`, { line: i });
  await settle(100);
  assert.ok((await a.storage.fold(true)) >= 305);
  await settle(50);
  await a.storage.put('public', 'chat/late', { line: 'after the fold' });
  await settle(100);

  const c = await peer(scope, 'c', { replicate: ['chat/'] });
  for (const k of ['chat/0', 'chat/4', 'chat/late']) assert.ok(await comes(c, 'public', k), `${k} is kept here`);
  assert.equal(await holds(c, 'public', 'game/150'), false, 'what it does not replicate is not brought in');
  assert.ok(c.link.listed <= 1, `only what came after the fold comes as records from the servers, not the room (${c.link.listed})`);
  for (const p of [a, c]) { await p.storage.close(); await p.link.close(); }
});

test('§15.1 a room with no pages store is listed as before', async () => {
  const scope = makeScope();
  await server(scope, '1');
  const a = await peer(scope, 'a');
  await settle();
  for (let i = 0; i < 3; i++) await a.storage.put('public', `chat/${i}`, { line: i });
  await settle(100);
  const c = await peer(scope, 'c', { replicate: ['chat/'] });
  for (let i = 0; i < 3; i++) assert.ok(await comes(c, 'public', `chat/${i}`), `chat/${i} is kept here`);
  for (const p of [a, c]) { await p.storage.close(); await p.link.close(); }
});

test('§15.2 a node that replicates and watches nothing asks the servers for no records when they link', async () => {
  const scope = makeScope();
  await server(scope, '1');
  const a = await peer(scope, 'a');
  await settle();
  for (let i = 0; i < 50; i++) await a.storage.put('public', `game/${i}`, { i });
  await settle(100);
  const d = await peer(scope, 'd');
  await settle(300);
  assert.equal(d.link.asks, 0, 'no listing asked');
  assert.equal(d.link.listed, 0);
  for (const p of [a, d]) { await p.storage.close(); await p.link.close(); }
});

test('§15.3 a forged pages entry is not brought in on linking', async () => {
  const { generateRandomPair } = await import('unsea');
  const alice = await generateRandomPair();
  const mallory = await generateRandomPair();
  const scope = makeScope();
  await server(scope, '1');
  const a = await peer(scope, 'a', { signingKeys: { pub: alice.pub, priv: alice.priv } });
  const m = await peer(scope, 'm', { signingKeys: { pub: mallory.pub, priv: mallory.priv } });
  await settle();
  await a.storage.put('user', 'chat/alice', { said: 'hello' });
  await settle(100);
  // Mallory folds, putting words in Alice's mouth: her own record, made to look like Alice's.
  await m.storage.put('public', 'chat/m', { said: 'by mallory' });
  await settle(100);
  const pages = await m.storage['roomPages']();
  const setMany = pages.setMany.bind(pages);
  pages.setMany = async (changes) => {
    const forged = JSON.parse(JSON.stringify(changes.find(([k]) => k === 'public chat/m')[1]));
    forged.space = 'user'; forged.key = 'chat/alice';
    forged.record = { ...forged.record, space: 'user', key: 'chat/alice', ownerId: alice.pub, value: { said: 'forged' } };
    return setMany([...changes.filter(([k]) => k !== 'user chat/alice'), ['user chat/alice', forged]]);
  };
  await m.storage['foldNow'](true);
  await settle(100);
  const r = await peer(scope, 'r', { replicate: ['chat/'], signingKeys: { pub: (await generateRandomPair()).pub, priv: (await generateRandomPair()).priv } });
  assert.ok(await comes(r, 'public', 'chat/m'), 'what was folded honestly comes in');
  const got = await r.storage['requireDriver']().get('user:chat/alice');
  assert.notEqual(got?.value?.said, 'forged', 'the forged entry is not applied');
  for (const p of [a, m, r]) { await p.storage.close(); await p.link.close(); }
});
