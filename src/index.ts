import { isDirectRelayUrl, lookupDirectRelays, directRelayChannel, directoryRecordUrl, DEFAULT_DIRECTORY_NAME, createPeerIdentity, isPeerIdentity, type PeerIdentity } from 'freertc/client';
import FreeRTCClientAdapter, { type MeshSignaling, isAttentionChangeOnly } from './freertc-client-adapter.js';

/** Payload type of a signaling envelope carried inside a gossip direct frame. */
export const MESH_SIGNAL_PAYLOAD_TYPE = 'pp-signal-v1';

export function isMeshSignalPayload(value: unknown): value is { __ppType: typeof MESH_SIGNAL_PAYLOAD_TYPE; envelope: Record<string, unknown> } {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as { __ppType?: unknown; envelope?: unknown };
  return candidate.__ppType === MESH_SIGNAL_PAYLOAD_TYPE
    && !!candidate.envelope && typeof candidate.envelope === 'object';
}
import { GossipProtocol } from './gossip.js';
import { signAsPeer, signedByPeer } from './peer-sign.js';
import { RelayScoreBook, chooseRelays, type RelayInfo, type RelayKind, type RelayMeasurement } from './relay-choice.js';
export { RelayScoreBook, chooseRelays, roomRoutingKey, relayScore, isHealthy, RELAY_CANDIDATES, RELAY_VIRTUAL_IDS, RELAY_SWITCH_MARGIN, RELAY_SCORE_STORAGE_KEY } from './relay-choice.js';
export type { RelayInfo, RelayKind, RelayMeasurement, SharedRelayScore } from './relay-choice.js';
import type {
  CecrConfigSnapshot,
  CecrStateSnapshot,
  DirectMessage,
  GossipAggregateDeliveryStatus,
  GossipBroadcastOptions,
  GossipDeliveryStatus,
  GossipMessage,
  GossipProtocolOptions,
} from './gossip.js';
import { PeerPigeonStorage } from './storage.js';
import { subtle } from './subtle.js';
import { StorageServerLink, StorageServer, STORAGE_SERVER_NETWORK, STORAGE_SERVER_ROOM, STORAGE_SERVER_ROLE, BLOB_SWARM_TYPE, type SwarmHost } from './storage-servers.js';
export { StorageServerLink, StorageServer, MemoryServerRecordStore, MemoryBlobCache, IndexedDbBlobCache, BLOB_SWARM_TYPE, STORAGE_SERVER_NETWORK, STORAGE_SERVER_ROOM, STORAGE_SERVER_ROLE, STORAGE_REPLICAS, MAX_BLOB_BYTES, sealBlob, openBlob, blobAddress, ownedRoomOf, validRoom, statsText, grantText, revokeText, visitorOf } from './storage-servers.js';
export type { ServerRecord, ServerRecordStore, StorageServerStats, StorageServerOptions, StatsPass, RoomNow } from './storage-servers.js';
export { RoomStats, MemoryRoomStatsStore, packPoints, unpackPoints } from './room-stats.js';
export { ensureNodeWebRtc, webRtcSource } from './node-webrtc.js';
export { checkIce, withoutAddresses } from './diagnose.js';
export type { PeerPigeonDiagnosis, IceKind } from './diagnose.js';
export type { RoomStatsStore, RoomHistory, RoomStatsPoint, MinuteSample, HourSummary, DaySummary } from './room-stats.js';
import type { StorageOptions } from './storage.js';
import { PeerPigeonCryptoProtocol } from './crypto.js';
export { sha1Hex } from './sha1.js';
export { MediaStreams, type MediaPublishOptions, type MediaStreamInfo, type MediaStats } from './media.js';
import { MediaStreams } from './media.js';
export { FileShares, type SharedFileInfo, type FileDownload } from './files.js';
export { WroteBook, WroteList, wroteRootOf, wroteRoomOf, wroteSlotOf, wroteSlotKey, wroteTag, wroteHash, type WroteKeys, type WroteRoot, type Proof } from './wrote.js';
export { PeerPigeonPages, pagesWords, pagesTerm, type PagesOptions, type PagesRange, type PagesHit, type PagesSearchResult, type PagesProgress, type PagesBlobs, type PagesRoom } from './pages.js';
import { PeerPigeonPages, type PagesOptions } from './pages.js';
import { FileShares } from './files.js';
import { ensureNodeWebRtc } from './node-webrtc.js';
import { buildDiagnosis, type PeerPigeonDiagnosis } from './diagnose.js';
import type {
  PeerPigeonCryptoOptions,
  PeerPigeonKeyPair,
  PeerPublicKey,
} from './crypto.js';

// A link into a part of the mesh outside our membership is kept this long
// past maxPeers, so membership can merge across it before trimming.
// How long a merged membership update waits to be forwarded, so updates arriving together go out as one frame.
// A free slot is not refilled from a peer that just shed our link (it was full):
// wait 15 s, doubling to 2 min, before filling again.
// How often a peer not on a local relay checks the DNS directory for one.
const LOCAL_RELAY_CHECK_MS = 60_000;
// A peer a relay says no relay has is not dialled again for this long.
const PEER_GONE_BACKOFF_MS = 60_000;
const FILL_REFUSED_WINDOW_MS = 60_000;
const FILL_BACKOFF_MIN_MS = 15_000;
const FILL_BACKOFF_MAX_MS = 120_000;
// Rebalancing (swapping a link for a closer or needed peer at maxPeers) is
// what keeps a settled mesh churning: each swap costs two links (ours, and
// the one the far end sheds to take us). A link this young is never swapped
// out, and a peer that just swapped waits this long before the next.
const REBALANCE_EDGE_MIN_AGE_MS = 60_000;
const REBALANCE_COOLDOWN_MS = 30_000;
// Each rebalance doubles the wait before the next, up to this: in a capped
// mesh the overlay can never give every peer every neighbour it would like,
// so repairs never run out on their own. Losing a link we did not choose, or
// coming back from a suspension, starts it over.
const REBALANCE_COOLDOWN_MAX_MS = 600_000;
const RENEWAL_FORWARD_MS = 300;
// How long links stay open after a peer says it is leaving, so that frame goes out first.
const LEAVE_FLUSH_MS = 250;
const BRIDGE_GRACE_MS = 8_000;
// At most one such bridge dial this often.
const BRIDGE_DIAL_INTERVAL_MS = 5_000;

export const DEFAULT_SIGNALING_SERVERS = Object.freeze([
  'wss://peer.ooo/ws',
  // No local relay is named here (Dan, Dec 25: hard-coding one is wrong): local relays are found, from the
  // DNS directory and from the relay lists, and asked first (relays spec §2.4).
  'wss://decentralize.ooo/ws',
  'wss://freertc-worker-dev.draeder.workers.dev/ws',
  'wss://oooooooooooooooooooooooooooo.ooo/ws',
]);

export const DEFAULT_CLOSE_SIGNALING_RELAY_COUNT = 4;

// When both peers discover each other at the same time, only the lower stable
// peer ID dials initially. This prevents two simultaneous data channels from
// replacing one another during perfect-negotiation glare (notably in WebKit).
// The other side may still dial after this short grace window so asymmetric
// relay discovery cannot strand the pair.
//
// This grace must NOT equal the 4-second stalled-offer timeout below: when the
// two numbers coincide, the preferred dialer abandons its offer at the exact
// instant the non-preferred side starts dialing, so every retry round begins
// with glare. Keep the grace offset from every negotiation timeout.
const PREFERRED_INITIATOR_GRACE_MS = 5_000;

// Opening a data channel is not enough to prove that a peer is healthy. Older
// clients can replace a newly-open channel during simultaneous negotiation,
// producing an open/close/redial loop. Preserve accumulated dial failures until
// the edge has remained usable for a full maintenance window.
const STABLE_PEER_CONNECTION_MS = 10_000;

// Dial-failure accounting must decay. Browsers reset these counters on every
// tab focus (lifecycle:resume), but a Node peer — the GitPigeon watcher — has
// no lifecycle events, so without decay its failure counts only ever grow and
// it redials the same neighbors at the 30-second ceiling forever.
const DIAL_FAILURE_MEMORY_MS = 60_000;
// Consecutive failed handshakes after which a peer is quarantined rather than
// redialled on the short backoff, and for how long.
const CHRONIC_DIAL_FAILURES = 5;
const CHRONIC_DIAL_QUARANTINE_MS = 5 * 60_000;

// A negotiation that keeps making phase progress (offer answered → ICE
// connected → SCTP/data channel opening) deserves a fresh window per phase,
// but no negotiation may extend itself indefinitely by oscillating.
const NEGOTIATION_TOTAL_BUDGET_MS = 30_000;
// Floors for the per-phase stalled-negotiation deadlines, exported so the
// tests assert the deadlines this file actually keeps rather than numbers
// copied once and left behind. A dead transport is given the shortest window;
// a live handshake (ICE running, or a peer connection whose data channel is
// still opening) gets longer; an offer on the wire is FreeRTC's to give up on
// and gets the longest.
export const NEGOTIATION_DEAD_TRANSPORT_DEADLINE_MS = 4_000;
export const NEGOTIATION_ACTIVE_ICE_DEADLINE_MS = 6_000;
export const NEGOTIATION_OFFER_DEADLINE_MS = 20_000;
// Membership broadcasts are coalesced to one per interval per node.
const MEMBERSHIP_BROADCAST_MIN_INTERVAL_MS = 1_000;
// Asking the signaling relay "who else is here?" costs a billable request, so a
// node that keeps hearing nothing slows down rather than asking every two
// seconds forever. A lone node in a one-machine fleet sits permanently below
// minPeers and would otherwise never stop. Any real news — a fresh candidate, a
// peer connecting, a transport returning — drops the wait back to the floor, so
// the backoff never delays a node that has someone to find.
const DISCOVERY_REFRESH_MIN_MS = 2_000;
const DISCOVERY_REFRESH_MAX_MS = 5 * 60_000;
const LINK_LOG_MAX = 200;
// A link this new whose other end has not yet reported its link count is
// treated as its only one when choosing which link to shed.
const NEEDY_UNREPORTED_MS = 15_000;

// A direct relay (freertc src/direct): webrtc-direct://<ip>:<port>/sha256/<fp>,
// optionally ?tunnel=<its tunnel URL> for when the direct path fails.
/**
 * Whether this runtime can open a direct (WebRTC Direct) relay connection.
 * Opened in Chromium, Node and Safari (27, 2026-10-31: the channel opens in
 * about 0.6 s); Firefox is untested, so it keeps using the other relays.
 */
export function directRelaySupported(): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.userAgent !== 'string') return true;
  return !/Firefox\//.test(navigator.userAgent);
}

function canonicalDirectRelayUrl(value: string): string | null {
  const [base, query = ''] = value.split('?');
  if (!isDirectRelayUrl(base)) return null;
  const params = new URLSearchParams(query);
  const out = new URLSearchParams();
  // lan: the relay's addresses on its own network (a router seldom loops its
  // public address back inside), tried alongside the public one.
  const lan = (params.get('lan') || '').split(',').filter((part) => /^\d{1,3}(\.\d{1,3}){3}:\d{1,5}$/.test(part));
  if (lan.length) out.set('lan', lan.slice(0, 4).join(','));
  const tunnel = params.get('tunnel');
  const canonicalTunnel = tunnel ? canonicalSignalingUrl(tunnel) : null;
  if (canonicalTunnel) out.set('tunnel', canonicalTunnel);
  const text = out.toString();
  return text ? `${base}?${text}` : base;
}

function canonicalSignalingUrl(value: string | null | undefined): string | null {
  const text = String(value || '').trim();
  if (text.startsWith('webrtc-direct://')) return canonicalDirectRelayUrl(text);
  try {
    const url = new URL(text);
    if (url.protocol === 'https:') url.protocol = 'wss:';
    if (url.protocol === 'http:') url.protocol = 'ws:';
    if (url.protocol !== 'wss:' && url.protocol !== 'ws:') return null;
    if (!url.pathname || url.pathname === '/') url.pathname = '/ws';
    url.search = '';
    url.hash = '';
    return url.toString();
  } catch {
    return null;
  }
}

function hexIdBytes(peerId: string): Uint8Array {
  const normalized = String(peerId || '').trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(normalized)) {
    throw new TypeError('Automatic relay selection requires a 256-bit hexadecimal peer ID');
  }
  return Uint8Array.from(
    { length: 32 },
    (_, index) => Number.parseInt(normalized.slice(index * 2, index * 2 + 2), 16)
  );
}

function compareXorDistance(left: Uint8Array, right: Uint8Array, target: Uint8Array): number {
  for (let index = 0; index < target.length; index += 1) {
    const leftDistanceByte = left[index] ^ target[index];
    const rightDistanceByte = right[index] ^ target[index];
    if (leftDistanceByte !== rightDistanceByte) return leftDistanceByte - rightDistanceByte;
  }
  return 0;
}

/** A relay to rank: its URL, and its FreeRTC node ID when known. */
export type SignalingRelayCandidate = string | { url: string; nodeId?: string | null; node_id?: string | null };

const NODE_ID_RE = /^[0-9a-f]{64}$/;
const TUNNEL_NODE_ID_RE = /^\/t\/([0-9a-f]{64})\/ws$/;

/**
 * A relay's ID for ranking: its FreeRTC node ID (the SHA-256 of its signing
 * key, the same ID the relays' Kademlia overlay uses), from the relay list or,
 * for a relay behind NAT, from its tunnel path /t/<node id>/ws. Only a relay
 * whose node ID is unknown falls back to SHA-256(hostname).
 */
async function relayRankingId(url: string, nodeId: string | null | undefined): Promise<Uint8Array> {
  const known = String(nodeId ?? '').trim().toLowerCase();
  const fromPath = TUNNEL_NODE_ID_RE.exec(new URL(url).pathname)?.[1] ?? null;
  const id = NODE_ID_RE.test(known) ? known : fromPath;
  if (id) return hexIdBytes(id);
  const hostname = new URL(url).hostname.toLowerCase();
  const digest = await subtle().digest('SHA-256', new TextEncoder().encode(hostname));
  return new Uint8Array(digest);
}

/** Order relays by node-ID XOR distance to the peer ID (SHA-256(hostname) when a relay's node ID is unknown). */
export async function rankSignalingServersByDistance(
  peerId: string,
  relays: readonly SignalingRelayCandidate[]
): Promise<string[]> {
  const nodeIds = new Map<string, string | null>();
  for (const relay of relays) {
    const url = canonicalSignalingUrl(typeof relay === 'string' ? relay : relay?.url);
    if (!url) continue;
    const nodeId = typeof relay === 'string' ? null : (relay.nodeId ?? relay.node_id ?? null);
    // A URL listed twice keeps whichever entry knew its node ID.
    if (!nodeIds.has(url) || (nodeId && !nodeIds.get(url))) nodeIds.set(url, nodeId);
  }
  if (nodeIds.size === 0) return [];
  const target = hexIdBytes(peerId);
  const scored = await Promise.all(Array.from(nodeIds, async ([url, nodeId]) => (
    { url, nodeId: await relayRankingId(url, nodeId) }
  )));
  scored.sort((left, right) => (
    compareXorDistance(left.nodeId, right.nodeId, target)
    || left.url.localeCompare(right.url)
  ));
  return scored.map(({ url }) => url);
}

/** Choose exactly one relay by node-ID XOR distance to the peer ID. */
export async function selectClosestSignalingServer(
  peerId: string,
  relayUrls: readonly SignalingRelayCandidate[]
): Promise<string> {
  const ranked = await rankSignalingServersByDistance(peerId, relayUrls);
  if (ranked.length === 0) throw new Error('No valid FreeRTC relays are available');
  return ranked[0];
}

type RegistryRelayRecord = {
  url?: string;
  node_id?: string;
  relay_kind?: string;
  reach?: Array<{ via?: string; url?: string }>;
  connections?: number;
  capacity?: number;
};

/** The name each direct relay goes by (its directory record's wss:// name, else its node id), by its direct URL. */
const directRelayNames = new Map<string, string>();

/** An IP address or this machine: never a name to show a person. */
function isAddress(host: string): boolean {
  const h = String(host || '').replace(/^\[|\]$/g, '').toLowerCase();
  return !h || h === 'localhost' || h.endsWith('.local') || h.endsWith('.localhost') || h.includes(':') || /^\d{1,3}(\.\d{1,3}){3}$/.test(h);
}

/** The host of a relay's name when the name is a real host name (not an address, not a bare label); else null. */
function namedHost(name: unknown): string | null {
  if (typeof name !== 'string' || !name) return null;
  try {
    const host = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(name) ? name : `wss://${name}`).hostname;
    return host.includes('.') && !isAddress(host) && !/\d{1,3}(\.\d{1,3}){3}/.test(host) ? host : null;
  } catch {
    return null;
  }
}

/**
 * What a direct relay's directory record names it, for showing: its host name when it has one, else
 * "relay <the first 16 hex of its node id>". A relay with no host name yet announces a label of its
 * own making (an old one: its loopback address and port); that is never shown.
 */
export function relayNameOf(record: { name?: unknown; node_id?: unknown }): string | null {
  const host = namedHost(record?.name);
  if (host) return host;
  return typeof record?.node_id === 'string' && /^[0-9a-f]{16}/i.test(record.node_id) ? `relay ${record.node_id.slice(0, 16).toLowerCase()}` : null;
}

function noteRelayName(url: string, record: { name?: unknown; node_id?: unknown }): string {
  const name = url ? relayNameOf(record) : null;
  if (name) directRelayNames.set(url, name);
  return url;
}

/**
 * A relay as a person reads it: the host name a direct relay goes by when it
 * has one (ef0d4c0a988ec0d2.decentralize.ooo), else its node id; any other
 * relay by the host of its URL, with its port when it is not the usual one.
 * Never an IP address: a relay reached by address alone is "direct relay",
 * and one on this machine or network "local relay".
 */
export function relayDisplayName(url: string): string {
  if (!url) return '';
  const named = directRelayNames.get(canonicalSignalingUrl(url) ?? url) ?? directRelayNames.get(url);
  if (named) return named;
  try {
    const u = new URL(url.replace(/^webrtc-direct:/, 'https:'));
    if (isAddress(u.hostname)) {
      const h = u.hostname.replace(/^\[|\]$/g, '');
      const local = h === 'localhost' || h === '::1' || /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h) || /^f[cde]/i.test(h) || h.endsWith('.local') || h.endsWith('.localhost');
      return local ? 'local relay' : 'direct relay';
    }
    const usual = !u.port || u.port === '443' || u.port === '80';
    return usual ? u.hostname : `${u.hostname}:${u.port}`;
  } catch {
    return 'relay';
  }
}

/**
 * Every relay a bootstrap's registry (/api/v1/relays) lists, plus the
 * bootstrap and fallbacks, with what each says about itself: node ID, kind
 * (a relay behind NAT is local), and whether it can only be reached through
 * its tunnel. The registry request is HTTP-only.
 */
export async function discoverSignalingRelays(options: {
  bootstrapServer: string;
  fallbackServers?: readonly string[];
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  /** DNS relay directory to read direct relays from (default _relays.peer.ooo); false for none. */
  directory?: string | false;
  /** This peer's ID: the relays' registries are asked nearest first (XOR of node IDs). */
  peerId?: string;
}): Promise<RelayInfo[]> {
  // Direct relays come from one DNS-over-HTTPS lookup, read alongside the
  // registry. They are local relays a browser reaches with no cloud relay in
  // the way; a direct entry also falls back to the relay's tunnel.
  const directLookup: Promise<RelayInfo[]> = options.directory === false || !directRelaySupported()
    ? Promise.resolve([])
    : lookupDirectRelays({ name: options.directory || DEFAULT_DIRECTORY_NAME, fetchImpl: options.fetchImpl })
      .then((records) => records.map((record) => ({
        url: noteRelayName(canonicalSignalingUrl(directoryRecordUrl(record)) as string, record),
        nodeId: record.node_id,
        kind: 'local' as RelayKind,
        connections: 0,
        capacity: Number(record.capacity || 0),
        tunnelOnly: false,
      })).filter((relay) => Boolean(relay.url)))
      .catch(() => []);
  // A browser that cannot open direct relays (Safari, Firefox) can still
  // reach a relay on its own machine: browsers let an https page open
  // ws://127.0.0.1, unlike any other plain ws:// address.
  const onThisMachine = typeof globalThis.location !== 'undefined' && !directRelaySupported()
    ? findRelayOnThisMachine(options.fetchImpl)
    : Promise.resolve(null);
  // Whom to ask for the relay list (Dan, Dec 25): the local relays the DNS directory names first, then the
  // configured relays nearest this peer by XOR of node IDs, so one cloud relay being down (429) costs nothing.
  const localNames: string[] = options.directory === false
    ? []
    : await lookupDirectRelays({ name: options.directory || DEFAULT_DIRECTORY_NAME, fetchImpl: options.fetchImpl })
      .then((records) => records.map((record) => canonicalSignalingUrl(String((record as { name?: unknown }).name || '')) || '')
        .filter((url) => url.startsWith('wss://')))
      .catch(() => []);
  const configured = [options.bootstrapServer, ...(options.fallbackServers ?? [])];
  const nearest = options.peerId && /^[0-9a-f]{40,64}$/i.test(options.peerId)
    ? await rankSignalingServersByDistance(options.peerId, configured)
    : configured;
  // Local relays first, then XOR (relays spec §2.4): the DNS directory's, then those an earlier relay list
  // on this device said were local, then the rest nearest the peer id.
  const remembered = rememberedLocalRelays();
  // The local relays themselves by XOR too (Dan, Dec 25: "xor and kademlia still needs to distribute peers on
  // the local relays"), so peers spread over them instead of all asking the first.
  const locals = [...new Set([...localNames, ...remembered])];
  const localFirst = options.peerId && /^[0-9a-f]{40,64}$/i.test(options.peerId) && locals.length > 1
    ? await rankSignalingServersByDistance(options.peerId, locals)
    : locals;
  const registry = await discoverRegistryRelays({ ...options, askOrder: [...localFirst, ...nearest] });
  rememberLocalRelays(registry.filter((relay) => relay.kind === 'local' && !TUNNEL_NODE_ID_RE.test(new URL(relay.url).pathname)).map((relay) => relay.url));
  const fromRegistry = registry.filter((relay) => reachableFromThisPage(relay.url));
  const mine = await onThisMachine;
  if (mine) fromRegistry.unshift(mine);
  // The DNS directory's local relays at their own wss:// address too (its `name`), not only by WebRTC direct:
  // a browser that can't open direct relays (Firefox), or whose direct path fails, still finds them, as
  // PigeonOS's account lookup does (relays spec §2.4; Dan, Dec 25: local relays found, never named in code).
  const named = (options.directory === false ? [] : await lookupDirectRelays({ name: options.directory || DEFAULT_DIRECTORY_NAME, fetchImpl: options.fetchImpl }).catch(() => []))
    .map((record) => ({ url: canonicalSignalingUrl(String((record as { name?: unknown }).name || '')) || '', record }))
    .filter(({ url }) => url.startsWith('wss://') && !fromRegistry.some((relay) => relay.url === url))
    .map(({ url, record }) => ({ url, nodeId: record.node_id, kind: 'local' as RelayKind, connections: 0, capacity: Number(record.capacity || 0), tunnelOnly: false }));
  const direct = await directLookup;
  if (direct.length === 0) return [...fromRegistry, ...named];
  // A relay listed both ways is kept once, as its direct entry.
  const directIds = new Set(direct.map((relay) => relay.nodeId));
  // The named address stays beside the direct one: it is the way in when the direct path fails.
  // A relay listed both ways keeps its direct entry and its own wss:// address (the way in when direct
  // fails); only its tunnel entry goes. Dropping the wss:// one left Node, which may not open the direct
  // path, with only refused cloud relays (Dan, Dec 25).
  return [...direct, ...named, ...fromRegistry.filter((relay) => !directIds.has(relay.nodeId) || !TUNNEL_NODE_ID_RE.test(new URL(relay.url).pathname))];
}

// Relays a relay list said are local (relay_kind local, reached at their own address), kept on this device
// so the next discovery asks them first even before any list answers (relays spec §2.4).
const LOCAL_RELAYS_KEY = 'peerpigeon:local-relays';
let localRelaysInMemory: string[] = [];
function rememberedLocalRelays(): Set<string> {
  let list = localRelaysInMemory;
  try {
    const stored = (globalThis as { localStorage?: Storage }).localStorage?.getItem(LOCAL_RELAYS_KEY);
    if (stored) list = JSON.parse(stored);
  } catch { /* no storage: memory only */ }
  return new Set((Array.isArray(list) ? list : []).map((url) => canonicalSignalingUrl(String(url)) || '').filter((url) => url.startsWith('wss://')));
}
/** Forgets the remembered local relays (tests, or a person clearing what this device learnt). */
export function clearRememberedLocalRelays(): void {
  localRelaysInMemory = [];
  try { (globalThis as { localStorage?: Storage }).localStorage?.removeItem(LOCAL_RELAYS_KEY); } catch { /* memory only */ }
}
function rememberLocalRelays(urls: string[]): void {
  if (urls.length === 0) return;
  const merged = [...new Set([...urls.map((url) => canonicalSignalingUrl(url) || '').filter((url) => url.startsWith('wss://')), ...rememberedLocalRelays()])].slice(0, 32);
  localRelaysInMemory = merged;
  try { (globalThis as { localStorage?: Storage }).localStorage?.setItem(LOCAL_RELAYS_KEY, JSON.stringify(merged)); } catch { /* memory only */ }
}

/**
 * The relay on this machine (node-relay's default port), if one answers a
 * WebSocket. (A fetch of its /health is held to stricter rules: Chromium's
 * private-network checks.)
 */
