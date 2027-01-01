import { signMessage, verifyMessage } from 'unsea';
import { subtle } from './subtle.js';
import { clearText, ownedRoomOf, ownerText, sha256Hex, visitorOf, type ServerRecord, type StorageServerLink, MemoryBlobCache, fromB64, toB64 } from './storage-servers.js';
import { PeerPigeonPages, type PagesRoom } from './pages.js';
import { WroteBook, noServers, type WroteLink, type WroteMesh, isWroteKeys, wroteHash, wroteRoomOf, wroteSlotKey, type Proof, type WroteItem, type WroteList } from './wrote.js';

/** How long a peer asked for a list (§20.10) is waited for, and how long one that did not answer is passed over. */
const WROTE_ASK_MS = 2_500;
const WROTE_SILENT_MS = 30_000;
/** Peers that say they have a list: at most this many are asked, and the first is waited past by this much. */
const WHO_PEERS = 4;
const WHO_GRACE_MS = 400;
const LIST_ID = /^[0-9a-f]{64}$/;
type WroteAsk = { __ppType: 'pp-storage-wrote-req-v1'; req: string; actorId: string; origin: string; list: string; have?: Record<string, number>; addrs?: string[]; who?: 1 };
type WroteAnswer = { __ppType: 'pp-storage-wrote-res-v1'; req: string; actorId: string; roots?: unknown[]; blobs?: Record<string, string>; holds?: boolean; from?: string };
/** Lists of nodes with no link to storage servers, shared by the rooms on one mesh. */
const meshOnly = new WeakMap<object, WroteLink>();

/** Entries for this person's list not yet seen in it on the servers (§20.3): kept with the room's records. */
const UNLISTED_SPACE = '__unlisted' as unknown as StorageSpace;
type UnlistedRow = { pk: string; space: StorageSpace; key: string; v: string; at: number; pub: string; qpub: string };

export type StorageSpace = 'public' | 'user' | 'frozen' | 'private' | 'epublic';
export type StorageVersion = string | number;

export type StorageChangeOrigin = 'local' | 'remote';

export interface StorageRecord<T = unknown> {
  space: StorageSpace;
  key: string;
  value: T;
  ownerId: string | null;
  /** Mesh peer ID that most recently changed this record. */
  modifiedBy: string | null;
  /**
   * The key that signed this record (checked before it was taken), with signed storage.
   * For a frozen record it is who wrote it: an account's key, when it was written after signAs.
   */
  signer?: string | null;
  createdAt: number;
  updatedAt: number;
  version: StorageVersion;
  /** With put's waitForServers or requireServers: how many storage servers took this write (§14.1). */
  servers?: number;
}

export interface StoragePutOptions {
  /**
   * Override owner for first write in user-space records.
   */
  ownerId?: string;
  /**
   * Store the record and serve it on request, but announce nothing: no
   * mutation is gossiped to the room. For content-addressed records that
   * nobody subscribes to in advance — a watcher re-seeding every chunk of
   * every snapshot at start gossiped each one to every peer in the room,
   * hundreds of megabytes that no peer had asked for.
   */
  silent?: boolean;
  /**
   * Wait for the room's storage servers to take it (resolves once they have, or found none): for a page
   * that closes the room right after writing, which would otherwise drop the write on its way to them.
   * The record put resolves with carries `servers`, how many took it (spec/storage.md §14).
   */
  waitForServers?: boolean;
  /**
   * As waitForServers, and rejects (code `no-servers`) when no storage server took it: the write is then
   * in this node alone (spec/storage.md §14.2). For what must not exist only here, an account say.
   */
  requireServers?: boolean;
}

export interface StorageSyncOptions {
  /**
   * Shared room scope used to derive sync encryption keys.
   */
  sessionId?: string;
  /**
   * Optional secret mixed into key derivation for stronger room privacy.
   */
  syncSecret?: string;
}

export interface StorageRetrieveOptions {
  timeoutMs?: number;
}

export interface StorageSyncFilterContext {
  kind: 'mutation' | 'retrieve-request' | 'retrieve-response';
  actorId: string;
}

export interface StorageOptions extends StorageSyncOptions {
  /**
   * Local user identity used by ACL checks.
   */
  userId: string;
  /** Local mesh peer ID recorded as modification provenance. */
  peerId?: string;
  /**
   * Optional mesh gossip helper.
   */
  gossip?: GossipLike;
  /**
   * Optional IndexedDB name (default: peerpigeon-storage-v1).
   */
  dbName?: string;
  /**
   * Optional local gate for remote sync payloads.
   * Returning false drops remote storage updates for the given key.
   */
  syncFilter?: (space: StorageSpace, key: string, context: StorageSyncFilterContext) => boolean;
  /**
   * Key prefixes this node replicates in full (public and user spaces): it
   * keeps every change to a key under them without subscribing to the key,
   * and a neighbour that links up sends it every such record it holds (not
   * only the keys this node already knew of), so a newcomer has the whole
   * namespace at once.
   */
  replicate?: string[];
  /**
   * With storage servers: once the room's servers hold a record, drop the
   * local copy unless this node uses it (subscribed, replicated, private),
   * and read it from the servers when asked. Default: true.
   */
  moveToServers?: boolean;
  /**
   * With storage servers: how long a read of a record not kept here waits for
   * the room's servers to be linked, right after joining (ms). Default 8000.
   * Once they are linked, or the wait has run out once, reads do not wait.
   */
  serverWaitMs?: number;
  /**
   * A room of one key's own (a person's records): on the storage servers it takes only records
   * that key signs, so nobody else can put anything in it. Writes here must be signed by it
   * (signingKeys, or signAs). Give the room a sessionId of its own too.
   */
  owner?: string;
  /**
   * With storage servers: the keys (an app owner's PigeonIdP `pub`, say) whose clears this node honours.
   * When one of them clears records off a server (console.peerpigeon.io → Apps → Stored data), the server
   * tells the room, and this node drops its own copies that are as old or older and keeps a tombstone, so
   * no peer that still has them brings them back. Clears signed by any other key are ignored.
   */
  clearers?: string[];
  /**
   * Signs every change this node makes, and accepts only signed changes from
   * others: a record's signer is who made it, and a user record's owner is
   * its signer's key (its ownerId). PeerPigeonNode passes its key pair.
   * With qpub and qpriv too (a whole UnSea pair), what they write also goes in
   * their list, signed with a post-quantum signature (spec §20).
   */
  signingKeys?: { pub: string; priv: string; qpub?: string; qpriv?: string } | null;
  /**
   * 'required': a change its writer's list does not prove is refused, like one with a bad signature (§20.7).
   * Only where every writer's app makes a list. 'transition' (the default): nothing is refused for want of one.
   */
  proofs?: 'transition' | 'required';
  /** How long after the room's servers link its older records go in their writer's list (§20.13): 15 s; below 0, never by itself. */
  coverAfterMs?: number;
  /** A writer's post-quantum public key, from somewhere trusted (their account, say); null when not known. */
  qpubOf?: (pub: string) => string | null | undefined | Promise<string | null | undefined>;
  /**
   * With storage servers: the room's records are also kept in a pages store (src/pages.ts, pages-storage.md), and a
   * reader lists the pages store and only what the servers took after it, not every record. Any peer in the room
   * folds the records written since into the pages store now and then (`records` of them, or `everyMs` after the
   * last fold, whichever first; by default 200 and 5 minutes). Nobody's records are removed from the
   * servers by a fold. false: this peer never folds (it still reads the pages store).
   */
  fold?: false | { records?: number; everyMs?: number };
  /**
   * With storage servers: index the room's pages store for search (search()) when this peer starts it. The
   * first pages store of a room decides; a room without an indexed pages store is searched by reading it all, as list().
   */
  search?: boolean;
}

/** A record found by search(): how well it matched (BM25; higher is better). */
export type StorageSearchHit<T = unknown> = StorageRecord<T> & { score: number };

export type StorageEvents = {
  change: (event: {
    origin: StorageChangeOrigin;
    op: 'upsert' | 'delete';
    record: StorageRecord | null;
    space: StorageSpace;
    key: string;
    actorId: string;
  }) => void;
};

export type StorageUnsubscribe = () => void;

type GossipMessageListener = (data: { message: { data: unknown; sender?: string }; local: boolean; fromPeer?: string }) => void;
type GossipDirectListener = (data: { message: { data: unknown; from?: string } }) => void;
type GossipPeerListener = (data: { peerId: string }) => void;

interface GossipLike {
  broadcast(data: unknown, metadata?: Record<string, unknown>): string;
  sendDirect?(targetPeerId: string, data: unknown): string | null;
  on(event: 'messageReceived', callback: GossipMessageListener): void;
  on(event: 'directMessageReceived', callback: GossipDirectListener): void;
  on(event: 'peerConnected', callback: GossipPeerListener): void;
  off(event: 'messageReceived', callback: GossipMessageListener): void;
  off(event: 'directMessageReceived', callback: GossipDirectListener): void;
  off(event: 'peerConnected', callback: GossipPeerListener): void;
  /** The peers linked now: a store opened after they linked sends them its digest too (§16.2). */
  connectedPeers?(): string[];
}

type PersistedRecord = {
  pk: string;
  space: StorageSpace;
  key: string;
  ownerId: string | null;
  modifiedBy: string | null;
  value: unknown;
  valueCipher: CipherPayload | null;
  createdAt: number;
  updatedAt: number;
  version: StorageVersion;
  /** The public key that signed this record, and its signature (see signedText). */
  signer?: string | null;
  sig?: string | null;
};

type StorageMutation = {
  __ppType: 'pp-storage-op-v1';
  opId: string;
  op: 'upsert' | 'delete';
  space: StorageSpace;
  key: string;
  actorId: string;
  timestamp: number;
  record: PersistedRecord | null;
  /** A delete's signer and signature (an upsert's are on its record). */
  signer?: string | null;
  sig?: string | null;
  /** A delete's: the deleted record's owner, as signed (so a peer without the record can check it). */
  ownerId?: string | null;
};

/**
 * A deletion kept after the record is gone (a tombstone): the signed delete, so a peer that still
 * holds the record (it was away) cannot bring it back, and is told to delete it too. Kept in the
 * same store under its own space and pk; dropped after TOMBSTONE_KEEP_MS.
 */
type Tombstone = { space: StorageSpace; key: string; ownerId: string | null; actorId: string; at: number; signer: string | null; sig: string | null };
const TOMBSTONE_SPACE = '~deleted' as StorageSpace;
/** The spaces a room's pages store keeps (pages-storage.md): not frozen (write-once records), never private. */
const PAGES_SPACES = ['public', 'user', 'epublic'] as StorageSpace[];
/** pages.md §6.8: the device's own list of what it wrote (space, key, time; no value), kept beside its records
 * under a space no app lists. */
const WRITTEN_SPACE = 'pp-written' as StorageSpace;
/** §20.13: that a room's older records are in a person's list (never sent). */
const COVERED_SPACE = 'pp-covered' as StorageSpace;
const COVER_LANES = 8;
type WrittenRow = { pk: string; space: StorageSpace; key: string; wrote: StorageSpace; at: number };
const TOMBSTONE_KEEP_MS = 180 * 24 * 60 * 60 * 1000;

type StorageRetrieveRequest = {
  __ppType: 'pp-storage-req-v1';
  reqId: string;
  space: StorageSpace;
  key: string;
  actorId: string;
  timestamp: number;
  /** The requester's mesh peer id, so a holder can answer it directly. */
  origin?: string;
  /** The same request again: its answer did not arrive. */
  retry?: boolean;
};

type StorageRetrieveResponse = {
  __ppType: 'pp-storage-res-v1';
  reqId: string;
  space: StorageSpace;
  key: string;
  actorId: string;
  timestamp: number;
  record: PersistedRecord | null;
};

type StorageDigestEntry = [StorageSpace, string, StorageVersion | null];

/**
 * What one node holds of every mutable key it subscribes to, sent to a
 * neighbour the moment the link comes up. The neighbour pushes what it
 * holds newer and asks for what it lacks: one exchange per link, after
 * which subscriptions carry every change. Timers that re-pulled every
 * record "in case gossip missed one" are what this replaces.
 */
type StorageDigest = {
  __ppType: 'pp-storage-digest-v1';
  actorId: string;
  timestamp: number;
  /** The sender's mesh peer id, so the answers go straight back to it. */
  origin?: string;
  entries: StorageDigestEntry[];
  /** Key prefixes the sender replicates in full: the receiver also sends every record it holds under them. */
  prefixes?: string[];
};

type StorageSyncPayload = StorageMutation | StorageRetrieveRequest | StorageRetrieveResponse | StorageDigest;

type StorageCrossTabNotice = {
  __ppType: 'pp-storage-cross-tab-v1';
  id: string;
  source: string;
  op: 'upsert' | 'delete';
  space: StorageSpace;
  key: string;
  actorId: string;
  timestamp: number;
};

type SyncEnvelope = {
  __ppType: 'pp-storage-sync-v1';
  from: string;
  timestamp: number;
  cipher: CipherPayload;
};

type CipherPayload = {
  alg: 'A256GCM';
  iv: string;
  ct: string;
};

type ChangeListener = (event: Parameters<StorageEvents['change']>[0]) => void;

interface StorageDriver {
  get(pk: string): Promise<PersistedRecord | null>;
  put(record: PersistedRecord): Promise<void>;
  delete(pk: string): Promise<void>;
  listBySpace(space: StorageSpace): Promise<PersistedRecord[]>;
  close(): void;
}

class MemoryStorageDriver implements StorageDriver {
  private map = new Map<string, PersistedRecord>();

  async get(pk: string): Promise<PersistedRecord | null> {
    return this.map.get(pk) ?? null;
  }

  async put(record: PersistedRecord): Promise<void> {
    this.map.set(record.pk, record);
  }

  async delete(pk: string): Promise<void> {
    this.map.delete(pk);
  }

  async listBySpace(space: StorageSpace): Promise<PersistedRecord[]> {
    const out: PersistedRecord[] = [];
    for (const value of this.map.values()) {
      if (value.space === space) out.push(value);
    }
    out.sort((a, b) => a.key.localeCompare(b.key));
    return out;
  }

  close(): void {
    // no-op
  }
}

class IndexedDbStorageDriver implements StorageDriver {
  private db: IDBDatabase;
  private storeName: string;

  private constructor(db: IDBDatabase, storeName: string) {
    this.db = db;
    this.storeName = storeName;
  }

  static async create(dbName: string, storeName: string): Promise<IndexedDbStorageDriver> {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(dbName, 1);
      req.onupgradeneeded = () => {
        const next = req.result;
        if (!next.objectStoreNames.contains(storeName)) {
          const store = next.createObjectStore(storeName, { keyPath: 'pk' });
          store.createIndex('space', 'space', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
    });

    return new IndexedDbStorageDriver(db, storeName);
  }

  async get(pk: string): Promise<PersistedRecord | null> {
    return await this.runRead<PersistedRecord | undefined>((store) => store.get(pk)).then((value) => value ?? null);
  }

  async put(record: PersistedRecord): Promise<void> {
    await this.runWrite((store) => store.put(record));
  }

  async delete(pk: string): Promise<void> {
    await this.runWrite((store) => store.delete(pk));
  }

  async listBySpace(space: StorageSpace): Promise<PersistedRecord[]> {
    return await this.runRead<PersistedRecord[]>((store) => {
      const index = store.index('space');
      const request = index.getAll(space);
      return request;
    });
  }

  close(): void {
    this.db.close();
  }

  private runRead<T>(factory: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const tx = this.db.transaction(this.storeName, 'readonly');
      const store = tx.objectStore(this.storeName);
      const req = factory(store);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('IndexedDB read failed'));
    });
  }

  private runWrite(factory: (store: IDBObjectStore) => IDBRequest<any>): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const tx = this.db.transaction(this.storeName, 'readwrite');
      const store = tx.objectStore(this.storeName);
      const req = factory(store);
      req.onerror = () => reject(req.error ?? new Error('IndexedDB write failed'));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
    });
  }
}

/** The keys kept to sign with: the post-quantum ones only when both are there. */
function signerOf(k: { pub: string; priv: string; qpub?: string; qpriv?: string } | null | undefined): { pub: string; priv: string; qpub?: string; qpriv?: string } | null {
  if (!k?.pub || !k?.priv) return null;
  return { pub: k.pub, priv: k.priv, ...(isWroteKeys(k) ? { qpub: k.qpub, qpriv: k.qpriv } : {}) };
}

/**
 * PeerPigeonStorage
 *
 * - Persists records in IndexedDB (fallback: in-memory)
 * - Syncs subscribed non-private keys over encrypted gossip envelopes
 * - Enforces five built-in ACL spaces: public, user, frozen, private, epublic
 * - epublic is internal-only and can only be mutated through putSystem/deleteSystem
 */
