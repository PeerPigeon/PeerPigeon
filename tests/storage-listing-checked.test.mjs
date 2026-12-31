import assert from 'node:assert/strict';
import test from 'node:test';
import { PeerPigeonStorage, StorageServerLink, StorageServer, STORAGE_SERVER_ROLE } from '../dist/index.js';
import { generateRandomPair } from 'unsea';
import { makeScope, serverId, settle } from './wrote-helpers.mjs';

test('§3.5 a listing leaves out a server\'s record that a read refuses (unsigned, in a signed room)', async () => {
  const scope = makeScope();
  await new StorageServer(scope.node(serverId(), STORAGE_SERVER_ROLE)).start();
  const open = async (signingKeys) => {
    const s = new PeerPigeonStorage({ sessionId: 'lobby', userId: serverId(), peerId: serverId(), fold: false, signingKeys });
    await s.init();
    const link = new StorageServerLink(scope.node(serverId()));
    await s.attachServers(link); await link.start(); await settle();
    return s;
  };
  const a = await open(await generateRandomPair());
  const stranger = await open(null);
  await a.put('public', 'real', 1, { waitForServers: true });
  await a.put('frozen', 'kept', 1, { waitForServers: true });
  await stranger.put('public', 'fake', 2, { waitForServers: true });
  const b = await open(await generateRandomPair());
  assert.equal(await b.get('public', 'fake'), null, 'a read refuses it');
  assert.deepEqual((await b.list('public')).map((r) => r.key), ['real'], 'and so does a listing');
  assert.deepEqual((await b.list('frozen')).map((r) => r.key), ['kept'], 'a signed write-once record is still listed');
  for (const s of [a, b, stranger]) await s.close();
});
