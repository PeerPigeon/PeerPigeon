import assert from 'node:assert/strict';
import test from 'node:test';
import { PeerPigeonStorage, StorageServerLink, StorageServer, STORAGE_SERVER_ROLE } from '../dist/index.js';
import { generateRandomPair } from 'unsea';

// storage.md §16: a device keeps its own records, and a room opened with openStorage syncs between the
// devices that have it open, with no storage server needed.

const settle = (ms = 100) => new Promise((r) => setTimeout(r, ms));
const signed = async () => { const k = await generateRandomPair(); return { pub: k.pub, priv: k.priv }; };

// One gossip endpoint per device, shared by every store that device has open (its own room and its
// rooms), wired to the other devices as GossipProtocol is: broadcasts reach every linked device, direct
// frames only the one addressed.
function makeMesh() {
  const devices = new Map();
  const device = (id) => {
    const listeners = new Map();
    const g = {
      id, links: new Set(),
      on(event, cb) { if (!listeners.has(event)) listeners.set(event, new Set()); listeners.get(event).add(cb); },
      off(event, cb) { listeners.get(event)?.delete(cb); },
      emit(event, data) { for (const cb of [...(listeners.get(event) ?? [])]) cb(data); },
      connectedPeers: () => [...g.links],
      broadcast(data) {
        const copy = JSON.parse(JSON.stringify(data));
        for (const to of g.links) queueMicrotask(() => devices.get(to)?.emit('messageReceived', { message: { data: copy }, local: false, fromPeer: id }));
        return Math.random().toString(36).slice(2);
      },
      sendDirect(to, data) {
        if (!g.links.has(to)) return null;
        const copy = JSON.parse(JSON.stringify(data));
        queueMicrotask(() => devices.get(to)?.emit('directMessageReceived', { message: { data: copy, from: id, to } }));
        return 'direct';
      },
    };
    devices.set(id, g);
    return g;
  };
  const link = (a, b) => {
    a.links.add(b.id); b.links.add(a.id);
    queueMicrotask(() => { a.emit('peerConnected', { peerId: b.id }); b.emit('peerConnected', { peerId: a.id }); });
  };
  return { device, link };
}

// A scope for storage servers (as storage-heal.test.mjs): fake nodes that see each other's roles.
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

const room = { syncSecret: 'room-secret', fold: { records: 1_000_000, everyMs: 3_600_000 } };
async function open(gossip, id, sessionId, extra = {}) {
  const s = new PeerPigeonStorage({ ...room, sessionId, userId: `user-${id}`, peerId: id, gossip, ...extra });
  await s.init();
  return s;
}
const local = (s, space, key) => s['requireDriver']().get(`${space}:${key}`);

test('§16.1 a device keeps the records it signed after the servers hold them, and drops only others\'', async () => {
  const mesh = makeMesh();
  const ga = mesh.device('a'), gb = mesh.device('b');
  mesh.link(ga, gb);
  await settle(20);
  const a = await open(ga, 'a', 'net:own', { signingKeys: await signed(), moveToServers: true });
  const b = await open(gb, 'b', 'net:own', { signingKeys: await signed() });
  await a.put('public', 'mine/1', { by: 'a' });
  await b.put('public', 'theirs/1', { by: 'b' });
  await settle(200);
  // a reads b's record once (kept, as a read keeps it): it neither replicates nor watches it.
  assert.deepEqual((await a.retrieve('public', 'theirs/1', { timeoutMs: 2_000 }))?.value, { by: 'b' });
  a.unsubscribeKey('public', 'theirs/1'); // a read watches the key; this one no longer is
  assert.ok(await local(a, 'public', 'theirs/1'), 'precondition: a holds b\'s record');

  const scope = makeScope();
  await new StorageServer(scope.node(hex('1'), STORAGE_SERVER_ROLE)).start();
  const link = new StorageServerLink(scope.node(hex('a')));
  await a.attachServers(link);
  await link.start();
  await settle(600);

  assert.ok(await local(a, 'public', 'mine/1'), 'its own record stays on the device');
  assert.equal(await local(a, 'public', 'theirs/1'), null, 'another writer\'s record it doesn\'t use moved to the servers');
  await a.close(); await b.close(); await link.close();
});

