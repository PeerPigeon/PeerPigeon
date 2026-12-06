// No peer can speak as another in the mesh: a peer ID is the hash of the peer's key (freertc), and what a
// peer originates (gossip, direct messages, its membership record, capacity and links) is signed by it.
// A neighbour passing a message on cannot change who sent it or what it says.
import assert from 'node:assert/strict';
import test from 'node:test';

import { GossipProtocol, PartialMesh } from '../dist/index.js';
import { createPeerIdentity } from 'freertc/client';
import { signMessage } from 'unsea';

class Network {
  constructor() { this.meshes = new Map(); this.tamper = null; }
  deliver(from, to, raw) {
    let text = typeof raw === 'string' ? raw : new TextDecoder().decode(raw);
    if (this.tamper) text = this.tamper(from, to, text) ?? text;
    this.meshes.get(to)?.emit('peer:data', { peerId: from, data: text });
  }
}

class Mesh {
  constructor(identity, network, mode = 'required') {
    this.identity = identity;
    this.mode = mode;
    this.id = identity.peerId;
    this.network = network;
    this.connected = [];
    this.handlers = new Map();
    network.meshes.set(this.id, this);
  }
  on(event, handler) { (this.handlers.get(event) ?? this.handlers.set(event, new Set()).get(event)).add(handler); }
  emit(event, payload) { for (const handler of this.handlers.get(event) ?? []) handler(payload); }
  getClientId() { return this.id; }
  getPeerIdentity() { return this.identity; }
  getIdentityMode() { return this.mode; }
  getConnectedPeers() { return [...this.connected]; }
  getDiscoveredPeers() { return [...this.network.meshes.keys()].filter((id) => id !== this.id); }
  getGlobalPeers() { return this.getDiscoveredPeers(); }
  send(peerId, data) { this.network.deliver(this.id, peerId, data); }
}

async function line(n, mode = 'required') {
  const network = new Network();
  const identities = await Promise.all(Array.from({ length: n }, () => createPeerIdentity()));
  const meshes = identities.map((identity) => new Mesh(identity, network, mode));
  meshes.forEach((mesh, i) => { mesh.connected = [meshes[i - 1]?.id, meshes[i + 1]?.id].filter(Boolean); });
  const gossip = meshes.map((mesh) => new GossipProtocol(mesh, {}));
  const got = meshes.map(() => []);
  const direct = meshes.map(() => []);
  gossip.forEach((g, i) => {
    g.on('messageReceived', ({ message, local }) => { if (!local) got[i].push(message); });
    g.on('directMessageReceived', ({ message }) => direct[i].push(message));
  });
  return { network, identities, meshes, gossip, got, direct };
}

test('a broadcast reaches every peer signed, and a neighbour cannot change it or its sender', async () => {
  const { network, identities, gossip, got } = await line(3);
  try {
    gossip[0].broadcast({ text: 'real' });
    assert.deepEqual(got[2].map((m) => m.data.text), ['real']);
    assert.equal(got[2][0].sender, identities[0].peerId);

    // The middle peer rewrites what it passes on: the far end takes none of it.
    network.tamper = (from, to, text) => {
      if (from !== identities[1].peerId) return null;
      const m = JSON.parse(text);
      if (m.type !== 'gossip') return null;
      return JSON.stringify({ ...m, data: { text: 'changed' } });
    };
    gossip[0].broadcast({ text: 'second' });
    assert.equal(got[2].some((m) => m.data.text === 'changed' || m.data.text === 'second'), false);
    assert.equal(gossip[2].getForgedMessageCount(), 1);

    // Or makes up a broadcast from the first peer, unsigned or with its own key.
    network.tamper = null;
    const forged = { id: 'forged-1', timestamp: Date.now(), hops: 1, maxHops: 8, sender: identities[0].peerId, data: { text: 'fake' }, metadata: {}, type: 'gossip' };
    network.deliver(identities[1].peerId, identities[2].peerId, JSON.stringify(forged));
    network.deliver(identities[1].peerId, identities[2].peerId, JSON.stringify({ ...forged, id: 'forged-2', senderKey: identities[1].publicKey, sig: 'x' }));
    assert.equal(got[2].some((m) => m.data.text === 'fake'), false);
  } finally {
    gossip.forEach((g) => g.destroy());
  }
});

