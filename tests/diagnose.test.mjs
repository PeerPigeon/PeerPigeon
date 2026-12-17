// spec/mesh.md §10: node.diagnose().
import assert from 'node:assert/strict';
import test from 'node:test';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { PeerPigeonNode, checkIce, withoutAddresses } from '../dist/index.js';

async function freePort() {
  return new Promise((resolve) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); }); });
}
async function localRelay() {
  const dir = await mkdtemp(join(tmpdir(), 'pp-diagnose-'));
  const port = await freePort();
  const child = spawn(process.execPath, ['node_modules/freertc/scripts/node-relay.mjs'], {
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), FREERTC_DATA_DIR: dir, FREERTC_FEDERATION: 'off', FREERTC_PUNCH: 'off', FREERTC_DIRECT: 'off', FREERTC_OPEN_PORT: 'off', FREERTC_LAN: 'off' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 100; i++) {
    if (await fetch(`http://127.0.0.1:${port}/health`).then((r) => r.ok).catch(() => false)) break;
    await new Promise((r) => setTimeout(r, 150));
  }
  return {
    url: `ws://127.0.0.1:${port}/ws`,
    async stop() { const gone = new Promise((r) => child.once('exit', r)); child.kill('SIGTERM'); await gone; await rm(dir, { recursive: true, force: true, maxRetries: 5 }); },
  };
}
const waitFor = async (fn, ms) => { const until = Date.now() + ms; while (Date.now() < until) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };
const makeNode = (url, room) => new PeerPigeonNode({ networkId: 'diagnose-test', sessionId: room, signalingServer: url, automaticSignalingServer: false, relayDirectory: false, storage: false });

test('§10.1 diagnose() before start resolves, with a problem saying so', async () => {
  const node = makeNode('ws://127.0.0.1:9/ws', 'never');
  const report = await node.diagnose({ ice: false });
  assert.equal(report.ok, false);
  assert.ok(report.problems.some((p) => /not been started/.test(p)), report.problems.join(' | '));
  await node.destroy().catch(() => {});
});

test('§10.1 §10.2 two linked nodes: ok, no problems, and no address or key in the report', { timeout: 90_000 }, async () => {
  const relay = await localRelay();
  const room = `r${Date.now()}`;
  const a = makeNode(relay.url, room);
  const b = makeNode(relay.url, room);
  try {
    await a.start(); await b.start();
    assert.ok(await waitFor(() => a.getConnectedPeers().includes(b.getClientId()), 40_000), 'the nodes linked');
    const report = await a.diagnose({ ice: false });
    assert.deepEqual(report.problems, []);
    assert.equal(report.ok, true);
    assert.equal(report.relay.connected, true);
    assert.equal(report.webrtc.available, true);
    assert.equal(report.encryption.ready, true);
    assert.equal(report.peers.connected, 1);
    const text = JSON.stringify(report);
    assert.doesNotMatch(text, /\b\d{1,3}(\.\d{1,3}){3}\b/, 'an IPv4 address in the report');
    const keys = a.getKeyPair();
    for (const k of [keys.pub, keys.priv, keys.epub, keys.epriv].filter(Boolean)) assert.ok(!text.includes(k), 'a key in the report');
  } finally {
    await b.destroy().catch(() => {}); await a.destroy().catch(() => {});
    await relay.stop();
  }
});

test('§10.1 a relay that is not there is named as the problem', { timeout: 30_000 }, async () => {
  const port = await freePort();
  const node = makeNode(`ws://127.0.0.1:${port}/ws`, 'nobody');
  try {
    await node.start().catch(() => {});
    await new Promise((r) => setTimeout(r, 1500));
    const report = await node.diagnose({ ice: false });
    assert.equal(report.ok, false);
    assert.ok(report.problems.some((p) => /relay/i.test(p)), report.problems.join(' | '));
    assert.doesNotMatch(JSON.stringify(report), /127\.0\.0\.1/);
  } finally { await node.destroy().catch(() => {}); }
});

test('§10.2 addresses are taken out of text, host names kept', () => {
  assert.equal(withoutAddresses('ws://127.0.0.1:8788/ws'), 'ws://<address>:8788/ws');
  assert.equal(withoutAddresses('webrtc-direct://203.0.113.9:9443/sha256/ab'), 'webrtc-direct://<address>:9443/sha256/ab');
  assert.equal(withoutAddresses('ws://[::1]:8788/ws'), 'ws://[address]:8788/ws');
  assert.equal(withoutAddresses('wss://peer.ooo/ws'), 'wss://peer.ooo/ws');
});

test('§10.3 the ICE check gives up at its timeout and counts candidates by kind only', { timeout: 20_000 }, async () => {
  const t0 = Date.now();
  // A STUN server that never answers: gathering can't finish on its own.
  const ice = await checkIce([{ urls: 'stun:127.0.0.1:9' }], 1_000);
  assert.ok(Date.now() - t0 < 4_000, `took ${Date.now() - t0} ms`);
  assert.equal(ice.checked, true);
  assert.deepEqual(Object.keys(ice.candidates).sort(), ['host', 'prflx', 'relay', 'srflx']);
  assert.doesNotMatch(JSON.stringify(ice), /\b\d{1,3}(\.\d{1,3}){3}\b/);
});

test('§10.3 with { ice: false } no ICE check is run', async () => {
  const node = makeNode('ws://127.0.0.1:9/ws', 'x');
  const report = await node.diagnose({ ice: false });
  assert.equal(report.ice.checked, false);
  await node.destroy().catch(() => {});
});

test('§10 note: `peerpigeon self-test` passes on this machine and reports JSON', { timeout: 120_000 }, async () => {
  const result = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['bin/peerpigeon.mjs', 'self-test', '--json'], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.on('exit', (code) => { try { resolve({ code, report: JSON.parse(out.slice(out.indexOf('{'))) }); } catch (e) { reject(new Error(out)); } });
  });
  assert.equal(result.code, 0, JSON.stringify(result.report, null, 1));
  assert.equal(result.report.ok, true);
  assert.equal(result.report.results.length, 7);
});
