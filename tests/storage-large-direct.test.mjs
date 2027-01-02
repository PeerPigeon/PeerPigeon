// Mesh spec §4.4: a large direct message is never spread over the mesh.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';

import { GossipProtocol, StorageServer } from '../dist/index.js';

const idOf = (name) => createHash('sha256').update(name).digest('hex');
const LARGE = 'x'.repeat(170_000);

/** Peers joined by plain links in one process; counts what crosses them. */
class Net {
  peers = new Map(); queue = []; frames = 0; chars = 0;
  add(id) {
    const handlers = new Map(); const net = this; const links = new Set();
    const mesh = {
      on(event, h) { (handlers.get(event) ?? handlers.set(event, new Set()).get(event)).add(h); }, off() {},
      getClientId: () => id, getConnectedPeers: () => [...links], getDiscoveredPeers: () => net.view(id), getGlobalPeers: () => net.view(id),
      getCecrMembershipConfig: () => ({ leaseMs: 30_000, gossipIntervalMs: 5_000, tombstoneRetentionMs: 120_000, clockSkewMs: 5_000 }), getCecrMembershipRecords: () => [],
      send(to, raw) {
        if (!links.has(to)) throw new Error('not linked');
        const text = String(raw); if (JSON.parse(text).type === 'direct') { net.frames++; net.chars += text.length; }
        net.queue.push([to, id, text]);
      },
    };
    const gossip = new GossipProtocol(mesh); const got = [];
    gossip.on('directMessageReceived', ({ message }) => got.push(message));
    this.peers.set(id, { mesh, links, gossip, got, emit: (e, p) => { for (const h of handlers.get(e) ?? []) h(p); } });
  }
  unknown = new Set();
  view(id) { return [...this.peers.keys()].filter((p) => p !== id && !this.unknown.has(p)); }
  link(a, b) { this.peers.get(a).links.add(b); this.peers.get(b).links.add(a); }
  run() { let n = 0; while (this.queue.length && n++ < 200_000) { const [to, from, text] = this.queue.shift(); this.peers.get(to)?.emit('peer:data', { peerId: from, data: text }); } }
  count(f) { this.queue.length = 0; this.frames = 0; this.chars = 0; f(); this.run(); return this.frames; }
  close() { for (const p of this.peers.values()) p.gossip.destroy(); }
}

/** n peers, a ring and random links up to `degree` each, the same every time for a seed. */
function mesh(n, degree, seed) {
  const net = new Net(); const ids = Array.from({ length: n }, (_, i) => idOf(`${seed}:${i}`)); for (const id of ids) net.add(id);
  ids.forEach((id, i) => net.link(id, ids[(i + 1) % n])); let s = 1;
  const rnd = () => parseInt(createHash('sha256').update(`${seed}r${s++}`).digest('hex').slice(0, 8), 16);
  for (let k = 0; k < n * degree * 4; k++) { const a = ids[rnd() % n], b = ids[rnd() % n]; if (a !== b && net.peers.get(a).links.size < degree && net.peers.get(b).links.size < degree) net.link(a, b); }
  return { net, ids };
}

test('§4.4: a large one for a peer nobody can reach is not passed on, whoever sends it', () => {
  const { net, ids } = mesh(16, 11, 'gone'); const gone = idOf('a server that is off');
  try {
    assert.equal(net.count(() => net.peers.get(ids[0]).gossip.sendDirect(gone, { t: 'bput', d: LARGE })), 0);
    // From a peer with an older version, which still spreads it: its neighbours stop it.
    const before = net.frames; const old = net.peers.get(ids[0]); const frames = net.count(() => {
      for (const to of old.links) old.mesh.send(to, JSON.stringify({ id: 'old-1', type: 'direct', from: ids[0], to: gone, data: { t: 'bput', d: LARGE }, hops: 1, maxHops: 256, timestamp: Date.now(), path: [] }));
    });
    assert.equal(before, 0); assert.equal(frames, old.links.size, 'only what the older one sent itself');
  } finally { net.close(); }
});

test('§4.4: a small one still looks for its peer over every link', () => {
  const { net, ids } = mesh(16, 5, 'small'); net.unknown.add(ids[9]);
  try {
    net.count(() => net.peers.get(ids[0]).gossip.sendDirect(ids[9], { t: 'hello' }));
    assert.equal(net.peers.get(ids[9]).got.length, 1);
  } finally { net.close(); }
});

test('§4.4: a large one reaches a peer that is not a neighbour, on a few single paths', () => {
  let sent = 0, arrived = 0, after = 0, worst = 0;
  for (const seed of ['a', 'b', 'c']) {
    const { net, ids } = mesh(50, 8, seed);
    try {
      for (let i = 0; i < 50; i++) {
        const from = ids[i], to = ids[(i * 7 + 13) % 50]; if (from === to || net.peers.get(from).links.has(to)) continue;
        const got = net.peers.get(to).got; sent++; let n = got.length;
        worst = Math.max(worst, net.count(() => net.peers.get(from).gossip.sendDirect(to, { d: LARGE }))); if (got.length > n) arrived++;
        // Once the other one has sent this one anything, the way there is known (what an answer always has).
        net.count(() => net.peers.get(to).gossip.sendDirect(from, { t: 'ask' })); n = got.length;
        worst = Math.max(worst, net.count(() => net.peers.get(from).gossip.sendDirect(to, { d: LARGE }))); if (got.length > n) after++;
      }
    } finally { net.close(); }
  }
  console.log(`# large, not neighbours: ${arrived} of ${sent} with no word from the other before, ${after} of ${sent} as an answer; at most ${worst} copies`);
  assert.equal(after, sent, 'every answer arrives'); assert.ok(arrived / sent >= 0.92, `${arrived} of ${sent}`); assert.ok(worst <= 40, `${worst} copies`);
});

test('§4.4: after one broadcast from the sender, a large one reaches everyone', async () => {
  const { net, ids } = mesh(50, 8, 'd');
  try {
    const from = net.peers.get(ids[0]); from.gossip.broadcast({ hi: 1 });
    for (let i = 0; i < 30; i++) { net.run(); await new Promise((r) => setTimeout(r, 60)); }
    let arrived = 0, sent = 0, worst = 0;
    for (const to of ids.slice(1)) {
      if (from.links.has(to)) continue;
      const n = net.peers.get(to).got.length; sent++;
      worst = Math.max(worst, net.count(() => from.gossip.sendDirect(to, { d: LARGE }))); if (net.peers.get(to).got.length > n) arrived++;
    }
    console.log(`# large, after one broadcast: ${arrived} of ${sent}; at most ${worst} copies`);
    assert.equal(arrived, sent);
  } finally { net.close(); }
});

test('storage §17.4: a copy for a server that is no longer linked is not sent at all', async () => {
  const sent = []; let links = ['near'];
  const server = Object.assign(Object.create(StorageServer.prototype), { node: { getConnectedPeers: () => links, sendDirect: (to) => { sent.push(to); return 'id'; } } });
  assert.equal(await server.sendInTurn('near', { t: 'bput' }), true);
  links = ['other'];
  assert.equal(await server.sendInTurn('near', { t: 'bput' }), false);
  assert.deepEqual(sent, ['near']);
});
