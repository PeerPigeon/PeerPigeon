// Run in a fresh Node process by tests/node-webrtc.test.mjs (spec/mesh.md §9.1): no WebRTC globals set up
// by hand, two PeerPigeonNodes on a local relay (federation off), a broadcast and an encrypted direct
// message between them. Prints one JSON line with the result.
import { PeerPigeonNode } from '../../dist/index.js';

const relay = process.argv[2];
const out = (o) => { console.log(JSON.stringify(o)); process.exit(0); };
const before = typeof globalThis.RTCPeerConnection;
setTimeout(() => out({ ok: false, why: 'timeout', before }), 40_000).unref();

const make = () => new PeerPigeonNode({ networkId: 'node-webrtc-test', sessionId: 'room', signalingServer: relay, automaticSignalingServer: false, relayDirectory: false, storage: false });
const a = make();
const b = make();
const got = { broadcast: null, direct: null };
b.on('message', (m) => {
  if (m.local) return;
  if (m.data?.text === 'hello, everyone') got.broadcast = m.data.text;
  if (m.kind === 'direct' && m.encrypted && m.data === 'just you') got.direct = m.data;
});
await a.start();
await b.start();
const bId = b.getClientId();
for (let i = 0; i < 300 && !a.getConnectedPeers().includes(bId); i++) await new Promise((r) => setTimeout(r, 100));
const linked = a.getConnectedPeers().includes(bId);
a.broadcast({ text: 'hello, everyone' });
await a.sendEncryptedDirect(bId, 'just you').catch((e) => { got.directError = String(e?.message || e); });
for (let i = 0; i < 100 && !(got.broadcast && got.direct); i++) await new Promise((r) => setTimeout(r, 100));
out({ ok: linked && !!got.broadcast && !!got.direct, before, after: typeof globalThis.RTCPeerConnection, linked, ...got });