// A holder answers the same asker about the same key at most this often.
// Answers now go to the asker alone (sendDirect), not the room, so a short
// interval is enough to stop one asker's repeats from costing each holder.
const RETRIEVE_ANSWER_MIN_INTERVAL_MS = 1_000;
const RETRIEVE_RETRY_ANSWER_MIN_INTERVAL_MS = 250;
// With no local copy, ask again this often until answered: a routed answer
// can be lost on the way.
const RETRIEVE_RETRY_MS = 1_200;
// How long a Get for a key no peer here has waits: before any answers have
// been timed, and at the least once they have.
const RETRIEVE_FIRST_WAIT_MS = 1_500;
const RETRIEVE_MIN_WAIT_MS = 600;
// Bounds on a connect-time digest and on what one digest may push back.
const DIGEST_MAX_ENTRIES = 4_000;
const DIGEST_MAX_PUSHES = 1_000;
/** A digest that cannot be sent yet (a link just up, no route) is tried again this many times, this far apart. */
const DIGEST_SEND_ATTEMPTS = 6;
const DIGEST_RETRY_MS = 500;
/** The spaces a `replicate` prefix covers (frozen records are content-addressed and fetched on demand). */
const REPLICATED_SPACES: StorageSpace[] = ['public', 'user'];

export class PeerPigeonStorage {
  private readonly userId: string;
  private peerId: string;
  private readonly gossip: GossipLike | null;
  private readonly sessionId: string;
  private readonly syncSecret: string;
  private readonly dbName: string;
  private readonly syncFilter: ((space: StorageSpace, key: string, context: StorageSyncFilterContext) => boolean) | null;
  private readonly replicate: string[];
  private readonly storeName = 'records';
  private driver: StorageDriver | null = null;
  private readonly listeners = new Set<ChangeListener>();
  private readonly subscribedKeys = new Set<string>();
  private readonly subscribedEntries = new Map<string, { space: StorageSpace; key: string }>();
  private readonly onDirectMessageBound: GossipDirectListener;
  private readonly onPeerConnectedBound: GossipPeerListener;
  private readonly retrieveAnsweredAt = new Map<string, number>();
  // How long recent Gets took to be answered (ms), newest last.
  private readonly retrieveAnswerTimes: number[] = [];
  private readonly pendingRetrieveRequests = new Map<string, { resolve: (value: StorageRecord | null) => void; timeout: ReturnType<typeof setTimeout> }>();
  private closed = false;
  private readonly moveToServers: boolean;
  private signingKeys: { pub: string; priv: string; qpub?: string; qpriv?: string } | null;
  private readonly required: boolean;
  private readonly qpubOption: StorageOptions['qpubOf'];
  private readonly coverAfterMs: number;
  private readonly ownSigningKeys: { pub: string; priv: string; qpub?: string; qpriv?: string } | null;
  // Storage servers, when there are any (see storage-servers.ts).
  private servers: StorageServerLink | null = null;
  private serverIds: { room: string; seed: string } | null = null;
  private serversReady = false;
  private readonly serverWaitMs: number;
  private readonly owner: string | null;
  private readonly clearers: Set<string>;
  // Settles when the room's servers are first linked, or when the wait for them runs out.
  private serversWait: Promise<void> | null = null;
  private serversWaitDone: (() => void) | null = null;
  private migrating: Promise<void> | null = null;
  /** The room's pages store (pages-storage.md): its records as last folded, and when each server had taken them. */
  private pages: PeerPigeonPages | null = null;
  private pagesSeen: Record<string, number> = {};
  private pagesReadAt = 0;
  private pagesReading: Promise<PeerPigeonPages | null> | null = null;
  /** What the next root written says each server's time was (set by a fold just before it writes). */
  private foldSeen: Record<string, number> = {};
  /** Pages store entries already checked: whether each may be read. */
  private readonly checkedEntries = new Map<string, boolean>();
  /** How much older than the pages store a record must be to count as left out of it (clocks differ). */
  private readonly searchOption: boolean;
  private healMarginMs = 60_000;
  private healEveryMs = 3_600_000;
  private lastRenew = 0;
  private lastHeal = 0;
  private healSeeded = false;
  private folding: Promise<number | null> | null = null;
  private foldTimer: ReturnType<typeof setTimeout> | null = null;
  private lastFold = 0;
  private readonly foldOption: false | { records: number; everyMs: number };
  private readonly onGossipMessageBound: (data: { message: { data: unknown }; local: boolean; fromPeer?: string }) => void;
  private readonly instanceId = `storage-${Math.random().toString(36).slice(2, 11)}`;
  private crossTabChannel: BroadcastChannel | null = null;
  private readonly crossTabSeenNoticeIds = new Set<string>();
  private readonly crossTabStorageEventBound: (event: StorageEvent) => void;
  private readonly crossTabChannelMessageBound: (event: MessageEvent) => void;

  constructor(options: StorageOptions) {
    const userId = String(options.userId ?? '').trim();
    if (!userId) {
      throw new Error('PeerPigeonStorage requires a non-empty userId');
    }

    this.userId = userId;
    this.peerId = String(options.peerId ?? '').trim();
    this.gossip = options.gossip ?? null;
    this.sessionId = String(options.sessionId ?? 'default-session').trim() || 'default-session';
    this.syncSecret = String(options.syncSecret ?? '').trim();
    this.dbName = String(options.dbName ?? 'peerpigeon-storage-v1').trim() || 'peerpigeon-storage-v1';
    this.syncFilter = typeof options.syncFilter === 'function' ? options.syncFilter : null;
    this.replicate = (Array.isArray(options.replicate) ? options.replicate : []).map((p) => String(p)).filter(Boolean);
    this.moveToServers = options.moveToServers !== false;
    this.serverWaitMs = Math.max(0, Number(options.serverWaitMs ?? 8000));
    this.searchOption = options.search === true;
    this.foldOption = options.fold === false ? false : {
      records: Math.max(1, Number(options.fold?.records ?? 200)),
      everyMs: Math.max(1000, Number(options.fold?.everyMs ?? 5 * 60_000)),
    };
    this.owner = String(options.owner ?? '').trim() || null;
    this.clearers = new Set((Array.isArray(options.clearers) ? options.clearers : []).map((k) => String(k).trim()).filter(Boolean));
    this.signingKeys = signerOf(options.signingKeys);
    this.required = options.proofs === 'required';
    this.qpubOption = options.qpubOf;
    this.coverAfterMs = options.coverAfterMs ?? 15_000;
    this.ownSigningKeys = this.signingKeys;
    this.onGossipMessageBound = (data) => {
      this.handleGossipMessage(data).catch(() => {
        // ignore malformed or undecryptable sync messages
      });
    };
    // A retrieve answer, a digest, and whatever a digest pushes back all
    // travel as direct frames. Gossip surfaces those on a separate event,
    // and nothing here listened to it: every directly addressed answer was
    // dropped on arrival and the asker waited out its timeout.
    this.onDirectMessageBound = (data) => {
      const message = data?.message;
      if (!message || typeof message !== 'object') return;
      this.handleGossipMessage({
        message: { data: message.data },
        local: false,
        ...(typeof message.from === 'string' ? { fromPeer: message.from } : {}),
      }).catch(() => {
        // ignore malformed or undecryptable sync messages
      });
    };
    this.onPeerConnectedBound = ({ peerId }) => {
      this.sendDigest(peerId).catch(() => {
        // best effort; the peer's own digest still reaches us
      });
    };
    this.crossTabStorageEventBound = (event: StorageEvent) => {
      this.handleCrossTabStorageEvent(event);
    };
    this.crossTabChannelMessageBound = (event: MessageEvent) => {
      this.handleCrossTabChannelMessage(event);
    };
  }

  async init(): Promise<void> {
    if (this.closed) {
      throw new Error('PeerPigeonStorage is closed');
    }
    if (this.driver) return;

    this.driver = await this.createDriver();
    this.setupCrossTabSync();

    if (this.gossip) {
      this.gossip.on('messageReceived', this.onGossipMessageBound);
      this.gossip.on('directMessageReceived', this.onDirectMessageBound);
      this.gossip.on('peerConnected', this.onPeerConnectedBound);
      // §16.2: a room opened after its peers linked still tells them what it holds.
      for (const peerId of this.gossip.connectedPeers?.() ?? []) {
        this.sendDigest(peerId).catch(() => { /* best effort; the peer's own digest still reaches us */ });
      }
    }
  }

  on(event: 'change', listener: StorageEvents['change']): void {
    if (event !== 'change') return;
    this.listeners.add(listener);
  }

  subscribe(listener: StorageEvents['change']): StorageUnsubscribe {
    this.on('change', listener);
    return () => {
      this.off('change', listener);
    };
  }

  /** Subscribe to remote updates for one exact storage-space/key pair. */
  subscribeKey(space: StorageSpace, key: string): StorageUnsubscribe {
    const normalizedKey = this.normalizeKey(key);
    const subscriptionKey = this.makePk(space, normalizedKey);
    this.subscribedKeys.add(subscriptionKey);
    this.subscribedEntries.set(subscriptionKey, { space, key: normalizedKey });
    return () => this.unsubscribeKey(space, normalizedKey);
  }

  /** Stop accepting remote updates for one exact storage-space/key pair. */
  unsubscribeKey(space: StorageSpace, key: string): void {
    const normalizedKey = this.normalizeKey(key);
    const subscriptionKey = this.makePk(space, normalizedKey);
    this.subscribedKeys.delete(subscriptionKey);
    this.subscribedEntries.delete(subscriptionKey);
  }

  /** Return whether this instance accepts remote updates for a key. */
  isSubscribed(space: StorageSpace, key: string): boolean {
    const normalizedKey = this.normalizeKey(key);
    return this.subscribedKeys.has(this.makePk(space, normalizedKey));
  }

  /** Update the mesh peer ID recorded on subsequent local mutations. */
  setPeerId(peerId: string): void {
    this.peerId = String(peerId ?? '').trim();
  }

  off(event: 'change', listener: StorageEvents['change']): void {
    if (event !== 'change') return;
    this.listeners.delete(listener);
  }

  async put<T = unknown>(space: StorageSpace, key: string, value: T, options: StoragePutOptions = {}): Promise<StorageRecord<T>> {
    if (this.owner && this.signingKeys?.pub !== this.owner) throw new Error('Only its owner writes to this room');
    // A user or frozen record kept on the servers rather than here is fetched first, so its owner
    // (or that it is frozen) is known here and a write that may not change it is refused here.
    if ((space === 'user' || space === 'frozen') && !(await this.requireDriver().get(this.makePk(space, key))) && await this.serversLinked()) {
      await this.readFromServers(space, key);
    }
    const mutation = await this.applyLocalUpsert(space, key, value, options, false);
    await this.listFirst(mutation);
    if (space !== 'private' && !options.silent) {
      await this.broadcastMutation(mutation);
    }
    // §14: a write that waits says how many servers took it, and one that requires them fails without.
    const waits = !!(options.waitForServers || options.requireServers);
    let taken = 0;
    if (space !== 'private') {
      if (waits) { if (await this.serversLinked()) taken = await this.pushToServers(mutation); }
      else void this.pushToServers(mutation);
    }
    if (options.requireServers && taken < 1) {
      throw Object.assign(new Error('No storage server took the write: it is in this node alone'), { code: 'no-servers' });
    }
    const record = (await this.get(space, key)) as StorageRecord<T>;
    return waits && record ? { ...record, servers: taken } : record;
  }

  async putSystem<T = unknown>(space: StorageSpace, key: string, value: T, options: StoragePutOptions = {}): Promise<StorageRecord<T>> {
    if (space !== 'epublic') {
      throw new Error('putSystem is only allowed for epublic space');
    }

    const mutation = await this.applyLocalUpsert(space, key, value, options, true);
    await this.listFirst(mutation);
    await this.broadcastMutation(mutation);
    void this.pushToServers(mutation);
    return (await this.get(space, key)) as StorageRecord<T>;
  }

  async get<T = unknown>(space: StorageSpace, key: string): Promise<StorageRecord<T> | null> {
    const driver = this.requireDriver();
    const pk = this.makePk(space, key);
    let persisted = await driver.get(pk);
    if (!persisted && space !== 'private' && await this.serversLinked()) {
      // Kept on the room's servers rather than here: read it from them. Read here again whatever that
      // says: the servers' own push for the room (on linking) may have brought it a moment before.
      await this.readFromServers(space, this.normalizeKey(key));
      persisted = await driver.get(pk);
    }
    if (!persisted) return null;

    let value: unknown;
    try {
      value = await this.decodeValueForRead(persisted, this.userId);
    } catch {
      // Private records can become undecryptable if they were written by a
      // previous local user identity/session. Treat as missing for this user.
      if (space === 'private') return null;
      throw new Error('Failed to decode storage value');
    }

    return {
      space: persisted.space,
      key: persisted.key,
      value: value as T,
      ownerId: persisted.ownerId,
      modifiedBy: persisted.modifiedBy ?? null,
      signer: persisted.signer ?? null,
      createdAt: persisted.createdAt,
      updatedAt: persisted.updatedAt,
      version: this.normalizeStorageVersion(persisted.version, this.versionSourceToken(persisted.ownerId ?? this.userId)),
    };
  }

  /**
   * The record as the room's storage servers have it now (taken here when it is newer than the copy kept
   * here), else the copy kept here. get() reads the servers only when nothing is kept here, so a page that
   * read a record before goes on seeing that copy until a change reaches it; fetch() asks first.
   */
  async fetch<T = unknown>(space: StorageSpace, key: string): Promise<StorageRecord<T> | null> {
    if (space !== 'private' && await this.serversLinked()) await this.readFromServers(space, this.normalizeKey(key));
    return this.get<T>(space, key);
  }

  async retrieve<T = unknown>(space: StorageSpace, key: string, options: StorageRetrieveOptions = {}): Promise<StorageRecord<T> | null> {
    const normalizedKey = this.normalizeKey(key);
    // An explicit network Get is also the subscription boundary for future
    // remote changes to this exact key.
    this.subscribeKey(space, normalizedKey);
    const existing = await this.get<T>(space, normalizedKey);
    if (space === 'private') return existing;
    if (!this.gossip) return existing;

    const reqId = `${this.makeMutationId(this.userId)}-req`;
    const request: StorageRetrieveRequest = {
      __ppType: 'pp-storage-req-v1',
      reqId,
      space,
      key: normalizedKey,
      actorId: this.userId,
      timestamp: Date.now(),
      ...(this.peerId ? { origin: this.peerId } : {}),
    };

    const fullTimeoutMs = Math.max(100, Math.floor(Number(options.timeoutMs ?? 2000)));
    // With a local copy, answer at once from it (a subscribed key's copy is
    // kept current by pushes; any copy is what this peer last saw). The
    // request still goes out, and a newer answer that arrives is applied and
    // announced as a change, so the caller sees it a moment later. Only a
    // key with no local copy waits on the network, for the first answer.
    if (existing) {
      void this.broadcastSyncPayload(request).catch(() => {});
      return existing;
    }
    // Nobody can answer "I don't have it", so a missing key is silence. Wait
    // only as long as answers have recently taken (twice the slowest of the
    // last few, at least RETRIEVE_MIN_WAIT_MS), not the whole timeout. An
    // answer that comes later is still applied and announced as a change.
    const timeoutMs = Math.min(fullTimeoutMs, this.expectedAnswerMs());
    const askedAt = Date.now();

    return await new Promise<StorageRecord<T> | null>(async (resolve) => {
      const timeout = setTimeout(async () => {
        this.pendingRetrieveRequests.delete(reqId);
        const latest = await this.get<T>(space, normalizedKey);
        done(latest);
      }, timeoutMs);

      let retry: ReturnType<typeof setInterval> | null = null;
      const done = (value: StorageRecord<T> | null) => {
        if (retry) clearInterval(retry);
        resolve(value);
      };
      this.pendingRetrieveRequests.set(reqId, {
        resolve: (value) => {
          if (value) this.noteAnswerTime(Date.now() - askedAt);
          done(value as StorageRecord<T> | null);
        },
        timeout,
      });

      await this.broadcastSyncPayload(request);
      retry = setInterval(() => {
        if (!this.pendingRetrieveRequests.has(reqId)) { if (retry) clearInterval(retry); return; }
        void this.broadcastSyncPayload({ ...request, timestamp: Date.now(), retry: true }).catch(() => {});
      }, Math.min(RETRIEVE_RETRY_MS, Math.max(300, Math.floor(timeoutMs / 2))));
      (retry as { unref?: () => void }).unref?.();
    });
  }

  /** How long to wait for a Get's answer: twice the slowest recent answer, within bounds. */
  private expectedAnswerMs(): number {
    if (this.retrieveAnswerTimes.length < 3) return RETRIEVE_FIRST_WAIT_MS;
    return Math.max(RETRIEVE_MIN_WAIT_MS, 2 * Math.max(...this.retrieveAnswerTimes));
  }

  private noteAnswerTime(ms: number): void {
    this.retrieveAnswerTimes.push(ms);
    if (this.retrieveAnswerTimes.length > 8) this.retrieveAnswerTimes.shift();
  }

  async delete(space: StorageSpace, key: string): Promise<boolean> {
    if (this.owner && this.signingKeys?.pub !== this.owner) throw new Error('Only its owner writes to this room');
    const mutation = await this.applyLocalDelete(space, key, false);
    if (!mutation) return false;
    await this.listFirst(mutation);

    if (space !== 'private') {
      await this.broadcastMutation(mutation);
      void this.pushToServers(mutation);
    }
    return true;
  }

  async deleteSystem(space: StorageSpace, key: string): Promise<boolean> {
    if (space !== 'epublic') {
      throw new Error('deleteSystem is only allowed for epublic space');
    }

    const mutation = await this.applyLocalDelete(space, key, true);
    if (!mutation) return false;
    await this.listFirst(mutation);

    await this.broadcastMutation(mutation);
    void this.pushToServers(mutation);
    return true;
  }

