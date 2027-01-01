import assert from 'node:assert/strict';
import test from 'node:test';
import { PeerPigeonStorage, StorageServerLink, StorageServer, STORAGE_SERVER_ROLE } from '../dist/index.js';

// A room's records kept in a pages store on the storage servers (pages-storage.md): folded by any peer, listed
// from the pages store plus only what the servers took after it, nobody's records removed, every rule as before.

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
      async destroy() { nodes.delete(id); },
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
      sendBytes() { return false; },
    };
    nodes.set(id, n);
    return n;
  };
  return { node };
}

const hex = (c) => c.repeat(64);
const settle = (ms = 50) => new Promise((r) => setTimeout(r, ms));
const options = { sessionId: 'net:room', syncSecret: 's3cret', fold: { records: 1_000_000, everyMs: 3_600_000 } };

async function peer(scope, id, extra = {}) {
  const storage = new PeerPigeonStorage({ ...options, userId: `user-${id}`, peerId: id, moveToServers: true, ...extra });
  await storage.init();
  const link = new StorageServerLink(scope.node(hex(id)));
  await storage.attachServers(link);
  await link.start();
  // How many records the servers send when the room is listed.
  link.listed = 0;
  const listSince = link.listSince.bind(link);
  link.listSince = async (...a) => { const r = await listSince(...a); link.listed += r.recs.length; return r; };
  return { storage, link };
}
async function server(scope, id) {
  const s = new StorageServer(scope.node(hex(id), STORAGE_SERVER_ROLE));
  await s.start();
  return s;
}
const keys = (list) => list.map((r) => r.key).sort();

test('a folded room lists the same, from its pages store and only what came after', async () => {
  const scope = makeScope();
  await server(scope, '1');
  const a = await peer(scope, 'a');
  const b = await peer(scope, 'b');
  await settle();
  for (let i = 0; i < 300; i++) await a.storage.put('public', `n/${String(i).padStart(3, '0')}`, { i, text: `note ${i}` });
  await a.storage.put('public', 'gone', 'soon deleted');
  // (A delete in the same millisecond as the put is missed by a peer that has the put: as before the pages store.)
  await settle(5);
  await a.storage.delete('public', 'gone');
  // The delete goes out beside the writes before it: until the server has it.
  let before;
  for (let i = 0; i < 50; i++) { await settle(100); before = await b.storage.list('public'); if (before.length === 300) break; }
  assert.equal(before.length, 300, JSON.stringify(before.map((r) => r.key).filter((k) => !k.startsWith('n/'))));
  assert.ok(b.link.listed >= 300, 'unfolded: every record comes from the servers');

  assert.equal(await a.storage.fold(true), 301, 'every key folded: 300 records and the delete that is all "gone" has now');
  await settle(50);
  // Written after the fold: read as recent, along with the pages store.
  await a.storage.put('public', 'n/000', { i: 0, text: 'changed after the fold' });
  await a.storage.put('public', 'n/new', { text: 'new after the fold' });
  await a.storage.delete('public', 'n/001');
  await settle(100);

  const c = await peer(scope, 'c');
  await settle();
  c.link.listed = 0;
  const after = await c.storage.list('public');
  assert.equal(c.link.listed, 3, 'only the three changes since the fold come from the servers');
  assert.deepEqual(keys(after), [...keys(before).filter((k) => k !== 'n/001'), 'n/new'].sort());
  assert.deepEqual(after.find((r) => r.key === 'n/000').value, { i: 0, text: 'changed after the fold' });
  assert.deepEqual(after.find((r) => r.key === 'n/150').value, { i: 150, text: 'note 150' });
  assert.equal(after.find((r) => r.key === 'gone'), undefined, 'a record deleted before the fold stays deleted');
  // Nothing was removed from the servers by the fold: a single record still reads as before.
  assert.deepEqual((await c.storage.get('public', 'n/150'))?.value, { i: 150, text: 'note 150' });
  for (const p of [a, b, c]) { await p.storage.close(); await p.link.close(); }
});

