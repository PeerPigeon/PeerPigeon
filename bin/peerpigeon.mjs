#!/usr/bin/env node
// npx peerpigeon doctor      what this machine has, and where a node gets stuck (spec/mesh.md §10)
// npx peerpigeon self-test   two nodes on a relay on this machine: link, messages, encryption, storage
//
// Both work with no setup and print plain text (or JSON with --json). Nothing here keeps any data.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createServer } from 'node:net';
import { randomBytes } from 'node:crypto';

const args = process.argv.slice(2);
const command = args.find((a) => !a.startsWith('-')) ?? 'help';
const json = args.includes('--json');
const option = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function help() {
  console.log(`peerpigeon: tools for PeerPigeon (https://docs.peerpigeon.io)

  npx peerpigeon doctor [--relay <ws url>] [--json]
      Start a node, then report: runtime, WebRTC, the relay, an ICE check, encryption, peers,
      and what is wrong, in plain words. Default relay: wss://peer.ooo/ws.

  npx peerpigeon self-test [--json]
      Start a relay on this machine (federation off: nothing leaves it), run two nodes, and check
      linking, a broadcast, an encrypted direct message, a replicated record and a disconnect.

Exit code 0 when everything passed.`);
}

async function loadPeerPigeon() {
  return import(new URL('../dist/index.js', import.meta.url).href);
}

async function freePort() {
  return new Promise((resolve, reject) => {
    const s = createServer();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
  });
}

