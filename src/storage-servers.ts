/**
 * Storage servers: PeerPigeon peers that keep a room's storage for it, the way
 * relays keep its signaling. A server announces the role 'storage' in one
 * well-known scope; relays list it with that role, so every peer, in any app
 * or room, finds the servers there (its own relay's first, as with relays) and
 * links to them over WebRTC. Relays carry signaling only.
 *
 * Placement is Kademlia's: a room's records live on the STORAGE_REPLICAS
 * servers whose ids are closest (XOR of SHA-256) to the room's id, and a
 * server that joins or leaves moves them to whichever servers are now closest.
 *
 * A server learns nothing of what it keeps. The room's id, each record's slot
 * and space tag are hashes of the room's sync secret; each record is the
 * room-encrypted storage mutation itself. A write carries a token derived from
 * that secret: the server keeps its hash on the first write and takes later
 * writes to the slot only with it, so nobody outside the room can overwrite a
 * slot, and a frozen slot is never overwritten at all.
 */
import { verifyMessage } from 'unsea';
import { subtle } from './subtle.js';
import { RoomStats, packPoints, unpackPoints, MINUTE_MS, type RoomStatsStore, type RoomStatsPoint } from './room-stats.js';
import { PeerPigeonPages } from './pages.js';
import { WroteList, type WroteRoot, wroteRoomOf, wroteRootOf, wroteSlotKey, wroteSlotOf, wroteTag } from './wrote.js';
import type { PeerPigeonNode } from './index.js';

export const STORAGE_SERVER_NETWORK = 'peerpigeon-storage';
export const STORAGE_SERVER_ROOM = 'servers';
export const STORAGE_SERVER_ROLE = 'storage';
/** Servers per room. */
export const STORAGE_REPLICAS = 3;

const REQUEST_TIMEOUT_MS = 4_000;
/**
 * A blob asked of a server, per try (twice): a frame can be lost on the way, and waiting out one lost
 * answer for 20 s held a picture's piece that long. A put allows longer (an upload is slower).
 */
const BLOB_GET_MS = 5_000;
const BLOB_PUT_MS = 8_000;
const BLOB_TRIES = 2;
/** After the first server took a blob, how long a put waits for the others before it resolves. */
const PUT_GRACE_MS = 1_500;
/** Neighbours a blob is asked of at once, and how long each has to answer (they answer a miss at once). */
const SWARM_PEERS = 6;
const SWARM_ASK_MS = 3_000;
/** Reserved messages between neighbours on an app's mesh, for blobs (never seen by the app). */
export const BLOB_SWARM_TYPE = 'pp-blob-swarm';
/** How long a server keeps trying to send a blob as bytes before it sends it as base64. */
const BYTES_WAIT_MS = 1_500;
/** Records per message, and roughly bytes, so one stays well under a data channel's limit. */
const BATCH_RECORDS = 64;
const BATCH_BYTES = 96 * 1024;
/** §15.4: a listing's next part goes into a link only while its send buffer holds no more than this. */
const LISTING_LOW_WATER = 64 * 1024;
/** §15.4: a listing whose link takes nothing for this long is dropped (the peer asks again). */
const LISTING_STALL_MS = 30_000;
/** §19.2: how long a server waits for another one's answer to records it handed over, or to the ask after it. */
const SYNC_ANSWER_MS = 4_000;
/** §19.3: a server that answers and still lacks the record after this many sends is refusing it. */
const SYNC_TRIES = 3;
/** §19.2: how long a server that is full is left alone. */
const SYNC_FULL_MS = 60_000;
const PP = 'pp-ss-v1';

/** One record as a server keeps it. Every field is a hash or ciphertext, except `at` and `once`. */
export interface ServerRecord {
  /** sha256 of the room's secret: which room. */
  room: string;
  /** sha256 of the room's secret, space and key: which record. */
  slot: string;
  /** sha256 of the room's secret and space (16 hex): which space, for listing. */
  tag: string;
  /** When it was written (the mutation's timestamp, ms): a newer one replaces it. */
  at: number;
  /** The room-encrypted mutation. */
  blob: unknown;
  /** sha256 of the slot's write token. */
  wh: string;
  /** Write-once (frozen). */
  once?: boolean;
  /**
   * When this server took it (its own clock, ms): a reader that has a room's pages store asks only for what came
   * after the pages store was folded (list `since`), whatever clocks the writers keep.
   */
  seen?: number;
  /** A user record's owner (its signing key): only writes it signs replace it. */
  owner?: string;
  /** The owner's signature of ownerText(this record). */
  osig?: string;
  /** The room of its writer's list (spec §20.8): it is replaced only by a record that list proves. */
  wl?: string;
}

/** What an owner signs for a server: the record's place, time and ciphertext, nothing it could read. */
export async function ownerText(rec: Pick<ServerRecord, 'room' | 'slot' | 'at' | 'blob'>): Promise<string> {
  return `pp-ss-owner-v1:${rec.room}:${rec.slot}:${rec.at}:${await sha256Hex(JSON.stringify(rec.blob))}`;
}

/** Whether a record's owner signature holds (a record without an owner needs none). */
async function ownerSigned(rec: Omit<ServerRecord, 'wh'>): Promise<boolean> {
  if (rec.owner === undefined && rec.osig === undefined) return true;
  if (typeof rec.owner !== 'string' || typeof rec.osig !== 'string') return false;
  try { return await verifyMessage(await ownerText(rec), rec.osig, rec.owner); } catch { return false; }
}

// ---------------------------------------------------------------------------
// Blobs: content kept on servers by what it is (a file's chunk, a model's
// part), sealed so that a server cannot read it and identical content is kept
// once wherever it comes from. Whoever knows a blob's SHA-256 (from a manifest
// it was given) can find it, open it and check it; nobody else can.
// ---------------------------------------------------------------------------

/** Largest blob: one message, base64, under a data channel's limit. */
export const MAX_BLOB_BYTES = 160 * 1024;

const hexBytes = (hex: string) => Uint8Array.from(hex.match(/../g)!, (h) => parseInt(h, 16));

async function sha256Bytes(bytes: Uint8Array): Promise<string> {
  const digest = await subtle().digest('SHA-256', bytes as Uint8Array<ArrayBuffer>);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function blobKey(hash: string): Promise<{ key: CryptoKey; iv: Uint8Array }> {
  const key = await subtle().importKey('raw', hexBytes(await sha256Hex(`pp-blob-key-v1:${hash}`)) as Uint8Array<ArrayBuffer>, 'AES-GCM', false, ['encrypt', 'decrypt']);
  return { key, iv: hexBytes(await sha256Hex(`pp-blob-iv-v1:${hash}`)).slice(0, 12) };
}

/** Where a blob with this SHA-256 is kept (what servers see). */
export function blobAddress(hash: string): Promise<string> {
  return sha256Hex(`pp-blob-addr-v1:${hash}`);
}

/** Seals content for the servers: its address, and the bytes a server keeps. */
export async function sealBlob(bytes: Uint8Array): Promise<{ hash: string; address: string; sealed: Uint8Array }> {
  const hash = await sha256Bytes(bytes);
  const { key, iv } = await blobKey(hash);
  const sealed = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv: iv as Uint8Array<ArrayBuffer> }, key, bytes as Uint8Array<ArrayBuffer>));
  return { hash, address: await blobAddress(hash), sealed };
}

/** Opens a sealed blob; null unless it is the content with that SHA-256. */
export async function openBlob(hash: string, sealed: Uint8Array): Promise<Uint8Array | null> {
  try {
    const { key, iv } = await blobKey(hash);
    const bytes = new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv: iv as Uint8Array<ArrayBuffer> }, key, sealed as Uint8Array<ArrayBuffer>));
    return (await sha256Bytes(bytes)) === hash ? bytes : null;
  } catch {
    return null;
  }
}

