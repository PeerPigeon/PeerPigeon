import assert from 'node:assert/strict';
import test from 'node:test';
import { generateRandomPair, signMessage } from 'unsea';
import { PeerPigeonStorage, StorageServerLink, StorageServer, MemoryServerRecordStore, STORAGE_SERVER_ROLE, WroteBook, wroteRootOf, wroteRoomOf, wroteSlotOf, wroteTag, ownedRoomOf } from '../dist/index.js';
import { makeScope, serverId, settle, sha } from './wrote-helpers.mjs';

// storage.md §20. The attacker here has what a quantum computer would give them: every victim's P-256
// private key (`classic`), the room's name, and their own servers and post-quantum keys.

const pair = () => generateRandomPair();
const classic = (k) => ({ pub: k.pub, priv: k.priv });

async function world(servers = 3, proofs = 'required') {
  const scope = makeScope();
  const kept = [];
  const addServer = async () => {
    const store = new MemoryServerRecordStore();
    const node = scope.node(serverId(), STORAGE_SERVER_ROLE);
    const server = new StorageServer(node, store, { proofs });
    await server.start();
    const s = { store, node, server };
    kept.push(s);
    return s;
  };
  for (let i = 0; i < servers; i++) await addServer();
  const book = new Map();
  const open = async (sessionId, signingKeys, extra = {}) => {
    const st = new PeerPigeonStorage({ sessionId, userId: serverId(), peerId: serverId(), fold: false, signingKeys, qpubOf: (pub) => book.get(pub), ...extra });
    await st.init();
    const node = scope.node(serverId());
    const link = new StorageServerLink(node);
    await st.attachServers(link); await link.start(); await settle();
    return { st, link, node };
  };
  const person = async () => { const k = await pair(); book.set(k.pub, k.qpub); return k; };
  const list = (peer, k) => WroteBook.of(peer.link).writer(k);
  const all = (room) => Promise.all(kept.map((s) => s.store.list(room)));
  const close = async () => { for (const s of kept) await s.server.close(); };
  return { scope, kept, addServer, book, open, person, list, all, close };
}
const wrote = async (w, peer, k) => { assert.equal(await w.list(peer, k).flush(), true); };
const bytesOf = (rows) => rows.flat().reduce((n, r) => n + JSON.stringify(r).length, 0);

test('§20.1 §20.6 what a person wrote in several rooms is proven, from one list; an edit is, the version before it is not', async () => {
  const w = await world(), ann = await w.person(), eve = await w.open('lobby', await pair());
  const a = await w.open('lobby', ann), acc = await w.open('account', ann, { owner: ann.pub });
  await a.st.put('user', 'post/1', 'hello', { waitForServers: true });
  await a.st.put('public', 'note', 'n', { waitForServers: true });
  await acc.st.put('public', 'name', 'Ann', { waitForServers: true });
  await wrote(w, a, ann); await wrote(w, acc, ann);
  const accountReader = await w.open('account', null, { owner: ann.pub });
  assert.equal(await eve.st.proof('user', 'post/1'), 'proven');
  assert.equal(await eve.st.proof('public', 'note'), 'proven');
  assert.equal(await accountReader.st.proof('public', 'name'), 'proven');
  const roots = (await w.all(await wroteRoomOf(ann.pub, ann.qpub))).flat();
  assert.equal(new Set(roots.map((r) => r.slot)).size, 1, 'one root, whatever number of rooms');
  await a.st.put('user', 'post/1', 'edited', { waitForServers: true });
  await wrote(w, a, ann);
  await WroteBook.of(eve.link).reader(ann.pub, ann.qpub).refresh();
  assert.equal((await eve.st.get('user', 'post/1')).value, 'hello');
  assert.equal(await eve.st.proof('user', 'post/1'), 'unproven', 'eve still holds the version before the edit');
  await eve.st.fetch('user', 'post/1');
  assert.equal(await eve.st.proof('user', 'post/1'), 'proven');
  await w.close();
});

