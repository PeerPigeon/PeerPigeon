import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { generateRandomPair, signMessage } from 'unsea';
import { PeerPigeonStorage, StorageServerLink, StorageServer, MemoryServerRecordStore, STORAGE_SERVER_ROLE, WroteBook, ownedRoomOf } from '../dist/index.js';
import { makeScope, serverId, settle } from './wrote-helpers.mjs';

// storage.md §9.4, §20.11, §20.12, §20.13. As in storage-wrote.test.mjs, the attacker has every victim's P-256 private
// key, the room's name, and post-quantum keys of their own.

// The text a clear signs (§9.1), written out here: what other implementations must sign.
const clearText = (id, room, slots, at) => JSON.stringify(['pp-ss-clear', 2, id, room, [...slots].sort(), at, 'erase']);
const half = (k) => ({ pub: k.pub, priv: k.priv });
const closing = [];
after(() => { for (const c of closing) c(); });

async function world(proofs = 'required', servers = 3) {
  const scope = makeScope(), kept = [], qpubs = new Map();
  const addServer = async (o = {}, store = new MemoryServerRecordStore(), node = scope.node(serverId(), STORAGE_SERVER_ROLE)) => {
    const server = new StorageServer(node, store, { proofs, ...o });
    await server.start(); closing.push(() => server.close());
    const s = { store, node, server }; kept.push(s); return s;
  };
  for (let i = 0; i < servers; i++) await addServer();
  const open = async (sessionId, signingKeys, extra = {}) => {
    const link = new StorageServerLink(scope.node(serverId()));
    await link.start();
    const st = new PeerPigeonStorage({ sessionId, userId: serverId(), peerId: serverId(), fold: false, coverAfterMs: -1, signingKeys, qpubOf: (p) => qpubs.get(p), ...extra });
    await st.init(); await st.attachServers(link); await settle();
    return { st, link };
  };
  const person = async () => { const k = await generateRandomPair(); qpubs.set(k.pub, k.qpub); return k; };
  const values = async (sessionId, owner) => (await (await open(sessionId, null, { owner })).st.list('public')).map((r) => r.value).sort();
  return { scope, kept, addServer, open, person, qpubs, values };
}
const kept1 = { waitForServers: true, requireServers: true };
const code = (p) => p.then(() => 'taken', (e) => e.code ?? e.message);

test('§20.12 an app in transition writes to strict servers: new, edited, deleted, write-once and the pages store', async () => {
  const w = await world(), ann = await w.person();
  const a = await w.open('games', ann, { owner: ann.pub });
  for (let i = 0; i < 5; i++) assert.equal((await a.st.put('public', `g/${i}`, i, kept1)).servers, 3);
  await a.st.put('public', 'g/1', 'edited', kept1);
  await a.st.put('frozen', 'done', 1, kept1);
  assert.equal(await a.st.delete('public', 'g/2'), true);
  await settle(600);
  assert.deepEqual(await w.values('games', ann.pub), [0, 3, 4, 'edited']);
  const f = await w.open('games', ann, { owner: ann.pub, fold: { records: 1, everyMs: 1 } });
  assert.ok(await f.st.fold() !== null, 'the pages store is taken too');
  assert.deepEqual(await w.values('games', ann.pub), [0, 3, 4, 'edited']);
  const lobby = await w.open('lobby', ann);
  assert.equal((await lobby.st.put('user', 'post/1', 'hi', kept1)).servers, 3);
});

test('§20.12 a guest, with no list, still writes to strict servers', async () => {
  const w = await world(), g = half(await generateRandomPair());
  const a = await w.open('lobby', g);
  assert.equal((await a.st.put('user', 'post/1', 'hi', kept1)).servers, 3);
  assert.equal((await a.st.put('user', 'post/1', 'again', kept1)).servers, 3);
});