  async list(space: StorageSpace): Promise<StorageRecord[]> {
    const driver = this.requireDriver();
    // The wait for the servers (some seconds on a peer that just joined) comes before reading what is
    // kept here: a record that arrives during it is then in the list, not lost between the two.
    const linked = space !== 'private' && await this.serversLinked();
    const persisted = await driver.listBySpace(space);
    if (linked) {
      // And what the room's servers keep that is not here (records moved to them).
      const here = new Set(persisted.map((r) => r.key));
      for (const record of await this.listFromServers(space)) if (!here.has(record.key)) persisted.push(record);
    }

    const out: StorageRecord[] = [];
    for (const record of persisted) {
      let value: unknown;
      try {
        value = await this.decodeValueForRead(record, this.userId);
      } catch {
        // Skip unreadable private records from old local identities.
        if (record.space === 'private') continue;
        throw new Error('Failed to decode storage value');
      }

      out.push({
        space: record.space,
        key: record.key,
        value,
        ownerId: record.ownerId,
        modifiedBy: record.modifiedBy ?? null,
        signer: record.signer ?? null,
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
        version: this.normalizeStorageVersion(record.version, this.versionSourceToken(record.ownerId ?? this.userId)),
      });
    }

    out.sort((a, b) => a.key.localeCompare(b.key));
    return out;
  }

  /**
   * A space's records a page at a time, in key order: those after `after` (a key), at most `limit`.
   * With the room's pages store (pages-storage.md) only the pages-store pages that page needs are read, plus what the servers
   * took after the pages store; without one, the whole space is read, as list() does. next: the key to ask
   * after for the following page, or null at the end.
   */
  async listPage(space: StorageSpace, options: { after?: string; limit?: number } = {}): Promise<{ records: StorageRecord[]; next: string | null }> {
    const limit = Math.max(1, Math.min(1000, Math.floor(Number(options.limit) || 50)));
    const after = typeof options.after === 'string' ? options.after : null;
    const pages = PAGES_SPACES.includes(space) && space !== 'private' && await this.serversLinked() ? await this.roomPages().catch(() => null) : null;
    if (!pages) {
      const all = (await this.list(space)).filter((r) => after === null || r.key > after);
      return { records: all.slice(0, limit), next: all.length > limit ? all[limit - 1].key : null };
    }
    const recent = await this.recentOf(space);
    const persisted = new Map<string, PersistedRecord | null>();
    let more = false;
    try {
      const prefix = `${space} `;
      let n = 0;
      for await (const [, m] of pages.range<StorageMutation>({ prefix, ...(after !== null ? { gt: prefix + after } : {}), limit: limit + recent.size + 1 })) {
        if (++n > limit + recent.size) { more = true; break; }
        if (this.isStorageMutation(m) && m.space === space && !recent.has(m.key) && await this.pagesEntryOk(m)) persisted.set(m.key, m.op === 'upsert' && m.record ? { ...m.record, pk: this.makePk(space, m.key), updatedAt: m.timestamp } : null);
      }
    } catch {
      const all = (await this.list(space)).filter((r) => after === null || r.key > after);
      return { records: all.slice(0, limit), next: all.length > limit ? all[limit - 1].key : null };
    }
    for (const [key, m] of recent) if (after === null || key > after) persisted.set(key, m.op === 'upsert' && m.record ? { ...m.record, pk: this.makePk(space, key), updatedAt: m.timestamp } : null);
    // What is kept here and newer (a change of this peer's not on the servers yet).
    const driver = this.requireDriver();
    const keys = [...persisted.keys()].sort();
    const records: StorageRecord[] = [];
    for (const key of keys) {
      if (records.length === limit) { more = true; break; }
      const here = await driver.get(this.makePk(space, key));
      const p = here && (!persisted.get(key) || here.updatedAt >= persisted.get(key)!.updatedAt) ? here : persisted.get(key);
      if (!p) continue;
      const r = await this.recordOf(p).catch(() => null);
      if (r) records.push(r);
    }
    return { records, next: more && records.length ? records[records.length - 1].key : null };
  }

  /**
   * Full text search over a space's values: words in any order, "a phrase", a word's start (lov*). Best
   * first. Uses the room's pages store's index where the room has one (search: true), and reads the rest:
   * what the servers took after the pages store, and, for a room without an indexed pages store, everything.
   */
  async search<T = unknown>(space: StorageSpace, query: string, options: { limit?: number } = {}): Promise<StorageSearchHit<T>[]> {
    const limit = Math.max(1, Math.min(1000, Math.floor(Number(options.limit) || 20)));
    const pages = PAGES_SPACES.includes(space) && await this.serversLinked() ? await this.roomPages().catch(() => null) : null;
    const indexed = pages ? ((await pages.stats().catch(() => null))?.search ?? false) : false;
    const hits: StorageSearchHit<T>[] = [];
    const taken = new Set<string>();
    // What isn't in the pages store's index (or everything, without one): searched here, in a pages store in memory.
    let rest: StorageRecord[];
    if (pages && indexed) {
      const recent = await this.recentOf(space);
      try {
        const found = await pages.search<StorageMutation>(query, { limit: limit + recent.size, values: true });
        for (const h of found.hits) {
          const m = h.value;
          if (!m || !this.isStorageMutation(m) || m.space !== space || recent.has(m.key) || m.op !== 'upsert' || !m.record || !(await this.pagesEntryOk(m))) continue;
          const r = await this.recordOf({ ...m.record, pk: this.makePk(space, m.key), updatedAt: m.timestamp }).catch(() => null);
          if (r) { hits.push({ ...(r as StorageRecord<T>), score: h.score }); taken.add(r.key); }
        }
        rest = [];
        for (const m of recent.values()) {
          if (m.op !== 'upsert' || !m.record) continue;
          const r = await this.recordOf({ ...m.record, pk: this.makePk(space, m.key), updatedAt: m.timestamp }).catch(() => null);
          if (r) rest.push(r);
        }
      } catch { rest = await this.list(space); hits.length = 0; taken.clear(); }
    } else {
      rest = await this.list(space);
    }
    if (rest.length) {
      const blobs = new Map<string, Uint8Array>();
      const roots = new Map<string, unknown>();
      const memory = new PeerPigeonPages(
        { put: async (_s, k, v) => { roots.set(k, v); }, get: async (_s, k) => (roots.has(k) ? { value: roots.get(k) } : null) },
        { putBlob: async (b) => { blobs.set([...new Uint8Array(await subtle().digest('SHA-256', b as BufferSource))].map((x) => x.toString(16).padStart(2, '0')).join(''), b); return 1; }, getBlob: async (h) => blobs.get(h) ?? null },
        { name: 'search', search: true },
      );
      await memory.setMany(rest.filter((r) => !taken.has(r.key)).map((r) => [r.key, r.value] as [string, unknown]));
      const found = await memory.search(query, { limit });
      const byKey = new Map(rest.map((r) => [r.key, r]));
      for (const h of found.hits) { const r = byKey.get(h.key); if (r) hits.push({ ...(r as StorageRecord<T>), score: h.score }); }
    }
    return hits.sort((a, b) => b.score - a.score).slice(0, limit);
  }

  /** The newest change to each of a space's keys that the servers took after the room's pages store. */
  private async recentOf(space: StorageSpace): Promise<Map<string, StorageMutation>> {
    const out = new Map<string, StorageMutation>();
    if (!this.servers || !this.serverIds) return out;
    const { tag } = await this.slotOf(space, '');
    const { recs } = await this.servers.listSince(this.serverIds.room, tag, this.pagesSeen);
    for (const rec of recs) {
      const m = await this.decryptSyncEnvelope(rec.blob as CipherPayload);
      if (!this.isStorageMutation(m) || m.space !== space) continue;
      const had = out.get(m.key);
      if (!had || had.timestamp < m.timestamp) out.set(m.key, m);
    }
    return out;
  }

  /** A record as list() gives it. */
  private async recordOf(record: PersistedRecord): Promise<StorageRecord> {
    return {
      space: record.space,
      key: record.key,
      value: await this.decodeValueForRead(record, this.userId),
      ownerId: record.ownerId,
      modifiedBy: record.modifiedBy ?? null,
      signer: record.signer ?? null,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      version: this.normalizeStorageVersion(record.version, this.versionSourceToken(record.ownerId ?? this.userId)),
    };
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    if (this.foldTimer) { clearTimeout(this.foldTimer); this.foldTimer = null; }
    if (this.coverTimer) { clearTimeout(this.coverTimer); this.coverTimer = null; }
    this.servers = null;
    this.serversReady = false;
    this.serversWaitDone?.();

    if (this.gossip) {
      this.gossip.off('messageReceived', this.onGossipMessageBound);
      this.gossip.off('directMessageReceived', this.onDirectMessageBound);
      this.gossip.off('peerConnected', this.onPeerConnectedBound);
    }

    this.driver?.close();
    this.driver = null;
    this.teardownCrossTabSync();
    this.listeners.clear();
    this.subscribedKeys.clear();
    this.subscribedEntries.clear();
    for (const pending of this.pendingRetrieveRequests.values()) {
      clearTimeout(pending.timeout);
      pending.resolve(null);
    }
    this.pendingRetrieveRequests.clear();
  }

  // ---------------------------------------------------------------- signing

  /** Who this node acts as in a space: its signing key when it signs (a user record's owner), else its user id. */
  private actorFor(space: StorageSpace): string {
    return this.signingKeys && space !== 'private' ? this.signingKeys.pub : this.userId;
  }

  /** The id records this node owns carry: its signing key when it signs, else its user id. */
  ownerIdentity(): string {
    return this.signingKeys?.pub ?? this.userId;
  }

  /** What a signature covers: everything a record says, but where it is kept. */
  private signedText(op: 'upsert' | 'delete', r: Pick<PersistedRecord, 'space' | 'key' | 'ownerId' | 'value' | 'version' | 'updatedAt'>): string {
    return JSON.stringify(['pp-storage-signed-v1', op, r.space, r.key, r.ownerId ?? null, r.value ?? null, r.version, r.updatedAt]);
  }

  /** The key that signed a change, if its signature holds (and an upsert's time is its record's); else null. */
  private async verifiedSigner(mutation: StorageMutation, from: string[] = []): Promise<string | null> {
    try {
      if (mutation.op === 'delete') {
        if (typeof mutation.signer !== 'string' || typeof mutation.sig !== 'string') return null;
        const existing = await this.requireDriver().get(this.makePk(mutation.space, mutation.key));
        const text = this.signedText('delete', { space: mutation.space, key: mutation.key, ownerId: existing?.ownerId ?? mutation.ownerId ?? null, value: null, version: 0, updatedAt: mutation.timestamp });
        return (await verifyMessage(text, mutation.sig, mutation.signer)) && await this.provenEnough(mutation, text, from) ? mutation.signer : null;
      }
      const r = mutation.record;
      if (!r || typeof r.signer !== 'string' || typeof r.sig !== 'string') return null;
      if (r.updatedAt !== mutation.timestamp || r.space !== mutation.space || r.key !== mutation.key) return null;
      const text = this.signedText('upsert', r);
      return (await verifyMessage(text, r.sig, r.signer)) && await this.provenEnough(mutation, text, from) ? r.signer : null;
    } catch {
      return null;
    }
  }

  // ---------------------------------------------------------------- what a person wrote (§20)

  /** A change's entry in its writer's list (§20.1). */
  private async entryOf(space: StorageSpace, key: string, text: string, at: number): Promise<WroteItem> {
    const { room, seed } = this.serverIds ?? await this.idsOf();
    const k = space === 'user' || this.owner
      ? await wroteSlotKey(room, (await this.slotOf(space, key)).slot)
      : await wroteHash(`${seed}:wrote:${space}:${key}`);
    return { k, v: await wroteHash(`${seed}\n${text}`), at };
  }

  /** The lists read and written here: over the servers' link, or by the mesh alone. */
  private book(): WroteBook {
    if (this.servers) return WroteBook.of(this.servers);
    const on = this.gossip ?? this;
    let link = meshOnly.get(on);
    if (!link) meshOnly.set(on, (link = noServers(new MemoryBlobCache())));
    return WroteBook.of(link);
  }

  // The mesh (§20.10)

  private readonly wroteAsks = new Map<string, (a: WroteAnswer) => void>();
  private readonly silent = new Map<string, number>();

  /** The peers a message came by: the neighbour that passed it on, then the peer it is from. */
  private cameBy(data: { message: { sender?: string }; fromPeer?: string }): string[] {
    return [...new Set([data.fromPeer, data.message.sender])].filter((p): p is string => typeof p === 'string' && !!p && p !== this.peerId);
  }

  private isWroteAsk(v: unknown): v is WroteAsk {
    const a = v as WroteAsk | null;
    return a?.__ppType === 'pp-storage-wrote-req-v1' && typeof a.req === 'string' && a.req.length <= 128 && typeof a.origin === 'string' && !!a.origin && typeof a.list === 'string' && LIST_ID.test(a.list);
  }
  private isWroteAnswer(v: unknown): v is WroteAnswer {
    const a = v as WroteAnswer | null;
    return a?.__ppType === 'pp-storage-wrote-res-v1' && typeof a.req === 'string';
  }

  private askWrote(send: (envelope: SyncEnvelope) => boolean, q: Omit<WroteAsk, '__ppType' | 'req' | 'actorId' | 'origin'>, enough: (a: WroteAnswer) => boolean = () => true): Promise<WroteAnswer | null> {
    const req = `${this.makeMutationId(this.userId)}-wrote`;
    return new Promise((resolve) => {
      const done = (a: WroteAnswer | null) => { clearTimeout(timer); this.wroteAsks.delete(req); resolve(a); };
      let timer = setTimeout(() => done(null), WROTE_ASK_MS), first = true;
      this.wroteAsks.set(req, (a) => {
        if (enough(a)) return done(a);
        if (first) { first = false; clearTimeout(timer); timer = setTimeout(() => done(a), WHO_GRACE_MS); }
      });
      this.syncEnvelope({ __ppType: 'pp-storage-wrote-req-v1', req, actorId: this.userId, origin: this.peerId, ...q } as unknown as StorageSyncPayload)
        .then((e) => { if (!send(e)) done(null); }).catch(() => done(null));
    });
  }

  private meshOf(peers: string[]): WroteMesh | null {
    if (!peers.length || !this.gossip?.sendDirect || !this.peerId) return null;
    return {
      peers,
      ask: async (peer, list, q) => {
        if ((this.silent.get(peer) ?? 0) > Date.now()) return null;
        let sent = false;
        const a = await this.askWrote((e) => (sent = this.gossip!.sendDirect!(peer, e) !== null), { list, ...q });
        if (!a) {
          if (sent) { this.silent.set(peer, Date.now() + WROTE_SILENT_MS); if (this.silent.size > 500) this.silent.delete(this.silent.keys().next().value as string); }
          return null;
        }
        const blobs: Record<string, Uint8Array> = {};
        for (const [address, d] of Object.entries(a.blobs ?? {}).slice(0, 4)) if (typeof d === 'string') { try { blobs[address] = fromB64(d); } catch { /* not base64 */ } }
        return { roots: Array.isArray(a.roots) ? a.roots : [], blobs };
      },
    };
  }

  private async answerWrote(ask: WroteAsk): Promise<void> {
    if (ask.origin === this.peerId || !this.gossip?.sendDirect) return;
    void this.ownList(); // so it is found, also before this visit's first write
    if (isWroteKeys(this.signingKeys) && ask.list === await wroteRoomOf(this.signingKeys.pub, this.signingKeys.qpub)) await this.listUnlisted(false);
    const list = this.book().list(ask.list);
    const answer: WroteAnswer = { __ppType: 'pp-storage-wrote-res-v1', req: ask.req, actorId: this.userId, from: this.peerId };
    if (ask.who) {
      if (!list?.held) return;
      answer.holds = true;
    } else if (Array.isArray(ask.addrs)) {
      answer.blobs = {};
      for (const address of ask.addrs.slice(0, 4)) {
        const sealed = typeof address === 'string' && LIST_ID.test(address) ? await this.book().page(address) : null;
        if (sealed) answer.blobs[address] = toB64(sealed);
      }
    } else answer.roots = await list?.give(ask.have && typeof ask.have === 'object' ? ask.have : {}) ?? [];
    this.gossip.sendDirect(ask.origin, await this.syncEnvelope(answer as unknown as StorageSyncPayload));
  }

  /** Peers on the mesh that have this list, a few at most. */
  private async whoHas(list: string): Promise<string[]> {
    if (!this.gossip || !this.peerId) return [];
    // Several devices of the writer can each have a part (§20.10): those that answer soon after the first count too.
    const peers = new Set<string>();
    await this.askWrote((e) => { this.gossip!.broadcast(e); return true; }, { list, who: 1 }, (a) => {
      if (a.holds && typeof a.from === 'string' && a.from) peers.add(a.from);
      return peers.size >= WHO_PEERS;
    });
    return [...peers];
  }

  /** This person's own list, when they have post-quantum keys. */
  private ownList(): WroteList | null {
    return isWroteKeys(this.signingKeys) ? this.book().writer(this.signingKeys) : null;
  }

  private unlistedPk(pub: string, k: string): string { return `__unlisted:${pub}:${k}`; }