test('§0.1 §20.6 a record forged with the writer\'s P-256 key is not proven, nor is one whose list the forger made', async () => {
  // Servers in transition: strict ones refuse the forger's list (§20.11), and readers must not need that.
  const w = await world(3, 'transition'), ann = await w.person();
  const a = await w.open('lobby', ann);
  await a.st.put('user', 'post/1', 'mine', { waitForServers: true });
  await wrote(w, a, ann);
  const forger = await w.open('lobby', classic(ann));
  await forger.st.put('user', 'post/2', 'forged', { waitForServers: true });
  // The forger also makes a list, with Ann's P-256 key and post-quantum keys of their own.
  const own = await pair(), mixed = { ...classic(ann), qpub: own.qpub, qpriv: own.qpriv };
  const forger2 = await w.open('lobby', mixed);
  await forger2.st.put('user', 'post/3', 'forged too', { waitForServers: true });
  await wrote(w, forger2, mixed);
  const r = await w.open('lobby', await pair());
  assert.equal(await r.st.proof('user', 'post/1'), 'proven');
  assert.equal((await r.st.get('user', 'post/2')).value, 'forged', 'precondition: P-256 alone lets it in');
  await new Promise((x) => setTimeout(x, 5)); await a.st.put('user', 'post/4', 'later', { waitForServers: true }); await wrote(w, a, ann);
  assert.equal(await r.st.proof('user', 'post/2'), 'unproven');
  assert.equal(await r.st.proof('user', 'post/3'), 'unproven');
  await w.close();
});

test('§20.2 §20.4 a server takes a root only when both signatures, both places and its time hold, and gives its slot to nobody else', async () => {
  const w = await world(1), ann = await w.person();
  const a = await w.open('lobby', ann);
  const room = await wroteRoomOf(ann.pub, ann.qpub), slot = await wroteSlotOf(room), tag = await wroteTag();
  // Someone sits in the slot first, with a token of their own.
  const squat = { room, slot, tag: 'a'.repeat(16), at: Date.now() + 1e9, blob: 'squat' };
  assert.deepEqual(await a.link.putEach(squat, sha('x')), [{ ok: true }], 'precondition: a server cannot tell yet');
  await a.st.put('user', 'post/1', 'mine', { waitForServers: true });
  await wrote(w, a, ann);
  const [kept] = await w.kept[0].store.list(room);
  assert.ok(await wroteRootOf(kept), 'the real root took the slot back');
  const bad = async (change, why) => {
    const blob = { ...kept.blob, seq: kept.at + 10, prev: kept.at, ...change.blob };
    const text = JSON.stringify(['pp-wrote-v1', blob.pub, blob.qpub, blob.seq, blob.prev, blob.near, blob.root]);
    blob.qsig = await signMessage(text, change.keys ?? classic(ann));
    const [ack] = await a.link.putEach({ room, slot, tag, at: blob.seq, ...change.rec, blob }, sha('x'));
    assert.deepEqual(ack, { ok: false, why }, JSON.stringify(Object.keys(change)));
  };
  await bad({}, 'bad-signature'); // P-256 alone
  await bad({ keys: { ...classic(ann), qpub: (await pair()).qpub, qpriv: (await pair()).qpriv } }, 'bad-signature');
  await bad({ keys: ann, rec: { at: kept.at + 99 } }, 'bad-signature');
  await bad({ keys: ann, rec: { tag: 'b'.repeat(16) } }, 'bad-signature'); // over a root, as something else
  await bad({ keys: ann, blob: { prev: 0 } }, 'behind');
  await bad({ keys: ann, blob: { prev: 0, near: 'ab'.repeat(8) } }, 'bad-signature'); // a device's own (§20.10)
  assert.deepEqual(await w.kept[0].store.get(room, slot), kept);
  // A server from before this revision checks nothing: a reader does.
  await w.kept[0].store.put({ ...kept, at: kept.at + 1e9, blob: { ...kept.blob, seq: kept.at + 1e9 } });
  const r = await w.open('lobby', await pair());
  assert.notEqual(await r.st.proof('user', 'post/1'), 'proven');
  await w.close();
});

