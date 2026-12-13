// spec/storage.md §14: a write that waits for the storage servers says how many took it, and one that
// requires them fails without one. Fake nodes and a real StorageServer, as in storage-rejoin.test.mjs.
import assert from 'node:assert/strict';
import test from 'node:test';
import { PeerPigeonStorage, StorageServerLink, StorageServer, STORAGE_SERVER_ROLE } from '../dist/index.js';

// A scope of fake nodes, as in storage-servers.test.mjs.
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
      async destroy() { nodes.delete(id); for (const other of n.links) { const o = nodes.get(other); o?.links.delete(id); o?.emit('peerDisconnected', id); } },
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
    };
    nodes.set(id, n);
    return n;
  };
  return { node };
}

const hex = (c) => c.repeat(64);
const settle = (ms = 50) => new Promise((r) => setTimeout(r, ms));
const options = { sessionId: 'net:wait-servers', syncSecret: 's3cret' };

async function server(scope, id) {
  const s = new StorageServer(scope.node(hex(id), STORAGE_SERVER_ROLE));
  await s.start();
  return s;
}
async function join(scope, id, extra = {}) {
  const storage = new PeerPigeonStorage({ ...options, userId: `user-${id}`, peerId: `peer-${id}`, serverWaitMs: 300, ...extra });
  await storage.init();
  const link = new StorageServerLink(scope.node(hex(id)));
  await storage.attachServers(link);
  return { storage, link };
}
const leave = async (p) => { await p.link.close(); await p.storage.close(); };

test('§14.1 a write that waits, with a server linked, says one server took it', async () => {
  const scope = makeScope();
  await server(scope, '1');
  const p = await join(scope, 'a');
  await p.link.start();
  await settle();
  const record = await p.storage.put('public', 'note', 'kept', { waitForServers: true });
  assert.equal(record.value, 'kept');
  assert.equal(record.servers, 1);
  const required = await p.storage.put('frozen', 'name', 'mine', { requireServers: true });
  assert.equal(required.servers, 1);
  await leave(p);
});

test('§14.1, §14.2 with no server linked: a waiting write says 0, a requiring one fails no-servers', async () => {
  const scope = makeScope();
  // No storage server in the scope at all: nothing to link to.
  const p = await join(scope, 'b');
  await p.link.start();
  await settle();
  const record = await p.storage.put('public', 'note', 'here only', { waitForServers: true });
  assert.equal(record.servers, 0);
  await assert.rejects(p.storage.put('frozen', 'name', 'mine', { requireServers: true }), (error) => error.code === 'no-servers');
  // The write is still in this node (§6), as any write is first.
  assert.equal((await p.storage.get('frozen', 'name'))?.value, 'mine');
  await leave(p);
});

test('§14.3 a write with neither option does not wait and carries no count', async () => {
  const scope = makeScope();
  const p = await join(scope, 'c');
  await p.link.start();
  await settle();
  const record = await p.storage.put('public', 'note', 'sent on');
  assert.equal(record.servers, undefined);
  await leave(p);
});