  /**
   * Puts a change this node just signed in its person's list (§20.3). Resolves once this device has it kept, and
   * can give it to a peer that asks (§20.10); the list on the servers follows.
   */
  private async listWritten(mutation: StorageMutation): Promise<void> {
    const keys = this.signingKeys;
    if (!isWroteKeys(keys) || mutation.space === 'private') return;
    const text = mutation.op === 'delete'
      ? this.signedText('delete', { space: mutation.space, key: mutation.key, ownerId: mutation.ownerId ?? null, value: null, version: 0, updatedAt: mutation.timestamp })
      : this.signedText('upsert', mutation.record!);
    const item = await this.entryOf(mutation.space, mutation.key, text, mutation.timestamp);
    const row: UnlistedRow = { pk: this.unlistedPk(keys.pub, item.k), space: UNLISTED_SPACE, key: item.k, v: item.v, at: item.at, pub: keys.pub, qpub: keys.qpub };
    await this.requireDriver().put(row as unknown as PersistedRecord);
    void this.ownList()?.add([this.asItem(row)]).catch(() => {});
  }

  private asItem(row: UnlistedRow): WroteItem {
    return { k: row.key, v: row.v, at: row.at, done: () => {
      void (async () => {
        const kept = await this.driver?.get(row.pk) as unknown as UnlistedRow | null | undefined;
        if (kept && kept.at === row.at && kept.v === row.v) await this.driver?.delete(row.pk);
      })().catch(() => {});
    } };
  }

  /** The change kept for its list before it goes out in `required` (§20.7), beside it otherwise. */
  private async listFirst(mutation: StorageMutation): Promise<void> {
    const listed = this.listWritten(mutation).catch(() => {});
    this.listing = this.listing.then(() => listed);
    if (this.required) await listed;
  }
  private listing: Promise<unknown> = Promise.resolve();

  /** Once all this node signed so far is in its person's list on the servers (false: no server took that). */
  private async listed(): Promise<boolean> {
    await this.listing;
    return await this.ownList()?.settled() ?? false;
  }

  /** What was written while no server could be reached, or in a visit that ended first, goes in the list now. */
  private async listUnlisted(wait = true): Promise<void> {
    const list = this.ownList();
    if (!list) return;
    const rows = (await this.requireDriver().listBySpace(UNLISTED_SPACE)) as unknown as UnlistedRow[];
    const mine = rows.filter((r) => r.pub === list.pub && r.qpub === list.qpub);
    if (!mine.length) return;
    const added = list.add(mine.map((r) => this.asItem(r)));
    if (wait) await added; else void added.catch(() => {});
  }

  /**
   * §20.13: what this person wrote in this room before they had a list, put in it as the servers hold it now: in
   * their own room all of it, in any other what this device keeps or noted that it wrote. Done once for each list on
   * a device; by itself, `coverAfterMs` after the room's servers link, so an app calls it only for a room it opens
   * briefly. Resolves with how many it listed, or null when it can't be done now (no keys, no server, `required`).
   */
  async coverWritten(): Promise<number | null> {
    return (this.covering ??= this.coverNow().catch(() => null).finally(() => { this.covering = null; }));
  }
  private covering: Promise<number | null> | null = null;
  private coverTimer: ReturnType<typeof setTimeout> | null = null;

  private scheduleCover(): void {
    if (this.coverTimer || this.required || this.coverAfterMs < 0 || !isWroteKeys(this.signingKeys)) return;
    this.coverTimer = setTimeout(() => { this.coverTimer = null; if (!this.closed) void this.coverWritten(); }, this.coverAfterMs);
    (this.coverTimer as { unref?: () => void }).unref?.();
  }

  private async coverNow(): Promise<number | null> {
    const list = this.ownList(), me = this.signingKeys?.pub;
    // Never in `required`: by then a record signed with the classic key alone may be a forgery.
    if (!list || !me || this.required || !this.servers || !this.serverIds || !this.serversUp()) return null;
    const pk = `__covered:${await wroteRoomOf(list.pub, list.qpub)}`;
    if (await this.requireDriver().get(pk)) return 0;
    const now = this.owner ? (this.owner === me ? await this.ownedNow() : []) : await this.writtenNow(me);
    if (!now || this.closed || this.signingKeys?.pub !== me) return null;
    const items: WroteItem[] = [];
    for (const m of now) {
      const text = m.op === 'delete'
        ? this.signedText('delete', { space: m.space, key: m.key, ownerId: m.ownerId ?? null, value: null, version: 0, updatedAt: m.timestamp })
        : this.signedText('upsert', m.record!);
      items.push(await this.entryOf(m.space, m.key, text, m.timestamp));
    }
    if (items.length && !(await list.add(items))) return null;
    if (this.closed) return items.length;
    await this.requireDriver().put({ pk, space: COVERED_SPACE, key: pk, at: Date.now() } as unknown as PersistedRecord);
    return items.length;
  }

  /** The newest change the servers hold of each record of this person's own room; null when they could not all be read. */
  private async ownedNow(): Promise<StorageMutation[] | null> {
    const newest = new Map<string, StorageMutation>();
    const take = async (m: unknown): Promise<void> => {
      if (!this.isStorageMutation(m) || m.space === 'private' || !(await this.entryOk(m))) return;
      const k = `${m.space} ${m.key}`, had = newest.get(k);
      if (!had || had.timestamp < m.timestamp) newest.set(k, m);
    };
    const pages = await this.roomPages();
    let since: Record<string, number> = {};
    if (pages) { for await (const [, m] of pages.range<StorageMutation>()) { if (this.closed) return null; await take(m); } since = { ...this.pagesSeen }; }
    for (const space of ['public', 'user', 'frozen', 'epublic'] as StorageSpace[]) {
      const { tag } = await this.slotOf(space, '');
      // Write-once records are in no pages store: all of them, as a listing reads them.
      const got = await this.servers!.listSince(this.serverIds!.room, tag, PAGES_SPACES.includes(space) ? since : {});
      if (!Object.keys(got.now).length) return null;
      for (const rec of got.recs) if (this.closed) return null; else await take(await this.decryptSyncEnvelope(rec.blob as CipherPayload));
    }
    // A fold can have left an older one in the pages store: where this device has a newer one of its own, or a delete,
    // the servers are asked for that record itself.
    const out: StorageMutation[] = [];
    for (const m of newest.values()) {
      const mine = await this.requireDriver().get(this.makePk(m.space, m.key));
      const gone = await this.tombstoneOf(m.space, m.key);
      const newer = Math.max(mine?.updatedAt ?? 0, gone?.at ?? 0) > m.timestamp;
      const exact = newer ? await this.heldNow(m.space, m.key) : m;
      if (exact) out.push(exact);
    }
    return out;
  }

  /** Of a room with no owner: the change the servers hold now of each record this device keeps or noted as its own, where that is theirs still. */
  private async writtenNow(me: string): Promise<StorageMutation[]> {
    const driver = this.requireDriver(), keys = new Map<string, [StorageSpace, string]>();
    for (const space of ['public', 'user', 'frozen', 'epublic'] as StorageSpace[]) {
      for (const r of await driver.listBySpace(space)) if (r.signer === me) keys.set(`${space} ${r.key}`, [space, r.key]);
    }
    for (const row of (await driver.listBySpace(WRITTEN_SPACE)) as unknown as WrittenRow[]) keys.set(`${row.wrote} ${row.key}`, [row.wrote, row.key]);
    const out: StorageMutation[] = [], all = [...keys.values()];
    for (let i = 0; i < all.length && !this.closed; i += COVER_LANES) {
      for (const m of await Promise.all(all.slice(i, i + COVER_LANES).map(([space, key]) => this.heldNow(space, key)))) {
        if (m && (m.op === 'delete' ? m.signer : m.record?.signer) === me) out.push(m);
      }
    }
    return out;
  }

  /** The newest change the servers hold of one record, when its signature holds; else null. */
  private async heldNow(space: StorageSpace, key: string): Promise<StorageMutation | null> {
    if (!this.servers || !this.serverIds) return null;
    const rec = await this.servers.get(this.serverIds.room, (await this.slotOf(space, key)).slot).catch(() => null);
    const m = rec ? await this.decryptSyncEnvelope(rec.blob as CipherPayload).catch(() => null) : null;
    return this.isStorageMutation(m) && m.space === space && m.key === key && await this.entryOk(m) ? m : null;
  }

  /** Whether what this node signed here before it kept a list is put in it: its own records, as this device keeps them. */
  async listOwn(): Promise<number> {
    const list = this.ownList();
    if (!list) return 0;
    const items: WroteItem[] = [];
    for (const space of ['public', 'user', 'frozen', 'epublic'] as StorageSpace[]) {
      for (const r of await this.requireDriver().listBySpace(space)) {
        if (r.signer === list.pub) items.push(await this.entryOf(space, r.key, this.signedText('upsert', r), r.updatedAt));
      }
    }
    return items.length && await list.add(items) ? items.length : 0;
  }

  /** A key's post-quantum half, from this node's own pair or from whoever the app trusts (qpubOf); null when not known. */
  private async qpubFor(pub: string): Promise<string | null> {
    const own = this.signingKeys?.pub === pub ? this.signingKeys.qpub : undefined;
    const qpub = own ?? await Promise.resolve(this.qpubOption?.(pub)).catch(() => null);
    return typeof qpub === 'string' && qpub ? qpub : null;
  }

  private async prove(signer: string, space: StorageSpace, key: string, text: string, at: number, from: string[] = [], ask = false): Promise<Proof> {
    const qpub = await this.qpubFor(signer);
    if (!qpub) return 'unknown';
    const { k, v } = await this.entryOf(space, key, text, at);
    const list = this.book().reader(signer, qpub);
    const by = (peers: string[]) => { const via = this.meshOf(peers); return via ? { via, first: true } : undefined; };
    // It came by the mesh: those it came by first (§20.10).
    if (from.length) return list.holds(k, v, at, by(from));
    // Asked by the app: the servers when there are any, else, and then, whoever on the mesh has the list.
    const up = this.serversUp();
    const said = up ? await list.holds(k, v, at) : 'unknown';
    if (said === 'proven' || !ask) return up ? said : list.holds(k, v, at);
    const mesh = by(await this.whoHas(await wroteRoomOf(signer, qpub)));
    if (!mesh) return up ? said : list.holds(k, v, at);
    const near = await list.holds(k, v, at, mesh);
    return near === 'proven' || !up ? near : said;
  }

  /** §20.7: in `required`, a change its writer's list does not prove counts as one with a bad signature. */
  private async provenEnough(m: StorageMutation, text: string, from: string[]): Promise<boolean> {
    if (!this.required) return true;
    return (await this.prove((m.op === 'delete' ? m.signer : m.record?.signer)!, m.space, m.key, text, m.timestamp, from)) === 'proven';
  }

  /**
   * Whether the record here (or on the room's servers) is proven by its writer's list, with a post-quantum
   * signature (§20.6). 'unknown' when there is no way to tell; only 'proven' proves anything.
   */
  async proof(space: StorageSpace, key: string): Promise<Proof> {
    const k = this.normalizeKey(key);
    if (space === 'private' || !(await this.get(space, k))) return 'unknown';
    const r = await this.requireDriver().get(this.makePk(space, k));
    if (!r?.signer || !r.sig) return 'unknown';
    const text = this.signedText('upsert', r);
    if (!(await verifyMessage(text, r.sig, r.signer).catch(() => false))) return 'unproven';
    return this.prove(r.signer, space, k, text, r.updatedAt, [], true);
  }

  // ---------------------------------------------------------------- servers

  /**
   * Uses storage servers (a link from storage-servers.ts) for this room: its
   * records go to the room's closest servers, the ones already here are moved
   * to them once they are there, and changes others make arrive from them.
   */
  async attachServers(link: StorageServerLink): Promise<void> {
    this.expectServers();
    const { room, seed } = await this.idsOf();
    this.servers = link;
    this.serverIds = { room, seed };
    link.on((event) => {
      if (this.closed || this.servers !== link) return;
      if (event.type === 'servers' && event.room === room) {
        const ready = event.servers.length > 0;
        const cameUp = ready && !this.serversReady;
        this.serversReady = ready;
        if (ready) this.serversWaitDone?.();
        if (cameUp) {
          void this.listUnlisted().catch(() => {});
          void this.migrateToServers().catch(() => {});
          void this.pullFromServers().catch(() => {});
          this.scheduleFold();
          this.scheduleCover();
        }
      } else if (event.type === 'changed' && event.rec.room === room) {
        void this.applyServerRecord(event.rec, false).catch(() => {});
      } else if (event.type === 'cleared' && event.room === room) {
        void this.applyServerClear(event).catch(() => {});
      }
    });
    link.keep(room, await visitorOf(room, this.ownerIdentity()));
    // The link may have found the room's servers already (a storage made again, on a link kept from
    // before): the event that said so has passed, so take them as they are now.
    if (link.serversFor(room).length > 0 && !this.serversReady) {
      this.serversReady = true;
      this.serversWaitDone?.();
      void this.listUnlisted().catch(() => {});
      void this.migrateToServers().catch(() => {});
      void this.pullFromServers().catch(() => {});
      this.scheduleFold();
      this.scheduleCover();
    }
  }

  /**
   * The room's servers came up: what they keep under the prefixes this node
   * replicates, or of keys it watches, comes here (as changes, so a page
   * showing them updates). A peer whose servers linked only after its first
   * read (a new browser, slow to reach them) gets the room's records all the same.
   */
  private async pullFromServers(): Promise<void> {
    if (!this.servers || !this.serverIds) return;
    // §15.1: from the room's pages store, only the pages under what this node replicates or watches, then
    // what the servers took after it was folded. Listing every record of the room instead filled the link
    // to the server for seconds after a page linked (10 s on 4G for PigeonChess), and every other ask to
    // that server (a name check, a save) waited behind it or timed out.
    const pages = await this.roomPages().catch(() => null);
    for (const space of ['public', 'user'] as StorageSpace[]) {
      if (this.closed) return;
      const watched = [...this.subscribedKeys].filter((pk) => pk.startsWith(`${space}:`)).map((pk) => pk.slice(space.length + 1));
      // §15.2: nothing replicated or watched in this space, nothing to bring in.
      if (!this.replicate.length && !watched.length) continue;
      const newest = new Map<string, StorageMutation>();
      const take = async (m: unknown) => {
        if (!this.isStorageMutation(m) || m.space !== space || !this.usesLocally(space, m.key)) return;
        const had = newest.get(m.key);
        if (!had || had.timestamp < m.timestamp) newest.set(m.key, m);
      };
      let since: Record<string, number> = {};
      if (pages) {
        try {
          for (const prefix of this.replicate) {
            for await (const [, m] of pages.range<StorageMutation>({ prefix: `${space} ${prefix}` })) {
              if (this.isStorageMutation(m) && await this.pagesEntryOk(m)) await take(m);
            }
          }
          const got = await pages.getMany<StorageMutation>(watched.map((key) => `${space} ${key}`));
          for (const m of got) if (m && this.isStorageMutation(m) && await this.pagesEntryOk(m)) await take(m);
          since = this.pagesSeen;
        } catch { newest.clear(); since = {}; }
      }
      const { tag } = await this.slotOf(space, '');
      const { recs } = await this.servers.listSince(this.serverIds.room, tag, since);
      for (const rec of recs) await take(await this.decryptSyncEnvelope(rec.blob as CipherPayload).catch(() => null));
      for (const mutation of newest.values()) {
        if (this.closed) return;
        await this.applyRemoteMutation(mutation).catch(() => false);
      }
    }
  }

  /**
   * The owner erasing this owned room from its storage servers: every record of it they keep (and its
   * deletes) goes for good, not set aside, signed with the owner's key. Pages reading the room drop it.
   * How many records went; null when no server could be asked or none took it (an older server, say).
   */
  async eraseFromServers(waitMs = 6_000): Promise<number | null> {
    if (!this.owner || !this.servers || !this.serverIds || this.signingKeys?.pub !== this.owner) return null;
    const keys = this.signingKeys, priv = keys.priv;
    const hybrid = isWroteKeys(keys) ? { qpub: keys.qpub, sign: (text: string) => signMessage(text, keys) } : undefined; // §9.4
    const room = this.serverIds.room;
    // An owner's rooms share one room on the servers: this one's records are the ones with its tags.
    const tags = new Set<string>();
    for (const space of ['public', 'user', 'frozen', 'epublic'] as StorageSpace[]) tags.add((await this.slotOf(space, '')).tag);
    tags.add((await this.pagesSlot()).tag);
    let erased = 0, took = false;
    for (const id of this.servers.serversFor(room)) {
      const recs = await this.servers.listAt(id, room, waitMs).catch(() => null);
      if (!recs) continue;
      const slots = recs.filter((r) => tags.has(r.tag)).map((r) => r.slot);
      if (!slots.length) { took = true; continue; }
      const n = await this.servers.clearAt(id, room, slots, (text) => signMessage(text, priv), waitMs, { erase: true, by: this.owner, ...(hybrid ? { hybrid } : {}) }).catch(() => null);
      if (n !== null) { took = true; erased += n; }
    }
    return took ? erased : null;
  }

  /**
   * Sign this peer's changes as an account from now on: its keys (after the
   * person signs in), so what they write is theirs on every device they sign
   * in from. null goes back to the keys this storage started with (signing out).
   */
  signAs(keys: { pub: string; priv: string; qpub?: string; qpriv?: string } | null): void {
    this.signingKeys = signerOf(keys) ?? this.ownSigningKeys;
    if (this.serversReady) { void this.listUnlisted().catch(() => {}); this.scheduleCover(); }
  }