test('§20.3 with no server a writer writes no list, keeps the entries on the device, and adds them once linked', async () => {
  const w = await world(1), ann = await w.person();
  const a = await w.open('lobby', ann);
  await a.st.put('user', 'post/1', 'one', { waitForServers: true });
  await wrote(w, a, ann);
  await a.st.put('user', 'post/0', 'zero', { waitForServers: true }); await wrote(w, a, ann);
  const { node } = w.kept[0];
  node.down(); await settle();
  await a.st.put('user', 'post/2', 'two'); await settle();
  assert.equal(await w.list(a, ann).flush(), false);
  const waiting = await a.st['requireDriver']().listBySpace('__unlisted');
  assert.ok(waiting.length >= 1);
  node.up(); a.node.connectToPeer(node.id); await settle(400);
  await wrote(w, a, ann);
  assert.equal(await w.list(a, ann).size(), 3, 'the entries from before are still there');
  assert.equal((await a.st['requireDriver']().listBySpace('__unlisted')).length, 0, 'and none waits any more');
  await w.close();
});

test('§20.3 a new device does not start a list over the real one while a server gives no answer', async () => {
  const w = await world(3), ann = await w.person();
  const a = await w.open('lobby', ann);
  await a.st.put('user', 'post/1', 'one', { waitForServers: true });
  await wrote(w, a, ann);
  const room = await wroteRoomOf(ann.pub, ann.qpub);
  await w.kept[0].store.remove(room, [await wroteSlotOf(room)], 0); // one server has not been given it yet
  // From before it opens: a node reads its person's list as soon as it links.
  const real = StorageServerLink.prototype.getEach;
  StorageServerLink.prototype.getEach = async function (...x) { const r = await real.apply(this, x); return { asked: r.asked, answers: r.answers.filter((v) => v === null) }; };
  let b;
  try {
    b = await w.open('lobby', ann);
    assert.equal(await w.list(b, ann).add([{ k: 'k', v: 'v', at: 1 }]), false);
  } finally { StorageServerLink.prototype.getEach = real; }
  assert.equal(await w.list(b, ann).flush(), true);
  assert.equal(await w.list(b, ann).size(), 2);
  await w.close();
});

test('§20.3 two devices of one person writing at once lose nothing', async () => {
  const w = await world(3), ann = await w.person();
  const a = await w.open('lobby', ann), b = await w.open('lobby', ann);
  for (let i = 0; i < 8; i++) await Promise.all([a, b].map((d, j) => d.st.put('user', `post/${j}/${i}`, i, { waitForServers: true })));
  for (let i = 0; i < 3; i++) { await Promise.all([w.list(a, ann).flush(), w.list(b, ann).flush()]); await settle(); }
  const r = await w.open('lobby', await pair());
  for (let j = 0; j < 2; j++) for (let i = 0; i < 8; i++) assert.equal(await r.st.proof('user', `post/${j}/${i}`), 'proven', `${j}/${i}`);
  await w.close();
});

test('§20.5 a server that holds a root renews its pages, so a person who is away keeps their list', async () => {
  const w = await world(3), ann = await w.person();
  const a = await w.open('lobby', ann);
  for (let i = 0; i < 120; i++) void a.st.put('public', `n/${i}`, i);
  await settle(300); await wrote(w, a, ann); await wrote(w, a, ann);
  assert.equal(await w.list(a, ann).size(), 120);
  a.node.down();
  const old = Date.now() - 30 * 86_400_000;
  for (const s of w.kept) for (const x of await s.store.blobs()) if (await s.store.blobLease(x) !== null) await s.store.leaseBlob(x, old);
  assert.equal(await w.kept[0].server.renewLists(), 1); await settle(200);
  for (const s of w.kept) await s.server.dropOldPages();
  const r = await w.open('lobby', await pair());
  for (const i of [0, 60, 119]) assert.equal(await r.st.proof('public', `n/${i}`), 'proven');
  await w.close();
});

