import { subtle } from './subtle.js';
import { decryptMessageWithMeta, encryptMessageWithMeta, generateRandomPair, hasPostQuantumKeys, signMessage, upgradePair, verifyMessage } from 'unsea';
import { peerIdOf } from 'freertc/client';
import type { DirectMessage, GossipBroadcastOptions, GossipMessage } from './gossip.js';

export const CRYPTO_PUBLIC_INFO_TYPE = 'pp-crypto-public-info-v1';
export const CRYPTO_PUBLIC_REQUEST_TYPE = 'pp-crypto-public-request-v1';
const KEY_REQUEST_MIN_INTERVAL_MS = 5_000;
// A neighbour's first frames can be refused while its channel proves itself (freertc accepts none
// until the first pong), so the key exchange that runs on connect is tried again at these delays
// rather than waiting for the next periodic announce.
const KEY_EXCHANGE_RETRY_DELAYS_MS = [250, 500, 1_000, 2_000, 4_000];
export const ENCRYPTED_BROADCAST_TYPE = 'pp-encrypted-broadcast-v1';
export const ENCRYPTED_DIRECT_TYPE = 'pp-encrypted-direct-v1';

// Direct messages are post-quantum hybrid encrypted (unsea 3: ECDH P-256 and
// ML-KEM-768 together) when the recipient has announced an ML-KEM key (kpub);
// to a peer that has not, they use ECDH alone, as before.
export type PeerPigeonKeyPair = {
  pub: string;
  priv: string;
  epub: string;
  epriv: string;
  qpub?: string;
  qpriv?: string;
  kpub?: string;
  kpriv?: string;
};

export type PeerPublicKey = {
  peerId: string;
  pub: string;
  epub: string;
  /** ML-KEM-768 public key, when the peer has one. */
  kpub?: string;
  updatedAt: number;
  local: boolean;
};

const ML_KEM_768_PUBLIC_KEY_CHARS = 1579; // 1184 bytes, base64url

export type RoomCipher = {
  alg: 'A256GCM';
  iv: string;
  ct: string;
};

export type EncryptedBroadcastPayload = {
  __ppType: typeof ENCRYPTED_BROADCAST_TYPE;
  from: string;
  roomCipher: RoomCipher;
  timestamp: number;
};

export type EncryptedDirectPayload = {
  __ppType: typeof ENCRYPTED_DIRECT_TYPE;
  from: string;
  to: string;
  cipher: unknown;
  timestamp: number;
};

export type PeerPigeonCryptoOptions = {
  /** Room scope mixed into the AES-GCM room key. */
  roomId: string;
  /** Optional shared secret mixed into the room key. */
  roomSecret?: string;
  /** Supply an identity (from exportIdentity() on another device) instead of the one kept here. */
  keyPair?: PeerPigeonKeyPair;
  /**
   * Where the identity is kept, so a peer is the same person when it comes back:
   * 'local' (or true, the default) keeps it in localStorage, for every tab and
   * visit of this browser; 'session' keeps it for this tab only; false keeps none.
   * The records a peer owns (its user space, its private space) stay its own
   * only while it keeps this identity.
   */
  persistKeyPair?: boolean | 'local' | 'session';
  /** Storage key prefix for the kept identity. */
  storageKey?: string;
  /** Key advertisement interval. Default 10 seconds; 0 disables it. */
  announceIntervalMs?: number;
  /** Default wait for direct-message key discovery. Default 8 seconds. */
  keyDiscoveryTimeoutMs?: number;
};

export type PeerPigeonCryptoEvents = {
  keyDiscovered: (key: PeerPublicKey) => void;
  encryptedBroadcastReceived: (data: {
    plaintext: string;
    payload: EncryptedBroadcastPayload;
    message: GossipMessage;
    local: boolean;
    fromPeer?: string;
    receivedAt: number;
  }) => void;
  encryptedDirectReceived: (data: {
    plaintext: string;
    payload: EncryptedDirectPayload;
    message: DirectMessage;
  }) => void;
  error: (error: Error) => void;
};