test('§20.11 a forged change of someone with a list is refused: over theirs, in an empty slot, with half a pair or another one', async () => {
  const w = await world(), ann = await w.person(), other = await generateRandomPair();
  const a = await w.open('games', ann, { owner: ann.pub }), l = await w.open('lobby', ann);
  await a.st.put('public', 'g/0', 'real', kept1); await l.st.put('user', 'post/1', 'real', kept1);
  for (const evil of [half(ann), { ...half(ann), qpub: other.qpub, qpriv: other.qpriv }]) {
    for (const proofs of ['transition', 'required']) {
      const e = await w.open('games', evil, { owner: ann.pub, proofs, qpubOf: () => other.qpub });
      assert.equal(await code(e.st.put('public', 'g/0', 'forged', kept1)), 'no-servers');
      assert.equal(await code(e.st.put('public', 'g/new', 'forged', kept1)), 'no-servers');
      const m = await w.open('lobby', evil, { proofs, qpubOf: () => other.qpub });
      assert.equal(await code(m.st.put('user', 'post/new', 'forged', kept1)), 'no-servers');
    }
  }
  assert.deepEqual(await w.values('games', ann.pub), ['real']);
});

test('§20.11 another list for a key that has one is refused, and the known one outlasts a restart', async () => {
  const lists = new Map(), keep = { get: (p) => lists.get(p), set: (p, l) => { lists.set(p, l); } };
  const w = await world('required', 0), s = await w.addServer({ lists: keep }), ann = await w.person(), other = await generateRandomPair();
  const a = await w.open('games', ann, { owner: ann.pub });
  await a.st.put('public', 'g', 1, kept1); await settle(500); // their first list follows their first record
  const known = lists.get(ann.pub);
  assert.ok(known);
  const evil = { ...half(ann), qpub: other.qpub, qpriv: other.qpriv };
  const e = await w.open('games', evil, { owner: ann.pub });
  await e.st.put('public', 'g', 2).catch(() => {});
  await settle(300); // in their list, waiting to be written
  assert.equal(await WroteBook.of(e.link).writer(evil).flush(), false, 'the forged list is not taken');
  assert.equal(lists.get(ann.pub), known);
  await s.server.close(); await s.node.destroy();
  // Started again on the same records, with nothing else kept: learned from the roots that are there.
  const again = new Map(); await w.addServer({ lists: { get: (p) => again.get(p), set: (p, l) => { again.set(p, l); } } }, s.store);
  assert.equal(again.get(ann.pub), known);
});

test('§20.11 with more servers than keep the list, the record\'s own learn it from what it names, and then refuse a forgery', async () => {
  const w = await world('required', 9), ann = await w.person();
  const known = async () => { const room = await ownedRoomOf(ann.pub), have = []; for (const s of w.kept) if ((await s.store.list(room)).length) have.push(!!(await s.server.lists.get(ann.pub))); return have; };
  const a = await w.open('games', ann, { owner: ann.pub });
  await a.st.put('public', 'g/0', 'real', kept1);
  for (let i = 0; i < 80 && !((await known()).length === 3 && (await known()).every(Boolean)); i++) await settle(100);
  assert.deepEqual(await known(), [true, true, true]);
  const e = await w.open('games', half(ann), { owner: ann.pub });
  assert.equal(await code(e.st.put('public', 'g/new', 'forged', kept1)), 'no-servers');
  assert.equal(await e.st.eraseFromServers(), null);
});

test('§20.11 a record that names someone else\'s list teaches a server nothing, in either mode', async () => {
  for (const proofs of ['transition', 'required']) {
    const w = await world(proofs), ann = await w.person(), bob = await w.person();
    const a = await w.open('games', ann, { owner: ann.pub });
    await a.st.put('public', 'g', 1, kept1);
    const known = async (who) => Promise.all(w.kept.map((s) => s.server.lists.get(who.pub)));
    for (let i = 0; i < 50 && !(await known(ann)).every(Boolean); i++) await settle(100);
    const [wl] = await known(ann); assert.ok(wl);
    const b = await w.open('games', half(bob), { owner: bob.pub }), put = b.link.putAnswers.bind(b.link);
    let answered = 0;
    b.link.putAnswers = async (rec, write) => { const r = await put({ ...rec, wl }, write); answered++; return r; };
    await b.st.put('public', 'x', 1, { waitForServers: true }).catch(() => {}); await settle(600);
    assert.ok(answered, 'it was sent');
    assert.ok((await known(bob)).every((l) => !l), proofs);
    // So bob's own list is taken when he has one.
    const own = await w.open('games', bob, { owner: bob.pub });
    assert.equal((await own.st.put('public', 'y', 1, kept1)).servers, 3);
  }
});

