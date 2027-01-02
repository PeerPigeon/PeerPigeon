// storage.md §17: a server copies its blobs to another one at a time, waiting while the link's send buffer is
// full, and counts a blob as given only once it went out (Dec 27: the Mac mini copying 43 GB to the iMac put
// every blob into the link at once; each refused one retried on its own timer, re-signed each time, kept the
// server at a full core, and was dropped after 15 s while counted as given).
import test from 'node:test';
import assert from 'node:assert/strict';
import { StorageServer, MemoryServerRecordStore, STORAGE_SERVER_ROLE } from '../dist/index.js';

/** Peers linked by channels that send RATE bytes a millisecond, in order, refusing past 1 MiB waiting (as freertc does). */
const RATE = 200; // about 200 KB/s
const MAX_BUFFERED = 1024 * 1024;

function makeScope() {
  const nodes = new Map();
  const channels = new Map();
  const timers = new Set();
  const channel = (from, to) => {
    const k = `${from}>${to}`;
    let ch = channels.get(k);
    if (!ch) {
      ch = { buffered: 0, queue: [], progress: 0 };
      channels.set(k, ch);
      const t = setInterval(() => {
        if (!ch.queue.length) return;
        ch.progress += RATE * 10;
        while (ch.queue.length && ch.progress >= ch.queue[0].size) {
          const { size, copy } = ch.queue.shift();
          ch.progress -= size;
          ch.buffered -= size;
          nodes.get(to)?.emit('message', { kind: 'direct', fromPeerId: from, data: copy });
        }
        if (!ch.queue.length) ch.progress = 0;
      }, 10);
      timers.add(t);
    }
    return ch;
  };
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
        const ch = channel(id, to);
        if (ch.buffered > MAX_BUFFERED) return null;
        const copy = JSON.parse(JSON.stringify(data));
        const size = JSON.stringify(data).length;
        ch.buffered += size;
        ch.queue.push({ size, copy });
        return 'ok';
      },
      sendBytes() { return false; },
      sendBuffered: (to) => (n.links.has(to) ? channel(id, to).buffered : null),
    };
    nodes.set(id, n);
    return n;
  };
  const close = () => { for (const t of timers) clearInterval(t); };
  return { node, close };
}

const hex = (c) => c.repeat(64);
const settle = (ms = 50) => new Promise((r) => setTimeout(r, ms));
const addr = (i) => (i + 1).toString(16).padStart(64, '0');

test('§17 §17.1 a server copies its blobs to another one at a time, paced by the answers, and every one arrives', { timeout: 120_000 }, async () => {
  const scope = makeScope();
  // 48 blobs of 64 KB: about 3 MB, some 16 s on this link, past the 15 s a refused send is retried for.
  const COUNT = 48, SIZE = 64 * 1024;
  const fromStore = new MemoryServerRecordStore();
  for (let i = 0; i < COUNT; i++) await fromStore.putBlob(addr(i), new Uint8Array(SIZE).fill(i));
  const toStore = new MemoryServerRecordStore();
  const fromNode = scope.node(hex('1'), STORAGE_SERVER_ROLE);
  const toNode = scope.node(hex('2'), STORAGE_SERVER_ROLE);
  // Count what the link refused (a full send buffer): every blob at once makes thousands of refused retries.
  let refused = 0;
  // §17.1: blobs sent with a req and not answered yet; never more than one.
  const waiting = new Set();
  let mostWaiting = 0;
  const send = fromNode.sendDirect;
  fromNode.sendDirect = (to, data) => {
    const r = send(to, data);
    if (r === null) refused++;
    else if (data?.t === 'bput') { assert.equal(typeof data.req, 'string', 'a copied blob carries a req'); waiting.add(data.req); mostWaiting = Math.max(mostWaiting, waiting.size); }
    return r;
  };
  const answer = toNode.sendDirect;
  toNode.sendDirect = (to, data) => { if (data?.t === 'back') waiting.delete(data.req); return answer(to, data); };
  const to = new StorageServer(toNode, toStore);
  const from = new StorageServer(fromNode, fromStore);
  try {
    await to.start();
    await from.start();
    fromNode.connectToPeer(toNode.id);
    const t0 = Date.now();
    let have = 0;
    while (Date.now() - t0 < 100_000) {
      have = 0;
      for (let i = 0; i < COUNT; i++) if (await toStore.getBlob(addr(i))) have++;
      if (have === COUNT) break;
      await settle(500);
    }
    assert.equal(have, COUNT, `every blob arrived (${have} of ${COUNT} in ${Date.now() - t0} ms)`);
    assert.ok(refused < 200, `the link refused ${refused} sends (one blob waiting at a time, not every blob)`);
    assert.equal(mostWaiting, 1, `at most one blob waited for an answer at a time (saw ${mostWaiting})`);
    for (let i = 0; i < COUNT; i++) assert.equal((await toStore.getBlob(addr(i)))[0], i % 256, `blob ${i} whole`);
  } finally {
    await from.close(); await to.close(); scope.close();
  }
});