interface CryptoMeshLike {
  on(event: 'peer:connected', handler: (peerId: string) => void): void;
  on(event: 'signaling:connected', handler: (data: { clientId: string }) => void): void;
  off(event: 'peer:connected', handler: (peerId: string) => void): void;
  off(event: 'signaling:connected', handler: (data: { clientId: string }) => void): void;
  getClientId(): string | null;
  getConnectedPeers(): string[];
  /** The peer's identity (freertc): its peer ID is a hash of its key. Signs which keys are this peer's. */
  getPeerIdentity?(): { peerId: string; publicKey: string; privateKey: string } | null;
  getIdentityMode?(): 'transition' | 'required';
}

interface CryptoGossipLike {
  broadcast(data: unknown, metadata?: Record<string, unknown>, options?: GossipBroadcastOptions): string;
  broadcastReliable(data: unknown, metadata?: Record<string, unknown>, options?: Omit<GossipBroadcastOptions, 'trackDelivery'>): string;
  sendDirect(targetPeerId: string, data: unknown, options?: { connectedOnly?: boolean }): string | null;
  on(event: 'messageReceived', callback: (data: { message: GossipMessage; local: boolean; fromPeer?: string; receivedAt?: number }) => void): void;
  on(event: 'directMessageReceived', callback: (data: { message: DirectMessage }) => void): void;
  off(event: 'messageReceived', callback: (data: { message: GossipMessage; local: boolean; fromPeer?: string; receivedAt?: number }) => void): void;
  off(event: 'directMessageReceived', callback: (data: { message: DirectMessage }) => void): void;
}

type CryptoPublicInfoPayload = {
  __ppType: typeof CRYPTO_PUBLIC_INFO_TYPE;
  from: string;
  pub: string;
  epub: string;
  kpub?: string;
  timestamp: number;
  /** The peer's identity key (its peer ID is a hash of it) and its signature over these keys: nobody can
   * hand out keys under another peer's ID (and read what is then encrypted to it). */
  idKey?: string;
  idSig?: string;
};

/** What a peer's identity signs to say these keys are its own. */
const publicInfoText = (p: { from: string; pub: string; epub: string; kpub?: string; timestamp: number }): string =>
  JSON.stringify(['peerpigeon-keys', 1, p.from, p.pub, p.epub, p.kpub ?? null, p.timestamp]);

type CryptoPublicRequestPayload = {
  __ppType: typeof CRYPTO_PUBLIC_REQUEST_TYPE;
  from: string;
  to: string;
  timestamp: number;
};

export class PeerPigeonCryptoProtocol {
  private readonly mesh: CryptoMeshLike;
  private readonly gossip: CryptoGossipLike;
  private readonly options: Required<Omit<PeerPigeonCryptoOptions, 'keyPair' | 'persistKeyPair'>> & { keyPair?: PeerPigeonKeyPair; persistKeyPair: false | 'local' | 'session' };
  private keyPair: PeerPigeonKeyPair | null = null;
  private readonly publicKeys = new Map<string, PeerPublicKey>();
  private readonly callbacks: Partial<Record<keyof PeerPigeonCryptoEvents, Set<Function>>> = {};
  private announceTimer: ReturnType<typeof setInterval> | null = null;
  private initialized = false;
  /** Broadcasts seen for other rooms, counted rather than reported as errors. */
  private foreignBroadcasts = 0;