test('§20.11 a server in transition learns lists too, and refuses nothing', async () => {
  const lists = new Map();
  const w = await world('transition', 0); await w.addServer({ lists: { get: (p) => lists.get(p), set: (p, l) => { lists.set(p, l); } } });
  const ann = await w.person(), a = await w.open('games', ann, { owner: ann.pub });
  await a.st.put('public', 'g', 1, kept1); await settle(400);
  assert.ok(lists.get(ann.pub));
  const old = await w.open('games', half(ann), { owner: ann.pub });
  assert.equal((await old.st.put('public', 'g', 'from an older app', kept1)).servers, 1);
});

test('§9.4 a forged erase or clear removes nothing from strict servers; the owner\'s own does', async () => {
  const w = await world(), ann = await w.person(), other = await generateRandomPair();
  const a = await w.open('games', ann, { owner: ann.pub });
  for (let i = 0; i < 3; i++) await a.st.put('public', `g/${i}`, i, kept1);
  for (const evil of [half(ann), { ...half(ann), qpub: other.qpub, qpriv: other.qpriv }]) {
    const e = await w.open('games', evil, { owner: ann.pub });
    assert.equal(await e.st.eraseFromServers(), null);
  }
  assert.deepEqual(await w.values('games', ann.pub), [0, 1, 2]);
  assert.equal(await a.st.eraseFromServers(), 9, 'three records on three servers');
  assert.deepEqual(await w.values('games', ann.pub), []);
});

test('§9.4 the server\'s own owner needs the post-quantum key too, once it has a list', async () => {
  const w = await world('required', 0), boss = await w.person(), ann = await w.person();
  const s = await w.addServer({ owner: boss.pub });
  const a = await w.open('games', ann, { owner: ann.pub }); await a.st.put('public', 'g', 1, kept1);
  const room = await ownedRoomOf(ann.pub), slots = (await s.store.list(room)).map((r) => r.slot);
  const e = await w.open('x', null), id = s.node.getClientId(), classic = (t) => signMessage(t, boss.priv), both = { qpub: boss.qpub, sign: (t) => signMessage(t, boss) };
  const b = await w.open('mine', boss, { owner: boss.pub }); await b.st.put('public', 'k', 1, kept1); await settle(500); // it has a list now
  assert.equal(await e.link.clearAt(id, room, slots, classic), null);
  assert.equal(await e.link.clearAt(id, room, slots, classic, 6000, { hybrid: both }), slots.length);
});

test('§9.4 a clear whose post-quantum signature does not hold is refused in transition too; one without is taken', async () => {
  const w = await world('transition'), ann = await w.person(), other = await generateRandomPair();
  const a = await w.open('games', ann, { owner: ann.pub }); await a.st.put('public', 'g', 1, kept1);
  const room = await ownedRoomOf(ann.pub), s = w.kept[0], slots = (await s.store.list(room)).map((r) => r.slot), id = s.node.getClientId();
  const classic = (t) => signMessage(t, ann.priv);
  assert.equal(await a.link.clearAt(id, room, slots, classic, 6000, { erase: true, by: ann.pub, hybrid: { qpub: ann.qpub, sign: (t) => signMessage(t, other) } }), null);
  assert.equal(await a.link.clearAt(id, room, slots, classic, 6000, { erase: true, by: ann.pub }), slots.length);
});

test('§9.4 a strict node drops its copies only for a notice signed with the key it trusts', async () => {
  const w = await world('transition', 1), ann = await w.person(), other = await generateRandomPair();
  const a = await w.open('games', ann, { owner: ann.pub }); await a.st.put('public', 'g', 1, kept1); await settle(400);
  const room = await ownedRoomOf(ann.pub), rec = (await w.kept[0].store.list(room))[0], id = w.kept[0].node.getClientId(), at = Date.now() + 5;
  const r = await w.open('games', null, { owner: ann.pub, proofs: 'required', replicate: ['g'] }); await r.st.get('public', 'g');
  const text = clearText(id, room, [rec.slot], at, true), notice = { server: id, room, slots: [rec.slot], at, by: ann.pub, erase: true, sig: await signMessage(text, ann.priv) };
  const forged = { ...half(ann), qpub: other.qpub, qpriv: other.qpriv };
  assert.equal(await r.st.applyServerClear(notice), 0);
  assert.equal(await r.st.applyServerClear({ ...notice, qpub: other.qpub, qsig: await signMessage(text, forged) }), 0);
  assert.equal(await r.st.applyServerClear({ ...notice, qpub: ann.qpub, qsig: await signMessage(text, ann) }), 1);
});