test('§20.6 no qpub, no list, a list held back or an unknown kind of root: unknown, never proven', async () => {
  const w = await world(), ann = await w.person(), stranger = await pair(), old = await pair();
  const a = await w.open('lobby', ann), s = await w.open('lobby', stranger), o = await w.open('lobby', classic(old));
  w.book.set(old.pub, old.qpub);
  await a.st.put('user', 'a', 1, { waitForServers: true }); await wrote(w, a, ann);
  await s.st.put('user', 's', 1, { waitForServers: true }); await wrote(w, s, stranger);
  await o.st.put('user', 'o', 1, { waitForServers: true });
  const r = await w.open('lobby', await pair());
  assert.equal(await r.st.proof('user', 's'), 'unknown');
  assert.equal(await r.st.proof('user', 'o'), 'unknown');
  const room = await wroteRoomOf(ann.pub, ann.qpub), slot = await wroteSlotOf(room);
  for (const k of w.kept) { const rec = await k.store.get(room, slot); await k.store.put({ ...rec, blob: { ...rec.blob, pp: 'pp-wrote-v9' } }); }
  assert.equal(await r.st.proof('user', 'a'), 'unknown');
  await w.close();
});

test('§20.6 one server answering with a forgery, or an old root, hides nothing; a reader does not go back', async () => {
  const w = await world(3), ann = await w.person();
  const a = await w.open('lobby', ann);
  await a.st.put('user', 'a', 1, { waitForServers: true }); await wrote(w, a, ann);
  const room = await wroteRoomOf(ann.pub, ann.qpub), slot = await wroteSlotOf(room);
  const first = await w.kept[0].store.get(room, slot);
  await settle(5);
  await a.st.put('user', 'b', 1, { waitForServers: true }); await wrote(w, a, ann); await wrote(w, a, ann);
  await settle(200); // the third server's copy too
  const newest = await w.kept[0].store.get(room, slot);
  let r;
  // One bad answer at a time: a reader goes by the first two of three servers.
  for (const [i, bad] of [[0, { ...first, at: Date.now() + 1e9 }], [1, first]]) {
    await w.kept[0].store.put(newest); await w.kept[i].store.put(bad);
    r = await w.open('lobby', await pair());
    assert.equal(await r.st.proof('user', 'b'), 'proven');
  }
  for (const k of w.kept) await k.store.put(first);
  const reader = WroteBook.of(r.link).reader(ann.pub, ann.qpub), seq = reader.seq;
  await reader.refresh();
  assert.equal(reader.seq, seq);
  assert.ok(seq > first.at);
  await w.close();
});

test('§20.7 required: an account takes nothing a forged P-256 key wrote, by read, listing or push; the owner writes, edits and deletes', async () => {
  const w = await world(), ann = await w.person(), req = { owner: ann.pub, proofs: 'required' };
  const a = await w.open('account', ann, req), dev2 = await w.open('account', ann, { ...req, replicate: ['p/'] });
  await a.st.put('public', 'p/name', 'Ann', { waitForServers: true });
  await a.st.put('public', 'p/gone', 'x', { waitForServers: true });
  await settle(200);
  assert.equal((await dev2.st.get('public', 'p/name')).value, 'Ann');
  const forger = await w.open('account', classic(ann), { owner: ann.pub });
  await forger.st.put('public', 'p/new', 'forged', { waitForServers: true });
  await forger.st.put('public', 'p/name', 'forged', { waitForServers: true });
  await forger.st.delete('public', 'p/gone');
  await settle(300);
  const reader = await w.open('account', null, req);
  for (const d of [reader, dev2]) {
    assert.equal(await d.st.get('public', 'p/new'), null);
    assert.equal((await d.st.get('public', 'p/name')).value, 'Ann');
    assert.equal((await d.st.get('public', 'p/gone')).value, 'x');
    assert.deepEqual((await d.st.list('public')).map((r) => r.key).sort(), ['p/gone', 'p/name']);
  }
  await a.st.put('public', 'p/name', 'Ann B', { waitForServers: true });
  await a.st.delete('public', 'p/gone');
  await settle(300);
  for (let i = 0; i < 40 && ((await dev2.st.get('public', 'p/name'))?.value !== 'Ann B' || await dev2.st.get('public', 'p/gone')); i++) await settle(100);
  assert.equal((await dev2.st.get('public', 'p/name')).value, 'Ann B');
  assert.equal(await dev2.st.get('public', 'p/gone'), null);
  await w.close();
});

