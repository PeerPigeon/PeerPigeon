import assert from 'node:assert/strict';
import test from 'node:test';
import { generateRandomPair, signMessage } from 'unsea';
import { PeerPigeonStorage, StorageServerLink, StorageServer, MemoryServerRecordStore, STORAGE_SERVER_ROLE, WroteBook, wroteRoomOf, wroteSlotOf, wroteTag } from '../dist/index.js';
import { makeScope, serverId, settle, sha } from './wrote-helpers.mjs';

// storage.md §20.10: lists on the mesh, with no storage server. The mesh here passes messages hop by hop: a
// broadcast is flooded once (fromPeer: the neighbour that passed it, sender: who it is from), a direct one is routed.
const classic = (k) => ({ pub: k.pub, priv: k.priv });
function makeMesh() {
  const all = new Map(), asks = new Map();
  const device = (id) => {
    const ls = new Map(), seen = new Set();
    const g = {
      id, links: new Set(),
      on(e, cb) { if (!ls.has(e)) ls.set(e, new Set()); ls.get(e).add(cb); }, off(e, cb) { ls.get(e)?.delete(cb); },
      emit(e, d) { for (const cb of [...(ls.get(e) ?? [])]) cb(d); },
      connectedPeers: () => [...g.links],
      pass(m, from) { for (const to of g.links) if (to !== from && to !== m.sender) queueMicrotask(() => all.get(to)?.hear(m, id)); },
      hear(m, from) { if (seen.has(m.n)) return; seen.add(m.n); g.pass(m, from); g.emit('messageReceived', { message: { data: structuredClone(m.data), sender: m.sender }, local: false, fromPeer: from }); },
      broadcast(data) { const m = { n: Math.random(), sender: id, data: JSON.parse(JSON.stringify(data)) }; seen.add(m.n); g.pass(m); return 'x'; },
      sendDirect(to, data) {
        const from = new Map([[id, null]]), q = [id];
        for (const x of q) for (const y of all.get(x)?.links ?? []) if (!from.has(y)) { from.set(y, x); q.push(y); }
        if (!from.has(to) || to === id) return null;
        asks.set(to, (asks.get(to) ?? 0) + 1);
        const copy = JSON.parse(JSON.stringify(data));
        queueMicrotask(() => all.get(to)?.emit('directMessageReceived', { message: { data: copy, from: id, to } }));
        return 'direct';
      },
      gone() { for (const p of g.links) all.get(p)?.links.delete(id); g.links.clear(); all.delete(id); },
    };
    all.set(id, g);
    return g;
  };
  const link = (a, b) => { a.links.add(b.id); b.links.add(a.id); queueMicrotask(() => { a.emit('peerConnected', { peerId: b.id }); b.emit('peerConnected', { peerId: a.id }); }); };
  return { device, link, asks };
}
const book = new Map();
const person = async () => { const k = await generateRandomPair(); book.set(k.pub, k.qpub); return k; };
async function open(g, keys, extra = {}) {
  const s = new PeerPigeonStorage({ sessionId: 'lobby', userId: g.id, peerId: g.id, fold: false, signingKeys: keys, gossip: g, replicate: ['post/'], qpubOf: (p) => book.get(p), ...extra });
  await s.init();
  return s;
}
const value = async (s, key) => (await s.get('user', key))?.value ?? null;
const until = async (f, ms = 6_000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await f()) return true; await settle(20); } return false; };
const req = { proofs: 'required' };

test('§20.10 §20.7 no server, required: posts, edits and deletes are proven hop by hop; a forged one is refused', async () => {
  const m = makeMesh(), g = ['a', 'b', 'c', 'd'].map(m.device);
  m.link(g[0], g[1]); m.link(g[1], g[2]); m.link(g[2], g[3]);
  const ann = await person(), a = await open(g[0], ann, req), rest = [];
  for (const d of g.slice(1)) rest.push(await open(d, await person(), req));
  await settle();
  await a.put('user', 'post/1', 'hi'); await a.put('user', 'post/2', 'x');
  assert.ok(await until(async () => (await value(rest[2], 'post/1')) === 'hi' && (await value(rest[2], 'post/2')) === 'x'));
  await a.put('user', 'post/1', 'edited'); await a.delete('user', 'post/2');
  for (const s of rest) assert.ok(await until(async () => (await value(s, 'post/1')) === 'edited' && (await value(s, 'post/2')) === null));
  const e = m.device('eve'); m.link(e, g[1]);
  const forger = await open(e, classic(ann)); await settle();
  await forger.put('user', 'post/3', 'forged'); await forger.put('user', 'post/1', 'forged');
  await settle(1_500);
  for (const s of [a, ...rest]) { assert.equal(await value(s, 'post/3'), null); assert.equal(await value(s, 'post/1'), 'edited'); }
  // Precondition: without `required` the forgery is read.
  const lax = m.device('lax'); m.link(lax, e); const l = await open(lax, await person()); await settle();
  await forger.put('user', 'post/4', 'forged');
  assert.ok(await until(async () => (await value(l, 'post/4')) === 'forged'));
  assert.notEqual(await l.proof('user', 'post/4'), 'proven');
});