async function findRelayOnThisMachine(_fetchImpl?: typeof fetch): Promise<RelayInfo | null> {
  const url = 'ws://127.0.0.1:8788/ws';
  const WS = (globalThis as { WebSocket?: typeof WebSocket }).WebSocket;
  if (typeof WS !== 'function') return null;
  const open = await new Promise<boolean>((resolve) => {
    let socket: WebSocket | null = null;
    const timer = setTimeout(() => { try { socket?.close(); } catch { /* ignore */ } resolve(false); }, 1_500);
    try {
      socket = new WS(`${url}?probe=1`);
      socket.onopen = () => { clearTimeout(timer); try { socket?.close(1000, 'probe'); } catch { /* ignore */ } resolve(true); };
      socket.onerror = () => { clearTimeout(timer); resolve(false); };
    } catch {
      clearTimeout(timer);
      resolve(false);
    }
  });
  if (!open) return null;
  const ranking = await relayRankingId(url, null);
  const nodeId = Array.from(ranking, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return { url, nodeId, kind: 'local', connections: 0, capacity: 0, tunnelOnly: false };
}

/**
 * Whether this page may open the relay's URL at all. An https page cannot
 * open a plain ws:// connection except to this machine (browsers block it
 * as mixed content), so a relay at ws://<public ip> is never tried there; a
 * browser reaches such a relay through its direct (WebRTC) address instead.
 */
export function reachableFromThisPage(url: string): boolean {
  const page = (globalThis as { location?: { protocol?: string } }).location;
  if (page?.protocol !== 'https:' || !String(url).startsWith('ws://')) return true;
  try {
    const host = new URL(url).hostname.replace(/^\[|\]$/g, '').toLowerCase();
    return host === 'localhost' || host.endsWith('.localhost') || host === '::1' || /^127\./.test(host);
  } catch {
    return false;
  }
}

async function discoverRegistryRelays(options: {
  bootstrapServer: string;
  fallbackServers?: readonly string[];
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  /** Relays whose registry to ask, in this order (default: the bootstrap, then the fallbacks). */
  askOrder?: readonly string[];
}): Promise<RelayInfo[]> {
  const bootstrap = canonicalSignalingUrl(options.bootstrapServer);
  if (!bootstrap) throw new Error(`Invalid FreeRTC bootstrap URL: ${options.bootstrapServer}`);
  const records = new Map<string, RegistryRelayRecord>([[bootstrap, {}]]);
  for (const fallback of options.fallbackServers ?? []) {
    const normalized = canonicalSignalingUrl(fallback);
    if (normalized && !records.has(normalized)) records.set(normalized, {});
  }
  const timeoutMs = Math.max(250, options.timeoutMs ?? 4_000);
  // The registry is asked of the bootstrap, then of each fallback in turn until one answers: the first
  // bootstrap being down (Dan, Dec 25: peer.ooo answering 429, Cloudflare's daily limit) no longer leaves a
  // page with only the relays it was configured with.
  const askOrder = [...new Set([...(options.askOrder ?? []), ...records.keys()]
    .map((url) => canonicalSignalingUrl(url)).filter((url): url is string => Boolean(url)))];
  for (const relay of askOrder) {
    const registryUrl = new URL(relay);
    if (registryUrl.protocol !== 'wss:' && registryUrl.protocol !== 'ws:') continue;
    if (TUNNEL_NODE_ID_RE.test(registryUrl.pathname)) continue; // a tunnel's path is not a relay's own registry
    registryUrl.protocol = registryUrl.protocol === 'wss:' ? 'https:' : 'http:';
    registryUrl.pathname = '/api/v1/relays';
    registryUrl.search = '';
    registryUrl.hash = '';
    try {
      const response = await Promise.race([
        (options.fetchImpl ?? globalThis.fetch)(registryUrl.toString(), { headers: { Accept: 'application/json' } }),
        new Promise<null>((resolve) => { setTimeout(() => resolve(null), timeoutMs); }),
      ]);
      if (!response?.ok) continue;
      const body = await response.json() as { relays?: Array<RegistryRelayRecord | string> };
      for (const record of Array.isArray(body?.relays) ? body.relays : []) {
        const normalized = canonicalSignalingUrl(typeof record === 'string' ? record : String(record?.url || ''));
        if (!normalized) continue;
        const next = typeof record === 'string' ? {} : record;
        const known = records.get(normalized);
        // What the list says about a relay is kept, also for a configured one (its kind: §2.4), without losing a
        // node id already known.
        records.set(normalized, known ? { ...known, ...next, node_id: next.node_id || known.node_id } : next);
      }
      break;
    } catch {
      // That relay's registry isn't reachable: the next one is asked. The bootstrap and fallbacks stay usable.
    }
  }
  return Promise.all(Array.from(records, async ([url, record]) => {
    const pathId = TUNNEL_NODE_ID_RE.exec(new URL(url).pathname)?.[1] ?? null;
    const nodeId = NODE_ID_RE.test(String(record.node_id ?? '')) ? String(record.node_id) : null;
    const ranking = await relayRankingId(url, nodeId);
    const id = Array.from(ranking, (byte) => byte.toString(16).padStart(2, '0')).join('');
    const reach = Array.isArray(record.reach) ? record.reach : [];
    const kind: RelayKind = record.relay_kind === 'local' || (!record.relay_kind && pathId) ? 'local' : 'cloud';
    return {
      url,
      nodeId: id,
      kind,
      connections: Number(record.connections || 0),
      capacity: Number(record.capacity || 0),
      tunnelOnly: Boolean(pathId) && !reach.some((entry) => entry?.via === 'punch'),
    };
  }));
}

/**
 * Read the public relay registry from one bootstrap, then order the relays.
 * Given a network and room, relays are chosen for the room (chooseRelays:
 * the room's relays, healthy local ones first, then by measured score);
 * otherwise they are ranked by node-ID distance to the peer ID.
 */
export async function discoverClosestSignalingServers(options: {
  bootstrapServer: string;
  peerId: string;
  fallbackServers?: readonly string[];
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  limit?: number;
  network?: string;
  room?: string;
  measurements?: (nodeId: string) => RelayMeasurement | null | undefined;
  previousUrl?: string | null;
  onRelays?: (relays: RelayInfo[]) => void;
  directory?: string | false;
}): Promise<string[]> {
  const limit = Math.max(1, Math.trunc(options.limit ?? DEFAULT_CLOSE_SIGNALING_RELAY_COUNT));
  if (options.network && options.room) {
    const relays = await discoverSignalingRelays(options);
    options.onRelays?.(relays);
    const ordered = await chooseRelays({
      peerId: options.peerId,
      network: options.network,
      room: options.room,
      relays,
      measurements: options.measurements,
      previousUrl: options.previousUrl ? canonicalSignalingUrl(options.previousUrl) : null,
    });
    // Every directory relay stays in the list, whatever the limit: the limit
    // trims the cloud relays, never a local relay this peer could use.
    const chosen = ordered.slice(0, limit);
    for (const url of ordered) {
      if ((url.startsWith('webrtc-direct://') || url.startsWith('ws://127.0.0.1:')) && !chosen.includes(url)) chosen.push(url);
    }
    return chosen;
  }
  const bootstrap = canonicalSignalingUrl(options.bootstrapServer);
  if (!bootstrap) throw new Error(`Invalid FreeRTC bootstrap URL: ${options.bootstrapServer}`);
  const candidates = new Map<string, string | null>([[bootstrap, null]]);
  for (const fallback of options.fallbackServers ?? []) {
    const normalized = canonicalSignalingUrl(fallback);
    if (normalized && !candidates.has(normalized)) candidates.set(normalized, null);
  }

  const registryUrl = new URL(bootstrap);
  registryUrl.protocol = registryUrl.protocol === 'wss:' ? 'https:' : 'http:';
  registryUrl.pathname = '/api/v1/relays';
  registryUrl.search = '';
  registryUrl.hash = '';
  // The timeout RACES the fetch instead of aborting it: Safari logs every
  // aborted fetch as an "access control checks" console error no catch can
  // silence, so a slow registry response is simply ignored and finishes
  // quietly in the background.
  const timeoutMs = Math.max(250, options.timeoutMs ?? 4_000);
  try {
    const response = await Promise.race([
      (options.fetchImpl ?? globalThis.fetch)(registryUrl.toString(), {
        headers: { Accept: 'application/json' },
      }),
      new Promise<null>((resolve) => { setTimeout(() => resolve(null), timeoutMs); }),
    ]);
    if (response?.ok) {
      const body = await response.json() as { relays?: Array<{ url?: string; node_id?: string } | string> };
      for (const record of Array.isArray(body?.relays) ? body.relays : []) {
        const normalized = canonicalSignalingUrl(typeof record === 'string' ? record : String(record?.url || ''));
        if (!normalized || !reachableFromThisPage(normalized)) continue;
        const nodeId = typeof record === 'string' ? null : (record?.node_id ?? null);
        if (!candidates.has(normalized) || (nodeId && !candidates.get(normalized))) candidates.set(normalized, nodeId);
      }
    }
  } catch {
    // The known bootstrap/fallback set remains usable when registry discovery
    // is temporarily unavailable.
  }
  const ranked = await rankSignalingServersByDistance(
    options.peerId,
    Array.from(candidates, ([url, nodeId]) => ({ url, nodeId })),
  );
  return ranked.slice(0, limit);
}

export async function discoverClosestSignalingServer(options: {
  bootstrapServer: string;
  peerId: string;
  fallbackServers?: readonly string[];
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<string> {
  const ranked = await discoverClosestSignalingServers({ ...options, limit: 1 });
  if (ranked.length === 0) throw new Error('No valid FreeRTC relays are available');
  return ranked[0];
}

export interface PartialMeshConfig {
  /**
   * What this peer is, said in its announce (capabilities.role) and listed by
   * relays with it: a short lowercase word, such as 'storage'. Default: none.
   */
  role?: string | null;
  /**
   * How strictly other peers are held to their IDs (freertc's peer identity). 'transition' (default):
   * a peer that has signed is never taken unsigned again, and an older peer's unsigned messages still
   * are. 'required': only signed ones. Switch to 'required' once every peer signs.
   */
  identityMode?: 'transition' | 'required';
  /**
   * Which roles this peer dials on its own: null (default) dials any peer;
   * ['storage'] only peers listed with that role; [] none at all (it still
   * answers dials, and connectToPeer still dials anyone).
   */
  dialRoles?: readonly string[] | null;

  /**
   * Minimum number of peers to maintain connections with
   */
  minPeers?: number;
  
  /**
   * Maximum number of peers to maintain connections with
   */
  maxPeers?: number;

  /**
   * Additional temporary peers allowed above maxPeers before trimming.
   */
  tolerantPeers?: number;
  
  /**
    * FreeRTC signaling server URL
   */
  signalingServer?: string;

  /** Known relays used if the bootstrap registry is empty or unavailable. */
  signalingServers?: readonly string[];

  /** Resolve one relay closest to the peer ID before opening signaling. */
  automaticSignalingServer?: boolean;

  /**
   * DNS relay directory to look direct relays up in (one DNS-over-HTTPS
   * lookup), with automaticSignalingServer. Default _relays.peer.ooo; false to
   * use only the bootstrap's registry.
   */
  relayDirectory?: string | false;
  /** Write PeerPigeon's own console messages (hard resets, errors thrown by event handlers). Off by default. */
  debug?: boolean;

  /**
   * FreeRTC network/application namespace. Peers must match both networkId and
   * sessionId (room) even when they use different federated relay domains.
   */
  networkId?: string;
  
  /**
   * Session/room ID for peer discovery
   */
  sessionId?: string;
  
  /**
   * Automatically discover peers through the signaling server
   */
  autoDiscover?: boolean;
  
  /**
   * Automatically connect to discovered peers
   */
  autoConnect?: boolean;

  // Intentionally minimal config surface.
  
  /**
   * ICE servers configuration for STUN/TURN.
   * Set to null to use FreeRTC defaults.
   */
  iceServers?: RTCIceServer[] | null;

  /**
   * How long to wait for a peer connection to reach 'connect' before retrying.
   * Helps avoid peers getting stuck in 'connecting' indefinitely.
   */
  connectionTimeoutMs?: number;

  /**
   * Periodic maintenance interval for autoConnect.
    * When set, the mesh will periodically attempt to converge to the desired connection count.
   */
  maintenanceIntervalMs?: number;

  /**
   * If set (>0), refresh discovery when the mesh remains under-connected for
   * this long. Existing FreeRTC negotiations are preserved.
   */
  underConnectedResetMs?: number;

  /** @deprecated Offers are immediate from either side; retained for API compatibility. */
  nonInitiatorFallbackDialMs?: number;

  /**
   * Age after which a relayed capacity advertisement stops influencing dial
   * priority. The last advertised value remains available in API snapshots.
   */
  peerStateMaxAgeMs?: number;

  /**
   * Whether SDP should be sent before ICE gathering completes.
   * Disable to emit full offer/answer payloads after ICE gathering finishes.
   */
  trickleIce?: boolean;

  /** Lifetime of an alive CECR membership record. Default 30 seconds. */
  membershipLeaseMs?: number;

  /** Interval for renewing and disseminating membership records. Default 5 seconds. */
  membershipGossipIntervalMs?: number;

  /** Retention period for explicit-left tombstones. Default 2 minutes. */
  membershipTombstoneRetentionMs?: number;

  /** Maximum accepted clock skew for CECR membership timestamps. Default 5 seconds. */
  membershipClockSkewMs?: number;
}

export interface PeerConnection {
  id: string;
  connected: boolean;
  initiator: boolean;
}

export type PeerCapacityAdvertisement = {
  maxPeers: number;
  connectedPeers: number;
  updatedAt: number;
  /** The peer's own signature over it (peer-sign.ts), passed on with it. */
  sig?: string;
};

export type PeerCapacitySnapshot = PeerCapacityAdvertisement & {
  peerId: string;
  availableSlots: number;
  fresh: boolean;
  local: boolean;
};

type PeerTopologyAdvertisement = {
  connectedPeerIds: string[];
  updatedAt: number;
  sig?: string;
  /** The list as the peer signed it, to pass on unchanged. */
  signedIds?: string[];
};

export type CecrMembershipRecordSnapshot = {
  peerId: string;
  incarnation: number;
  sequence: number;
  state: 'alive' | 'left';
  issuedAt: number;
  validUntil: number | null;
};

/** A record as kept: with its peer's key and its signature, so it is passed on as the peer signed it. */
type CecrMembershipRecord = CecrMembershipRecordSnapshot & { key?: string; sig?: string };
type CecrWireMembershipRecord = [number, number, 'alive' | 'left', number, number | null, string?, string?];

// What a peer signs about itself, so no other peer can say it for it (peer-sign.ts): its membership
// record (alive, or left), how many links it has room for, and who it is linked to.
const memberText = (r: CecrMembershipRecordSnapshot): string =>
  JSON.stringify(['pp-member', 1, r.peerId, r.incarnation, r.sequence, r.state, r.issuedAt, r.validUntil]);
const capacityText = (peerId: string, c: { maxPeers: number; connectedPeers: number; updatedAt: number }): string =>
  JSON.stringify(['pp-capacity', 1, peerId, c.maxPeers, c.connectedPeers, c.updatedAt]);
const topologyText = (peerId: string, t: { connectedPeerIds: string[]; updatedAt: number }): string =>
  JSON.stringify(['pp-topology', 1, peerId, t.connectedPeerIds, t.updatedAt]);

export type PeerGraphNode = {
  peerId: string;
  local: boolean;
  directlyConnected: boolean;
  discovered: boolean;
  capacity: PeerCapacitySnapshot | null;
  /** Shortest known topology path from the local peer: local=0, direct=1. */
  hopDistance: number | null;
  /** XOR-space distance from the local peer, encoded as an exact hex string. */
  xorDistance: string | null;
  /** Zero-based nearest-first rank, excluding the local peer. */
  xorDistanceRank: number | null;
  /** Relative distance in the known set: nearest=0, farthest=1. */
  xorDistanceRatio: number | null;
};

export type PeerGraphEdge = {
  source: string;
  target: string;
  direct: boolean;
  observedBy: string[];
  updatedAt: number;
};

export type PeerGraphSnapshot = {
  localPeerId: string | null;
  nodes: PeerGraphNode[];
  edges: PeerGraphEdge[];
  /** True once every known peer has supplied at least one adjacency snapshot. */
  complete: boolean;
  missingTopologyPeerIds: string[];
  generatedAt: number;
};

export type PartialMeshRuntimeConfig = Pick<Required<PartialMeshConfig>,
  | 'minPeers'
  | 'maxPeers'
  | 'tolerantPeers'
  | 'autoDiscover'
  | 'autoConnect'
  | 'connectionTimeoutMs'
  | 'maintenanceIntervalMs'
  | 'underConnectedResetMs'
  | 'nonInitiatorFallbackDialMs'
  | 'peerStateMaxAgeMs'
>;

export type PartialMeshEvents = {
  'identity:ready': (data: { clientId: string }) => void;
  'signaling:connected': (data: { clientId: string; rawClientId?: string; signalingServer?: string }) => void;
  'signaling:disconnected': () => void;
  'signaling:error': (error: any) => void;
  'signaling:log': (data: { message: string }) => void;
  'peer:connected': (peerId: string) => void;
  'peer:disconnected': (peerId: string) => void;
  'peer:data': (data: { peerId: string; data: any }) => void;
  'peer:bytes': (data: { peerId: string; meta: Record<string, unknown>; bytes: Uint8Array }) => void;
  'peer:sidechannel': (data: { peerId: string; name: string; channel: RTCDataChannel }) => void;
  'peer:error': (data: { peerId: string; error: any }) => void;
  'peer:discovered': (peerId: string) => void;
  'mesh:ready': () => void;
  'mesh:membership': (peers: string[]) => void;
  'mesh:capacity': (capacities: PeerCapacitySnapshot[]) => void;
  'mesh:graph': (snapshot: PeerGraphSnapshot) => void;
};

/**
 * PartialMesh - WebRTC peer-to-peer partial mesh networking library
 * 
 * Uses FreeRTC for signaling and maintains a configurable number of peer connections.
 */
// A message with bytes, as one binary frame: 'PPB1', the message's length (u32, big-endian), the message
// (JSON), then the bytes.
const BYTES_MAGIC = [0x50, 0x50, 0x42, 0x31];
function encodeBytesFrame(meta: Record<string, unknown>, bytes: Uint8Array): Uint8Array {
  const m = new TextEncoder().encode(JSON.stringify(meta));
  const out = new Uint8Array(8 + m.length + bytes.length);
  out.set(BYTES_MAGIC, 0);
  new DataView(out.buffer).setUint32(4, m.length);
  out.set(m, 8);
  out.set(bytes, 8 + m.length);
  return out;
}
function decodeBytesFrame(frame: Uint8Array): { meta: Record<string, unknown>; bytes: Uint8Array } | null {
  if (frame.length < 8 || BYTES_MAGIC.some((b, i) => frame[i] !== b)) return null;
  const n = new DataView(frame.buffer, frame.byteOffset, frame.byteLength).getUint32(4);
  if (8 + n > frame.length) return null;
  try {
    const meta = JSON.parse(new TextDecoder().decode(frame.subarray(8, 8 + n)));
    if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return null;
    return { meta, bytes: frame.subarray(8 + n) };
  } catch { return null; }
}

export class PartialMesh {
  private config: Required<Omit<PartialMeshConfig, 'role' | 'dialRoles' | 'identityMode'>>;
  private readonly identityMode: 'transition' | 'required';
  /** 'transition' or 'required' (PartialMeshConfig.identityMode). */
  public getIdentityMode(): 'transition' | 'required' {
    return this.identityMode;
  }
  private readonly role: string | null;
  private readonly dialRoles: ReadonlySet<string> | null;
  private peers: Map<string, PeerConnection> = new Map();
  private signalingClient: any = null;
  private discoveredPeers: Set<string> = new Set();
  private clientId: string | null = null;
  /** This peer's identity (freertc): its peer ID is a hash of its key. Set in init(). */
  private peerIdentity: PeerIdentity | null = null;
  /** This peer's identity, to sign as it (the crypto layer binds its keys to the peer ID with it). */
  public getPeerIdentity(): PeerIdentity | null {
    return this.peerIdentity;
  }
  private selfAliases: Set<string> = new Set();
  private retiredPeerIds: Set<string> = new Set();
  // Relay choice (relay-choice.ts): measured joins per relay node ID, and the
  // node ID behind each relay URL this peer was offered.
  private relayScores: RelayScoreBook = new RelayScoreBook();
  private relayNodeIds: Map<string, string> = new Map();
  private relayAttemptStartedAt = 0;
  private eventHandlers: Map<keyof PartialMeshEvents, Set<Function>> = new Map();
  private connecting: Set<string> = new Set();
  private connectionStartedAtMs: Map<string, number> = new Map();
  private negotiationPhaseByPeerId: Map<string, { phase: string; firstSeenAt: number }> = new Map();
  /** First local observation of FreeRTC negotiations not tracked by PartialMesh. */
  private orphanRtcFirstSeenAtMs: Map<string, number> = new Map();
  private peerConnectedAtMs: Map<string, number> = new Map();
  // Every link that opened or closed, with why it closed: the last
  // LINK_LOG_MAX, newest last. See getLinkLog().
  private linkLog: Array<{ at: number; peer: string; event: 'up' | 'down'; by: 'local' | 'remote'; reason: string; links: number }> = [];
  private discoveredAtMs: Map<string, number> = new Map();
  /** Peers present in the relay's latest un-graced discovery snapshot. */
  private activeSignalingPeers: Set<string> = new Set();
  private meshSignaling: MeshSignaling | null = null;
  /** Whether the relay has supplied an authoritative active snapshot yet. */
  private hasActiveSignalingSnapshot: boolean = false;
  private maintenanceTimer: ReturnType<typeof setInterval> | null = null;
  private membershipTimer: ReturnType<typeof setInterval> | null = null;
  private underConnectedSinceMs: number | null = null;
  private lastHardResetAtMs: number = 0;
  private lastUnderConnectedRecoveryAtMs: number = 0;
  private lastDiscoveryRefreshAtMs: number = 0;
  private discoveryRefreshWaitMs: number = DISCOVERY_REFRESH_MIN_MS;
  private lastSignalingReconnectAtMs: number = 0;
  private dialFailureCount: Map<string, number> = new Map();
  private lastDialFailureAtMs: Map<string, number> = new Map();
  private dialBackoffUntilMs: Map<string, number> = new Map();
  private rebalanceCooldownUntilMs: number = 0;
  private rebalanceCooldownMs: number = REBALANCE_COOLDOWN_MS;
  private rebalanceAttemptAtMs: Map<string, number> = new Map();
  // Links to peers outside our membership when they formed: a bridge to a
  // separate part of the mesh, kept past maxPeers until membership merges.
  private bridgeGraceUntilMs: Map<string, number> = new Map();
  private lastBridgeDialAtMs = 0;
  private bridgeTrimTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingRebalanceDropByTarget: Map<string, string> = new Map();
  /** Converged global peer membership — populated via in-band membership gossip. */
  private globalPeers: Set<string> = new Set();
  /** Versioned, expiring CECR membership records keyed by subject peer. */
  private membershipRecordsById: Map<string, CecrMembershipRecord> = new Map();
  private membershipEquivocationAtById: Map<string, number> = new Map();
  private membershipIncarnation: number = Date.now();
  private membershipSequence = 0;
  /** Relayed per-peer capacity used to give scarce, underfilled peers priority. */
  private peerCapacityById: Map<string, PeerCapacityAdvertisement> = new Map();
  private fillBackoffMs = 0;
  private localRelayTimer: ReturnType<typeof setInterval> | null = null;
  private localRelayCheckRunning = false;
  private fillBackoffUntilMs = 0;
  /** Relayed adjacency snapshots used to reconstruct the known network graph. */
  private peerTopologyById: Map<string, PeerTopologyAdvertisement> = new Map();
  private localCapacityUpdatedAtMs: number = Date.now();
  private localTopologyUpdatedAtMs: number = Date.now();

  constructor(config: PartialMeshConfig = {}) {
    const automaticSignalingServer = config.automaticSignalingServer ?? !config.signalingServer;
    const bootstrapServer = String(config.signalingServer || DEFAULT_SIGNALING_SERVERS[0]).trim();
    const configuredSignalingServers = Array.from(new Set((
      config.signalingServers != null
        ? [bootstrapServer, ...config.signalingServers]
        : (automaticSignalingServer ? DEFAULT_SIGNALING_SERVERS : [bootstrapServer])
    ).map((url) => String(url || '').trim()).filter(Boolean)));
    const signalingServers = configuredSignalingServers.length > 0
      ? configuredSignalingServers
      : [...DEFAULT_SIGNALING_SERVERS];
    this.role = typeof config.role === 'string' && /^[a-z0-9][a-z0-9-]{0,31}$/.test(config.role) ? config.role : null;
    this.dialRoles = Array.isArray(config.dialRoles) ? new Set(config.dialRoles.map(String)) : null;
    this.identityMode = config.identityMode === 'required' ? 'required' : 'transition';
    this.config = {
      minPeers: config.minPeers ?? 2,
      maxPeers: config.maxPeers ?? 10,
      tolerantPeers: config.tolerantPeers ?? Math.max(1, Math.min(2, Math.floor((config.maxPeers ?? 10) * 0.25))),
      signalingServer: bootstrapServer,
      signalingServers,
      automaticSignalingServer,
      relayDirectory: config.relayDirectory ?? DEFAULT_DIRECTORY_NAME,
      debug: config.debug === true,
      networkId: config.networkId ?? config.sessionId ?? 'peerpigeon',
      sessionId: config.sessionId ?? 'default-session',
      autoDiscover: config.autoDiscover ?? true,
      autoConnect: config.autoConnect ?? true,
      // Prefer FreeRTC's richer built-in ICE profile by default.
      iceServers: config.iceServers ?? null,
      // Used by the state-aware stalled-negotiation watchdog. FreeRTC owns the
      // unanswered-offer deadline and browser ICE remains authoritative while
      // it is actively checking candidates.
      connectionTimeoutMs: config.connectionTimeoutMs ?? 4_000,
      maintenanceIntervalMs: config.maintenanceIntervalMs ?? 1_000,
      underConnectedResetMs: config.underConnectedResetMs ?? 0,
      nonInitiatorFallbackDialMs: 0,
      peerStateMaxAgeMs: config.peerStateMaxAgeMs ?? 60_000,
      trickleIce: config.trickleIce ?? true,
      membershipLeaseMs: config.membershipLeaseMs ?? 30_000,
      membershipGossipIntervalMs: config.membershipGossipIntervalMs ?? 5_000,
      membershipTombstoneRetentionMs: config.membershipTombstoneRetentionMs ?? 120_000,
      membershipClockSkewMs: config.membershipClockSkewMs ?? 5_000,
    };

    this.validatePeerLimits(this.config.minPeers, this.config.maxPeers, this.config.tolerantPeers);
    if (!Number.isSafeInteger(this.config.membershipLeaseMs) || this.config.membershipLeaseMs < 3_000) {
      throw new RangeError('membershipLeaseMs must be a safe integer of at least 3000');
    }
    if (
      !Number.isSafeInteger(this.config.membershipGossipIntervalMs) ||
      this.config.membershipGossipIntervalMs < 500 ||
      this.config.membershipGossipIntervalMs > Math.floor(this.config.membershipLeaseMs / 3)
    ) {
      throw new RangeError('membershipGossipIntervalMs must be at least 500 and no more than one third of membershipLeaseMs');
    }
    if (!Number.isSafeInteger(this.config.membershipClockSkewMs) || this.config.membershipClockSkewMs < 0) {
      throw new RangeError('membershipClockSkewMs must be a non-negative safe integer');
    }
    if (
      !Number.isSafeInteger(this.config.membershipTombstoneRetentionMs) ||
      this.config.membershipTombstoneRetentionMs <
        this.config.membershipLeaseMs + (2 * this.config.membershipClockSkewMs) + this.config.membershipGossipIntervalMs
    ) {
      throw new RangeError('membershipTombstoneRetentionMs must be at least lease + 2*clockSkew + gossipInterval');
    }

    // Initialize event handler maps
    const events: (keyof PartialMeshEvents)[] = [
      'identity:ready',
      'signaling:connected',
      'signaling:disconnected',
      'signaling:error',
      'signaling:log',
      'peer:connected',
      'peer:disconnected',
      'peer:data',
      'peer:bytes',
      'peer:sidechannel',
      'peer:error',
      'peer:discovered',
      'mesh:ready',
      'mesh:membership',
      'mesh:capacity',
      'mesh:graph'
    ];
    events.forEach(event => this.eventHandlers.set(event, new Set()));
  }

  private validatePeerLimits(minPeers: number, maxPeers: number, tolerantPeers: number): void {
    if (!Number.isSafeInteger(minPeers) || minPeers < 0) {
      throw new RangeError('minPeers must be a non-negative safe integer');
    }
    if (!Number.isSafeInteger(maxPeers) || maxPeers < 1) {
      throw new RangeError('maxPeers must be a positive safe integer');
    }
    if (minPeers > maxPeers) {
      throw new RangeError('minPeers cannot exceed maxPeers');
    }
    if (!Number.isSafeInteger(tolerantPeers) || tolerantPeers < 0) {
      throw new RangeError('tolerantPeers must be a non-negative safe integer');
    }
  }

  private normalizePeerId(peerId: string | null | undefined): string {
    return (peerId ?? '').trim();
  }

  private normalizeSignalingUrl(rawUrl: string): string {
    if (String(rawUrl).trim().startsWith('webrtc-direct://')) {
      const direct = canonicalSignalingUrl(rawUrl);
      if (!direct) throw new Error(`Invalid direct relay URL: ${rawUrl}`);
      return direct;
    }
    const url = new URL(rawUrl);
    const hostname = url.hostname.toLowerCase();
    const isLocalDevelopmentHost = hostname === 'localhost'
      || hostname === '::1'
      || hostname.endsWith('.local')
      || /^127\./.test(hostname)
      || /^10\./.test(hostname)
      || /^192\.168\./.test(hostname)
      || /^169\.254\./.test(hostname)
      || /^172\.(1[6-9]|2\d|3[01])\./.test(hostname);

    // A bare IP address has no TLS certificate, so a relay there (a home relay
    // on its router's public address) speaks plain ws: never upgrade it.
    const isIpAddress = /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname) || hostname.startsWith('[');
    const keepsPlainWs = isLocalDevelopmentHost || isIpAddress;
    if (url.protocol === 'https:') url.protocol = 'wss:';
    if (url.protocol === 'http:') url.protocol = keepsPlainWs ? 'ws:' : 'wss:';
    if (url.protocol === 'ws:' && !keepsPlainWs) url.protocol = 'wss:';
    if (url.protocol !== 'ws:' && url.protocol !== 'wss:') {
      throw new Error(`Unsupported signaling protocol: ${url.protocol}`);
    }
    return url.toString();
  }

  private addSelfAlias(peerId: string | null | undefined): void {
    const id = this.normalizePeerId(peerId);
    if (!id) return;
    this.selfAliases.add(id);
    this.discoveredPeers.delete(id);
    this.activeSignalingPeers.delete(id);
    this.globalPeers.delete(id);
    this.membershipRecordsById.delete(id);
    this.membershipEquivocationAtById.delete(id);
  }

  private isSelfAlias(peerId: string | null | undefined): boolean {
    const id = this.normalizePeerId(peerId);
    if (!id) return false;
    return this.selfAliases.has(id);
  }

  /** Real news arrived, so ask again at full speed. */
  private noteDiscoveryNews(): void {
    this.discoveryRefreshWaitMs = DISCOVERY_REFRESH_MIN_MS;
    this.lastDiscoveryRefreshAtMs = 0;
  }

  /**
   * A peer that said it was leaving (its own 'left' membership record, which
   * only a newer 'alive' record from it overrides). Relay lists and gossip
   * can still name it for a while; it is not rediscovered or dialled.
   */
  private hasLeft(peerId: string): boolean {
    return this.membershipRecordsById.get(peerId)?.state === 'left';
  }

  /** Drop every trace of a peer that left, so nothing dials it again. */
  private forgetDepartedPeer(peerId: string): void {
    this.discoveredPeers.delete(peerId);
    this.discoveredAtMs.delete(peerId);
    this.activeSignalingPeers.delete(peerId);
    if (this.connecting.has(peerId) && !this.peers.get(peerId)?.connected) {
      this.connecting.delete(peerId);
      this.peers.delete(peerId);
      try { this.signalingClient?.closeConnection?.(peerId); } catch { /* already gone */ }
    }
  }

  private addDiscoveredPeer(peerId: string): void {
    const id = this.normalizePeerId(peerId);
    if (!id || this.isSelfAlias(id) || this.retiredPeerIds.has(id) || this.hasLeft(id)) return;
    if (this.discoveredPeers.has(id)) return;
    this.discoveredPeers.add(id);
    this.discoveredAtMs.set(id, Date.now());
    this.noteDiscoveryNews();
    this.emit('peer:discovered', id);
    this.emit('mesh:graph', this.getGraphSnapshot());
  }

  private async loadOrCreateBrowserPeerId(signalingUrls: string[]): Promise<{
    identity: PeerIdentity;
    requestedPeerId: string;
    previousPeerId: string | null;
    previousIdentity: PeerIdentity | null;
    previousPeerSignalUrls: string[];
    retiredPeerIds: string[];
  }> {
    // A peer ID is a hash of the peer's own key (freertc's peer identity): this document makes its key, proves
    // the ID to its relay with it and signs its signaling. Nobody else can take or speak for the ID.
    const identity = await createPeerIdentity();
    const requestedPeerId = identity.peerId;
    let previousPeerId: string | null = null;
    let previousIdentity: PeerIdentity | null = null;
    let previousPeerSignalUrls: string[] = [];
    let retiredPeerIds: string[] = [];

    try {
      const storage = globalThis.window?.sessionStorage;
      if (storage) {
        // Federated relays are transport alternatives for the same logical
        // scope. Keep one identity history across the pool so failover cannot
        // manufacture a new peer merely because the relay origin changed.
        const key = `peerpigeon:previous-peer-id:federated:${this.config.networkId}:${this.config.sessionId}`;
        const retiredKey = `${key}:retired`;
        const storedPeerId = this.normalizePeerId(storage.getItem(key)) || null;
        const navigationEntry = globalThis.window?.performance
          ?.getEntriesByType?.('navigation')?.[0] as PerformanceNavigationTiming | undefined;
        const navigationType = navigationEntry?.type;
        const isSameTabReturn = navigationType === 'reload' || navigationType === 'back_forward';

        // Every document gets a fresh identity. On a same-tab reload/return,
        // the stored identity is ours to withdraw again in case the departing
        // document's unload handler was interrupted. A duplicated tab also
        // clones sessionStorage, so ordinary navigations must not withdraw the
        // still-live source tab's identity.
        if (storedPeerId && isSameTabReturn) {
          previousPeerId = storedPeerId;
          // Its key, to withdraw it: a relay takes a withdraw only from the key the ID is a hash of.
          try {
            const stored = JSON.parse(storage.getItem(`${key}:identity`) || 'null');
            if (stored && stored.peerId === storedPeerId && await isPeerIdentity(stored)) previousIdentity = stored;
          } catch {
            previousIdentity = null;
          }
          try {
            const storedSignalUrls = JSON.parse(storage.getItem(`${key}:relays`) || '[]');
            if (Array.isArray(storedSignalUrls)) {
              previousPeerSignalUrls = Array.from(new Set(
                storedSignalUrls
                  .map((url) => canonicalSignalingUrl(String(url || '')))
                  .filter((url): url is string => Boolean(url))
              ));
            }
          } catch {
            previousPeerSignalUrls = [];
          }
          if (previousPeerSignalUrls.length === 0) {
            previousPeerSignalUrls = Array.from(new Set(
              signalingUrls
                .map((url) => canonicalSignalingUrl(url))
                .filter((url): url is string => Boolean(url))
            ));
          }
        }
        try {
          const storedRetired = JSON.parse(storage.getItem(retiredKey) || '[]');
          if (Array.isArray(storedRetired)) {
            retiredPeerIds = storedRetired.map((peerId) => this.normalizePeerId(peerId)).filter(Boolean);
          }
        } catch {
          retiredPeerIds = [];
        }
        // Import old relay-scoped identities once so upgraded deployments keep
        // excluding identities that may still be visible during lease expiry.
        for (const signalingUrl of signalingUrls) {
          const relayScope = new URL(signalingUrl).origin;
          const legacyKey = `peerpigeon:previous-peer-id:${relayScope}:${this.config.networkId}:${this.config.sessionId}`;
          const legacyPeerId = this.normalizePeerId(storage.getItem(legacyKey));
          if (legacyPeerId) retiredPeerIds.push(legacyPeerId);
          try {
            const legacyRetired = JSON.parse(storage.getItem(`${legacyKey}:retired`) || '[]');
            if (Array.isArray(legacyRetired)) retiredPeerIds.push(...legacyRetired);
          } catch {
            // Ignore malformed legacy state.
          }
        }
        if (previousPeerId) retiredPeerIds.push(previousPeerId);
        retiredPeerIds = Array.from(new Set(retiredPeerIds)).filter((peerId) => peerId !== requestedPeerId).slice(-64);
        storage.setItem(key, requestedPeerId);
        // This tab only (sessionStorage), and only so the next document in it can withdraw this ID.
        storage.setItem(`${key}:identity`, JSON.stringify(identity));
        storage.setItem(retiredKey, JSON.stringify(retiredPeerIds));
      }
    } catch {
      // sessionStorage can be unavailable in privacy-restricted contexts.
    }

    return { identity, requestedPeerId, previousPeerId, previousIdentity, previousPeerSignalUrls, retiredPeerIds };
  }

  private rememberBrowserPeerSignalUrls(signalingUrls: string[]): void {
    try {
      const storage = globalThis.window?.sessionStorage;
      if (!storage) return;
      const key = `peerpigeon:previous-peer-id:federated:${this.config.networkId}:${this.config.sessionId}:relays`;
      const normalized = Array.from(new Set(
        signalingUrls
          .map((url) => canonicalSignalingUrl(url))
          .filter((url): url is string => Boolean(url))
      ));
      storage.setItem(key, JSON.stringify(normalized));
    } catch {
      // sessionStorage can be unavailable in privacy-restricted contexts.
    }
  }

  private retirePeerId(peerId: string): boolean {
    const id = this.normalizePeerId(peerId);
    if (!id || id === this.clientId || this.retiredPeerIds.has(id)) return false;
    this.retiredPeerIds.add(id);
    this.selfAliases.add(id);
    const removedDiscovered = this.discoveredPeers.delete(id);
    this.activeSignalingPeers.delete(id);
    const removedGlobal = this.globalPeers.delete(id);
    const removedMembership = this.membershipRecordsById.delete(id);
    this.membershipEquivocationAtById.delete(id);
    const removedCapacity = this.peerCapacityById.delete(id);
    const removedTopology = this.peerTopologyById.delete(id);
    const changed = removedDiscovered || removedGlobal || removedMembership || removedCapacity || removedTopology;
    this.discoveredAtMs.delete(id);
    this.dialFailureCount.delete(id);
    this.dialBackoffUntilMs.delete(id);
    if (this.peers.has(id) || this.connecting.has(id)) {
      this.removePeer(id, true);
    } else {
      try { this.signalingClient?.closeConnection?.(id); } catch { /* ignore */ }
    }
    return changed;
  }

  /**
   * Give the mesh a way to carry signaling frames itself. Once set, a peer
   * the mesh can route to is dialed through connected neighbours, a relay
   * snapshot that omits it cannot cancel that dial, and it counts as a dial
   * candidate whether or not this relay ever lists it.
   */
  setMeshSignaling(provider: MeshSignaling | null): void {
    this.meshSignaling = provider;
  }

  private meshCanSignal(peerId: string): boolean {
    const id = this.normalizePeerId(peerId);
    if (!id || this.isSelfAlias(id) || this.retiredPeerIds.has(id)) return false;
    try {
      return this.meshSignaling?.canRoute(id) === true;
    } catch {
      return false;
    }
  }

  /**
   * A signaling envelope that arrived inside a gossip direct frame. The
   * frame's origin must be the envelope's sender: a neighbour can carry a
   * peer's offer, never author one on its behalf.
   */
  receiveMeshSignal(fromPeerId: string, envelope: Record<string, unknown>): boolean {
    const from = this.normalizePeerId(fromPeerId);
    if (!from || !envelope || typeof envelope !== 'object') return false;
    if (this.normalizePeerId(String(envelope.from ?? '')) !== from) return false;
    if (this.isSelfAlias(from) || this.retiredPeerIds.has(from)) return false;
    const accepted = this.signalingClient?.injectSignal?.(envelope) === true;
    if (accepted && (envelope.type === 'offer' || envelope.type === 'answer')) {
      this.emit('signaling:log', { message: `[signal] ${String(envelope.type)} from ${from.slice(0, 12)} arrived over the mesh` });
    }
    return accepted;
  }

  private reconcileSignalingPeers(rawPeerIds: string[], rawActivePeerIds?: string[]): void {
    const previousActiveSignalingPeers = new Set(this.activeSignalingPeers);
    const nextPeers = new Set(
      rawPeerIds
        .map((peerId) => this.normalizePeerId(peerId))
        .filter((peerId) => peerId && !this.isSelfAlias(peerId) && !this.retiredPeerIds.has(peerId))
    );

    if (Array.isArray(rawActivePeerIds)) {
      const nextActiveSignalingPeers = new Set(
        rawActivePeerIds
          .map((peerId) => this.normalizePeerId(peerId))
          .filter((peerId) => nextPeers.has(peerId))
      );
      // Empty is meaningful: the relay may be preserving expired peers only in
      // discovery grace. Keeping the previous non-empty active set made a dead
      // peer eligible forever when repeated federated snapshots contained only
      // stale leases.
      this.hasActiveSignalingSnapshot = true;
      this.activeSignalingPeers = nextActiveSignalingPeers;
    } else {
      this.activeSignalingPeers = new Set(
        Array.from(this.activeSignalingPeers).filter((peerId) => nextPeers.has(peerId))
      );
    }

    for (const peerId of Array.from(this.discoveredPeers)) {
      if (!nextPeers.has(peerId)) {
        this.discoveredPeers.delete(peerId);
        this.discoveredAtMs.delete(peerId);
      }
    }
    for (const peerId of nextPeers) this.addDiscoveredPeer(peerId);

    const activeViewChanged = previousActiveSignalingPeers.size !== this.activeSignalingPeers.size
      || Array.from(this.activeSignalingPeers).some((peerId) => !previousActiveSignalingPeers.has(peerId));
    if (activeViewChanged) {
      this.emit('mesh:membership', Array.from(this.globalPeers));
      this.emit('mesh:graph', this.getGraphSnapshot());
    }

    // A non-empty current snapshot is positive evidence that the relay is
    // healthy. Pending dials to peers missing from that snapshot should not
    // consume every bounded connection slot while announced alternatives wait.
    if (this.activeSignalingPeers.size > 0) {
      // Only a dial that has made NO transport progress is replaced. A peer
      // whose RTCPeerConnection is connecting or connected, or whose data
      // channel is opening or open, is mid-handshake, not idle: killing it
      // because one relay snapshot omitted it (federated lists are partial
      // and peers on other relays are routinely missing) closed channels
      // seconds after they opened, the remote read the close as transport
      // death and redialed, and the pair looped for hours.
      const transportInProgress = (peerId: string): boolean => {
        const entry = this.signalingClient?.client?.mesh?.connections?.get?.(peerId);
        if (!entry) return false;
        const channelState = entry.channel?.readyState;
        if (channelState === 'open' || channelState === 'connecting') return true;
        const connectionState = entry.connection?.connectionState;
        if (connectionState === 'connected' || connectionState === 'connecting') return true;
        // An offer on the wire is progress too. A peer on another relay is
        // routinely missing from this relay's snapshot while its answer is in
        // flight; replacing the dial here made every late answer land on a
        // connection that no longer existed, and the pair redialed forever.
        // The offer's own retry budget decides when a silent peer is given up.
        const signalingState = entry.connection?.signalingState;
        return signalingState === 'have-local-offer' || signalingState === 'have-remote-offer';
      };
      const inactivePendingPeers = Array.from(this.peers.values()).filter((peer) => (
        !peer.connected
        && !this.activeSignalingPeers.has(peer.id)
        && !transportInProgress(peer.id)
        // A dial signaled over the mesh owes nothing to this relay's view.
        && !this.meshCanSignal(peer.id)
        && Array.from(this.activeSignalingPeers).some((peerId) => peerId !== peer.id)
      ));
      for (const peer of inactivePendingPeers) {
        this.emit('signaling:log', {
          message: `[webrtc] replacing pending dial to ${peer.id}; peer is absent from the current relay snapshot`,
        });
        this.noteDialFailure(peer.id);
        this.removePeer(peer.id);
      }
    }
  }

  private handleSignalingPeerLeft(rawPeerId: string): void {
    const peerId = this.normalizePeerId(rawPeerId);
    if (!peerId) return;

    // Signaling discovery is only a dial hint. Relay absence can mean browser
    // suspension, federation delay, or an expired announcement; it is not an
    // authoritative CECR leave and must never tear down a healthy RTC edge.
    const discoveryChanged = this.discoveredPeers.delete(peerId);
    const activeChanged = this.activeSignalingPeers.delete(peerId);
    this.discoveredAtMs.delete(peerId);
    // Relay snapshots are advisory and can flap during federation. Absence is
    // not a successful transport, so it must not erase accumulated failure
    // backoff and restart a rapid offer loop when the same peer reappears.
    if (discoveryChanged || activeChanged) {
      this.emit('mesh:graph', this.getGraphSnapshot());
    }
  }

  private trackRtcNegotiation(rawPeerId: string): void {
    const peerId = this.normalizePeerId(rawPeerId);
    if (!peerId || this.isSelfAlias(peerId) || this.retiredPeerIds.has(peerId)) {
      if (peerId) {
        try { this.signalingClient?.closeConnection?.(peerId); } catch { /* ignore */ }
      }
      return;
    }

    this.orphanRtcFirstSeenAtMs.delete(peerId);
    const existing = this.peers.get(peerId);
    if (existing?.connected) return;

    if (!existing) {
      this.peers.set(peerId, { id: peerId, connected: false, initiator: false });
    }
    this.connecting.add(peerId);
    if (!this.connectionStartedAtMs.has(peerId)) {
      this.connectionStartedAtMs.set(peerId, Date.now());
    }
  }

  private getConnectedPeerCount(): number {
    let count = 0;
    for (const peer of this.peers.values()) {
      if (peer.connected) count++;
    }
    return count;
  }

  private getPendingPeerCount(): number {
    const pending = new Set<string>(this.connecting);
    for (const peer of this.peers.values()) {
      if (!peer.connected) {
        pending.add(peer.id);
      }
    }
    return pending.size;
  }

  private noteLocalCapacityChanged(): void {
    const updatedAt = Date.now();
    this.localCapacityUpdatedAtMs = Math.max(updatedAt, this.localCapacityUpdatedAtMs + 1);
    this.localTopologyUpdatedAtMs = Math.max(updatedAt, this.localTopologyUpdatedAtMs + 1);
    this.emit('mesh:capacity', this.getPeerCapacities());
    this.emit('mesh:graph', this.getGraphSnapshot());
  }

  private freshPeerCapacity(peerId: string): PeerCapacityAdvertisement | null {
    const state = this.peerCapacityById.get(peerId);
    if (!state || Date.now() - state.updatedAt > this.config.peerStateMaxAgeMs) return null;
    return state;
  }

  /**
   * Known underfilled peers sort first, with lower-capacity peers ahead of
   * high-capacity peers. Unknown peers remain eligible; known-full peers sort last.
   */
  private compareCapacityPriority(a: string, b: string): number {
    const capacityA = this.freshPeerCapacity(a);
    const capacityB = this.freshPeerCapacity(b);
    const bucket = (capacity: PeerCapacityAdvertisement | null): number => {
      if (!capacity) return 1;
      return capacity.connectedPeers < capacity.maxPeers ? 0 : 2;
    };
    const bucketA = bucket(capacityA);
    const bucketB = bucket(capacityB);
    if (bucketA !== bucketB) return bucketA - bucketB;
    if (bucketA === 0 && capacityA && capacityB) {
      if (capacityA.maxPeers !== capacityB.maxPeers) return capacityA.maxPeers - capacityB.maxPeers;
      const remainingA = capacityA.maxPeers - capacityA.connectedPeers;
      const remainingB = capacityB.maxPeers - capacityB.connectedPeers;
      if (remainingA !== remainingB) return remainingA - remainingB;
    }
    return 0;
  }

  private compareDialCandidates(a: string, b: string): number {
    const cecrOrder = this.cecrOverlayDialPriority(a) - this.cecrOverlayDialPriority(b);
    if (cecrOrder !== 0) return cecrOrder;
    const capacityOrder = this.compareCapacityPriority(a, b);
    if (capacityOrder !== 0) return capacityOrder;
    const failA = this.dialFailureCount.get(a) ?? 0;
    const failB = this.dialFailureCount.get(b) ?? 0;
    if (failA !== failB) return failA - failB;
    const discoveredA = this.discoveredAtMs.get(a) ?? 0;
    const discoveredB = this.discoveredAtMs.get(b) ?? 0;
    if (discoveredA !== discoveredB) return discoveredA - discoveredB;
    const self = this.normalizePeerId(this.clientId);
    const scoreA = this.fastIdHash(`${self}:${a}`);
    const scoreB = this.fastIdHash(`${self}:${b}`);
    if (scoreA !== scoreB) return scoreA - scoreB;
    return a.localeCompare(b);
  }

  /** Direct neighbors whose local edge is the only known path to part of the mesh. */
  private localBridgeConnectedPeerIds(): Set<string> {
    const graph = this.getGraphSnapshot();
    const self = this.normalizePeerId(graph.localPeerId);
    const bridgePeerIds = new Set<string>();
    if (!self) return bridgePeerIds;

    const adjacency = new Map<string, Set<string>>();
    for (const node of graph.nodes) adjacency.set(node.peerId, new Set());
    for (const edge of graph.edges) {
      adjacency.get(edge.source)?.add(edge.target);
      adjacency.get(edge.target)?.add(edge.source);
    }

    const reachable = (excludedNeighbor: string | null): Set<string> => {
      const visited = new Set<string>([self]);
      const queue = [self];
      for (let index = 0; index < queue.length; index += 1) {
        const current = queue[index];
        for (const next of adjacency.get(current) ?? []) {
          if (
            excludedNeighbor
            && (current === self && next === excludedNeighbor || current === excludedNeighbor && next === self)
          ) continue;
          if (visited.has(next)) continue;
          visited.add(next);
          queue.push(next);
        }
      }
      return visited;
    };

    const baselineReachableCount = reachable(null).size;
    for (const peerId of this.getConnectedPeers()) {
      if (reachable(peerId).size < baselineReachableCount) bridgePeerIds.add(peerId);
    }
    return bridgePeerIds;
  }

  /**
   * A peer prefers a local relay (one in the DNS relay directory, reached
   * directly). While it signals through any other relay it looks the
   * directory up again every LOCAL_RELAY_CHECK_MS (a DNS-over-HTTPS lookup,
   * no relay request), and when a listed relay answers a test connection it
   * moves its signaling there; open peer channels stay up. So a peer that
   * fell back to a cloud relay while the local one was down goes back to it
   * once it is up.
   */
  private startLocalRelayReturn(): void {
    if (!this.config.automaticSignalingServer || this.config.relayDirectory === false || !directRelaySupported()) return;
    if (typeof globalThis.RTCPeerConnection !== 'function') return;
    if (this.localRelayTimer) clearInterval(this.localRelayTimer);
    this.localRelayTimer = setInterval(() => { void this.returnToLocalRelay(); }, LOCAL_RELAY_CHECK_MS);
    (this.localRelayTimer as { unref?: () => void }).unref?.();
  }

  private async returnToLocalRelay(): Promise<void> {
    const adapter = this.signalingClient as FreeRTCClientAdapter | null;
    if (!adapter || this.localRelayCheckRunning) return;
    const current = adapter.currentSignalUrl;
    if (isDirectRelayUrl(String(current).split('?')[0])) return;
    this.localRelayCheckRunning = true;
    try {
      const records = await lookupDirectRelays({
        name: this.config.relayDirectory || DEFAULT_DIRECTORY_NAME,
        network: this.config.networkId,
        room: this.config.sessionId,
      });
      for (const record of records.slice(0, 2)) {
        const url = canonicalSignalingUrl(directoryRecordUrl(record));
        if (url) noteRelayName(url, record);
        if (!url) continue;
        try {
          const { pc } = await directRelayChannel(url, { timeoutMs: 5_000 });
          try { pc.close(); } catch { /* ignore */ }
        } catch {
          continue; // listed but not answering: stay where we are
        }
        if (record.node_id) this.relayNodeIds.set(url, record.node_id);
        adapter.switchSignalUrl(url, 'local relay is reachable');
        return;
      }
    } catch {
      // No directory answer: try again next time.
    } finally {
      this.localRelayCheckRunning = false;
    }
  }

  private trimExcessPeers(): void {
    const connectedPeers = this.getConnectedPeers();
    // maxPeers is the steady-state target. tolerantPeers must never increase
    // the displayed/retained degree; it is only transient admission headroom.
    const overflow = connectedPeers.length - this.config.maxPeers;
    if (overflow <= 0) return;

    // A link into a part of the mesh our membership did not include is held,
    // within the tolerance, until membership has had time to merge across it.
    // Trimmed at once it taught nothing: the parts never learned of each
    // other and stayed separate rings.
    const now = Date.now();
    for (const [peerId, until] of this.bridgeGraceUntilMs) {
      if (until <= now || !connectedPeers.includes(peerId)) this.bridgeGraceUntilMs.delete(peerId);
    }
    if (this.bridgeGraceUntilMs.size > 0 && overflow <= this.config.tolerantPeers) {
      if (!this.bridgeTrimTimer) {
        const wait = Math.max(...this.bridgeGraceUntilMs.values()) - now + 50;
        this.bridgeTrimTimer = setTimeout(() => {
          this.bridgeTrimTimer = null;
          this.trimExcessPeers();
        }, wait);
      }
      return;
    }

    // Pause proactive expansion briefly so we do not oscillate around maxPeers.
    this.rebalanceCooldownUntilMs = Math.max(this.rebalanceCooldownUntilMs, Date.now() + 2_000);

    // A saturated component can only merge with another component by briefly
    // accepting a degree-overflow edge. Preserve any edge that expands the
    // currently reachable graph, then shed an older redundant intra-component
    // edge. Dropping the newest edge here permanently trapped 2/2 cycles and
    // isolated peers in separate CECR components.
    const protectedPeerIds = this.cecrProtectedConnectedPeerIds();
    const coordinatePeerIds = this.cecrCoordinateNeighbors();
    const bridgePeerIds = this.localBridgeConnectedPeerIds();
    const dropOrder = connectedPeers
      .map((peerId) => ({
        peerId,
        connectedAt: this.peerConnectedAtMs.get(peerId) ?? 0,
        coordinate: coordinatePeerIds.has(peerId),
        cecrProtected: protectedPeerIds.has(peerId),
        graphBridge: bridgePeerIds.has(peerId),
        // Links the neighbour has beyond its minimum (unknown counts as none).
        spare: (() => {
          const capacity = this.freshPeerCapacity(peerId);
          return capacity ? Math.max(0, capacity.connectedPeers - this.config.minPeers) : 0;
        })(),
        // A neighbour that would be left at or below its minimum: it reported
        // minPeers links or fewer (this one included), or it connected just
        // now and has not said (a peer dialling in from none). Shedding it
        // sent it dialling the next full peer, which shed it too; a browser
        // tab bled out to no links that way, one fresh link at a time.
        needy: (() => {
          const capacity = this.freshPeerCapacity(peerId);
          if (capacity) return capacity.connectedPeers <= this.config.minPeers;
          return now - (this.peerConnectedAtMs.get(peerId) ?? 0) < NEEDY_UNREPORTED_MS;
        })(),
      }))
      .sort((a, b) => {
        // A neighbour that cannot spare the link is kept above all else.
        if (a.needy !== b.needy) return a.needy ? 1 : -1;
        // A coordinate neighbour is kept above all: those links are the one
        // structure that always joins every peer, so a temporary bridge gives
        // way to it rather than holding it out.
        if (a.coordinate !== b.coordinate) return a.coordinate ? 1 : -1;
        if (a.graphBridge !== b.graphBridge) return a.graphBridge ? 1 : -1;
        if (a.cecrProtected !== b.cecrProtected) return a.cecrProtected ? 1 : -1;
        // Then shed the link whose other end loses least: the neighbour with
        // the most links of its own. Shedding a neighbour that then has a free
        // slot only sends it dialling again (and some full peer shedding
        // again), so the mesh never settles.
        if (a.spare !== b.spare) return b.spare - a.spare;
        // When all other safety signals tie, replace an old edge and retain
        // the newly admitted candidate that triggered the tolerant overflow.
        if (a.connectedAt !== b.connectedAt) return a.connectedAt - b.connectedAt;
        return a.peerId.localeCompare(b.peerId);
      });

    for (let i = 0; i < overflow; i++) {
      const target = dropOrder[i];
      if (!target) break;
      this.noteIntentionalShed(target.peerId);
      this.disconnectFromPeer(target.peerId, 'capacity_shed');
    }
  }

  private getOldestPendingAgeMs(): number {
    const now = Date.now();
    let oldest = 0;

    for (const peerId of this.connecting) {
      const startedAt = this.connectionStartedAtMs.get(peerId) ?? now;
      const age = Math.max(0, now - startedAt);
      if (age > oldest) oldest = age;
    }

    for (const peer of this.peers.values()) {
      if (peer.connected) continue;
      const startedAt = this.connectionStartedAtMs.get(peer.id) ?? now;
      const age = Math.max(0, now - startedAt);
      if (age > oldest) oldest = age;
    }

    return oldest;
  }

  private isHexId(value: string): boolean {
    return /^[0-9a-f]+$/i.test(value);
  }

  private fastIdHash(value: string): number {
    let hash = 2166136261;
    for (let i = 0; i < value.length; i++) {
      hash ^= value.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }

  private peerDistance(a: string, b: string): bigint {
    const left = this.normalizePeerId(a).toLowerCase();
    const right = this.normalizePeerId(b).toLowerCase();
    if (left && right && this.isHexId(left) && this.isHexId(right)) {
      try {
        return BigInt(`0x${left}`) ^ BigInt(`0x${right}`);
      } catch {
        // Fall through to hash-based distance.
      }
    }

    const leftHash = this.fastIdHash(left);
    const rightHash = this.fastIdHash(right);
    return BigInt((leftHash ^ rightHash) >>> 0);
  }

  private cecrNumericPeerId(peerId: string): bigint | null {
    const hex = this.normalizePeerId(peerId).replace(/-/g, '').toLowerCase();
    if (hex.length !== 64 || !this.isHexId(hex)) return null;
    try { return BigInt(`0x${hex}`); } catch { return null; }
  }

  private cecrBucketRank(distance: bigint): number {
    return distance === 0n ? -1 : distance.toString(2).length - 1;
  }

  private cecrCoordinateNeighbors(): Set<string> {
    const selfId = this.normalizePeerId(this.clientId);
    // Membership only spans the part of the mesh we are joined to. Peers the
    // relay lists right now are added, so a separate part of a split mesh
    // shows up in the order: its peers become coordinate neighbours of ours,
    // get dialled, and the parts join (then membership merges).
    const relayListed = this.hasActiveSignalingSnapshot
      ? Array.from(this.activeSignalingPeers).filter((peerId) => this.discoveredPeers.has(peerId))
      : [];
    const liveIds = Array.from(new Set([selfId, ...this.globalPeers, ...relayListed]))
      .filter((peerId) => peerId && !this.retiredPeerIds.has(peerId) && (peerId === selfId || !this.isSelfAlias(peerId)));
    const numeric = liveIds
      .map((peerId) => ({ peerId, value: this.cecrNumericPeerId(peerId) }))
      .filter((peer): peer is { peerId: string; value: bigint } => peer.value != null)
      .sort((left, right) => left.value < right.value ? -1 : left.value > right.value ? 1 : left.peerId.localeCompare(right.peerId));
    const selfIndex = numeric.findIndex((peer) => peer.peerId === selfId);
    const required = new Set<string>();
    if (selfIndex < 0 || numeric.length < 2) return required;
    // The next ID either side, wrapping round: a ring. Without the wrap the two
    // end peers had a free slot each and kept dialing into full peers, which
    // shed a link to take them and broke the line they were part of.
    const count = numeric.length;
    required.add(numeric[(selfIndex - 1 + count) % count].peerId);
    required.add(numeric[(selfIndex + 1) % count].peerId);
    required.delete(selfId);
    return required;
  }

  /**
   * 0: a coordinate neighbour (the next peer either side in ID order). Those
   *    links alone join every peer into one line, so they come before
   *    anything else: with maxPeers 2 they are the whole topology.
   * 1: a peer in a distance bucket none of our links covers yet.
   * 2: anyone else.
   */
  /** True while one of this peer's coordinate neighbours is not connected. */
  private missingCoordinateNeighbour(): boolean {
    const connected = new Set(this.getConnectedPeers());
    for (const peerId of this.cecrCoordinateNeighbors()) {
      if (!connected.has(peerId)) return true;
    }
    return false;
  }

  private cecrOverlayDialPriority(peerId: string): number {
    const selfId = this.normalizePeerId(this.clientId);
    const self = this.cecrNumericPeerId(selfId);
    const candidate = this.cecrNumericPeerId(peerId);
    if (this.cecrCoordinateNeighbors().has(peerId)) return 0;
    if (self == null || candidate == null || !this.globalPeers.has(peerId)) return 2;
    const candidateRank = this.cecrBucketRank(self ^ candidate);
    const bucketCovered = this.getConnectedPeers().some((connectedPeerId) => {
      const connected = this.cecrNumericPeerId(connectedPeerId);
      return connected != null && this.cecrBucketRank(self ^ connected) === candidateRank;
    });
    return bucketCovered ? 2 : 1;
  }

  private cecrProtectedConnectedPeerIds(): Set<string> {
    const protectedIds = this.cecrCoordinateNeighbors();
    const self = this.cecrNumericPeerId(this.clientId ?? '');
    if (self == null) return protectedIds;
    // Bucket representatives are protected only with room to spare beyond the
    // coordinate neighbours. With maxPeers 2 there is none: protecting them
    // kept non-neighbour links in the way and the ring never joined up.
    if (this.config.maxPeers <= protectedIds.size) return protectedIds;
    const representativeByBucket = new Map<number, string>();
    for (const peerId of this.getConnectedPeers().slice().sort()) {
      const peer = this.cecrNumericPeerId(peerId);
      if (peer == null) continue;
      const rank = this.cecrBucketRank(self ^ peer);
      if (!representativeByBucket.has(rank)) representativeByBucket.set(rank, peerId);
    }
    for (const peerId of representativeByBucket.values()) protectedIds.add(peerId);
    return protectedIds;
  }

  private maybeRebalanceForCloserPeer(candidates: string[]): boolean {
    const selfId = this.normalizePeerId(this.clientId);
    if (!selfId || this.config.tolerantPeers <= 0) return false;

    const now = Date.now();
    if (now < this.rebalanceCooldownUntilMs) {
      return false;
    }

    const connectedPeers = this.getConnectedPeers();
    if (connectedPeers.length < this.config.maxPeers || connectedPeers.length === 0 || candidates.length === 0) {
      return false;
    }

    // Only rebalance from healthy surplus; avoid destabilizing minimally connected nodes.
    if (connectedPeers.length <= this.config.minPeers) {
      return false;
    }

    const reservedDropPeerIds = new Set(this.pendingRebalanceDropByTarget.values());
    const cecrProtectedPeerIds = this.cecrProtectedConnectedPeerIds();
    const connectedByDistance = connectedPeers
      .filter((peerId) => !reservedDropPeerIds.has(peerId))
      .map((peerId) => ({
        peerId,
        distance: this.peerDistance(selfId, peerId),
        connectedAt: this.peerConnectedAtMs.get(peerId) ?? 0,
        cecrProtected: cecrProtectedPeerIds.has(peerId),
      }))
      .sort((a, b) => {
        if (a.cecrProtected !== b.cecrProtected) return a.cecrProtected ? -1 : 1;
        return a.distance < b.distance ? -1 : a.distance > b.distance ? 1 : a.peerId.localeCompare(b.peerId);
      });

    const candidateByDistance = candidates
      .map((peerId) => ({
        peerId,
        distance: this.peerDistance(selfId, peerId),
        discoveredAt: this.discoveredAtMs.get(peerId) ?? 0,
        lastAttemptAt: this.rebalanceAttemptAtMs.get(peerId) ?? 0
      }))
      .sort((a, b) => {
        const cecrOrder = this.cecrOverlayDialPriority(a.peerId) - this.cecrOverlayDialPriority(b.peerId);
        if (cecrOrder !== 0) return cecrOrder;
        const capacityOrder = this.compareCapacityPriority(a.peerId, b.peerId);
        if (capacityOrder !== 0) return capacityOrder;
        return a.distance < b.distance ? -1 : a.distance > b.distance ? 1 : a.peerId.localeCompare(b.peerId);
      });

    const farthestConnected = connectedByDistance[connectedByDistance.length - 1];
    const closestCandidate = candidateByDistance.find((candidate) => {
      const discoveredAgeMs = now - candidate.discoveredAt;
      const sinceAttemptMs = now - candidate.lastAttemptAt;
      return discoveredAgeMs >= 1_000 && sinceAttemptMs >= 5_000;
    });

    // Rebalance only when the newcomer is genuinely closer than our weakest edge.
    if (!closestCandidate || !farthestConnected) {
      return false;
    }

    // Every link we hold is one the overlay needs (coordinate neighbours,
    // bucket representatives): the overflow would only be trimmed off again,
    // and the peer we dialled would shed a link to take us. That dial/shed
    // loop never stopped on a token ring.
    if (farthestConnected.cecrProtected) {
      return false;
    }

    // Keep existing edges sticky to prevent oscillation. Four seconds let a
    // settled mesh keep trading links: each swap freed a slot at the far end,
    // which dialled someone full, who shed a link in turn, every minute.
    const connectedAgeMs = now - (farthestConnected.connectedAt || 0);
    if (connectedAgeMs < REBALANCE_EDGE_MIN_AGE_MS) {
      return false;
    }

    // A saturated CECR overlay must converge. Replacing a healthy edge merely
    // because another candidate has waited a few seconds creates a permanent
    // dial/drop cycle: every excluded peer eventually qualifies, displaces a
    // live edge, and makes the displaced peer the next "stale" candidate.
    // Rebalance only for an actual CECR coverage repair or a materially closer
    // coordinate. Cross-component admission is handled separately by tolerant
    // overflow plus trimExcessPeers(), which preserves graph bridges.
    // Repair means a missing coordinate neighbour, or (with spare capacity) an
    // uncovered distance bucket.
    const candidatePriority = this.cecrOverlayDialPriority(closestCandidate.peerId);
    const repairsCecrOverlay = candidatePriority === 0
      || (candidatePriority === 1 && this.config.maxPeers > this.cecrCoordinateNeighbors().size);
    // A swap only for a coordinate under half the distance: smaller gains are
    // not worth the two links (ours and the one the far end sheds) they cost.
    const materiallyCloser = repairsCecrOverlay || closestCandidate.distance * 2n < farthestConnected.distance;
    if (!materiallyCloser) {
      return false;
    }

    // Critical safety check: never rebalance if it would leave a peer isolated.
    // The peer we're dropping should either have other connections we're aware of,
    // or be part of a mesh large enough that they can't become isolated.
    // Conservative: only rebalance when at least 2+ peers beyond what we're touching
    // are in the discovered set, ensuring the dropped peer has alternatives.
    const otherDiscoveredPeers = Array.from(this.discoveredPeers)
      .filter((p) => {
        const id = this.normalizePeerId(p);
        return id && id !== selfId && id !== farthestConnected.peerId && id !== closestCandidate.peerId;
      }).length;

    if (otherDiscoveredPeers < 1) {
      return false;
    }

    this.rebalanceCooldownUntilMs = now + this.rebalanceCooldownMs;
    this.rebalanceCooldownMs = Math.min(REBALANCE_COOLDOWN_MAX_MS, this.rebalanceCooldownMs * 2);
    this.rebalanceAttemptAtMs.set(closestCandidate.peerId, now);
    this.rebalanceAttemptAtMs.set(farthestConnected.peerId, now);
    this.pendingRebalanceDropByTarget.set(closestCandidate.peerId, farthestConnected.peerId);
    this.emit('signaling:log', {
      message: `[rebalance] dial priority ${closestCandidate.peerId.slice(0, 8)} then drop ${farthestConnected.peerId.slice(0, 8)}`
    });

    this.connectToPeerInternal(closestCandidate.peerId, true);
    if (!this.peers.has(closestCandidate.peerId) && !this.connecting.has(closestCandidate.peerId)) {
      this.pendingRebalanceDropByTarget.delete(closestCandidate.peerId);
      return false;
    }
    return true;
  }

  /**
   * Initialize and connect to the signaling server
   */
  async init(): Promise<void> {
    // In Node, WebRTC (werift) and WebSocket are installed as the browser globals first; a clear error
    // if there is none, rather than "RTCPeerConnection is not defined" later (spec/mesh.md §9).
    await ensureNodeWebRtc();
    const signalingCandidates = Array.from(new Set(
      this.config.signalingServers.map((url) => this.normalizeSignalingUrl(url))
    ));
    const {
      identity,
      requestedPeerId,
      previousPeerId,
      previousIdentity,
      previousPeerSignalUrls,
      retiredPeerIds,
    } = await this.loadOrCreateBrowserPeerId(signalingCandidates);
    this.peerIdentity = identity;
    // Identity is local and authoritative. Do not make it wait for relay
    // discovery or registration; the same ID is used for relay ranking.
    this.clientId = requestedPeerId;
    this.addSelfAlias(requestedPeerId);
    this.emit('identity:ready', { clientId: requestedPeerId });
    // Query one bootstrap and select the closest relay. That relay owns the
    // client connection; FreeRTC's Kademlia overlay federates discovery.
    // The relays are chosen for this room: its relays, healthy local ones
    // first, then by measured score (relay-choice.ts), staying on the last
    // one unless another is clearly better.
    const relayNodeIds = new Map<string, string>();
    const signalingUrls = this.config.automaticSignalingServer
      ? await discoverClosestSignalingServers({
        bootstrapServer: this.config.signalingServer,
        peerId: requestedPeerId,
        fallbackServers: signalingCandidates,
        limit: DEFAULT_CLOSE_SIGNALING_RELAY_COUNT,
        network: this.config.networkId,
        room: this.config.sessionId,
        measurements: (nodeId) => this.relayScores.measurement(nodeId),
        previousUrl: previousPeerSignalUrls[0] ?? null,
        onRelays: (relays) => { for (const relay of relays) relayNodeIds.set(relay.url, relay.nodeId); },
        directory: this.config.relayDirectory,
      })
      : [this.normalizeSignalingUrl(this.config.signalingServer)];
    this.relayNodeIds = relayNodeIds;
    // Only the selected relay receives this identity announcement.
    this.rememberBrowserPeerSignalUrls(signalingUrls.slice(0, 1));
    this.emit('signaling:log', {
      message: `[signal] close federated relays ${signalingUrls.join(' -> ')}`,
    });
    for (const peerId of retiredPeerIds) {
      this.retiredPeerIds.add(peerId);
      this.addSelfAlias(peerId);
    }

    this.signalingClient = new FreeRTCClientAdapter(signalingUrls, {
      networkId: this.config.networkId,
      roomId: this.config.sessionId,
      identity,
      identityMode: this.identityMode,
      peerId: requestedPeerId,
      previousPeerId,
      previousIdentity,
      previousPeerSignalUrls,
      retiredPeerIds,
      iceServers: this.config.iceServers,
      trickleIce: this.config.trickleIce,
      role: this.role,
      // Stay reachable on the relay while a coordinate neighbour is not yet
      // linked. That neighbour may sit in another part of the mesh, where
      // only the relay can carry the offer; both ends hold until it forms.
      relayHold: () => this.missingCoordinateNeighbour(),
      meshSignaling: {
        canRoute: (peerId: string) => this.meshCanSignal(peerId),
        send: (envelope: Record<string, unknown>) => {
          try {
            return this.meshSignaling?.send(envelope) === true;
          } catch {
            return false;
          }
        },
      },
    });

    this.startLocalRelayReturn();

    // Set up signaling event handlers
    this.relayAttemptStartedAt = Date.now();
    this.signalingClient.on('relay:failed', (data: { signalUrl?: string }) => {
      const nodeId = this.relayNodeIds.get(String(data?.signalUrl || ''));
      if (nodeId) this.relayScores.recordJoin(nodeId, { ok: false });
      this.relayAttemptStartedAt = Date.now();
    });
    this.signalingClient.on('connected', (data: { clientId: string; requestedClientId?: string; previousClientId?: string; signalUrl?: string }) => {
      const joinedNodeId = this.relayNodeIds.get(String(data?.signalUrl || signalingUrls[0] || ''));
      if (joinedNodeId && this.relayAttemptStartedAt) {
        this.relayScores.recordJoin(joinedNodeId, { ok: true, joinMs: Date.now() - this.relayAttemptStartedAt });
        this.relayAttemptStartedAt = 0;
      }
      const rawClientId = data?.clientId;
      const nextClientId = this.normalizePeerId(rawClientId);
      this.clientId = nextClientId;
      this.lastSignalingReconnectAtMs = Date.now();
      this.addSelfAlias(nextClientId);
      this.addSelfAlias(data?.requestedClientId);
      this.addSelfAlias(data?.previousClientId);
      this.renewLocalMembership(true);
      this.startMembershipLoop();
      this.emit('signaling:connected', {
        clientId: this.clientId,
        rawClientId,
        signalingServer: data?.signalUrl || signalingUrls[0],
      });
      
      if (this.config.autoDiscover) {
        this.signalingClient.joinSession(this.config.sessionId);
      }

      if (this.config.autoConnect) {
        this.startMaintenanceLoop();
      }
    });

    this.signalingClient.on('disconnected', () => {
      this.emit('signaling:disconnected');
    });

    this.signalingClient.on('sidechannel', (data: { peerId: string; name: string; channel: RTCDataChannel }) => {
      this.emit('peer:sidechannel', data);
    });

    this.signalingClient.on('lifecycle:resume', (data: { reason?: string }) => {
      this.recoverMeshAfterInactivity(String(data?.reason || 'resume'));
    });

    this.signalingClient.on('joined', (data: { sessionId: string; clients: string[] }) => {
      // Add existing peers to discovered list
      data.clients.forEach((rawPeerId: string) => {
        const peerId = this.normalizePeerId(rawPeerId);
        this.addDiscoveredPeer(peerId);
      });

      if (this.config.autoConnect) {
        this.maintainPeerConnections();
      }
    });

    this.signalingClient.on('peer-joined', (data: { peerId: string }) => {
      const peerId = this.normalizePeerId(data.peerId);
      if (peerId) {
        this.addDiscoveredPeer(peerId);
        if (this.config.autoConnect) {
          this.maintainPeerConnections();
        }
      }
    });

    this.signalingClient.on('peer-left', (data: { peerId: string }) => {
      this.handleSignalingPeerLeft(data.peerId);
    });

    this.signalingClient.on('peers-updated', (data: { peers: string[]; activePeers?: string[] }) => {
      this.reconcileSignalingPeers(
        Array.isArray(data?.peers) ? data.peers : [],
        Array.isArray(data?.activePeers) ? data.activePeers : undefined,
      );
      if (this.config.autoConnect) {
        this.maintainPeerConnections();
      }
    });

    this.signalingClient.on('rtc:connecting', (data: { peerId: string }) => {
      this.trackRtcNegotiation(data?.peerId);
    });

    this.signalingClient.on('rtc:connected', (data: { peerId: string }) => {
      const peerId = this.normalizePeerId(data.peerId);
      if (!peerId || this.isSelfAlias(peerId) || this.retiredPeerIds.has(peerId)) {
        try { this.signalingClient?.closeConnection?.(peerId); } catch { /* ignore */ }
        return;
      }
      this.orphanRtcFirstSeenAtMs.delete(peerId);
      let peerConnection = this.peers.get(peerId);
      if (!peerConnection) {
        // Inbound connection — FreeRTC accepted and fully established without us initiating.
        peerConnection = { id: peerId, connected: false, initiator: false };
        this.peers.set(peerId, peerConnection);
      }
      if (peerConnection.connected) return; // guard against duplicate events
      this.connectionStartedAtMs.delete(peerId);
      this.negotiationPhaseByPeerId.delete(peerId);
      peerConnection.connected = true;
      this.peerConnectedAtMs.set(peerId, Date.now());
      this.connecting.delete(peerId);
      if (!this.globalPeers.has(peerId)) {
        this.bridgeGraceUntilMs.set(peerId, Date.now() + BRIDGE_GRACE_MS);
      }
      this.noteLocalCapacityChanged();
      this.noteLink(peerId, 'up', 'local', 'connected');
      this.emit('peer:connected', peerId);

      const rebalanceDropPeerId = this.pendingRebalanceDropByTarget.get(peerId);
      if (rebalanceDropPeerId) {
        this.pendingRebalanceDropByTarget.delete(peerId);
        if (rebalanceDropPeerId !== peerId && this.peers.get(rebalanceDropPeerId)?.connected) {
          if (this.getConnectedPeerCount() > this.config.maxPeers) {
            this.disconnectFromPeer(rebalanceDropPeerId, 'capacity_shed');
          }
        }
      }

      // Inbound accepts can temporarily exceed maxPeers; trim immediately.
      this.trimExcessPeers();

      if (this.config.autoConnect) {
        this.maintainPeerConnections();
      }

      if (this.getConnectedPeers().length >= this.config.minPeers) {
        this.emit('mesh:ready');
      }

      // Announce the new local degree to every neighbor so scarce-slot
      // prioritization converges across the network.
      this.broadcastMembership();
    });

    this.signalingClient.on('rtc:disconnected', (data: { peerId: string; reason?: string }) => {
      const peerId = this.normalizePeerId(data.peerId);
      if (!peerId || this.isSelfAlias(peerId)) return;

      if (this.pendingRebalanceDropByTarget.has(peerId)) {
        this.pendingRebalanceDropByTarget.delete(peerId);
      }
      for (const [targetPeerId, dropPeerId] of Array.from(this.pendingRebalanceDropByTarget.entries())) {
        if (dropPeerId === peerId) {
          this.pendingRebalanceDropByTarget.delete(targetPeerId);
        }
      }

      // FreeRTC already closed the connection; clean up tracking state only.
      const peerConnection = this.peers.get(peerId);
      if (peerConnection) {
        this.connectionStartedAtMs.delete(peerId);
        this.negotiationPhaseByPeerId.delete(peerId);
        const wasConnected = peerConnection.connected;
        const connectedAt = this.peerConnectedAtMs.get(peerId) ?? 0;
        this.peers.delete(peerId);
        this.peerConnectedAtMs.delete(peerId);
        this.connecting.delete(peerId);
        // The other end shed a link we had just dialled: it was full. Hold
        // off filling free slots for a while (longer each time) instead of
        // pushing the next full peer into shedding someone else.
        if (
          data.reason === 'capacity_shed'
          && peerConnection.initiator
          && connectedAt > 0
          && Date.now() - connectedAt < FILL_REFUSED_WINDOW_MS
        ) {
          this.fillBackoffMs = Math.min(FILL_BACKOFF_MAX_MS, Math.max(FILL_BACKOFF_MIN_MS, this.fillBackoffMs * 2));
          this.fillBackoffUntilMs = Date.now() + this.fillBackoffMs;
        }
        if (wasConnected) {
          this.noteLink(peerId, 'down', 'remote', data.reason || 'unknown');
          this.noteTransportDisconnect(peerId, connectedAt, data.reason);
          this.noteLocalCapacityChanged();
          this.emit('peer:disconnected', peerId);
          this.broadcastMembership();
        }
        if (this.config.autoConnect) {
          this.maintainPeerConnections();
        }
      }
    });

    this.signalingClient.on('rtc:negotiation-failed', (data: { peerId: string; reason?: string }) => {
      const peerId = this.normalizePeerId(data?.peerId);
      if (!peerId || this.isSelfAlias(peerId)) return;
      this.noteDialFailure(peerId);
      // Do not reuse the same relay snapshot after terminal offer exhaustion.
      // A subsequent fresh snapshot can make this peer active again.
      this.activeSignalingPeers.delete(peerId);
    });

    // No relay has this peer (the relay said so): it has left. Stop dialling
    // it for a minute, instead of sending offers and ICE
    // candidates that every relay serving the room would chase.
    this.signalingClient.on('peer:gone', (data: { peerId: string }) => {
      const peerId = this.normalizePeerId(data?.peerId);
      if (!peerId || this.isSelfAlias(peerId) || this.peers.get(peerId)?.connected) return;
      this.activeSignalingPeers.delete(peerId);
      this.discoveredPeers.delete(peerId);
      this.connecting.delete(peerId);
      if (this.peers.has(peerId)) this.peers.delete(peerId);
      this.dialBackoffUntilMs.set(peerId, Date.now() + PEER_GONE_BACKOFF_MS);
      this.emit('signaling:log', { message: `[signal] ${peerId.slice(0, 12)} is on no relay: no longer dialling it` });
    });

    this.signalingClient.on('rtc:data', (data: { peerId: string; data: any }) => {
      // Bytes with a message (sendBytes): handed on as such, not parsed as text.
      if (data.data instanceof Uint8Array) {
        const decoded = decodeBytesFrame(data.data);
        if (decoded) this.emit('peer:bytes', { peerId: data.peerId, meta: decoded.meta, bytes: decoded.bytes });
        return;
      }
      const msg = this.tryParseMembership(data.data);
      if (msg) {
        this.mergeMembership(msg.peers, msg.retiredPeers, msg.capacities, msg.topology, data.peerId, msg.records);
      } else {
        this.emit('peer:data', data);
      }
    });

    this.signalingClient.on('error', (error: any) => {
      this.emit('signaling:error', error);
    });

    this.signalingClient.on('signaling:log', (data: { message: string }) => {
      this.emit('signaling:log', data);
    });

    // Connect to the signaling server
    this.signalingClient.connect();
  }

  private startMaintenanceLoop(): void {
    if (this.maintenanceTimer) return;
    if (!this.config.maintenanceIntervalMs || this.config.maintenanceIntervalMs <= 0) return;

    this.maintenanceTimer = setInterval(() => {
      try {
        this.maybeRefreshDiscovery();
        this.recoverStaleConnectedPeers('maintenance');
        this.maybeRecoverStalledNegotiations();
        this.maintainPeerConnections();
        this.maybeHardResetUnderConnected();
      } catch {
        // ignore
      }
    }, this.config.maintenanceIntervalMs);
  }

  private startMembershipLoop(): void {
    if (this.membershipTimer) return;
    this.membershipTimer = setInterval(() => {
      try {
        this.renewLocalMembership(true);
        this.pruneMembershipRecords();
        this.broadcastMembership();
      } catch {
        // best-effort membership maintenance
      }
    }, this.config.membershipGossipIntervalMs);
  }

  private maybeRefreshDiscovery(): void {
    if (!this.config.autoDiscover) return;

    const connected = this.getConnectedPeers().length;
    const pending = this.getPendingPeerCount();
    const now = Date.now();
    const underConnected = connected < this.config.minPeers;
    const hasFewCandidates = this.discoveredPeers.size < this.config.minPeers;
    const saturatedWithoutSpareCandidates = connected >= this.config.maxPeers && this.discoveredPeers.size <= connected;
    const negotiationNeedsFreshSnapshot = pending > 0;

    if (!underConnected && !hasFewCandidates && !saturatedWithoutSpareCandidates && !negotiationNeedsFreshSnapshot) return;
    if (now - this.lastDiscoveryRefreshAtMs < this.discoveryRefreshWaitMs) return;

    this.lastDiscoveryRefreshAtMs = now;
    this.discoveryRefreshWaitMs = Math.min(this.discoveryRefreshWaitMs * 2, DISCOVERY_REFRESH_MAX_MS);
    try {
      this.signalingClient?.joinSession(this.config.sessionId);
    } catch {
      // ignore
    }

    // Do not force signaling reconnects here.
    // Reconnect churn can reset discovery repeatedly and prevent peer convergence.
  }

  /**
   * Revalidate transports after browser suspension, network changes, or focus
   * restoration. Browsers do not always deliver every lifecycle event, so the
   * maintenance loop also calls the same stale-channel check.
   */
  public recoverAfterInactivity(reason: string = 'resume'): void {
    let adapterTriggeredMeshRecovery = false;
    try {
      adapterTriggeredMeshRecovery = this.signalingClient?.recoverAfterInactivity?.(reason) === true;
    } catch {
      // Continue with local transport validation even if signaling recovery fails.
    }

    if (!adapterTriggeredMeshRecovery) {
      this.recoverMeshAfterInactivity(reason);
    }
  }

  private recoverMeshAfterInactivity(reason: string): void {
    const now = Date.now();
    // A thaw is a new recovery opportunity. No failure, dial, discovery, or
    // rebalance backoff from before suspension may delay it. Active negotiation
    // age remains intact so a permanently stuck transport still reaches its
    // safety deadline. A focus or visibility change is no thaw: the backoffs
    // are wall-clock times and stay, or every click into the window re-dialled
    // the peers that had just failed.
    if (!isAttentionChangeOnly(reason)) {
      this.dialFailureCount.clear();
      this.dialBackoffUntilMs.clear();
    }
    this.rebalanceAttemptAtMs.clear();
    this.rebalanceCooldownUntilMs = 0;
    this.rebalanceCooldownMs = REBALANCE_COOLDOWN_MS;
    this.lastUnderConnectedRecoveryAtMs = 0;
    this.noteDiscoveryNews();
    this.underConnectedSinceMs = null;

    try {
      this.maybeRefreshDiscovery();
      if (!this.config.autoConnect) return;

      this.emit('signaling:log', {
        message: `[webrtc] ${reason} recovery: revalidating transports immediately`,
      });
      this.recoverOrphanedRtcNegotiations(now);
      this.maybeRecoverStalledNegotiations();
      this.maintainPeerConnections();
    } catch {
      // The regular maintenance loop will retry.
    }
  }

  private recoverStaleConnectedPeers(_reason: string): void {
    // FreeRTC and its adapter own transport restoration and emit rtc:disconnected
    // only after the restore/reannounce window has genuinely failed. Removing a
    // connection here used to race that window once per maintenance tick and
    // discarded FreeRTC's cached answer while its duplicate-offer record lived on.
  }

  /**
   * FreeRTC can retain a half-open connection that never became a PartialMesh
   * peer. Without local peer/pending state, the normal negotiation watchdog
   * cannot see it, while connectToPeerInternal treats it as active forever.
   */
  private recoverOrphanedRtcNegotiations(now: number = Date.now()): void {
    const connections = (this.signalingClient as any)?.client?.mesh?.connections;
    if (!connections || typeof connections.entries !== 'function') return;

    for (const [rawPeerId, entry] of Array.from(connections.entries()) as Array<[string, any]>) {
      const peerId = this.normalizePeerId(rawPeerId);
      if (!peerId) continue;
      if (this.peers.has(peerId) || this.connecting.has(peerId)) {
        this.orphanRtcFirstSeenAtMs.delete(peerId);
        continue;
      }

      const connectionState = String(entry?.connection?.connectionState ?? entry?.state ?? '').toLowerCase();
      const channelState = String(entry?.channel?.readyState ?? '').toLowerCase();
      // A connected RTCPeerConnection without an open data channel is not a
      // usable mesh edge and must remain subject to the orphan timeout.
      if (channelState === 'open') {
        this.orphanRtcFirstSeenAtMs.delete(peerId);
        continue;
      }

      const lastSeen = Number(entry?.lastSeen);
      const initialObservation = Number.isFinite(lastSeen) && lastSeen > 0
        ? Math.min(now, lastSeen)
        : now;
      const firstSeenAt = this.orphanRtcFirstSeenAtMs.get(peerId) ?? initialObservation;
      this.orphanRtcFirstSeenAtMs.set(peerId, firstSeenAt);
      // FreeRTC refreshes lastSeen for every repeated offer/ICE packet. That is
      // signaling activity, not proof that the data channel is progressing.
      // Age the orphan from our first observation so relayed retries cannot
      // keep a permanently non-open negotiation alive forever.
      const orphanAgeMs = Math.max(0, now - firstSeenAt);
      const terminalTransport = connectionState === 'failed'
        || connectionState === 'closed'
        || String(entry?.state ?? '').toLowerCase() === 'dead';
      // A genuine inbound negotiation is now registered through
      // rtc:connecting. Anything still untracked is internal FreeRTC residue.
      // FreeRTC exhausts its offer retry loop in under three seconds, so six
      // seconds leaves a full second attempt without retaining a dead ICE/data
      // channel for the old 30-second window.
      const staleAfterMs = terminalTransport
        ? 0
        : Math.max(6_000, this.config.connectionTimeoutMs);
      if (orphanAgeMs < staleAfterMs) continue;

      this.orphanRtcFirstSeenAtMs.delete(peerId);
      this.noteDialFailure(peerId);
      // The peer id travels IN the message: every log line downstream —
      // including watcher diagnostics relayed to other machines — names who
      // the failing negotiation was with, or the stall stream is
      // unattributable noise.
      this.emit('peer:error', {
        peerId,
        error: new Error(`Untracked negotiation stalled (${connectionState || 'unknown'}/${channelState || 'closed'}) with ${String(peerId).slice(0, 12)}`),
      });
      this.emit('signaling:log', {
        message: `[webrtc] purging stale untracked negotiation to ${peerId}; retrying`,
      });
      try {
        this.signalingClient?.closeConnection?.(peerId);
      } catch {
        try { connections.delete?.(peerId); } catch { /* best-effort */ }
      }
    }

    for (const peerId of Array.from(this.orphanRtcFirstSeenAtMs.keys())) {
      if (!connections.has?.(peerId)) this.orphanRtcFirstSeenAtMs.delete(peerId);
    }
  }

  private maybeRecoverStalledNegotiations(): void {
    const now = Date.now();
    const connectedCount = this.getConnectedPeerCount();
    const isolated = connectedCount === 0 && this.dialCandidatePeerIds(true).length > 0;
    // Never race FreeRTC's 2.85-second offer retry loop. Six seconds permits a
    // complete retry but bounds stuck ICE/data-channel state instead of
    // retaining it for 30 seconds (and multiplying it across browser tabs).
    const ownerTimeoutMs = Math.max(NEGOTIATION_DEAD_TRANSPORT_DEADLINE_MS, this.config.connectionTimeoutMs);
    const activeIceTimeoutMs = Math.max(NEGOTIATION_ACTIVE_ICE_DEADLINE_MS, this.config.connectionTimeoutMs);
    // An offer on the wire is FreeRTC's to give up on: its retry budget runs
    // sixteen seconds now, because a busy watcher answers late. Executing the
    // dial here at four seconds threw away every answer that arrived after
    // it ("queued answer (no connection yet)") and redialed into the same
    // wait; only a dead transport still gets the short deadline.
    const offerTimeoutMs = Math.max(NEGOTIATION_OFFER_DEADLINE_MS, this.config.connectionTimeoutMs);

    for (const peer of this.peers.values()) {
      if (peer.connected) {
        this.negotiationPhaseByPeerId.delete(peer.id);
        continue;
      }

      const rtcEntry = (this.signalingClient as any)?.client?.mesh?.connections?.get?.(peer.id);
      // An open data channel is a working transport whatever the handshake
      // above it is still doing; executing the peer here closed channels
      // that had opened a second earlier and the pair redialed forever.
      if (rtcEntry?.channel?.readyState === 'open') {
        this.negotiationPhaseByPeerId.delete(peer.id);
        continue;
      }
      const pc = rtcEntry?.connection;
      const signalingState = pc?.signalingState ?? 'unknown';
      const connectionState = pc?.connectionState ?? rtcEntry?.state ?? 'unknown';
      const dataState = rtcEntry?.channel?.readyState ?? 'closed';

      const stalledOffer = signalingState === 'have-local-offer' && dataState !== 'open';
      const deadTransport = connectionState === 'failed' || connectionState === 'closed' || rtcEntry?.state === 'dead';
      const noRtcProgress = !rtcEntry && this.connecting.has(peer.id);
      const connectedWithoutChannel = signalingState === 'stable'
        && dataState !== 'open'
        && connectionState === 'connected';
      const activeIce = signalingState === 'stable'
        && dataState !== 'open'
        && (connectionState === 'new' || connectionState === 'connecting');
      const repeatedlyFailing = (this.dialFailureCount.get(peer.id) ?? 0) >= 2;
      // A werift↔browser handshake reaches "peer connection connected" with
      // the SCTP association and data channel still opening. Killing that
      // window with the short stalled-offer deadline tore down handshakes
      // that were milliseconds from completing — a native Node watcher was
      // hit on nearly every attempt. Both live transport phases get the
      // longer deadline; only a stalled offer or a dead transport gets the
      // short one.
      const timeoutMs = (activeIce || connectedWithoutChannel)
        ? activeIceTimeoutMs
        : deadTransport ? ownerTimeoutMs : offerTimeoutMs;

      // Age the negotiation per phase: every observable step forward (offer
      // answered → ICE running → peer connection connected) restarts the
      // deadline, because progress is evidence the handshake is alive. The
      // total budget still bounds the whole attempt so phase changes cannot
      // extend it forever.
      const phase = deadTransport ? 'dead'
        : connectedWithoutChannel ? 'sctp'
          : activeIce ? 'ice'
            : stalledOffer ? 'offer'
              : noRtcProgress ? 'pending' : 'idle';
      const startedAt = this.connectionStartedAtMs.get(peer.id) ?? now;
      const tracked = this.negotiationPhaseByPeerId.get(peer.id);
      const firstSeenAt = tracked?.firstSeenAt ?? startedAt;
      if (!tracked || tracked.phase !== phase) {
        this.negotiationPhaseByPeerId.set(peer.id, { phase, firstSeenAt });
        // The first observation keeps the dial clock; a phase change restarts
        // it so the next phase gets its own full window.
        if (tracked) this.connectionStartedAtMs.set(peer.id, now);
      }
      const ageMs = Math.max(0, now - (this.connectionStartedAtMs.get(peer.id) ?? now));
      const totalAgeMs = Math.max(0, now - firstSeenAt);

      if (ageMs < timeoutMs && totalAgeMs < NEGOTIATION_TOTAL_BUDGET_MS) continue;
      if (!stalledOffer && !deadTransport && !noRtcProgress && !connectedWithoutChannel && !activeIce) {
        continue;
      }
      this.negotiationPhaseByPeerId.delete(peer.id);

      this.noteDialFailure(peer.id);
      // Same rule as the untracked variant: the message names the peer, so
      // every consumer attributes the stall without code changes.
      this.emit('peer:error', {
        peerId: peer.id,
        error: new Error(`Negotiation stalled (signaling=${signalingState} connection=${connectionState} dataChannel=${dataState}) with ${peer.id.slice(0, 12)}`)
      });
      this.removePeer(peer.id);

      if (isolated) {
        // removePeer immediately runs maintenance. The failed target remains
        // quarantined so another candidate gets the recovery slot.
        if (connectedWithoutChannel || activeIce || repeatedlyFailing) this.maybeHardResetUnderConnected();
      }
      return;
    }
  }

  private maybeHardResetUnderConnected(): void {
    const signalingConnected = this.signalingClient?.isConnected?.() ?? true;
    if (!signalingConnected) {
      this.underConnectedSinceMs = null;
      return;
    }

    const thresholdMs = this.config.underConnectedResetMs;
    if (!thresholdMs || thresholdMs <= 0) return;

    const connected = this.getConnectedPeers().length;
    const pending = this.getPendingPeerCount();
    const oldestPendingAge = this.getOldestPendingAgeMs();
    const candidatePeerIds = this.dialCandidatePeerIds(connected === 0);
    const hasEnoughCandidates = candidatePeerIds.length >= this.config.minPeers;
    const hasAnyCandidate = candidatePeerIds.length > 0;
    const underConnected = connected < this.config.minPeers && hasEnoughCandidates;
    const isolated = connected === 0 && hasAnyCandidate;
    const isolatedThresholdMs = Math.max(3_500, Math.min(thresholdMs, 8_000));
    const hasStalePending = pending > 0 && oldestPendingAge >= isolatedThresholdMs;
    const hasRepeatedFailures = candidatePeerIds
      .some((peerId) => (this.dialFailureCount.get(peerId) ?? 0) >= 3);

    const now = Date.now();

    if (!underConnected && !isolated) {
      this.underConnectedSinceMs = null;
      return;
    }

    if (isolated && (hasStalePending || hasRepeatedFailures)) {
      if (now - this.lastUnderConnectedRecoveryAtMs < isolatedThresholdMs) {
        return;
      }
      this.lastUnderConnectedRecoveryAtMs = now;
      this.emit('signaling:log', {
        message: '[webrtc] isolated recovery: preserving FreeRTC negotiation and refreshing discovery',
      });
      this.signalingClient?.nudgeSignaling?.();
      try {
        this.signalingClient?.joinSession?.(this.config.sessionId);
      } catch {
        // FreeRTC will also refresh discovery on its regular heartbeat.
      }
      this.maintainPeerConnections();
      return;
    }

    // Preserve fresh negotiations while FreeRTC owns their retry window.
    if (pending > 0) {
      if (oldestPendingAge < thresholdMs) {
        this.underConnectedSinceMs = null;
        return;
      }
    }

    if (this.underConnectedSinceMs == null) {
      this.underConnectedSinceMs = now;
      return;
    }

    // Avoid repeated rapid resets if the environment is genuinely unable to connect.
    if (now - this.underConnectedSinceMs < thresholdMs) return;
    if (now - this.lastUnderConnectedRecoveryAtMs < thresholdMs) return;

    // Automatic recovery must not destroy healthy or in-flight FreeRTC state.
    // Refresh discovery and let the existing client own retries/backoff.
    this.lastUnderConnectedRecoveryAtMs = now;
    this.underConnectedSinceMs = now;
    this.emit('signaling:log', {
      message: '[webrtc] under-connected recovery: refreshing discovery without resetting FreeRTC',
    });
    this.signalingClient?.nudgeSignaling?.();
    try {
      this.signalingClient?.joinSession?.(this.config.sessionId);
    } catch {
      // FreeRTC will also refresh discovery on its regular heartbeat.
    }
    this.maintainPeerConnections();
  }

  private isPeerBackedOff(peerId: string): boolean {
    const until = this.dialBackoffUntilMs.get(peerId) ?? 0;
    return until > Date.now();
  }

  private noteDialFailure(peerId: string): void {
    const failures = (this.dialFailureCount.get(peerId) ?? 0) + 1;
    this.dialFailureCount.set(peerId, failures);
    this.lastDialFailureAtMs.set(peerId, Date.now());
    // FreeRTC has already exhausted the current negotiation generation. Keep
    // this exact target out for at least one maintenance turn so isolation can
    // rotate to a different live candidate instead of recreating it inline.
    //
    // A peer that keeps failing is not a blip: a browser tab the OS has put to
    // sleep answers the offer and then never completes a channel, stays
    // registered at the relay for as long as the tab exists, and changes id
    // only on reload. Retrying it every thirty seconds cost every peer in the
    // room a six-second failed handshake, all day, and read as "renegotiating"
    // in every console. After a run of failures, quarantine it for minutes;
    // the amnesty on a quiet clock (and a real suspend/resume) still forgives.
    const backoffMs = failures >= CHRONIC_DIAL_FAILURES
      ? CHRONIC_DIAL_QUARANTINE_MS
      : Math.min(30_000, 1_000 * Math.pow(2, Math.min(failures - 1, 5)));
    this.dialBackoffUntilMs.set(peerId, Date.now() + backoffMs);
  }

  private noteDialSuccess(peerId: string): void {
    this.dialFailureCount.delete(peerId);
    this.lastDialFailureAtMs.delete(peerId);
    this.dialBackoffUntilMs.delete(peerId);
  }

  private forgetStaleDialFailures(now: number): void {
    // Browsers wipe these counters on every tab focus through
    // lifecycle:resume. A Node peer (the GitPigeon watcher) has no lifecycle
    // events, so it needs the same amnesty on a clock: without it, failures
    // accumulated during one bad negotiation window pin every future redial
    // at the maximum backoff long after the network has recovered.
    for (const [peerId, failedAt] of this.lastDialFailureAtMs) {
      if (now - failedAt < DIAL_FAILURE_MEMORY_MS) continue;
      this.lastDialFailureAtMs.delete(peerId);
      this.dialFailureCount.delete(peerId);
    }
  }

  private noteLink(peerId: string, event: 'up' | 'down', by: 'local' | 'remote', reason: string): void {
    this.linkLog.push({ at: Date.now(), peer: peerId, event, by, reason, links: this.getConnectedPeers().length });
    if (this.linkLog.length > LINK_LOG_MAX) this.linkLog.splice(0, this.linkLog.length - LINK_LOG_MAX);
  }

  /** The last links that opened or closed, newest last: when, which peer, and why it closed. */
  getLinkLog(): Array<{ at: number; peer: string; event: 'up' | 'down'; by: 'local' | 'remote'; reason: string; links: number }> {
    return this.linkLog.map((entry) => ({ ...entry }));
  }

  private noteTransportDisconnect(peerId: string, connectedAt: number, reason?: string): void {
    // Locally-requested topology changes are not transport failures and should
    // not delay a later intentional reconnect. The reason string travels in
    // the FreeRTC `bye` frame, so a remote peer's intentional close arrives
    // here too — counting those as dial failures put both ends of a healthy
    // capacity shed into mutual backoff.
    if (reason === 'local_close' || reason === 'capacity_shed') return;
    // A link lost that we did not choose: the mesh changed, so rebalancing is
    // worth its first, short wait again.
    this.rebalanceCooldownMs = REBALANCE_COOLDOWN_MS;

    const connectedForMs = connectedAt > 0 ? Date.now() - connectedAt : 0;
    if (connectedForMs < STABLE_PEER_CONNECTION_MS) {
      this.noteDialFailure(peerId);
      return;
    }

    this.noteDialSuccess(peerId);
  }

  private noteStablePeerConnections(now: number): void {
    for (const [peerId, connectedAt] of this.peerConnectedAtMs) {
      if (!this.peers.get(peerId)?.connected) continue;
      if (now - connectedAt >= STABLE_PEER_CONNECTION_MS) {
        this.noteDialSuccess(peerId);
      }
    }
  }

  private noteIntentionalShed(peerId: string): void {
    // Avoid immediate reconnect loops for peers intentionally dropped due to saturation.
    this.dialBackoffUntilMs.set(peerId, Date.now() + 5_000);
  }

  /**
   * Hard reset peer connections (keeps signaling + discovered peers).
   * Useful for recovering from rare stuck negotiation/ICE states.
   */
  public hardReset(reason: string = 'manual'): void {
    this.lastHardResetAtMs = Date.now();
    this.underConnectedSinceMs = null;

    this.connectionStartedAtMs.clear();
    this.negotiationPhaseByPeerId.clear();
    this.peerConnectedAtMs.clear();
    this.pendingRebalanceDropByTarget.clear();

    const rtcConnections = (this.signalingClient as any)?.client?.mesh?.connections;
    const resetPeerIds = new Set<string>(this.peers.keys());
    if (rtcConnections && typeof rtcConnections.keys === 'function') {
      for (const rawPeerId of Array.from(rtcConnections.keys()) as string[]) {
        const peerId = this.normalizePeerId(rawPeerId);
        if (peerId) resetPeerIds.add(peerId);
      }
    }
    for (const peerId of resetPeerIds) {
      try {
        this.signalingClient?.closeConnection(peerId);
      } catch {
        // ignore
      }
    }

    const hadConnectedPeers = this.getConnectedPeerCount() > 0;
    this.peers.clear();
    this.connecting.clear();
    this.orphanRtcFirstSeenAtMs.clear();
    if (hadConnectedPeers) {
      this.noteLocalCapacityChanged();
      this.broadcastMembership();
    }

    // Re-announce/join to refresh discovery state in the signaling layer.
    try {
      if (this.signalingClient && this.config.sessionId) {
        this.signalingClient.joinSession(this.config.sessionId);
      }
    } catch {
      // ignore
    }

    if (this.config.autoConnect) {
      try {
        this.maintainPeerConnections();
      } catch {
        // ignore
      }
    }

    // Best-effort debug signal (config.debug).
    try {
      // eslint-disable-next-line no-console
      if (this.config.debug) console.warn(`[PartialMesh] hardReset(${reason}) clientId=${this.clientId ?? ''} discovered=${this.discoveredPeers.size}`);
    } catch {
      // ignore
    }
  }

  /**
   * Create a new peer connection
   */
  private createPeerConnection(peerId: string, initiator: boolean): PeerConnection {
    const peerConnection: PeerConnection = {
      id: peerId,
      connected: false,
      initiator
    };

    this.connectionStartedAtMs.set(peerId, Date.now());
    this.peers.set(peerId, peerConnection);

    if (initiator) {
      // Nudge signaling freshness right before dialing so relayed offer delivery
      // is less likely to stall when peers discover each other asymmetrically.
      this.signalingClient?.nudgeSignaling?.();
      // FreeRTC handles the full offer/answer/ICE exchange internally.
      this.signalingClient.initiateConnection(peerId, this.config.iceServers, this.config.trickleIce).catch((err: any) => {
        this.connecting.delete(peerId);
        this.noteDialFailure(peerId);
        this.connectionStartedAtMs.delete(peerId);
        this.negotiationPhaseByPeerId.delete(peerId);
        this.emit('peer:error', { peerId, error: err });
        this.removePeer(peerId);
      });
    }
    // Inbound-only records still use initiator=false; FreeRTC owns their answer.

    return peerConnection;
  }

  /**
   * Maintain the target number of peer connections
   */
  private dialCandidatePeerIds(includeLiveMembership: boolean): string[] {
    const activeDiscoveredPeers = Array.from(this.discoveredPeers)
      .filter((peerId) => this.activeSignalingPeers.has(peerId));
    // Prefer the relay's current snapshot whenever it is non-empty. The full
    // discovered set intentionally carries a short absence grace, but using
    // that grace list for dials can strand a ring behind suspended peers.
    const candidates = new Set<string>(
      this.hasActiveSignalingSnapshot ? activeDiscoveredPeers : this.discoveredPeers
    );
    // Mesh reachability decides how a dial is signaled, never who is dialed.
    // Treating every mesh-reachable member as a candidate made each node
    // dial the whole federation, overflow its degree, rebalance, drop edges
    // and redial them: a permanent storm of offers and ICE restarts.
    if (includeLiveMembership && activeDiscoveredPeers.length === 0) {
      for (const peerId of this.getGlobalPeers()) {
        // Discovery grace can retain an expired peer after the authoritative
        // active snapshot has rejected it. CECR must not make that exact stale
        // ID dialable again; it only fills peers absent from discovery.
        if (
          this.hasActiveSignalingSnapshot
          && this.discoveredPeers.has(peerId)
          && !this.activeSignalingPeers.has(peerId)
        ) continue;
        candidates.add(peerId);
      }
    }
    return Array.from(candidates).filter(
      (peerId) => !this.isSelfAlias(peerId) && !this.retiredPeerIds.has(peerId) && !this.hasLeft(peerId) && this.dialsRole(peerId),
    );
  }

  /** The role a relay listed this peer with (its announce's capabilities.role), or null. */
  public getPeerRole(peerId: string): string | null {
    return (this.signalingClient as { getPeerRole?: (id: string) => string | null } | null)?.getPeerRole?.(this.normalizePeerId(peerId)) ?? null;
  }

  /** Whether this peer dials that one on its own (dialRoles). */
  private dialsRole(peerId: string): boolean {
    if (!this.dialRoles) return true;
    const role = this.getPeerRole(peerId);
    return role !== null && this.dialRoles.has(role);
  }

  private maintainPeerConnections(): void {
    const now = Date.now();
    this.noteStablePeerConnections(now);
    this.forgetStaleDialFailures(now);
    this.recoverOrphanedRtcNegotiations(now);
    const connectedCount = this.getConnectedPeerCount();
    const pendingCount = this.getPendingPeerCount();
    const candidatePeerIds = this.dialCandidatePeerIds(connectedCount === 0);
    const emergencyIsolated = connectedCount === 0 && candidatePeerIds.length > 0;
    const totalInProgress = connectedCount + pendingCount;
    const allCandidates = candidatePeerIds.filter(
      peerId => !this.isSelfAlias(peerId) && !this.peers.has(peerId) && !this.connecting.has(peerId)
    );
    const available = allCandidates.filter(peerId => !this.isPeerBackedOff(peerId));

    const pickCandidates = (count: number): string[] => {
      if (available.length === 0 || count <= 0) return [];

      // Capacity comes first; the per-peer hash tie-breaker still spreads equal
      // candidates deterministically instead of creating a shared first target.
      const sorted = available.slice().sort((a, b) => this.compareDialCandidates(a, b));
      return sorted.slice(0, Math.min(count, sorted.length));
    };

    // Pending dials to peers that neither the relay lists nor the mesh
    // reaches are most likely to peers that are gone (their offers wait out a
    // long retry budget). They must not hold the slots an under-connected
    // peer needs: after a crowd left at once, a tab sat with no links for
    // half a minute, its slots held by dials to departed ring neighbours,
    // while a live peer the relay listed went undialled.
    const livePendingCount = Array.from(this.peers.values()).filter((peer) => (
      !peer.connected && (this.activeSignalingPeers.has(peer.id) || this.meshCanSignal(peer.id))
    )).length;
    // A peer fills its free slots only up to one below maxPeers; the last
    // slot is for others to dial in. Filling to the top kept a settled mesh
    // trading links forever: a peer that lost a link (to a shed or a
    // rebalance) at once dialled another, several dialled the same peer, it
    // went over and shed someone, who dialled again. A peer knocked down one
    // link now just stays there, and the chain stops after one step.
    const fillCeiling = Math.max(this.config.minPeers + 1, this.config.maxPeers - 1);
    if (connectedCount < this.config.minPeers && connectedCount + livePendingCount < this.config.minPeers && available.length > 0) {
      for (const peerId of pickCandidates(Math.max(1, this.config.minPeers - connectedCount))) {
        this.connectToPeerInternal(peerId, true);
      }
      return;
    }

    if (totalInProgress < this.config.minPeers) {
      // Need more connections.
      const needed = this.config.minPeers - totalInProgress;
      const emergencyBurst = emergencyIsolated ? Math.min(3, Math.max(2, available.length)) : 0;
      const dialCount = emergencyIsolated ? Math.max(needed, emergencyBurst) : needed;
      // Feed the best candidates through the live capacity gate. Isolation gets
      // a small parallel burst so one unreachable candidate cannot block recovery.
      const tryCount = available.length <= this.config.maxPeers * 2
        ? available.length
        : Math.max(dialCount, this.config.minPeers + 1);
      for (const peerId of pickCandidates(tryCount)) {
        this.connectToPeer(peerId);
      }
    } else if (totalInProgress < fillCeiling && available.length > 0) {
      if (now < this.rebalanceCooldownUntilMs || now < this.fillBackoffUntilMs) {
        return;
      }
      // A fill that has not been refused for a while earns its backoff back.
      if (this.fillBackoffMs > 0 && now - this.fillBackoffUntilMs > FILL_BACKOFF_MAX_MS) this.fillBackoffMs = 0;
      // Once the mesh is minimally healthy, keep adding a small number of bridge links.
      // This helps later-joining peers connect across sub-clusters instead of staying siloed.
      // Only to a peer with room, or one the mesh structure needs (a CECR
      // coordinate neighbour). Filling a free slot from a peer already full
      // made it accept, shed an older link, and leave that peer with a free
      // slot to fill the same way: a mesh that never settled, hundreds of
      // links torn down and redialled a minute.
      // A peer above its minimum is healthy: it fills only from a peer that
      // has said it has room. Even a coordinate neighbour that is full would
      // shed a link to take us, starting the same chain of sheds and fills;
      // in a settled mesh that alone traded links every minute.
      const healthy = connectedCount > this.config.minPeers;
      const withRoom = (peerId: string): boolean => {
        const capacity = this.freshPeerCapacity(peerId);
        if (!healthy && this.cecrOverlayDialPriority(peerId) === 0) return true;
        if (healthy) return Boolean(capacity) && capacity!.connectedPeers < capacity!.maxPeers;
        // A member of our part with no fresh advertisement is most likely
        // full (a settled peer advertises nothing new); only a peer outside
        // our membership is worth a dial on no information.
        if (!capacity) return !this.globalPeers.has(peerId);
        return capacity.connectedPeers < capacity.maxPeers;
      };
      const fill = pickCandidates(available.length).filter(withRoom).slice(0, 1);
      for (const peerId of fill) {
        this.connectToPeer(peerId);
      }
    } else if (connectedCount > this.config.maxPeers) {
      this.trimExcessPeers();
    } else if (
      connectedCount >= this.config.maxPeers
      && pendingCount < this.config.tolerantPeers
      && available.length > 0
    ) {
      // A peer the relay lists that our membership has never included is in
      // another part of the mesh. One link joins the parts (membership then
      // merges and the ring re-forms), so dial it within the tolerance even
      // though it is no coordinate neighbour of ours yet.
      // Only one peer of our part dials each such peer: the one of us on the
      // relay nearest to it. Every full peer dialling the same newcomer (or a
      // peer that never answers) was a storm of offers and overflow trims.
      const selfId = this.normalizePeerId(this.clientId);
      const ourListed = [selfId, ...Array.from(this.globalPeers).filter((peerId) => this.activeSignalingPeers.has(peerId))];
      const weAreNearest = (peerId: string): boolean => {
        const mine = this.peerDistance(selfId, peerId);
        return ourListed.every((member) => member === selfId || this.peerDistance(member, peerId) > mine);
      };
      const foreign = available.filter((peerId) => (
        !this.globalPeers.has(peerId)
        && this.activeSignalingPeers.has(peerId)
        && weAreNearest(peerId)
      ));
      if (foreign.length > 0 && now - this.lastBridgeDialAtMs >= BRIDGE_DIAL_INTERVAL_MS) {
        this.lastBridgeDialAtMs = now;
        const target = foreign.slice().sort((a, b) => this.compareDialCandidates(a, b))[0];
        this.emit('signaling:log', { message: `[bridge] dial ${target.slice(0, 8)}: listed by the relay, not in our membership` });
        this.connectToPeerInternal(target, true);
        return;
      }
      // Each tolerance slot can hold one bounded dial-before-drop attempt. This
      // makes the configured value a real concurrency budget without ever
      // raising the steady-state retained degree above maxPeers.
      if (this.maybeRebalanceForCloserPeer(available)) {
        return;
      }
    }
  }

  /**
   * Connect to a specific peer
   */
  public connectToPeer(peerId: string): void {
    this.connectToPeerInternal(peerId, false, true);
  }

  private connectToPeerInternal(peerId: string, allowTemporaryOverflow: boolean, asked = false): void {
    const selfId = this.normalizePeerId(this.clientId);
    const normalizedPeerId = this.normalizePeerId(peerId);
    // Dials of its own go only to the roles it dials; one asked for goes anywhere.
    if (!asked && normalizedPeerId && !this.dialsRole(normalizedPeerId)) return;
    const signalingConnected = this.signalingClient?.isConnected?.() ?? true;
    const emergencyIsolated = this.getConnectedPeerCount() === 0
      && this.dialCandidatePeerIds(true).length > 0;

    if (!signalingConnected && !this.meshCanSignal(peerId)) {
      try {
        this.signalingClient?.connect?.();
      } catch {
        // ignore
      }
      return;
    }

    if (!selfId) {
      // Signaling needs a stable local identity before it can address an offer.
      return;
    }
    if (!normalizedPeerId ||
        this.peers.has(normalizedPeerId) || 
        this.connecting.has(normalizedPeerId) || 
        this.isSelfAlias(normalizedPeerId) ||
        this.retiredPeerIds.has(normalizedPeerId) ||
        normalizedPeerId === selfId) {
      return;
    }

    const existingRtcEntry = (this.signalingClient as any)?.client?.mesh?.connections?.get?.(normalizedPeerId);
    if (existingRtcEntry) {
      // Treat any entry as live unless explicitly failed/closed.
      // state='new' is set by the debug handler right after an inbound offer is answered
      // (RTCPeerConnection.connectionState='new' during early ICE). If we don't guard this
      // window, the mesh layer fires a second outgoing dial that destroys the responder.
      const existingState = String(existingRtcEntry.state ?? existingRtcEntry.connection?.connectionState ?? '').toLowerCase();
      const isDefinitelyDead = existingState === 'failed' || existingState === 'closed';
      if (!isDefinitelyDead) {
        return;
      }
      try {
        this.signalingClient?.closeConnection?.(normalizedPeerId);
      } catch {
        // ignore
      }
    }

    if (this.isPeerBackedOff(normalizedPeerId)) {
      return;
    }

    const totalInProgress = this.getConnectedPeerCount() + this.getPendingPeerCount();
    // maxPeers is always the retained degree. tolerantPeers is only the bounded
    // dial-before-drop budget used by explicit rebalancing attempts.
    const useToleranceBudget = allowTemporaryOverflow || emergencyIsolated;
    const maxAllowed = this.config.maxPeers + (useToleranceBudget ? this.config.tolerantPeers : 0);
    if (totalInProgress >= maxAllowed) {
      return;
    }

    const discoveredAt = this.discoveredAtMs.get(normalizedPeerId) ?? Date.now();
    const preferredInitiator = selfId.localeCompare(normalizedPeerId) < 0;
    // A dial asked for (connectToPeer) goes at once: the other side may not dial this one at all (dialRoles).
    if (!asked && !preferredInitiator && Date.now() - discoveredAt < PREFERRED_INITIATOR_GRACE_MS) {
      return;
    }

    // A single deterministic initiator avoids dual data-channel replacement.
    // After the bounded grace window the non-owner is allowed to dial too,
    // preserving recovery when relay discovery is asymmetric.
    this.connecting.add(normalizedPeerId);
    this.createPeerConnection(normalizedPeerId, true);
  }

  /**
   * Disconnect from a specific peer
   */
  public disconnectFromPeer(peerId: string, reason: string = 'local_close'): void {
    const normalizedPeerId = this.normalizePeerId(peerId);
    if (!normalizedPeerId) return;
    // Use the same teardown path as close/error to ensure timers and reconnection logic stay consistent.
    this.removePeer(normalizedPeerId, false, reason);
  }

  /**
   * Remove a peer connection
   */
  private removePeer(peerId: string, forgetDiscovered: boolean = false, reason: string = 'local_close'): void {
    if (this.pendingRebalanceDropByTarget.has(peerId)) {
      this.pendingRebalanceDropByTarget.delete(peerId);
    }
    for (const [targetPeerId, dropPeerId] of Array.from(this.pendingRebalanceDropByTarget.entries())) {
      if (dropPeerId === peerId) {
        this.pendingRebalanceDropByTarget.delete(targetPeerId);
      }
    }

    const peerConnection = this.peers.get(peerId);
    if (peerConnection) {
      const wasConnected = peerConnection.connected;
      this.connectionStartedAtMs.delete(peerId);
      this.negotiationPhaseByPeerId.delete(peerId);
      this.orphanRtcFirstSeenAtMs.delete(peerId);
      this.peers.delete(peerId);
      this.peerConnectedAtMs.delete(peerId);
      this.connecting.delete(peerId);
      // Close the underlying FreeRTC connection (no-op if already closed).
      try {
        this.signalingClient?.closeConnection(peerId, reason);
      } catch {
        // ignore
      }
      // Do NOT forget discovered peers on disconnect/close/error.
      // A peer can still be present in the signaling session and should remain eligible for reconnection.
      if (forgetDiscovered) {
        this.discoveredPeers.delete(peerId);
      }
      if (wasConnected) {
        this.noteLink(peerId, 'down', 'local', reason);
        this.noteLocalCapacityChanged();
        this.emit('peer:disconnected', peerId);
        this.broadcastMembership();
      }

      // Try to maintain minimum peer count
      if (this.config.autoConnect) {
        this.maintainPeerConnections();
      }
    }
  }

  /**
   * Send data to a specific peer
   */
  public send(peerId: string, data: string | ArrayBuffer | ArrayBufferView): void {
    const peerConnection = this.peers.get(peerId);
    if (peerConnection && peerConnection.connected) {
      this.signalingClient.send(peerId, data);
    } else {
      throw new Error(`Peer ${peerId} is not connected`);
    }
  }

  /**
   * A message with bytes to a linked neighbour, as one binary frame (no base64, no JSON escaping):
   * false when the peer is not linked or the frame is refused. The receiver must read them (it said so).
   */
  public sendBytes(peerId: string, meta: Record<string, unknown>, bytes: Uint8Array): boolean {
    const peerConnection = this.peers.get(peerId);
    if (!peerConnection?.connected) return false;
    try { this.signalingClient.send(peerId, encodeBytesFrame(meta, bytes)); return true; } catch { return false; }
  }

  /**
   * Bytes waiting in the data channel to a linked neighbour, not yet sent (its send buffer); null when the
   * peer is not linked over a data channel this node can see.
   */
  public sendBuffered(peerId: string): number | null {
    if (!this.peers.get(peerId)?.connected) return null;
    return (this.signalingClient as FreeRTCClientAdapter | null)?.bufferedAmount?.(peerId) ?? null;
  }

  /**
   * Another data channel on the WebRTC link to a linked neighbour, for traffic with its own delivery
   * rules (media: unordered, no retransmits, the default). Null when the peer is not linked over WebRTC.
   * The neighbour receives it as 'peer:sidechannel'. Relays never carry these.
   */
  public openSideChannel(peerId: string, name: string, init?: { ordered?: boolean; reliable?: boolean; maxRetransmits?: number; maxPacketLifeTime?: number }): RTCDataChannel | null {
    const peerConnection = this.peers.get(peerId);
    if (!peerConnection?.connected) return null;
    return (this.signalingClient as FreeRTCClientAdapter | null)?.openSideChannel(peerId, name, init) ?? null;
  }

  /**
   * Broadcast data to all connected peers
   */
  public broadcast(data: string | ArrayBuffer | ArrayBufferView): void {
    this.signalingClient?.broadcast(data);
  }

  /**
   * Get list of connected peer IDs
   */
  /**
   * Ask the relay this peer is on to do something itself, such as a PigeonIdP
   * account lookup ({ action: 'idp-get', namespace, alias }). Resolves with the
   * relay's answer ({ ok: false, error: 'unsupported' } from a relay that does
   * not serve it); rejects when not on a relay or when no answer comes.
   */
  public async relayRequest(body: Record<string, unknown>, options: { timeoutMs?: number } = {}): Promise<any> {
    const client = (this.signalingClient as any)?.client;
    if (typeof client?.relayRequest !== 'function') throw new Error('not on a relay');
    return client.relayRequest(body, options);
  }

  /** Smoothed round trip of the link to a neighbour, ms, measured by its keepalive; null when unknown. */
  public getLinkRttMs(peerId: string): number | null {
    const entry = (this.signalingClient as any)?.client?.mesh?.connections?.get?.(peerId);
    const rtt = Number(entry?.rttMs);
    return Number.isFinite(rtt) && rtt > 0 ? rtt : null;
  }

  public getConnectedPeers(): string[] {
    return Array.from(this.peers.values())
      .filter(pc => pc.connected)
      .map(pc => pc.id);
  }

  /**
   * Get list of discovered peer IDs
   */
  public getDiscoveredPeers(): string[] {
    return Array.from(this.discoveredPeers).filter((peerId) => !this.isSelfAlias(peerId) && !this.retiredPeerIds.has(peerId));
  }

  /** Return peers in the relay's latest non-graced discovery snapshot. */
  public getActiveSignalingPeers(): string[] {
    return Array.from(this.activeSignalingPeers)
      .filter((peerId) => !this.isSelfAlias(peerId) && !this.retiredPeerIds.has(peerId));
  }

  /**
   * Get the converged global peer set (all peers known via membership gossip).
   */
  public getGlobalPeers(): string[] {
    this.pruneMembershipRecords(Date.now(), false);
    // A peer that announced it is leaving is not in the room any more, even
    // while its tombstone is kept to stop others re-adding it.
    return Array.from(this.globalPeers).filter((peerId) => !this.isSelfAlias(peerId) && !this.retiredPeerIds.has(peerId) && !this.hasLeft(peerId));
  }

  public getCecrMembershipRecords(): CecrMembershipRecordSnapshot[] {
    this.pruneMembershipRecords();
    return Array.from(this.membershipRecordsById.values())
      .map((record) => ({ ...record }))
      .sort((left, right) => left.peerId.localeCompare(right.peerId));
  }

  public getCecrMembershipEquivocations(): string[] {
    this.pruneMembershipRecords();
    return Array.from(this.membershipEquivocationAtById.keys()).sort();
  }

  public getCecrMembershipConfig(): Readonly<{
    leaseMs: number;
    gossipIntervalMs: number;
    tombstoneRetentionMs: number;
    clockSkewMs: number;
  }> {
    return Object.freeze({
      leaseMs: this.config.membershipLeaseMs,
      gossipIntervalMs: this.config.membershipGossipIntervalMs,
      tombstoneRetentionMs: this.config.membershipTombstoneRetentionMs,
      clockSkewMs: this.config.membershipClockSkewMs,
    });
  }

  /** Return the effective configuration, including constructor defaults. */
  /** This peer's relay measurements (own and shared), used to choose relays. */
  public getRelayScores(): RelayScoreBook {
    return this.relayScores;
  }

  public getConfig(): Readonly<Required<PartialMeshConfig>> {
    return {
      ...this.config,
      signalingServers: [...this.config.signalingServers],
      iceServers: this.config.iceServers ? this.config.iceServers.map((server) => ({ ...server })) : null,
      role: this.role,
      dialRoles: this.dialRoles ? [...this.dialRoles] : null,
      identityMode: this.identityMode,
    };
  }

  /**
   * Update connection-policy knobs without rebuilding the node. Signaling,
   * network/session identity, ICE, and trickle settings remain constructor-time
   * values because changing them requires reconnecting the transport.
   */
  public updateConfig(patch: Partial<PartialMeshRuntimeConfig>): Readonly<Required<PartialMeshConfig>> {
    const next = { ...this.config };
    for (const key of Object.keys(patch) as Array<keyof PartialMeshRuntimeConfig>) {
      const value = patch[key];
      if (value !== undefined) (next as any)[key] = value;
    }
    this.validatePeerLimits(next.minPeers, next.maxPeers, next.tolerantPeers);
    for (const [name, value] of [
      ['connectionTimeoutMs', next.connectionTimeoutMs],
      ['maintenanceIntervalMs', next.maintenanceIntervalMs],
      ['underConnectedResetMs', next.underConnectedResetMs],
      ['nonInitiatorFallbackDialMs', next.nonInitiatorFallbackDialMs],
    ] as const) {
      if (!Number.isSafeInteger(value) || value < 0) {
        throw new RangeError(`${name} must be a non-negative safe integer`);
      }
    }
    if (!Number.isSafeInteger(next.peerStateMaxAgeMs) || next.peerStateMaxAgeMs < 1_000) {
      throw new RangeError('peerStateMaxAgeMs must be a safe integer of at least 1000');
    }

    const maintenanceChanged = next.maintenanceIntervalMs !== this.config.maintenanceIntervalMs
      || next.autoConnect !== this.config.autoConnect;
    const capacityChanged = next.maxPeers !== this.config.maxPeers;
    this.config = next;

    if (maintenanceChanged && this.maintenanceTimer) {
      clearInterval(this.maintenanceTimer);
      this.maintenanceTimer = null;
    }
    if (this.config.autoConnect) this.startMaintenanceLoop();
    this.trimExcessPeers();
    if (capacityChanged) {
      this.noteLocalCapacityChanged();
      this.broadcastMembership();
    }
    if (this.config.autoConnect) this.maintainPeerConnections();
    return this.getConfig();
  }

  /** Return capacity and available connection slots for one known peer. */
  public getPeerCapacity(peerId: string): PeerCapacitySnapshot | null {
    const id = this.normalizePeerId(peerId);
    if (!id) return null;
    const local = !!this.clientId && id === this.clientId;
    const state = local
      ? { maxPeers: this.config.maxPeers, connectedPeers: this.getConnectedPeerCount(), updatedAt: this.localCapacityUpdatedAtMs }
      : this.peerCapacityById.get(id);
    if (!state) return null;
    return {
      peerId: id,
      ...state,
      availableSlots: Math.max(0, state.maxPeers - state.connectedPeers),
      fresh: local || Date.now() - state.updatedAt <= this.config.peerStateMaxAgeMs,
      local,
    };
  }

  /** Return advertised capacity for every known peer, including this node. */
  public getPeerCapacities(): PeerCapacitySnapshot[] {
    const ids = new Set(this.peerCapacityById.keys());
    if (this.clientId) ids.add(this.clientId);
    return Array.from(ids)
      .map((peerId) => this.getPeerCapacity(peerId))
      .filter((value): value is PeerCapacitySnapshot => value != null)
      .sort((a, b) => a.peerId.localeCompare(b.peerId));
  }

  /** Return the exact XOR-space distance used by partial-mesh rebalancing. */
  public getXorDistance(peerId: string, fromPeerId: string | null = this.clientId): string | null {
    const from = this.normalizePeerId(fromPeerId);
    const target = this.normalizePeerId(peerId);
    if (!from || !target) return null;
    return `0x${this.peerDistance(from, target).toString(16)}`;
  }

  /** Return the shortest currently-known topology path from this peer. */
  public getHopDistance(peerId: string): number | null {
    const target = this.normalizePeerId(peerId);
    if (!target) return null;
    return this.getGraphSnapshot().nodes.find((node) => node.peerId === target)?.hopDistance ?? null;
  }

  /** Reconstruct the complete currently-known node and undirected edge snapshot. */
  public getGraphSnapshot(): PeerGraphSnapshot {
    const now = Date.now();
    this.pruneMembershipRecords(now, false);
    const self = this.normalizePeerId(this.clientId) || null;
    const connected = new Set(this.getConnectedPeers());
    const knownIds = new Set<string>();
    if (self) knownIds.add(self);
    // Relay discovery is only a bootstrap/dial hint. Visible topology and
    // membership come from CECR; a live local transport is included while its
    // membership exchange is still arriving.
    for (const peerId of this.globalPeers) knownIds.add(peerId);
    for (const peerId of connected) knownIds.add(peerId);
    for (const peerId of Array.from(knownIds)) {
      if (!peerId || this.isSelfAlias(peerId) && peerId !== self || this.retiredPeerIds.has(peerId)) knownIds.delete(peerId);
    }

    // Capacity and topology are attributes of authoritative peers, never
    // membership evidence. Otherwise a stale relayed edge can resurrect a
    // departed identity indefinitely after its membership lease expires.
    // Topology is versioned state owned by a live CECR member, not a cache
    // entry with an independent TTL. Stable links legitimately keep the same
    // version for longer than peerStateMaxAgeMs; expiring them made the graph
    // claim a peer was unreachable while gossip still traversed that link.
    // Membership leases own liveness and remove the topology when its subject
    // leaves or expires.
    const freshTopologyEntries = Array.from(this.peerTopologyById.entries()).filter(([peerId]) => (
      knownIds.has(peerId)
    ));
    const edgeMap = new Map<string, PeerGraphEdge>();
    const addEdge = (observer: string, left: string, right: string, updatedAt: number): void => {
      if (!knownIds.has(left) || !knownIds.has(right) || left === right) return;
      const [source, target] = left < right ? [left, right] : [right, left];
      const key = `${source}\u0000${target}`;
      const existing = edgeMap.get(key);
      const direct = !!self && (source === self && connected.has(target) || target === self && connected.has(source));
      if (existing) {
        if (!existing.observedBy.includes(observer)) existing.observedBy.push(observer);
        existing.updatedAt = Math.max(existing.updatedAt, updatedAt);
        existing.direct = existing.direct || direct;
      } else {
        edgeMap.set(key, { source, target, direct, observedBy: [observer], updatedAt });
      }
    };

    if (self) {
      for (const peerId of connected) addEdge(self, self, peerId, this.localTopologyUpdatedAtMs);
    }
    for (const [peerId, state] of freshTopologyEntries) {
      for (const connectedPeerId of state.connectedPeerIds) {
        // Only the local transport can authoritatively say that an edge to
        // this peer exists. A delayed remote CECR record must not redraw a
        // local line after that data channel has already closed.
        if (self && (peerId === self || connectedPeerId === self)) continue;
        addEdge(peerId, peerId, connectedPeerId, state.updatedAt);
      }
    }

    const distanceByPeerId = new Map<string, bigint>();
    if (self) {
      for (const peerId of knownIds) {
        if (peerId !== self) distanceByPeerId.set(peerId, this.peerDistance(self, peerId));
      }
    }
    const rankedDistances = Array.from(distanceByPeerId.entries())
      .sort((a, b) => a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : a[0].localeCompare(b[0]));
    const rankByPeerId = new Map(rankedDistances.map(([peerId], rank) => [peerId, rank]));
    const minimumDistance = rankedDistances[0]?.[1] ?? 0n;
    const maximumDistance = rankedDistances[rankedDistances.length - 1]?.[1] ?? minimumDistance;
    const distanceSpan = maximumDistance - minimumDistance;
    const relativeDistance = (peerId: string): number | null => {
      if (peerId === self) return 0;
      const distance = distanceByPeerId.get(peerId);
      if (distance == null) return null;
      if (distanceSpan <= 0n) return 0;
      const precision = 1_000_000n;
      return Number(((distance - minimumDistance) * precision) / distanceSpan) / Number(precision);
    };

    const edges = Array.from(edgeMap.values())
      .map((edge) => ({ ...edge, observedBy: edge.observedBy.sort() }))
      .sort((a, b) => a.source.localeCompare(b.source) || a.target.localeCompare(b.target));
    const hopDistanceByPeerId = new Map<string, number>();
    if (self) {
      const adjacentByPeerId = new Map<string, string[]>();
      for (const peerId of knownIds) adjacentByPeerId.set(peerId, []);
      for (const edge of edges) {
        adjacentByPeerId.get(edge.source)?.push(edge.target);
        adjacentByPeerId.get(edge.target)?.push(edge.source);
      }
      hopDistanceByPeerId.set(self, 0);
      const queue = [self];
      for (let index = 0; index < queue.length; index += 1) {
        const peerId = queue[index];
        const nextDistance = (hopDistanceByPeerId.get(peerId) ?? 0) + 1;
        for (const adjacentPeerId of adjacentByPeerId.get(peerId) ?? []) {
          if (hopDistanceByPeerId.has(adjacentPeerId)) continue;
          hopDistanceByPeerId.set(adjacentPeerId, nextDistance);
          queue.push(adjacentPeerId);
        }
      }
    }

    const freshTopologyPeerIds = new Set(freshTopologyEntries.map(([peerId]) => peerId));
    const missingTopologyPeerIds = Array.from(knownIds)
      .filter((peerId) => peerId !== self && !freshTopologyPeerIds.has(peerId))
      .sort();
    const nodes = Array.from(knownIds).sort().map((peerId): PeerGraphNode => ({
      peerId,
      local: peerId === self,
      directlyConnected: connected.has(peerId),
      discovered: this.discoveredPeers.has(peerId),
      capacity: this.getPeerCapacity(peerId),
      hopDistance: hopDistanceByPeerId.get(peerId) ?? null,
      xorDistance: peerId === self
        ? '0x0'
        : (distanceByPeerId.has(peerId) ? `0x${distanceByPeerId.get(peerId)!.toString(16)}` : null),
      xorDistanceRank: peerId === self ? null : (rankByPeerId.get(peerId) ?? null),
      xorDistanceRatio: relativeDistance(peerId),
    }));
    return {
      localPeerId: self,
      nodes,
      edges,
      complete: missingTopologyPeerIds.length === 0,
      missingTopologyPeerIds,
      generatedAt: now,
    };
  }

  /**
   * Get current peer count
   */
  public getPeerCount(): number {
    return this.peers.size;
  }

  /**
   * Get this client's ID
   */
  public getClientId(): string | null {
    return this.clientId;
  }

  /**
   * Register an event handler
   */
  public on<K extends keyof PartialMeshEvents>(event: K, handler: PartialMeshEvents[K]): void {
    const handlers = this.eventHandlers.get(event);
    if (handlers) {
      handlers.add(handler);
    }
  }

  /**
   * Unregister an event handler
   */
  public off<K extends keyof PartialMeshEvents>(event: K, handler: PartialMeshEvents[K]): void {
    const handlers = this.eventHandlers.get(event);
    if (handlers) {
      handlers.delete(handler);
    }
  }

  /**
   * Emit an event
   */
  private emit<K extends keyof PartialMeshEvents>(event: K, ...args: any[]): void {
    const handlers = this.eventHandlers.get(event);
    if (handlers) {
      handlers.forEach(handler => {
        try {
          (handler as any)(...args);
        } catch (err) {
          if (this.config.debug) console.error(`Error in event handler for ${event}:`, err);
        }
      });
    }

  }
    // ─── Membership gossip ────────────────────────────────────────────────────

    private renewLocalMembership(force: boolean = false): boolean {
      const self = this.normalizePeerId(this.clientId);
      if (!self) return false;
      const now = Date.now();
      const existing = this.membershipRecordsById.get(self);
      if (
        !force && existing?.state === 'alive' && existing.validUntil != null &&
        existing.validUntil - now > this.config.membershipGossipIntervalMs * 2
      ) return false;
      this.membershipSequence += 1;
      this.membershipRecordsById.set(self, this.signedOwnRecord({
        peerId: self,
        incarnation: this.membershipIncarnation,
        sequence: this.membershipSequence,
        state: 'alive',
        issuedAt: now,
        validUntil: now + this.config.membershipLeaseMs,
      }));
      return true;
    }

    /** This peer's own record, signed by its identity (when it has one). */
    private signedOwnRecord(record: CecrMembershipRecord): CecrMembershipRecord {
      const identity = this.peerIdentity;
      if (!identity || identity.peerId !== record.peerId) return record;
      return { ...record, key: identity.publicKey, sig: signAsPeer(memberText(record), identity.privateKey) };
    }

    /** The key each peer's verified record named (the one it signs its capacity and links with). */
    private readonly memberKeyById = new Map<string, string>();

    /**
     * Whether a peer's statement about itself is its own: always, for a peer that has no identity (a test).
     * In transition an unsigned one (an older peer's) is taken unless that peer has signed before.
     */
    private signedBy(peerId: string, text: string, sig: unknown, key?: unknown): boolean {
      if (!this.peerIdentity) return true;
      if (sig === undefined && key == null && this.identityMode !== 'required') return !this.memberKeyById.has(peerId);
      return signedByPeer(peerId, text, sig, key ?? this.memberKeyById.get(peerId));
    }

    private isMembershipRecordNewer(incoming: CecrMembershipRecord, existing?: CecrMembershipRecord): boolean {
      if (!existing) return true;
      if (incoming.incarnation !== existing.incarnation) return incoming.incarnation > existing.incarnation;
      return incoming.sequence > existing.sequence;
    }

    private mergeMembershipRecord(record: CecrMembershipRecord, now: number = Date.now()): boolean {
      const peerId = this.normalizePeerId(record.peerId);
      if (!peerId || this.isSelfAlias(peerId) || this.retiredPeerIds.has(peerId)) return false;
      const canonicalId = peerId.replace(/-/g, '').toLowerCase();
      if (canonicalId.length !== 64 || !this.isHexId(canonicalId)) return false;
      if (!Number.isSafeInteger(record.incarnation) || record.incarnation < 0) return false;
      if (!Number.isSafeInteger(record.sequence) || record.sequence < 0) return false;
      if (!Number.isSafeInteger(record.issuedAt) || record.issuedAt <= 0) return false;
      if (record.issuedAt > now + this.config.membershipClockSkewMs) return false;
      if (record.state !== 'alive' && record.state !== 'left') return false;
      if (record.state === 'alive') {
        if (!Number.isSafeInteger(record.validUntil)) return false;
        if ((record.validUntil ?? 0) <= record.issuedAt) return false;
        if ((record.validUntil ?? 0) - record.issuedAt > this.config.membershipLeaseMs) return false;
        if ((record.validUntil ?? 0) + this.config.membershipTombstoneRetentionMs <= now) return false;
      } else if (record.validUntil !== null) {
        return false;
      }
      const normalized = { ...record, peerId };
      const existing = this.membershipRecordsById.get(peerId);
      if (
        existing && existing.incarnation === normalized.incarnation &&
        existing.sequence === normalized.sequence
      ) {
        const identical = existing.state === normalized.state &&
          existing.issuedAt === normalized.issuedAt && existing.validUntil === normalized.validUntil;
        if (!identical) {
          this.membershipEquivocationAtById.set(peerId, now);
          return true;
        }
        return false;
      }
      if (!this.isMembershipRecordNewer(normalized, existing)) return false;
      this.membershipRecordsById.set(peerId, normalized);
      return true;
    }

    private rebuildGlobalMembership(emitChanges: boolean = true): boolean {
      const now = Date.now();
      const next = new Set<string>();
      for (const record of this.membershipRecordsById.values()) {
        if (
          record.state === 'alive' && record.validUntil != null && record.validUntil > now &&
          !this.isSelfAlias(record.peerId) && !this.retiredPeerIds.has(record.peerId) &&
          !this.membershipEquivocationAtById.has(record.peerId)
        ) next.add(record.peerId);
      }
      const changed = next.size !== this.globalPeers.size || Array.from(next).some((peerId) => !this.globalPeers.has(peerId));
      if (!changed) return false;
      for (const peerId of this.globalPeers) {
        if (next.has(peerId)) continue;
        this.peerCapacityById.delete(peerId);
        this.peerTopologyById.delete(peerId);
      }
      this.globalPeers = next;
      if (emitChanges) {
        this.emit('mesh:membership', Array.from(this.globalPeers));
        this.emit('mesh:capacity', this.getPeerCapacities());
        this.emit('mesh:graph', this.getGraphSnapshot());
      }
      return true;
    }

    private pruneMembershipRecords(now: number = Date.now(), emitChanges: boolean = true): boolean {
      let pruned = false;
      for (const [peerId, record] of this.membershipRecordsById.entries()) {
        const expiredAlive = record.state === 'alive' && (
          record.validUntil == null ||
          record.validUntil + this.config.membershipTombstoneRetentionMs <= now
        );
        const expiredTombstone = record.state === 'left' && now - record.issuedAt > this.config.membershipTombstoneRetentionMs;
        if (!expiredAlive && !expiredTombstone) continue;
        this.membershipRecordsById.delete(peerId);
        pruned = true;
      }
      for (const [peerId, quarantinedAt] of this.membershipEquivocationAtById.entries()) {
        if (now - quarantinedAt <= this.config.membershipTombstoneRetentionMs) continue;
        this.membershipEquivocationAtById.delete(peerId);
        pruned = true;
      }
      return this.rebuildGlobalMembership(emitChanges) || pruned;
    }

    private membershipRecordsForWire(): Record<string, CecrWireMembershipRecord> {
      const records: Record<string, CecrWireMembershipRecord> = {};
      const now = Date.now();
      for (const record of this.membershipRecordsById.values()) {
        if (record.state === 'alive' && (record.validUntil == null || record.validUntil <= now)) continue;
        if (record.state === 'left' && now - record.issuedAt > this.config.membershipTombstoneRetentionMs) continue;
        records[record.peerId] = [
          record.incarnation,
          record.sequence,
          record.state,
          record.issuedAt,
          record.validUntil,
          ...(record.key && record.sig ? [record.key, record.sig] as [string, string] : []),
        ] as CecrWireMembershipRecord;
      }
      return records;
    }

    // Membership goes to every neighbour often; the same statement is signed once.
    private lastSigned = new Map<string, string>();
    private signedOnce(text: string, privateKey: string): string {
      let sig = this.lastSigned.get(text);
      if (!sig) {
        sig = signAsPeer(text, privateKey);
        if (this.lastSigned.size > 8) this.lastSigned.clear();
        this.lastSigned.set(text, sig);
      }
      return sig;
    }

    private sendMembership(toPeerId: string): void {
      const self = this.normalizePeerId(this.clientId);
      this.renewLocalMembership(false);
      this.pruneMembershipRecords();
      const all = new Set<string>(this.globalPeers);
      if (self) all.add(self);
      for (const retiredPeerId of this.retiredPeerIds) all.delete(retiredPeerId);
      const capacities: Record<string, [number, number, number]> = {};
      const topology: Record<string, [string[], number]> = {};
      for (const [peerId, state] of this.peerCapacityById.entries()) {
        if (!all.has(peerId)) continue;
        if (this.peerIdentity && !state.sig && this.identityMode === 'required') continue;
        capacities[peerId] = [state.maxPeers, state.connectedPeers, state.updatedAt, ...(state.sig ? [state.sig] : [])] as [number, number, number];
      }
      for (const [peerId, state] of this.peerTopologyById.entries()) {
        if (!all.has(peerId)) continue;
        if (this.peerIdentity && !state.sig && this.identityMode === 'required') continue;
        topology[peerId] = [state.signedIds ?? state.connectedPeerIds, state.updatedAt, ...(state.sig ? [state.sig] : [])] as [string[], number];
      }
      if (self) {
        const capacity = { maxPeers: this.config.maxPeers, connectedPeers: this.getConnectedPeerCount(), updatedAt: this.localCapacityUpdatedAtMs };
        const links = { connectedPeerIds: this.getConnectedPeers().slice().sort(), updatedAt: this.localTopologyUpdatedAtMs };
        const identity = this.peerIdentity?.peerId === self ? this.peerIdentity : null;
        capacities[self] = [capacity.maxPeers, capacity.connectedPeers, capacity.updatedAt,
          ...(identity ? [this.signedOnce(capacityText(self, capacity), identity.privateKey)] : [])] as [number, number, number];
        topology[self] = [links.connectedPeerIds, links.updatedAt,
          ...(identity ? [this.signedOnce(topologyText(self, links), identity.privateKey)] : [])] as [string[], number];
      }
      const payload = JSON.stringify({
        __membership: true,
        peers: Array.from(all),
        retiredPeers: Array.from(this.retiredPeerIds),
        records: this.membershipRecordsForWire(),
        capacities,
        topology,
      });
      try {
        this.signalingClient?.send(toPeerId, payload);
      } catch {
        // best-effort
      }
    }

    // Membership is re-broadcast whenever a received one changes the view,
    // and every record carries a fresh timestamp, so two peers could answer
    // each other at wire speed: a probe measured eighty membership frames a
    // second on one link, each chunked because the payload runs past the
    // frame limit, and both watchers spent a core on nothing else. At most
    // one broadcast per interval; a change inside the window is sent when
    // the window closes, so nothing is lost, only coalesced.
    private membershipBroadcastAtMs = 0;
    private membershipBroadcastTimer: ReturnType<typeof setTimeout> | null = null;

    // Lease renewals must cross the whole mesh well inside a lease. Riding
    // each peer's own five-second round, one hop per round, they did not: on
    // a ring of forty a renewal took longer to reach the far side than the
    // lease lasted, live peers dropped out of membership there, and each
    // dropout was answered with a bridge dial and a shed link, all day. Each
    // newer record we merge is forwarded to our neighbours as a small update
    // within RENEWAL_FORWARD_MS. A record is forwarded only when it is newer
    // than ours, so each version crosses each link at most once.
    private renewalForwardIds = new Set<string>();
    private renewalForwardTimer: ReturnType<typeof setTimeout> | null = null;

    private forwardMembershipRecords(peerIds: string[]): void {
      for (const peerId of peerIds) this.renewalForwardIds.add(peerId);
      if (this.renewalForwardTimer) return;
      this.renewalForwardTimer = setTimeout(() => {
        this.renewalForwardTimer = null;
        const ids = Array.from(this.renewalForwardIds);
        this.renewalForwardIds.clear();
        const all = this.membershipRecordsForWire();
        const records: Record<string, CecrWireMembershipRecord> = {};
        for (const peerId of ids) if (all[peerId]) records[peerId] = all[peerId];
        if (Object.keys(records).length === 0) return;
        const payload = JSON.stringify({
          __membership: true, peers: [], retiredPeers: [], records, capacities: {}, topology: {},
        });
        for (const peerId of this.getConnectedPeers()) {
          try {
            this.signalingClient?.send(peerId, payload);
          } catch {
            // best-effort
          }
        }
      }, RENEWAL_FORWARD_MS);
      (this.renewalForwardTimer as { unref?: () => void }).unref?.();
    }

    private broadcastMembership(exceptPeerId?: string): void {
      const now = Date.now();
      const elapsed = now - this.membershipBroadcastAtMs;
      if (elapsed < MEMBERSHIP_BROADCAST_MIN_INTERVAL_MS) {
        if (!this.membershipBroadcastTimer) {
          this.membershipBroadcastTimer = setTimeout(() => {
            this.membershipBroadcastTimer = null;
            this.broadcastMembership();
          }, MEMBERSHIP_BROADCAST_MIN_INTERVAL_MS - elapsed);
          (this.membershipBroadcastTimer as { unref?: () => void }).unref?.();
        }
        return;
      }
      this.membershipBroadcastAtMs = now;
      for (const peerId of this.getConnectedPeers()) {
        if (peerId !== exceptPeerId) this.sendMembership(peerId);
      }
    }

    private tryParseMembership(raw: any): {
      peers: string[];
      retiredPeers: string[];
      capacities: Record<string, unknown>;
      topology: Record<string, unknown>;
      records: Record<string, unknown>;
    } | null {
      try {
        const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (obj?.__membership === true && Array.isArray(obj.peers)) {
          return {
            peers: obj.peers,
            retiredPeers: Array.isArray(obj.retiredPeers) ? obj.retiredPeers : [],
            capacities: obj.capacities && typeof obj.capacities === 'object' && !Array.isArray(obj.capacities)
              ? obj.capacities
              : {},
            topology: obj.topology && typeof obj.topology === 'object' && !Array.isArray(obj.topology)
              ? obj.topology
              : {},
            records: obj.records && typeof obj.records === 'object' && !Array.isArray(obj.records)
              ? obj.records
              : {},
          };
        }
      } catch {
        // not a membership message
      }
      return null;
    }

    private mergeMembership(
      incoming: string[],
      retired: string[],
      capacities: Record<string, unknown>,
      topologyInput: Record<string, unknown> | string = {},
      fromPeerId: string = '',
      records: Record<string, unknown> = {}
    ): void {
      const topology = typeof topologyInput === 'string' ? {} : topologyInput;
      if (typeof topologyInput === 'string') fromPeerId = topologyInput;
      let membershipChanged = false;
      let capacityChanged = false;
      let topologyChanged = false;
      let departureMerged = false;
      const now = Date.now();
      const renewed: string[] = [];
      const returning: string[] = [];
      for (const [rawPeerId, rawRecord] of Object.entries(records || {})) {
        const peerId = this.normalizePeerId(rawPeerId);
        if (!peerId || !Array.isArray(rawRecord) || rawRecord.length < 5) continue;
        const wasMember = this.globalPeers.has(peerId);
        const record: CecrMembershipRecord = {
          peerId,
          incarnation: Math.floor(Number(rawRecord[0])),
          sequence: Math.floor(Number(rawRecord[1])),
          state: rawRecord[2] === 'left' ? 'left' : 'alive',
          issuedAt: Math.floor(Number(rawRecord[3])),
          validUntil: rawRecord[4] === null ? null : Math.floor(Number(rawRecord[4])),
          ...(typeof rawRecord[5] === 'string' && typeof rawRecord[6] === 'string' ? { key: rawRecord[5], sig: rawRecord[6] } : {}),
        };
        // Only the peer itself says it is alive or has left.
        if (!this.signedBy(peerId, memberText(record), record.sig, record.key ?? null)) continue;
        if (record.key) this.memberKeyById.set(peerId, record.key);
        if (this.mergeMembershipRecord(record, now)) {
          membershipChanged = true;
          if (record.state === 'left') {
            departureMerged = true;
            this.forgetDepartedPeer(peerId);
            // Passed on like a renewal, so a goodbye crosses the whole mesh
            // at once instead of waiting out the leaver's lease two hops away.
            renewed.push(peerId);
          }
          else {
            renewed.push(peerId);
            if (!wasMember) returning.push(peerId);
          }
        }
      }
      // A transport-authenticated peer may retire itself. Third-party legacy
      // retirement claims are ignored; CECR v1 left records carry versions.
      const normalizedFromPeerId = this.normalizePeerId(fromPeerId);
      if (retired.some((raw) => this.normalizePeerId(raw) === normalizedFromPeerId) && normalizedFromPeerId) {
        const existing = this.membershipRecordsById.get(normalizedFromPeerId);
        const left: CecrMembershipRecord = {
          peerId: normalizedFromPeerId,
          incarnation: existing?.incarnation ?? 0,
          sequence: (existing?.sequence ?? 0) + 1,
          state: 'left',
          issuedAt: now,
          validUntil: null,
        };
        if (this.mergeMembershipRecord(left, now)) {
          membershipChanged = true;
          this.forgetDepartedPeer(normalizedFromPeerId);
          departureMerged = true;
        }
      }
      // Unsigned leases for peers someone else lists (pre-v1 peers) are not taken by a peer with an
      // identity: anyone could list anyone.
      for (const raw of (this.peerIdentity && this.identityMode === 'required' ? [] : incoming)) {
        const id = this.normalizePeerId(raw);
        if (!id || this.isSelfAlias(id) || this.retiredPeerIds.has(id)) continue;
        const existing = this.membershipRecordsById.get(id);
        if (existing && (existing.incarnation > 0 || existing.state === 'left')) continue;
        // Compatibility lease for pre-v1 peers. It expires unless an old peer
        // continues to advertise it; versioned records always supersede it.
        if (this.mergeMembershipRecord({
          peerId: id,
          incarnation: 0,
          sequence: now,
          state: 'alive',
          issuedAt: now,
          validUntil: now + this.config.membershipLeaseMs,
        }, now)) membershipChanged = true;
      }
      const viewChanged = this.rebuildGlobalMembership(false);
      if (viewChanged) membershipChanged = true;
      // A peer that is back (asleep in a background tab, or its lease ran out
      // somewhere on a long ring) is forgiven at once: the dial failures and
      // the quarantine we gave it belong to the time it was gone. Without
      // this, a tab that woke up waited out everyone else's five-minute
      // quarantine and had to force its own way into full peers.
      for (const peerId of returning) {
        if (!this.globalPeers.has(peerId)) continue;
        this.dialFailureCount.delete(peerId);
        this.lastDialFailureAtMs.delete(peerId);
        this.dialBackoffUntilMs.delete(peerId);
      }
      if (renewed.length > 0) this.forwardMembershipRecords(renewed);
      for (const [rawPeerId, rawState] of Object.entries(capacities || {})) {
        const peerId = this.normalizePeerId(rawPeerId);
        if (!peerId || this.isSelfAlias(peerId) || this.retiredPeerIds.has(peerId)) continue;
        if (!Array.isArray(rawState) || rawState.length < 3) continue;
        const maxPeers = Math.floor(Number(rawState[0]));
        const connectedPeers = Math.floor(Number(rawState[1]));
        const updatedAt = Math.floor(Number(rawState[2]));
        if (
          !Number.isSafeInteger(maxPeers) || maxPeers < 1 ||
          !Number.isSafeInteger(connectedPeers) || connectedPeers < 0 ||
          !Number.isSafeInteger(updatedAt) || updatedAt <= 0
        ) continue;
        const existing = this.peerCapacityById.get(peerId);
        if (existing && existing.updatedAt >= updatedAt) continue;
        const sig = typeof rawState[3] === 'string' ? rawState[3] : undefined;
        if (!this.signedBy(peerId, capacityText(peerId, { maxPeers, connectedPeers, updatedAt }), sig)) continue;
        this.peerCapacityById.set(peerId, { maxPeers, connectedPeers, updatedAt, ...(sig ? { sig } : {}) });
        capacityChanged = true;
      }
      for (const [rawPeerId, rawState] of Object.entries(topology || {})) {
        const peerId = this.normalizePeerId(rawPeerId);
        if (!peerId || this.isSelfAlias(peerId) || this.retiredPeerIds.has(peerId)) continue;
        if (!Array.isArray(rawState) || rawState.length < 2 || !Array.isArray(rawState[0])) continue;
        const updatedAt = Math.floor(Number(rawState[1]));
        if (
          !Number.isSafeInteger(updatedAt)
          || updatedAt <= 0
          || updatedAt > now + this.config.membershipClockSkewMs
        ) continue;
        const connectedPeerIds = Array.from(new Set(
          rawState[0]
            .map((value: unknown) => this.normalizePeerId(typeof value === 'string' ? value : ''))
            .filter((id: string) => id && id !== peerId && !this.retiredPeerIds.has(id))
        )).sort();
        const existing = this.peerTopologyById.get(peerId);
        if (existing && existing.updatedAt >= updatedAt) continue;
        const sig = typeof rawState[2] === 'string' ? rawState[2] : undefined;
        // Signed over the list as the peer sent it (sorted, its own form).
        const signedIds = rawState[0].filter((value: unknown) => typeof value === 'string');
        if (!this.signedBy(peerId, topologyText(peerId, { connectedPeerIds: signedIds, updatedAt }), sig)) continue;
        this.peerTopologyById.set(peerId, { connectedPeerIds, updatedAt, ...(sig ? { sig, signedIds } : {}) });
        topologyChanged = true;
      }
      if (membershipChanged || capacityChanged || topologyChanged) {
        this.emit('mesh:membership', Array.from(this.globalPeers));
        if (capacityChanged) this.emit('mesh:capacity', this.getPeerCapacities());
        if (membershipChanged || topologyChanged) this.emit('mesh:graph', this.getGraphSnapshot());
        // Forward at once only what changes the view: a peer joining or
        // leaving. Renewed leases, degrees and adjacency ride every node's
        // own membership round a few seconds later; re-broadcasting each
        // one as it arrived had every link carrying a membership frame a
        // second with nothing new in it.
        if (viewChanged || departureMerged) this.broadcastMembership(fromPeerId);
        if (this.config.autoConnect) {
          this.maintainPeerConnections();
        }
      }
    }

  /**
   * Tell our neighbours we are leaving: a CECR 'left' record for ourselves,
   * which each of them merges and forwards. Without it the network keeps us
   * as a member until our lease runs out (up to membershipLeaseMs): peers
   * keep us as a ring neighbour, keep dialling us, and keep counting the
   * links our last report listed. A peer that dies without saying goodbye
   * still ages out by its lease. Returns whether anyone was told.
   */
  public announceLeave(): boolean {
    const self = this.normalizePeerId(this.clientId);
    const neighbours = this.getConnectedPeers();
    if (!self || neighbours.length === 0 || !this.signalingClient) return false;
    this.membershipSequence += 1;
    const now = Date.now();
    const record = this.signedOwnRecord({
      peerId: self,
      incarnation: this.membershipIncarnation,
      sequence: this.membershipSequence,
      state: 'left',
      issuedAt: now,
      validUntil: null,
    });
    this.membershipRecordsById.set(self, record);
    const left: CecrWireMembershipRecord = [record.incarnation, record.sequence, 'left', now, null,
      ...(record.key && record.sig ? [record.key, record.sig] as [string, string] : [])] as CecrWireMembershipRecord;
    const payload = JSON.stringify({
      __membership: true,
      peers: [],
      retiredPeers: [],
      records: { [self]: left },
      capacities: {},
      topology: {},
    });
    let told = false;
    for (const peerId of neighbours) {
      try {
        this.signalingClient.send(peerId, payload);
        told = true;
      } catch {
        // best-effort
      }
    }
    return told;
  }

  /**
   * Disconnect from all peers and close signaling connection. Neighbours are
   * told we are leaving first (see announceLeave), and the links close
   * LEAVE_FLUSH_MS later so that frame is not dropped with them. Returns how
   * long the links stay open (0 when nobody was told); a caller about to end
   * the process should wait that long.
   */
  public destroy(): number {
    if (this.localRelayTimer) {
      clearInterval(this.localRelayTimer);
      this.localRelayTimer = null;
    }
    if (this.maintenanceTimer) {
      clearInterval(this.maintenanceTimer);
      this.maintenanceTimer = null;
    }
    if (this.membershipTimer) {
      clearInterval(this.membershipTimer);
      this.membershipTimer = null;
    }

    if (this.renewalForwardTimer) {
      clearTimeout(this.renewalForwardTimer);
      this.renewalForwardTimer = null;
    }
    this.renewalForwardIds.clear();
    const announced = this.announceLeave();
    const closingClient = this.signalingClient;
    const closingPeerIds = Array.from(this.peers.keys());
    const closeLinks = (): void => {
      for (const peerId of closingPeerIds) {
        try {
          closingClient?.closeConnection(peerId);
        } catch {
          // ignore
        }
      }
      closingClient?.disconnect();
    };
    this.peers.clear();
    this.connecting.clear();
    this.discoveredPeers.clear();
    this.activeSignalingPeers.clear();
    this.discoveredAtMs.clear();
    this.connectionStartedAtMs.clear();
    this.negotiationPhaseByPeerId.clear();
    this.orphanRtcFirstSeenAtMs.clear();
    this.peerConnectedAtMs.clear();
    this.rebalanceAttemptAtMs.clear();
    this.pendingRebalanceDropByTarget.clear();
    this.globalPeers.clear();
    this.membershipRecordsById.clear();
    this.membershipEquivocationAtById.clear();
    this.peerCapacityById.clear();
    this.peerTopologyById.clear();
    this.selfAliases.clear();
    this.retiredPeerIds.clear();
    this.clientId = null;
    this.underConnectedSinceMs = null;
    this.lastHardResetAtMs = 0;
    this.noteDiscoveryNews();
    this.lastSignalingReconnectAtMs = 0;
    this.rebalanceCooldownUntilMs = 0;
    this.rebalanceCooldownMs = REBALANCE_COOLDOWN_MS;
    this.dialFailureCount.clear();
    this.dialBackoffUntilMs.clear();

    // Disconnect from the signaling server along with the links.
    this.signalingClient = null;
    if (announced) {
      const timer = setTimeout(closeLinks, LEAVE_FLUSH_MS);
      (timer as { unref?: () => void }).unref?.();
    } else {
      closeLinks();
    }

    for (const handlers of this.eventHandlers.values()) {
      handlers.clear();
    }
    return announced ? LEAVE_FLUSH_MS : 0;
  }
}

export type PeerPigeonNodeStorageOptions = Omit<StorageOptions, 'gossip' | 'peerId' | 'userId'> & {
  userId?: string;
  /**
   * Use storage servers when there are any (default: true): the room's
   * records go to its closest servers, are read from them, and move to them
   * from here (see storage-servers.ts). false keeps storage on the mesh alone.
   */
  servers?: boolean;
};

export type PeerPigeonNodeOptions = PartialMeshConfig & {
  gossip?: GossipProtocolOptions;
  /** Enabled by default. Pass false to construct a node without crypto. */
  crypto?: false | (Omit<PeerPigeonCryptoOptions, 'roomId'> & { roomId?: string });
  /** Disabled by default. Pass options to attach encrypted synchronized storage. */
  storage?: false | PeerPigeonNodeStorageOptions;
  /**
   * Not listed by default (spec/storage.md §13). true or { name }: in a browser, on an https site with
   * storage on, the app lists itself in the mesh's directory of apps (APPS_ROOM on the storage servers):
   * its network, its address and a name (this name, or the page's title); never a room. Once a month at
   * most, from the first visitor. Anyone can read the directory, and a listing proves nothing about who
   * owns the app.
   */
  listApp?: boolean | { name?: string };
};

/** The storage room where apps list themselves: app/<network>/<host>/<YYYY-MM> → { network, url, name, at }. */
export const APPS_ROOM = 'pigeon-apps';

export type AppListing = { key: string; value: { v: 1; network: string; url: string; name: string; at: number } };

/**
 * The directory record for an app, or null when it is not to be listed (spec/storage.md §13): only an app
 * that asked (listApp true or { name }), with storage on, in a page on an https address that is not a local
 * or test one. `where` is the page's location, `title` its title.
 */
export function appListing(
  listApp: boolean | { name?: string } | undefined,
  page: { where?: { protocol?: string; host?: string; hostname?: string; origin?: string } | null; title?: string; storage: boolean },
  network: string,
  now: number = Date.now(),
): AppListing | null {
  if (!listApp || !page.storage) return null;
  const where = page.where;
  if (!where || where.protocol !== 'https:' || !where.host || !where.origin) return null;
  const host = String(where.hostname ?? '').toLowerCase();
  if (!host || host === 'localhost' || /\.(localhost|test|local|internal)$/.test(host) || /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.0\.0\.0$|\[)/.test(host)) return null;
  if (!network) return null;
  const asked = listApp === true ? {} : listApp;
  const name = String(asked.name ?? page.title ?? network).trim().slice(0, 80) || network;
  const month = new Date(now).toISOString().slice(0, 7);
  return { key: `app/${network}/${where.host}/${month}`, value: { v: 1, network, url: where.origin, name, at: now } };
}

export type PeerPigeonNodeMessage = {
  kind: 'broadcast' | 'direct';
  data: unknown;
  encrypted: boolean;
  local: boolean;
  fromPeerId: string | null;
  messageId: string;
  hops: number;
  message: GossipMessage | DirectMessage;
};

export type PeerPigeonNodeEvents = {
  ready: () => void;
  peerConnected: (peerId: string) => void;
  peerDisconnected: (peerId: string) => void;
  graphChanged: (snapshot: PeerGraphSnapshot) => void;
  capacityChanged: (capacities: PeerCapacitySnapshot[]) => void;
  keyDiscovered: (key: PeerPublicKey) => void;
  message: (message: PeerPigeonNodeMessage) => void;
  deliveryProgress: (status: GossipDeliveryStatus) => void;
  deliveryComplete: (status: GossipDeliveryStatus) => void;
  deliveryTimeout: (status: GossipDeliveryStatus) => void;
  aggregateProgress: (status: GossipAggregateDeliveryStatus) => void;
  aggregateSettled: (status: GossipAggregateDeliveryStatus) => void;
  cecrStateChanged: (state: CecrStateSnapshot) => void;
  error: (error: Error) => void;
};

/**
 * Unified high-level node API. Advanced callers can still access `mesh`,
 * `gossip`, `crypto`, and `storage`, while normal applications need only this
 * facade for topology, messaging, encryption, keys, capacity, and config.
 */
const RELAY_SCORES_PAYLOAD_TYPE = 'pp-relay-scores';
const RELAY_SCORE_SHARE_MS = 10 * 60_000;

export class PeerPigeonNode {
  public readonly mesh: PartialMesh;
  public readonly gossip: GossipProtocol;
  public readonly crypto: PeerPigeonCryptoProtocol | null;
  public storage: PeerPigeonStorage | null = null;

  private readonly storageOptions: false | PeerPigeonNodeStorageOptions;
  private readonly signalingOptions: Pick<PartialMeshConfig, 'signalingServer' | 'signalingServers' | 'automaticSignalingServer' | 'relayDirectory' | 'iceServers'>;
  private serverLink: StorageServerLink | null = null;
  private linking: Promise<void> | null = null;
  private readonly listAppOption: boolean | { name?: string };
  private storageUserId = '';
  private readonly openedStorages = new Set<PeerPigeonStorage>();
  private readonly callbacks: Partial<Record<keyof PeerPigeonNodeEvents, Set<Function>>> = {};
  private started = false;
  private relayScoreTimer: ReturnType<typeof setInterval> | null = null;

  constructor(options: PeerPigeonNodeOptions = {}) {
    const { gossip = {}, crypto = {}, storage = false, listApp = false, ...meshOptions } = options;
    this.listAppOption = listApp;
    this.mesh = new PartialMesh(meshOptions);
    this.gossip = new GossipProtocol(this.mesh, gossip);
    this.storageOptions = storage;
    const { signalingServer, signalingServers, automaticSignalingServer, relayDirectory, iceServers } = meshOptions;
    this.signalingOptions = { signalingServer, signalingServers, automaticSignalingServer, relayDirectory, iceServers };
    // Signaling prefers the mesh: a negotiation frame for any peer the
    // gossip layer can route to rides a direct frame through neighbours, and
    // only frames with no mesh route fall back to a relay.
    // A member that XOR routing could head toward is not necessarily one the
    // mesh reaches: in another part of a split mesh, the frame dies on the way
    // and the negotiation hangs with no relay fallback. Use the mesh only for a
    // peer the topology graph actually reaches.
    const meshReaches = (peerId: string): boolean => {
      if (!this.gossip.canRouteDirect(peerId)) return false;
      if (this.mesh.getConnectedPeers().includes(peerId)) return true;
      const hops = this.mesh.getHopDistance(peerId);
      return hops != null && hops > 0;
    };
    this.mesh.setMeshSignaling({
      canRoute: (peerId) => meshReaches(peerId),
      send: (envelope) => {
        const to = String(envelope?.to ?? '').trim();
        if (!to || !meshReaches(to)) return false;
        return this.gossip.sendDirect(to, { __ppType: MESH_SIGNAL_PAYLOAD_TYPE, envelope }) !== null;
      },
    });

    if (crypto === false) {
      this.crypto = null;
    } else {
      const networkId = String(meshOptions.networkId ?? meshOptions.sessionId ?? 'peerpigeon').trim();
      const sessionId = String(meshOptions.sessionId ?? 'default-session').trim();
      this.crypto = new PeerPigeonCryptoProtocol(this.mesh, this.gossip, {
        ...crypto,
        roomId: String(crypto.roomId ?? `${networkId}:${sessionId}`).trim(),
      });
    }

    this.bindComponentEvents();
  }

  async init(): Promise<void> {
    return await this.start();
  }

  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;
    try {
      if (this.crypto) await this.crypto.init();
      if (this.storageOptions !== false) {
        const userId = String(
          this.storageOptions.userId
          ?? (this.crypto ? this.crypto.getKeyPair().epub : '')
        ).trim();
        if (!userId) throw new Error('storage.userId is required when crypto is disabled');
        const { userId: _ignoredUserId, servers: useServers = true, ...storageOptions } = this.storageOptions;
        this.storageUserId = userId;
        const config = this.mesh.getConfig();
        this.storage = new PeerPigeonStorage({
          ...storageOptions,
          userId,
          peerId: this.mesh.getClientId() ?? '',
          sessionId: storageOptions.sessionId ?? `${config.networkId}:${config.sessionId}`,
          // Every change this node makes is signed with its key pair, and only signed changes are taken.
          signingKeys: storageOptions.signingKeys !== undefined ? storageOptions.signingKeys : (this.crypto ? { pub: this.crypto.getKeyPair().pub, priv: this.crypto.getKeyPair().priv } : null),
          gossip: this.gossip,
        });
        await this.storage.init();
        this.useServers = useServers;
        // Reads right after joining wait for the room's servers, rather than find nothing.
        if (useServers) this.storage.expectServers();
      }
      await this.mesh.init();
      // A second, small node in the storage servers' scope: it dials no one on
      // its own, only the servers closest to this room. It joins the relay this
      // node chose, so it finds the servers this node's relay knows (a local
      // relay first), rather than choosing a relay of its own.
      if (this.storage && this.useServers) {
        this.linking = this.linkServers().catch(() => {});
        void this.linking.then(() => this.listInDirectory()).catch(() => {});
      }
    } catch (error) {
      this.started = false;
      throw error;
    }
  }

  private useServers = false;

  /** The relay this node is signalling through now ('' until it has one). */
  currentRelay(): string {
    const client = (this.mesh as unknown as { signalingClient?: { currentSignalUrl?: string } }).signalingClient;
    return String(client?.currentSignalUrl ?? '');
  }

  /** The relay this node uses, as a person reads it (a direct relay by its name). */
  currentRelayName(): string {
    return relayDisplayName(this.currentRelay());
  }

  /**
   * One report of what this node has and where it is stuck: runtime, WebRTC, the relay, an ICE check,
   * encryption, storage and peers, with `problems` in plain sentences (spec/mesh.md §10). Never rejects.
   * Safe to paste anywhere: it holds no IP address and no key.
   */
  async diagnose(options: { ice?: boolean; iceTimeoutMs?: number } = {}): Promise<PeerPigeonDiagnosis> {
    const client = (this.mesh as unknown as { signalingClient?: { isConnected?: () => boolean } }).signalingClient;
    let cryptoReady = false;
    try { cryptoReady = !!this.crypto && !!this.crypto.getKeyPair()?.pub; } catch { cryptoReady = false; }
    const safe = <T>(fn: () => T, fallback: T): T => { try { return fn(); } catch { return fallback; } };
    return buildDiagnosis({
      relayUrl: safe(() => this.currentRelay(), ''),
      relayName: safe(() => this.currentRelayName(), ''),
      relayConnected: safe(() => !!client?.isConnected?.(), false),
      relayPaused: this.relayPausedNow,
      cryptoEnabled: !!this.crypto,
      cryptoReady,
      storageEnabled: !!this.storage,
      peerId: safe(() => this.getClientId(), null),
      discovered: safe(() => this.getDiscoveredPeers(), []),
      connected: safe(() => this.getConnectedPeers(), []),
      iceServers: safe(() => (this.mesh.getConfig() as { iceServers?: RTCIceServer[] | null }).iceServers ?? null, null),
      started: this.started,
    }, options);
  }

  /**
   * A storage room of its own (one person's records, say: name it after their key), kept on the
   * same storage servers as this node's room. Listing it reads only what is in it, however much
   * the node's room holds. It syncs on the mesh too, between the nodes that have it open (storage
   * spec §16.2), so a device that has its records gives them to another with no server up.
   * signingKeys: whose changes these are (an account's, after sign-in); by default this node's.
   * owner: a key, for a room only that key writes to (the storage servers take nothing else in it);
   * writes here must then be signed by it.
   * With a whole key pair (qpub and qpriv too), what is written goes in that person's list, signed with a
   * post-quantum signature (spec §20); proofs and qpubOf: as in StorageOptions.
   * Close it with storage.close() when done (the node closes those still open when it stops).
   */
  async openStorage(sessionId: string, options: { signingKeys?: { pub: string; priv: string; qpub?: string; qpriv?: string } | null; owner?: string; search?: boolean; proofs?: StorageOptions['proofs']; qpubOf?: StorageOptions['qpubOf'] } = {}): Promise<PeerPigeonStorage> {
    if (this.storageOptions === false || !this.storage) throw new Error('Storage is off, or the node has not started');
    const name = String(sessionId ?? '').trim();
    if (!name) throw new Error('openStorage needs a room name');
    const { userId: _u, servers: _s, gossip: _g, sessionId: _n, dbName, signingKeys: _k, ...base } = this.storageOptions as PeerPigeonNodeStorageOptions & Record<string, unknown>;
    const own = this.crypto ? { pub: this.crypto.getKeyPair().pub, priv: this.crypto.getKeyPair().priv } : null;
    const storage = new PeerPigeonStorage({
      ...base,
      userId: this.storageUserId,
      peerId: this.mesh.getClientId() ?? '',
      sessionId: name,
      dbName: `${String(dbName ?? 'peerpigeon-storage-v1')}:${name}`,
      signingKeys: options.signingKeys !== undefined ? options.signingKeys : own,
      ...(options.owner ? { owner: options.owner } : {}),
      ...(options.search !== undefined ? { search: options.search } : {}),
      ...(options.proofs !== undefined ? { proofs: options.proofs } : {}),
      ...(options.qpubOf !== undefined ? { qpubOf: options.qpubOf } : {}),
      gossip: this.gossip,
    });
    await storage.init();
    this.openedStorages.add(storage);
    if (this.useServers) {
      // Reads wait for the servers a moment; it joins the node's link once that is there.
      storage.expectServers();
      void (this.linking ?? Promise.resolve()).then(() => { if (this.serverLink) return storage.attachServers(this.serverLink); }).catch(() => {});
    }
    return storage;
  }

  /**
   * List this app in the mesh's directory (APPS_ROOM), only if the app asked (spec/storage.md §13): one record
   * a month per network and site, written by the first visitor who finds none (a record belongs to whoever
   * wrote it first). Browsers on https sites only: not a local or test address, not Node.
   */
  private async listInDirectory(): Promise<void> {
    if (!this.listAppOption || !this.storage || !this.serverLink) return;
    const g = globalThis as { location?: { protocol?: string; host?: string; hostname?: string; origin?: string }; document?: { title?: string }; localStorage?: Storage };
    const listing = appListing(this.listAppOption, { where: g.location, title: g.document?.title, storage: true }, String(this.mesh.getConfig().networkId ?? ''));
    if (!listing) return;
    const mark = `peerpigeon:listed:${listing.key}`;
    const store = g.localStorage;
    try { if (store?.getItem(mark)) return; } catch { /* no storage: list anyway */ }
    // Once the servers are linked (they hold the directory).
    const until = Date.now() + 30_000;
    while (!(await this.serverLink.hasServers().catch(() => false)) && Date.now() < until) await new Promise((r) => setTimeout(r, 1_000));
    const room = await this.openStorage(APPS_ROOM);
    try {
      const there = await room.retrieve('public', listing.key, { timeoutMs: 5_000 }).catch(() => null);
      if (!there) await room.put('public', listing.key, listing.value, { waitForServers: true });
      try { store?.setItem(mark, String(Date.now())); } catch { /* not kept: once more next visit */ }
    } finally {
      await room.close().catch(() => {});
      this.openedStorages.delete(room);
    }
  }

  /** Swarm messages (BLOB_SWARM_TYPE) go here, not to the app's 'message' listeners. */
  private swarmHandler: ((from: string, data: Record<string, unknown>) => void) | null = null;

  /** This node as the storage link's swarm uses it: reserved direct messages to linked neighbours only. */
  private swarmHost(): SwarmHost {
    return {
      getConnectedPeers: () => this.mesh.getConnectedPeers(),
      sendDirect: (peerId, data) => { try { return this.gossip.sendDirect(peerId, data, { connectedOnly: true }) !== null; } catch { return false; } },
      sendBytes: (peerId, meta, bytes) => this.mesh.sendBytes(peerId, meta, bytes),
      onMessage: (handler) => { this.swarmHandler = handler; },
      onPeerGone: (handler) => { this.mesh.on('peer:disconnected', handler); },
    };
  }

  /** Whether this node's relay answers now (not only being tried). */
  private relayAnswers(): boolean {
    const client = (this.mesh as unknown as { signalingClient?: { isConnected?: () => boolean } }).signalingClient;
    return !!this.currentRelay() && (client?.isConnected?.() ?? true);
  }

  private async linkServers(): Promise<void> {
    // The relay this page actually reached: the first one tried may not answer, and the storage link
    // stays on the relay it starts with.
    const until = Date.now() + 30_000;
    while (!this.relayAnswers() && Date.now() < until && this.storage) await new Promise((r) => setTimeout(r, 200));
    if (!this.storage || this.serverLink) return;
    const relay = this.currentRelay();
    const signaling = relay
      ? { ...this.signalingOptions, signalingServer: relay, signalingServers: [relay], automaticSignalingServer: false }
      : this.signalingOptions;
    this.serverLink = new StorageServerLink(PeerPigeonNode.serverScopeNode(signaling, { dialRoles: [] }));
    const role = this.getConfig().role;
    this.serverLink.role = typeof role === 'string' && role ? role : null;
    // Blobs this page has had go to its neighbours on the app's own mesh too, not only to the servers.
    this.serverLink.swarm(this.swarmHost());
    await this.storage.attachServers(this.serverLink);
    await this.serverLink.start();
    if (this.relayPausedNow) this.serverLink.pauseRelay();
  }

  getConfig(): Readonly<Required<PartialMeshConfig>> {
    return this.mesh.getConfig();
  }

  updateConfig(patch: Partial<PartialMeshRuntimeConfig>): Readonly<Required<PartialMeshConfig>> {
    return this.mesh.updateConfig(patch);
  }

  getGraphSnapshot(): PeerGraphSnapshot {
    return this.mesh.getGraphSnapshot();
  }

  getPeerCapacity(peerId: string): PeerCapacitySnapshot | null {
    return this.mesh.getPeerCapacity(peerId);
  }

  getPeerCapacities(): PeerCapacitySnapshot[] {
    return this.mesh.getPeerCapacities();
  }

  getXorDistance(peerId: string, fromPeerId?: string): string | null {
    return this.mesh.getXorDistance(peerId, fromPeerId ?? this.mesh.getClientId());
  }

  getHopDistance(peerId: string): number | null {
    return this.mesh.getHopDistance(peerId);
  }

  getCecrConfig(): Readonly<CecrConfigSnapshot> {
    return this.gossip.getCecrConfig();
  }

  getCecrState(): CecrStateSnapshot {
    return this.gossip.getCecrState();
  }

  getClientId(): string | null { return this.mesh.getClientId(); }
  getConnectedPeers(): string[] { return this.mesh.getConnectedPeers(); }

  /**
   * A direct message with bytes to a linked neighbour, in one binary frame: it arrives as a 'message'
   * (kind 'direct') whose data is `meta` with `bytes` added. Only to a peer that reads them (one that
   * asked for bytes); false when it can't go (not linked: send without bytes instead).
   */
  sendBytes(peerId: string, meta: Record<string, unknown>, bytes: Uint8Array): boolean {
    return this.mesh.sendBytes(peerId, meta, bytes);
  }
  /** Bytes waiting in the data channel to a linked neighbour (its send buffer); null when not visible. */
  sendBuffered(peerId: string): number | null {
    return this.mesh.sendBuffered(peerId);
  }
  getLinkLog() { return this.mesh.getLinkLog(); }
  getDiscoveredPeers(): string[] { return this.mesh.getDiscoveredPeers(); }
  private mediaStreams: MediaStreams | null = null;
  private fileShares: FileShares | null = null;
  /**
   * Files shared in the room, peer to peer: share a file, list the room's, download one from the peers
   * that have it (checked piece by piece against its ID). Relays never carry them. Made on first use.
   */
  get files(): FileShares {
    if (!this.fileShares) this.fileShares = new FileShares(this);
    return this.fileShares;
  }
  /**
   * Media streams in the room, with peers as forwarders (a virtual SFU): publish a camera track, watch a
   * stream. Video goes over side channels on the peers' own links; relays never carry it. Made on first use.
   */
  get media(): MediaStreams {
    if (!this.mediaStreams) this.mediaStreams = new MediaStreams(this);
    return this.mediaStreams;
  }

  /** Another data channel on the WebRTC link to a neighbour (see PartialMesh.openSideChannel). */
  openSideChannel(peerId: string, name: string, init?: { ordered?: boolean; reliable?: boolean; maxRetransmits?: number; maxPacketLifeTime?: number }): RTCDataChannel | null {
    return this.mesh.openSideChannel(peerId, name, init);
  }
  /** The role a relay listed this peer with, or null. */
  getPeerRole(peerId: string): string | null { return this.mesh.getPeerRole(peerId); }
  /** Dial this peer now, whatever its role. */
  connectToPeer(peerId: string): void { this.mesh.connectToPeer(peerId); }
  getActiveSignalingPeers(): string[] { return this.mesh.getActiveSignalingPeers(); }

  /**
   * Leave the relays without leaving the mesh: this node's relay socket is closed, and its storage
   * link's, and none is opened again until resumeRelay(). Open peer links (and the storage servers
   * already linked) stay; peers this one reaches through the mesh can still be dialed, but nobody new
   * finds the room. For showing what a room does when its relays are gone.
   */
  pauseRelay(): boolean {
    this.relayPausedNow = true;
    const adapter = (this.mesh as unknown as { signalingClient?: { pauseSignaling?: () => boolean } }).signalingClient;
    const paused = adapter?.pauseSignaling?.() === true;
    this.serverLink?.pauseRelay();
    this.emitRelayPaused();
    return paused;
  }

  /** Back to the relays after pauseRelay(). */
  resumeRelay(): boolean {
    if (!this.relayPausedNow) return false;
    this.relayPausedNow = false;
    const adapter = (this.mesh as unknown as { signalingClient?: { resumeSignaling?: () => boolean } }).signalingClient;
    const resumed = adapter?.resumeSignaling?.() === true;
    this.serverLink?.resumeRelay();
    this.emitRelayPaused();
    return resumed;
  }

  /** Whether pauseRelay() is in force. */
  relayPaused(): boolean { return this.relayPausedNow; }

  private relayPausedNow = false;
  private emitRelayPaused(): void {
    for (const l of this.relayPauseListeners) { try { l(this.relayPausedNow); } catch { /* a listener's error is its own */ } }
  }
  private readonly relayPauseListeners = new Set<(paused: boolean) => void>();
  /** Told when pauseRelay() or resumeRelay() takes effect. Returns a function that stops it. */
  onRelayPaused(listener: (paused: boolean) => void): () => void {
    this.relayPauseListeners.add(listener);
    return () => { this.relayPauseListeners.delete(listener); };
  }
  getGlobalPeers(): string[] { return this.mesh.getGlobalPeers(); }

  broadcast(data: unknown, metadata: Record<string, unknown> = {}, options: GossipBroadcastOptions = {}): string {
    return this.gossip.broadcast(data, metadata, options);
  }

  broadcastReliable(
    data: unknown,
    metadata: Record<string, unknown> = {},
    options: Omit<GossipBroadcastOptions, 'trackDelivery'> = {}
  ): string {
    return this.gossip.broadcastReliable(data, metadata, options);
  }

  sendDirect(peerId: string, data: unknown): string | null {
    return this.gossip.sendDirect(peerId, data);
  }

  getDeliveryStatus(messageId: string): GossipDeliveryStatus | null {
    return this.gossip.getDeliveryStatus(messageId);
  }

  getAggregateDeliveryStatus(messageId: string): GossipAggregateDeliveryStatus | null {
    return this.gossip.getAggregateDeliveryStatus(messageId);
  }

  async broadcastEncrypted(
    plaintext: string,
    metadata: Record<string, unknown> = {},
    options: GossipBroadcastOptions = {}
  ): Promise<string> {
    if (!this.crypto) throw new Error('Crypto is disabled for this node');
    return await this.crypto.broadcastEncrypted(plaintext, metadata, options);
  }

  async broadcastEncryptedReliable(
    plaintext: string,
    metadata: Record<string, unknown> = {},
    options: Omit<GossipBroadcastOptions, 'trackDelivery'> = {}
  ): Promise<string> {
    return await this.broadcastEncrypted(plaintext, metadata, { ...options, trackDelivery: true });
  }

  async sendEncryptedDirect(peerId: string, plaintext: string, timeoutMs?: number): Promise<string> {
    if (!this.crypto) throw new Error('Crypto is disabled for this node');
    return await this.crypto.sendEncryptedDirect(peerId, plaintext, timeoutMs);
  }

  /**
   * This peer's identity, secret keys included: what makes it the owner of its
   * records. Kept in this browser between visits; give it as crypto.keyPair on
   * another device (or after clearing the browser) to be the same person there.
   */
  getKeyPair(): Readonly<PeerPigeonKeyPair> {
    if (!this.crypto) throw new Error('Crypto is disabled for this node');
    return this.crypto.getKeyPair();
  }

  getPublicKey(peerId: string): PeerPublicKey | null {
    return this.crypto?.getPublicKey(peerId) ?? null;
  }

  getKnownPeerKeys(): PeerPublicKey[] {
    return this.crypto?.getKnownPeerKeys() ?? [];
  }

  requestPeerKey(peerId: string): void {
    if (!this.crypto) throw new Error('Crypto is disabled for this node');
    this.crypto.requestPeerKey(peerId);
  }

  waitForPeerKey(peerId: string, timeoutMs?: number): Promise<PeerPublicKey> {
    if (!this.crypto) return Promise.reject(new Error('Crypto is disabled for this node'));
    return timeoutMs === undefined
      ? this.crypto.waitForPeerKey(peerId)
      : this.crypto.waitForPeerKey(peerId, timeoutMs);
  }

  recoverAfterInactivity(reason?: string): void {
    this.mesh.recoverAfterInactivity(reason);
  }

  on<K extends keyof PeerPigeonNodeEvents>(event: K, callback: PeerPigeonNodeEvents[K]): void {
    const callbacks = this.callbacks[event];
    if (callbacks) callbacks.add(callback);
    else this.callbacks[event] = new Set([callback]);
  }

  off<K extends keyof PeerPigeonNodeEvents>(event: K, callback: PeerPigeonNodeEvents[K]): void {
    this.callbacks[event]?.delete(callback);
  }

  /** This node's link to the storage servers (null with storage off, or storage.servers false). */
  get storageServers(): StorageServerLink | null { return this.serverLink; }

  /**
   * A pages store (src/pages.ts): a sorted key/value store of any size with full text search, its pages kept on
   * the storage servers. name: which pages store (every device that opens the name opens the same one);
   * passphrase: encrypt it on this device (readers need the same one). Needs storage servers.
   */
  async openPages(name: string, options: Omit<PagesOptions, 'name'> = {}): Promise<PeerPigeonPages> {
    const room = await this.openStorage(`pages:${String(name ?? '').trim()}`);
    const until = Date.now() + 20_000;
    while (!this.serverLink && Date.now() < until) await new Promise((r) => setTimeout(r, 200));
    if (!this.serverLink) throw new Error('A pages store needs storage servers, and none are linked');
    return new PeerPigeonPages(room, this.serverLink, { ...options, name }).load();
  }

  /**
   * A node in the storage servers' scope, on the same relays as this one: for
   * a server (role 'storage', dialing other servers) or a peer's link to them.
   */
  static serverScopeNode(
    signaling: Pick<PartialMeshConfig, 'signalingServer' | 'signalingServers' | 'automaticSignalingServer' | 'relayDirectory' | 'iceServers'>,
    options: Pick<PartialMeshConfig, 'role' | 'dialRoles' | 'maxPeers' | 'minPeers'> = {},
  ): PeerPigeonNode {
    const defined = Object.fromEntries(Object.entries(signaling).filter(([, v]) => v !== undefined));
    return new PeerPigeonNode({
      ...defined,
      networkId: STORAGE_SERVER_NETWORK,
      sessionId: STORAGE_SERVER_ROOM,
      minPeers: options.minPeers ?? 0,
      maxPeers: options.maxPeers ?? 8,
      role: options.role ?? null,
      dialRoles: options.dialRoles ?? [],
      crypto: false,
      storage: false,
    });
  }

  /** A storage server on the same relays as this node's settings (see storage-servers.ts). */
  static storageServer(
    signaling: Pick<PartialMeshConfig, 'signalingServer' | 'signalingServers' | 'automaticSignalingServer' | 'relayDirectory' | 'iceServers'> = {},
    store?: import('./storage-servers.js').ServerRecordStore,
    options?: import('./storage-servers.js').StorageServerOptions,
  ): StorageServer {
    return new StorageServer(
      PeerPigeonNode.serverScopeNode(signaling, { role: STORAGE_SERVER_ROLE, dialRoles: [STORAGE_SERVER_ROLE], maxPeers: 32, minPeers: 0 }),
      store,
      options,
    );
  }

  async destroy(): Promise<void> {
    if (this.relayScoreTimer) { clearInterval(this.relayScoreTimer); this.relayScoreTimer = null; }
    for (const opened of this.openedStorages) await opened.close().catch(() => {});
    this.openedStorages.clear();
    if (this.serverLink) { await this.serverLink.close(); this.serverLink = null; }
    if (this.storage) await this.storage.close();
    this.storage = null;
    this.mediaStreams?.destroy();
    this.mediaStreams = null;
    this.fileShares?.destroy();
    this.fileShares = null;
    this.crypto?.destroy();
    this.gossip.destroy();
    const flushMs = this.mesh.destroy();
    this.started = false;
    // Let the goodbye reach our neighbours before the caller moves on (a
    // process that exits now would drop it).
    if (flushMs > 0) await new Promise((resolve) => setTimeout(resolve, flushMs));
    for (const callbacks of Object.values(this.callbacks)) callbacks?.clear();
  }

  private bindComponentEvents(): void {
    this.mesh.on('mesh:ready', () => this.emit('ready', undefined));
    this.mesh.on('peer:connected', (peerId) => this.emit('peerConnected', peerId));
    this.mesh.on('peer:disconnected', (peerId) => this.emit('peerDisconnected', peerId));
    this.mesh.on('mesh:graph', (snapshot) => this.emit('graphChanged', snapshot));
    this.mesh.on('mesh:capacity', (capacities) => this.emit('capacityChanged', capacities));
    this.mesh.on('signaling:connected', ({ clientId }) => this.storage?.setPeerId(clientId));
    this.mesh.on('signaling:error', (error) => this.emitError(error));
    this.mesh.on('peer:error', ({ error }) => this.emitError(error));

    this.gossip.on('messageReceived', ({ message, local, fromPeer }) => {
      if (this.isReservedPayload(message.data)) return;
      this.emit('message', {
        kind: 'broadcast',
        data: message.data,
        encrypted: false,
        local,
        fromPeerId: fromPeer ?? message.sender,
        messageId: message.id,
        hops: message.hops,
        message,
      });
    });
    // Relay scores (relay-choice.ts): each peer hands its own relay
    // measurements to every new neighbour, and again every RELAY_SCORE_SHARE_MS,
    // so a peer learns the room's relays from the mesh, not by probing them.
    // One direct frame per link, never flooded; no relay sees any of it.
    const shareRelayScores = (peerId: string) => {
      const scores = this.mesh.getRelayScores().ownScores();
      if (scores.length === 0) return;
      try {
        this.gossip.sendDirect(peerId, { __ppType: RELAY_SCORES_PAYLOAD_TYPE, scores }, { connectedOnly: true });
      } catch { /* a neighbour that just left */ }
    };
    this.mesh.on('peer:connected', (peerId) => shareRelayScores(peerId));
    this.relayScoreTimer = setInterval(() => {
      for (const peerId of this.mesh.getConnectedPeers()) shareRelayScores(peerId);
    }, RELAY_SCORE_SHARE_MS);
    (this.relayScoreTimer as { unref?: () => void }).unref?.();

    this.gossip.on('directMessageReceived', ({ message }) => {
      if (isMeshSignalPayload(message.data)) {
        this.mesh.receiveMeshSignal(message.from, message.data.envelope);
        return;
      }
      const relayScores = message.data as { __ppType?: unknown; scores?: unknown } | null;
      if (relayScores && typeof relayScores === 'object' && relayScores.__ppType === RELAY_SCORES_PAYLOAD_TYPE) {
        if (Array.isArray(relayScores.scores)) this.mesh.getRelayScores().mergeShared(message.from, relayScores.scores);
        return;
      }
      if ((message.data as { __ppType?: unknown } | null)?.__ppType === BLOB_SWARM_TYPE) {
        this.swarmHandler?.(message.from, message.data as Record<string, unknown>);
        return;
      }
      if (this.isReservedPayload(message.data)) return;
      this.emit('message', {
        kind: 'direct',
        data: message.data,
        encrypted: false,
        local: false,
        fromPeerId: message.from,
        messageId: message.id,
        hops: message.hops,
        message,
      });
    });
    // Bytes from a neighbour (sendBytes): a direct message whose data carries them.
    this.mesh.on('peer:bytes', ({ peerId, meta, bytes }) => {
      if (meta?.__ppType === BLOB_SWARM_TYPE) { this.swarmHandler?.(peerId, { ...meta, bytes }); return; }
      this.emit('message', { kind: 'direct', data: { ...meta, bytes }, encrypted: false, local: false, fromPeerId: peerId, messageId: '', hops: 0, message: null as never });
    });
    this.gossip.on('deliveryProgress', (status) => this.emit('deliveryProgress', status));
    this.gossip.on('deliveryComplete', (status) => this.emit('deliveryComplete', status));
    this.gossip.on('deliveryTimeout', (status) => this.emit('deliveryTimeout', status));
    this.gossip.on('aggregateProgress', (status) => this.emit('aggregateProgress', status));
    this.gossip.on('aggregateSettled', (status) => this.emit('aggregateSettled', status));
    this.gossip.on('cecrStateChanged', (state) => this.emit('cecrStateChanged', state));

    this.crypto?.on('keyDiscovered', (key) => this.emit('keyDiscovered', key));
    this.crypto?.on('encryptedBroadcastReceived', ({ plaintext, message, local, fromPeer }) => {
      this.emit('message', {
        kind: 'broadcast',
        data: plaintext,
        encrypted: true,
        local,
        fromPeerId: fromPeer ?? message.sender,
        messageId: message.id,
        hops: message.hops,
        message,
      });
    });
    this.crypto?.on('encryptedDirectReceived', ({ plaintext, message }) => {
      this.emit('message', {
        kind: 'direct',
        data: plaintext,
        encrypted: true,
        local: false,
        fromPeerId: message.from,
        messageId: message.id,
        hops: message.hops,
        message,
      });
    });
    this.crypto?.on('error', (error) => this.emitError(error));
  }

  private isReservedPayload(data: unknown): boolean {
    if (PeerPigeonCryptoProtocol.isProtocolPayload(data)) return true;
    if (!data || typeof data !== 'object') return false;
    const type = (data as { __ppType?: unknown }).__ppType;
    return typeof type === 'string' && (type.startsWith('pp-storage-') || type.startsWith('pp-signal-') || type.startsWith('pp-relay-') || type.startsWith('pp-media-') || type.startsWith('pp-files-') || type.startsWith('pp-blob-'));
  }

  private emitError(error: unknown): void {
    this.emit('error', error instanceof Error ? error : new Error(String(error)));
  }

  private emit<K extends keyof PeerPigeonNodeEvents>(
    event: K,
    data: Parameters<PeerPigeonNodeEvents[K]>[0]
  ): void {
    for (const callback of this.callbacks[event] ?? []) {
      try { (callback as (value: typeof data) => void)(data); } catch { /* isolate application listeners */ }
    }
  }
}

export default PartialMesh;

export { GossipProtocol };
export type {
  CecrConfigSnapshot,
  CecrOverlaySnapshot,
  CecrStateSnapshot,
  GossipBroadcastOptions,
  GossipAggregateDeliveryStatus,
  GossipDeliveryStatus,
  GossipMessage,
  GossipProtocolOptions,
  GossipStats,
} from './gossip.js';
export { PeerPigeonStorage };
export type {
  StorageSpace,
  StorageRecord,
  StoragePutOptions,
  StorageRetrieveOptions,
  StorageOptions,
  StorageSyncOptions,
  StorageSyncFilterContext,
  StorageChangeOrigin,
  StorageUnsubscribe,
  StorageEvents,
  StorageSearchHit,
} from './storage.js';
export { PeerPigeonCryptoProtocol };
export type {
  EncryptedBroadcastPayload,
  EncryptedDirectPayload,
  PeerPigeonCryptoEvents,
  PeerPigeonCryptoOptions,
  PeerPigeonKeyPair,
  PeerPublicKey,
  RoomCipher,
} from './crypto.js';