/** A freertc relay on 127.0.0.1 only: no federation, no public relays, no router ports (freertc §10.4). */
async function startLocalRelay() {
  const require = createRequire(import.meta.url);
  const freertcDir = dirname(require.resolve('freertc/package.json'));
  const dataDir = await mkdtemp(join(tmpdir(), 'peerpigeon-self-test-'));
  const port = await freePort();
  const child = spawn(process.execPath, [join(freertcDir, 'scripts', 'node-relay.mjs')], {
    env: {
      ...process.env,
      HOST: '127.0.0.1', PORT: String(port), FREERTC_DATA_DIR: dataDir,
      FREERTC_FEDERATION: 'off', FREERTC_PUNCH: 'off', FREERTC_DIRECT: 'off', FREERTC_OPEN_PORT: 'off', FREERTC_LAN: 'off',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout.on('data', (d) => { output += d; });
  child.stderr.on('data', (d) => { output += d; });
  let exited = false;
  child.on('exit', () => { exited = true; });
  for (let i = 0; i < 100 && !exited; i++) {
    if (await fetch(`http://127.0.0.1:${port}/health`).then((r) => r.ok).catch(() => false)) {
      return {
        url: `ws://127.0.0.1:${port}/ws`,
        async stop() {
          if (!exited) { const gone = new Promise((r) => child.once('exit', r)); child.kill('SIGTERM'); await gone; }
          await rm(dataDir, { recursive: true, force: true, maxRetries: 5 });
        },
      };
    }
    await sleep(150);
  }
  child.kill('SIGTERM');
  await rm(dataDir, { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
  throw new Error(`the local relay did not start:\n${output.trim().split('\n').slice(-8).join('\n')}`);
}

async function waitFor(check, ms) {
  const until = Date.now() + ms;
  while (Date.now() < until) { if (await check()) return true; await sleep(100); }
  return false;
}

async function selfTest() {
  const results = [];
  const step = async (name, fn) => {
    const t0 = Date.now();
    let ok = false; let detail = '';
    try { const r = await fn(); ok = r !== false; if (typeof r === 'string') detail = r; } catch (error) { detail = String(error?.message ?? error); }
    results.push({ name, ok, ms: Date.now() - t0, detail });
    if (!json) console.log(`${ok ? '✓' : '✗'} ${name} (${Date.now() - t0} ms)${detail && !ok ? `\n    ${detail}` : ''}`);
    return ok;
  };

  let relay = null; let a = null; let b = null;
  try {
    const { PeerPigeonNode } = await loadPeerPigeon();
    if (!json) console.log('PeerPigeon self-test: a relay on this machine and two nodes; nothing leaves this machine.\n');
    if (!(await step('Start a relay on this machine', async () => { relay = await startLocalRelay(); }))) return finish(results);

    const room = `self-test-${randomBytes(4).toString('hex')}`;
    const make = () => new PeerPigeonNode({
      networkId: 'peerpigeon-self-test', sessionId: room,
      signalingServer: relay.url, automaticSignalingServer: false, relayDirectory: false,
      storage: { replicate: ['self-test/'], servers: false },
    });
    a = make(); b = make();
    const inbox = []; const gone = [];
    b.on('message', (m) => { if (!m.local) inbox.push(m); });
    a.on('peerDisconnected', (id) => gone.push(id));

    if (!(await step('Start two nodes (WebRTC, keys, storage)', async () => { await a.start(); await b.start(); }))) return finish(results);
    const bId = b.getClientId();
    if (!(await step('The nodes find each other and link over WebRTC', () => waitFor(() => a.getConnectedPeers().includes(bId), 30_000)))) return finish(results);
    await step('A broadcast reaches the other node', async () => {
      a.broadcast({ text: 'hello, everyone' });
      return waitFor(() => inbox.some((m) => m.kind === 'broadcast' && m.data?.text === 'hello, everyone'), 10_000);
    });
    await step('An encrypted direct message arrives, decrypted', async () => {
      await a.sendEncryptedDirect(bId, 'just you');
      return waitFor(() => inbox.some((m) => m.kind === 'direct' && m.encrypted && m.data === 'just you'), 10_000);
    });
    await step('A signed record replicates to the other node', async () => {
      await a.storage.put('public', 'self-test/1', { text: 'still here tomorrow' });
      return waitFor(async () => (await b.storage.get('public', 'self-test/1'))?.value?.text === 'still here tomorrow', 15_000);
    });
    await step('A node that leaves is noticed', async () => {
      await b.destroy(); b = null;
      return waitFor(() => gone.includes(bId) || !a.getConnectedPeers().includes(bId), 20_000);
    });
  } catch (error) {
    results.push({ name: 'Self-test', ok: false, ms: 0, detail: String(error?.message ?? error) });
    if (!json) console.log(`✗ ${String(error?.message ?? error)}`);
  } finally {
    await b?.destroy().catch(() => {});
    await a?.destroy().catch(() => {});
    await relay?.stop().catch(() => {});
  }
  return finish(results);
}

function finish(results) {
  const ok = results.length > 0 && results.every((r) => r.ok);
  if (json) console.log(JSON.stringify({ ok, results }, null, 2));
  else console.log(`\n${ok ? 'All checks passed.' : 'Some checks failed. `npx peerpigeon doctor` shows more; docs: https://docs.peerpigeon.io/guide/quick-start'}`);
  return ok;
}

async function doctor() {
  const relayUrl = option('--relay') || 'wss://peer.ooo/ws';
  let node = null;
  try {
    const { PeerPigeonNode } = await loadPeerPigeon();
    node = new PeerPigeonNode({
      networkId: 'peerpigeon-doctor', sessionId: `doctor-${randomBytes(4).toString('hex')}`,
      signalingServer: relayUrl, automaticSignalingServer: !option('--relay'), storage: false,
    });
    let startError = null;
    await node.start().catch((error) => { startError = error; });
    // The relay registers a moment after start(); give it up to 8 s before reporting.
    if (!startError) await waitFor(async () => (await node.diagnose({ ice: false })).relay.connected, 8_000);
    const report = await node.diagnose();
    if (startError) { report.problems.unshift(`start() failed: ${String(startError?.message ?? startError)}`); report.ok = false; }
    if (json) console.log(JSON.stringify(report, null, 2));
    else printReport(report);
    return report.ok;
  } finally {
    await node?.destroy().catch(() => {});
  }
}

function printReport(r) {
  const yes = (v) => (v ? 'yes' : 'no');
  const c = r.ice.candidates;
  console.log(`PeerPigeon doctor
  runtime      ${r.runtime.environment} ${r.runtime.version ?? ''}
  WebRTC       ${yes(r.webrtc.available)}${r.webrtc.available ? ` (${r.webrtc.source})` : ''}
  WebSocket    ${yes(r.websocket.available)}
  relay        ${r.relay.name || r.relay.url || 'none'}: ${r.relay.connected ? 'connected' : 'not connected'}
  ICE          ${r.ice.checked ? `${c.host} host, ${c.srflx} public (srflx), ${c.relay} relay, in ${r.ice.ms} ms${r.ice.timedOut ? ' (timed out)' : ''}` : 'not checked'}
  encryption   ${r.encryption.enabled ? (r.encryption.ready ? 'ready' : 'not ready') : 'off'}
  peers        ${r.peers.discovered} found, ${r.peers.connected} connected
`);
  if (r.problems.length) { console.log('Problems:'); for (const p of r.problems) console.log(`  - ${p}`); }
  else console.log('No problems found.');
}

let ok = true;
if (command === 'self-test') ok = await selfTest();
else if (command === 'doctor') ok = await doctor();
else help();
process.exit(ok ? 0 : 1);
