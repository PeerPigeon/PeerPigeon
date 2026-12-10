// Conformance with spec/mesh.md §2.1 and §3.1: a peer id names its key, and a gossip frame is signed
// over exactly the text the spec gives.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';

import { GossipProtocol } from '../dist/index.js';
import { createPeerIdentity } from 'freertc/client';
import { verifyMessage } from 'unsea';

test("§2.1: a peer id is sha256(JSON.stringify(['freertc-peer', 1, publicKey])), 64 lower-case hex", async () => {
  const id = await createPeerIdentity();
  assert.match(id.peerId, /^[0-9a-f]{64}$/);
  assert.equal(id.peerId, createHash('sha256').update(JSON.stringify(['freertc-peer', 1, id.publicKey])).digest('hex'));
});

test("§3.1: a broadcast is signed over ['pp-gossip', 1, id, timestamp, sender, maxHops, data, metadata]", async (t) => {
  const id = await createPeerIdentity();
  const other = 'b'.repeat(64);
  const sent = [];
  const mesh = {
    on() {}, getClientId: () => id.peerId, getPeerIdentity: () => id, getIdentityMode: () => 'required',
    getConnectedPeers: () => [other], getDiscoveredPeers: () => [other], getGlobalPeers: () => [other],
    send: (_peer, raw) => sent.push(raw),
  };
  const gossip = new GossipProtocol(mesh, {});
  t.after(() => gossip.destroy?.());
  gossip.broadcast({ hello: 'mesh' });
  for (let i = 0; i < 50 && !sent.length; i++) await new Promise((r) => setTimeout(r, 20));
  const frames = sent.map((raw) => JSON.parse(typeof raw === 'string' ? raw : new TextDecoder().decode(raw)));
  const find = (v) => (v && typeof v === 'object' ? (v.type === 'gossip' && v.sig ? v : Object.values(v).map(find).find(Boolean)) : null);
  const m = frames.map(find).find(Boolean);
  assert.ok(m, 'a signed gossip frame was sent');
  assert.equal(m.sender, id.peerId);
  const text = JSON.stringify(['pp-gossip', 1, m.id, m.timestamp, m.sender, m.maxHops, m.data ?? null, m.metadata ?? {}]);
  assert.ok(await verifyMessage(text, m.sig, id.publicKey));
  assert.ok(!(await verifyMessage(text.replace('mesh', 'MESH'), m.sig, id.publicKey)), 'a changed message does not verify');
});