test('§20.10 asks follow the change\'s way back: the writer is asked by its neighbours, not by everyone', async () => {
  const m = makeMesh(), n = 41, g = Array.from({ length: n }, (_, i) => m.device(`n${i}`));
  for (let i = 1; i < n; i++) m.link(g[i], g[Math.floor((i - 1) / 3)]); // a tree, three below each
  const ann = await person(), a = await open(g[0], ann, req), rest = [];
  for (const d of g.slice(1)) rest.push(await open(d, await person(), req));
  await settle(300);
  m.asks.clear();
  await a.put('user', 'post/1', 'hi');
  assert.ok(await until(async () => (await Promise.all(rest.map((s) => value(s, 'post/1')))).every((v) => v === 'hi'), 12_000));
  const writer = m.asks.get('n0') ?? 0;
  assert.ok(writer >= 1 && writer <= 3 * 4, `the writer got ${writer} messages for ${n - 1} readers`);
});

test('§20.10 peers between that do not have the room open, or are from before this, are passed over', async () => {
  const m = makeMesh(), [a, relay, old, z] = ['a', 'relay', 'old', 'z'].map(m.device);
  m.link(a, relay); m.link(relay, old); m.link(old, z);
  const ann = await person(), sa = await open(a, ann, req), so = await open(old, classic(await person()));
  so['answerWrote'] = async () => {}; // as a version that does not know the message
  const sz = await open(z, await person(), req); await settle();
  await sa.put('user', 'post/1', 'hi');
  assert.ok(await until(async () => (await value(sz, 'post/1')) === 'hi', 8_000));
  assert.equal(await value(so, 'post/1'), 'hi', 'and the old one reads the post as before');
});

test('§20.10 the writer is gone: a newcomer still gets the post proven, from a peer that proved it', async () => {
  const m = makeMesh(), [a, b, z] = ['a', 'b', 'z'].map(m.device);
  m.link(a, b);
  const ann = await person(), sa = await open(a, ann, req), sb = await open(b, await person(), req); await settle();
  await sa.put('user', 'post/1', 'hi');
  assert.ok(await until(async () => (await value(sb, 'post/1')) === 'hi'));
  await sa.close(); a.gone();
  const sz = await open(z, await person(), req); m.link(z, b);
  assert.ok(await until(async () => (await value(sz, 'post/1')) === 'hi'));
  assert.equal(await sz.proof('user', 'post/1'), 'proven');
});

test('§20.10 transition: an app that asks gets a proof over the mesh alone, from two devices of one person too', async () => {
  const m = makeMesh(), [a, a2, b] = ['a', 'a2', 'b'].map(m.device);
  m.link(a, b); m.link(a2, b);
  const ann = await person(), s1 = await open(a, ann), s2 = await open(a2, ann), sb = await open(b, await person()); await settle();
  await s1.put('user', 'post/1', 1); await s2.put('user', 'post/2', 2);
  assert.ok(await until(async () => (await value(sb, 'post/1')) === 1 && (await value(sb, 'post/2')) === 2));
  m.asks.clear(); await settle(200);
  assert.equal(m.asks.size, 0, 'nobody asks for a proof unasked');
  assert.equal(await sb.proof('user', 'post/1'), 'proven');
  assert.ok(await until(async () => (await sb.proof('user', 'post/2')) === 'proven', 9_000));
});