  private readonly onGossipMessageBound = (data: { message: GossipMessage; local: boolean; fromPeer?: string; receivedAt?: number }): void => {
    this.handleGossipMessage(data).catch((error) => this.emitError(error));
  };
  private readonly onDirectMessageBound = (data: { message: DirectMessage }): void => {
    this.handleDirectMessage(data.message).catch((error) => this.emitError(error));
  };
  private readonly keyExchangeTimers = new Set<ReturnType<typeof setTimeout>>();
  private readonly onPeerConnectedBound = (peerId: string): void => {
    this.exchangeKeysWithNeighbour(peerId, 0);
  };
  private readonly onSignalingConnectedBound = (): void => {
    this.registerLocalKey();
    this.signLocalInfo().then(() => this.announcePublicKey()).catch((error) => this.emitError(error));
  };
  /** This peer's keys, signed by its identity, for the peer ID they were signed for. */
  private signedLocalInfo: CryptoPublicInfoPayload | null = null;
  private async signLocalInfo(): Promise<void> {
    const peerId = String(this.mesh.getClientId() ?? '').trim();
    const identity = this.mesh.getPeerIdentity?.() ?? null;
    if (!peerId || !this.keyPair || !identity || identity.peerId !== peerId) return;
    if (this.signedLocalInfo?.from === peerId) return;
    const info = {
      __ppType: CRYPTO_PUBLIC_INFO_TYPE as typeof CRYPTO_PUBLIC_INFO_TYPE,
      from: peerId,
      pub: this.keyPair.pub,
      epub: this.keyPair.epub,
      ...(this.keyPair.kpub ? { kpub: this.keyPair.kpub } : {}),
      timestamp: Date.now(),
    };
    this.signedLocalInfo = { ...info, idKey: identity.publicKey, idSig: await signMessage(publicInfoText(info), identity.privateKey) };
  }
  /** Peers whose keys came signed: from then on unsigned keys "from" them are not taken. */
  private readonly signedKeyPeers = new Set<string>();
  /**
   * Keys another peer hands out count only when that peer's identity signed them. In transition an older
   * peer's unsigned keys are still taken, unless keys signed by that peer have come before.
   */
  private async acceptPublicInfo(payload: CryptoPublicInfoPayload): Promise<void> {
    if (payload.from === this.mesh.getClientId()) return;
    if (payload.idKey === undefined && payload.idSig === undefined) {
      const transition = !this.mesh.getPeerIdentity?.() || this.mesh.getIdentityMode?.() !== 'required';
      if (transition && !this.signedKeyPeers.has(payload.from)) this.upsertPublicKey(payload.from, payload);
      return;
    }
    if (typeof payload.idKey !== 'string' || typeof payload.idSig !== 'string' || !Number.isFinite(payload.timestamp)) return;
    try {
      if (await peerIdOf(payload.idKey) !== payload.from) return;
      if (!await verifyMessage(publicInfoText(payload), payload.idSig, payload.idKey)) return;
    } catch {
      return;
    }
    this.signedKeyPeers.add(payload.from);
    this.upsertPublicKey(payload.from, payload);
  }

  constructor(mesh: CryptoMeshLike, gossip: CryptoGossipLike, options: PeerPigeonCryptoOptions) {
    const roomId = String(options.roomId ?? '').trim();
    if (!roomId) throw new Error('PeerPigeonCryptoProtocol requires a non-empty roomId');
    this.mesh = mesh;
    this.gossip = gossip;
    this.options = {
      roomId,
      roomSecret: String(options.roomSecret ?? ''),
      keyPair: options.keyPair,
      persistKeyPair: options.persistKeyPair === undefined || options.persistKeyPair === true ? 'local' : options.persistKeyPair,
      storageKey: String(options.storageKey ?? 'peerpigeon:crypto-keys:v1'),
      announceIntervalMs: options.announceIntervalMs ?? 10_000,
      keyDiscoveryTimeoutMs: options.keyDiscoveryTimeoutMs ?? 8_000,
    };
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    const pair = this.options.keyPair ?? this.loadStoredKeyPair() ?? await generateRandomPair();
    this.validateKeyPair(pair);
    // A pair from before post-quantum keys (stored, or supplied) gets them.
    this.keyPair = hasPostQuantumKeys(pair) && pair.kpriv ? pair : upgradePair(pair);
    this.persistKeyPair(this.keyPair);
    this.initialized = true;
    this.gossip.on('messageReceived', this.onGossipMessageBound);
    this.gossip.on('directMessageReceived', this.onDirectMessageBound);
    this.mesh.on('peer:connected', this.onPeerConnectedBound);
    this.mesh.on('signaling:connected', this.onSignalingConnectedBound);
    this.registerLocalKey();
    await this.signLocalInfo().catch(() => {});
    this.announcePublicKey();
    if (this.options.announceIntervalMs > 0) {
      this.announceTimer = setInterval(() => this.announcePublicKey(), this.options.announceIntervalMs);
    }
  }

  getKeyPair(): Readonly<PeerPigeonKeyPair> {
    if (!this.keyPair) throw new Error('Crypto protocol has not been initialized');
    return { ...this.keyPair };
  }

  getPublicKey(peerId: string): PeerPublicKey | null {
    const value = this.publicKeys.get(String(peerId ?? '').trim());
    return value ? { ...value } : null;
  }

  /** How many broadcasts this node has seen for rooms it is not in. */
  getForeignBroadcastCount(): number {
    return this.foreignBroadcasts;
  }

  getKnownPeerKeys(): PeerPublicKey[] {
    return Array.from(this.publicKeys.values())
      .map((value) => ({ ...value }))
      .sort((a, b) => a.peerId.localeCompare(b.peerId));
  }