test('two peers folding at once lose nothing, and user and frozen records keep their rules', async () => {
  const { generateRandomPair } = await import('unsea');
  const alice = await generateRandomPair();
  const bob = await generateRandomPair();
  const scope = makeScope();
  await server(scope, '1');
  const a = await peer(scope, 'a', { signingKeys: { pub: alice.pub, priv: alice.priv } });
  const b = await peer(scope, 'b', { signingKeys: { pub: bob.pub, priv: bob.priv } });
  await settle();
  await a.storage.put('frozen', 'name/dan', { owner: 'alice' });
  await a.storage.put('user', 'profile/alice', { who: 'alice' });
  await b.storage.put('user', 'profile/bob', { who: 'bob' });
  // Bob can't change Alice's (a user record is its first writer's).
  await b.storage.put('user', 'profile/alice', { who: 'bob pretending' }).catch(() => {});
  for (let i = 0; i < 50; i++) await (i % 2 ? a : b).storage.put('public', `p/${i}`, i);
  await settle(100);
  // Bob tries to take the name afterwards: frozen, so the first stays.
  await b.storage.put('frozen', 'name/dan', { owner: 'bob' }).catch(() => {});
  await settle(100);
  // Both fold at the same moment, each from the same root.
  await Promise.all([a.storage.fold(true), b.storage.fold(true)]);
  await settle(100);
  const c = await peer(scope, 'c');
  await settle();
  assert.equal((await c.storage.list('public')).length, 50, 'every public record, whichever root won');
  assert.deepEqual((await c.storage.list('frozen')).map((r) => r.value), [{ owner: 'alice' }], 'the first claim, still');
  const users = await c.storage.list('user');
  assert.deepEqual(users.map((r) => r.value.who).sort(), ['alice', 'bob']);
  for (const p of [a, b, c]) { await p.storage.close(); await p.link.close(); }
});

test('an owned room: only its owner folds, readers list from its pages store, and erasing takes it too', async () => {
  const { generateRandomPair } = await import('unsea');
  const owner = await generateRandomPair();
  const scope = makeScope();
  const s = await server(scope, '1');
  const own = { owner: owner.pub, signingKeys: { pub: owner.pub, priv: owner.priv } };
  const a = await peer(scope, 'a', own);
  const reader = await peer(scope, 'r', { owner: owner.pub });
  await settle();
  for (let i = 0; i < 20; i++) await a.storage.put('public', `t/${i}`, i);
  await settle(100);
  assert.equal(await reader.storage.fold(true), null, 'a reader can\'t fold an owned room');
  assert.equal(await a.storage.fold(true), 20);
  await settle(50);
  const r2 = await peer(scope, 'r2', { owner: owner.pub });
  await settle();
  r2.link.listed = 0;
  assert.equal((await r2.storage.list('public')).length, 20);
  assert.equal(r2.link.listed, 0, 'all of it from the pages store');
  const room = a.storage['serverIds'].room;
  assert.ok(await a.storage.eraseFromServers() >= 21, 'the records and the pages store\'s root');
  await settle(100);
  assert.equal((await a.link.listAt(hex('1'), room)).length, 0);
  for (const p of [a, reader, r2]) { await p.storage.close(); await p.link.close(); }
  await s.close();
});

test('a server from before (no `since`) still lists correctly: everything, merged with the pages store', async () => {
  const scope = makeScope();
  const s = await server(scope, '1');
  const a = await peer(scope, 'a');
  await settle();
  for (let i = 0; i < 10; i++) await a.storage.put('public', `k/${i}`, i);
  await settle(100);
  await a.storage.fold(true);
  await a.storage.put('public', 'k/0', 'changed');
  await settle(100);
  // The server stops filtering by `since` and stops telling its time (an older server).
  const listing = s['onMessage'].bind(s);
  s['onMessage'] = async (from, data) => { if (data?.t === 'list') { const { since: _s, ...rest } = data; return listing(from, rest); } return listing(from, data); };
  const b = await peer(scope, 'b');
  await settle();
  const list = await b.storage.list('public');
  assert.equal(list.length, 10);
  assert.equal(list.find((r) => r.key === 'k/0').value, 'changed');
  for (const p of [a, b]) { await p.storage.close(); await p.link.close(); }
});