export function toB64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromB64(text: string): Uint8Array {
  const s = atob(text);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

type Msg =
  | { pp: typeof PP; t: 'put'; req: string; rec: Omit<ServerRecord, 'wh'>; write: string }
  | { pp: typeof PP; t: 'ack'; req: string; ok: boolean; at?: number; why?: string }
  | { pp: typeof PP; t: 'get'; req: string; room: string; slot: string }
  | { pp: typeof PP; t: 'got'; req: string; rec: Omit<ServerRecord, 'wh'> | null }
  | { pp: typeof PP; t: 'list'; req: string; room: string; tag?: string; since?: number }
  | { pp: typeof PP; t: 'listed'; req: string; recs: Omit<ServerRecord, 'wh'>[]; more: boolean; now?: number }
  // v: who is watching, the same from visit to visit (a hash of their key and the room; see visitorOf).
  // r: its role in its own network (a bot's 'bot'), which the server cannot see from its own scope.
  | { pp: typeof PP; t: 'watch'; room: string; v?: string; r?: string }
  | { pp: typeof PP; t: 'changed'; rec: Omit<ServerRecord, 'wh'> }
  | { pp: typeof PP; t: 'sync'; recs: ServerRecord[]; req?: string }
  // A blob goes as base64 ('d'), or as bytes ('bytes': sent by sendBytes, to one that reads them).
  // lease: a room pages store's page (pages-storage.md): dropped when nobody renews it for the server's pageDays.
  | { pp: typeof PP; t: 'bput'; req?: string; addr: string; d?: string; bytes?: Uint8Array; lease?: 1 }
  // Pages still in use (a room's pages store was read or folded): their time starts again.
  | { pp: typeof PP; t: 'renew'; addrs: string[] }
  | { pp: typeof PP; t: 'back'; req: string; ok: boolean; bytes?: Uint8Array }
  // Between servers, before blobs are copied (§17.2): which of these are not there. leased: the ones the asker keeps
  // as pages that expire, by place in addrs; the others must be kept for good there too. no: by place in addrs.
  | { pp: typeof PP; t: 'bhave'; req: string; addrs: string[]; leased: number[] }
  | { pp: typeof PP; t: 'bhas'; req: string; no: number[] }
  // bin: the asker reads bytes (the answer may come as bytes).
  | { pp: typeof PP; t: 'bget'; req: string; addr: string; bin?: 1 }
  | { pp: typeof PP; t: 'bgot'; req: string; d?: string | null; bytes?: Uint8Array }
  // Who runs a server, and (asked by that owner, signed) how it is doing: see statsText.
  | { pp: typeof PP; t: 'stats'; req: string; at?: number; sig?: string; by?: string; until?: number; gsig?: string }
  | { pp: typeof PP; t: 'statsr'; req: string; owner: string | null; stats?: StorageServerStats & { uptimeMs: number }; machine?: Record<string, unknown> }
  // The owner taking a pass back (or giving it back: restore), signed: see revokeText.
  | { pp: typeof PP; t: 'revoke'; req: string; member: string; at: number; sig: string; restore?: boolean }
  | { pp: typeof PP; t: 'revoked'; req: string; ok: boolean }
  // The owner clearing records off a server, signed (see clearText): the server moves them aside and takes
  // no copy of them as old or older again. moved: how many it had.
  // erase: deleted outright, not set aside. by: an owned room's owner, clearing their own room (not the server's).
  | { pp: typeof PP; t: 'clear'; req: string; room: string; slots: string[]; at: number; sig: string; erase?: boolean; by?: string; qpub?: string; qsig?: string }
  | { pp: typeof PP; t: 'clearr'; req: string; ok: boolean; moved?: number; why?: string }
  // Told to the peers watching the room once records are cleared, with the owner's signature (by: the key):
  // a peer that trusts that key drops its own copies of them (see Storage's clearers).
  | { pp: typeof PP; t: 'cleared'; room: string; slots: string[]; at: number; sig: string; by: string; erase?: boolean; qpub?: string; qsig?: string }
  // A room's history (how many were in it, over time), asked as stats are: by the owner or a pass.
  | { pp: typeof PP; t: 'roomstats'; req: string; room: string; from: number; to: number; at: number; sig: string; by?: string; until?: number; gsig?: string }
  | { pp: typeof PP; t: 'roomstatsr'; req: string; ok: boolean; step?: number; points?: unknown }
  // Following a room's history (asked as roomstats is; stop: no more): after each minute's count the server
  // sends the room's newest point in each step (roomnow), so a page showing it never has to ask again.
  | { pp: typeof PP; t: 'roomfollow'; req: string; room: string; at?: number; sig?: string; by?: string; until?: number; gsig?: string; stop?: boolean }
  | { pp: typeof PP; t: 'roomfollowed'; req: string; ok: boolean }
  // Following the server's own numbers (asked as stats is; stop: no more): it sends them (statsnow) when
  // they change, so the console's Storage page never has to ask again.
  | { pp: typeof PP; t: 'statsfollow'; req: string; at?: number; sig?: string; by?: string; until?: number; gsig?: string; stop?: boolean }
  | { pp: typeof PP; t: 'statsfollowed'; req: string; ok: boolean; startedAt?: number }
  | { pp: typeof PP; t: 'statsnow'; stats: StorageServerStats }
  | { pp: typeof PP; t: 'roomnow'; room: string; minute?: unknown; five?: unknown; hour?: unknown; day?: unknown };

export async function sha256Hex(text: string): Promise<string> {
  const digest = await subtle().digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** XOR distance between two hex ids, as a bigint. */
export function xorDistance(a: string, b: string): bigint {
  return BigInt(`0x${a.startsWith('o') ? a.slice(1) : a}`) ^ BigInt(`0x${b.startsWith('o') ? b.slice(1) : b}`);
}

/**
 * A room only one key writes to (a person's own records): 'o' and the hash of that key. A server
 * takes a record for it only when the record carries that key as its owner, signed by it; so
 * nobody else, knowing the key or not, can put anything in it.
 */
export async function ownedRoomOf(owner: string): Promise<string> {
  return `o${await sha256Hex(`pp-ss-owned-room-v1:${owner}`)}`;
}

/** A room id: 64 hex (a shared room), or 'o' and 64 hex (an owned room). */
export function validRoom(v: unknown): v is string {
  if (typeof v !== 'string') return false;
  const id: string = v;
  return /^o?[0-9a-f]{64}$/.test(id);
}

/** The `count` ids (of `ids`, by their sha256 `hashed`) closest to `target`. */
export function closestIds(target: string, ids: Iterable<string>, hashed: Map<string, string>, count = STORAGE_REPLICAS): string[] {
  return [...ids]
    .filter((id) => hashed.has(id))
    .map((id) => ({ id, d: xorDistance(hashed.get(id)!, target) }))
    .sort((x, y) => (x.d < y.d ? -1 : x.d > y.d ? 1 : 0))
    .slice(0, count)
    .map((x) => x.id);
}

/**
 * What each gave: at once when more than half gave what was wanted, and PUT_GRACE_MS after the first did (null:
 * nothing yet). A server that says nothing holds nobody up.
 */
function soonAfter<T>(asks: Promise<T | null>[], wanted: (v: T | null) => boolean): Promise<(T | null)[]> {
  return new Promise((resolve) => {
    const out: (T | null)[] = asks.map(() => null);
    let open = asks.length, good = 0;
    if (!open) return resolve(out);
    asks.forEach((ask, i) => void ask.catch(() => null).then((v) => {
      out[i] = v;
      if (--open === 0) resolve(out);
      else if (!wanted(v)) return;
      else if (++good * 2 > asks.length) resolve(out.slice());
      else setTimeout(() => resolve(out.slice()), PUT_GRACE_MS);
    }));
  });
}

/** A record as a node is given it: without its write token's hash, and without `wl`, which only servers use (§20.9). */
const strip = ({ wh: _wh, wl: _wl, ...rec }: ServerRecord): Omit<ServerRecord, 'wh'> => rec;

function isMsg(data: unknown): data is Msg {
  return !!data && typeof data === 'object' && (data as { pp?: unknown }).pp === PP && typeof (data as { t?: unknown }).t === 'string';
}

function validId(v: unknown, len = 64): v is string {
  return typeof v === 'string' && v.length === len && /^[0-9a-f]+$/.test(v);
}

function validSlots(v: unknown, max = CLEAR_MAX_SLOTS): v is string[] {
  return Array.isArray(v) && v.length > 0 && v.length <= max && v.every((s) => validId(s));
}

function validRecord(rec: unknown): rec is Omit<ServerRecord, 'wh'> {
  const r = rec as ServerRecord;
  return !!r && validRoom(r.room) && validId(r.slot) && validId(r.tag, 16) && Number.isFinite(r.at) && r.blob !== undefined;
}

/** Splits records into batches small enough for one message each. */
function batches<T>(items: T[]): T[][] {
  const out: T[][] = [];
  let cur: T[] = [], bytes = 0;
  for (const item of items) {
    const size = JSON.stringify(item).length;
    if (cur.length && (cur.length >= BATCH_RECORDS || bytes + size > BATCH_BYTES)) { out.push(cur); cur = []; bytes = 0; }
    cur.push(item);
    bytes += size;
  }
  if (cur.length) out.push(cur);
  return out;
}

/** Sends again until the channel takes it (its buffer drains) or the peer is gone; up to 15 s. */
/**
 * The pause between two blobs a server copies to another (storage.md §17): a server copying a whole store
 * (the Mac mini's 43 GB to a new iMac, Dec 27) put every blob into the link at once, each refused one retried on
 * its own timer and re-signed each time, kept a core busy, and answered nobody: no new link to it formed.
 */
const BLOB_COPY_GAP_MS = 20;
/** §17.2: how many blobs one ask names, and how many asks in a row go unanswered before a server counts as one from before it. */
const BLOB_ASK_COUNT = 1000;
const BLOB_ASK_TRIES = 6;

async function sendLater(node: PeerPigeonNode, peerId: string, msg: unknown): Promise<boolean> {
  for (let wait = 50, spent = 0; spent < 15_000; spent += wait, wait = Math.min(500, wait * 2)) {
    await new Promise((r) => setTimeout(r, wait));
    if (!node.getConnectedPeers().includes(peerId)) return false;
    if (node.sendDirect(peerId, msg) !== null) return true;
  }
  return false;
}

/**
 * Bytes to a linked peer (sendBytes), now or, while its send buffer is full (many blobs at once), as soon
 * as it drains: still as bytes. False when the peer is not linked or bytes still can't go after a moment
 * (no data channel just now: a hidden tab, a link waiting on its keepalive, a peer reached through the
 * relay): the caller sends base64 then, which goes however the peer is reachable. Waiting longer here
 * held up every piece of a picture by as much.
 */
async function sendBytesSoon(node: PeerPigeonNode, peerId: string, meta: Record<string, unknown>, bytes: Uint8Array): Promise<boolean> {
  if (node.sendBytes(peerId, meta, bytes)) { noBytesTo.get(node)?.delete(peerId); return true; }
  // Bytes did not go to this peer a moment ago: base64 now, not another wait (the rest of a file's pieces).
  const until = noBytesTo.get(node)?.get(peerId) ?? 0;
  if (until > Date.now()) return false;
  for (let wait = 10, spent = 0; spent < BYTES_WAIT_MS; spent += wait, wait = Math.min(200, wait * 2)) {
    await new Promise((r) => setTimeout(r, wait));
    if (!node.getConnectedPeers().includes(peerId)) return false;
    if (node.sendBytes(peerId, meta, bytes)) return true;
  }
  let peers = noBytesTo.get(node);
  if (!peers) noBytesTo.set(node, (peers = new Map()));
  peers.set(peerId, Date.now() + NO_BYTES_MS);
  return false;
}
/** For each node: peers bytes could not be sent to lately, and until when to send them base64. */
const noBytesTo = new WeakMap<PeerPigeonNode, Map<string, number>>();
const NO_BYTES_MS = 30_000;

let reqCounter = 0;
const newReq = () => `${Date.now().toString(36)}-${(reqCounter++).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** Runs `tasks` at once: the first non-null result wins (and sets `stop.done`); null when all are null. */
function race<T>(tasks: (() => Promise<T | null>)[], stop: { done: boolean }): Promise<T | null> {
  return new Promise((resolve) => {
    if (!tasks.length) { resolve(null); return; }
    let open = tasks.length, settled = false;
    for (const task of tasks) {
      void task().catch(() => null).then((v) => {
        if (settled) return;
        if (v !== null && v !== undefined) { settled = true; stop.done = true; resolve(v); return; }
        if (--open === 0) { settled = true; resolve(null); }
      });
    }
  });
}

/** The app's own node, as the swarm uses it (see StorageServerLink.swarm). */
export interface SwarmHost {
  getConnectedPeers(): string[];
  /** A reserved message to a linked neighbour; false when it can't go. */
  sendDirect(peerId: string, data: Record<string, unknown>): boolean;
  /** Bytes in one binary frame to a linked neighbour (it arrives with `bytes` in the data). */
  sendBytes(peerId: string, meta: Record<string, unknown>, bytes: Uint8Array): boolean;
  /** Reserved swarm messages from neighbours (BLOB_SWARM_TYPE). */
  onMessage(handler: (from: string, data: Record<string, unknown>) => void): void;
  onPeerGone(handler: (peerId: string) => void): void;
}

/** Blobs a page has had, sealed as the servers keep them, by address. */
export interface BlobCache {
  get(address: string): Promise<Uint8Array | null>;
  put(address: string, sealed: Uint8Array): Promise<void>;
}

/** In memory, the most recently used kept up to `maxBytes`. */
export class MemoryBlobCache implements BlobCache {
  private readonly map = new Map<string, Uint8Array>();
  private bytes = 0;
  constructor(private readonly maxBytes = 48 * 1024 * 1024) {}
  async get(address: string): Promise<Uint8Array | null> {
    const v = this.map.get(address);
    if (!v) return null;
    this.map.delete(address); this.map.set(address, v);
    return v;
  }
  async put(address: string, sealed: Uint8Array): Promise<void> {
    if (this.map.has(address)) return;
    this.map.set(address, sealed);
    this.bytes += sealed.length;
    for (const [k, v] of this.map) {
      if (this.bytes <= this.maxBytes) break;
      this.map.delete(k); this.bytes -= v.length;
    }
  }
}

/**
 * In the browser's IndexedDB, so a page opened again has them at once (and gives them to neighbours):
 * up to `maxBlobs`, the oldest kept going first, with a small memory cache in front.
 */
export class IndexedDbBlobCache implements BlobCache {
  private db: Promise<IDBDatabase | null> | null = null;
  private readonly memory = new MemoryBlobCache(16 * 1024 * 1024);
  private puts = 0;
  constructor(private readonly dbName = 'peerpigeon-blobs-v1', private readonly maxBlobs = 1024) {}
  private open(): Promise<IDBDatabase | null> {
    return (this.db ??= new Promise((resolve) => {
      try {
        const req = indexedDB.open(this.dbName, 1);
        req.onupgradeneeded = () => { const store = req.result.createObjectStore('b'); store.createIndex('at', 'at'); };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch { resolve(null); }
    }));
  }
  async get(address: string): Promise<Uint8Array | null> {
    const hit = await this.memory.get(address);
    if (hit) return hit;
    const db = await this.open();
    if (!db) return null;
    const v = await new Promise<{ s?: unknown } | undefined>((resolve) => {
      try { const r = db.transaction('b', 'readonly').objectStore('b').get(address); r.onsuccess = () => resolve(r.result); r.onerror = () => resolve(undefined); } catch { resolve(undefined); }
    });
    const sealed = v?.s instanceof Uint8Array ? v.s : v?.s instanceof ArrayBuffer ? new Uint8Array(v.s) : null;
    if (sealed) await this.memory.put(address, sealed);
    return sealed;
  }
  async put(address: string, sealed: Uint8Array): Promise<void> {
    await this.memory.put(address, sealed);
    const db = await this.open();
    if (!db) return;
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction('b', 'readwrite');
        tx.objectStore('b').put({ s: sealed.slice(), at: Date.now() }, address);
        tx.oncomplete = () => resolve(); tx.onerror = () => resolve(); tx.onabort = () => resolve();
      } catch { resolve(); }
    });
    if (++this.puts % 32 === 0) await this.trim(db);
  }
  /** The oldest go once there are more than maxBlobs. */
  private trim(db: IDBDatabase): Promise<void> {
    return new Promise((resolve) => {
      try {
        const tx = db.transaction('b', 'readwrite');
        const store = tx.objectStore('b');
        const count = store.count();
        count.onsuccess = () => {
          let extra = count.result - this.maxBlobs;
          if (extra <= 0) return;
          const cursor = store.index('at').openKeyCursor();
          cursor.onsuccess = () => {
            const c = cursor.result;
            if (!c || extra-- <= 0) return;
            store.delete(c.primaryKey);
            c.continue();
          };
        };
        tx.oncomplete = () => resolve(); tx.onerror = () => resolve(); tx.onabort = () => resolve();
      } catch { resolve(); }
    });
  }
}

/** IndexedDB where there is one (a browser), else memory. */
export function defaultBlobCache(): BlobCache {
  return typeof indexedDB !== 'undefined' ? new IndexedDbBlobCache() : new MemoryBlobCache();
}

// ---------------------------------------------------------------------------
// The client side: a peer's link to the servers.
// ---------------------------------------------------------------------------

type LinkListener = (event: { type: 'servers'; room: string; servers: string[] } | { type: 'changed'; rec: Omit<ServerRecord, 'wh'> }
  | { type: 'cleared'; server: string; room: string; slots: string[]; at: number; sig: string; by: string; erase?: boolean; qpub?: string; qsig?: string }) => void;

/**
 * A peer's link to the storage servers: a small PeerPigeon node in the
 * servers' scope that dials no one on its own, only the servers closest to the
 * rooms it keeps.
 */
export class StorageServerLink {
  private readonly hashed = new Map<string, string>();
  private readonly pending = new Map<string, { resolve: (m: Msg | null) => void; timer: ReturnType<typeof setTimeout>; from: string }>();
  /** Servers that have sent us bytes (a blob, as bytes): they read them too. */
  private readonly readsBytes = new Set<string>();
  private readonly listings = new Map<string, Omit<ServerRecord, 'wh'>[]>();
  private readonly rooms = new Map<string, string[]>();
  private readonly visitors = new Map<string, string>();
  /** This peer's role in its own network (a bot's 'bot'), told to the servers with each watch. */
  role: string | null = null;
  private readonly listeners = new Set<LinkListener>();
  /** Servers whose own numbers this peer follows. */
  private readonly statsFollowing = new Map<string, (stats: StorageServerStats) => void>();
  /** What to call when a follow ends because the link to its server dropped, by server (and room). */
  private readonly followEnds = new Map<string, () => void>();

  private endFollowing(serverId: string): void {
    for (const [key, end] of [...this.followEnds]) {
      if (key !== serverId && !key.startsWith(`${serverId}:`)) continue;
      this.followEnds.delete(key);
      this.statsFollowing.delete(key);
      this.following.delete(key);
      try { end(); } catch { /* the listener's own trouble */ }
    }
  }
  /** Rooms whose history this peer follows, by server and room. */
  private readonly following = new Map<string, (now: RoomNow) => void>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private closed = false;

  /** The link's own relay socket closed, links kept (PeerPigeonNode.pauseRelay), and back. */
  pauseRelay(): void { this.node.pauseRelay(); }
  resumeRelay(): void { this.node.resumeRelay(); }

  constructor(private readonly node: PeerPigeonNode) {
    node.on('message', (m) => { if (m.kind === 'direct' && m.fromPeerId) this.onMessage(m.fromPeerId, m.data); });
    node.on('peerConnected', () => void this.refresh());
    node.on('peerDisconnected', (peerId) => { this.failPending(peerId); this.endFollowing(peerId); void this.refresh(); });
    // A server listed by the relay is dialled at once, not at the next look.
    (node as { mesh?: { on?: (e: string, cb: () => void) => void } }).mesh?.on?.('peer:discovered', () => void this.refresh());
  }

  async start(): Promise<void> {
    await this.node.start();
    this.timer = setInterval(() => void this.refresh(), 2_000);
    (this.timer as { unref?: () => void }).unref?.();
  }

  async close(): Promise<void> {
    this.closed = true;
    if (this.timer) clearInterval(this.timer);
    for (const p of this.pending.values()) { clearTimeout(p.timer); p.resolve(null); }
    this.pending.clear();
    await this.node.destroy().catch(() => {});
  }

  on(listener: LinkListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Keep this room: link to its closest servers, and hear of changes to it. `visitor` (see visitorOf) lets
   * the servers count the same person once, from visit to visit, though the peer id is new each time.
   */
  keep(room: string, visitor?: string): void {
    if (!this.rooms.has(room)) this.rooms.set(room, []);
    if (visitor) this.visitors.set(room, visitor);
    void this.refresh();
  }

  /** The linked servers that keep this room, closest first. */
  serversFor(room: string): string[] {
    return this.rooms.get(room) ?? [];
  }

  /** Every server listed in the servers' scope. */
  async knownServers(): Promise<string[]> {
    const ids = new Set<string>();
    for (const id of [...this.node.getDiscoveredPeers(), ...this.node.getConnectedPeers()]) {
      if (this.node.getPeerRole(id) === STORAGE_SERVER_ROLE) ids.add(id);
    }
    for (const id of ids) if (!this.hashed.has(id)) this.hashed.set(id, await sha256Hex(id));
    return [...ids];
  }

  private refreshing: Promise<void> | null = null;
  private refreshAgain = false;
  /** Looks again at the servers; one asked for while a look is under way runs after it. */
  private refresh(): Promise<void> {
    if (this.refreshing) { this.refreshAgain = true; return this.refreshing; }
    return (this.refreshing = (async () => {
      do { this.refreshAgain = false; await this.refreshNow().catch(() => {}); } while (this.refreshAgain && !this.closed);
    })().finally(() => { this.refreshing = null; }));
  }

  private async refreshNow(): Promise<void> {
    if (this.closed) return;
    const known = await this.knownServers();
    const linked = new Set(this.node.getConnectedPeers());
    const wanted = new Set<string>();
    for (const [room, before] of this.rooms) {
      const closest = closestIds(room, known, this.hashed);
      for (const id of closest) { wanted.add(id); if (!linked.has(id)) this.node.connectToPeer(id); }
      const now = closest.filter((id) => linked.has(id));
      const fresh = now.filter((id) => !before.includes(id));
      this.rooms.set(room, now);
      for (const id of fresh) this.send(id, { pp: PP, t: 'watch', room, ...(this.visitors.has(room) ? { v: this.visitors.get(room) } : {}), ...(this.role ? { r: this.role } : {}) });
      if (fresh.length || now.length !== before.length) this.emit({ type: 'servers', room, servers: now });
    }
  }

  private emit(event: Parameters<LinkListener>[0]): void {
    for (const l of this.listeners) { try { l(event); } catch { /* a listener's own trouble */ } }
  }

  private send(peerId: string, msg: Msg): boolean {
    if (this.node.sendDirect(peerId, msg) !== null) return true;
    // Refused now (most often a full send buffer: blobs are large): again shortly, for a while.
    void sendLater(this.node, peerId, msg);
    return true;
  }

  private ask(peerId: string, msg: Msg & { req: string }, timeoutMs = REQUEST_TIMEOUT_MS, bytes?: Uint8Array): Promise<Msg | null> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => { this.pending.delete(msg.req); this.listings.delete(msg.req); resolve(null); }, timeoutMs);
      this.pending.set(msg.req, { resolve, timer, from: peerId });
      // With bytes: as one binary frame to the (linked) server, waiting for a full send buffer to drain;
      // not linked, as base64 instead.
      if (bytes) {
        void sendBytesSoon(this.node, peerId, msg, bytes).then((ok) => { if (!ok) this.send(peerId, { ...msg, d: toB64(bytes) } as Msg); });
        return;
      }
      if (!this.send(peerId, msg)) { clearTimeout(timer); this.pending.delete(msg.req); resolve(null); }
    });
  }

  private failPending(peerId: string): void {
    for (const [req, p] of this.pending) if (p.from === peerId || p.from === `swarm:${peerId}`) { clearTimeout(p.timer); this.pending.delete(req); this.listings.delete(req); p.resolve(null); }
  }

  private onMessage(from: string, data: unknown): void {
    if (!isMsg(data)) return;
    if (data.t === 'statsnow') {
      const f = this.statsFollowing.get(from);
      if (f && data.stats && typeof data.stats === 'object') { try { f(data.stats); } catch { /* the listener's own trouble */ } }
      return;
    }
    if (data.t === 'roomnow') {
      const f = this.following.get(`${from}:${data.room}`);
      if (f) {
        const one = (v: unknown) => unpackPoints(Array.isArray(v) ? [v] : [])[0] ?? null;
        try { f({ minute: one(data.minute), five: one(data.five), hour: one(data.hour), day: one(data.day) }); } catch { /* the listener's own trouble */ }
      }
      return;
    }
    if (data.t === 'changed') {
      if (validRecord(data.rec)) this.emit({ type: 'changed', rec: data.rec });
      return;
    }
    if (data.t === 'cleared') {
      if (validRoom(data.room) && validSlots(data.slots) && typeof data.at === 'number' && typeof data.sig === 'string' && typeof data.by === 'string') {
        this.emit({ type: 'cleared', server: from, room: data.room, slots: data.slots, at: data.at, sig: data.sig, by: data.by, ...(data.erase ? { erase: true } : {}), ...(typeof data.qpub === 'string' && typeof data.qsig === 'string' ? { qpub: data.qpub, qsig: data.qsig } : {}) });
      }
      return;
    }
    if (data.t === 'listed') {
      const got = this.listings.get(data.req) ?? [];
      got.push(...(Array.isArray(data.recs) ? data.recs.filter(validRecord) : []));
      if (data.more) {
        this.listings.set(data.req, got);
        // §15.5: a part arrived, so the listing is still coming: its wait starts again.
        const p = this.pending.get(data.req);
        if (p && p.from === from) {
          clearTimeout(p.timer);
          p.timer = setTimeout(() => { this.pending.delete(data.req); this.listings.delete(data.req); p.resolve(null); }, REQUEST_TIMEOUT_MS);
        }
        return;
      }
      this.listings.delete(data.req);
      const p = this.pending.get(data.req);
      if (p && p.from === from) { clearTimeout(p.timer); this.pending.delete(data.req); p.resolve({ ...data, recs: got }); }
      return;
    }
    if (data.t === 'ack' || data.t === 'got' || data.t === 'back' || data.t === 'bgot' || data.t === 'statsr' || data.t === 'revoked' || data.t === 'clearr' || data.t === 'roomstatsr' || data.t === 'roomfollowed' || data.t === 'statsfollowed') {
      if ('bytes' in data && data.bytes instanceof Uint8Array) this.readsBytes.add(from);
      const p = this.pending.get(data.req);
      if (p && p.from === from) { clearTimeout(p.timer); this.pending.delete(data.req); p.resolve(data); }
    }
  }

  /**
   * Who runs a server, and its stats when `sign` (the owner's signer, given the text to sign) is that
   * owner's. Links to the server first if needed (waiting up to `waitMs`); null if it cannot be reached.
   */
  async serverStats(serverId: string, sign?: (text: string) => Promise<string>, waitMs = 6_000, pass?: StatsPass): Promise<{ owner: string | null; stats?: StorageServerStats & { uptimeMs: number }; machine?: Record<string, unknown> } | null> {
    if (!this.node.getConnectedPeers().includes(serverId)) {
      this.node.connectToPeer(serverId);
      const until = Date.now() + waitMs;
      while (!this.node.getConnectedPeers().includes(serverId) && Date.now() < until && !this.closed) await new Promise((r) => setTimeout(r, 100));
      if (!this.node.getConnectedPeers().includes(serverId)) return null;
    }
    const at = Date.now();
    const sig = sign ? await sign(statsText(serverId, at)).catch(() => undefined) : undefined;
    const answer = await this.ask(serverId, { pp: PP, t: 'stats', req: newReq(), ...(sig ? { at, sig } : {}), ...(sig && pass ? { by: pass.by, until: pass.until, gsig: pass.gsig } : {}) });
    if (answer?.t !== 'statsr') return null;
    const owner = typeof answer.owner === 'string' ? answer.owner : null;
    // What the server says about its machine (storage spec §10.4): only with its stats, and only as it says it.
    const machine = answer.stats && answer.machine && typeof answer.machine === 'object' && !Array.isArray(answer.machine) ? answer.machine : undefined;
    return answer.stats && typeof answer.stats === 'object' ? { owner, stats: answer.stats, ...(machine ? { machine } : {}) } : { owner };
  }

  /**
   * How many were in `room` (a storage room id) from `from` to `to`, as one server saw it, asked as the
   * owner or with the owner's pass (signed the same way as serverStats). Null if it cannot be reached or
   * the ask is refused.
   */
  async roomStats(serverId: string, room: string, from: number, to: number, sign: (text: string) => Promise<string>, pass?: StatsPass, waitMs = 6_000): Promise<{ step: number; points: RoomStatsPoint[] } | null> {
    if (!this.node.getConnectedPeers().includes(serverId)) {
      this.node.connectToPeer(serverId);
      const until = Date.now() + waitMs;
      while (!this.node.getConnectedPeers().includes(serverId) && Date.now() < until && !this.closed) await new Promise((r) => setTimeout(r, 100));
      if (!this.node.getConnectedPeers().includes(serverId)) return null;
    }
    const at = Date.now();
    const sig = await sign(statsText(serverId, at)).catch(() => null);
    if (!sig) return null;
    const answer = await this.ask(serverId, { pp: PP, t: 'roomstats', req: newReq(), room, from, to, at, sig, ...(pass ? { by: pass.by, until: pass.until, gsig: pass.gsig } : {}) });
    if (answer?.t !== 'roomstatsr' || !answer.ok || typeof answer.step !== 'number') return null;
    return { step: answer.step, points: unpackPoints(answer.points) };
  }

  /**
   * Follow a server's own numbers: `onStats` gets them now and again whenever they change. Asked as
   * serverStats is (the owner, or a pass). Resolves to { startedAt, stop }, or null if refused or not
   * reached. Ends by itself when the link to the server drops.
   */
  async followServerStats(serverId: string, sign: (text: string) => Promise<string>, onStats: (stats: StorageServerStats) => void, pass?: StatsPass, onEnd?: () => void, waitMs = 6_000): Promise<{ startedAt: number; stop: () => void } | null> {
    if (!this.node.getConnectedPeers().includes(serverId)) {
      this.node.connectToPeer(serverId);
      const until = Date.now() + waitMs;
      while (!this.node.getConnectedPeers().includes(serverId) && Date.now() < until && !this.closed) await new Promise((r) => setTimeout(r, 100));
      if (!this.node.getConnectedPeers().includes(serverId)) return null;
    }
    const at = Date.now();
    const sig = await sign(statsText(serverId, at)).catch(() => null);
    if (!sig) return null;
    this.statsFollowing.set(serverId, onStats);
    const answer = await this.ask(serverId, { pp: PP, t: 'statsfollow', req: newReq(), at, sig, ...(pass ? { by: pass.by, until: pass.until, gsig: pass.gsig } : {}) });
    if (answer?.t !== 'statsfollowed' || !answer.ok) { if (this.statsFollowing.get(serverId) === onStats) this.statsFollowing.delete(serverId); return null; }
    if (onEnd) this.followEnds.set(serverId, onEnd);
    return {
      startedAt: typeof answer.startedAt === 'number' ? answer.startedAt : Date.now(),
      stop: () => {
        if (this.statsFollowing.get(serverId) !== onStats) return;
        this.statsFollowing.delete(serverId);
        this.followEnds.delete(serverId);
        this.send(serverId, { pp: PP, t: 'statsfollow', req: newReq(), stop: true });
      },
    };
  }

  /**
   * Follow a room's history at a server: after each minute's count, `onNow` gets the room's newest point in
   * each step. Asked as roomStats is (the owner, or a pass). Resolves to a function that stops it, or null
   * if the server refused or could not be reached. Ends by itself when the link to the server drops.
   */
  async followRoomStats(serverId: string, room: string, sign: (text: string) => Promise<string>, onNow: (now: RoomNow) => void, pass?: StatsPass, waitMs = 6_000, onEnd?: () => void): Promise<(() => void) | null> {
    if (!this.node.getConnectedPeers().includes(serverId)) {
      this.node.connectToPeer(serverId);
      const until = Date.now() + waitMs;
      while (!this.node.getConnectedPeers().includes(serverId) && Date.now() < until && !this.closed) await new Promise((r) => setTimeout(r, 100));
      if (!this.node.getConnectedPeers().includes(serverId)) return null;
    }
    const at = Date.now();
    const sig = await sign(statsText(serverId, at)).catch(() => null);
    if (!sig) return null;
    const key = `${serverId}:${room}`;
    this.following.set(key, onNow);
    const answer = await this.ask(serverId, { pp: PP, t: 'roomfollow', req: newReq(), room, at, sig, ...(pass ? { by: pass.by, until: pass.until, gsig: pass.gsig } : {}) });
    if (answer?.t !== 'roomfollowed' || !answer.ok) { if (this.following.get(key) === onNow) this.following.delete(key); return null; }
    if (onEnd) this.followEnds.set(key, onEnd);
    return () => {
      if (this.following.get(key) !== onNow) return;
      this.following.delete(key);
      this.followEnds.delete(key);
      this.send(serverId, { pp: PP, t: 'roomfollow', req: newReq(), room, stop: true });
    };
  }

  /**
   * The owner takes `member`'s pass back at a server (restore: gives it back); `sign` signs as the owner.
   * Resolves true once the server has it, false if it refused or could not be reached.
   */
  async revokePass(serverId: string, member: string, sign: (text: string) => Promise<string>, restore = false, waitMs = 6_000): Promise<boolean> {
    if (!this.node.getConnectedPeers().includes(serverId)) {
      this.node.connectToPeer(serverId);
      const until = Date.now() + waitMs;
      while (!this.node.getConnectedPeers().includes(serverId) && Date.now() < until && !this.closed) await new Promise((r) => setTimeout(r, 100));
      if (!this.node.getConnectedPeers().includes(serverId)) return false;
    }
    const at = Date.now();
    const sig = await sign(revokeText(serverId, member, at, restore)).catch(() => null);
    if (!sig) return false;
    const answer = await this.ask(serverId, { pp: PP, t: 'revoke', req: newReq(), member, at, sig, ...(restore ? { restore: true } : {}) });
    return answer?.t === 'revoked' && answer.ok === true;
  }

  /** Links to a server if it is not linked yet, waiting up to `waitMs`; whether it is linked. */
  private async linkTo(serverId: string, waitMs: number): Promise<boolean> {
    if (this.node.getConnectedPeers().includes(serverId)) return true;
    this.node.connectToPeer(serverId);
    const until = Date.now() + waitMs;
    while (!this.node.getConnectedPeers().includes(serverId) && Date.now() < until && !this.closed) await new Promise((r) => setTimeout(r, 100));
    return this.node.getConnectedPeers().includes(serverId);
  }

  /** Every record one server holds for a room (links to it first if needed); null if it cannot be reached. */
  async listAt(serverId: string, room: string, waitMs = 6_000): Promise<Omit<ServerRecord, 'wh'>[] | null> {
    if (!validRoom(room) || !(await this.linkTo(serverId, waitMs))) return null;
    const req = newReq();
    this.listings.set(req, []);
    const answer = await this.ask(serverId, { pp: PP, t: 'list', req, room });
    return answer?.t === 'listed' ? answer.recs.filter((r) => r.room === room) : null;
  }

  /**
   * The owner clears records (by slot) of a room off one of its servers; `sign` signs as the owner. The
   * server moves them aside and takes no copy of them as old or older again, and tells the peers watching
   * the room. Resolves with how many it moved, or null if it refused or could not be reached.
   */
  /**
   * Clears records off one server, signed by `sign`: as its owner (the default), or as an owned room's owner
   * (options.by, their key). options.erase: the server deletes them outright instead of setting them aside.
   * options.hybrid: the signer's post-quantum public key, and a hybrid signature by the whole pair (§9.4); a server
   * in `required` clears nothing of a person with a list without it.
   */
  async clearAt(serverId: string, room: string, slots: string[], sign: (text: string) => Promise<string>, waitMs = 6_000, options: { erase?: boolean; by?: string; hybrid?: { qpub: string; sign: (text: string) => Promise<string> } } = {}): Promise<number | null> {
    const all = [...new Set(slots)];
    if (!validRoom(room) || !validSlots(all, Infinity) || !(await this.linkTo(serverId, waitMs))) return null;
    let moved = 0;
    for (let i = 0; i < all.length; i += CLEAR_MAX_SLOTS) {
      const part = all.slice(i, i + CLEAR_MAX_SLOTS);
      const at = Date.now();
      const text = clearText(serverId, room, part, at, !!options.erase);
      const sig = await sign(text).catch(() => null);
      const qsig = options.hybrid ? await options.hybrid.sign(text).catch(() => null) : undefined;
      if (!sig || qsig === null) return null;
      const answer = await this.ask(serverId, {
        pp: PP, t: 'clear', req: newReq(), room, slots: part, at, sig,
        ...(options.erase ? { erase: true } : {}), ...(options.by ? { by: options.by } : {}),
        ...(options.hybrid && qsig ? { qpub: options.hybrid.qpub, qsig } : {}),
      });
      if (answer?.t !== 'clearr' || !answer.ok) return null;
      moved += answer.moved ?? 0;
    }
    return moved;
  }

  /** Writes a record to the servers closest to its room (linking to them if needed): what each answered. */
  async putEach(rec: Omit<ServerRecord, 'wh'>, write: string): Promise<{ ok: boolean; why?: string }[]> {
    const acks = await soonAfter((await this.serversForBlob(rec.room)).map((id) => this.ask(id, { pp: PP, t: 'put', req: newReq(), rec, write })), (a) => a?.t === 'ack');
    return acks.map((a) => (a?.t === 'ack' ? { ok: a.ok, ...(a.why ? { why: a.why } : {}) } : { ok: false }));
  }

  /**
   * A record as each server closest to its room has it (linking to them if needed; the room need not be
   * kept): how many there are to ask, and the answers of those that gave one (null: it has none).
   */
  async getEach(room: string, slot: string): Promise<{ asked: number; answers: (Omit<ServerRecord, 'wh'> | null)[] }> {
    const linked = await this.serversForBlob(room);
    const asked = closestIds(room, await this.knownServers(), this.hashed).length;
    const got = await soonAfter(linked.map((id) => this.ask(id, { pp: PP, t: 'get', req: newReq(), room, slot })), (a) => a?.t === 'got' && !!a.rec);
    const answers: (Omit<ServerRecord, 'wh'> | null)[] = [];
    for (const a of got) if (a?.t === 'got') answers.push(a.rec && validRecord(a.rec) && a.rec.room === room && a.rec.slot === slot ? a.rec : null);
    return { asked, answers };
  }

  /** Writes a record to the room's servers; resolves with how many took it. */
  async put(rec: Omit<ServerRecord, 'wh'>, write: string): Promise<number> {
    return (await this.putAnswers(rec, write)).took;
  }

  /** put, and whether a server refused it for want of its writer's list (§20.12): worth sending again once that is there. */
  async putAnswers(rec: Omit<ServerRecord, 'wh'>, write: string): Promise<{ took: number; unlisted: boolean }> {
    const servers = this.serversFor(rec.room);
    const acks = await Promise.all(servers.map((id) => this.ask(id, { pp: PP, t: 'put', req: newReq(), rec, write })));
    return {
      took: acks.filter((a) => a?.t === 'ack' && a.ok).length,
      unlisted: acks.some((a) => a?.t === 'ack' && !a.ok && (a.why === 'later' || a.why === 'not-proven')),
    };
  }

  /** The newest copy of a record the room's servers hold, or null. */
  async get(room: string, slot: string): Promise<Omit<ServerRecord, 'wh'> | null> {
    const answers = await Promise.all(this.serversFor(room).map((id) => this.ask(id, { pp: PP, t: 'get', req: newReq(), room, slot })));
    let best: Omit<ServerRecord, 'wh'> | null = null;
    for (const a of answers) if (a?.t === 'got' && a.rec && validRecord(a.rec) && a.rec.slot === slot && (!best || a.rec.at > best.at)) best = a.rec;
    return best;
  }

  /** The servers closest to a blob's address, linked (waits up to `waitMs` for new links). */
  private async serversForBlob(address: string, waitMs = 4_000): Promise<string[]> {
    const closest = closestIds(address, await this.knownServers(), this.hashed);
    const linked = () => closest.filter((id) => this.node.getConnectedPeers().includes(id));
    for (const id of closest) if (!this.node.getConnectedPeers().includes(id)) this.node.connectToPeer(id);
    const until = Date.now() + waitMs;
    while (!linked().length && closest.length && Date.now() < until) await new Promise((r) => setTimeout(r, 100));
    return linked();
  }

  /** Whether any server is known in the scope (linked or not). */
  async hasServers(): Promise<boolean> {
    return (await this.knownServers()).length > 0;
  }

  /**
   * Keeps content on the servers closest to it; resolves with how many took it. It resolves once one has
   * taken it and the others have had a moment more (the servers pass it on among themselves), not after
   * the slowest: a server whose answer was lost held each piece of a picture up to 20 s.
   */
  async putBlob(bytes: Uint8Array, options: { lease?: boolean } = {}): Promise<number> {
    if (bytes.length > MAX_BLOB_BYTES) throw new Error(`a blob is at most ${MAX_BLOB_BYTES} bytes`);
    const { address, sealed } = await sealBlob(bytes);
    // Kept here too: this page has it at once, and gives it to neighbours that ask (see swarm).
    void this.cache.put(address, sealed).catch(() => {});
    const servers = await this.serversForBlob(address);
    if (!servers.length) return 0;
    return new Promise((resolve) => {
      let took = 0, open = servers.length, done = false;
      let grace: ReturnType<typeof setTimeout> | null = null;
      const finish = () => { if (!done) { done = true; if (grace) clearTimeout(grace); resolve(took); } };
      for (const id of servers) {
        void this.putOn(id, address, sealed, options.lease === true).then((ok) => {
          if (ok) { took++; grace ??= setTimeout(finish, PUT_GRACE_MS); }
          if (--open === 0) finish();
        });
      }
    });
  }

  /**
   * Room pages-store pages still in use (by their content hash, as getBlob takes them): each of their servers
   * starts their time again. Pages put without a lease aren't affected.
   */
  async renewBlobs(hashes: string[]): Promise<void> {
    const byServer = new Map<string, string[]>();
    for (const h of hashes) {
      if (!validId(h)) continue;
      const address = await blobAddress(h);
      for (const id of await this.serversForBlob(address, 0)) { let l = byServer.get(id); if (!l) byServer.set(id, l = []); l.push(address); }
    }
    for (const [id, addrs] of byServer) for (let i = 0; i < addrs.length; i += 2000) this.send(id, { pp: PP, t: 'renew', addrs: addrs.slice(i, i + 2000) });
  }

  /** One server takes a blob: asked again when its answer does not come (a frame lost on the way). */
  private async putOn(id: string, address: string, sealed: Uint8Array, lease = false): Promise<boolean> {
    for (let attempt = 0; attempt < BLOB_TRIES && !this.closed; attempt++) {
      if (!this.node.getConnectedPeers().includes(id)) return false;
      const req = newReq();
      // A server that has sent us bytes reads them too: the blob as bytes (no base64).
      const a = this.readsBytes.has(id)
        ? await this.ask(id, { pp: PP, t: 'bput', req, addr: address, ...(lease ? { lease: 1 as const } : {}) }, BLOB_PUT_MS, sealed)
        : await this.ask(id, { pp: PP, t: 'bput', req, addr: address, d: toB64(sealed), ...(lease ? { lease: 1 as const } : {}) }, BLOB_PUT_MS);
      if (a) { this.answered(id); return a.t === 'back' && a.ok; }
    }
    this.unanswered(id);
    return false;
  }

  /** Servers that answered this page's recent blob reads, newest first. */
  private readonly blobHolders: string[] = [];
  private heldBy(id: string): void {
    const at = this.blobHolders.indexOf(id);
    if (at !== 0) { if (at > 0) this.blobHolders.splice(at, 1); this.blobHolders.unshift(id); this.blobHolders.length = Math.min(this.blobHolders.length, 4); }
  }

  /** Blob asks in a row that a linked server did not answer at all, by server. */
  private readonly silent = new Map<string, number>();
  private answered(id: string): void { this.silent.delete(id); }
  /**
   * A linked server that answers no blob ask, twice over, has a link that only looks alive (after a
   * computer slept, say): it is dropped, so the link is made again (refresh) instead of every piece
   * waiting it out.
   */
  private unanswered(id: string): void {
    const n = (this.silent.get(id) ?? 0) + 1;
    this.silent.set(id, n);
    if (n < 2 || !this.node.getConnectedPeers().includes(id)) return;
    this.silent.delete(id);
    try { (this.node as unknown as { mesh?: { disconnectFromPeer?: (id: string, reason: string) => void } }).mesh?.disconnectFromPeer?.(id, 'storage_unanswered'); } catch { /* gone already */ }
  }

  /** A blob from one server (linking to it first, a while at most); the sealed bytes, or null. */
  private async blobFrom(id: string, address: string, stop: { done: boolean }): Promise<Uint8Array | null> {
    const linked = () => this.node.getConnectedPeers().includes(id);
    if (!linked()) {
      this.node.connectToPeer(id);
      // A server not linked yet is asked the moment it is, not after the others.
      for (const until = Date.now() + 6_000; !linked() && Date.now() < until && !stop.done;) await new Promise((r) => setTimeout(r, 100));
    }
    for (let attempt = 0; attempt < BLOB_TRIES && !stop.done && linked(); attempt++) {
      // bin: we read bytes; a server that does answers with them, one that doesn't with base64 ('d').
      const a = await this.ask(id, { pp: PP, t: 'bget', req: newReq(), addr: address, bin: 1 }, BLOB_GET_MS);
      if (!a) continue;
      this.answered(id);
      return a.t !== 'bgot' ? null : a.bytes instanceof Uint8Array ? a.bytes : typeof a.d === 'string' ? fromB64(a.d) : null;
    }
    if (!stop.done && linked()) this.unanswered(id);
    return null;
  }

  /**
   * Content by its SHA-256, checked; null if nobody has it. From this page's own copy first, else asked
   * of the neighbours (pages that have had it: see swarm) and of the servers at once, the first that has
   * it wins. Then kept here, for this page and for neighbours that ask.
   */
  async getBlob(hash: string): Promise<Uint8Array | null> {
    const address = await blobAddress(hash);
    const kept = await this.cache.get(address).catch(() => null);
    if (kept) {
      const bytes = await openBlob(hash, kept);
      if (bytes) return bytes;
    }
    const stop = { done: false };
    const open = (from: string | null) => async (sealed: Uint8Array | null): Promise<Uint8Array | null> => {
      const bytes = sealed ? await openBlob(hash, sealed) : null;
      if (bytes) { if (from) this.heldBy(from); void this.cache.put(address, sealed!).catch(() => {}); }
      return bytes;
    };
    const fromPeers = this.swarmPeers().map((peer) => () => this.askPeer(peer, address).then(open(null)));
    const fromServers = async (): Promise<Uint8Array | null> => {
      // A page just opened may not know the servers yet: give it a moment to hear of them.
      for (const until = Date.now() + 4_000; !(await this.knownServers()).length && Date.now() < until && !stop.done;) {
        await new Promise((r) => setTimeout(r, 200));
      }
      const linkedNow = new Set(this.node.getConnectedPeers());
      const known = await this.knownServers();
      // The servers that had this page's last blobs (a file's pieces are kept together) and the closest
      // ones; if none of those has it, every other known server (this page may know other servers than
      // the writer did, or they have not been given it yet).
      const first = [...new Set([...this.blobHolders.filter((id) => linkedNow.has(id)), ...closestIds(address, known, this.hashed)])];
      const found = await race(first.map((id) => () => this.blobFrom(id, address, stop).then(open(id))), stop);
      if (found || stop.done) return found;
      const rest = (await this.knownServers()).filter((id) => !first.includes(id));
      return race(rest.map((id) => () => this.blobFrom(id, address, stop).then(open(id))), stop);
    };
    return race([...fromPeers, fromServers], stop);
  }

  // ---------- the swarm: pages that have had a blob give it to their neighbours

  private swarmHost: SwarmHost | null = null;
  /** Where this page keeps the blobs it has had (sealed, as the servers keep them). */
  cache: BlobCache = defaultBlobCache();

  /**
   * Share blobs with the neighbours on the app's own mesh (`host`: the app's node): this page answers
   * their asks for blobs it has had, and asks them as it asks the servers. A blob is sealed by its hash
   * and checked against it on arrival, so a neighbour can neither read one it was not given the hash of
   * nor pass off anything else.
   */
  swarm(host: SwarmHost): void {
    this.swarmHost = host;
    host.onMessage((from, data) => void this.onSwarm(from, data));
    host.onPeerGone((peerId) => this.failPending(peerId));
  }

  /** The neighbours to ask, a few at most. */
  private swarmPeers(): string[] {
    return (this.swarmHost?.getConnectedPeers() ?? []).slice(0, SWARM_PEERS);
  }

  private askPeer(peer: string, address: string): Promise<Uint8Array | null> {
    const host = this.swarmHost;
    if (!host) return Promise.resolve(null);
    const req = newReq();
    return new Promise<Msg | null>((resolve) => {
      const timer = setTimeout(() => { this.pending.delete(req); resolve(null); }, SWARM_ASK_MS);
      this.pending.set(req, { resolve, timer, from: `swarm:${peer}` });
      if (!host.sendDirect(peer, { __ppType: BLOB_SWARM_TYPE, t: 'sget', req, addr: address, bin: 1 })) {
        clearTimeout(timer); this.pending.delete(req); resolve(null);
      }
    }).then((a) => (a?.t !== 'bgot' ? null : a.bytes instanceof Uint8Array ? a.bytes : typeof a.d === 'string' ? fromB64(a.d) : null));
  }

  private async onSwarm(from: string, data: Record<string, unknown>): Promise<void> {
    const host = this.swarmHost;
    if (!host || typeof data.req !== 'string' || data.req.length > 64) return;
    if (data.t === 'sget') {
      // Only to a neighbour linked now (never routed on through others).
      if (!validId(data.addr) || !host.getConnectedPeers().includes(from)) return;
      const sealed = await this.cache.get(data.addr).catch(() => null);
      const meta = { __ppType: BLOB_SWARM_TYPE, t: 'shave', req: data.req };
      if (sealed && data.bin && await sendBytesSoon(host as unknown as PeerPigeonNode, from, meta, sealed)) return;
      try { host.sendDirect(from, { ...meta, d: sealed ? toB64(sealed) : null }); } catch { /* gone */ }
      return;
    }
    if (data.t === 'shave') {
      const p = this.pending.get(data.req);
      if (!p || p.from !== `swarm:${from}`) return;
      clearTimeout(p.timer);
      this.pending.delete(data.req);
      p.resolve({ pp: PP, t: 'bgot', req: data.req, ...(data.bytes instanceof Uint8Array ? { bytes: data.bytes } : { d: typeof data.d === 'string' ? data.d : null }) });
    }
  }

  /**
   * What the room's servers took after the times given (by server: their own clocks, as an earlier answer
   * gave them), of one space (`tag`), the newest copy of each; and each server's time now. A server not in
   * `since`, or one from before `since` existed, answers with everything it holds.
   */
  async listSince(room: string, tag: string | undefined, since: Record<string, number>): Promise<{ recs: Omit<ServerRecord, 'wh'>[]; now: Record<string, number> }> {
    const ids = this.serversFor(room);
    const answers = await Promise.all(ids.map((id) => {
      const req = newReq();
      this.listings.set(req, []);
      return this.ask(id, { pp: PP, t: 'list', req, room, ...(tag ? { tag } : {}), ...(typeof since[id] === 'number' ? { since: since[id] } : {}) });
    }));
    const best = new Map<string, Omit<ServerRecord, 'wh'>>();
    const now: Record<string, number> = {};
    answers.forEach((a, i) => {
      if (a?.t !== 'listed') return;
      if (typeof a.now === 'number') now[ids[i]] = a.now;
      for (const r of a.recs) if (r.room === room && (!tag || r.tag === tag) && (best.get(r.slot)?.at ?? -1) < r.at) best.set(r.slot, r);
    });
    return { recs: [...best.values()], now };
  }

  /** Every record the room's servers hold (of one space, with `tag`), the newest copy of each. */
  async list(room: string, tag?: string): Promise<Omit<ServerRecord, 'wh'>[]> {
    const answers = await Promise.all(this.serversFor(room).map((id) => {
      const req = newReq();
      this.listings.set(req, []);
      return this.ask(id, { pp: PP, t: 'list', req, room, ...(tag ? { tag } : {}) });
    }));
    const best = new Map<string, Omit<ServerRecord, 'wh'>>();
    for (const a of answers) {
      if (a?.t !== 'listed') continue;
      for (const r of a.recs) if (r.room === room && (!tag || r.tag === tag) && (best.get(r.slot)?.at ?? -1) < r.at) best.set(r.slot, r);
    }
    return [...best.values()];
  }
}

// ---------------------------------------------------------------------------
// The server side.
// ---------------------------------------------------------------------------

/** Where a server keeps records: memory by default, a disk or a database in a real server. */
export interface ServerRecordStore {
  get(room: string, slot: string): Promise<ServerRecord | null>;
  /** May reject (full, as putBlob): the record is answered not ok, why "full". */
  put(rec: ServerRecord): Promise<void>;
  list(room: string, tag?: string): Promise<ServerRecord[]>;
  rooms(): Promise<string[]>;
  /** Sealed blobs by address (a store without them keeps records only). */
  getBlob?(address: string): Promise<Uint8Array | null>;
  /** May reject (a server keeping no more than it was set to, and full): the put is answered not ok. */
  putBlob?(address: string, sealed: Uint8Array): Promise<void>;
  blobs?(): Promise<string[]>;
  /** Which of these blobs are here, without reading them (§17.2). A store without it is asked for its whole list. */
  hasBlobs?(addresses: string[]): Promise<boolean[]>;
  blobUsage?(): Promise<{ count: number; bytes: number }>;
  /**
   * Blobs that expire (a room pages store's pages): `at` is when each was put or last renewed. A blob put once
   * without a lease is kept for good (another use of the same bytes). A store without these keeps every
   * blob for good.
   */
  leaseBlob?(address: string, at: number): Promise<void>;
  keepBlob?(address: string): Promise<void>;
  /** Whether a blob expires, and when it was last renewed (null: kept for good, or not here). */
  blobLease?(address: string): Promise<number | null>;
  /** The expiring blobs not renewed since `before`, taken out of the store. */
  dropExpiredBlobs?(before: number): Promise<string[]>;
  /**
   * Clearing (asked by the server's owner): takes these slots' records out (a real server moves them aside
   * rather than deleting them), keeps that they were cleared at `at`, and resolves with how many it had.
   * A store without it can't be cleared.
   */
  remove?(room: string, slots: string[], at: number, options?: { erase?: boolean }): Promise<number>;
  /** When a slot was last cleared (0: never); a record as old or older is not taken again. */
  clearedAt?(room: string, slot: string): Promise<number>;
}

export class MemoryServerRecordStore implements ServerRecordStore {
  private readonly byRoom = new Map<string, Map<string, ServerRecord>>();
  async get(room: string, slot: string) { return this.byRoom.get(room)?.get(slot) ?? null; }
  async put(rec: ServerRecord) {
    let m = this.byRoom.get(rec.room);
    if (!m) this.byRoom.set(rec.room, (m = new Map()));
    m.set(rec.slot, rec);
  }
  async list(room: string, tag?: string) { return [...(this.byRoom.get(room)?.values() ?? [])].filter((r) => !tag || r.tag === tag); }
  async rooms() { return [...this.byRoom.keys()]; }
  private readonly blobMap = new Map<string, Uint8Array>();
  async getBlob(address: string) { return this.blobMap.get(address) ?? null; }
  async putBlob(address: string, sealed: Uint8Array) { this.blobMap.set(address, sealed); }
  async blobs() { return [...this.blobMap.keys()]; }
  async hasBlobs(addresses: string[]) { return addresses.map((a) => this.blobMap.has(a)); }
  async blobUsage() { let bytes = 0; for (const b of this.blobMap.values()) bytes += b.length; return { count: this.blobMap.size, bytes }; }
  private readonly leases = new Map<string, number>();
  async leaseBlob(address: string, at: number) { this.leases.set(address, at); }
  async keepBlob(address: string) { this.leases.delete(address); }
  async blobLease(address: string) { return this.blobMap.has(address) ? (this.leases.get(address) ?? null) : null; }
  async dropExpiredBlobs(before: number) {
    const out: string[] = [];
    for (const [a, at] of this.leases) if (at < before) { this.leases.delete(a); this.blobMap.delete(a); out.push(a); }
    return out;
  }
  private readonly clearedMap = new Map<string, number>();
  async remove(room: string, slots: string[], at: number, _options?: { erase?: boolean }) {
    let moved = 0;
    for (const slot of slots) {
      if (this.byRoom.get(room)?.delete(slot)) moved++;
      this.clearedMap.set(`${room}:${slot}`, Math.max(at, this.clearedMap.get(`${room}:${slot}`) ?? 0));
    }
    if (this.byRoom.get(room)?.size === 0) this.byRoom.delete(room);
    return moved;
  }
  async clearedAt(room: string, slot: string) { return this.clearedMap.get(`${room}:${slot}`) ?? 0; }
}

/**
 * What a server's owner signs to ask it for its stats: the server's peer id and the time, so the ask is
 * good for that server only, for five minutes. Signed with the owner's P-256 key (an unsea signature).
 */
/**
 * Who someone is in a room, for counting them once from visit to visit (their peer id is new each time):
 * a hash of the room and their key, so a server cannot tell them in one room from another, nor who they are.
 */
export const visitorOf = (room: string, key: string): Promise<string> => sha256Hex(`peerpigeon:visitor:v1:${room}:${key}`);

export const statsText = (serverId: string, at: number): string => `pp-ss-stats-v1:${serverId}:${at}`;
const STATS_SKEW_MS = 5 * 60_000;

/**
 * A pass a server's owner gives someone on their team (console.peerpigeon.io): `member` may ask for the
 * stats as the owner may; `until` is 0 for a pass that holds until the owner takes it back, else a time
 * (ms). Signed by the owner; the member signs each ask itself.
 */
export const grantText = (owner: string, member: string, until: number): string => JSON.stringify(['pp-console-grant', 1, owner, member, until]);

/** What the owner signs to take a pass back from `member` at this server (restore: to give it back). */
export const revokeText = (serverId: string, member: string, at: number, restore: boolean): string => JSON.stringify(['pp-ss-revoke', 1, serverId, member, at, restore]);

/** How long a server waits before it asks again for a list a record named (§20.11). */
const LEARN_MS = 4_000;

/** The most slots one clear names (a client clears more in turns). */
export const CLEAR_MAX_SLOTS = 200;

/**
 * What the owner signs to clear records off this server: the server, the room, the slots (sorted) and
 * the time. The same signature goes with the notice to the room's watchers, who check it against the key
 * they trust to clear (Storage's clearers).
 */
export const clearText = (serverId: string, room: string, slots: string[], at: number, erase = false): string =>
  erase
    ? JSON.stringify(['pp-ss-clear', 2, serverId, room, [...slots].sort(), at, 'erase'])
    : JSON.stringify(['pp-ss-clear', 1, serverId, room, [...slots].sort(), at]);

/** A member's pass, sent with an ask. */
export interface StatsPass { by: string; until: number; gsig: string }

export interface StorageServerOptions {
  /**
   * How many days a room pages store's page is kept after it was last put or renewed (7 by default). Readers and
   * folders renew the pages of the pages stores they use; a room whose pages store went is read from its records, and
   * its next fold makes a new pages store. Other blobs (files, media) are kept for good.
   */
  pageDays?: number;
  /**
   * 'required': what a person with a list (§20) writes, clears or erases is taken only when that list, or its
   * post-quantum key, says so (spec §9.4, §20.8, §20.11). Readers can still be in 'transition' (§20.12), but every app
   * that writes must give storage the whole key pair. 'transition' (the default): nothing is refused for it, so apps
   * can go back to an earlier version and still write over their records.
   */
  proofs?: 'transition' | 'required';
  /**
   * Where the server keeps whose list is whose (§20.11): a person's P-256 key, and the first list seen of it. Must
   * outlast a restart (PigeonFS: lists.json in its folder). In memory when not given, learned again from its records.
   */
  lists?: { get(pub: string): string | null | undefined | Promise<string | null | undefined>; set(pub: string, list: string): void | Promise<void> };
  /**
   * The signing key of the account that runs this server (a PigeonIdP account's `pub`), or a function
   * giving it. Anyone can ask a server who its owner is; only the owner gets its stats.
   */
  owner?: string | null | (() => string | null);
  /**
   * Where the server keeps the keys whose passes its owner took back. Kept in memory when not given; a
   * server that restarts should keep them (PigeonFS: revoked.json in its folder).
   */
  revoked?: { has(member: string): boolean | Promise<boolean>; set(member: string, revoked: boolean): void | Promise<void> };
  /**
   * Where the server keeps its rooms' history: how many peers were in each room, a minute at a time (see
   * RoomStats). In memory when not given; PigeonFS keeps it in its folder.
   */
  roomStats?: RoomStatsStore;
  /**
   * What the server tells its owner about the machine it runs on (storage spec §10.4), with its stats and only
   * to an ask §10.1 allows: PigeonFS gives the relay on its machine, so a relay that only its own network can
   * reach still shows in the Console. Small and JSON; a throw or a non-object sends nothing.
   */
  machine?: () => Record<string, unknown> | null | Promise<Record<string, unknown> | null>;
}

/** A room's newest point in each step (see RoomStats.current), as a following page gets it. */
export interface RoomNow { minute: RoomStatsPoint | null; five: RoomStatsPoint | null; hour: RoomStatsPoint | null; day: RoomStatsPoint | null }

export interface StorageServerStats {
  rooms: number;
  records: number;
  blobs: number;
  blobBytes: number;
  servers: number;
  clients: number;
}

/**
 * A storage server: keeps the records of the rooms it is among the closest
 * servers for, answers the peers linked to it, tells the peers watching a room
 * what changed in it, and hands each room's records to whichever servers are
 * closest to it as servers come and go.
 */
export class StorageServer {
  private readonly hashed = new Map<string, string>();
  /** For each room: the peers watching it, who each is (its visitor id, else the peer id), and its role. */
  private readonly watchers = new Map<string, Map<string, { who: string; role: string | null }>>();
  /** §19.1: for each room, the servers closest to it that are owed its records, or have them. */
  private readonly placed = new Map<string, Set<string>>();
  /**
   * §19.1: for each server, the records it is still owed: by room, 'all' of them or each slot with the time
   * (`at`) of the record owed. Taken out only once that server has them.
   */
  private readonly owed = new Map<string, Map<string, 'all' | Map<string, number>>>();
  /** §19.4: the servers being handed what they are owed right now. */
  private readonly handing = new Set<string>();
  /** §19.2: servers that said they are full, and until when they are left alone. */
  private readonly fullUntil = new Map<string, number>();
  /** For each blob: the servers last given it. */
  private readonly placedBlobs = new Map<string, string[]>();
  private selfHash = '';
  private timer: ReturnType<typeof setInterval> | null = null;
  private onChange: ((rec: ServerRecord) => void) | null = null;

  private readonly startedAt = Date.now();
  private readonly revoked: NonNullable<StorageServerOptions['revoked']>;
  private readonly history: RoomStats;
  /** The peers following this server's own numbers, and whose pass each came with (null: the owner's). */
  private readonly statsFollowers = new Map<string, string | null>();
  private statsTimer: ReturnType<typeof setInterval> | null = null;
  private statsSent = '';
  /** For each room: the peers following its history, and whose pass each came with (null: the owner's). */
  private readonly followers = new Map<string, Map<string, string | null>>();
  private sampler: ReturnType<typeof setInterval> | null = null;
  private sweeper: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly node: PeerPigeonNode,
    private readonly store: ServerRecordStore = new MemoryServerRecordStore(),
    private readonly options: StorageServerOptions = {},
  ) {
    const kept = new Set<string>();
    this.required = options.proofs === 'required';
    this.history = new RoomStats(options.roomStats);
    const whose = new Map<string, string>();
    this.lists = options.lists ?? { get: (pub) => whose.get(pub), set: (pub, list) => { whose.set(pub, list); } };
    this.revoked = options.revoked ?? { has: (m) => kept.has(m), set: (m, r) => { if (r) kept.add(m); else kept.delete(m); } };
    node.on('message', (m) => { if (m.kind === 'direct' && m.fromPeerId) void this.onMessage(m.fromPeerId, m.data).catch(() => {}); });
    node.on('peerConnected', () => void this.rebalance());
    node.on('peerDisconnected', (peerId) => {
      for (const [room, w] of this.watchers) if (w.delete(peerId)) void this.sampleRoom(room);
      for (const f of this.followers.values()) f.delete(peerId);
      this.statsFollowers.delete(peerId);
      void this.rebalance();
    });
    (node as { mesh?: { on?: (e: string, cb: () => void) => void } }).mesh?.on?.('peer:discovered', () => void this.rebalance());
  }

  /** Called with each record this server takes (a write, or one handed to it). */
  onRecord(listener: (rec: ServerRecord) => void): void { this.onChange = listener; }

  async start(): Promise<void> {
    // Before it answers anyone: a strict server must know whose list is whose first.
    await this.learnLists();
    await this.node.start();
    this.timer = setInterval(() => void this.rebalance(), 10_000);
    (this.timer as { unref?: () => void }).unref?.();
    this.sampler = setInterval(() => void this.sampleRooms(), MINUTE_MS);
    (this.sampler as { unref?: () => void }).unref?.();
    let hours = 0;
    // Lists are renewed once a day (§20.5): pages last pageDays, 7 by default.
    this.sweeper = setInterval(() => void (hours++ % 24 ? Promise.resolve(0) : this.renewLists().catch(() => 0)).then(() => this.dropOldPages()), 60 * MINUTE_MS);
    (this.sweeper as { unref?: () => void }).unref?.();
  }

  /** Room pages-store pages nobody renewed for pageDays: dropped. Resolves with how many. */
  async dropOldPages(now = Date.now()): Promise<number> {
    if (!this.store.dropExpiredBlobs) return 0;
    const days = Number(this.options.pageDays ?? 7);
    if (!(days > 0)) return 0;
    const gone = await this.store.dropExpiredBlobs(now - days * 24 * 60 * MINUTE_MS).catch(() => [] as string[]);
    for (const a of gone) this.placedBlobs.delete(a);
    return gone.length;
  }

  /** The server's numbers to those following them, when they changed. */
  private async sendStats(): Promise<void> {
    if (!this.statsFollowers.size) {
      if (this.statsTimer) clearInterval(this.statsTimer);
      this.statsTimer = null;
      this.statsSent = '';
      return;
    }
    const stats = await this.stats();
    const text = JSON.stringify(stats);
    if (text === this.statsSent) return;
    this.statsSent = text;
    const linked = new Set(this.node.getConnectedPeers());
    for (const peer of this.statsFollowers.keys()) if (linked.has(peer)) this.send(peer, { pp: PP, t: 'statsnow', stats });
  }

  /** Once a minute: how many are in each room watched here (people, and peers with a role). */
  async sampleRooms(now = Date.now()): Promise<void> {
    for (const room of this.watchers.keys()) await this.sampleRoom(room, now);
  }

  /**
   * One room's count now (the minute's, replaced as it changes), sent at once to the pages following it.
   * Taken each minute, and also the moment someone starts or stops watching the room, so a page sees a
   * peer come and go within seconds, not at the next minute.
   */
  async sampleRoom(room: string, now = Date.now()): Promise<void> {
    const peers = this.watchers.get(room);
    if (!peers) return;
    const linked = new Set(this.node.getConnectedPeers());
    const people: string[] = [];
    let roles = 0;
    for (const [peer, { who, role: told }] of peers) {
      if (!linked.has(peer)) continue;
      const role = told ?? this.node.getPeerRole(peer);
      if (role && role !== 'client') roles++; else people.push(who);
    }
    await this.history.sample(room, people, roles, now).catch(() => {});
    const following = this.followers.get(room);
    if (following?.size) {
      const c = await this.history.current(room, now);
      const one = (p: RoomStatsPoint | null) => (p ? packPoints([p])[0] : undefined);
      const msg: Msg = { pp: PP, t: 'roomnow', room, minute: one(c.minute), five: one(c.five), hour: one(c.hour), day: one(c.day) };
      for (const peer of following.keys()) if (linked.has(peer)) this.send(peer, msg);
    }
  }

  async close(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    if (this.sampler) clearInterval(this.sampler);
    if (this.sweeper) clearInterval(this.sweeper);
    if (this.statsTimer) clearInterval(this.statsTimer);
    await this.node.destroy().catch(() => {});
  }

  async stats(): Promise<StorageServerStats> {
    const rooms = await this.store.rooms();
    let records = 0;
    for (const room of rooms) records += (await this.store.list(room)).length;
    const linked = this.node.getConnectedPeers();
    const servers = linked.filter((id) => this.node.getPeerRole(id) === STORAGE_SERVER_ROLE).length;
    const b = (await this.store.blobUsage?.()) ?? { count: 0, bytes: 0 };
    return { rooms: rooms.length, records, blobs: b.count, blobBytes: b.bytes, servers, clients: linked.length - servers };
  }

  /** What this server tells its owner about the machine it runs on (options.machine; storage spec §10.4), or null. */
  async machine(): Promise<Record<string, unknown> | null> {
    if (!this.options.machine) return null;
    try {
      const m = await this.options.machine();
      return m && typeof m === 'object' && !Array.isArray(m) ? m : null;
    } catch { return null; }
  }

  /** The owner this server was given, or null. */
  owner(): string | null {
    const value = typeof this.options.owner === 'function' ? this.options.owner() : this.options.owner;
    return typeof value === 'string' && value.trim() ? value.trim() : null;
  }

  private async self(): Promise<string> {
    const id = this.node.getClientId() ?? '';
    if (id && !this.hashed.has(id)) this.hashed.set(id, await sha256Hex(id));
    this.selfHash = this.hashed.get(id) ?? '';
    return id;
  }

  /** Every server known in the scope, this one included. */
  private async servers(): Promise<string[]> {
    const ids = new Set<string>();
    const selfId = await this.self();
    if (selfId) ids.add(selfId);
    for (const id of [...this.node.getDiscoveredPeers(), ...this.node.getConnectedPeers()]) {
      if (this.node.getPeerRole(id) === STORAGE_SERVER_ROLE) ids.add(id);
    }
    for (const id of ids) if (!this.hashed.has(id)) this.hashed.set(id, await sha256Hex(id));
    return [...ids];
  }

  /** §15.4: each peer's listing parts not yet in its link, in order, and whether they are being sent. */
  private readonly listingQueues = new Map<string, { parts: Msg[]; running: boolean }>();

  /**
   * §15.4: a listing's parts, put into the link one at a time and only while its send buffer is low, so
   * other answers to that peer (sent at once by send) never wait behind more than about one part.
   */
  private sendListing(peerId: string, parts: Msg[]): void {
    let q = this.listingQueues.get(peerId);
    if (!q) this.listingQueues.set(peerId, (q = { parts: [], running: false }));
    q.parts.push(...parts);
    if (!q.running) void this.pumpListing(peerId, q);
  }

  private async pumpListing(peerId: string, q: { parts: Msg[]; running: boolean }): Promise<void> {
    q.running = true;
    let wait = 10, stalledSince = 0;
    try {
      while (q.parts.length) {
        if (!this.node.getConnectedPeers().includes(peerId)) { q.parts.length = 0; break; }
        const buffered = this.node.sendBuffered?.(peerId) ?? null;
        const room = buffered === null || buffered <= LISTING_LOW_WATER;
        if (room && this.node.sendDirect(peerId, q.parts[0]) !== null) { q.parts.shift(); wait = 10; stalledSince = 0; continue; }
        // The link is full (or refused the part): wait for it to drain, a little longer each time.
        if (!stalledSince) stalledSince = Date.now();
        else if (Date.now() - stalledSince > LISTING_STALL_MS) { q.parts.length = 0; break; }
        await new Promise((r) => setTimeout(r, wait));
        wait = Math.min(200, wait * 2);
      }
    } finally {
      q.running = false;
      if (!q.parts.length) this.listingQueues.delete(peerId);
    }
  }

  private send(peerId: string, msg: Msg): boolean {
    if (this.node.sendDirect(peerId, msg) !== null) return true;
    // Refused now (most often a full send buffer: blobs are large): again shortly, for a while.
    void sendLater(this.node, peerId, msg);
    return true;
  }

  /** Takes a record if it is new or newer, and its write token (or hash) is the slot's. */
  private async take(rec: ServerRecord, handedOver = false): Promise<{ ok: boolean; why?: string }> {
    // Its writer's list first (§20.8): that can ask other servers, and nobody's write to the slot waits for it.
    // Whoever has one known here (§20.11) is held to it, whatever the record names; the others to the one it names.
    const known = this.required && typeof rec.owner === 'string' ? await this.lists.get(rec.owner) ?? null : null;
    if (this.required && (known || rec.wl !== undefined)) {
      const why = await this.unproven(known ? { ...rec, wl: known } : rec);
      if (why) return { ok: false, why };
    }
    // Then one at a time for each slot: what it holds is still so when the record is stored.
    const id = `${rec.room}:${rec.slot}`;
    const turn = (this.taking.get(id) ?? Promise.resolve()).catch(() => {}).then(() => this.takeNow(rec, handedOver, !!known));
    this.taking.set(id, turn);
    if (!known && rec.wl !== undefined) void turn.then((said) => said.ok ? this.learnFrom(rec) : undefined).catch(() => {});
    void turn.catch(() => {}).then(() => { if (this.taking.get(id) === turn) this.taking.delete(id); });
    return turn;
  }
  private readonly taking = new Map<string, Promise<unknown>>();
  private async takeNow(rec: ServerRecord, handedOver: boolean, byKnown: boolean): Promise<{ ok: boolean; why?: string }> {
    const have = await this.store.get(rec.room, rec.slot);
    const asRoot = await this.takeRoot(rec, have, handedOver);
    if (asRoot) return asRoot;
    if (!(await ownerSigned(rec))) return { ok: false, why: 'bad-signature' };
    // An owned room takes only its owner's records (signed: checked just above).
    if (rec.room.startsWith('o') && (typeof rec.owner !== 'string' || (await ownedRoomOf(rec.owner)) !== rec.room)) return { ok: false, why: 'not-owner' };
    if (this.required && !byKnown && have?.wl !== undefined && have.wl !== rec.wl) return { ok: false, why: 'not-proven' };
    if (have) {
      if (have.wh !== rec.wh) return { ok: false, why: 'not-yours' };
      // A user record's owner is whoever wrote it first; only that key replaces it.
      if (have.owner !== undefined && have.owner !== rec.owner) return { ok: false, why: 'not-owner' };
      if (have.once) return { ok: have.at === rec.at, ...(have.at === rec.at ? {} : { why: 'frozen' }) };
      if (have.at >= rec.at) return { ok: true }; // as new already: nothing to do
    }
    // Cleared by the owner: a copy as old or older (a peer, or a server, that still had it) is not taken
    // again. Answered ok, so the one sending it does not keep trying.
    if (this.store.clearedAt && rec.at <= await this.store.clearedAt(rec.room, rec.slot)) return { ok: true, why: 'cleared' };
    rec.seen = Date.now();
    // A store can refuse (a server that keeps no more than its owner set, and is full): said so, not thrown.
    try { await this.store.put(rec); } catch { return { ok: false, why: 'full' }; }
    this.onChange?.(rec);
    return { ok: true };
  }

  /**
   * A list's root (§20.4): it proves itself, so it is taken on that alone, over anything in its slot that is not
   * one. null: neither this record nor the one in its slot is a root.
   */
  private async takeRoot(rec: ServerRecord, have: ServerRecord | null, handedOver: boolean): Promise<{ ok: boolean; why?: string } | null> {
    const tag = await wroteTag();
    if (rec.tag !== tag && have?.tag !== tag) return null;
    const root = await wroteRootOf(rec);
    if (!root || root.near) return { ok: false, why: 'bad-signature' };
    const known = await this.knownList(root.pub, rec.room);
    if (this.required && known !== rec.room) return { ok: false, why: 'not-yours' };
    if (have && have.tag === tag && await wroteRootOf(have)) {
      if (have.at === rec.at && JSON.stringify(have.blob) === JSON.stringify(rec.blob)) return { ok: true };
      if (!handedOver && root.prev < have.at) return { ok: false, why: 'behind' };
      if (have.at >= rec.at) return { ok: true };
    }
    try { await this.store.put({ ...rec, seen: Date.now() }); } catch { return { ok: false, why: 'full' }; }
    this.onChange?.(rec);
    return { ok: true };
  }

  /**
   * §20.11: the list this server knows for a key: the first it saw, kept for good. `seen`: one whose root just held
   * with both of its keys, which is the known one from now on when there was none.
   */
  private knownList(pub: string, seen: string): Promise<string> {
    // One at a time: two lists for one key can't both be the first.
    const turn = this.learning.then(async () => {
      const known = await this.lists.get(pub);
      if (!known) await this.lists.set(pub, seen);
      return known || seen;
    });
    this.learning = turn.catch(() => {});
    return turn;
  }
  private learning: Promise<unknown> = Promise.resolve();
  private readonly lists: NonNullable<StorageServerOptions['lists']>;

  /** §20.11: the list a record names for its owner, when this server knows none: read where it is kept, and known once it holds. */
  private async learnFrom(rec: ServerRecord): Promise<void> {
    if (!validId(rec.wl) || typeof rec.owner !== 'string' || await this.lists.get(rec.owner)) return;
    const ask = `${rec.owner}:${rec.wl}`; // for this person: someone else naming the same list holds nothing up
    if (this.askedFor.has(ask)) return;
    // Its root can come after the record: again with the next one, a few seconds on.
    this.askedFor.add(ask);
    const later = setTimeout(() => this.askedFor.delete(ask), LEARN_MS);
    (later as { unref?: () => void }).unref?.();
    for (let i = 0; i < 3 && !this.stopped; i++) {
      const list = await this.listOf(rec.wl);
      if (list) { if (list.pub === rec.owner) await this.knownList(rec.owner, rec.wl); return; }
      await new Promise((r) => setTimeout(r, LEARN_MS / 4));
    }
  }
  private readonly askedFor = new Set<string>();

  /** The lists whose roots are here already, for keys with none known: the oldest root first. Resolves with how many lists. */
  private async learnLists(): Promise<number> {
    const roots: { root: WroteRoot; room: string }[] = [];
    for (const room of await this.store.rooms()) {
      if (!validId(room)) continue;
      const root = await wroteRootOf(await this.store.get(room, await wroteSlotOf(room)));
      if (root && !root.near) roots.push({ root, room });
    }
    roots.sort((a, b) => a.root.seq - b.root.seq);
    for (const { root, room } of roots) await this.knownList(root.pub, room);
    return roots.length;
  }

  /**
   * How ready this server's records are for `required`: of those with an owner, how many their owner's list proves
   * (`proven`), does not hold (`unproven`: their owner's device has not listed them, §20.13), could not be told
   * (`unknown`), and how many are of owners with no list (`noList`: taken as before). Nothing is changed.
   */
  async checkProofs(): Promise<{ proven: number; unproven: number; unknown: number; noList: number }> {
    const n = { proven: 0, unproven: 0, unknown: 0, noList: 0 };
    for (const room of await this.store.rooms()) {
      for (const rec of await this.store.list(room)) {
        if (this.stopped) return n;
        if (typeof rec.owner !== 'string') continue;
        const known = await this.lists.get(rec.owner);
        if (!known) { n.noList++; continue; }
        const list = await this.listOf(known);
        const said = !list ? 'unknown' : list.pub !== rec.owner ? 'unproven' : await list.holds(await wroteSlotKey(rec.room, rec.slot), null, rec.at);
        // Read whole and without it, however old the list: its owner has not listed this one.
        n[said === 'unknown' && list?.read ? 'unproven' : said]++;
      }
    }
    return n;
  }

  /** This server as someone who reads lists: its own copy first, then the other servers'. */
  private asReader(): StorageServerLink {
    if (this.reads) return this.reads;
    const link = new StorageServerLink(this.node);
    const { store } = this;
    const others = { getEach: link.getEach.bind(link), getBlob: link.getBlob.bind(link), renewBlobs: link.renewBlobs.bind(link) };
    link.getEach = async (room, slot) => {
      const mine = await store.get(room, slot);
      const rest = await others.getEach(room, slot);
      return { asked: rest.asked + 1, answers: [mine ? strip(mine) : null, ...rest.answers] };
    };
    link.getBlob = async (hash) => {
      const kept = await store.getBlob?.(await blobAddress(hash));
      return (kept ? await openBlob(hash, kept) : null) ?? others.getBlob(hash);
    };
    link.renewBlobs = async (hashes) => {
      const now = Date.now();
      for (const h of hashes) {
        const address = await blobAddress(h);
        if (store.leaseBlob && await store.blobLease?.(address) != null) await store.leaseBlob(address, now);
      }
      await others.renewBlobs(hashes);
    };
    return (this.reads = link);
  }
  private readonly required: boolean;
  private reads: StorageServerLink | null = null;
  private readonly writers = new Map<string, WroteList>();

  /** §20.8: why a record may not be taken for want of its writer's proof; null when it may. */
  private async unproven(rec: ServerRecord): Promise<string | null> {
    if (!validId(rec.wl) || typeof rec.owner !== 'string') return 'not-proven';
    const have = await this.store.get(rec.room, rec.slot);
    if (have && have.at >= rec.at) return null; // not stored anyway
    const list = await this.listOf(rec.wl);
    if (!list) return 'later';
    if (list.pub !== rec.owner) return 'not-proven';
    const proof = await list.holds(await wroteSlotKey(rec.room, rec.slot), null, rec.at);
    return proof === 'proven' ? null : proof === 'unproven' ? 'not-proven' : 'later';
  }

  /** The list kept in a room (§20.2), to read from; null when no server gave its root. */
  private async listOf(room: string): Promise<WroteList | null> {
    const had = this.writers.get(room);
    if (had) return had;
    const { answers } = await this.asReader().getEach(room, await wroteSlotOf(room));
    for (const a of answers) {
      const root = await wroteRootOf(a);
      if (!root || root.near) continue;
      const list = new WroteList(this.asReader(), root.pub, root.qpub);
      this.writers.set(room, list);
      if (this.writers.size > 500) this.writers.delete(this.writers.keys().next().value as string);
      return list;
    }
    return null;
  }

  /** §20.5: the pages of every list whose root is here, their leases started again. Resolves with how many lists. */
  async renewLists(): Promise<number> {
    let lists = 0;
    for (const room of await this.store.rooms()) {
      if (this.stopped) break;
      if (!validId(room)) continue;
      const root = await wroteRootOf(await this.store.get(room, await wroteSlotOf(room)));
      if (!root) continue;
      const pages = new PeerPigeonPages({ get: async () => ({ value: { v: 1, enc: false, root: root.root } }), put: async () => {} }, this.asReader(), { name: `peerpigeon-wrote:${root.pub}`, search: false, lease: true });
      if ((await pages.renew().catch(() => null))?.whole) lists++;
    }
    return lists;
  }

  /** An ask signed, for this server and recently, by its owner or by someone holding the owner's pass. */
  private async askedByOwner(data: { at?: number; sig?: string; by?: string; until?: number; gsig?: string }): Promise<boolean> {
    const owner = this.owner();
    if (!owner || typeof data.sig !== 'string' || typeof data.at !== 'number' || Math.abs(Date.now() - data.at) > STATS_SKEW_MS) return false;
    let signer: string | null = owner;
    if (typeof data.by === 'string') {
      const now = Date.now();
      const valid = typeof data.until === 'number' && (data.until === 0 || data.until >= now) && typeof data.gsig === 'string'
        && await verifyMessage(grantText(owner, data.by, data.until), data.gsig, owner).catch(() => false)
        && !(await this.revoked.has(data.by));
      signer = valid ? data.by : null;
    }
    if (!signer) return false;
    try { return await verifyMessage(statsText(this.node.getClientId() ?? '', data.at), data.sig, signer); } catch { return false; }
  }

  private async onMessage(from: string, data: unknown): Promise<void> {
    if (!isMsg(data)) return;
    switch (data.t) {
      case 'back': {
        // Another server's answer to a blob (§17.1) or records (§19.2) this one copied to it.
        if (typeof data.req === 'string') this.copies.get(data.req)?.(data.ok === true);
        return;
      }
      case 'got': {
        // Its answer to whether it has a record this one handed over (§19.3).
        if (typeof data.req === 'string') this.asked.get(data.req)?.(typeof data.rec?.at === 'number' ? data.rec.at : 0);
        return;
      }
      case 'put': {
        if (!validRecord(data.rec) || !validId(data.write)) return void this.send(from, { pp: PP, t: 'ack', req: data.req, ok: false, why: 'bad' });
        const rec: ServerRecord = {
          room: data.rec.room, slot: data.rec.slot, tag: data.rec.tag, at: data.rec.at, blob: data.rec.blob, wh: await sha256Hex(data.write),
          ...(data.rec.once ? { once: true } : {}),
          ...(typeof data.rec.owner === 'string' ? { owner: data.rec.owner, osig: String(data.rec.osig ?? '') } : {}),
        };
        if (typeof data.rec.wl === 'string') rec.wl = data.rec.wl;
        const before = await this.store.get(rec.room, rec.slot);
        const result = await this.take(rec);
        this.send(from, { pp: PP, t: 'ack', req: data.req, ...result, at: rec.at });
        if (result.ok && !result.why && (!before || before.at < rec.at)) {
          for (const peer of this.watchers.get(rec.room)?.keys() ?? []) if (peer !== from) this.send(peer, { pp: PP, t: 'changed', rec: strip(rec) });
          // The room's other closest servers get it at once, and are owed it until they have it (§19.1).
          for (const id of await this.place(rec.room)) this.oweRecord(id, rec);
        }
        return;
      }
      case 'get': {
        const rec = validRoom(data.room) && validId(data.slot) ? await this.store.get(data.room, data.slot) : null;
        this.send(from, { pp: PP, t: 'got', req: data.req, rec: rec ? strip(rec) : null });
        return;
      }
      case 'list': {
        // since: only what this server took after then (its clock; `now` says what it is at the answer).
        const now = Date.now();
        const since = typeof data.since === 'number' && Number.isFinite(data.since) ? data.since : null;
        const recs = validRoom(data.room) ? (await this.store.list(data.room, typeof data.tag === 'string' ? data.tag : undefined)).filter((r) => since === null || (r.seen ?? 0) > since).map(strip) : [];
        const parts = batches(recs);
        if (!parts.length) parts.push([]);
        this.sendListing(from, parts.map((part, i) => ({ pp: PP, t: 'listed', req: data.req, recs: part, more: i < parts.length - 1, now } as Msg)));
        return;
      }
      case 'watch': {
        if (!validRoom(data.room)) return;
        let w = this.watchers.get(data.room);
        if (!w) this.watchers.set(data.room, (w = new Map()));
        const fresh = !w.has(from);
        w.set(from, { who: validId(data.v) ? data.v : from, role: typeof data.r === 'string' && /^[a-z0-9][a-z0-9-]{0,31}$/.test(data.r) ? data.r : null });
        if (fresh) void this.sampleRoom(data.room);
        return;
      }
      case 'bput': {
        // A blob, from a peer or another server (as bytes, or base64 in 'd'): kept if it fits, and passed
        // to the other closest servers.
        const sealed = data.bytes instanceof Uint8Array ? data.bytes : typeof data.d === 'string' && data.d.length <= Math.ceil(MAX_BLOB_BYTES / 3) * 4 + 64 ? fromB64(data.d) : null;
        let ok = !!this.store.putBlob && validId(data.addr) && !!sealed && sealed.length <= MAX_BLOB_BYTES + 64;
        if (ok) {
          const have = this.store.hasBlobs ? (await this.store.hasBlobs([data.addr]))[0] : await this.store.getBlob!(data.addr);
          const lease = data.lease === 1;
          if (!have) {
            // Refused (a full server): answered not ok, and still passed on to the other closest servers.
            const kept = await this.store.putBlob!(data.addr, sealed!).then(() => true, () => false);
            if (!kept) ok = false;
            else if (lease) await this.store.leaseBlob?.(data.addr, Date.now());
            if (this.node.getPeerRole(from) !== STORAGE_SERVER_ROLE) {
              const selfId = this.node.getClientId();
              for (const id of closestIds(data.addr, await this.servers(), this.hashed)) {
                if (id !== selfId && id !== from && this.node.getConnectedPeers().includes(id)) this.send(id, { pp: PP, t: 'bput', addr: data.addr, d: typeof data.d === 'string' ? data.d : toB64(sealed!), ...(lease ? { lease: 1 as const } : {}) });
              }
            }
          } else if (!lease) {
            // The same bytes put for another use: kept for good.
            await this.store.keepBlob?.(data.addr);
          } else if ((await this.store.blobLease?.(data.addr)) != null) {
            await this.store.leaseBlob?.(data.addr, Date.now());
          }
        }
        if (data.req) this.send(from, { pp: PP, t: 'back', req: data.req, ok });
        return;
      }
      case 'renew': {
        if (!Array.isArray(data.addrs) || !this.store.blobLease || !this.store.leaseBlob) return;
        const now = Date.now();
        for (const a of data.addrs.slice(0, 5000)) if (validId(a) && (await this.store.blobLease(a)) != null) await this.store.leaseBlob(a, now);
        return;
      }
      case 'bhave': {
        // Only another server asks: which of its blobs it need not send (§17.2).
        if (this.node.getPeerRole(from) !== STORAGE_SERVER_ROLE || !Array.isArray(data.addrs) || data.addrs.length > 2 * BLOB_ASK_COUNT || !Array.isArray(data.leased)) return;
        const leased = new Set(data.leased);
        const here = await this.holds(data.addrs);
        const no: number[] = [];
        for (const [i, addr] of data.addrs.entries()) {
          // One kept for good there and as a page that expires here is still to come: it is then kept for good here.
          if (!here[i] || (!leased.has(i) && (await this.store.blobLease?.(addr)) != null)) no.push(i);
        }
        this.send(from, { pp: PP, t: 'bhas', req: data.req, no });
        return;
      }
      case 'bhas': {
        if (typeof data.req === 'string' && Array.isArray(data.no)) this.held.get(data.req)?.(data.no);
        return;
      }
      case 'bget': {
        const sealed = validId(data.addr) && this.store.getBlob ? await this.store.getBlob(data.addr) : null;
        // Asked by one that reads bytes (bin): as bytes, in one binary frame; else (or not linked) base64.
        if (sealed && data.bin && await sendBytesSoon(this.node, from, { pp: PP, t: 'bgot', req: data.req }, sealed)) return;
        this.send(from, { pp: PP, t: 'bgot', req: data.req, d: sealed ? toB64(sealed) : null });
        return;
      }
      case 'stats': {
        // Who runs it, to anyone; its numbers, only to an ask its owner signed for this server, recently.
        const owner = this.owner();
        const ok = await this.askedByOwner(data);
        const machine = ok ? await this.machine() : null;
        this.send(from, { pp: PP, t: 'statsr', req: data.req, owner, ...(ok ? { stats: { ...(await this.stats()), uptimeMs: Date.now() - this.startedAt }, ...(machine ? { machine } : {}) } : {}) });
        return;
      }
      case 'roomstats': {
        const fine = validRoom(data.room) && typeof data.from === 'number' && typeof data.to === 'number' && data.to > data.from && await this.askedByOwner(data);
        if (!fine) return void this.send(from, { pp: PP, t: 'roomstatsr', req: data.req, ok: false });
        const got = await this.history.read(data.room, data.from, data.to);
        this.send(from, { pp: PP, t: 'roomstatsr', req: data.req, ok: true, step: got.step, points: packPoints(got.points) });
        return;
      }
      case 'statsfollow': {
        if (data.stop) { this.statsFollowers.delete(from); return; }
        if (!(await this.askedByOwner(data))) return void this.send(from, { pp: PP, t: 'statsfollowed', req: data.req, ok: false });
        this.statsFollowers.set(from, typeof data.by === 'string' ? data.by : null);
        this.send(from, { pp: PP, t: 'statsfollowed', req: data.req, ok: true, startedAt: this.startedAt });
        this.send(from, { pp: PP, t: 'statsnow', stats: await this.stats() });
        // Looked at every 5 seconds while anyone follows; sent only when something changed.
        if (!this.statsTimer) {
          this.statsTimer = setInterval(() => void this.sendStats(), 5_000);
          (this.statsTimer as { unref?: () => void }).unref?.();
        }
        return;
      }
      case 'roomfollow': {
        if (!validRoom(data.room)) return void this.send(from, { pp: PP, t: 'roomfollowed', req: data.req, ok: false });
        if (data.stop) { this.followers.get(data.room)?.delete(from); return; }
        if (!(await this.askedByOwner(data))) return void this.send(from, { pp: PP, t: 'roomfollowed', req: data.req, ok: false });
        let f = this.followers.get(data.room);
        if (!f) this.followers.set(data.room, (f = new Map()));
        f.set(from, typeof data.by === 'string' ? data.by : null);
        this.send(from, { pp: PP, t: 'roomfollowed', req: data.req, ok: true });
        return;
      }
      case 'revoke': {
        const owner = this.owner();
        let ok = false;
        if (owner && typeof data.member === 'string' && typeof data.sig === 'string' && typeof data.at === 'number' && Math.abs(Date.now() - data.at) <= STATS_SKEW_MS) {
          try { ok = await verifyMessage(revokeText(this.node.getClientId() ?? '', data.member, data.at, !!data.restore), data.sig, owner); } catch { ok = false; }
          if (ok) await this.revoked.set(data.member, !data.restore);
          // A pass taken back: the history it was following stops coming.
          if (ok && !data.restore) for (const f of this.followers.values()) for (const [peer, by] of f) if (by === data.member) f.delete(peer);
          if (ok && !data.restore) for (const [peer, by] of this.statsFollowers) if (by === data.member) this.statsFollowers.delete(peer);
        }
        this.send(from, { pp: PP, t: 'revoked', req: data.req, ok });
        return;
      }
      case 'clear': {
        // Who may clear: this server's owner (any room), or an owned room's owner (their own room only).
        const by = typeof data.by === 'string' && data.by ? data.by : null;
        const signer = by ? (validRoom(data.room) && data.room === await ownedRoomOf(by) ? by : null) : this.owner();
        const erase = data.erase === true;
        const id = this.node.getClientId() ?? '';
        const fine = !!signer && validRoom(data.room) && validSlots(data.slots) && typeof data.sig === 'string'
          && typeof data.at === 'number' && Math.abs(Date.now() - data.at) <= STATS_SKEW_MS
          && await verifyMessage(clearText(id, data.room, data.slots, data.at, erase), data.sig, signer).catch(() => false);
        if (!fine) return void this.send(from, { pp: PP, t: 'clearr', req: data.req, ok: false, why: 'not-owner' });
        // §9.4: with the post-quantum key too, and in `required` the one of the signer's known list.
        const hybrid = data.qsig !== undefined || data.qpub !== undefined;
        const held = hybrid && typeof data.qpub === 'string' && typeof data.qsig === 'string'
          && await verifyMessage(clearText(id, data.room, data.slots, data.at, erase), data.qsig, { pub: signer!, qpub: data.qpub }).catch(() => false);
        if (hybrid && !held) return void this.send(from, { pp: PP, t: 'clearr', req: data.req, ok: false, why: 'bad-signature' });
        const list = this.required ? await this.lists.get(signer!) : null;
        if (list && (!held || await wroteRoomOf(signer!, data.qpub as string) !== list)) return void this.send(from, { pp: PP, t: 'clearr', req: data.req, ok: false, why: 'not-proven' });
        if (!this.store.remove) return void this.send(from, { pp: PP, t: 'clearr', req: data.req, ok: false, why: 'unsupported' });
        const moved = await this.store.remove(data.room, data.slots, data.at, erase ? { erase: true } : undefined);
        this.send(from, { pp: PP, t: 'clearr', req: data.req, ok: true, moved });
        for (const peer of this.watchers.get(data.room)?.keys() ?? []) {
          this.send(peer, { pp: PP, t: 'cleared', room: data.room, slots: data.slots, at: data.at, sig: data.sig, by: signer!, ...(erase ? { erase: true } : {}), ...(held ? { qpub: data.qpub, qsig: data.qsig } : {}) });
        }
        return;
      }
      case 'sync': {
        // Only from another server, of records it holds.
        if (this.node.getPeerRole(from) !== STORAGE_SERVER_ROLE || !Array.isArray(data.recs)) return;
        let ok = true;
        for (const rec of data.recs) {
          if (!validRecord(rec) || !validId((rec as ServerRecord).wh)) continue;
          const before = await this.store.get(rec.room, rec.slot);
          const result = await this.take(rec, true);
          // Not kept for want of room, or its writer's list not read yet: still owed (§19.2, §20.8). Any other refusal is for good.
          if (!result.ok && (result.why === 'full' || result.why === 'later')) ok = false;
          if (result.ok && !result.why && (!before || before.at < rec.at)) {
            for (const peer of this.watchers.get(rec.room)?.keys() ?? []) this.send(peer, { pp: PP, t: 'changed', rec: strip(rec) });
          }
        }
        if (typeof data.req === 'string') this.send(from, { pp: PP, t: 'back', req: data.req, ok });
        return;
      }
    }
  }

  /** Set by close(): a copy under way stops at its next blob. */
  private stopped = false;
  private rebalancing: Promise<void> | null = null;
  private rebalanceAgain = false;
  rebalance(): Promise<void> {
    // Records on their own: a copy of blobs under way can take hours (§19.5).
    const records = this.placeRecords();
    if (this.rebalancing) { this.rebalanceAgain = true; return records; }
    this.rebalancing = (async () => {
      do { this.rebalanceAgain = false; await this.copyBlobs().catch(() => {}); } while (this.rebalanceAgain);
    })().finally(() => { this.rebalancing = null; });
    return Promise.all([records, this.rebalancing]).then(() => {});
  }

  private placing: Promise<void> | null = null;
  private placeAgain = false;
  /**
   * §19.1: each room's records owed to the servers now closest to it that weren't before (a server that joins
   * gets the rooms it is now closest for, and when one leaves, the next closest gets its rooms), and whatever
   * is owed to a linked server handed to it.
   */
  private placeRecords(): Promise<void> {
    if (this.placing) { this.placeAgain = true; return this.placing; }
    return (this.placing = (async () => {
      do {
        this.placeAgain = false;
        try {
          for (const room of await this.store.rooms()) await this.place(room);
          const linked = new Set(this.node.getConnectedPeers());
          for (const [id, rooms] of this.owed) {
            if (!rooms.size) this.owed.delete(id);
            else if (linked.has(id)) void this.handOver(id);
            else this.node.connectToPeer(id);
          }
        } catch { /* looked at again in 10 s */ }
      } while (this.placeAgain);
    })().finally(() => { this.placing = null; }));
  }

  /** The other servers closest to a room now; one that wasn't before is owed all of it, one that no longer is, nothing. */
  private async place(room: string): Promise<Set<string>> {
    const selfId = this.node.getClientId();
    const closest = new Set(closestIds(room, await this.servers(), this.hashed).filter((id) => id !== selfId));
    const before = this.placed.get(room);
    for (const id of before ?? []) if (!closest.has(id)) this.owed.get(id)?.delete(room);
    for (const id of closest) {
      if (before?.has(id)) continue;
      let rooms = this.owed.get(id);
      if (!rooms) this.owed.set(id, (rooms = new Map()));
      rooms.set(room, 'all');
    }
    this.placed.set(room, closest);
    return closest;
  }

  /** A record just taken: owed to that server, and sent to it at once (§19.4: not behind what else it is owed). */
  private oweRecord(id: string, rec: ServerRecord): void {
    let rooms = this.owed.get(id);
    if (!rooms) this.owed.set(id, (rooms = new Map()));
    let slots = rooms.get(rec.room);
    if (!slots) rooms.set(rec.room, (slots = new Map()));
    if (slots !== 'all') slots.set(rec.slot, rec.at);
    if (!this.node.getConnectedPeers().includes(id)) { this.node.connectToPeer(id); return; }
    if (this.handing.has(id) || slots === 'all') { this.send(id, { pp: PP, t: 'sync', recs: [rec] }); void this.handOver(id); return; }
    void this.syncPart(id, [rec]).then((how) => { if (how === 'kept') this.settle(id, [rec]); }).catch(() => {});
  }

  /** These records are with that server now. One written again meanwhile (a later `at`) is still owed. */
  private settle(id: string, recs: ServerRecord[]): void {
    for (const rec of recs) {
      const slots = this.owed.get(id)?.get(rec.room);
      if (!(slots instanceof Map)) continue;
      if ((slots.get(rec.slot) ?? Infinity) <= rec.at) slots.delete(rec.slot);
      if (!slots.size) this.owed.get(id)!.delete(rec.room);
    }
  }

  /** Hands a linked server what it is owed, a part at a time, until it has it all or stops answering (§19.4). */
  private async handOver(id: string): Promise<void> {
    if (this.handing.has(id) || (this.fullUntil.get(id) ?? 0) > Date.now()) return;
    this.handing.add(id);
    try {
      for (;;) {
        const next = this.owed.get(id)?.entries().next().value;
        if (!next || this.stopped) return;
        const [room, what] = next;
        const recs = what === 'all'
          ? await this.store.list(room)
          : (await Promise.all([...what.keys()].map((slot) => this.store.get(room, slot)))).filter((rec): rec is ServerRecord => !!rec);
        const rooms = this.owed.get(id);
        if (!rooms || rooms.get(room) !== what) continue; // no longer owed, or owed anew, while it was read
        // Each by its slot from here on, so what is written meanwhile is owed beside it.
        if (what === 'all') rooms.set(room, new Map(recs.map((rec) => [rec.slot, rec.at])));
        // A record no longer here (cleared) isn't owed.
        else for (const slot of [...what.keys()]) if (!recs.some((rec) => rec.slot === slot)) what.delete(slot);
        if (!recs.length) {
          const left = rooms.get(room);
          if (left instanceof Map && !left.size) rooms.delete(room);
          continue;
        }
        for (const part of batches(recs)) {
          const how = await this.syncPart(id, part);
          if (how === 'full') { this.fullUntil.set(id, Date.now() + SYNC_FULL_MS); return; }
          if (how === 'unknown') {
            // Not answering: still owed, tried again at the next look, after the other rooms (one it can't
            // take in, a damaged file there, must not keep them waiting).
            const left = rooms.get(room);
            if (left) { rooms.delete(room); rooms.set(room, left); }
            return;
          }
          this.settle(id, part);
          if (this.stopped) return;
        }
      }
    } catch { /* still owed: tried again at the next look */ } finally { this.handing.delete(id); }
  }

  /** Whether another server has a record this one asked it about, by req: its `at` there, 0 for none (§19.3). */
  private asked = new Map<string, (at: number) => void>();

  /** One message whose answer comes back under its req, or null when none does in time. */
  private answered<T>(waiting: Map<string, (v: T) => void>, id: string, msg: Msg & { req: string }): Promise<T | null> {
    return new Promise((resolve) => {
      const done = (v: T | null) => { clearTimeout(timer); waiting.delete(msg.req); resolve(v); };
      const timer = setTimeout(() => done(null), SYNC_ANSWER_MS);
      waiting.set(msg.req, done);
      this.send(id, msg);
    });
  }

  /** Records handed to a linked server: 'kept' once it says so or has them, 'full', or 'unknown' when it doesn't answer. */
  private async syncPart(id: string, recs: ServerRecord[]): Promise<'kept' | 'full' | 'unknown'> {
    for (let i = 0; i < SYNC_TRIES; i++) {
      if (this.stopped || !this.node.getConnectedPeers().includes(id)) return 'unknown';
      const ok = await this.answered(this.copies, id, { pp: PP, t: 'sync', recs, req: newReq() });
      if (ok !== null) return ok ? 'kept' : 'full';
      // No answer: lost on the way, or a server from before §19, which gives none. Asked for one of them.
      const last = recs[recs.length - 1]!;
      const at = await this.answered(this.asked, id, { pp: PP, t: 'get', req: newReq(), room: last.room, slot: last.slot });
      if (at === null) return 'unknown';
      if (at >= last.at) return 'kept';
    }
    return 'kept'; // it answers, and won't have it: refused for good
  }

  /** Which of these blobs this server has. */
  private async holds(addrs: string[]): Promise<boolean[]> {
    if (!this.store.getBlob) return addrs.map(() => false);
    if (this.store.hasBlobs) return this.store.hasBlobs(addrs);
    const all = new Set(await this.store.blobs?.());
    return addrs.map((a) => all.has(a));
  }

  /** Asks about blobs waiting for the other server's answer ('bhas'), by req. */
  private held = new Map<string, (no: number[]) => void>();
  /** Asks in a row that a server did not answer, by server. */
  private readonly unheard = new Map<string, number>();
  /**
   * The blobs that every one of their servers linked now has, for these servers and links (§17.3): a look with
   * nothing to do costs next to nothing, however many blobs there are.
   */
  private readonly settled = new Set<string>();
  private settledFor = '';

  /** Each blob to the closest servers that don't have it: asked first (§17.2), then one at a time (§17). */
  private async copyBlobs(): Promise<void> {
    if (!this.store.blobs || !this.store.getBlob) return;
    const servers = await this.servers();
    const selfId = this.node.getClientId();
    const others = servers.filter((id) => id !== selfId);
    const linkedNow = () => { const up = new Set(this.node.getConnectedPeers()); return others.filter((id) => up.has(id)); };
    const linked = linkedNow();
    if (!linked.length) return;
    const now = `${[...others].sort().join()}|${[...linked].sort().join()}`;
    if (now !== this.settledFor) { this.settled.clear(); this.settledFor = now; }
    const stalled = new Set<string>();
    const isOld = (id: string) => (this.unheard.get(id) ?? 0) >= BLOB_ASK_TRIES;
    const todo = (await this.store.blobs()).filter((addr) => !this.settled.has(addr));
    for (let from = 0; from < todo.length; from += BLOB_ASK_COUNT) {
      const part = todo.slice(from, from + BLOB_ASK_COUNT);
      const closest = new Map<string, string[]>();
      const wanted = new Map<string, string[]>(); // server -> the blobs it was not given yet
      for (const addr of part) {
        // With no more servers than copies, every one of them keeps it: nothing to work out.
        const ids = servers.length <= STORAGE_REPLICAS ? others : closestIds(addr, servers, this.hashed).filter((id) => id !== selfId);
        closest.set(addr, ids);
        const given = this.placedBlobs.get(addr) ?? [];
        for (const id of ids) {
          if (given.includes(id) || !linked.includes(id)) continue;
          let l = wanted.get(id);
          if (!l) wanted.set(id, (l = []));
          l.push(addr);
        }
      }
      const give = (addr: string, ids: string[]) => this.placedBlobs.set(addr, [...new Set([...(this.placedBlobs.get(addr) ?? []).filter((id) => closest.get(addr)!.includes(id)), ...ids])]);
      const leases = new Map<string, boolean>();
      for (const addr of new Set([...wanted.values()].flat())) leases.set(addr, (await this.store.blobLease?.(addr)) != null);
      await Promise.all([...wanted].map(async ([id, addrs]) => {
        if (stalled.has(id) || isOld(id)) return;
        const leased = addrs.flatMap((a, i) => (leases.get(a) ? [i] : []));
        const no = await this.answered(this.held, id, { pp: PP, t: 'bhave', req: newReq(), addrs, leased });
        // No answer: busy, or gone, or a server from before §17.2, which never gives one. Only that one is sent them all.
        if (!no) { this.unheard.set(id, (this.unheard.get(id) ?? 0) + 1); if (!isOld(id)) stalled.add(id); return; }
        this.unheard.set(id, -Infinity); // it knows the ask: silence from it later is only that it is busy
        const missing = new Set(no);
        for (const [i, addr] of addrs.entries()) if (!missing.has(i)) give(addr, [id]);
      }));
      for (const addr of part) {
        if (this.stopped) return;
        const owed = () => closest.get(addr)!.filter((id) => linked.includes(id) && !(this.placedBlobs.get(addr) ?? []).includes(id));
        if (!owed().length) { this.settled.add(addr); continue; }
        const up = new Set(linkedNow());
        const to = owed().filter((id) => !stalled.has(id) && up.has(id));
        if (!to.length) continue;
        const sealed = await this.store.getBlob(addr);
        if (!sealed) continue;
        const d = toB64(sealed);
        const sent: string[] = [];
        const started = Date.now();
        for (const id of to) {
          // The next blob waits for that server's answer to this one (§17.1): the receiver sets the pace.
          if (await this.copyBlob(id, { pp: PP, t: 'bput', addr, d, ...(leases.get(addr) ? { lease: 1 as const } : {}) })) sent.push(id);
          else stalled.add(id); // didn't take it (gone, full, or no answer): the rest of its blobs wait for the next look
        }
        // Given only once kept there: a blob that didn't go is offered again.
        if (sent.length) give(addr, sent);
        if (!owed().length) this.settled.add(addr);
        // Then a pause at least as long as the blob took (§17.1), so each server spends at most about half its
        // time copying and goes on answering links, stats and records meanwhile.
        await new Promise((r) => setTimeout(r, Math.max(BLOB_COPY_GAP_MS, Date.now() - started)));
      }
      await new Promise((r) => setTimeout(r, 0)); // others get their turn between parts
    }
  }

  /** Copies waiting for the receiving server's answer ('back'), by req. */
  private copies = new Map<string, (ok: boolean) => void>();

  /** One blob to another server, true once it says it kept it (BLOB_PUT_MS at most). */
  private copyBlob(peerId: string, msg: Msg & { t: 'bput' }): Promise<boolean> {
    const req = newReq();
    return new Promise((resolve) => {
      const done = (ok: boolean) => { clearTimeout(timer); this.copies.delete(req); resolve(ok); };
      const timer = setTimeout(() => done(false), BLOB_PUT_MS);
      this.copies.set(req, done);
      void this.sendInTurn(peerId, { ...msg, req }).then((went) => { if (!went) this.copies.get(req)?.(false); });
    });
  }

  /** One message to a linked peer, waiting (up to 15 s) while its send buffer is full; false if it didn't go. */
  private async sendInTurn(peerId: string, msg: Msg): Promise<boolean> {
    // A copy goes over the link to that server or not at all (§17.4): never through other peers.
    if (!this.node.getConnectedPeers().includes(peerId)) return false;
    if (this.node.sendDirect(peerId, msg) !== null) return true;
    return sendLater(this.node, peerId, msg);
  }
}