  announcePublicKey(): void {
    const payload = this.localPublicInfoPayload();
    if (!payload) return;
    this.gossip.broadcast(payload, { sender: payload.from, timestamp: payload.timestamp, internal: true });
    for (const peerId of this.mesh.getConnectedPeers()) this.sendPublicInfoDirect(peerId, payload);
  }

  private readonly keyRequestedAt = new Map<string, number>();

  requestPeerKey(peerId: string): void {
    const self = String(this.mesh.getClientId() ?? '').trim();
    const target = String(peerId ?? '').trim();
    if (!self || !target || target === self) return;
    // One ask per peer per few seconds. Every encrypted send to a peer whose
    // key is still unknown asked again — direct and broadcast — so a peer
    // that never answered (gone, or its announcement lost) drew a request
    // per message from every node that tried to reach it, and each request
    // was a broadcast the whole room decrypted.
    const now = Date.now();
    if (now - (this.keyRequestedAt.get(target) ?? 0) < KEY_REQUEST_MIN_INTERVAL_MS) return;
    this.keyRequestedAt.set(target, now);
    if (this.keyRequestedAt.size > 512) this.keyRequestedAt.delete(this.keyRequestedAt.keys().next().value as string);
    const payload: CryptoPublicRequestPayload = {
      __ppType: CRYPTO_PUBLIC_REQUEST_TYPE,
      from: self,
      to: target,
      timestamp: Date.now(),
    };
    this.gossip.sendDirect(target, payload, { connectedOnly: true });
    this.gossip.broadcast(payload, { sender: self, timestamp: payload.timestamp, internal: true });
  }

  async waitForPeerKey(peerId: string, timeoutMs: number = this.options.keyDiscoveryTimeoutMs): Promise<PeerPublicKey> {
    const target = String(peerId ?? '').trim();
    const existing = this.getPublicKey(target);
    if (existing) return existing;
    this.requestPeerKey(target);
    return await new Promise<PeerPublicKey>((resolve, reject) => {
      const handler = (key: PeerPublicKey): void => {
        if (key.peerId !== target) return;
        clearTimeout(timer);
        this.off('keyDiscovered', handler);
        resolve({ ...key });
      };
      const timer = setTimeout(() => {
        this.off('keyDiscovered', handler);
        reject(new Error(`Timed out discovering encryption key for peer ${target}`));
      }, Math.max(0, timeoutMs));
      this.on('keyDiscovered', handler);
    });
  }

  async encryptRoom(plaintext: string): Promise<RoomCipher> {
    const cryptoApi = this.cryptoApi();
    const key = await this.deriveRoomKey();
    const iv = cryptoApi.getRandomValues(new Uint8Array(12));
    const cipher = await subtle().encrypt(
      { name: 'AES-GCM', iv },
      key,
      new TextEncoder().encode(String(plaintext))
    );
    return { alg: 'A256GCM', iv: this.toBase64Url(iv), ct: this.toBase64Url(new Uint8Array(cipher)) };
  }

  async decryptRoom(cipher: RoomCipher): Promise<string> {
    if (!cipher || cipher.alg !== 'A256GCM') throw new Error('Unsupported room cipher');
    const plaintext = await subtle().decrypt(
      { name: 'AES-GCM', iv: this.fromBase64Url(cipher.iv) as BufferSource },
      await this.deriveRoomKey(),
      this.fromBase64Url(cipher.ct) as BufferSource
    );
    return new TextDecoder().decode(plaintext);
  }

  async createEncryptedBroadcast(plaintext: string): Promise<EncryptedBroadcastPayload> {
    return {
      __ppType: ENCRYPTED_BROADCAST_TYPE,
      from: String(this.mesh.getClientId() ?? '').trim(),
      roomCipher: await this.encryptRoom(plaintext),
      timestamp: Date.now(),
    };
  }

  async createEncryptedDirect(peerId: string, plaintext: string, timeoutMs?: number): Promise<EncryptedDirectPayload> {
    if (!this.keyPair) throw new Error('Crypto protocol has not been initialized');
    const target = String(peerId ?? '').trim();
    const recipient = this.getPublicKey(target) ?? await this.waitForPeerKey(target, timeoutMs);
    return {
      __ppType: ENCRYPTED_DIRECT_TYPE,
      from: String(this.mesh.getClientId() ?? '').trim(),
      to: target,
      cipher: await encryptMessageWithMeta(
        String(plaintext),
        recipient.kpub ? { epub: recipient.epub, kpub: recipient.kpub } : { epub: recipient.epub }
      ),
      timestamp: Date.now(),
    };
  }