test('§20.7 required in a shared room: a person\'s forged post is refused, everyone\'s real ones are read', async () => {
  const w = await world(), ann = await w.person(), bob = await w.person(), req = { proofs: 'required' };
  const a = await w.open('lobby', ann, req), b = await w.open('lobby', bob, req);
  await a.st.put('user', 'post/a', 'a', { waitForServers: true });
  await b.st.put('public', 'post/b', 'b', { waitForServers: true });
  const forger = await w.open('lobby', classic(ann));
  await forger.st.put('user', 'post/x', 'forged', { waitForServers: true });
  const r = await w.open('lobby', await w.person(), req);
  assert.equal((await r.st.get('user', 'post/a')).value, 'a');
  assert.equal((await r.st.get('public', 'post/b')).value, 'b');
  assert.equal(await r.st.get('user', 'post/x'), null);
  assert.deepEqual((await r.st.list('user')).map((x) => x.key), ['post/a']);
  await w.close();
});

test('§20.7 transition: a writer without a list and one with one read each other, and nothing is refused', async () => {
  const w = await world(3, 'transition'), ann = await w.person(), old = classic(await pair());
  const a = await w.open('lobby', ann), o = await w.open('lobby', old);
  await a.st.put('user', 'a', 1, { waitForServers: true });
  await o.st.put('user', 'o', 2, { waitForServers: true });
  assert.equal((await o.st.get('user', 'a')).value, 1);
  assert.equal((await a.st.get('user', 'o')).value, 2);
  // The same account on an app from before lists still edits what the new one wrote.
  const annOld = await w.open('lobby', classic(ann));
  await annOld.st.put('user', 'a', 3, { waitForServers: true });
  assert.equal((await o.st.fetch('user', 'a')).value, 3);
  await w.close();
});

test('§20.8 a server does not let a forged record replace one its writer\'s list proves, given by a peer or a server', async () => {
  const w = await world(3), ann = await w.person(), req = { owner: ann.pub, proofs: 'required' };
  const a = await w.open('account', ann, req);
  assert.equal((await a.st.put('public', 'name', 'Ann', { waitForServers: true })).servers ?? 3, 3);
  const room = await ownedRoomOf(ann.pub);
  const before = (await w.all(room)).map((r) => JSON.stringify(r.map(({ seen, ...x }) => x)));
  assert.ok(before.every((x) => JSON.parse(x).length === 1));
  const forger = await w.open('account', classic(ann), { owner: ann.pub });
  await forger.st.put('public', 'name', 'forged', { waitForServers: true });
  // With the real list's name on it, too.
  const put = forger.link.put.bind(forger.link), wl = await wroteRoomOf(ann.pub, ann.qpub);
  let sent; forger.link.put = (rec, write) => put(sent = { ...rec, wl }, write);
  await forger.st.put('public', 'name', 'forged again', { waitForServers: true });
  // And from a server of the forger's.
  const evil = w.scope.node(serverId(), STORAGE_SERVER_ROLE);
  for (const s of w.kept) { evil.connectToPeer(s.node.id); await settle(20); evil.sendDirect(s.node.id, { pp: 'pp-ss-v1', t: 'sync', recs: [{ ...sent, wh: JSON.parse(before[0])[0].wh }] }); }
  await settle(300);
  assert.deepEqual((await w.all(room)).map((r) => JSON.stringify(r.map(({ seen, ...x }) => x))), before);
  await a.st.put('public', 'name', 'Ann B', { waitForServers: true });
  await settle(200);
  // The forger's server is one of the closest three to some rooms: every honest server still among them has the edit.
  const closest = a.link.serversFor(room);
  const honest = w.kept.filter((k) => closest.includes(k.node.id));
  assert.ok(honest.length >= 2);
  for (const k of honest) assert.ok((await k.store.list(room))[0].at > JSON.parse(before[0])[0].at, 'its owner still replaces it');
  assert.equal((await (await w.open('account', null, req)).st.get('public', 'name')).value, 'Ann B');
  await w.close();
});