test('§16.1 a device signed in to an owned room\'s owner keeps all of that room', async () => {
  const mesh = makeMesh();
  const owner = await signed();
  const a = await open(mesh.device('a'), 'a', 'net:owned-keep', { signingKeys: owner, owner: owner.pub, moveToServers: true });
  await a.put('public', 'note/1', { n: 1 });
  await a.put('user', 'profile', { n: 2 });
  const scope = makeScope();
  await new StorageServer(scope.node(hex('1'), STORAGE_SERVER_ROLE)).start();
  const link = new StorageServerLink(scope.node(hex('a')));
  await a.attachServers(link);
  await link.start();
  await settle(600);
  assert.ok(await local(a, 'public', 'note/1'));
  assert.ok(await local(a, 'user', 'profile'));
  await a.close(); await link.close();
});

test('§16.2 §16.4 a room\'s records reach another device over the mesh alone, and only that room\'s', async () => {
  const mesh = makeMesh();
  const ga = mesh.device('a'), gb = mesh.device('b');
  // The devices are linked before b opens the room (a fresh install joining while a is up).
  mesh.link(ga, gb);
  await settle(20);
  const keys = await signed();
  const a = await open(ga, 'a', 'workspace:alice', { signingKeys: keys, replicate: ['jot/'] });
  const aOther = await open(ga, 'a', 'workspace:other', { signingKeys: keys, replicate: ['jot/'] });
  for (let i = 0; i < 5; i++) await a.put('public', `jot/card/${i}`, { i });
  await aOther.put('public', 'jot/card/secret', { not: 'for b' });
  await settle(100);

  // No storage server anywhere: b opens the same room with its own keys (another device of the account).
  const b = await open(gb, 'b', 'workspace:alice', { signingKeys: keys, replicate: ['jot/'] });
  await settle(400);
  const got = (await b.list('public')).map((r) => r.key).sort();
  assert.deepEqual(got, [0, 1, 2, 3, 4].map((i) => `jot/card/${i}`), 'every card, from the other device');
  assert.deepEqual((await b.get('public', 'jot/card/3'))?.value ?? (await b.get('public', 'jot/card/3')), { i: 3 });

  // A change made after both are open travels too.
  await a.put('public', 'jot/card/5', { i: 5 });
  await settle(200);
  assert.ok(await local(b, 'public', 'jot/card/5'), 'a later change arrives');
  await a.close(); await aOther.close(); await b.close();
});

test('§16.3 a change in an owned room from the mesh is taken only from the owner', async () => {
  const mesh = makeMesh();
  const ga = mesh.device('a'), gb = mesh.device('b'), gf = mesh.device('f');
  mesh.link(ga, gb); mesh.link(gf, gb);
  await settle(20);
  const owner = await signed();
  const watch = { replicate: ['note', 'forged'] };
  const a = await open(ga, 'a', 'owned:alice', { signingKeys: owner, owner: owner.pub, ...watch });
  const b = await open(gb, 'b', 'owned:alice', { signingKeys: await signed(), owner: owner.pub, ...watch });
  // Someone with the room's name and secret but not the owner's key, not opening it as owned.
  const f = await open(gf, 'f', 'owned:alice', { signingKeys: await signed(), ...watch });
  await a.put('public', 'note', { by: 'owner' });
  await f.put('public', 'forged', { by: 'not the owner' });
  await settle(300);
  assert.ok(await local(b, 'public', 'note'), 'the owner\'s change is taken');
  assert.equal(await local(b, 'public', 'forged'), null, 'a change signed by anyone else is not');
  await a.close(); await b.close(); await f.close();
});
