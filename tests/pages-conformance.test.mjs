// Conformance with spec/pages.md: what leaves the device, and how words are indexed.
import assert from 'node:assert/strict';
import { createHash, pbkdf2Sync, createDecipheriv } from 'node:crypto';
import test from 'node:test';

import { PeerPigeonPages, pagesWords, pagesTerm } from '../dist/index.js';

function mesh() {
  const blobs = new Map();
  const records = new Map();
  return {
    blobs: {
      async putBlob(bytes) { blobs.set(createHash('sha256').update(bytes).digest('hex'), new Uint8Array(bytes)); return 1; },
      async getBlob(h) { return blobs.get(h) ?? null; },
    },
    room: {
      async put(_space, key, value) { records.set(key, JSON.parse(JSON.stringify(value))); },
      async get(_space, key) { const v = records.get(key); return v === undefined ? null : { value: v }; },
    },
    stored: blobs,
    records,
  };
}

const open = (key, bytes) => {
  const d = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
  d.setAuthTag(bytes.subarray(bytes.length - 16));
  return JSON.parse(Buffer.concat([d.update(bytes.subarray(12, bytes.length - 16)), d.final()]).toString());
};

test('§2.2, §2.3: plain pages are blobs named by their SHA-256, and the root is { v: 1, enc: false, root }', async () => {
  const m = mesh();
  const p = await new PeerPigeonPages(m.room, m.blobs, { name: 'plain' }).load();
  await p.setMany([['b', 2], ['a', 1]]);
  const top = m.records.get('pages');
  assert.equal(top.v, 1);
  assert.equal(top.enc, false);
  assert.equal(top.root.v, 1);
  assert.equal(top.root.kind, 'peerpigeon-pages');
  assert.equal(top.root.index, 2);
  for (const [h, bytes] of m.stored) assert.equal(createHash('sha256').update(bytes).digest('hex'), h);
  const chunk = JSON.parse(new TextDecoder().decode(m.stored.get(top.root.trees.d.chunks[0].h)));
  const page = JSON.parse(new TextDecoder().decode(m.stored.get(chunk.pages[0].h)));
  assert.deepEqual(page.e, [['a', 1], ['b', 2]], '§1.2 sorted by key');
});

test('§3.1, §3.3: a passphrase key is PBKDF2-SHA-256 x210000, salt "peerpigeon-pages-v1|" + name; blobs are iv ‖ ciphertext', async () => {
  const m = mesh();
  const p = await new PeerPigeonPages(m.room, m.blobs, { name: 'secret-notes', passphrase: 'correct horse' }).load();
  await p.set('k', 'hidden words');
  const key = pbkdf2Sync('correct horse', 'peerpigeon-pages-v1|secret-notes', 210_000, 32, 'sha256');
  const top = m.records.get('pages');
  assert.equal(top.enc, true);
  const root = open(key, Buffer.from(top.d, 'base64'));
  assert.equal(root.kind, 'peerpigeon-pages');
  for (const bytes of m.stored.values()) {
    assert.ok(!Buffer.from(bytes).toString().includes('hidden'), 'no plain text leaves the device');
    open(key, Buffer.from(bytes));
  }
});

test('§3.2: a secret key is SHA-256("peerpigeon-pages-key-v1|" + name + "|" + secret)', async () => {
  const m = mesh();
  const p = await new PeerPigeonPages(m.room, m.blobs, { name: 'room-x', secret: 'abc123' }).load();
  await p.set('k', 1);
  const key = createHash('sha256').update('peerpigeon-pages-key-v1|room-x|abc123').digest();
  assert.equal(open(key, Buffer.from(m.records.get('pages').d, 'base64')).kind, 'peerpigeon-pages');
});

test('§3.4: the wrong passphrase fails, it does not return data', async () => {
  const m = mesh();
  await (await new PeerPigeonPages(m.room, m.blobs, { name: 'n', passphrase: 'right' }).load()).set('k', 1);
  await assert.rejects(new PeerPigeonPages(m.room, m.blobs, { name: 'n', passphrase: 'wrong' }).load());
});

test('§4.1: a word is NFKD, marks off, lower case, NFC, at most 64 characters', () => {
  assert.equal(pagesTerm('Café'), 'cafe');
  assert.equal(pagesTerm('ﬁne'), 'fine');
  assert.equal(pagesTerm('x'.repeat(100)).length, 64);
  assert.deepEqual(pagesWords('The QUICK, brown fox.'), ['the', 'quick', 'brown', 'fox']);
});

test('§4.2, §4.4, §4.6: a phrase never runs across two strings; every word must be there', async () => {
  const m = mesh();
  const p = await new PeerPigeonPages(m.room, m.blobs, { name: 's' }).load();
  await p.setMany([['one', ['loved the', 'world']], ['two', 'God so loved the world'], ['three', 'loved']]);
  assert.deepEqual((await p.search('"loved the world"')).hits.map((h) => h.key), ['two']);
  assert.deepEqual((await p.search('loved world')).hits.map((h) => h.key).sort(), ['one', 'two']);
  assert.deepEqual((await p.search('lov*')).hits.map((h) => h.key).sort(), ['one', 'three', 'two']);
});

test('§4.5: search on a store without an index is an error', async () => {
  const m = mesh();
  const p = await new PeerPigeonPages(m.room, m.blobs, { name: 'n', search: false }).load();
  await p.set('k', 'words');
  await assert.rejects(p.search('words'));
});