test('§20.9 a room is the same size with lists as without, and joining it downloads the same', async () => {
  const size = async (hybrid) => {
    const w = await world(1), people = [];
    for (let i = 0; i < 20; i++) { const k = await w.person(); const p = await w.open('lobby', hybrid ? k : classic(k)); await p.st.put('user', `post/${i}`, 'x'.repeat(50), { waitForServers: true }); if (hybrid) await wrote(w, p, k); people.push(p); }
    const room = sha('peerpigeon:storage-servers:v1:lobby::room');
    const j = await w.open('lobby', classic(await pair())); const at = j.node.got;
    assert.equal((await j.st.list('user')).length, 20);
    // (Servers keep 64 characters more for each record, the name of its writer's list: §20.8. Nobody downloads them.)
    const out = { room: bytesOf((await w.all(room)).map((l) => l.map(({ wl, ...r }) => r))), joined: j.node.got - at };
    await w.close();
    return out;
  };
  const without = await size(false), withLists = await size(true);
  assert.ok(without.room > 5000);
  for (const k of ['room', 'joined']) assert.ok(Math.abs(withLists[k] - without[k]) < without[k] * 0.01, `${k}: ${without[k]} then ${withLists[k]}`);
});

test('§20.8 a list check that takes a while does not let an older record in over a newer one', async () => {
  const w = await world(1), ann = await w.person();
  const a = await w.open('account', ann, { owner: ann.pub, proofs: 'required' });
  const { server, store } = w.kept[0], real = server['unproven'].bind(server);
  let first = true;
  server['unproven'] = async (...x) => { if (first) { first = false; await settle(300); } return real(...x); };
  void a.st.put('public', 'n', 1, { waitForServers: true });
  await settle(120);
  await a.st.put('public', 'n', 2, { waitForServers: true });
  await settle(500);
  const [rec] = await store.list(await ownedRoomOf(ann.pub));
  assert.equal(rec.at, (await a.st.get('public', 'n')).updatedAt);
  await w.close();
});

test('§20.8 a silent server holds up neither the writer nor the servers', async () => {
  const w = await world(2), ann = await w.person();
  const a = await w.open('account', ann, { owner: ann.pub, proofs: 'required' });
  await a.st.put('public', 'n', 1, { waitForServers: true });
  const mute = w.scope.node(serverId(), STORAGE_SERVER_ROLE);
  for (const s of w.kept) mute.connectToPeer(s.node.id);
  mute.connectToPeer(a.node.id); await settle();
  const t = Date.now();
  void a.st.put('public', 'n', 2, { waitForServers: true });
  const room = await ownedRoomOf(ann.pub);
  const has = async () => (await w.all(room)).some((recs) => recs[0].at > t - 1 && recs[0].at >= t);
  while (!(await has()) && Date.now() - t < 9_000) await settle(20);
  assert.ok(Date.now() - t < 5_000, `${Date.now() - t} ms`);
  await w.close();
});

test('§20.7 §20.8 going back: a server in transition lets apps without lists write over what was saved in required', async () => {
  const w = await world(0), ann = await w.person(), store = new MemoryServerRecordStore(), node = w.scope.node(serverId(), STORAGE_SERVER_ROLE);
  const server = new StorageServer(node, store); await server.start();
  const a = await w.open('account', ann, { owner: ann.pub, proofs: 'required' });
  await a.st.put('public', 'n', 'required', { waitForServers: true });
  const room = await ownedRoomOf(ann.pub);
  assert.equal((await store.list(room))[0].wl, await wroteRoomOf(ann.pub, ann.qpub), 'precondition: saved with its list named');
  const back = await w.open('account', classic(ann), { owner: ann.pub });
  await back.st.put('public', 'n', 'back', { waitForServers: true });
  const r = await w.open('account', null, { owner: ann.pub });
  assert.equal((await r.st.get('public', 'n')).value, 'back');
  await server.close();
});