  async broadcastEncrypted(
    plaintext: string,
    metadata: Record<string, unknown> = {},
    options: GossipBroadcastOptions = {}
  ): Promise<string> {
    const payload = await this.createEncryptedBroadcast(plaintext);
    const messageMetadata = { ...metadata, encrypted: true, sender: payload.from, timestamp: payload.timestamp };
    return options.trackDelivery
      ? this.gossip.broadcastReliable(payload, messageMetadata, options)
      : this.gossip.broadcast(payload, messageMetadata, options);
  }

  async sendEncryptedDirect(peerId: string, plaintext: string, timeoutMs?: number): Promise<string> {
    const payload = await this.createEncryptedDirect(peerId, plaintext, timeoutMs);
    const messageId = this.gossip.sendDirect(payload.to, payload);
    if (!messageId) throw new Error(`No route to peer ${payload.to}`);
    return messageId;
  }

  async decryptEncryptedBroadcast(payload: EncryptedBroadcastPayload): Promise<string> {
    return await this.decryptRoom(payload.roomCipher);
  }

  async decryptEncryptedDirect(payload: EncryptedDirectPayload): Promise<string> {
    if (!this.keyPair) throw new Error('Crypto protocol has not been initialized');
    // The whole pair: a post-quantum message needs kpriv as well as epriv.
    return await decryptMessageWithMeta(payload.cipher, this.keyPair);
  }

  on<K extends keyof PeerPigeonCryptoEvents>(event: K, callback: PeerPigeonCryptoEvents[K]): void {
    const callbacks = this.callbacks[event];
    if (callbacks) callbacks.add(callback);
    else this.callbacks[event] = new Set([callback]);
  }

  off<K extends keyof PeerPigeonCryptoEvents>(event: K, callback: PeerPigeonCryptoEvents[K]): void {
    this.callbacks[event]?.delete(callback);
  }

  destroy(): void {
    if (this.announceTimer) clearInterval(this.announceTimer);
    this.announceTimer = null;
    for (const timer of this.keyExchangeTimers) clearTimeout(timer);
    this.keyExchangeTimers.clear();
    if (this.initialized) {
      this.gossip.off('messageReceived', this.onGossipMessageBound);
      this.gossip.off('directMessageReceived', this.onDirectMessageBound);
      this.mesh.off('peer:connected', this.onPeerConnectedBound);
      this.mesh.off('signaling:connected', this.onSignalingConnectedBound);
    }
    this.initialized = false;
    this.publicKeys.clear();
    for (const callbacks of Object.values(this.callbacks)) callbacks?.clear();
  }

  static isProtocolPayload(value: unknown): boolean {
    if (!value || typeof value !== 'object') return false;
    const type = (value as { __ppType?: unknown }).__ppType;
    return type === CRYPTO_PUBLIC_INFO_TYPE || type === CRYPTO_PUBLIC_REQUEST_TYPE
      || type === ENCRYPTED_BROADCAST_TYPE || type === ENCRYPTED_DIRECT_TYPE;
  }

  private validateKeyPair(value: PeerPigeonKeyPair): void {
    if (!value || ['pub', 'priv', 'epub', 'epriv'].some((key) => typeof value[key as keyof PeerPigeonKeyPair] !== 'string')) {
      throw new Error('Invalid PeerPigeon key pair');
    }
  }

  private keyStores(): Storage[] {
    const mode = this.options.persistKeyPair;
    if (!mode) return [];
    const pick = (name: 'localStorage' | 'sessionStorage'): Storage | null => {
      try { return (globalThis as unknown as Record<string, Storage | undefined>)[name] ?? null; } catch { return null; }
    };
    const local = pick('localStorage'), session = pick('sessionStorage');
    // A tab that kept its identity for itself only (before it was kept for the browser) carries it over.
    return (mode === 'local' ? [local, session] : [session]).filter((s): s is Storage => !!s);
  }

