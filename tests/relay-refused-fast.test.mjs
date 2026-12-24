// A relay that refuses before registering this peer (Cloudflare's daily limit answers 429; a closed port
// refuses) is left at once for the next listed relay, not after the 12 s acknowledgement wait.
// Dec 24, 2026: two such waits put 26 s before a page reached the relay that answered. Local only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { createServer as createHttpServer } from 'node:http';
import { PeerPigeonNode } from '../dist/index.js';

const freePort = () => new Promise((resolve) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); }); });

test('a relay that refuses is left at once for the next listed relay', { timeout: 60_000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'pp-refused-'));
  const port = await freePort();
  const relay = spawn(process.execPath, ['node_modules/freertc/scripts/node-relay.mjs'], {
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), FREERTC_DATA_DIR: dir, FREERTC_FEDERATION: 'off', FREERTC_PUNCH: 'off', FREERTC_DIRECT: 'off', FREERTC_OPEN_PORT: 'off', FREERTC_LAN: 'off' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 100; i++) {
    if (await fetch(`http://127.0.0.1:${port}/health`).then((r) => r.ok).catch(() => false)) break;
    await new Promise((r) => setTimeout(r, 150));
  }
  // What Cloudflare answered every request with on Dec 24 once the free daily limit ran out: 429.
  const limited = createHttpServer((req, res) => { res.writeHead(429, { 'content-type': 'text/html' }); res.end('error code: 1027'); });
  limited.on('upgrade', (req, socket) => { socket.end('HTTP/1.1 429 Too Many Requests\r\ncontent-length: 0\r\n\r\n'); });
  await new Promise((r) => limited.listen(0, '127.0.0.1', r));
  const refusing = `ws://127.0.0.1:${limited.address().port}/ws`;
  // By name, so the ranking does not put it first as a relay on this machine (ws://127.0.0.1 ranks first).
  const answering = `ws://localhost:${port}/ws`;
  // The page orders relays by closeness of the room to each relay's ID, so a page may try the answering
  // relay first; each attempt uses another room.
  // Pages are made until one tries the refusing relay first, which is the case this test is about.
  let node = null;
  try {
    for (let attempt = 0; attempt < 12; attempt++) {
      const candidate = new PeerPigeonNode({
        networkId: 'refused-fast', sessionId: `room-${attempt}`, signalingServer: refusing, signalingServers: [answering],
        automaticSignalingServer: true, relayDirectory: false, storage: false, minPeers: 0, maxPeers: 2,
      });
      const log = [];
      let started = Date.now();
      candidate.mesh.on('signaling:log', (e) => log.push(((Date.now() - started) / 1000).toFixed(1) + ' ' + String(e?.message ?? e).slice(0, 160)));
      const order = new Promise((resolve) => candidate.mesh.on('signaling:log', (e) => {
        const m = String(e?.message ?? ''); if (m.startsWith('[signal] close federated relays ')) resolve(m.slice(32).split(' -> ')[0]);
      }));
      const registered = new Promise((resolve) => candidate.mesh.on('signaling:connected', ({ signalingServer }) => resolve(signalingServer)));
      started = Date.now();
      await candidate.start();
      if (await order !== refusing) { await candidate.destroy().catch(() => {}); continue; }
      node = candidate;
      const url = await Promise.race([registered, new Promise((r) => setTimeout(() => r(null), 10_000))]);
      assert.equal(url, answering, 'registered on the relay that answers\n' + log.join('\n'));
      assert.ok(Date.now() - started < 3_000, `took ${Date.now() - started} ms; the refusing relay must not cost the 12 s wait`);
      break;
    }
    assert.ok(node, 'a page tried the refusing relay first');
  } finally {
    await node?.destroy().catch(() => {});
    await new Promise((r) => limited.close(r));
    const gone = new Promise((r) => relay.once('exit', r)); relay.kill('SIGTERM'); await gone;
    await rm(dir, { recursive: true, force: true, maxRetries: 5 });
  }
});