test("a folder that cheats: nobody's record forged, a write-once claim never in the pages store, a left-out record put back by its writer", async () => {
  const { generateRandomPair } = await import('unsea');
  const alice = await generateRandomPair();
  const mallory = await generateRandomPair();
  const scope = makeScope();
  await server(scope, '1');
  const a = await peer(scope, 'a', { signingKeys: { pub: alice.pub, priv: alice.priv } });
  const m = await peer(scope, 'm', { signingKeys: { pub: mallory.pub, priv: mallory.priv } });
  await settle();
  await a.storage.put('frozen', 'name/alice', { owner: 'alice' });
  await a.storage.put('user', 'profile/alice', { who: 'alice' });
  await a.storage.put('public', 'note', 'by alice');
  await settle(100);
  // Mallory folds, but leaves Alice's profile out, signs a profile of her own as Alice's, and claims the name.
  const pages = await m.storage['roomPages']();
  const setMany = pages.setMany.bind(pages);
  pages.setMany = async (changes) => {
    const kept = changes.filter(([k]) => k !== 'user profile/alice');
    const forged = JSON.parse(JSON.stringify(changes.find(([k]) => k === 'public note')[1]));
    forged.space = 'user'; forged.key = 'profile/alice';
    forged.record = { ...forged.record, space: 'user', key: 'profile/alice', ownerId: alice.pub, value: { who: 'mallory as alice' } };
    const claim = JSON.parse(JSON.stringify(forged));
    claim.space = 'frozen'; claim.key = 'name/alice'; claim.record = { ...claim.record, space: 'frozen', key: 'name/alice', value: { owner: 'mallory' } };
    return setMany([...kept, ['user profile/alice', forged], ['frozen name/alice', claim]]);
  };
  await m.storage['foldNow'](true);
  await settle(100);
  const r = await peer(scope, 'r', { signingKeys: { pub: (await generateRandomPair()).pub, priv: (await generateRandomPair()).priv } });
  await settle();
  assert.deepEqual((await r.storage.list('frozen')).map((x) => x.value), [{ owner: 'alice' }], 'the name is still Alice\'s');
  assert.equal((await r.storage.list('user')).find((x) => x.key === 'profile/alice')?.value?.who, undefined, 'no forged profile (and Alice\'s is hidden for now)');
  // Alice's next round notices her profile isn't in the pages store as she has it, and writes it again.
  a.storage['healMarginMs'] = 0;
  a.storage['lastHeal'] = 0;
  a.storage['pagesReadAt'] = 0;
  await settle(5);
  await a.storage.fold(false);
  await settle(100);
  const r2 = await peer(scope, 's');
  await settle();
  assert.deepEqual((await r2.storage.list('user')).find((x) => x.key === 'profile/alice')?.value, { who: 'alice' }, 'back, as Alice wrote it');
  assert.deepEqual((await r2.storage.list('frozen')).map((x) => x.value), [{ owner: 'alice' }]);
  for (const p of [a, m, r, r2]) { await p.storage.close(); await p.link.close(); }
});

test('a page at a time, in key order, from the pages store and what came after it', async () => {
  const scope = makeScope();
  await server(scope, '1');
  const a = await peer(scope, 'a');
  await settle();
  for (let i = 0; i < 120; i++) await a.storage.put('public', `k/${String(i).padStart(3, '0')}`, i);
  await settle(100);
  await a.storage.fold(true);
  await settle(50);
  await a.storage.put('public', 'k/050', 'changed');
  await a.storage.put('public', 'k/050a', 'new');
  await settle(5);
  await a.storage.delete('public', 'k/051');
  await settle(100);
  const b = await peer(scope, 'b');
  await settle();
  const keys = [];
  let after;
  let pages = 0;
  for (;;) {
    const page = await b.storage.listPage('public', { after, limit: 25 });
    pages++;
    keys.push(...page.records.map((r) => r.key));
    if (page.records.find((r) => r.key === 'k/050')) assert.equal(page.records.find((r) => r.key === 'k/050').value, 'changed');
    if (!page.next) break;
    after = page.next;
  }
  const want = (await b.storage.list('public')).map((r) => r.key);
  assert.deepEqual(keys, want, 'every key once, in order, as list() has them');
  assert.ok(keys.includes('k/050a') && !keys.includes('k/051'));
  assert.equal(pages, 5);
  for (const p of [a, b]) { await p.storage.close(); await p.link.close(); }
});

test("search a room's values: from its pages store's index and what came after it, or reading it all without one", async () => {
  for (const indexed of [true, false]) {
    const scope = makeScope();
    await server(scope, '1');
    const a = await peer(scope, 'a', { search: indexed });
    await settle();
    const words = ['pigeon', 'falcon', 'sparrow', 'raven'];
    for (let i = 0; i < 80; i++) await a.storage.put('public', `n/${i}`, { title: `note ${i}`, text: `a ${words[i % 4]} flew by`, tags: [words[(i + 1) % 4]] });
    await settle(100);
    await a.storage.fold(true);
    await settle(50);
    await a.storage.put('public', 'n/0', { text: 'changed: an eagle now' });
    await a.storage.put('public', 'n/new', { text: 'a pigeon and an eagle' });
    await settle(100);
    const b = await peer(scope, 'b', { search: indexed });
    await settle();
    const stats = await (await b.storage['roomPages']()).stats();
    assert.equal(stats.search, indexed, `the pages store is ${indexed ? '' : 'not '}indexed`);
    const eagle = await b.storage.search('public', 'eagle');
    assert.deepEqual(eagle.map((h) => h.key).sort(), ['n/0', 'n/new'], 'after the fold too');
    const pigeon = await b.storage.search('public', 'pigeon', { limit: 100 });
    // n/0 had "pigeon" before it changed: not any more.
    assert.equal(pigeon.length, 19 + 20 + 1, 'every value with the word (in its text or its tags)');
    assert.ok(!pigeon.some((h) => h.key === 'n/0'));
    assert.deepEqual((await b.storage.search('public', '"pigeon and"')).map((h) => h.key), ['n/new'], 'a phrase');
    assert.equal((await b.storage.search('public', 'spar*', { limit: 5 })).length, 5, 'a word’s start, and the limit');
    assert.ok(eagle.every((h) => typeof h.score === 'number' && h.value));
    for (const p of [a, b]) { await p.storage.close(); await p.link.close(); }
  }
});