  private loadStoredKeyPair(): PeerPigeonKeyPair | null {
    for (const store of this.keyStores()) {
      try {
        const raw = store.getItem(`${this.options.storageKey}:${this.options.roomId}`);
        if (!raw) continue;
        const parsed = JSON.parse(raw) as PeerPigeonKeyPair;
        this.validateKeyPair(parsed);
        return parsed;
      } catch {
        // unreadable here: try the next
      }
    }
    return null;
  }

  private persistKeyPair(value: PeerPigeonKeyPair): void {
    const store = this.keyStores()[0];
    if (!store) return;
    try {
      store.setItem(`${this.options.storageKey}:${this.options.roomId}`, JSON.stringify(value));
    } catch {
      // storage can be unavailable in restricted contexts.
    }
  }

  private registerLocalKey(): void {
    const payload = this.ownPublicInfo();
    if (payload) this.upsertPublicKey(payload.from, payload);
  }

  /** What this peer hands out: its keys signed by its identity (null until signed for its current ID). */
  private localPublicInfoPayload(): CryptoPublicInfoPayload | null {
    const peerId = String(this.mesh.getClientId() ?? '').trim();
    if (!peerId || this.signedLocalInfo?.from !== peerId) {
      if (peerId) this.signLocalInfo().catch(() => {});
      return null;
    }
    return this.signedLocalInfo;
  }

  /** This peer's own keys, as it keeps them for itself. */
  private ownPublicInfo(): CryptoPublicInfoPayload | null {
    const peerId = String(this.mesh.getClientId() ?? '').trim();
    if (!peerId || !this.keyPair) return null;
    return {
      __ppType: CRYPTO_PUBLIC_INFO_TYPE,
      from: peerId,
      pub: this.keyPair.pub,
      epub: this.keyPair.epub,
      ...(this.keyPair.kpub ? { kpub: this.keyPair.kpub } : {}),
      timestamp: Date.now(),
    };
  }

  /** True when the neighbour took the frame. A neighbour is addressed whatever the membership view says. */
  private sendPublicInfoDirect(peerId: string, payload: CryptoPublicInfoPayload | null = this.localPublicInfoPayload()): boolean {
    if (!payload || !peerId || peerId === payload.from) return true;
    return this.gossip.sendDirect(peerId, payload, { connectedOnly: true }) !== null;
  }

  /**
   * Swap keys with a peer that has just connected, and keep trying while it is still connected and
   * either the frame was refused or its key has not arrived. The periodic announce stays as the backstop.
   */
  private exchangeKeysWithNeighbour(peerId: string, attempt: number): void {
    if (!this.initialized) return;
    const sent = this.sendPublicInfoDirect(peerId);
    if (!this.publicKeys.has(peerId)) this.requestPeerKey(peerId);
    const delay = KEY_EXCHANGE_RETRY_DELAYS_MS[attempt];
    if (delay === undefined || (sent && this.publicKeys.has(peerId))) return;
    const timer = setTimeout(() => {
      this.keyExchangeTimers.delete(timer);
      if (this.mesh.getConnectedPeers().includes(peerId)) this.exchangeKeysWithNeighbour(peerId, attempt + 1);
    }, delay);
    this.keyExchangeTimers.add(timer);
  }

  private upsertPublicKey(peerId: string, payload: CryptoPublicInfoPayload): void {
    const id = String(peerId ?? '').trim();
    if (!id || typeof payload.pub !== 'string' || typeof payload.epub !== 'string') return;
    const existing = this.publicKeys.get(id);
    if (existing && existing.updatedAt > payload.timestamp) return;
    const kpub = typeof payload.kpub === 'string' && payload.kpub.length === ML_KEM_768_PUBLIC_KEY_CHARS
      && /^[A-Za-z0-9_-]+$/.test(payload.kpub) ? payload.kpub : undefined;
    const value: PeerPublicKey = {
      peerId: id,
      pub: payload.pub,
      epub: payload.epub,
      ...(kpub ? { kpub } : {}),
      updatedAt: Number.isFinite(payload.timestamp) ? payload.timestamp : Date.now(),
      local: id === this.mesh.getClientId(),
    };
    this.publicKeys.set(id, value);
    this.emit('keyDiscovered', { ...value });
  }

  private isPublicInfo(value: unknown): value is CryptoPublicInfoPayload {
    const payload = value as Partial<CryptoPublicInfoPayload> | null;
    return !!payload && payload.__ppType === CRYPTO_PUBLIC_INFO_TYPE
      && typeof payload.from === 'string' && typeof payload.pub === 'string' && typeof payload.epub === 'string';
  }

