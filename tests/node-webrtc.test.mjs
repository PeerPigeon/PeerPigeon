// spec/mesh.md §9: WebRTC in Node without setup, and a clear error when there is none.
import assert from 'node:assert/strict';
import test from 'node:test';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { ensureNodeWebRtc } from '../dist/index.js';

async function withoutGlobals(names, fn) {
  const saved = Object.fromEntries(names.map((n) => [n, globalThis[n]]));
  for (const n of names) delete globalThis[n];
  try { return await fn(); } finally { for (const n of names) { if (saved[n] === undefined) delete globalThis[n]; else globalThis[n] = saved[n]; } }
}
const missing = async () => { throw new Error('Cannot find package'); };

test('§9.2 with no WebRTC to be had, the error says so and names werift', async () => {
  await withoutGlobals(['RTCPeerConnection'], async () => {
    await assert.rejects(ensureNodeWebRtc({ force: true, importModule: missing }), /needs WebRTC[\s\S]*npm install werift/);
  });
});

test('§9.3 with no WebSocket to be had, the error says so and names ws', async () => {
  await withoutGlobals(['WebSocket', 'RTCPeerConnection'], async () => {
    await assert.rejects(ensureNodeWebRtc({ force: true, importModule: missing }), /needs WebSocket[\s\S]*npm install ws/);
  });
});

test('§9.1 an RTCPeerConnection already there is kept', async () => {
  const mine = class MyPeerConnection {};
  await withoutGlobals(['RTCPeerConnection'], async () => {
    globalThis.RTCPeerConnection = mine;
    await ensureNodeWebRtc({ force: true, importModule: missing });
    assert.equal(globalThis.RTCPeerConnection, mine);
  });
});

test('§9.1 werift is installed as the globals when there is no RTCPeerConnection', async () => {
  await withoutGlobals(['RTCPeerConnection', 'RTCSessionDescription', 'RTCIceCandidate'], async () => {
    await ensureNodeWebRtc({ force: true });
    assert.equal(typeof globalThis.RTCPeerConnection, 'function');
    assert.equal(typeof globalThis.RTCSessionDescription, 'function');
  });
});

async function freePort() {
  return new Promise((resolve) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); }); });
}

test('§9.1 two nodes in a fresh Node process link and message with no setup', { timeout: 90_000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'pp-node-webrtc-'));
  const port = await freePort();
  // A relay on this machine only: federation, punching and direct connections off (no public relays).
  const relay = spawn(process.execPath, ['node_modules/freertc/scripts/node-relay.mjs'], {
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), FREERTC_DATA_DIR: dir, FREERTC_FEDERATION: 'off', FREERTC_PUNCH: 'off', FREERTC_DIRECT: 'off', FREERTC_OPEN_PORT: 'off', FREERTC_LAN: 'off' },
    stdio: 'ignore',
  });
  try {
    for (let i = 0; i < 100; i++) {
      if (await fetch(`http://127.0.0.1:${port}/health`).then((r) => r.ok).catch(() => false)) break;
      await new Promise((r) => setTimeout(r, 150));
    }
    const result = await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, ['tests/fixtures/node-two-peers.mjs', `ws://127.0.0.1:${port}/ws`], { stdio: ['ignore', 'pipe', 'pipe'] });
      let out = ''; let err = '';
      child.stdout.on('data', (d) => { out += d; });
      child.stderr.on('data', (d) => { err += d; });
      child.on('exit', () => {
        const line = out.trim().split('\n').reverse().find((l) => l.startsWith('{'));
        if (!line) return reject(new Error(`no result:\n${out}\n${err}`));
        resolve(JSON.parse(line));
      });
    });
    assert.equal(result.before, 'undefined', 'the process started without RTCPeerConnection');
    assert.equal(result.after, 'function');
    assert.equal(result.linked, true, JSON.stringify(result));
    assert.equal(result.broadcast, 'hello, everyone', JSON.stringify(result));
    assert.equal(result.direct, 'just you', JSON.stringify(result));
  } finally {
    const exited = new Promise((r) => relay.once('exit', r));
    relay.kill('SIGTERM');
    await exited;
    await rm(dir, { recursive: true, force: true, maxRetries: 5 });
  }
});