test('§9.4 the notice to watchers carries the post-quantum signature on', async () => {
  const w = await world('required', 1), ann = await w.person();
  const a = await w.open('games', ann, { owner: ann.pub }); await a.st.put('public', 'g', 1, kept1);
  const r = await w.open('games', null, { owner: ann.pub }); const seen = [];
  r.link.on((e) => { if (e.type === 'cleared') seen.push(e); });
  await a.st.eraseFromServers(); await settle(200);
  assert.equal(seen[0]?.qpub, ann.qpub); assert.ok(seen[0].qsig);
});

test('§20.13 what an older app wrote is listed once, as the servers have it, and written nowhere again', async () => {
  const w = await world('transition'), ann = await w.person();
  const old = await w.open('games', half(ann), { owner: ann.pub, fold: { records: 1, everyMs: 1 } });
  for (let i = 0; i < 6; i++) await old.st.put('public', `g/${i}`, i, kept1);
  await old.st.put('frozen', 'done', 1, kept1); // write-once: never in the pages store
  await old.st.fold(); // some in the pages store, some after it
  await settle(20);
  await old.st.put('public', 'g/1', 'edited', kept1); await old.st.delete('public', 'g/2'); await settle(200);
  const room = await ownedRoomOf(ann.pub), ats = async () => JSON.stringify((await w.kept[0].store.list(room)).map((r) => [r.slot, r.at, JSON.stringify(r.blob)]).sort());
  const before = await ats();
  const a = await w.open('games', ann, { owner: ann.pub });
  assert.equal(await a.st.coverWritten(), 7, '5 records, a delete and a write-once one');
  assert.equal(await a.st.coverWritten(), 0, 'once');
  assert.equal(await ats(), before, 'nothing written again');
  const r = await w.open('games', null, { owner: ann.pub });
  for (const k of ['g/0', 'g/1', 'g/5']) assert.equal(await r.st.proof('public', k), 'proven', k);
  assert.equal(await r.st.proof('frozen', 'done'), 'proven');
  const said = await w.kept[0].server.checkProofs();
  assert.equal(said.unproven + said.unknown, 1, 'only the pages store an older app made');
  // Strict readers and servers have all of it.
  const strict = await w.open('games', null, { owner: ann.pub, proofs: 'required' });
  assert.deepEqual((await strict.st.list('public')).map((x) => x.value).sort(), [0, 3, 4, 5, 'edited']);
});

test('§20.13 a device that was away does not list its old copy over a newer one', async () => {
  const w = await world('transition'), ann = await w.person();
  const phone = await w.open('notes', half(ann), { owner: ann.pub }), mac = await w.open('notes', half(ann), { owner: ann.pub });
  await phone.st.put('public', 'n', 'old', kept1); await phone.st.put('public', 'gone', 'x', kept1); await settle(100);
  phone.link.node.down?.();
  await mac.st.get('public', 'n'); await mac.st.put('public', 'n', 'new', kept1); await mac.st.get('public', 'gone'); await mac.st.delete('public', 'gone'); await settle(200);
  phone.link.node.up?.();
  const back = await w.open('notes', ann, { owner: ann.pub });
  for (const k of ['n']) await back.st.requireDriver().put({ ...(await phone.st.requireDriver().get('public:n') ?? await phone.st.requireDriver().get(phone.st.makePk('public', k))) });
  await back.st.coverWritten();
  const r = await w.open('notes', null, { owner: ann.pub });
  assert.equal((await r.st.get('public', 'n')).value, 'new');
  assert.equal(await r.st.proof('public', 'n'), 'proven');
  const strict = await w.open('notes', null, { owner: ann.pub, proofs: 'required' });
  assert.deepEqual((await strict.st.list('public')).map((x) => x.value), ['new']);
});