  private isPublicRequest(value: unknown): value is CryptoPublicRequestPayload {
    const payload = value as Partial<CryptoPublicRequestPayload> | null;
    return !!payload && payload.__ppType === CRYPTO_PUBLIC_REQUEST_TYPE
      && typeof payload.from === 'string' && typeof payload.to === 'string';
  }

  private isEncryptedBroadcast(value: unknown): value is EncryptedBroadcastPayload {
    const payload = value as Partial<EncryptedBroadcastPayload> | null;
    return !!payload && payload.__ppType === ENCRYPTED_BROADCAST_TYPE && !!payload.roomCipher;
  }

  private isEncryptedDirect(value: unknown): value is EncryptedDirectPayload {
    const payload = value as Partial<EncryptedDirectPayload> | null;
    return !!payload && payload.__ppType === ENCRYPTED_DIRECT_TYPE
      && typeof payload.from === 'string' && typeof payload.to === 'string' && payload.cipher != null;
  }

  private async handleGossipMessage(data: { message: GossipMessage; local: boolean; fromPeer?: string; receivedAt?: number }): Promise<void> {
    const payload = data.message.data;
    if (this.isPublicInfo(payload)) {
      if (!data.local) await this.acceptPublicInfo(payload);
      return;
    }
    if (this.isPublicRequest(payload)) {
      if (payload.to === this.mesh.getClientId()) this.sendPublicInfoDirect(payload.from);
      return;
    }
    if (!this.isEncryptedBroadcast(payload)) return;
    let plaintext: string;
    try {
      plaintext = await this.decryptEncryptedBroadcast(payload);
    } catch {
      // Not ours. A gossip broadcast floods the whole mesh, so a node sees
      // every room's traffic and can open only its own; a frame addressed to
      // a room this node is not in is an ordinary fact of the transport, not
      // a failure. Reporting each one as a node error buried every real
      // message under tens of thousands of identical lines, and said nothing
      // about who sent it or which room it was for.
      this.foreignBroadcasts += 1;
      return;
    }
    const receivedAt = Number.isFinite(data.receivedAt) && Number(data.receivedAt) > 0
      ? Number(data.receivedAt)
      : Date.now();
    this.emit('encryptedBroadcastReceived', { plaintext, payload, ...data, receivedAt });
  }

  private async handleDirectMessage(message: DirectMessage): Promise<void> {
    const payload = message.data;
    if (this.isPublicInfo(payload)) {
      await this.acceptPublicInfo(payload);
      return;
    }
    if (this.isPublicRequest(payload)) {
      if (payload.from === message.from && payload.to === this.mesh.getClientId()) this.sendPublicInfoDirect(payload.from);
      return;
    }
    if (!this.isEncryptedDirect(payload) || payload.to !== this.mesh.getClientId() || payload.from !== message.from) return;
    const plaintext = await this.decryptEncryptedDirect(payload);
    this.emit('encryptedDirectReceived', { plaintext, payload, message });
  }

  private async deriveRoomKey(): Promise<CryptoKey> {
    const roomScope = this.options.roomSecret
      ? `${this.options.roomId}:${this.options.roomSecret}`
      : this.options.roomId;
    const seed = new TextEncoder().encode(
      `peerpigeon:room-broadcast:v1:${roomScope}`
    );
    const hash = await subtle().digest('SHA-256', seed);
    return await subtle().importKey('raw', hash, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }

  private cryptoApi(): Crypto {
    if (!globalThis.crypto?.getRandomValues) throw new Error('WebCrypto is unavailable');
    return globalThis.crypto;
  }

  private toBase64Url(bytes: Uint8Array): string {
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  private fromBase64Url(value: string): Uint8Array {
    const normalized = String(value ?? '').replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
    const binary = atob(padded);
    return Uint8Array.from(binary, (character) => character.charCodeAt(0));
  }

  private emitError(error: unknown): void {
    this.emit('error', error instanceof Error ? error : new Error(String(error)));
  }

  private emit<K extends keyof PeerPigeonCryptoEvents>(event: K, data: Parameters<PeerPigeonCryptoEvents[K]>[0]): void {
    for (const callback of this.callbacks[event] ?? []) {
      try { (callback as (value: typeof data) => void)(data); } catch { /* listener errors are isolated */ }
    }
  }
}
