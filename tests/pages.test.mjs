import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';

import { PeerPigeonPages, pagesWords } from '../dist/index.js';

/** Blobs as the storage servers keep them (by SHA-256 of the bytes), and one room's records. */
function mesh() {
  const blobs = new Map();
  const records = new Map();
  return {
    blobs: {
      async putBlob(bytes) { if (bytes.length > 160 * 1024) throw new Error('too big'); blobs.set(createHash('sha256').update(bytes).digest('hex'), new Uint8Array(bytes)); return 1; },
      async getBlob(h) { return blobs.get(h) ?? null; },
    },
    room: {
      async put(space, key, value) { records.set(key, JSON.parse(JSON.stringify(value))); },
      async fetch(space, key) { const v = records.get(key); return v === undefined ? null : { value: v }; },
      async get(space, key) { const v = records.get(key); return v === undefined ? null : { value: v }; },
    },
    stored: blobs,
    records,
  };
}
/** The same pages store as another device opens it: nothing shared but what is on the mesh. */
const reopen = (m, options) => new PeerPigeonPages(m.room, m.blobs, options).load();

const odd = [
  '', ' ', ':', '|', '"', '\\', 'a:b|c"d', 'line\nbreak', 'tab\there', '🐦 pigeon', '中文 键', 'café', 'café',
  '\u0000nul', 'k k k', 't word 5', 'd 1', 'zzz', '~', '￿', '0', '00', '-1', 'John 3:16', 'John 3:1', 'John 30:16',
];
const values = [null, true, false, 0, -1.5, 1e21, '', 'text | with : seps "quoted"', [1, [2, [3]]], { a: { b: { c: 'deep' } } }, { '': 'empty key' }, '中文文本', '🐦'];

test('any key and any value come back, on another device, plain and encrypted', async () => {
  for (const passphrase of ['', 'correct horse']) {
    const m = mesh();
    const pages = await reopen(m, { name: 'odd', passphrase, pageBytes: 4096 });
    const want = new Map();
    for (let i = 0; i < 3000; i++) {
      const key = i < odd.length ? odd[i] : `${odd[i % odd.length]}#${i}|${String.fromCodePoint(0x4e00 + (i % 200))}:${i % 7}`;
      const value = values[i % values.length];
      want.set(key, value);
    }
    await pages.setMany([...want]);
    const other = await reopen(m, { name: 'odd', passphrase });
    for (const [k, v] of want) assert.deepEqual(await other.get(k), v, `key ${JSON.stringify(k)}`);
    assert.equal(await other.get('not there'), undefined);
    const s = await other.stats();
    assert.equal(s.entries, want.size);
    assert.ok(s.pages > 5, 'split into pages');
    // In key order, all of them.
    const keys = [];
    for await (const [k] of other.range()) keys.push(k);
    assert.deepEqual(keys, [...want.keys()].sort());
    // A prefix, and a range.
    const pre = [];
    for await (const [k] of other.range({ prefix: 'John 3' })) pre.push(k);
    assert.deepEqual(pre, [...want.keys()].filter((k) => k.startsWith('John 3')).sort());
    const between = [];
    for await (const [k] of other.range({ gte: 'a', lt: 'b', limit: 5 })) between.push(k);
    assert.deepEqual(between, [...want.keys()].filter((k) => k >= 'a' && k < 'b').sort().slice(0, 5));
    if (passphrase) {
      // Nothing readable leaves the device: no key or value text in any blob or in the root.
      const all = [...m.stored.values()].map((b) => Buffer.from(b).toString('latin1')).join('') + JSON.stringify([...m.records.values()]);
      for (const t of ['John 3:16', 'quoted', 'deep', 'pigeon', 'peerpigeon-pages']) assert.ok(!all.includes(t), `"${t}" is not in what is stored`);
      await assert.rejects(reopen(m, { name: 'odd', passphrase: 'wrong' }).then((b) => b.get('John 3:16')), /passphrase/);
      await assert.rejects(reopen(m, { name: 'odd' }), /encrypted/);
    }
  }
});

