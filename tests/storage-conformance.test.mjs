// Conformance with spec/storage.md: the formats a server sees and checks. Behaviour (who may write,
// clears, placement) is held by the other storage tests; see spec/storage.md §12.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';

import {
  ownedRoomOf, validRoom, blobAddress, sealBlob, openBlob, statsText, grantText, revokeText, visitorOf,
  STORAGE_REPLICAS, MAX_BLOB_BYTES, STORAGE_SERVER_NETWORK, STORAGE_SERVER_ROOM, STORAGE_SERVER_ROLE,
} from '../dist/index.js';

const sha = (text) => createHash('sha256').update(text).digest('hex');

test('§1, §8.1: servers are found in peerpigeon-storage/servers with the role storage, three to a room', () => {
  assert.equal(STORAGE_SERVER_NETWORK, 'peerpigeon-storage');
  assert.equal(STORAGE_SERVER_ROOM, 'servers');
  assert.equal(STORAGE_SERVER_ROLE, 'storage');
  assert.equal(STORAGE_REPLICAS, 3);
});

test('§7.5: an owned room is o + sha256("pp-ss-owned-room-v1:" + owner)', async () => {
  const owner = 'abc.def';
  assert.equal(await ownedRoomOf(owner), `o${sha(`pp-ss-owned-room-v1:${owner}`)}`);
});

test('§7.5: a room id is 64 hex, or o and 64 hex, and nothing else', () => {
  const hex = sha('room');
  assert.ok(validRoom(hex));
  assert.ok(validRoom(`o${hex}`));
  for (const bad of [hex.toUpperCase(), hex.slice(1), `${hex}0`, `x${hex}`, `oo${hex}`, 42, null]) assert.ok(!validRoom(bad), String(bad));
});

test('§10.1, §10.2: the texts an owner signs for stats, a pass and taking it back', () => {
  assert.equal(statsText('srv', 123), 'pp-ss-stats-v1:srv:123');
  assert.equal(grantText('own', 'mem', 0), JSON.stringify(['pp-console-grant', 1, 'own', 'mem', 0]));
  assert.equal(revokeText('srv', 'mem', 5, false), JSON.stringify(['pp-ss-revoke', 1, 'srv', 'mem', 5, false]));
});

test('§10.3: a visitor is sha256("peerpigeon:visitor:v1:" + room + ":" + key), different per room', async () => {
  assert.equal(await visitorOf('r1', 'k'), sha('peerpigeon:visitor:v1:r1:k'));
  assert.notEqual(await visitorOf('r1', 'k'), await visitorOf('r2', 'k'));
});

test('§7 blobs: kept by address sha256("pp-blob-addr-v1:" + hash), sealed so only who knows the hash opens it', async () => {
  const bytes = new TextEncoder().encode('hello pigeon');
  const hash = createHash('sha256').update(bytes).digest('hex');
  const { hash: h, address, sealed } = await sealBlob(bytes);
  assert.equal(h, hash);
  assert.equal(address, sha(`pp-blob-addr-v1:${hash}`));
  assert.equal(await blobAddress(hash), address);
  assert.notDeepEqual([...sealed.slice(0, bytes.length)], [...bytes]);
  assert.deepEqual([...(await openBlob(hash, sealed))], [...bytes]);
  assert.equal(await openBlob(sha('other'), sealed), null);
  assert.equal((await sealBlob(bytes)).address, address, 'the same content is kept once');
  assert.equal(MAX_BLOB_BYTES, 160 * 1024);
});