test('§20.13 neither an older record a fold left in the pages store nor an unsent one of this device is listed, but what the servers hold', async () => {
  const w = await world('transition'), ann = await w.person();
  const old = await w.open('notes', half(ann), { owner: ann.pub });
  await old.st.put('public', 'n', 'first', kept1); const first = await old.st.heldNow('public', 'n');
  await settle(5); await old.st.put('public', 'n', 'second', kept1); await settle(200);
  const a = await w.open('notes', ann, { owner: ann.pub });
  // A pages store that says it has all up to now, and holds the older one.
  a.st.roomPages = async () => { a.st.pagesSeen = Object.fromEntries(w.kept.map((s) => [s.node.getClientId(), Date.now() + 1000])); return { async *range() { yield ['public n', first]; } }; };
  const mine = { ...first.record, pk: a.st.makePk('public', 'n'), value: 'never sent', updatedAt: Date.now() + 5 };
  await a.st.requireDriver().put(mine);
  assert.equal(await a.st.coverWritten(), 1);
  const r = await w.open('notes', null, { owner: ann.pub });
  assert.equal((await r.st.get('public', 'n')).value, 'second');
  assert.equal(await r.st.proof('public', 'n'), 'proven');
});

test('§20.13 in a shared room only this person\'s own, still theirs; an entry is not replaced by an older one', async () => {
  const w = await world('transition'), ann = await w.person(), bob = await w.person();
  const a = await w.open('lobby', half(ann)), b = await w.open('lobby', half(bob));
  await a.st.put('user', 'a/1', 'ann', kept1); await b.st.put('user', 'b/1', 'bob', kept1);
  await a.st.put('public', 'topic', 'ann\'s', kept1); await settle(50); await b.st.get('public', 'topic'); await b.st.put('public', 'topic', 'bob\'s', kept1); await settle(200);
  a.st.signAs(ann);
  assert.equal(await a.st.coverWritten(), 1, 'the topic is bob\'s now');
  const r = await w.open('lobby', null);
  assert.equal(await r.st.proof('user', 'a/1'), 'proven');
  assert.notEqual(await r.st.proof('public', 'topic'), 'proven');
  assert.notEqual(await r.st.proof('user', 'b/1'), 'proven');
  const list = WroteBook.of(a.link).writer(ann), item = await a.st.entryOf('user', 'a/1', 'an older text', 5);
  await list.add([item]);
  assert.equal(await r.st.proof('user', 'a/1'), 'proven');
});

test('§20.13 never in required, and a forged record is not listed', async () => {
  const w = await world('transition'), ann = await w.person(), bob = await generateRandomPair();
  const old = await w.open('games', half(ann), { owner: ann.pub }); await old.st.put('public', 'g', 1, kept1);
  const strict = await w.open('games', ann, { owner: ann.pub, proofs: 'required' });
  assert.equal(await strict.st.coverWritten(), null);
  // Signed for the server by ann's classic key, its change by someone else's.
  const e = await w.open('games', bob, { owner: bob.pub }); const change = await e.st.put('public', 'x', 'forged');
  assert.ok(change);
  const a = await w.open('games', ann, { owner: ann.pub });
  assert.equal(await a.st.coverWritten(), 1);
});

test('§20.13 it happens by itself after the page has settled', async () => {
  const w = await world('transition'), ann = await w.person();
  const old = await w.open('games', half(ann), { owner: ann.pub }); await old.st.put('public', 'g', 1, kept1);
  await w.open('games', ann, { owner: ann.pub, coverAfterMs: 300 });
  const r = await w.open('games', null, { owner: ann.pub });
  assert.notEqual(await r.st.proof('public', 'g'), 'proven');
  await settle(1200);
  assert.equal(await r.st.proof('public', 'g'), 'proven');
});

test('§20.11 what a strict server holds goes to a new one, and a covered older record with it', async () => {
  const w = await world('transition', 1), ann = await w.person();
  const old = await w.open('games', half(ann), { owner: ann.pub }); await old.st.put('public', 'g/old', 'older', kept1);
  const a = await w.open('games', ann, { owner: ann.pub }); await a.st.put('public', 'g/new', 'newer', kept1); await a.st.coverWritten(); await settle(300);
  const first = w.kept[0]; await first.server.close(); await first.node.destroy();
  const again = await w.addServer({ proofs: 'required' }, first.store), fresh = await w.addServer({ proofs: 'required' });
  again.node.connectToPeer(fresh.node.getClientId());
  const room = await ownedRoomOf(ann.pub);
  for (let i = 0; i < 150 && (await fresh.store.list(room)).length < 2; i++) await settle(100);
  assert.equal((await fresh.store.list(room)).length, 2);
});