/** Two servers and what goes between them: COUNT blobs each side as given, `from` copying to `to`. */
async function pair(scope, fromStore, toStore, id = hex('2'), { old = false } = {}) {
  const went = { bput: [], bhave: 0 };
  const fromNode = scope.node(hex('1'), STORAGE_SERVER_ROLE), toNode = scope.node(id, STORAGE_SERVER_ROLE);
  const send = fromNode.sendDirect;
  fromNode.sendDirect = (to, data) => {
    if (data?.t === 'bput') went.bput.push(data.addr);
    if (data?.t === 'bhave') { went.bhave++; if (old) return 'ok'; } // a server from before §17.2 makes nothing of it
    return send(to, data);
  };
  const from = new StorageServer(fromNode, fromStore), to = new StorageServer(toNode, toStore);
  await to.start(); await from.start();
  fromNode.connectToPeer(toNode.id);
  return { from, to, fromNode, toNode, went };
}
const has = async (store, n) => { let k = 0; for (let i = 0; i < n; i++) if (await store.getBlob(addr(i))) k++; return k; };
const filled = async (n, skip = () => false) => { const s = new MemoryServerRecordStore(); for (let i = 0; i < n; i++) if (!skip(i)) await s.putBlob(addr(i), new Uint8Array(100).fill(i)); return s; };

test('§17.2 a server that comes back with a new peer ID is sent only the blobs it lacks', { timeout: 60_000 }, async () => {
  const scope = makeScope();
  const N = 2500, fromStore = await filled(N), toStore = await filled(N, (i) => i % 500 === 7);
  const s = await pair(scope, fromStore, toStore);
  try {
    for (let i = 0; i < 200 && await has(toStore, N) < N; i++) await settle(50);
    assert.equal(await has(toStore, N), N, 'what it lacked arrived');
    await settle(500);
    assert.deepEqual(s.went.bput.sort(), [7, 507, 1007, 1507, 2007].map(addr).sort(), 'and nothing else was sent');
    assert.equal(s.went.bhave, 3, 'a thousand at a time');
    // §17.3: nothing changed, so a later look asks nothing and reads nothing.
    let reads = 0; const get = fromStore.getBlob.bind(fromStore); fromStore.getBlob = (a) => { reads++; return get(a); };
    let looked = 0; const placed = s.from.placedBlobs, get2 = placed.get.bind(placed); placed.get = (a) => { looked++; return get2(a); };
    await s.from.rebalance(); await s.from.rebalance();
    assert.deepEqual([s.went.bhave, s.went.bput.length, reads, looked], [3, 5, 0, 0]);
    // A blob that came since is still copied.
    await fromStore.putBlob(addr(N), new Uint8Array(100)); await s.from.rebalance();
    assert.ok(await toStore.getBlob(addr(N)));
    assert.equal(s.went.bput.length, 6);
  } finally { await s.from.close(); await s.to.close(); scope.close(); }
});

test('§17.2 a page that expires there and is kept for good here is sent, and kept for good there', { timeout: 30_000 }, async () => {
  const scope = makeScope();
  const fromStore = await filled(4), toStore = await filled(4);
  const at = Date.now() - 1000;
  await fromStore.leaseBlob(addr(0), at); await toStore.leaseBlob(addr(0), at); // a page on both
  await toStore.leaseBlob(addr(1), at); // a page there, kept for good here
  await fromStore.leaseBlob(addr(2), at); // a page here, kept for good there
  const s = await pair(scope, fromStore, toStore);
  try {
    for (let i = 0; i < 100 && await toStore.blobLease(addr(1)) != null; i++) await settle(50);
    await settle(300);
    assert.deepEqual(s.went.bput, [addr(1)]);
    assert.equal(await toStore.blobLease(addr(1)), null);
    assert.equal(await toStore.blobLease(addr(0)), at, 'its time there is not started again by a copy');
    assert.equal(await toStore.blobLease(addr(2)), null);
  } finally { await s.from.close(); await s.to.close(); scope.close(); }
});

test('§17.2 a server from before it, which never answers the ask, still gets every blob', { timeout: 120_000 }, async () => {
  const scope = makeScope();
  const fromStore = await filled(5), toStore = await filled(0);
  const s = await pair(scope, fromStore, toStore, hex('3'), { old: true });
  try {
    for (let i = 0; i < 1000 && await has(toStore, 5) < 5; i++) { await s.from.rebalance(); await settle(50); }
    assert.equal(await has(toStore, 5), 5);
    assert.equal(s.went.bhave, 6);
  } finally { await s.from.close(); await s.to.close(); scope.close(); }
});

test('§17.2 only another server is told which blobs are here', async () => {
  const scope = makeScope();
  const store = await filled(3), node = scope.node(hex('5'), STORAGE_SERVER_ROLE), person = scope.node(hex('6'));
  const server = new StorageServer(node, store); await server.start();
  const got = []; person.on('message', (m) => got.push(m.data.t)); person.connectToPeer(node.id); await settle();
  person.sendDirect(node.id, { pp: 'pp-ss-v1', t: 'bhave', req: 'r1', addrs: [addr(0)], leased: [] });
  const other = scope.node(hex('7'), STORAGE_SERVER_ROLE); const heard = []; other.on('message', (m) => heard.push(m.data)); other.connectToPeer(node.id); await settle();
  other.sendDirect(node.id, { pp: 'pp-ss-v1', t: 'bhave', req: 'r2', addrs: [addr(0), addr(9)], leased: [] });
  await settle(200);
  assert.ok(!got.includes('bhas'));
  assert.deepEqual(heard.find((m) => m.t === 'bhas'), { pp: 'pp-ss-v1', t: 'bhas', req: 'r2', no: [1] });
  await server.close(); scope.close();
});
