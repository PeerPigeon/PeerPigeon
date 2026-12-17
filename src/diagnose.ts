/**
 * node.diagnose(): one report of what a node has and where it is stuck (spec/mesh.md §10).
 * Safe to paste anywhere: no IP addresses, no keys (§10.2).
 */
import { webRtcSource } from './node-webrtc.js';

export type IceKind = 'host' | 'srflx' | 'prflx' | 'relay';

export type PeerPigeonDiagnosis = {
  ok: boolean;
  at: string;
  runtime: { environment: 'browser' | 'node' | 'other'; version: string | null };
  webrtc: { available: boolean; source: 'browser' | 'werift' | 'app' | 'none' };
  websocket: { available: boolean };
  relay: { url: string; name: string; connected: boolean; paused: boolean };
  ice: { checked: boolean; candidates: Record<IceKind, number>; ms: number; timedOut: boolean; error: string | null };
  encryption: { enabled: boolean; ready: boolean };
  storage: { enabled: boolean };
  peers: { id: string | null; discovered: number; connected: number; connectedIds: string[] };
  problems: string[];
};

export type DiagnoseInput = {
  relayUrl: string;
  relayName: string;
  relayConnected: boolean;
  relayPaused: boolean;
  cryptoEnabled: boolean;
  cryptoReady: boolean;
  storageEnabled: boolean;
  peerId: string | null;
  discovered: string[];
  connected: string[];
  iceServers: RTCIceServer[] | null;
  started: boolean;
};

const DEFAULT_STUN: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }];

const IPV4 = /\b\d{1,3}(?:\.\d{1,3}){3}\b/g;
const IPV6_HOST = /\[[0-9a-f:.]+\]/gi;
/** A relay URL or name with any IP address in it replaced (§10.2); host names are kept. */
export function withoutAddresses(text: string): string {
  return String(text || '').replace(IPV6_HOST, '[address]').replace(IPV4, '<address>');
}

function runtime(): PeerPigeonDiagnosis['runtime'] {
  const p = (globalThis as { process?: { versions?: { node?: string } } }).process;
  if (typeof (globalThis as { window?: unknown }).window !== 'undefined') {
    return { environment: 'browser', version: (globalThis as { navigator?: { userAgent?: string } }).navigator?.userAgent ?? null };
  }
  if (typeof p?.versions?.node === 'string') return { environment: 'node', version: p.versions.node };
  return { environment: 'other', version: null };
}

/** Gather ICE candidates once and count them by kind; the addresses are never kept (§10.2). */
export async function checkIce(iceServers: RTCIceServer[] | null, timeoutMs = 5_000): Promise<PeerPigeonDiagnosis['ice']> {
  const candidates: Record<IceKind, number> = { host: 0, srflx: 0, prflx: 0, relay: 0 };
  const started = Date.now();
  const Pc = (globalThis as { RTCPeerConnection?: new (c?: RTCConfiguration) => RTCPeerConnection }).RTCPeerConnection;
  if (typeof Pc !== 'function') return { checked: false, candidates, ms: 0, timedOut: false, error: 'no WebRTC' };
  let pc: RTCPeerConnection | null = null;
  let timedOut = false;
  try {
    pc = new Pc({ iceServers: iceServers ?? DEFAULT_STUN });
    const done = new Promise<void>((resolve) => {
      const timer = setTimeout(() => { timedOut = true; resolve(); }, timeoutMs);
      (timer as { unref?: () => void }).unref?.();
      pc!.addEventListener('icecandidate', (event: RTCPeerConnectionIceEvent) => {
        const line = event.candidate?.candidate ?? '';
        if (!event.candidate || !line) { clearTimeout(timer); resolve(); return; }
        const kind = / typ (host|srflx|prflx|relay)\b/.exec(line)?.[1] as IceKind | undefined;
        if (kind) candidates[kind] += 1;
      });
      pc!.addEventListener('icegatheringstatechange', () => {
        if (pc!.iceGatheringState === 'complete') { clearTimeout(timer); resolve(); }
      });
    });
    pc.createDataChannel('peerpigeon-diagnose');
    // Some WebRTC stacks (werift) gather inside setLocalDescription: the timeout covers that too (§10.3).
    const gather = (async () => { await pc!.setLocalDescription(await pc!.createOffer()); await done; })();
    gather.catch(() => { /* reported below if it finishes first */ });
    await Promise.race([gather, done]);
    return { checked: true, candidates, ms: Date.now() - started, timedOut, error: null };
  } catch (error) {
    return { checked: true, candidates, ms: Date.now() - started, timedOut, error: withoutAddresses(String((error as Error)?.message ?? error)) };
  } finally {
    try { pc?.close(); } catch { /* closed */ }
  }
}

export async function buildDiagnosis(input: DiagnoseInput, options: { ice?: boolean; iceTimeoutMs?: number } = {}): Promise<PeerPigeonDiagnosis> {
  const g = globalThis as { WebSocket?: unknown; RTCPeerConnection?: unknown };
  const webrtcAvailable = typeof g.RTCPeerConnection === 'function';
  const ice = options.ice === false || !webrtcAvailable
    ? { checked: false, candidates: { host: 0, srflx: 0, prflx: 0, relay: 0 }, ms: 0, timedOut: false, error: null }
    : await checkIce(input.iceServers, options.iceTimeoutMs ?? 5_000);

  const problems: string[] = [];
  if (!input.started) problems.push('The node has not been started: call start() first.');
  if (!webrtcAvailable) problems.push('No WebRTC here. In Node, install werift (npm install werift); in a browser, use one with WebRTC.');
  if (typeof g.WebSocket !== 'function') problems.push('No WebSocket here: use Node 22 or later, or install ws.');
  if (input.started && !input.relayUrl) problems.push('No relay: check signalingServer, or that a relay answers.');
  else if (input.started && !input.relayConnected && !input.relayPaused) problems.push(`Not connected to the relay ${withoutAddresses(input.relayName || input.relayUrl)}: it may be down or unreachable from here.`);
  if (ice.checked && ice.error) problems.push(`WebRTC could not gather connection candidates: ${ice.error}.`);
  else if (ice.checked && ice.candidates.host + ice.candidates.srflx + ice.candidates.prflx + ice.candidates.relay === 0) problems.push('WebRTC gathered no connection candidates: this network may block it.');
  else if (ice.checked && ice.candidates.srflx === 0 && ice.candidates.relay === 0 && options.ice !== false) problems.push('No public address was found (no STUN answer): peers on other networks may not be able to connect. Peers on this network still can.');
  if (input.cryptoEnabled && !input.cryptoReady) problems.push('Encryption is on but its keys are not ready yet.');
  if (input.started && input.relayConnected && input.discovered.length > 0 && input.connected.length === 0) problems.push(`${input.discovered.length} peer(s) found through the relay, none connected: WebRTC between them is failing (firewall or network).`);

  return {
    ok: problems.length === 0,
    at: new Date().toISOString(),
    runtime: runtime(),
    webrtc: { available: webrtcAvailable, source: webRtcSource() },
    websocket: { available: typeof g.WebSocket === 'function' },
    relay: { url: withoutAddresses(input.relayUrl), name: withoutAddresses(input.relayName), connected: input.relayConnected, paused: input.relayPaused },
    ice,
    encryption: { enabled: input.cryptoEnabled, ready: input.cryptoReady },
    storage: { enabled: input.storageEnabled },
    peers: { id: input.peerId, discovered: input.discovered.length, connected: input.connected.length, connectedIds: input.connected.slice() },
    problems,
  };
}