test('a direct message is taken only from the peer that signed it', async () => {
  const { network, identities, gossip, direct } = await line(3);
  try {
    gossip[0].sendDirect(identities[2].peerId, { text: 'to you' });
    assert.deepEqual(direct[2].map((m) => m.data.text), ['to you']);

    // The middle peer sends one "from" the first.
    const forged = { id: 'd-forged', type: 'direct', from: identities[0].peerId, to: identities[2].peerId, data: { text: 'fake' }, hops: 1, maxHops: 8, timestamp: Date.now() };
    network.deliver(identities[1].peerId, identities[2].peerId, JSON.stringify(forged));
    // Or changes a real one on the way.
    network.tamper = (from, to, text) => {
      const m = JSON.parse(text);
      return from === identities[1].peerId && m.type === 'direct' ? JSON.stringify({ ...m, data: { text: 'changed' } }) : null;
    };
    gossip[0].sendDirect(identities[2].peerId, { text: 'again' });
    assert.deepEqual(direct[2].map((m) => m.data.text), ['to you']);
  } finally {
    gossip.forEach((g) => g.destroy());
  }
});

test('membership: a peer cannot say another peer is alive or has left, or give its capacity or links', async () => {
  const mesh = new PartialMesh({ autoConnect: false, identityMode: 'required' });
  const me = await createPeerIdentity();
  const alice = await createPeerIdentity();
  const mallory = await createPeerIdentity();
  mesh.clientId = me.peerId;
  mesh.peerIdentity = me;
  try {
    const now = Date.now();
    // A wire record for `identity`, signed by `sign` (itself, unless a test says otherwise).
    const recordOf = async (identity, state, sign = identity) => {
      const r = [1, 1, state, now, state === 'alive' ? now + 30_000 : null];
      const text = JSON.stringify(['pp-member', 1, identity.peerId, r[0], r[1], r[2], r[3], r[4]]);
      return [...r, sign.publicKey, await signMessage(text, sign.privateKey)];
    };
    // Mallory lists Alice as alive with a record it signed itself, and with no record at all.
    mesh.mergeMembership([alice.peerId], [], {}, {}, mallory.peerId, { [alice.peerId]: await recordOf(alice, 'alive', mallory) });
    assert.equal(mesh.globalPeers.has(alice.peerId), false, 'no one but Alice says Alice is here');

    // Alice's own record is taken, passed on by anyone.
    mesh.mergeMembership([], [], {}, {}, mallory.peerId, { [alice.peerId]: await recordOf(alice, 'alive') });
    assert.equal(mesh.globalPeers.has(alice.peerId), true);

    // Mallory says Alice left, or that Alice has room for 99 links: not taken.
    const leftRecord = await recordOf(alice, 'left', mallory);
    leftRecord[1] = 2;
    mesh.mergeMembership([], [], { [alice.peerId]: [99, 0, now + 5, 'bad'] }, {}, mallory.peerId, { [alice.peerId]: leftRecord });
    assert.equal(mesh.globalPeers.has(alice.peerId), true, 'still here');
    assert.notEqual(mesh.peerCapacityById.get(alice.peerId)?.maxPeers, 99);
  } finally {
    mesh.destroy?.();
  }
});

test('transition: an older peer\'s unsigned messages are taken; a peer that has signed is never spoken for unsigned', async () => {
  const { network, identities, gossip, got, direct } = await line(3, 'transition');
  try {
    // An older peer (no signature) broadcasts: taken, as before.
    const older = { id: 'older-1', timestamp: Date.now(), hops: 1, maxHops: 8, sender: identities[1].peerId, data: { text: 'old' }, metadata: {}, type: 'gossip' };
    network.deliver(identities[1].peerId, identities[2].peerId, JSON.stringify(older));
    assert.ok(got[2].some((m) => m.data.text === 'old'));

    // The first peer signs a broadcast; afterwards an unsigned one "from" it is refused.
    gossip[0].broadcast({ text: 'signed' });
    assert.ok(got[2].some((m) => m.data.text === 'signed'));
    network.deliver(identities[1].peerId, identities[2].peerId, JSON.stringify({ ...older, id: 'forged', sender: identities[0].peerId, data: { text: 'fake' } }));
    assert.equal(got[2].some((m) => m.data.text === 'fake'), false);
    // A bad signature is refused in transition too.
    network.deliver(identities[1].peerId, identities[2].peerId, JSON.stringify({ ...older, id: 'bad-sig', senderKey: identities[1].publicKey, sig: 'x', data: { text: 'bad' } }));
    assert.equal(got[2].some((m) => m.data.text === 'bad'), false);

    gossip[0].sendDirect(identities[2].peerId, { text: 'direct' });
    network.deliver(identities[1].peerId, identities[2].peerId, JSON.stringify({ id: 'd-forged', type: 'direct', from: identities[0].peerId, to: identities[2].peerId, data: { text: 'fake' }, hops: 1, maxHops: 8, timestamp: Date.now() }));
    assert.deepEqual(direct[2].map((m) => m.data.text), ['direct']);
  } finally {
    gossip.forEach((g) => g.destroy());
  }
});