  /** Who signs this peer's changes now (an account's key after signAs), or null when unsigned. */
  signer(): string | null {
    return this.signingKeys?.pub ?? null;
  }

  /**
   * Storage servers are on their way (the node is linking to them): until they
   * are linked, or serverWaitMs has passed, a read of a record not kept here
   * waits for them rather than finding nothing. A peer that comes back to a
   * room where no other peer is online reads what it left on the servers.
   */
  expectServers(): void {
    if (this.serversWait || this.serversUp()) return;
    this.serversWait = new Promise<void>((resolve) => {
      const timer = setTimeout(() => done(), this.serverWaitMs);
      const poll = setInterval(() => { if (this.serversUp() || this.closed) done(); }, 200);
      const done = () => { clearTimeout(timer); clearInterval(poll); this.serversWaitDone = null; resolve(); };
      this.serversWaitDone = done;
    });
  }

  /** Whether the room's servers are linked, after waiting for them right after joining. */
  private async serversLinked(): Promise<boolean> {
    if (!this.serversUp() && this.serversWait && !this.closed) await this.serversWait;
    return this.serversUp();
  }

  /**
   * Whether the room's servers are linked, as the link has it now. Asked each time rather than
   * kept from the link's events, so a storage never goes on believing there are none.
   */
  private serversUp(): boolean {
    return !this.closed && this.serverCount() > 0;
  }

  /** Whether the room's servers are linked now, and how many. */
  serverCount(): number {
    return this.servers && this.serverIds ? this.servers.serversFor(this.serverIds.room).length : 0;
  }

  /** The room's seed, and its room on the servers (§7.1). */
  private async idsOf(): Promise<{ room: string; seed: string }> {
    const seed = `peerpigeon:storage-servers:v1:${this.sessionId}:${this.syncSecret}`;
    return { room: this.owner ? await ownedRoomOf(this.owner) : await sha256Hex(`${seed}:room`), seed };
  }

  private async slotOf(space: StorageSpace, key: string): Promise<{ slot: string; tag: string; write: string }> {
    const { seed } = this.serverIds ?? await this.idsOf();
    const slot = await sha256Hex(`${seed}:slot:${space}:${key}`);
    return { slot, tag: (await sha256Hex(`${seed}:space:${space}`)).slice(0, 16), write: await sha256Hex(`${seed}:write:${slot}`) };
  }

  /** Sends one change to the room's servers; resolves with how many took it. */
  private async pushToServers(mutation: StorageMutation): Promise<number> {
    if (!this.servers || !this.serverIds || !this.serversUp() || mutation.space === 'private') return 0;
    try {
      const { slot, tag, write } = await this.slotOf(mutation.space, mutation.key);
      const blob = await this.encryptSyncPayload(mutation);
      const rec: Omit<ServerRecord, 'wh'> = { room: this.serverIds.room, slot, tag, at: mutation.timestamp, blob, ...(mutation.space === 'frozen' ? { once: true } : {}) };
      if (this.owner) {
        // An owned room: every record goes up signed by its owner, and only by its owner.
        const signer = mutation.op === 'delete' ? mutation.signer : mutation.record?.signer;
        if (!this.signingKeys || this.signingKeys.pub !== this.owner || signer !== this.owner) return 0;
        rec.owner = this.owner;
        rec.osig = await signMessage(await ownerText(rec), this.signingKeys.priv);
      } else if (mutation.space === 'user' && this.signingKeys) {
        // A user record goes to the servers from its owner only, signed: the server takes later writes only from that key.
        const signer = mutation.op === 'delete' ? mutation.signer : mutation.record?.signer;
        if (signer !== this.signingKeys.pub) return 0;
        rec.owner = this.signingKeys.pub;
        rec.osig = await signMessage(await ownerText(rec), this.signingKeys.priv);
      }
      // §20.7: the list on the servers has it first, so whoever reads it there finds it proven.
      if (this.required && isWroteKeys(this.signingKeys) && !(await this.ownList()!.settled())) return 0;
      // §20.8: what may replace it is only what this person's list proves. §20.12: said in both modes, so a server that
      // does not keep the list itself knows whose it is.
      if (rec.owner && isWroteKeys(this.signingKeys)) rec.wl = await wroteRoomOf(this.signingKeys.pub, this.signingKeys.qpub);
      const said = await this.servers.putAnswers(rec, write);
      // §20.12: a strict server waits for the list. It goes there, and then the record again.
      if (!said.unlisted || !rec.owner || !isWroteKeys(this.signingKeys) || !(await this.listed())) return said.took;
      return (await this.servers?.putAnswers(rec, write))?.took ?? said.took;
    } catch {
      return 0;
    }
  }

  /**
   * Records cleared off a server by a key this node trusts to clear (clearers): its copies of them as old
   * or older go, each with a tombstone so a peer that still has one does not bring it back.
   */
  private async applyServerClear(c: { server: string; room: string; slots: string[]; at: number; sig: string; by: string; erase?: boolean; qpub?: string; qsig?: string }): Promise<number> {
    // A key trusted to clear, or this owned room's own owner (erasing their room).
    if (!(this.clearers.has(c.by) || (!!this.owner && c.by === this.owner)) || !this.serverIds) return 0;
    if (!(await verifyMessage(clearText(c.server, c.room, c.slots, c.at, !!c.erase), c.sig, c.by).catch(() => false))) return 0;
    // §9.4: and by the post-quantum key this node trusts for it, not the one the message names.
    if (this.required || c.qsig !== undefined) {
      const qpub = await this.qpubFor(c.by);
      if (!qpub && this.required) return 0;
      if (qpub && !(c.qsig && await verifyMessage(clearText(c.server, c.room, c.slots, c.at, !!c.erase), c.qsig, { pub: c.by, qpub }).catch(() => false))) return 0;
    }
    const slots = new Set(c.slots);
    const driver = this.requireDriver();
    let dropped = 0;
    for (const space of ['public', 'user', 'frozen', 'epublic'] as StorageSpace[]) {
      for (const record of await driver.listBySpace(space)) {
        if (this.closed) return dropped;
        if (record.updatedAt > c.at || !slots.has((await this.slotOf(space, record.key)).slot)) continue;
        const mutation: StorageMutation = {
          __ppType: 'pp-storage-op-v1', opId: this.makeMutationId(this.userId), op: 'delete',
          space, key: record.key, actorId: c.by, timestamp: c.at, record: null, ownerId: null,
        };
        await driver.delete(record.pk);
        await this.keepTombstone(mutation, null);
        dropped++;
        this.emitChange({ origin: 'remote', op: 'delete', record: null, space, key: record.key, actorId: c.by });
        this.publishCrossTabNotice({
          __ppType: 'pp-storage-cross-tab-v1', id: mutation.opId, source: this.instanceId, op: 'delete',
          space, key: record.key, actorId: c.by, timestamp: c.at,
        });
      }
    }
    return dropped;
  }

  /** A record from a server: decrypted, checked like any change from the mesh, and kept here. */
  private async applyServerRecord(rec: Omit<ServerRecord, 'wh'>, asked: boolean): Promise<boolean> {
    const mutation = await this.decryptSyncEnvelope(rec.blob as CipherPayload);
    if (!this.isStorageMutation(mutation) || mutation.space === 'private') return false;
    // Changes pushed to this node are kept only for keys it uses; one it asked for is kept regardless.
    if (!asked && !this.shouldAcceptRemoteSync(mutation.space, mutation.key, { kind: 'mutation', actorId: mutation.actorId })) return false;
    return await this.applyRemoteMutation(mutation);
  }

  private async readFromServers(space: StorageSpace, key: string): Promise<boolean> {
    if (!this.servers || !this.serverIds) return false;
    try {
      const { slot } = await this.slotOf(space, key);
      const rec = await this.servers.get(this.serverIds.room, slot);
      return rec ? await this.applyServerRecord(rec, true) : false;
    } catch {
      return false;
    }
  }

  /** The records of a space the room's servers keep, decrypted (not kept here). */
  private async listFromServers(space: StorageSpace): Promise<PersistedRecord[]> {
    if (!this.servers || !this.serverIds) return [];
    try {
      const { tag } = await this.slotOf(space, '');
      // The room's pages store (pages-storage.md), then only what the servers took after it was folded; the
      // newest change to each key wins, a delete hiding what it deleted. No pages store (or one that can't be
      // read just now): every record the servers hold, as before.
      const newest = new Map<string, StorageMutation>();
      // Write-once records never go in the pages store (a folder could leave out the first claim, or put
      // another in its place): they are listed from the servers, as before.
      const pages = space === 'frozen' ? null : await this.roomPages().catch(() => null);
      let since: Record<string, number> = {};
      if (pages) {
        try {
          for await (const [, m] of pages.range<StorageMutation>({ prefix: `${space} ` })) {
            // Whoever folded can't change anyone's record: each entry is checked as a change from a peer is.
            if (this.isStorageMutation(m) && m.space === space && await this.pagesEntryOk(m)) newest.set(m.key, m);
          }
          since = this.pagesSeen;
        } catch { newest.clear(); since = {}; }
      }
      const { recs } = await this.servers.listSince(this.serverIds.room, tag, since);
      for (const rec of recs) {
        const mutation = await this.decryptSyncEnvelope(rec.blob as CipherPayload);
        if (!this.isStorageMutation(mutation) || mutation.space !== space || !(await this.entryOk(mutation))) continue;
        const had = newest.get(mutation.key);
        if (!had || had.timestamp < mutation.timestamp) newest.set(mutation.key, mutation);
      }
      const out: PersistedRecord[] = [];
      for (const mutation of newest.values()) {
        if (mutation.op === 'upsert' && mutation.record) out.push({ ...mutation.record, pk: this.makePk(space, mutation.key), updatedAt: mutation.timestamp });
      }
      return out;
    } catch {
      return [];
    }
  }

  // ---------------------------------------------------------------- the room's pages store (pages-storage.md)

  /** Where the room's pages store's root is kept on the servers: a slot and space of its own, apart from records. */
  private async pagesSlot(): Promise<{ slot: string; tag: string; write: string }> {
    const seed = this.serverIds!.seed;
    const slot = await sha256Hex(`${seed}:pages-root`);
    return { slot, tag: (await sha256Hex(`${seed}:pages`)).slice(0, 16), write: await sha256Hex(`${seed}:write:${slot}`) };
  }

  /** The pages store's root as a record on the servers, sealed for the room like records are. */
  private pagesRoom(): PagesRoom {
    const read = async (): Promise<{ value: unknown } | null> => {
      if (!this.servers || !this.serverIds) return null;
      // pages.md §6.9: no root read (none there, or no answer just now) is read as a new, empty pages store,
      // so it must leave no seen marks behind either: marks kept from an earlier read would have a fold
      // write only what came after them over the empty store, and every reader would then miss the rest.
      const rec = await this.servers.get(this.serverIds.room, (await this.pagesSlot()).slot);
      if (!rec) { this.pagesSeen = {}; return null; }
      const payload = await this.decryptSyncEnvelope(rec.blob as CipherPayload) as { __ppType?: string; root?: unknown; seen?: Record<string, number> } | null;
      if (!payload || payload.__ppType !== 'pp-storage-pages-v1') { this.pagesSeen = {}; return null; }
      this.pagesSeen = payload.seen && typeof payload.seen === 'object' ? payload.seen : {};
      return { value: payload.root };
    };
    return {
      get: read,
      fetch: read,
      put: async (_space, _key, value) => {
        if (!this.servers || !this.serverIds) throw new Error('No storage servers');
        const { slot, tag, write } = await this.pagesSlot();
        const blob = await this.encryptSyncPayload({ __ppType: 'pp-storage-pages-v1', root: value, seen: this.foldSeen } as unknown as StorageSyncPayload);
        const rec: Omit<ServerRecord, 'wh'> = { room: this.serverIds.room, slot, tag, at: Date.now(), blob };
        if (this.owner) {
          // An owned room's root, like its records, goes up signed by its owner only.
          if (!this.signingKeys || this.signingKeys.pub !== this.owner) throw new Error('Only the owner writes an owned room');
          rec.owner = this.owner;
          rec.osig = await signMessage(await ownerText(rec), this.signingKeys.priv);
          // §20.1: listed as its records are, so a strict server takes it (§20.11).
          const list = this.ownList();
          if (list) {
            const item = { k: await wroteSlotKey(rec.room, slot), v: await wroteHash(`${this.serverIds.seed}\n${await ownerText(rec)}`), at: rec.at };
            const listed = list.add([item]).catch(() => false);
            if (this.required) await listed;
            if (isWroteKeys(this.signingKeys)) rec.wl = await wroteRoomOf(this.signingKeys.pub, this.signingKeys.qpub);
            const said = await this.servers.putAnswers(rec, write);
            if (!said.took && !(said.unlisted && await listed && await this.servers?.put(rec, write))) throw new Error('No storage server took the pages store');
            this.pagesSeen = this.foldSeen;
            return;
          }
        }
        if (!(await this.servers.put(rec, write))) throw new Error('No storage server took the pages store');
        this.pagesSeen = this.foldSeen;
      },
    };
  }

  /** The room's pages store as the servers have it now (read again at most every two seconds), or null. */
  private async roomPages(): Promise<PeerPigeonPages | null> {
    if (!this.servers || !this.serverIds || !this.serversUp()) return null;
    if (this.pages && Date.now() - this.pagesReadAt < 2_000) return this.pages;
    this.pagesReading ??= (async () => {
      const pages = this.pages ?? new PeerPigeonPages(this.pagesRoom(), this.servers!, {
        name: `peerpigeon-room:${this.serverIds!.room}`,
        secret: this.serverIds!.seed,
        search: this.searchOption,
        // Its pages expire unless used: the records are kept on the servers apart from it.
        lease: true,
        // Only a record's value is searched (not who signed it, or when).
        text: (_key, m) => (this.isStorageMutation(m) && m.op === 'upsert' && m.record ? m.record.value : null),
      });
      await pages.load();
      this.pages = pages;
      this.pagesReadAt = Date.now();
      void this.renewPages(pages);
      return pages;
    })().finally(() => { this.pagesReading = null; });
    return await this.pagesReading;
  }

  /**
   * Once a day from here: the pages store's pages renewed on the servers (they drop pages nobody renews). A pages store
   * whose pages are gone starts again: read from the records until the next fold, which makes it anew.
   */
  private async renewPages(pages: PeerPigeonPages, force = false): Promise<void> {
    if (!force && Date.now() - this.lastRenew < 24 * 60 * 60 * 1000) return;
    this.lastRenew = Date.now();
    const { whole } = await pages.renew().catch(() => ({ whole: true }));
    if (!whole && this.pages === pages) { pages.startOver(); this.pagesSeen = {}; }
  }

  /** Folds now and then while the room's servers are linked (a random wait first, so peers don't all at once). */
  private scheduleFold(): void {
    if (this.foldOption === false || this.foldTimer || this.closed) return;
    const next = (ms: number) => {
      this.foldTimer = setTimeout(() => {
        this.foldTimer = null;
        if (this.closed) return;
        void this.fold().catch(() => null).finally(() => { if (!this.closed && this.foldOption) next(this.foldOption.everyMs * (0.75 + Math.random() / 2)); });
      }, ms);
      (this.foldTimer as { unref?: () => void }).unref?.();
    };
    next(15_000 + Math.random() * 45_000);
  }

  /**
   * Folds the records the room's servers took since the pages store was last folded into it: the newest
   * change to each key, each kept as it is (with its signature), so the fold can't change anybody's.
   * Done when there are `records` of them, or `everyMs` after the last fold (force: now). Removes nothing
   * from the servers. Resolves with how many were folded, or null when there was nothing to do.
   */
  fold(force = false): Promise<number | null> {
    this.folding ??= this.foldNow(force).finally(() => { this.folding = null; });
    return this.folding;
  }

  /**
   * Whether a pages store entry may be read as a record: signed by whoever may write it (its owner for a user
   * record, the room's owner in an owned room), as a change from a peer must be. A signed room takes no
   * unsigned entry. Checked once for each signature.
   */
  private async pagesEntryOk(m: StorageMutation): Promise<boolean> {
    return PAGES_SPACES.includes(m.space) && await this.entryOk(m);
  }

  /** Whether a change read in a listing passes what a change from a peer does (§3.5). */
  private async entryOk(m: StorageMutation): Promise<boolean> {
    const sig = m.op === 'delete' ? m.sig : m.record?.sig;
    const signerOf = m.op === 'delete' ? m.signer : m.record?.signer;
    if (typeof sig !== 'string' || typeof signerOf !== 'string') return !this.signingKeys && !this.owner && !this.required;
    // Keyed by the whole entry: a signature copied onto other content must be checked (and fail) itself.
    const id = JSON.stringify([m.op, m.space, m.key, m.timestamp, m.ownerId ?? null, m.signer ?? null, sig, m.record ?? null]);
    const known = this.checkedEntries.get(id);
    if (known !== undefined) return known;
    let ok = false;
    const signer = await this.verifiedSigner(m);
    if (signer && (!this.owner || signer === this.owner)) {
      const ownerId = m.op === 'delete' ? (m.ownerId ?? null) : (m.record?.ownerId ?? null);
      ok = m.space !== 'user' || ownerId === signer;
    }
    if (this.checkedEntries.size > 50_000) this.checkedEntries.clear();
    // A list read later may prove it.
    if (ok || !this.required) this.checkedEntries.set(id, ok);
    return ok;
  }