test('changes and deletes, and search follows them', async () => {
  const m = mesh();
  const pages = await reopen(m, { name: 'notes', pageBytes: 4096 });
  await pages.setMany({ a: 'The quick brown fox', b: { title: 'Lazy dog', body: ['jumps', 'over'] }, c: 'Café au lait, crème brûlée', d: '东京 是 日本 的 首都' });
  assert.deepEqual((await pages.search('fox')).hits.map((h) => h.key), ['a']);
  assert.deepEqual((await pages.search('dog jumps')).hits.map((h) => h.key), ['b']);
  assert.deepEqual((await pages.search('cafe creme')).hits.map((h) => h.key), ['c'], 'accents do not matter');
  assert.deepEqual((await pages.search('CAFÉ')).hits.map((h) => h.key), ['c'], 'nor case');
  assert.deepEqual((await pages.search('东京')).hits.map((h) => h.key), ['d']);
  assert.deepEqual((await pages.search('qu*')).hits.map((h) => h.key), ['a'], 'a word’s start');
  assert.deepEqual((await pages.search('"brown fox"')).hits.map((h) => h.key), ['a']);
  assert.deepEqual((await pages.search('"fox brown"')).hits.map((h) => h.key), [], 'a phrase in its order');
  assert.deepEqual((await pages.search('"dog jumps"')).hits.map((h) => h.key), [], 'not across two pieces of text');
  await pages.set('a', 'A slow red fox');
  assert.deepEqual((await pages.search('quick')).hits.map((h) => h.key), [], 'the old words are gone');
  assert.deepEqual((await pages.search('slow fox')).hits.map((h) => h.key), ['a']);
  await pages.delete('b');
  assert.equal(await pages.get('b'), undefined);
  assert.deepEqual((await pages.search('dog')).hits, []);
  const other = await reopen(m, { name: 'notes' });
  assert.deepEqual((await other.search('fox')).hits.map((h) => [h.key, h.value]), [['a', 'A slow red fox']]);
  assert.equal((await other.stats()).entries, 3);
  assert.deepEqual(pagesWords('Don’t STOP, naïve café!'), ['don’t', 'stop', 'naive', 'cafe']);
});

// The KJV as one JSON file (KJV_JSON=…): a large real book to import and search; skipped without it.
const KJV = process.env.KJV_JSON ?? '';
test('the whole KJV: import without blocking, then look up and search', { skip: !KJV || !existsSync(KJV) }, async () => {
  const kjv = JSON.parse(readFileSync(KJV, 'utf8'));
  const entries = [];
  for (const b of kjv.books) for (const c of b.chapters) for (const v of c.verses) entries.push([`${b.book} ${c.chapter}:${v.verse}`, v.text]);
  for (const passphrase of ['', 'kjv secret']) {
    const m = mesh();
    const pages = await reopen(m, { name: 'kjv', passphrase });
    // The longest time the event loop was held while importing.
    let last = Date.now(), worst = 0;
    const tick = setInterval(() => { const now = Date.now(); worst = Math.max(worst, now - last); last = now; }, 5);
    const t0 = Date.now();
    await pages.setMany(entries);
    clearInterval(tick);
    const took = Date.now() - t0;
    const s = await pages.stats();
    console.log(`  ${passphrase ? 'encrypted' : 'plain'}: ${entries.length} verses in ${took} ms; ${s.pages} pages, ${s.indexEntries} index entries in ${s.indexPages} pages; longest hold ${worst} ms`);
    assert.equal(s.entries, 31102);
    assert.ok(worst < 100, `the page is never held long (${worst} ms)`);
    const other = await reopen(m, { name: 'kjv', passphrase });
    assert.match(await other.get('John 3:16'), /^For God so loved the world/);
    const r = await other.search('"loved the world"');
    console.log(`  "loved the world": ${r.total} found in ${r.ms} ms: ${r.hits.map((h) => h.key).join(', ')}`);
    assert.ok(r.hits.some((h) => h.key === 'John 3:16'));
    const shepherd = await other.search('lord shepherd');
    assert.equal(shepherd.hits[0].key, 'Psalms 23:1', 'best first');
    const pre = await other.search('begat*');
    assert.ok(pre.total > 100);
  }
});
