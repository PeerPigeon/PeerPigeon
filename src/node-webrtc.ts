/**
 * WebRTC in Node without setup (spec/mesh.md §9).
 *
 * A browser has RTCPeerConnection and WebSocket. Node has neither RTCPeerConnection nor (before 22)
 * WebSocket, so the first connection failed with "RTCPeerConnection is not defined". Here, in Node only,
 * werift (an optional dependency, installed with PeerPigeon) is loaded and its classes are installed as
 * the browser globals PeerPigeon and the FreeRTC client use. A browser build never loads it: the module
 * names are only known at run time, so bundlers leave them out.
 */
const WEBRTC_GLOBALS = [
  'RTCCertificate', 'RTCDataChannel', 'RTCDataChannelEvent', 'RTCDtlsTransport', 'RTCError', 'RTCIceCandidate',
  'RTCIceTransport', 'RTCPeerConnection', 'RTCPeerConnectionIceEvent', 'RTCSctpTransport', 'RTCSessionDescription',
];

type Importer = (name: string) => Promise<Record<string, unknown>>;

const isNode = (): boolean => {
  const p = (globalThis as { process?: { versions?: { node?: string } } }).process;
  return typeof p?.versions?.node === 'string' && typeof (globalThis as { window?: unknown }).window === 'undefined';
};

// A variable module name, so bundlers don't try to pack werift or ws into a browser build.
const importByName: Importer = (name) => import(/* @vite-ignore */ /* webpackIgnore: true */ name);

let installing: Promise<void> | null = null;
let installedWerift = false;

/** Where this runtime's WebRTC came from (for diagnose(), spec/mesh.md §10). */
export function webRtcSource(): 'browser' | 'werift' | 'app' | 'none' {
  if (typeof (globalThis as { RTCPeerConnection?: unknown }).RTCPeerConnection !== 'function') return 'none';
  if (installedWerift) return 'werift';
  return isNode() ? 'app' : 'browser';
}

/** Make WebRTC (and WebSocket) available in Node; a no-op in a browser or when they are already there. */
export function ensureNodeWebRtc(options: { importModule?: Importer; force?: boolean } = {}): Promise<void> {
  if (!options.force && installing) return installing;
  const run = install(options.importModule ?? importByName, options.force === true);
  if (!options.force) installing = run.catch((error) => { installing = null; throw error; });
  return options.force ? run : installing!;
}

async function install(importModule: Importer, forced: boolean): Promise<void> {
  if (!forced && !isNode()) return;
  const g = globalThis as Record<string, unknown>;

  if (typeof g.WebSocket !== 'function') {
    try {
      g.WebSocket = (await importModule('ws')).WebSocket;
    } catch {
      throw new Error('PeerPigeon needs WebSocket. This Node has none (it comes with Node 22 and later): use Node 22+, or run `npm install ws`.');
    }
  }

  if (typeof g.RTCPeerConnection === 'function') return;
  let werift: Record<string, unknown>;
  try {
    werift = await importModule('werift');
  } catch {
    throw new Error(
      'PeerPigeon needs WebRTC, and this Node has none. Install werift next to peerpigeon: `npm install werift` '
      + '(or set globalThis.RTCPeerConnection to another WebRTC implementation before starting).',
    );
  }
  if (typeof werift.RTCPeerConnection !== 'function') throw new Error('PeerPigeon: werift loaded without RTCPeerConnection');
  for (const name of WEBRTC_GLOBALS) if (g[name] === undefined && werift[name] !== undefined) g[name] = werift[name];
  // werift refuses a candidate pool ("iceCandidatePoolSize > 0 is not supported"), which PeerPigeon asks
  // for: without this no connection ever opens. PigeonFS does the same.
  const Base = werift.RTCPeerConnection as new (config?: Record<string, unknown>) => object;
  installedWerift = true;
  g.RTCPeerConnection = class PeerPigeonNodePeerConnection extends Base {
    constructor(config: Record<string, unknown> = {}) {
      super({ ...config, iceCandidatePoolSize: 0 });
    }
  };
}
