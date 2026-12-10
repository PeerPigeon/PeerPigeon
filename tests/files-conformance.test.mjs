// Conformance with spec/files.md §2.1, §2.2: a shared file's pieces, manifest and id.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';

import { FileShares } from '../dist/index.js';

const sha = (b) => createHash('sha256').update(b).digest('hex');

function host() {
  const sent = [];
  return {
    sent,
    mesh: { getClientId: () => 'me', getConnectedPeers: () => [], on() {}, openSideChannel: () => null },
    gossip: { broadcast(data) { sent.push(data); return 'id'; }, on() {} },
    connectToPeer() {},
  };
}

test('§2.1, §2.2: pieces of 256 KiB, and the id is sha256 of the manifest in field order v, name, size, type, piece, hashes', async (t) => {
  const h = host();
  const files = new FileShares(h);
  t.after(() => files.destroy());
  const bytes = new Uint8Array(256 * 1024 + 10).map((_, i) => i % 251);
  const id = await files.share(new Blob([bytes], { type: 'text/plain' }), 'n'.repeat(300));
  const hashes = [sha(bytes.subarray(0, 262144)), sha(bytes.subarray(262144))];
  const manifest = { v: 1, name: 'n'.repeat(200), size: bytes.length, type: 'text/plain', piece: 262144, hashes };
  assert.equal(id, sha(JSON.stringify(manifest)));
  files.unshare(id);
  assert.ok(h.sent.some((m) => m.__ppType === 'pp-files-have' && m.id === id), '§2.4 announced');
  assert.ok(h.sent.some((m) => m.__ppType === 'pp-files-gone' && m.id === id), '§2.4 gone');
});

test('§2.1: an empty file has one empty piece and the type application/octet-stream', async (t) => {
  const files = new FileShares(host());
  t.after(() => files.destroy());
  const id = await files.share(new Blob([]), 'empty');
  const manifest = { v: 1, name: 'empty', size: 0, type: 'application/octet-stream', piece: 262144, hashes: [sha(new Uint8Array(0))] };
  assert.equal(id, sha(JSON.stringify(manifest)));
  files.unshare(id);
});
