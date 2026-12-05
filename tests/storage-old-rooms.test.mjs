import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import * as now from '../dist/index.js';

// Rooms as the apps have them today (pages-storage.md, step 2): written by the PeerPigeon every app runs now
// (PP_OLD_DIST=…/peerpigeon/dist/index.js, 1.2.36 de1ff3a), then read and folded by this one, and still read
// by the old one after. Skipped without PP_OLD_DIST.
const OLD = process.env.PP_OLD_DIST ?? '';
const skip = !OLD || !existsSync(OLD);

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
const base = { sessionId: 'pigeonidp/accounts', moveToServers: true };
let n = 0;

async function peer(lib, scope, keys, extra = {}) {
  const id = (++n).toString(16).padStart(1, '0').slice(-1);
  const storage = new lib.PeerPigeonStorage({ ...base, userId: `user-${n}`, peerId: `p${n}`, signingKeys: keys ? { pub: keys.pub, priv: keys.priv } : null, ...extra });
  await storage.init();
  const link = new lib.StorageServerLink(scope.node(hex(id) + n));
  await storage.attachServers(link);
  await link.start();
  return { storage, link };
}
const view = (list) => list.map((r) => [r.key, JSON.stringify(r.value), r.signer ?? null]).sort((a, b) => (a[0] < b[0] ? -1 : 1));

test('rooms written by the PeerPigeon apps run today: read, folded and read again, by both', { skip }, async () => {
  const old = await import(OLD);
  const { generateRandomPair } = await import('unsea');
  const alice = await generateRandomPair();
  const bob = await generateRandomPair();
  const scope = makeScope();
  const server = new now.StorageServer(scope.node(hex('f'), now.STORAGE_SERVER_ROLE));
  await server.start();

  // Written today, by the old library: names (frozen), profiles (user), posts (public), a delete.
  const a = await peer(old, scope, alice);
  const b = await peer(old, scope, bob);
  await settle();
  await a.storage.put('frozen', 'name/pigeon-chess/alice', { v: 1, record: { pub: alice.pub } }, { waitForServers: true });
  await b.storage.put('frozen', 'name/pigeon-chess/bob', { v: 1, record: { pub: bob.pub } }, { waitForServers: true });
  await b.storage.put('frozen', 'name/pigeon-chess/alice', { v: 1, record: { pub: bob.pub } }, { waitForServers: true }).catch(() => {});
  await a.storage.put('user', 'profile', { who: 'alice' }, { waitForServers: true });
  for (let i = 0; i < 40; i++) await (i % 2 ? a : b).storage.put('public', `pf/post/${i}`, { text: `post ${i}` }, { waitForServers: true });
  await settle(5);
  await a.storage.delete('public', 'pf/post/1');
  await settle(100);

  const spaces = ['public', 'user', 'frozen'];
  const listAll = async (s) => Object.fromEntries(await Promise.all(spaces.map(async (sp) => [sp, view(await s.list(sp))])));
  // How a new device with the old library reads it.
  const oldReader = await peer(old, scope, null);
  await settle();
  const before = await listAll(oldReader.storage);
  assert.equal(before.public.length, 39);
  assert.equal(before.frozen.find(([k]) => k === 'name/pigeon-chess/alice')[2], alice.pub, 'the first claim');

  // The new library reads the same, then folds it into the room's pages store.
  const c = await peer(now, scope, bob, { fold: { records: 1e6, everyMs: 3.6e6 } });
  await settle();
  assert.deepEqual(await listAll(c.storage), before, 'read by the new library as written by the old');
  assert.ok((await c.storage.fold(true)) >= 41, 'folded (name claims stay out of the pages store)');
  await settle(100);

  // A new device on the new library: the same, from the pages store.
  const d = await peer(now, scope, null);
  await settle();
  let listed = 0;
  const listSince = d.link.listSince.bind(d.link);
  d.link.listSince = async (...x) => { const r = await listSince(...x); listed += r.recs.length; return r; };
  assert.deepEqual(await listAll(d.storage), before, 'the same after the fold');
  assert.equal(listed, before.frozen.length, 'all of it from the pages store, but the name claims (write-once: never in the pages store), read from the servers as before');

  // An old device after the fold: unchanged (it never sees the pages store), and an old writer still lands.
  const oldAfter = await peer(old, scope, null);
  await settle();
  assert.deepEqual(await listAll(oldAfter.storage), before, 'the old library reads the room as before');
  await a.storage.put('public', 'pf/post/new', { text: 'written by the old library after the fold' }, { waitForServers: true });
  await settle(100);
  const e = await peer(now, scope, null);
  await settle();
  const after = await e.storage.list('public');
  assert.equal(after.length, 40);
  assert.equal(after.find((r) => r.key === 'pf/post/new')?.value.text, 'written by the old library after the fold');

  for (const p of [a, b, oldReader, c, d, oldAfter, e]) { await p.storage.close(); await p.link.close(); }
  await server.close();
});