test("a room pages store's pages expire unless renewed; files never do; a room whose pages store went reads its records and folds anew", async () => {
  const scope = makeScope();
  const s = new StorageServer(scope.node(hex('1'), STORAGE_SERVER_ROLE), undefined, { pageDays: 7 });
  await s.start();
  const a = await peer(scope, 'a');
  await settle();
  for (let i = 0; i < 40; i++) await a.storage.put('public', `k/${i}`, i);
  await settle(100);
  await a.storage.fold(true);
  await settle(100);
  // A file's chunk (no lease): kept for good.
  const file = new TextEncoder().encode('a file chunk, not a page');
  assert.ok(await a.link.putBlob(file) > 0);
  const day = 24 * 60 * 60 * 1000;
  const blobCount = (await s['store'].blobs()).length;
  assert.ok(blobCount >= 3, 'the pages store has pages and a file chunk');
  assert.equal(await s.dropOldPages(Date.now() + 6 * day), 0, 'not yet');
  // Renewed (a reader opened the room): their time starts again.
  await (await a.storage['roomPages']()).renew();
  await settle(50);
  assert.equal(await s.dropOldPages(Date.now() + 6 * day), 0);
  // Nobody renews them for longer than pageDays: the pages go, the file's chunk stays.
  const dropped = await s.dropOldPages(Date.now() + 8 * day);
  assert.equal(dropped, blobCount - 1);
  assert.equal((await s['store'].blobs()).length, 1);
  assert.ok(await a.link.getBlob((await import('node:crypto')).createHash('sha256').update(file).digest('hex')));
  // A new device lists the room from its records; the pages store, noticed gone, starts over and is folded anew.
  const b = await peer(scope, 'b');
  await settle();
  b.storage['pagesReadAt'] = 0;
  assert.equal((await b.storage.list('public')).length, 40, 'every record, read from the servers');
  const pages = await b.storage['roomPages']();
  await b.storage['renewPages'](pages, true);
  assert.equal(await b.storage.fold(true), 40, 'folded anew, all of it');
  await settle(100);
  const c = await peer(scope, 'c');
  await settle();
  c.link.listed = 0;
  assert.equal((await c.storage.list('public')).length, 40);
  assert.equal(c.link.listed, 0, 'from the new pages store');
  for (const p of [a, b, c]) { await p.storage.close(); await p.link.close(); }
  await s.close();
});

test('§6.9 a fold after the pages store\'s root could not be read leaves out no record (Jot notes, Dec 20)', async () => {
  // Dan's notes: the pages store held 5 of 18 cards, marked as covering the rest, so a new device saw 5.
  // A peer that had read the root once (and kept its seen marks) read it again when the servers didn't
  // answer for it: taken as a new, empty pages store, its fold wrote only the records since the old marks
  // over it. A root that can't be read must leave no marks behind, so the fold takes every record.
  const scope = makeScope();
  await server(scope, '1');
  const a = await peer(scope, 'a');
  await settle();
  for (let i = 0; i < 20; i++) await a.storage.put('public', `c/${String(i).padStart(2, '0')}`, { i });
  await settle(50);
  assert.equal(await a.storage.fold(true), 20);
  await a.storage.put('public', 'c/new', { i: 'new' });
  await settle(50);
  // The root's read gets no answer this once (a server slow to answer, a link just dropped).
  const get = a.link.get.bind(a.link);
  let missRoot = true;
  a.link.get = async (room, slot) => (missRoot ? null : get(room, slot));
  a.storage['pagesReadAt'] = 0;
  await a.storage.fold(true);
  missRoot = false;
  a.link.get = get;
  await settle(50);

  const c = await peer(scope, 'c');
  await settle();
  const seen = await c.storage.list('public');
  assert.equal(seen.length, 21, `a new device lists every record: ${keys(seen).join(' ')}`);
  for (const p of [a, c]) { await p.storage.close(); await p.link.close(); }
});