  /**
   * A fold by someone else may have left out a record this node wrote, or put an older one in its place:
   * readers would then not see it (they ask the servers only for what came after the pages store). Once an hour
   * (and on the first fold here), every record of the room's servers that this node signed, and that the
   * pages store doesn't have as it is, is written again, so the servers take it as new and every reader lists it.
   */
  private writtenPk(space: StorageSpace, key: string): string {
    return `${WRITTEN_SPACE}:${space}:${key}`;
  }

  /** pages.md §6.8: notes that this node wrote a record (not its value), for §6.4. */
  private async noteWritten(space: StorageSpace, key: string, at: number): Promise<void> {
    const row: WrittenRow = { pk: this.writtenPk(space, key), space: WRITTEN_SPACE, key, wrote: space, at };
    await this.requireDriver().put(row as unknown as PersistedRecord);
  }

  private async healOwn(pages: PeerPigeonPages, force = false): Promise<number> {
    const me = this.signingKeys?.pub;
    if (!me || !this.servers || !this.serverIds) return 0;
    if (!force && Date.now() - this.lastHeal < this.healEveryMs) return 0;
    this.lastHeal = Date.now();
    const driver = this.requireDriver();
    // §6.8 SHOULD: once, what this node already keeps of its own goes on the list (devices from before it).
    if (!this.healSeeded) {
      this.healSeeded = true;
      for (const space of PAGES_SPACES) {
        for (const rec of await driver.listBySpace(space)) {
          if (rec.signer !== me || await driver.get(this.writtenPk(space, rec.key))) continue;
          await this.noteWritten(space, rec.key, rec.updatedAt);
        }
      }
    }
    // §6.8: from the list of what it wrote, never a listing of the room.
    const rows = (await driver.listBySpace(WRITTEN_SPACE)) as unknown as WrittenRow[];
    let healed = 0;
    for (const row of rows) {
      if (this.closed) break;
      if (!PAGES_SPACES.includes(row.wrote)) continue;
      const k = `${row.wrote} ${row.key}`;
      const inPages = await pages.get<StorageMutation>(k).catch(() => undefined);
      if (inPages && this.isStorageMutation(inPages) && inPages.timestamp >= row.at && await this.pagesEntryOk(inPages)) continue;
      // Not folded yet (written since the last fold) is not missing: only what is older than the pages store.
      if (!(await this.pagesHasPassed(row.at))) continue;
      // That one record, from the servers: written again only if their newest is still this node's own.
      const { slot } = await this.slotOf(row.wrote, row.key);
      const rec = await this.servers.get(this.serverIds.room, slot).catch(() => null);
      const m = rec ? await this.decryptSyncEnvelope(rec.blob as CipherPayload).catch(() => null) : null;
      const mine = this.isStorageMutation(m) && m.space === row.wrote && m.key === row.key && m.op === 'upsert'
        && m.record?.signer === me && m.timestamp >= row.at && await this.pagesEntryOk(m);
      if (!mine) {
        // Deleted, or newer from someone else: off the list, nothing written. No answer (gone from the
        // servers, or an ask that timed out) can't tell those apart: the row stays and nothing is written.
        if (rec) await driver.delete(row.pk);
        continue;
      }
      const value = await this.decodeValueForRead(m.record!, this.userId).catch(() => undefined);
      if (value === undefined) continue;
      await this.put(m.space, m.key, value, { waitForServers: true }).catch(() => {});
      healed++;
    }
    return healed;
  }

  /** Whether the pages store was folded after this time (a record written before it should be in it). */
  private async pagesHasPassed(at: number): Promise<boolean> {
    const seen = Object.values(this.pagesSeen);
    // The servers' times, not this node's clock: allow a minute either way.
    return seen.length > 0 && Math.min(...seen) > at + this.healMarginMs;
  }

  private async foldNow(force: boolean): Promise<number | null> {
    if (this.closed || !this.servers || !this.serverIds || !this.serversUp()) return null;
    if (this.owner && this.signingKeys?.pub !== this.owner) return null;
    const pages = await this.roomPages();
    if (!pages) return null;
    await this.renewPages(pages).catch(() => {});
    await this.healOwn(pages).catch(() => {});
    const since = { ...this.pagesSeen };
    const recent: StorageMutation[] = [];
    let now: Record<string, number> | null = null;
    for (const space of PAGES_SPACES) {
      const { tag } = await this.slotOf(space, '');
      const got = await this.servers.listSince(this.serverIds.room, tag, since);
      // Each server's time at its first answer: what arrives after it is read as recent next time.
      now ??= got.now;
      for (const rec of got.recs) {
        const mutation = await this.decryptSyncEnvelope(rec.blob as CipherPayload);
        if (this.isStorageMutation(mutation) && mutation.space === space && await this.pagesEntryOk(mutation)) recent.push(mutation);
      }
    }
    const due = force || recent.length >= (this.foldOption ? this.foldOption.records : 200) || (recent.length > 0 && Date.now() - this.lastFold >= (this.foldOption ? this.foldOption.everyMs : 300_000));
    if (!due) return null;
    // The newest change to each key, where the pages store doesn't have it or has an older one. Too big for a
    // page (about 100 KB): read from its server record, as now.
    const changes: [string, unknown][] = [];
    const newest = new Map<string, StorageMutation>();
    for (const m of recent) { const k = `${m.space} ${m.key}`; const had = newest.get(k); if (!had || had.timestamp < m.timestamp) newest.set(k, m); }
    for (const [k, m] of newest) {
      const had = await pages.get<StorageMutation>(k).catch(() => undefined);
      if (had && had.timestamp >= m.timestamp) continue;
      if (JSON.stringify(m).length > 100_000) continue;
      changes.push([k, m]);
    }
    this.foldSeen = { ...since, ...(now ?? {}) };
    if (changes.length || Object.keys(now ?? {}).some((id) => since[id] !== now![id])) await pages.setMany(changes);
    this.lastFold = Date.now();
    this.pagesReadAt = Date.now();
    return changes.length;
  }

  /**
   * The room's servers came up: everything kept here (but private) goes to
   * them, and, once they hold it, what this node does not use is dropped here.
   */
  private migrateToServers(): Promise<void> {
    return (this.migrating ??= (async () => {
      const driver = this.requireDriver();
      for (const space of ['public', 'user', 'frozen', 'epublic'] as StorageSpace[]) {
        for (const record of await driver.listBySpace(space)) {
          if (this.closed || !this.serversUp()) return;
          const mutation: StorageMutation = {
            __ppType: 'pp-storage-op-v1',
            opId: this.makeMutationId(this.userId),
            op: 'upsert',
            space,
            key: record.key,
            // A user record is created by its owner: whoever receives it checks that.
            actorId: space === 'user' ? (record.ownerId ?? this.userId) : this.actorFor(space),
            timestamp: record.updatedAt,
            record,
          };
          const took = await this.pushToServers(mutation);
          if (took > 0 && this.moveToServers && !this.usesLocally(space, record.key) && !this.isOwnRecord(record)) {
            await driver.delete(record.pk);
          }
        }
      }
    })().finally(() => { this.migrating = null; }));
  }

  /**
   * §16.1: a record this node signed, or any record of an owned room whose owner is this node's signing key
   * (an account it is signed in to). Kept here even when the servers hold it.
   */
  private isOwnRecord(record: PersistedRecord): boolean {
    const me = this.signingKeys?.pub;
    if (!me) return false;
    return record.signer === me || this.owner === me;
  }

  /** Whether this node keeps a record here even when servers hold it: one it subscribes to or replicates. */
  private usesLocally(space: StorageSpace, key: string): boolean {
    return this.isSubscribed(space, key) || ((space === 'public' || space === 'user') && this.replicates(key));
  }

  private async applyLocalUpsert(space: StorageSpace, key: string, value: unknown, options: StoragePutOptions, allowSystemWrite = false): Promise<StorageMutation> {
    const normalizedKey = this.normalizeKey(key);
    const actorId = this.actorFor(space);
    const driver = this.requireDriver();
    const pk = this.makePk(space, normalizedKey);
    const existing = await driver.get(pk);
    const now = Date.now();

    this.assertCanWrite(space, existing, actorId, this.signingKeys ? undefined : options.ownerId, allowSystemWrite);

    const ownerId = this.resolveOwnerId(space, existing, actorId, options.ownerId);
    const modifiedBy = this.peerId || null;
    const nextVersion = this.nextStorageVersion(existing?.version, modifiedBy || ownerId || actorId);
    const encoded = await this.encodeValueForStore(space, value);

    const persisted: PersistedRecord = {
      pk,
      space,
      key: normalizedKey,
      ownerId,
      modifiedBy,
      value: encoded.value,
      valueCipher: encoded.valueCipher,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      version: nextVersion,
    };
    if (this.signingKeys && space !== 'private') {
      persisted.signer = this.signingKeys.pub;
      persisted.sig = await signMessage(this.signedText('upsert', persisted), this.signingKeys.priv);
    }

    await driver.put(persisted);
    if (space !== 'private') await driver.delete(this.tombstonePk(space, normalizedKey));
    if (persisted.signer && PAGES_SPACES.includes(space)) await this.noteWritten(space, normalizedKey, now);

    const opId = this.makeMutationId(actorId);
    const mutation: StorageMutation = {
      __ppType: 'pp-storage-op-v1',
      opId,
      op: 'upsert',
      space,
      key: normalizedKey,
      actorId,
      timestamp: now,
      record: persisted,
    };

    this.emitChange({
      origin: 'local',
      op: 'upsert',
      record: {
        space,
        key: normalizedKey,
        value,
        ownerId,
        modifiedBy,
        createdAt: persisted.createdAt,
        updatedAt: persisted.updatedAt,
        version: persisted.version,
      },
      space,
      key: normalizedKey,
      actorId,
    });

    this.publishCrossTabNotice({
      __ppType: 'pp-storage-cross-tab-v1',
      id: this.makeMutationId(actorId),
      source: this.instanceId,
      op: 'upsert',
      space,
      key: normalizedKey,
      actorId,
      timestamp: now,
    });

    return mutation;
  }

  private async applyLocalDelete(space: StorageSpace, key: string, allowSystemWrite = false): Promise<StorageMutation | null> {
    const normalizedKey = this.normalizeKey(key);
    const actorId = this.actorFor(space);
    const driver = this.requireDriver();
    const pk = this.makePk(space, normalizedKey);
    const existing = await driver.get(pk);
    if (!existing) return null;

    this.assertCanDelete(space, existing, actorId, allowSystemWrite);
    await driver.delete(pk);

    const opId = this.makeMutationId(actorId);
    const mutation: StorageMutation = {
      __ppType: 'pp-storage-op-v1',
      opId,
      op: 'delete',
      space,
      key: normalizedKey,
      actorId,
      timestamp: Date.now(),
      record: null,
      ownerId: existing.ownerId ?? null,
    };
    if (this.signingKeys && space !== 'private') {
      mutation.signer = this.signingKeys.pub;
      mutation.sig = await signMessage(this.signedText('delete', { space, key: normalizedKey, ownerId: existing.ownerId, value: null, version: 0, updatedAt: mutation.timestamp }), this.signingKeys.priv);
    }
    if (space !== 'private') await this.keepTombstone(mutation, existing.ownerId ?? null);

    this.emitChange({
      origin: 'local',
      op: 'delete',
      record: null,
      space,
      key: normalizedKey,
      actorId,
    });

    this.publishCrossTabNotice({
      __ppType: 'pp-storage-cross-tab-v1',
      id: this.makeMutationId(actorId),
      source: this.instanceId,
      op: 'delete',
      space,
      key: normalizedKey,
      actorId,
      timestamp: Date.now(),
    });

    return mutation;
  }

  private async handleGossipMessage(data: { message: { data: unknown; sender?: string }; local: boolean; fromPeer?: string }): Promise<void> {
    if (data.local) return;
    const payload = data.message?.data;
    if (!this.isSyncEnvelope(payload)) return;

    const decrypted = await this.decryptSyncEnvelope(payload.cipher);
    if (!decrypted) return;

    if (this.isStorageMutation(decrypted)) {
      if (decrypted.space === 'private') return;
      if (!this.shouldAcceptRemoteSync(decrypted.space, decrypted.key, {
        kind: 'mutation',
        actorId: decrypted.actorId,
      })) {
        return;
      }

      // Treat every arrived mutation as a candidate update and resolve conflicts
      // at apply-time (newer version/timestamp wins).
      await this.applyRemoteMutation(decrypted, this.cameBy(data));
      return;
    }

    if (this.isWroteAsk(decrypted)) { await this.answerWrote(decrypted); return; }
    if (this.isWroteAnswer(decrypted)) { this.wroteAsks.get(decrypted.req)?.(decrypted); return; }

    if (this.isStorageDigest(decrypted)) {
      await this.handleDigest(decrypted, data.fromPeer);
      return;
    }

    if (this.isStorageRetrieveRequest(decrypted)) {
      if (!this.shouldAcceptRemoteSync(decrypted.space, decrypted.key, {
        kind: 'retrieve-request',
        actorId: decrypted.actorId,
      })) {
        return;
      }
      await this.handleRetrieveRequest(decrypted);
      return;
    }

    if (this.isStorageRetrieveResponse(decrypted)) {
      await this.handleRetrieveResponse(decrypted, this.cameBy(data));
    }
  }

  /** from: the peers it came by on the mesh, the nearest first (none: from a server). */
  private async applyRemoteMutation(mutation: StorageMutation, from: string[] = []): Promise<boolean> {
    const driver = this.requireDriver();
    const pk = this.makePk(mutation.space, mutation.key);
    // A signed node takes only signed changes, and the signer is who made one.
    if (this.signingKeys || this.required) {
      const signer = await this.verifiedSigner(mutation, from);
      if (!signer) return false;
      mutation = { ...mutation, actorId: signer };
    }
    // §16.3: in an owned room, only the owner's signed changes, from the mesh as from the servers.
    if (this.owner) {
      const signer = this.signingKeys || this.required ? mutation.actorId : await this.verifiedSigner(mutation);
      if (signer !== this.owner) return false;
    }
    const existing = await driver.get(pk);

    if (mutation.op === 'delete') {
      if (!existing) {
        // Not held here: remembered all the same, so the record cannot arrive later from a peer that
        // was away. Only a delete by whoever may delete it (the owner it names, for a user record).
        const owner = typeof mutation.ownerId === 'string' ? mutation.ownerId : null;
        if (mutation.space === 'user' && owner !== mutation.actorId) return false;
        if (mutation.space !== 'user' && mutation.space !== 'public') return false;
        await this.keepTombstone(mutation, owner);
        return false;
      }
      if (mutation.timestamp <= existing.updatedAt) return false;
      if (!this.canDelete(mutation.space, existing, mutation.actorId, mutation.space === 'epublic')) return false;
      await driver.delete(pk);
      await this.keepTombstone(mutation, existing.ownerId ?? null);
      this.emitChange({
        origin: 'remote',
        op: 'delete',
        record: null,
        space: mutation.space,
        key: mutation.key,
        actorId: mutation.actorId,
      });
      this.publishCrossTabNotice({
        __ppType: 'pp-storage-cross-tab-v1',
        id: mutation.opId,
        source: this.instanceId,
        op: 'delete',
        space: mutation.space,
        key: mutation.key,
        actorId: mutation.actorId,
        timestamp: mutation.timestamp,
      });
      return true;
    }

    if (!mutation.record) return false;

    if (await this.deletedSince(mutation)) return false;

    if (existing) {
      const existingVersion = existing.version;
      const incomingVersion = mutation.record.version;
      const existingUpdatedAt = Number(existing.updatedAt ?? 0);
      const incomingUpdatedAt = Number(mutation.timestamp ?? mutation.record.updatedAt ?? 0);
      const versionCmp = this.compareStorageVersions(incomingVersion, existingVersion);

      // Arrival-time conflict resolution: accept newer version; if equal version,
      // accept only newer wall-clock value.
      if (versionCmp < 0) return false;
      if (versionCmp === 0 && incomingUpdatedAt <= existingUpdatedAt) return false;
    }

    if (!this.canWrite(mutation.space, existing, mutation.actorId, undefined, mutation.space === 'epublic')) return false;

    if (mutation.space === 'user' && !existing) {
      const incomingOwner = String(mutation.record.ownerId ?? '').trim();
      if (incomingOwner && incomingOwner !== mutation.actorId) {
        return false;
      }
    }

    const incoming = {
      ...mutation.record,
      pk,
      ownerId: mutation.space === 'user'
        ? (existing?.ownerId ?? mutation.record.ownerId ?? mutation.actorId)
        : mutation.record.ownerId,
      modifiedBy: mutation.record.modifiedBy ?? null,
      updatedAt: mutation.timestamp,
      createdAt: existing?.createdAt ?? mutation.record.createdAt,
      version: this.normalizeStorageVersion(
        mutation.record.version,
        this.versionSourceToken(mutation.record.ownerId ?? mutation.actorId)
      ),
    };

    await driver.put(incoming);

    const value = await this.decodeValueForRead(incoming, this.userId);
    this.emitChange({
      origin: 'remote',
      op: 'upsert',
      record: {
        space: incoming.space,
        key: incoming.key,
        value,
        ownerId: incoming.ownerId,
        modifiedBy: incoming.modifiedBy,
        createdAt: incoming.createdAt,
        updatedAt: incoming.updatedAt,
        version: incoming.version,
      },
      space: incoming.space,
      key: incoming.key,
      actorId: mutation.actorId,
    });
    this.publishCrossTabNotice({
      __ppType: 'pp-storage-cross-tab-v1',
      id: mutation.opId,
      source: this.instanceId,
      op: 'upsert',
      space: incoming.space,
      key: incoming.key,
      actorId: mutation.actorId,
      timestamp: mutation.timestamp,
    });
    return true;
  }

