import assert from 'node:assert/strict';
import test from 'node:test';
import { PeerPigeonStorage, StorageServerLink, StorageServer, STORAGE_SERVER_ROLE } from '../dist/index.js';

// pages.md §6.8: a node finds its own records to write again (§6.4) from the list it keeps of what it wrote,
// never by listing the room; only its own newest upserts are written again.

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

const signed = async (gen) => { const k = await gen(); return { pub: k.pub, priv: k.priv }; };
/** Makes the next fold run a heal right away (§6.4), for the test. */
const healNow = (p) => { p.storage['healMarginMs'] = 0; p.storage['lastHeal'] = 0; p.storage['pagesReadAt'] = 0; };
/** A folder (m) that leaves these keys out of its fold. */
const foldLeavingOut = async (m, left) => {
  const pages = await m.storage['roomPages']();
  const setMany = pages.setMany.bind(pages);
  pages.setMany = async (changes) => setMany(changes.filter(([k]) => !left.includes(k)));
  await m.storage['foldNow'](true);
  pages.setMany = setMany;
};

test('§6.8 a record of its own the device no longer holds is written again, with no listing of the room', async () => {
  const { generateRandomPair } = await import('unsea');
  const scope = makeScope();
  await server(scope, '1');
  const a = await peer(scope, 'a', { signingKeys: await signed(generateRandomPair) });
  const m = await peer(scope, 'm', { signingKeys: await signed(generateRandomPair) });
  await settle();
  await a.storage.put('user', 'profile/alice', { who: 'alice' }, { waitForServers: true });
  for (let i = 0; i < 20; i++) await m.storage.put('public', `game/${i}`, { i });
  await settle(200);
  // As moveToServers leaves it once the servers hold it (or as on another of Alice's devices): not kept here.
  await a.storage['requireDriver']().delete('user:profile/alice');
  await foldLeavingOut(m, ['user profile/alice']);
  await settle(100);
  healNow(a);
  await settle(5);
  const pages = await a.storage['roomPages']();
  const asks = a.link.asks;
  assert.equal(await a.storage['healOwn'](pages, true), 1, 'one record written again');
  assert.equal(a.link.asks, asks, 'the heal asked for no listing of the room');
  await settle(200);
  const r = await peer(scope, 'r');
  await settle(300);
  assert.deepEqual((await r.storage.list('user')).find((x) => x.key === 'profile/alice')?.value, { who: 'alice' }, 'back, as Alice wrote it');
  for (const p of [a, m, r]) { await p.storage.close(); await p.link.close(); }
});

test('§6.8 a record it deleted, or one someone else wrote after it, is not written again and leaves the list', async () => {
  const { generateRandomPair } = await import('unsea');
  const scope = makeScope();
  await server(scope, '1');
  const a = await peer(scope, 'a', { signingKeys: await signed(generateRandomPair) });
  const b = await peer(scope, 'b', { signingKeys: await signed(generateRandomPair) });
  const m = await peer(scope, 'm', { signingKeys: await signed(generateRandomPair) });
  await settle();
  await a.storage.put('public', 'gone', { by: 'alice' }, { waitForServers: true });
  await a.storage.put('public', 'shared', { by: 'alice' }, { waitForServers: true });
  await settle(50);
  await a.storage.delete('public', 'gone');
  await b.storage.put('public', 'shared', { by: 'bob' }, { waitForServers: true });
  await settle(200);
  await foldLeavingOut(m, ['public gone', 'public shared']);
  await settle(100);
  const wrote = async () => ((await a.storage['requireDriver']().listBySpace('pp-written')).map((x) => x.key).sort());
  assert.deepEqual(await wrote(), ['gone', 'shared'], 'both on the list before the heal');
  healNow(a);
  await settle(5);
  const healed = await a.storage['healOwn'](await a.storage['roomPages'](), true);
  assert.equal(healed, 0, 'nothing written again');
  assert.deepEqual(await wrote(), [], 'both off the list');
  const r = await peer(scope, 'r');
  await settle(300);
  // What the servers hold (Bob's own heal, not Alice's, puts his record back in the pages store).
  assert.equal(await r.storage.get('public', 'gone'), null, 'the deleted record stays deleted');
  assert.deepEqual((await r.storage.get('public', 'shared'))?.value, { by: 'bob' }, "Bob's newer record stands");
  for (const p of [a, b, m, r]) { await p.storage.close(); await p.link.close(); }
});