test('§20.10 a peer that gives a forged root, another person\'s, or wrong pages proves nothing, and the writer still does', async () => {
  const m = makeMesh(), [a, liar, z] = ['a', 'liar', 'z'].map(m.device);
  m.link(a, liar); m.link(liar, z);
  const ann = await person(), other = await person(), sa = await open(a, ann, req), sl = await open(liar, other, req), sz = await open(z, await person(), req); await settle();
  const room = await wroteRoomOf(ann.pub, ann.qpub), slot = await wroteSlotOf(room), tag = await wroteTag();
  await sl.put('user', 'post/own', 'mine');
  const theirs = await sl['book']().writer(other).give();
  assert.equal(theirs.length, 1);
  const seq = Date.now() + 1e9, blob = { pp: 'pp-wrote-v1', pub: ann.pub, qpub: ann.qpub, seq, prev: 0, near: 'ab'.repeat(8), root: theirs[0].blob.root };
  blob.qsig = await signMessage(JSON.stringify(['pp-wrote-v1', blob.pub, blob.qpub, blob.seq, blob.prev, blob.near, blob.root]), classic(ann));
  let lies = 0;
  sl['book']().list = () => ({ held: true, give: async () => { lies++; return [{ room, slot, tag, at: seq, blob }, theirs[0], 'junk', null]; } });
  sl['book']().page = async () => { lies++; return new Uint8Array(200); };
  const forger = await open(liar, classic(ann));
  await forger.put('user', 'post/x', 'forged'); await settle(500);
  assert.equal(await value(sz, 'post/x'), null);
  await sa.put('user', 'post/1', 'real');
  assert.ok(await until(async () => (await value(sz, 'post/1')) === 'real', 8_000));
  assert.ok(lies > 0);
});

test('§20.10 §20.3 written away from the servers: proven on the mesh at once, then added to the list there, which loses nothing', async () => {
  const scope = makeScope(), store = new MemoryServerRecordStore(), node = scope.node(serverId(), STORAGE_SERVER_ROLE);
  const server = new StorageServer(node, store); await server.start();
  const m = makeMesh(), [a, b] = ['a', 'b'].map(m.device); m.link(a, b);
  const join = async (s) => { const n = scope.node(serverId()), l = new StorageServerLink(n); await s.attachServers(l); await l.start(); await settle(); return { n, l }; };
  const ann = await person(), sa = await open(a, ann, req), sb = await open(b, await person(), req);
  const la = await join(sa); await join(sb);
  await sa.put('user', 'post/1', 1, { waitForServers: true });
  const room = await wroteRoomOf(ann.pub, ann.qpub), slot = await wroteSlotOf(room);
  const first = await store.get(room, slot); assert.ok(first);
  node.down(); await settle();
  await sa.put('user', 'post/2', 2);
  assert.ok(await until(async () => (await value(sb, 'post/2')) === 2, 12_000), 'with the server gone');
  // A list of a device that was away is not the list: a server refuses it.
  const away = (await WroteBook.of(la.l).writer(ann).give()).find((r) => r.blob.near);
  assert.ok(away);
  node.up(); la.n.connectToPeer(node.id);
  assert.ok(await until(async () => (await store.get(room, slot)).at > first.at, 12_000));
  assert.deepEqual(await la.l.putEach({ ...away, at: away.at }, sha('x')), [{ ok: false, why: 'bad-signature' }]);
  const zs = await open(m.device('z'), await person(), req); await join(zs);
  assert.equal(await WroteBook.of(la.l).writer(ann).size(), 2);
  assert.equal(await value(zs, 'post/1'), 1);
  assert.ok(await until(async () => (await value(zs, 'post/2')) === 2, 8_000));
  await server.close();
});

test('§20.10 the cost: a post on the mesh is the same size, and nobody asks in transition', async () => {
  const sizes = [];
  for (const keys of [(k) => classic(k), (k) => k]) {
    const m = makeMesh(), [a, b] = ['a', 'b'].map(m.device); m.link(a, b);
    let bytes = 0; const real = a.broadcast; a.broadcast = (d) => { bytes += JSON.stringify(d).length; return real(d); };
    const s = await open(a, keys(await person())), r = await open(b, await person()); await settle();
    bytes = 0; m.asks.clear();
    await s.put('user', 'post/1', 'x'.repeat(100));
    assert.ok(await until(async () => await value(r, 'post/1')));
    assert.equal(m.asks.size, 0);
    sizes.push(bytes);
  }
  assert.ok(Math.abs(sizes[0] - sizes[1]) < 30, sizes.join(' '));
});