  private setupCrossTabSync(): void {
    if (typeof window === 'undefined') return;

    if (typeof BroadcastChannel !== 'undefined') {
      try {
        this.crossTabChannel = new BroadcastChannel(this.crossTabChannelName());
        this.crossTabChannel.addEventListener('message', this.crossTabChannelMessageBound);
      } catch {
        this.crossTabChannel = null;
      }
    }

    window.addEventListener('storage', this.crossTabStorageEventBound);
  }

  private teardownCrossTabSync(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', this.crossTabStorageEventBound);
    }

    if (this.crossTabChannel) {
      try {
        this.crossTabChannel.removeEventListener('message', this.crossTabChannelMessageBound);
        this.crossTabChannel.close();
      } catch {
        // ignore teardown failures
      }
      this.crossTabChannel = null;
    }

    this.crossTabSeenNoticeIds.clear();
  }

  private crossTabChannelName(): string {
    return `peerpigeon-storage-ct:${this.dbName}:${this.sessionId}`;
  }

  private crossTabStorageKey(): string {
    return `peerpigeon-storage-ct:${this.dbName}:${this.sessionId}:notice`;
  }

  private publishCrossTabNotice(notice: StorageCrossTabNotice): void {
    this.crossTabSeenNoticeIds.add(notice.id);
    this.trimSeenNoticeIds();

    if (this.crossTabChannel) {
      try {
        this.crossTabChannel.postMessage(notice);
      } catch {
        // ignore channel failures
      }
    }

    // localStorage is the fallback transport. Pulsing a set/remove event when
    // BroadcastChannel already delivered the same notice creates needless
    // storage churn for every heartbeat and mutation.
    if (!this.crossTabChannel && typeof localStorage !== 'undefined') {
      try {
        const key = this.crossTabStorageKey();
        localStorage.setItem(key, JSON.stringify(notice));
        localStorage.removeItem(key);
      } catch {
        // ignore localStorage failures (privacy mode / quota)
      }
    }
  }

  private handleCrossTabChannelMessage(event: MessageEvent): void {
    const notice = event?.data;
    if (!this.isCrossTabNotice(notice)) return;
    this.consumeCrossTabNotice(notice);
  }

  private handleCrossTabStorageEvent(event: StorageEvent): void {
    if (!event || event.key !== this.crossTabStorageKey()) return;
    if (!event.newValue) return;

    try {
      const parsed = JSON.parse(event.newValue);
      if (!this.isCrossTabNotice(parsed)) return;
      this.consumeCrossTabNotice(parsed);
    } catch {
      // ignore malformed notices
    }
  }

  private consumeCrossTabNotice(notice: StorageCrossTabNotice): void {
    if (notice.source === this.instanceId) return;
    if (this.crossTabSeenNoticeIds.has(notice.id)) return;
    this.crossTabSeenNoticeIds.add(notice.id);
    this.trimSeenNoticeIds();

    this.applyCrossTabNotice(notice).catch(() => {
      // best-effort local cross-tab signal
    });
  }

  private async applyCrossTabNotice(notice: StorageCrossTabNotice): Promise<void> {
    if (this.closed) return;
    const driver = this.requireDriver();
    const pk = this.makePk(notice.space, notice.key);

    if (notice.op === 'delete') {
      this.emitChange({
        origin: 'remote',
        op: 'delete',
        record: null,
        space: notice.space,
        key: notice.key,
        actorId: notice.actorId,
      });
      return;
    }

    const persisted = await driver.get(pk);
    if (!persisted) return;

    const value = await this.decodeValueForRead(persisted, this.userId);
    this.emitChange({
      origin: 'remote',
      op: 'upsert',
      record: {
        space: persisted.space,
        key: persisted.key,
        value,
        ownerId: persisted.ownerId,
        modifiedBy: persisted.modifiedBy ?? null,
        signer: persisted.signer ?? null,
        createdAt: persisted.createdAt,
        updatedAt: persisted.updatedAt,
        version: persisted.version,
      },
      space: persisted.space,
      key: persisted.key,
      actorId: notice.actorId,
    });
  }

  private trimSeenNoticeIds(): void {
    const max = 512;
    if (this.crossTabSeenNoticeIds.size <= max) return;
    const toRemove = this.crossTabSeenNoticeIds.size - max;
    let removed = 0;
    for (const id of this.crossTabSeenNoticeIds) {
      this.crossTabSeenNoticeIds.delete(id);
      removed += 1;
      if (removed >= toRemove) break;
    }
  }

  private async broadcastMutation(mutation: StorageMutation): Promise<void> {
    await this.broadcastSyncPayload(mutation);
  }

  private async syncEnvelope(payload: StorageSyncPayload): Promise<SyncEnvelope> {
    const cipher = await this.encryptSyncPayload(payload);
    return {
      __ppType: 'pp-storage-sync-v1',
      from: this.userId,
      timestamp: Date.now(),
      cipher,
    };
  }

  private async broadcastSyncPayload(payload: StorageSyncPayload): Promise<void> {
    if (!this.gossip) return;
    this.gossip.broadcast(await this.syncEnvelope(payload));
  }

  private async handleRetrieveRequest(request: StorageRetrieveRequest): Promise<void> {
    if (this.fromSelf(request)) return;
    if (request.space === 'private') return;

    const driver = this.requireDriver();
    const pk = this.makePk(request.space, request.key);
    const existing = await driver.get(pk);
    if (!existing) return;

    const response: StorageRetrieveResponse = {
      __ppType: 'pp-storage-res-v1',
      reqId: request.reqId,
      space: request.space,
      key: request.key,
      actorId: this.userId,
      timestamp: Date.now(),
      record: existing,
    };

    // Answer the requester, not the room. A broadcast reply went to every
    // peer and was re-forwarded by each of them, so one browser asking for
    // one snapshot record cost every holder a fan-out of hundreds of
    // kilobytes — with a few browsers refreshing, a permanent multi-megabyte
    // storm on every watcher. Broadcast remains the fallback when the
    // requester cannot be routed to.
    // One answer per asker per key per few seconds, from this holder. Every
    // holder answering every ask — and by broadcast — was 1,500 answers in
    // thirty seconds for one record; the room does not need to hear an
    // answer meant for one peer, and one peer does not need it twice.
    // A Get asking again (retry: its answer was lost) is answered again,
    // keyed by its own request; a new Get from the same asker for the same
    // key, at most once a second.
    const asker = `${request.origin ?? request.actorId}:${request.space}:${request.key}`;
    const answerKey = request.retry ? `${asker}:${request.reqId}` : asker;
    const minInterval = request.retry ? RETRIEVE_RETRY_ANSWER_MIN_INTERVAL_MS : RETRIEVE_ANSWER_MIN_INTERVAL_MS;
    const answeredAt = this.retrieveAnsweredAt.get(answerKey) ?? 0;
    if (Date.now() - answeredAt < minInterval) return;
    this.retrieveAnsweredAt.set(answerKey, Date.now());
    if (this.retrieveAnsweredAt.size > 2048) {
      for (const [key, at] of this.retrieveAnsweredAt) {
        if (Date.now() - at > RETRIEVE_ANSWER_MIN_INTERVAL_MS) this.retrieveAnsweredAt.delete(key);
      }
    }
    if (typeof request.origin === 'string' && request.origin && this.gossip?.sendDirect) {
      const envelope = await this.syncEnvelope(response);
      if (this.gossip.sendDirect(request.origin, envelope)) return;
    }
    await this.broadcastSyncPayload(response);
  }

  private async handleRetrieveResponse(response: StorageRetrieveResponse, from: string[] = []): Promise<void> {
    const pending = this.pendingRetrieveRequests.get(response.reqId) ?? null;
    if (pending) {
      this.pendingRetrieveRequests.delete(response.reqId);
      clearTimeout(pending.timeout);
    }

    if (response.record && response.space !== 'private') {
      if (!this.shouldAcceptRemoteSync(response.space, response.key, {
        kind: 'retrieve-response',
        actorId: response.actorId,
      })) {
        if (pending) {
          const latest = await this.get(response.space, response.key);
          pending.resolve(latest);
        }
        return;
      }

      const mutation: StorageMutation = {
        __ppType: 'pp-storage-op-v1',
        opId: `retrieve-${response.reqId}-${response.actorId}`,
        op: 'upsert',
        space: response.space,
        key: response.key,
        actorId: response.actorId,
        // The record's own time: a signed record is checked against it (the answer's time would fail that).
        timestamp: typeof response.record.updatedAt === 'number' ? response.record.updatedAt : response.timestamp,
        record: response.record,
      };
      await this.applyRemoteMutation(mutation, from);
    }

    if (pending) {
      const latest = await this.get(response.space, response.key);
      pending.resolve(latest);
    }
  }

  /** The configured filter's verdict, or null when there is no filter. */
  private syncFilterAccepts(space: StorageSpace, key: string, context: StorageSyncFilterContext): boolean | null {
    if (!this.syncFilter) return null;
    try {
      return this.syncFilter(space, key, context) !== false;
    } catch {
      return false;
    }
  }

  /**
   * Whether an arriving mutation, response or request concerns this node.
   *
   * A syncFilter names the namespace this node replicates, and it used to be
   * consulted only AFTER a check that the exact key was already subscribed —
   * so it could never bring anything in, only keep things out. A node that
   * had subscribed to nothing dropped every mutation for its own namespace:
   * it heard the room say a record had changed and threw the words away.
   *
   * That made a subscription the only way to learn anything, and a peer with
   * none was unreachable by the room. It sent an empty digest, so nothing was
   * pushed to it, and every mutation it heard was discarded — silence that
   * looked exactly like an empty room. A watcher publishing every ten seconds
   * was invisible to a peer sitting next to it.
   *
   * So a node that declares a namespace replicates it. A node that declares
   * none keeps the old rule and takes only what it subscribed to, which is
   * what stops a filterless node from accepting the whole room.
   */
  private shouldAcceptRemoteSync(space: StorageSpace, key: string, context: StorageSyncFilterContext): boolean {
    if (space === 'private') return false;
    const filtered = this.syncFilterAccepts(space, key, context);
    if (filtered === false) return false;
    // A retrieve request carries no stored value and must reach holders so
    // they can answer an explicitly interested requester.
    if (context.kind === 'retrieve-request') return true;
    if ((space === 'public' || space === 'user') && this.replicates(key)) return true;
    return filtered === true || this.isSubscribed(space, key);
  }

  private async createDriver(): Promise<StorageDriver> {
    if (typeof indexedDB === 'undefined') {
      return new MemoryStorageDriver();
    }

    try {
      return await IndexedDbStorageDriver.create(this.dbName, this.storeName);
    } catch {
      return new MemoryStorageDriver();
    }
  }

  private emitChange(event: Parameters<StorageEvents['change']>[0]): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // ignore listener errors
      }
    }
  }

  private requireDriver(): StorageDriver {
    if (!this.driver) {
      throw new Error('PeerPigeonStorage.init() must be called before use');
    }
    return this.driver;
  }

  private normalizeKey(key: string): string {
    const normalized = String(key ?? '').trim();
    if (!normalized) throw new Error('Storage key must be a non-empty string');
    return normalized;
  }

  private makePk(space: StorageSpace, key: string): string {
    if (space === 'private') {
      // Namespace private keys by local user so one browser profile can hold
      // multiple local identities without decryption collisions.
      return `${space}:${this.userId}:${key}`;
    }
    return `${space}:${key}`;
  }

  /**
   * Whether a request or digest is this node's own. By mesh peer id when both
   * sides have one: two tabs (or devices) of the same person share an identity,
   * and each must still answer the other.
   */
  private fromSelf(message: { actorId: string; origin?: string }): boolean {
    if (message.origin && this.peerId) return message.origin === this.peerId;
    return message.actorId === this.userId;
  }

  private makeMutationId(actorId: string): string {
    return `${actorId}-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
  }

  private parseStorageVersion(version: StorageVersion | null | undefined): { parts: [number, number, number, number]; source: string } {
    const raw = String(version ?? '').trim();
    if (!raw) {
      return { parts: [0, 0, 0, 0], source: '0' };
    }

    if (/^\d+$/.test(raw)) {
      const major = Math.max(0, Math.floor(Number(raw)));
      return { parts: [major, 0, 0, 0], source: '0' };
    }

    const split = raw.split('.');
    const numeric = split.slice(0, 4);
    while (numeric.length < 4) numeric.push('0');

    const parts = numeric.map((part) => {
      const n = Number(part);
      if (!Number.isFinite(n) || n < 0) return 0;
      return Math.floor(n);
    }) as [number, number, number, number];

    const source = this.versionSourceToken(split[4] || '0');
    return { parts, source };
  }

  private versionSourceToken(value: string | null | undefined): string {
    const raw = String(value ?? '').trim();
    if (!raw) return '0';

    const digitsOnly = raw.replace(/\D/g, '');
    if (digitsOnly) {
      const trimmed = digitsOnly.slice(0, 10);
      return String(Number(trimmed));
    }

    const cleaned = raw.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
    if (!cleaned) return '0';

    const hexPrefix = cleaned.replace(/[^0-9a-f]/g, '').slice(0, 8);
    if (hexPrefix.length >= 4) {
      return String(parseInt(hexPrefix, 16));
    }

    // Stable fallback for non-hex ids (e.g. epub formats).
    let hash = 2166136261;
    for (let i = 0; i < cleaned.length; i += 1) {
      hash ^= cleaned.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return String(hash >>> 0);
  }

  private normalizeStorageVersion(version: StorageVersion | null | undefined, fallbackSource = '0'): string {
    const parsed = this.parseStorageVersion(version);
    const source = parsed.source === '0'
      ? this.versionSourceToken(fallbackSource)
      : parsed.source;
    const [major, minor, patch, build] = parsed.parts;
    return `${major}.${minor}.${patch}.${build}.${source}`;
  }

  private compareStorageVersions(a: StorageVersion | null | undefined, b: StorageVersion | null | undefined): number {
    const left = this.parseStorageVersion(a).parts;
    const right = this.parseStorageVersion(b).parts;
    for (let i = 0; i < 4; i += 1) {
      if (left[i] > right[i]) return 1;
      if (left[i] < right[i]) return -1;
    }
    return 0;
  }

  private nextStorageVersion(previous: StorageVersion | null | undefined, actorId: string): string {
    const parsed = this.parseStorageVersion(previous);
    const nextMajor = parsed.parts[0] + 1;
    return `${nextMajor}.0.0.0.${this.versionSourceToken(actorId)}`;
  }

  private resolveOwnerId(space: StorageSpace, existing: PersistedRecord | null, actorId: string, ownerOverride?: string): string | null {
    if (space === 'user') {
      if (existing?.ownerId) {
        // If migrating from peer ID format to epub format, take ownership.
        if (!this.signingKeys && this.isPeerIdFormat(existing.ownerId) && !this.isPeerIdFormat(actorId)) {
          return actorId;
        }
        return existing.ownerId;
      }
      const requested = String(ownerOverride ?? '').trim();
      return requested || actorId;
    }
    if (space === 'public' || space === 'frozen' || space === 'epublic') return null;
    return existing?.ownerId ?? null;
  }

  private assertCanWrite(space: StorageSpace, existing: PersistedRecord | null, actorId: string, ownerOverride?: string, allowSystemWrite = false): void {
    if (!this.canWrite(space, existing, actorId, ownerOverride, allowSystemWrite)) {
      throw new Error(`Write denied for ${space} space key`);
    }
  }

  private canWrite(space: StorageSpace, existing: PersistedRecord | null, actorId: string, ownerOverride?: string, allowSystemWrite = false): boolean {
    if (space === 'public') return true;
    if (space === 'epublic') return allowSystemWrite === true;
    if (space === 'private') return actorId === this.userId;
    if (space === 'user') {
      if (!existing) return true;
      // Allow write if current actor is owner
      if (existing.ownerId === actorId) return true;
      // Allow write if owner is being explicitly migrated via override
      if (ownerOverride && String(ownerOverride).trim()) return true;
      // Auto-allow migration from old peer ID format to new epub format:
      // if existing owner is 64-char hex (peer ID) and current actor is not hex format (epub),
      // allow the write as an implicit identity migration.
      if (!this.signingKeys && this.isPeerIdFormat(existing.ownerId) && !this.isPeerIdFormat(actorId)) {
        return true;
      }
      return false;
    }
    if (space === 'frozen') {
      return !existing;
    }
    return false;
  }

  private isPeerIdFormat(id: string | null): boolean {
    if (!id) return false;
    const str = String(id).trim();
    // Peer IDs are 64 hex characters; epub format is compact like "x.y" or similar
    return /^[0-9a-f]{64}$/i.test(str);
  }

  private assertCanDelete(space: StorageSpace, existing: PersistedRecord, actorId: string, allowSystemWrite = false): void {
    if (!this.canDelete(space, existing, actorId, allowSystemWrite)) {
      throw new Error(`Delete denied for ${space} space key`);
    }
  }

  private tombstonePk(space: StorageSpace, key: string): string {
    return `${TOMBSTONE_SPACE}:${this.makePk(space, key)}`;
  }

  private async tombstoneOf(space: StorageSpace, key: string): Promise<Tombstone | null> {
    const held = await this.requireDriver().get(this.tombstonePk(space, key));
    const t = held?.value as Tombstone | undefined;
    if (!t || typeof t.at !== 'number') return null;
    if (Date.now() - t.at > TOMBSTONE_KEEP_MS) { await this.requireDriver().delete(held!.pk); return null; }
    return t;
  }

  /** Keeps a delete (newer than any kept for the key) as the key's tombstone. */
  private async keepTombstone(mutation: StorageMutation, ownerId: string | null): Promise<void> {
    if (mutation.space === 'private') return;
    const had = await this.tombstoneOf(mutation.space, mutation.key);
    if (had && had.at >= mutation.timestamp) return;
    const t: Tombstone = { space: mutation.space, key: mutation.key, ownerId, actorId: mutation.actorId, at: mutation.timestamp, signer: mutation.signer ?? null, sig: mutation.sig ?? null };
    await this.requireDriver().put({
      pk: this.tombstonePk(mutation.space, mutation.key), space: TOMBSTONE_SPACE, key: mutation.key,
      ownerId, modifiedBy: null, value: t, valueCipher: null, createdAt: t.at, updatedAt: t.at, version: 0,
    } as PersistedRecord);
  }

  /** The delete a tombstone keeps, as it was sent (signed), to pass on. */
  private tombstoneMutation(t: Tombstone): StorageMutation {
    return {
      __ppType: 'pp-storage-op-v1', opId: `tomb-${this.makeMutationId(this.userId)}`, op: 'delete',
      space: t.space, key: t.key, actorId: t.actorId, timestamp: t.at, record: null,
      ownerId: t.ownerId, ...(t.signer ? { signer: t.signer, sig: t.sig } : {}),
    };
  }

  /**
   * Whether an arriving record was deleted after it was written: its key has a tombstone newer than
   * it, by someone who may delete it (its owner, for a user record).
   */
  private async deletedSince(mutation: StorageMutation): Promise<boolean> {
    const t = await this.tombstoneOf(mutation.space, mutation.key);
    if (!t) return false;
    const at = Number(mutation.timestamp ?? mutation.record?.updatedAt ?? 0);
    if (at > t.at) return false;
    if (mutation.space === 'user') {
      const owner = mutation.record?.ownerId ?? mutation.actorId;
      return !t.ownerId || t.ownerId === owner;
    }
    return mutation.space === 'public';
  }

  private canDelete(space: StorageSpace, existing: PersistedRecord, actorId: string, allowSystemWrite = false): boolean {
    if (space === 'public') return true;
    if (space === 'epublic') return allowSystemWrite === true;
    if (space === 'private') return actorId === this.userId;
    if (space === 'user') return existing.ownerId === actorId;
    if (space === 'frozen') return false;
    return false;
  }

  private async encodeValueForStore(space: StorageSpace, value: unknown): Promise<{ value: unknown; valueCipher: CipherPayload | null }> {
    if (space !== 'private') {
      return { value, valueCipher: null };
    }

    const cipher = await this.encryptPrivateValue(value);
    return { value: null, valueCipher: cipher };
  }

  private async decodeValueForRead(record: PersistedRecord, readerId: string): Promise<unknown> {
    if (record.space !== 'private') {
      return record.value;
    }
    if (readerId !== this.userId) {
      throw new Error('Read denied for private space key');
    }
    if (!record.valueCipher) {
      throw new Error('Missing cipher for private value');
    }
    return await this.decryptPrivateValue(record.valueCipher);
  }

  private isSyncEnvelope(value: unknown): value is SyncEnvelope {
    const maybe = value as Partial<SyncEnvelope> | null;
    return !!maybe &&
      maybe.__ppType === 'pp-storage-sync-v1' &&
      typeof maybe.from === 'string' &&
      typeof maybe.timestamp === 'number' &&
      this.isCipherPayload(maybe.cipher);
  }

  private isStorageMutation(value: unknown): value is StorageMutation {
    const maybe = value as Partial<StorageMutation> | null;
    return !!maybe &&
      maybe.__ppType === 'pp-storage-op-v1' &&
      typeof maybe.opId === 'string' &&
      (maybe.op === 'upsert' || maybe.op === 'delete') &&
      (maybe.space === 'public' || maybe.space === 'user' || maybe.space === 'frozen' || maybe.space === 'private' || maybe.space === 'epublic') &&
      typeof maybe.key === 'string' &&
      typeof maybe.actorId === 'string' &&
      typeof maybe.timestamp === 'number';
  }

  private isStorageRetrieveRequest(value: unknown): value is StorageRetrieveRequest {
    const maybe = value as Partial<StorageRetrieveRequest> | null;
    return !!maybe &&
      maybe.__ppType === 'pp-storage-req-v1' &&
      typeof maybe.reqId === 'string' &&
      (maybe.space === 'public' || maybe.space === 'user' || maybe.space === 'frozen' || maybe.space === 'private' || maybe.space === 'epublic') &&
      typeof maybe.key === 'string' &&
      typeof maybe.actorId === 'string' &&
      typeof maybe.timestamp === 'number';
  }

  private isStorageRetrieveResponse(value: unknown): value is StorageRetrieveResponse {
    const maybe = value as Partial<StorageRetrieveResponse> | null;
    return !!maybe &&
      maybe.__ppType === 'pp-storage-res-v1' &&
      typeof maybe.reqId === 'string' &&
      (maybe.space === 'public' || maybe.space === 'user' || maybe.space === 'frozen' || maybe.space === 'private' || maybe.space === 'epublic') &&
      typeof maybe.key === 'string' &&
      typeof maybe.actorId === 'string' &&
      typeof maybe.timestamp === 'number' &&
      (maybe.record === null || typeof maybe.record === 'object');
  }


  private isStorageDigest(value: unknown): value is StorageDigest {
    const maybe = value as Partial<StorageDigest> | null;
    return !!maybe &&
      maybe.__ppType === 'pp-storage-digest-v1' &&
      typeof maybe.actorId === 'string' &&
      typeof maybe.timestamp === 'number' &&
      Array.isArray(maybe.entries);
  }

  /**
   * Tell a neighbour that just linked up which mutable records this node
   * subscribes to and which version of each it holds. Frozen records are
   * content-addressed and fetched on demand, so they stay out of it.
   */
  private async sendDigest(targetPeerId: string): Promise<void> {
    if (this.closed || !this.driver || !this.gossip?.sendDirect) return;
    const target = String(targetPeerId ?? '').trim();
    if (!target) return;
    const entries: StorageDigestEntry[] = [];
    const listed = new Set<string>();
    for (const [pk, { space, key }] of this.subscribedEntries) {
      if (space === 'private' || space === 'frozen') continue;
      const existing = await this.driver.get(pk);
      entries.push([space, key, existing?.version ?? null]);
      listed.add(pk);
      if (entries.length >= DIGEST_MAX_ENTRIES) break;
    }
    // What this node holds of the namespaces it replicates, so the neighbour pushes only what is newer.
    for (const space of REPLICATED_SPACES) {
      if (!this.replicate.length || entries.length >= DIGEST_MAX_ENTRIES) break;
      for (const record of await this.driver.listBySpace(space)) {
        if (!this.replicates(record.key) || listed.has(record.pk)) continue;
        entries.push([space, record.key, record.version]);
        listed.add(record.pk);
        if (entries.length >= DIGEST_MAX_ENTRIES) break;
      }
    }
    if ((entries.length === 0 && !this.replicate.length) || this.closed) return;
    const digest: StorageDigest = {
      __ppType: 'pp-storage-digest-v1',
      actorId: this.userId,
      timestamp: Date.now(),
      ...(this.peerId ? { origin: this.peerId } : {}),
      entries,
      ...(this.replicate.length ? { prefixes: this.replicate } : {}),
    };
    // A link that has just come up may not carry messages yet (no route): try again a few times,
    // or a newcomer would miss the whole catch-up and see records only as they next change.
    const envelope = await this.syncEnvelope(digest);
    for (let attempt = 0; attempt < DIGEST_SEND_ATTEMPTS && !this.closed; attempt++) {
      try {
        if (this.gossip.sendDirect(target, envelope)) return;
      } catch {
        // no route yet
      }
      await new Promise((resolve) => setTimeout(resolve, DIGEST_RETRY_MS));
    }
  }

  /**
   * Answer a neighbour's digest: push every record this node holds newer
   * than the version listed, and ask directly for every subscribed record
   * the neighbour holds newer than ours.
   */
  private async handleDigest(digest: StorageDigest, fromPeerId?: string): Promise<void> {
    if (this.fromSelf(digest)) return;
    const target = (typeof digest.origin === 'string' && digest.origin.trim()) || String(fromPeerId ?? '').trim();
    if (!target || !this.gossip?.sendDirect) return;
    const driver = this.requireDriver();
    let pushed = 0;
    for (const entry of digest.entries.slice(0, DIGEST_MAX_ENTRIES)) {
      if (this.closed) return;
      if (!Array.isArray(entry) || entry.length < 3) continue;
      const [space, rawKey, rawVersion] = entry as [unknown, unknown, unknown];
      if (space !== 'public' && space !== 'user' && space !== 'epublic') continue;
      if (typeof rawKey !== 'string') continue;
      const key = rawKey.trim();
      if (!key || key.length > 2048) continue;
      const theirVersion = (typeof rawVersion === 'string' || typeof rawVersion === 'number') ? rawVersion as StorageVersion : null;
      const existing = await driver.get(this.makePk(space, key));
      if (!existing && theirVersion != null && pushed < DIGEST_MAX_PUSHES) {
        // They hold a record deleted here: they were away when it went. Send them the delete.
        const t = await this.tombstoneOf(space, key);
        if (t) {
          pushed += 1;
          try { this.gossip.sendDirect(target, await this.syncEnvelope(this.tombstoneMutation(t))); } catch { /* best effort */ }
          continue;
        }
      }
      if (existing) {
        const cmp = theirVersion == null ? 1 : this.compareStorageVersions(existing.version, theirVersion);
        if (cmp > 0 && pushed < DIGEST_MAX_PUSHES) {
          pushed += 1;
          const mutation: StorageMutation = {
            __ppType: 'pp-storage-op-v1',
            opId: `digest-${this.makeMutationId(this.userId)}`,
            op: 'upsert',
            space,
            key,
            actorId: this.userId,
            timestamp: existing.updatedAt,
            record: existing,
          };
          try {
            this.gossip.sendDirect(target, await this.syncEnvelope(mutation));
          } catch {
            // best effort; the record still reaches them through gossip
          }
        }
        if (cmp >= 0) continue;
      }
      if (theirVersion == null || !this.isSubscribed(space, key)) continue;
      const request: StorageRetrieveRequest = {
        __ppType: 'pp-storage-req-v1',
        reqId: `${this.makeMutationId(this.userId)}-req`,
        space,
        key,
        actorId: this.userId,
        timestamp: Date.now(),
        ...(this.peerId ? { origin: this.peerId } : {}),
      };
      try {
        this.gossip.sendDirect(target, await this.syncEnvelope(request));
      } catch {
        // best effort
      }
    }
    // The neighbour replicates some namespaces in full: send it every record held here under them that
    // it did not list (it may not know those keys exist), as the mutations it would have heard.
    const prefixes = Array.isArray(digest.prefixes) ? digest.prefixes.filter((p): p is string => typeof p === 'string' && p.length > 0).slice(0, 32) : [];
    if (!prefixes.length) return;
    const theirs = new Set<string>();
    for (const entry of digest.entries.slice(0, DIGEST_MAX_ENTRIES)) {
      if (Array.isArray(entry) && typeof entry[1] === 'string') theirs.add(this.makePk(entry[0] as StorageSpace, entry[1].trim()));
    }
    for (const space of REPLICATED_SPACES) {
      for (const record of await driver.listBySpace(space)) {
        if (this.closed || pushed >= DIGEST_MAX_PUSHES) return;
        if (theirs.has(record.pk) || !prefixes.some((p) => record.key.startsWith(p))) continue;
        pushed += 1;
        const mutation: StorageMutation = {
          __ppType: 'pp-storage-op-v1',
          opId: `digest-${this.makeMutationId(this.userId)}`,
          op: 'upsert',
          space,
          key: record.key,
          actorId: this.userId,
          timestamp: record.updatedAt,
          record,
        };
        try {
          this.gossip.sendDirect(target, await this.syncEnvelope(mutation));
        } catch {
          // best effort
        }
      }
    }
    // And the deletes kept here under them, so a newcomer refuses those records too when a peer
    // that was away offers them.
    for (const held of await driver.listBySpace(TOMBSTONE_SPACE)) {
      if (this.closed || pushed >= DIGEST_MAX_PUSHES) return;
      const t = held.value as Tombstone | undefined;
      if (!t || typeof t.at !== 'number' || Date.now() - t.at > TOMBSTONE_KEEP_MS) continue;
      if (!prefixes.some((p) => t.key.startsWith(p))) continue;
      pushed += 1;
      try { this.gossip.sendDirect(target, await this.syncEnvelope(this.tombstoneMutation(t))); } catch { /* best effort */ }
    }
  }

  /** Whether this node replicates a key in full (a `replicate` prefix). */
  private replicates(key: string): boolean {
    return this.replicate.some((p) => key.startsWith(p));
  }

  private isCrossTabNotice(value: unknown): value is StorageCrossTabNotice {
    const maybe = value as Partial<StorageCrossTabNotice> | null;
    return !!(
      maybe &&
      maybe.__ppType === 'pp-storage-cross-tab-v1' &&
      typeof maybe.id === 'string' &&
      typeof maybe.source === 'string' &&
      (maybe.op === 'upsert' || maybe.op === 'delete') &&
      typeof maybe.space === 'string' &&
      typeof maybe.key === 'string' &&
      typeof maybe.actorId === 'string' &&
      typeof maybe.timestamp === 'number'
    );
  }
  private isCipherPayload(value: unknown): value is CipherPayload {
    const maybe = value as Partial<CipherPayload> | null;
    return !!maybe &&
      maybe.alg === 'A256GCM' &&
      typeof maybe.iv === 'string' &&
      typeof maybe.ct === 'string';
  }

  private async encryptSyncPayload(payload: StorageSyncPayload): Promise<CipherPayload> {
    const key = await this.deriveAesKey(`peerpigeon:storage-sync:v1:${this.sessionId}:${this.syncSecret}`);
    return await this.encryptJson(payload, key);
  }

  private async decryptSyncEnvelope(cipher: CipherPayload): Promise<unknown | null> {
    try {
      const key = await this.deriveAesKey(`peerpigeon:storage-sync:v1:${this.sessionId}:${this.syncSecret}`);
      return await this.decryptJson(cipher, key);
    } catch {
      return null;
    }
  }

  private async encryptPrivateValue(value: unknown): Promise<CipherPayload> {
    const key = await this.deriveAesKey(`peerpigeon:storage-private:v1:${this.userId}:${this.sessionId}:${this.syncSecret}`);
    return await this.encryptJson(value, key);
  }

  private async decryptPrivateValue(cipher: CipherPayload): Promise<unknown> {
    const key = await this.deriveAesKey(`peerpigeon:storage-private:v1:${this.userId}:${this.sessionId}:${this.syncSecret}`);
    return await this.decryptJson(cipher, key);
  }

  private async deriveAesKey(seed: string): Promise<CryptoKey> {
    const seedBytes = new TextEncoder().encode(seed);
    const digest = await subtle().digest('SHA-256', seedBytes);
    return await subtle().importKey(
      'raw',
      digest,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  private async encryptJson(value: unknown, key: CryptoKey): Promise<CipherPayload> {
    const ivBuffer = new ArrayBuffer(12);
    const ivView = new Uint8Array(ivBuffer);
    globalThis.crypto.getRandomValues(ivView);
    const plainBytes = new TextEncoder().encode(JSON.stringify(value));
    const cipherBuffer = await subtle().encrypt(
      { name: 'AES-GCM', iv: ivBuffer },
      key,
      plainBytes
    );

    return {
      alg: 'A256GCM',
      iv: this.toBase64Url(ivView),
      ct: this.toBase64Url(new Uint8Array(cipherBuffer)),
    };
  }

  private async decryptJson(cipher: CipherPayload, key: CryptoKey): Promise<unknown> {
    const iv = this.fromBase64Url(cipher.iv);
    const ivCopy = new Uint8Array(new ArrayBuffer(iv.byteLength));
    ivCopy.set(iv);
    const data = this.fromBase64Url(cipher.ct);
    const cipherCopy = new Uint8Array(new ArrayBuffer(data.byteLength));
    cipherCopy.set(data);
    const plainBuffer = await subtle().decrypt(
      { name: 'AES-GCM', iv: ivCopy },
      key,
      cipherCopy
    );

    const text = new TextDecoder().decode(plainBuffer);
    try {
      return JSON.parse(text);
    } catch {
      throw new Error('storage decrypt produced non-JSON payload');
    }
  }

  private toBase64Url(buffer: ArrayBuffer | Uint8Array): string {
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  private fromBase64Url(text: string): Uint8Array {
    const raw = String(text ?? '');
    const normalized = raw.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
    const binary = atob(padded);
    const out = new Uint8Array(new ArrayBuffer(binary.length));
    for (let i = 0; i < binary.length; i++) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  }
}
