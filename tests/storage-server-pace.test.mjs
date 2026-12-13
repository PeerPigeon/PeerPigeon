// storage.md §15.4, §15.5: a server puts a long listing into a slow link a part at a time, so its other
// answers to that peer don't wait behind it, and a node keeps waiting for a listing while its parts arrive.
import test from 'node:test';
import assert from 'node:assert/strict';
import { StorageServer, StorageServerLink, MemoryServerRecordStore, STORAGE_SERVER_ROLE } from '../dist/index.js';

/** Peers linked by channels that send RATE bytes a millisecond, in order, refusing past 1 MiB waiting (as freertc does). */
const RATE = 100; // about 100 KB/s: a slow phone link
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
const ROOM = 'a'.repeat(64);
const slot = (i) => i.toString(16).padStart(64, '0');

/** A server holding `count` records of about 1 KB in ROOM, and a node linked to it. */
async function setup(count) {
  const scope = makeScope();
  const store = new MemoryServerRecordStore();
  const now = Date.now();
  for (let i = 0; i < count; i++) {
    await store.put({ room: ROOM, slot: slot(i), tag: 'b'.repeat(16), at: now, blob: 'x'.repeat(1000), wh: 'c'.repeat(64), seen: now });
  }
  const server = new StorageServer(scope.node(hex('1'), STORAGE_SERVER_ROLE), store);
  await server.start();
  const link = new StorageServerLink(scope.node(hex('a')));
  await link.start();
  link.keep(ROOM);
  for (let i = 0; i < 100 && !link.serversFor(ROOM).length; i++) await settle(50);
  return { scope, server, link };
}

test('§15.4 an answer to another ask does not wait behind a long listing on a slow link', { timeout: 60_000 }, async () => {
  // 600 records of 1 KB: about 7 parts, 6 s on this link.
  const { scope, server, link } = await setup(600);
  try {
    const t0 = Date.now();
    const listing = link.list(ROOM);
    await settle(50);
    const got = await link.get(ROOM, slot(7));
    const gotMs = Date.now() - t0;
    assert.equal(got?.slot, slot(7), 'the get is answered');
    // Behind at most about one part and the 64 KiB low-water mark (≈ 160 KB, 1.6 s here), not the whole listing (6 s).
    assert.ok(gotMs < 2_500, `answered in ${gotMs} ms`);
    const recs = await listing;
    assert.equal(recs.length, 600, 'the listing still arrives whole');
  } finally {
    server.stop?.(); scope.close();
  }
});

test('§15.5 a node keeps waiting for a listing while its parts keep arriving', { timeout: 60_000 }, async () => {
  // About 6 s of parts, past the 4 s wait for one answer.
  const { scope, server, link } = await setup(600);
  try {
    const t0 = Date.now();
    const recs = await link.list(ROOM);
    assert.ok(Date.now() - t0 > 4_000, 'the listing took longer than one wait');
    assert.equal(recs.length, 600, 'and was not given up on');
  } finally {
    server.stop?.(); scope.close();
  }
});
