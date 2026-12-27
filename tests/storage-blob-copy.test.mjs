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
