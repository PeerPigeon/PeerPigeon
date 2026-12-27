import { createSignalingClient, withdrawSignalingIdentity, type PeerIdentity } from 'freertc/client';

type Handler = (...args: any[]) => void;

/**
 * A path for signaling frames that does not go through the relay: the
 * mesh itself. `canRoute` says whether a frame for that peer has somewhere
 * to go; `send` hands the complete PSP envelope to the mesh and reports
 * whether it was taken. Any frame the mesh declines falls back to the relay.
 */
export interface MeshSignaling {
  canRoute(peerId: string): boolean;
  send(envelope: Record<string, unknown>): boolean;
}

// These four are exported so the tests assert the deadlines the adapter
// actually keeps. They were tightened once without the tests following, and
// seven of those tests then spent six weeks asserting a policy this file had
// deliberately removed.
export const RECOVERY_PROBE_TIMEOUT_MS = 12_000;
// A slow discovery reply is not a dead relay. Switching relays on every
// missed probe re-registered the watcher elsewhere every fifteen seconds,
// every browser's offers were routed to the relay it had just left, and
// nothing ever converged. Only this many misses in a row move the socket.
export const HEALTH_PROBE_MISSES_BEFORE_RECYCLE = 3;
// RTCPeerConnection 'disconnected' is transient by specification: ICE consent
// jitter routinely self-heals within a couple of seconds while the data
// channel keeps working. Tearing the transport down on the first
// 'disconnected' turned every blip into a full redial (and a dial-failure
// penalty on both ends). Give the transport this long to recover before the
// edge is released.
const TRANSIENT_DISCONNECT_GRACE_MS = 3_000;
// Every dial and every failed or closed link nudged signaling (an announce and
// a discover) with no limit, and a failed link added a second discover. Peers
// whose links never formed sent ~32 discovers and ~18 announces a minute each,
// over 20x a healthy peer, and 50 of them used a public relay's whole daily
// request limit in an hour. Those nudges now draw on a small budget: a burst
// of NUDGE_BURST goes out at once, as before, then one per interval, and the
// interval doubles with each failed link (to the max) until a channel opens.
// A nudge over budget is not lost: one trailing nudge covers all of them.
// Explicit recovery (connect, resume, the recovery probe) is not budgeted; it
// has its own timing.
const NUDGE_BURST = 4;
const NUDGE_MIN_INTERVAL_MS = 2_000;
const NUDGE_MAX_INTERVAL_MS = 60_000;
export const INITIAL_SIGNALING_HEALTH_DELAY_MS = 1_000;
export const SIGNALING_HEALTH_INTERVAL_MS = 15_000;
// The health check proves the relay is listening by asking it who else is in
// the room, and every such ask is a billable request against the relay. A room
// that keeps answering with the same peers has nothing left to prove, so the
// ask slows down to this ceiling. Signaling liveness is not lost by waiting:
// the socket's own ping/pong still fails fast, and a bootstrap that brings
// different peers — or a lost registration, or a woken relay — drops the wait
// straight back to the interval.
const SIGNALING_HEALTH_MAX_INTERVAL_MS = 5 * 60_000;
const DISCOVERY_ABSENCE_GRACE_MS = 30_000;
// The relay refreshes a peer's stored announcement only when half its 30 s
// lease is gone (about every 24 s for a peer announcing every 12 s), so a live
// peer's listed age reaches the mid-20s. 18 s dropped live peers.
const DISCOVERY_ACTIVE_MAX_AGE_MS = 35_000;

function generateMessageId(bytesLength = 8): string {
  const bytes = new Uint8Array(bytesLength);
  const webCrypto = globalThis.window?.crypto ?? globalThis.crypto;
  webCrypto.getRandomValues(bytes);
  return Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('');
}

class Emitter {
  private handlers = new Map<string, Set<Handler>>();

  on(event: string, handler: Handler): void {
    const set = this.handlers.get(event) ?? new Set<Handler>();
    set.add(handler);
    this.handlers.set(event, set);
  }

  emit(event: string, ...args: any[]): void {
    const set = this.handlers.get(event);
    if (!set) return;
    for (const handler of set) {
      try {
        handler(...args);
      } catch {
        // Do not let one consumer interrupt signaling lifecycle delivery.
      }
    }
  }
}

/**
 * Compatibility adapter around the FreeRTC GitHub client's public API.
 * PartialMesh keeps its existing event surface while signaling, federation,
 * negotiation, keepalive, and reconnect behavior come from freertc/client.
 */
/** A tab gaining focus or becoming visible: not a sleep, a resume or a network change. */
export function isAttentionChangeOnly(reason: string): boolean {
  return /focus|visib/i.test(String(reason || ''));
}

export class FreeRTCClientAdapter {
  private signalUrls: string[];
  private readonly networkId: string;
  private readonly role: string | null;
  // The role each listed peer was announced with (capabilities.role).
  private readonly peerRoles = new Map<string, string>();
  private readonly roomId: string;
  private readonly requestedPeerId: string;
  private readonly previousPeerId: string | null;
  private readonly identity: PeerIdentity | null;
  private readonly identityMode: 'transition' | 'required';
  private readonly previousIdentity: PeerIdentity | null;
  private readonly retiredPeerIds: string[];
  private readonly previousPeerSignalUrls: readonly string[];
  private readonly defaultIceServers: RTCIceServer[] | null;
  private readonly trickleIce: boolean;
  private readonly meshSignaling: MeshSignaling | null;
  private readonly relayOnDemand: boolean;
  private readonly relayHold: (() => boolean) | null;
  private readonly emitter = new Emitter();
  private readonly knownPeers = new Set<string>();
  private readonly knownPeerLastSeenAtMs = new Map<string, number>();
  private readonly knownPeerAdvertisedAtMs = new Map<string, number>();
  private readonly failedPeerAdvertisementAtMs = new Map<string, number>();
  private readonly selfAliases = new Set<string>();
  private readonly connectedPeers = new Set<string>();
  private readonly pendingTransportRestorePeerIds = new Set<string>();
  private readonly recoveringPeerIds = new Set<string>();
  private readonly transientDisconnectTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly observedDataChannels = new WeakSet<object>();
  private client: any = null;
  private nudgeTokens = NUDGE_BURST;
  private nudgeRefilledAtMs = Date.now();
  private nudgeIntervalMs = NUDGE_MIN_INTERVAL_MS;
  private nudgeTimer: ReturnType<typeof setTimeout> | null = null;
  private joinedOnce = false;
  private intentionallyDisconnected = false;
  private signalingConnected = false;
  private recoveryProbeTimer: ReturnType<typeof setTimeout> | null = null;
  private initialSignalingHealthTimer: ReturnType<typeof setTimeout> | null = null;
  private signalingHealthTimer: ReturnType<typeof setInterval> | null = null;
  private lastBootstrapAtMs = 0;
  private healthBootstrapWaitMs = SIGNALING_HEALTH_INTERVAL_MS;
  private lastBootstrapFingerprint: string | null = null;
  private healthProbeMisses = 0;
  private recyclingSignalingTransport = false;
  private waitingForTransportClose = false;
  private clientGeneration = 0;
  private activeSignalIndex = 0;
  // Relays that refused or closed before registering this peer, since it last registered anywhere. The
  // next listed relay is tried at once for each, until every one has refused (then the usual timing).
  private refusedBeforeRegistering = 0;
  private lifecycleListenersAttached = false;
  private previousIdentityWithdrawalStarted = false;
  private previousIdentityWithdrawalHandles: Array<{ close(): void }> = [];

  private readonly handleVisibilityChange = (): void => {
    if (typeof document !== 'undefined' && document.hidden) return;
    this.recoverAfterInactivity('visible');
  };

  private readonly handleWindowFocus = (): void => {
    this.recoverAfterInactivity('focus');
  };

  private readonly handleWindowOnline = (): void => {
    this.recoverAfterInactivity('online');
  };

  private readonly handlePageShow = (): void => {
    this.recoverAfterInactivity('pageshow');
  };

  constructor(signalUrls: string | readonly string[], options?: {
    networkId?: string;
    roomId?: string;
    /** This peer's identity (createPeerIdentity from freertc/client): its peer ID is a hash of its key. */
    identity?: PeerIdentity | null;
    peerId?: string;
    previousPeerId?: string | null;
    /** The identity of the previous document in this tab, to withdraw it (relays take a withdraw only with proof). */
    previousIdentity?: PeerIdentity | null;
    previousPeerSignalUrls?: string[];
    retiredPeerIds?: string[];
    iceServers?: RTCIceServer[] | null;
    trickleIce?: boolean;
    meshSignaling?: MeshSignaling | null;
    /** Let go of the relay while the mesh is healthy. Default: on whenever mesh signaling is wired. */
    relayOnDemand?: boolean;
    /** With relayOnDemand: true keeps the relay while the mesh still needs it to form a link. */
    relayHold?: () => boolean;
    /** What this peer is, in its announce (capabilities.role). */
    role?: string | null;
    /** freertc's identityMode: 'transition' (default) or 'required'. */
    identityMode?: 'transition' | 'required';
  }) {
    const normalizedSignalUrls = Array.from(new Set(
      (Array.isArray(signalUrls) ? signalUrls : [signalUrls])
        .map((url) => String(url || '').trim())
        .filter(Boolean)
    ));
    if (normalizedSignalUrls.length === 0) {
      throw new Error('At least one FreeRTC signaling relay is required');
    }
    this.signalUrls = normalizedSignalUrls;
    this.role = options?.role ?? null;
    this.identityMode = options?.identityMode ?? 'transition';
    this.networkId = options?.networkId ?? 'default-session';
    this.roomId = options?.roomId ?? this.networkId;
    this.identity = options?.identity ?? null;
    this.requestedPeerId = this.identity?.peerId ?? options?.peerId ?? generateMessageId(32);
    this.previousIdentity = options?.previousIdentity ?? null;
    this.previousPeerId = this.normalizePeerId(options?.previousIdentity?.peerId ?? options?.previousPeerId) || null;
    this.previousPeerSignalUrls = Array.from(new Set(
      (options?.previousPeerSignalUrls?.length ? options.previousPeerSignalUrls : normalizedSignalUrls)
        .map((url) => String(url || '').trim())
        .filter(Boolean)
    ));
    this.retiredPeerIds = Array.from(new Set(
      (options?.retiredPeerIds ?? [])
        .map((peerId) => this.normalizePeerId(peerId))
        .filter((peerId) => peerId && peerId !== this.requestedPeerId)
    ));
    this.defaultIceServers = options?.iceServers ?? null;
    this.trickleIce = options?.trickleIce ?? true;
    this.meshSignaling = options?.meshSignaling ?? null;
    // A released relay is only safe when negotiation can travel by mesh.
    // A storage server keeps its relay (storage.md §18): apps and the Console find servers in the relays'
    // lists, and one that let its relay go on a healthy mesh (relay on demand) left every list until it came back.
    this.relayOnDemand = (options?.relayOnDemand ?? true) && this.meshSignaling !== null && this.role !== 'storage';
    this.relayHold = options?.relayHold ?? null;
    this.addSelfAlias(this.requestedPeerId);
    this.addSelfAlias(this.previousPeerId);
    for (const peerId of this.retiredPeerIds) this.addSelfAlias(peerId);
  }

  /** Bytes waiting in the data channel to a peer, not yet sent; null without an open channel to it. */
  bufferedAmount(peerId: string): number | null {
    try {
      const channel = this.client?.mesh?.connections?.get?.(this.normalizePeerId(peerId))?.channel;
      if (!channel || channel.readyState !== 'open') return null;
      const n = Number(channel.bufferedAmount);
      return Number.isFinite(n) ? n : null;
    } catch { return null; }
  }

  /** Another data channel on the WebRTC link to a peer (unordered, no retransmits by default); null without one. */
  openSideChannel(peerId: string, name: string, init?: { ordered?: boolean; reliable?: boolean; maxRetransmits?: number; maxPacketLifeTime?: number }): RTCDataChannel | null {
    try { return this.client?.openSideChannel?.(peerId, name, init) ?? null; } catch { return null; }
  }

  on(event: string, handler: Handler): void {
    this.emitter.on(event, handler);
  }

  /** The relay this peer signals through now. */
  get currentSignalUrl(): string {
    return this.activeSignalUrl;
  }

  /**
   * Signal through another relay from now on (it goes first in the list).
   * Open peer channels stay up; only the signaling connection moves.
   */
  /**
   * Leave the relay without leaving the mesh (freertc's pauseSignaling): no relay socket, and none opened
   * by any recovery here, until resumeSignaling(). Open peer links stay.
   */
  pauseSignaling(): boolean {
    this.signalingPaused = true;
    this.stopSignalingHealthLoop();
    this.clearRecoveryProbeTimer();
    return this.client?.pauseSignaling?.() === true;
  }

  resumeSignaling(): boolean {
    if (!this.signalingPaused) return false;
    this.signalingPaused = false;
    const resumed = this.client?.resumeSignaling?.() === true;
    this.ensureRegistrationRecoveryProbe('relay resumed');
    return resumed;
  }

  get isSignalingPaused(): boolean {
    return this.signalingPaused;
  }

  private signalingPaused = false;

  switchSignalUrl(signalUrl: string, reason = 'relay_switch'): boolean {
    const url = String(signalUrl || '').trim();
    if (this.signalingPaused) return false;
    if (!url || url === this.activeSignalUrl) return false;
    this.signalUrls = [url, ...this.signalUrls.filter((existing) => existing !== url)];
    this.activeSignalIndex = 0;
    this.emitter.emit('signaling:log', { message: `[signal] ${reason}: moving signaling to ${url}` });
    if (this.client && typeof this.client.switchRelay === 'function') {
      this.ensureRegistrationRecoveryProbe('relay switch');
      this.client.switchRelay(url, reason);
    }
    return true;
  }

  private get activeSignalUrl(): string {
    return this.signalUrls[this.activeSignalIndex % this.signalUrls.length];
  }

  private emitConnectedIfNeeded(signalUrl = this.activeSignalUrl): void {
    const wasConnected = this.signalingConnected;
    this.signalingConnected = true;
    if (!wasConnected) {
      this.emitter.emit('connected', {
        clientId: this.requestedPeerId,
        requestedClientId: this.requestedPeerId,
        previousClientId: this.previousPeerId,
        signalUrl,
      });
      this.scheduleInitialSignalingHealthCheck();
    }
    this.startSignalingHealthLoop();
  }

  private ensureRegistrationRecoveryProbe(reason: string): void {
    if (this.recoveryProbeTimer || this.intentionallyDisconnected) return;
    this.emitter.emit('signaling:log', {
      message: `[signal] ${reason}: waiting for registration acknowledgement`,
    });
    this.startRecoveryProbe(`${reason} registration`, true);
  }

  private withdrawPreviousIdentity(): void {
    if (this.previousIdentityWithdrawalStarted || !this.previousPeerId) return;
    this.previousIdentityWithdrawalStarted = true;
    for (const signalUrl of this.previousPeerSignalUrls) {
      try {
        this.previousIdentityWithdrawalHandles.push(withdrawSignalingIdentity({
          identity: this.previousIdentity,
          peerId: this.previousPeerId,
          networkId: this.networkId,
          roomId: this.roomId,
          signalUrl,
          reason: 'peer_reload',
        }));
        this.emitter.emit('signaling:log', {
          message: `[signal] withdrawing previous reload identity ${this.previousPeerId.slice(0, 8)} from ${signalUrl}`,
        });
      } catch {
        // The relay lease remains the final fallback if cleanup cannot connect.
      }
    }
  }

  connect(): void {
    this.intentionallyDisconnected = false;
    this.attachLifecycleListeners();
    this.startSignalingHealthLoop();
    this.withdrawPreviousIdentity();
    if (this.client) {
      if (this.client.isRegistered || this.client.relayIdle === true) {
        this.emitConnectedIfNeeded();
        this.nudgeSignaling(true);
        return;
      }
      this.ensureRegistrationRecoveryProbe('connect');
      this.client.connect?.();
      return;
    }

    const generation = ++this.clientGeneration;
    const signalUrl = this.activeSignalUrl;
    let nextClient: any = null;
    const isCurrentClient = (): boolean => (
      this.clientGeneration === generation && !this.intentionallyDisconnected
    );
    // A relay that refused or closed before registering this peer (Cloudflare's daily limit answers 429; a
    // direct address that can't be reached closes): try the next listed relay now, not after
    // RECOVERY_PROBE_TIMEOUT_MS. Dec 24, 2026: two such waits put 26 s before a page reached the relay
    // that answered. Once every listed relay has refused, the usual timing applies, so refusing relays
    // aren't asked again and again. Once per attempt: the error and the close of one refusal count once.
    let leftThisRelay = false;
    const leaveIfRefused = () => {
      if (leftThisRelay || !isCurrentClient() || this.intentionallyDisconnected || this.signalUrls.length < 2
        || this.connectedPeers.size > 0 || this.refusedBeforeRegistering >= this.signalUrls.length - 1) return;
      leftThisRelay = true;
      this.refusedBeforeRegistering += 1;
      queueMicrotask(() => {
        if (!isCurrentClient() || this.intentionallyDisconnected || this.signalingConnected) return;
        this.advanceToNextRelay(`${signalUrl} refused before registering`);
      });
    };
    nextClient = createSignalingClient({
      identity: this.identity,
      identityMode: this.identityMode,
      peerId: this.requestedPeerId,
      networkId: this.networkId,
      roomId: this.roomId,
      signalUrl,
      iceServers: this.defaultIceServers ?? undefined,
      trickleIce: this.trickleIce,
      capabilities: this.role ? { role: this.role } : {},
      autoConnect: false,
      // More channels on a peer's WebRTC link (media), opened in band: the relay never carries them.
      onSideChannel: (event: { peerId: string; name: string; channel: RTCDataChannel }) => {
        this.emitter.emit('sidechannel', event);
      },
      relay: this.relayOnDemand ? { mode: 'on-demand', ...(this.relayHold ? { hold: this.relayHold } : {}) } : {},
      onRelayStateChange: ({ state }: { state?: string } = {}) => {
        if (!isCurrentClient()) return;
        this.emitter.emit('signaling:log', { message: `[signal] relay ${String(state)} on ${signalUrl}` });
      },
      // The mesh is asked first for every addressed frame; the relay only
      // carries what the mesh cannot route.
      signalTransport: (envelope: Record<string, unknown>) => {
        if (!isCurrentClient()) return false;
        try {
          return this.meshSignaling?.send(envelope) === true;
        } catch {
          return false;
        }
      },
      // FreeRTC detected a suspend by the clock (a Node peer has no lifecycle
      // events) and already rebuilt its transports; clear our own expired
      // recovery state the same way a browser's thaw does.
      onResume: ({ reason }: { reason?: string } = {}) => {
        this.recoverAfterInactivity(String(reason || 'clock_jump'));
      },
      onLog: (message: string) => {
        if (!isCurrentClient()) return;
        this.emitter.emit('signaling:log', { message: String(message ?? '') });
      },
      onRegistered: () => {
        if (!isCurrentClient()) return;
        this.refusedBeforeRegistering = 0;
        this.emitConnectedIfNeeded(signalUrl);
        // The relay can accept offers as soon as registration is acknowledged;
        // do not wait for a later discovery snapshot to release replacement dials.
        this.flushPendingTransportRestoreFailures();
        this.startRecoveryProbe('registration', false);
        nextClient?.requestBootstrap?.(Array.from(this.selfAliases));
      },
      onBootstrap: (candidates: any[]) => {
        if (!isCurrentClient()) return;
        this.lastBootstrapAtMs = Date.now();
        this.healthProbeMisses = 0;
        this.noteBootstrapAnswer(candidates);
        this.clearRecoveryProbeTimer();
        this.handleBootstrapCandidates(candidates);
      },
      onConnectionStateChange: (data: { peerId?: string; state?: string; reason?: string }) => {
        if (!isCurrentClient()) return;
        this.handleConnectionState(data);
      },
      onDataMessage: (data: { peerId: string; data: any }) => {
        if (!isCurrentClient()) return;
        const peerId = this.normalizePeerId(data?.peerId);
        if (!peerId || this.isSelfAlias(peerId)) return;
        this.emitter.emit('rtc:data', { peerId, data: data.data });
      },
      onNegotiationFailure: (data: { peerId?: string; reason?: string }) => {
        if (!isCurrentClient()) return;
        this.handleNegotiationFailure(data);
      },
      // A relay says no relay has this peer: it has left.
      onPeerGone: (data: { peerId?: string }) => {
        if (!isCurrentClient()) return;
        const peerId = this.normalizePeerId(data?.peerId);
        if (!peerId || this.isSelfAlias(peerId)) return;
        this.emitter.emit('peer:gone', { peerId });
      },
      onStatusChange: (status: string) => {
        if (!isCurrentClient()) return;
        const normalizedStatus = String(status).toLowerCase();
        this.emitter.emit('signaling:log', {
          message: `[signal] FreeRTC ${normalizedStatus} on ${signalUrl}`,
        });
        if (normalizedStatus === 'connected' || normalizedStatus === 'connecting') return;
        // Before this page registers, an error means the relay refused it. A browser reports the close
        // right after; Node's WebSocket can report it seconds later, so the error is enough to move on.
        if (normalizedStatus === 'error') {
          if (!this.signalingConnected) leaveIfRefused();
          return;
        }
        if (!normalizedStatus.startsWith('disconnected')) return;
        const wasConnected = this.signalingConnected;
        this.signalingConnected = false;
        if (this.recyclingSignalingTransport) {
          if (wasConnected) this.emitter.emit('disconnected');
          this.resumeSameClientTransport();
          return;
        }
        if (wasConnected && !this.intentionallyDisconnected) {
          this.emitter.emit('disconnected');
        }
        // A relay that refused or closed before registering this peer (Cloudflare's daily limit answers
        // 429; a direct address that can't be reached closes): try the next listed relay now, not after
        // RECOVERY_PROBE_TIMEOUT_MS. Dec 24: two such waits put 26 s before a page reached the relay that
        // answered. Once every listed relay has refused, the usual timing applies, so refusing relays
        // aren't asked again and again.
        if (!wasConnected) leaveIfRefused();
      }
    });

    this.client = nextClient;
    this.emitter.emit('signaling:log', { message: `[signal] trying relay ${signalUrl}` });
    this.ensureRegistrationRecoveryProbe('initial connect');
    nextClient.connect();
  }

  disconnect(): void {
    this.intentionallyDisconnected = true;
    this.signalingConnected = false;
    this.detachLifecycleListeners();
    this.clearRecoveryProbeTimer();
    this.stopSignalingHealthLoop();
    this.clientGeneration += 1;
    this.clearDisconnectGraceTimers();
    if (this.nudgeTimer) {
      clearTimeout(this.nudgeTimer);
      this.nudgeTimer = null;
    }
    for (const handle of this.previousIdentityWithdrawalHandles) {
      try { handle.close(); } catch { /* best effort */ }
    }
    this.previousIdentityWithdrawalHandles = [];
    try { this.client?.disconnect?.(); } catch { /* best effort */ }
    this.client = null;
    this.connectedPeers.clear();
    this.pendingTransportRestorePeerIds.clear();
    this.recyclingSignalingTransport = false;
    this.waitingForTransportClose = false;
    this.knownPeers.clear();
    this.knownPeerLastSeenAtMs.clear();
    this.knownPeerAdvertisedAtMs.clear();
    this.failedPeerAdvertisementAtMs.clear();
    this.joinedOnce = false;
  }

  isConnected(): boolean {
    return Boolean(this.client?.isRegistered || this.client?.relayIdle === true);
  }

  joinSession(sessionId: string): void {
    if (sessionId && sessionId !== this.roomId) {
      this.emitter.emit('error', new Error('FreeRTC adapter does not support changing room after initialization'));
      return;
    }
    this.client?.requestBootstrap?.(Array.from(this.selfAliases));
  }

  async initiateConnection(peerId: string, iceServers?: RTCIceServer[] | null): Promise<void> {
    const id = this.normalizePeerId(peerId);
    if (!id || this.isSelfAlias(id)) {
      throw new Error('Cannot connect to a current or retired local peer ID');
    }
    // A peer the mesh can reach is dialable before, or without, a relay
    // registration: its offer travels over connected neighbours.
    if (!this.client || (!this.client.isRegistered && this.client.relayIdle !== true && !this.canSignalViaMesh(id))) {
      throw new Error('Not connected');
    }
    await this.client.initiateConnection(id, iceServers ?? this.defaultIceServers ?? undefined);
  }

  canSignalViaMesh(peerId: string): boolean {
    const id = this.normalizePeerId(peerId);
    if (!id || this.isSelfAlias(id)) return false;
    try {
      return this.meshSignaling?.canRoute(id) === true;
    } catch {
      return false;
    }
  }

  /** A signaling frame that arrived over the mesh rather than the relay. */
  injectSignal(envelope: Record<string, unknown>): boolean {
    if (!this.client) return false;
    try {
      return this.client.injectSignal?.(envelope) === true;
    } catch {
      return false;
    }
  }

  /** Re-announce and refresh discovery. `force` skips the budget, for explicit recovery. */
  nudgeSignaling(force = false): void {
    const now = Date.now();
    this.nudgeTokens = Math.min(NUDGE_BURST, this.nudgeTokens + (now - this.nudgeRefilledAtMs) / this.nudgeIntervalMs);
    this.nudgeRefilledAtMs = now;
    if (!force) {
      if (this.nudgeTokens < 1) {
        if (!this.nudgeTimer) {
          const wait = Math.ceil((1 - this.nudgeTokens) * this.nudgeIntervalMs);
          this.nudgeTimer = setTimeout(() => {
            this.nudgeTimer = null;
            if (!this.intentionallyDisconnected) this.nudgeSignaling();
          }, wait);
        }
        return;
      }
      this.nudgeTokens -= 1;
    }
    this.client?.advertise?.(this.role ? { role: this.role } : {});
    this.client?.requestBootstrap?.(Array.from(this.selfAliases));
  }

  /**
   * Revalidate signaling and RTC transports after a tab resumes, regains focus,
   * or the browser reports that the network is online again.
   */
  recoverAfterInactivity(reason = 'resume'): boolean {
    if (this.intentionallyDisconnected || this.signalingPaused) return false;

    // A suspended browser can wake after every prior deadline has expired.
    // Clear all recovery guards and retry delays before inspecting transports.
    this.clearRecoveryProbeTimer();
    this.recoveringPeerIds.clear();
    this.pendingTransportRestorePeerIds.clear();
    this.recyclingSignalingTransport = false;
    this.waitingForTransportClose = false;
    this.lastBootstrapAtMs = 0;
    this.healthProbeMisses = 0;
    this.resetHealthBootstrapWait();
    // Focus or visibility alone is not a resume: the retry backoffs are wall
    // clock times and still mean what they meant. Clearing them on every focus
    // made a tab re-offer at once to peers it had just failed with.
    if (!isAttentionChangeOnly(reason)) this.client?.resetRecoveryBackoffs?.();
    // Notify PartialMesh so it can reset stale-age baselines. FreeRTC retains
    // ownership of restoration; this event must not trigger immediate redials.
    this.emitter.emit('lifecycle:resume', { reason });

    for (const peerId of Array.from(this.connectedPeers)) {
      const entry = this.client?.mesh?.connections?.get?.(peerId);
      const connectionState = String(entry?.connection?.connectionState ?? entry?.state ?? '').toLowerCase();
      const channelState = String(entry?.channel?.readyState ?? '').toLowerCase();

      if (!entry || channelState !== 'open' || connectionState === 'failed' || connectionState === 'closed' || connectionState === 'dead') {
        this.releaseStalePeerImmediately(peerId, false, '', 'resume-channel-not-open');
        continue;
      }

      if (connectionState === 'disconnected' || connectionState === 'recovering') {
        this.releaseStalePeerImmediately(peerId, false, '', 'resume-disconnected');
      }
    }

    if (!this.client?.isRegistered) {
      this.emitter.emit('signaling:log', { message: `[signal] ${reason} recovery: reconnecting signaling` });
      this.ensureRegistrationRecoveryProbe(reason);
      this.client?.connect?.();
      return true;
    }

    this.emitter.emit('signaling:log', { message: `[signal] ${reason} recovery: refreshing discovery` });
    // A relay socket that died while the machine slept still reads as open: freertc asks the relay, and
    // replaces the socket within seconds if it does not answer (focus alone is not a wake).
    if (!isAttentionChangeOnly(reason)) this.client?.probeSignaling?.(reason);
    this.startRecoveryProbe(reason, true);
    this.nudgeSignaling(true);
    return true;
  }

  closeConnection(peerId: string, reason = 'local_close'): void {
    const id = this.normalizePeerId(peerId);
    if (!id) return;
    this.clearDisconnectGraceTimer(id);
    const entry = this.client?.mesh?.connections?.get?.(id);
    const wasConnected = this.connectedPeers.delete(id);
    let closedByClient = false;
    if (typeof this.client?.closePeerConnection === 'function') {
      try {
        this.client.closePeerConnection(id, reason);
        closedByClient = true;
      } catch { /* use fallback below */ }
    }
    if (!closedByClient) {
      this.client?.mesh?.connections?.delete?.(id);
      try { entry?.channel?.close?.(); } catch { /* best effort */ }
      try { entry?.connection?.close?.(); } catch { /* best effort */ }
    }
    if (entry || wasConnected) {
      this.emitter.emit('rtc:disconnected', { peerId: id, reason });
    }
  }

  send(peerId: string, data: string | ArrayBuffer | ArrayBufferView): void {
    try {
      this.client?.sendData(data, peerId);
    } catch (error) {
      // freertc marks refusals over a connection that is merely connecting
      // or riding out an ICE blip as transient — the edge recovers on its
      // own, and releasing it here turned every blip into a redial flap.
      // Only a terminal refusal proves the edge is gone.
      if (this.sendFailureIsTerminal(this.normalizePeerId(peerId), error)) {
        this.releaseStalePeerImmediately(this.normalizePeerId(peerId), false, String((error as Error)?.message ?? ''), 'send-refused');
      }
      throw error;
    }
  }

  broadcast(data: string | ArrayBuffer | ArrayBufferView): void {
    for (const peerId of Array.from(this.connectedPeers)) {
      try {
        this.client?.sendData(data, peerId);
      } catch (error) {
        // A terminal send failure is proof this edge is not usable; a
        // transient one is a connection mid-recovery that must be left
        // alone — gossip anti-entropy re-covers whatever this send missed.
        if (this.sendFailureIsTerminal(peerId, error)) {
          this.releaseStalePeerImmediately(peerId, false, String((error as Error)?.message ?? ''), 'broadcast-refused');
        }
      }
    }
  }

  // A send failure releases an edge only when the transport itself says it
  // is gone. A refusal marked transient, a channel still opening, or a
  // connection that still reports connected is left to the pong proof and
  // the connection-state events; releasing on the exception alone made a
  // browser's first frame over a fresh channel tear the pair down.
  private sendFailureIsTerminal(peerId: string, error: unknown): boolean {
    if ((error as { transient?: boolean })?.transient) return false;
    if (this.transportStillOpening(peerId)) return false;
    const entry = this.client?.mesh?.connections?.get?.(peerId);
    if (!entry) return true;
    const state = String(entry.state ?? entry.connection?.connectionState ?? '').toLowerCase();
    return state === 'failed' || state === 'closed' || state === 'dead';
  }

  private normalizePeerId(peerId: string | null | undefined): string {
    return String(peerId ?? '').trim();
  }

  private addSelfAlias(peerId: string | null | undefined): void {
    const id = this.normalizePeerId(peerId);
    if (id) this.selfAliases.add(id);
  }

  private isSelfAlias(peerId: string | null | undefined): boolean {
    const id = this.normalizePeerId(peerId);
    return Boolean(id && this.selfAliases.has(id));
  }

  /** The role a relay listed this peer with, or null. */
  getPeerRole(peerId: string): string | null {
    return this.peerRoles.get(this.normalizePeerId(peerId)) ?? null;
  }

  private handleBootstrapCandidates(candidates: any[]): void {
    const now = Date.now();
    const normalizedCandidates = (Array.isArray(candidates) ? candidates : [])
      .map((candidate) => ({
        peerId: this.normalizePeerId(candidate?.peerId),
        advertisedAt: Number(candidate?.advertisedAt),
        listedAt: Number(candidate?.listedAt),
        role: typeof (candidate?.role ?? candidate?.capabilities?.role) === 'string' ? String(candidate?.role ?? candidate?.capabilities?.role) : null,
      }))
      .filter(({ peerId }) => peerId && !this.isSelfAlias(peerId));
    for (const { peerId, role } of normalizedCandidates) {
      if (role) this.peerRoles.set(peerId, role);
      else this.peerRoles.delete(peerId);
    }
    const snapshotPeers = new Set<string>(normalizedCandidates.map(({ peerId }) => peerId));
    const activeSnapshotPeers = new Set<string>();
    for (const { peerId, advertisedAt, listedAt } of normalizedCandidates) {
      this.knownPeerLastSeenAtMs.set(peerId, now);
      if (Number.isFinite(advertisedAt)) {
        const previous = this.knownPeerAdvertisedAtMs.get(peerId) ?? Number.NEGATIVE_INFINITY;
        this.knownPeerAdvertisedAtMs.set(peerId, Math.max(previous, advertisedAt));
      }

      const failedAdvertisementAt = this.failedPeerAdvertisementAtMs.get(peerId);
      const hasNewAdvertisement = failedAdvertisementAt == null
        || (Number.isFinite(advertisedAt) && advertisedAt > failedAdvertisementAt);
      // Age on the relay's own clock (when it sent the list, minus when the
      // peer last announced): this peer's clock and the relay's may differ by
      // seconds, and a peer on another machine judged every listing stale.
      const age = Number.isFinite(listedAt) ? listedAt - advertisedAt : now - advertisedAt;
      const isFresh = !Number.isFinite(advertisedAt) || age <= DISCOVERY_ACTIVE_MAX_AGE_MS;
      if (hasNewAdvertisement && isFresh) {
        activeSnapshotPeers.add(peerId);
        if (failedAdvertisementAt != null) this.failedPeerAdvertisementAtMs.delete(peerId);
      }
    }

    // A freshly re-announced peer can briefly receive an empty relay-local
    // snapshot before federation converges. Preserve recently seen peers for
    // one announcement lease instead of collapsing discovery to zero.
    const nextPeers = new Set(snapshotPeers);
    for (const peerId of this.knownPeers) {
      if (snapshotPeers.has(peerId)) continue;
      const lastSeenAt = this.knownPeerLastSeenAtMs.get(peerId) ?? now;
      if (now - lastSeenAt < DISCOVERY_ABSENCE_GRACE_MS) {
        nextPeers.add(peerId);
      } else {
        this.knownPeerLastSeenAtMs.delete(peerId);
        this.knownPeerAdvertisedAtMs.delete(peerId);
        this.failedPeerAdvertisementAtMs.delete(peerId);
        this.emitter.emit('peer-left', { peerId });
      }
    }
    const peerList = Array.from(nextPeers);

    if (!this.joinedOnce) {
      this.joinedOnce = true;
      this.emitter.emit('joined', { sessionId: this.roomId, clients: peerList });
    }
    for (const peerId of peerList) {
      if (!this.knownPeers.has(peerId)) this.emitter.emit('peer-joined', { peerId });
    }
    this.knownPeers.clear();
    for (const peerId of nextPeers) this.knownPeers.add(peerId);
    // Keep the grace-preserved membership list for continuity, but also expose
    // the relay's current snapshot. PartialMesh uses the latter for dial
    // selection so a suspended peer cannot occupy every recovery slot while
    // currently announced alternatives are available.
    this.emitter.emit('peers-updated', {
      peers: peerList,
      activePeers: Array.from(activeSnapshotPeers),
    });
  }

  private handleConnectionState(data: { peerId?: string; state?: string; reason?: string }): void {
    if (this.recyclingSignalingTransport || this.pendingTransportRestorePeerIds.size > 0) return;
    const peerId = this.normalizePeerId(data?.peerId);
    const state = String(data?.state ?? '').toLowerCase();
    if (!peerId || this.isSelfAlias(peerId)) {
      if (peerId) this.closeConnection(peerId);
      return;
    }

    if (state === 'connecting') {
      // A fresh FreeRTC generation now owns this peer ID. Allow its own
      // failure/close events to trigger another immediate replacement.
      this.recoveringPeerIds.delete(peerId);
      this.clearTransientDisconnectTimer(peerId);
      // FreeRTC creates responder transports before a data channel exists.
      // Surface that pending transport so PartialMesh counts it as owned
      // instead of misclassifying every inbound negotiation as an orphan.
      this.emitter.emit('rtc:connecting', { peerId });
      return;
    }
    if (state === 'connected') {
      this.recoveringPeerIds.delete(peerId);
      this.clearTransientDisconnectTimer(peerId);
      this.failedPeerAdvertisementAtMs.delete(peerId);
      this.waitForOpenDataChannel(peerId);
      return;
    }
    if (state === 'disconnected' || state === 'recovering') {
      // Transient by specification — schedule a re-check instead of an
      // immediate teardown, and release only if the transport has not
      // recovered by then. A terminal failure still arrives as its own
      // 'failed'/'closed' event and takes the immediate path below.
      this.scheduleTransientDisconnectCheck(peerId);
      return;
    }
    if (state === 'failed' || state === 'closed') {
      this.clearTransientDisconnectTimer(peerId);
      // Keep the close reason: FreeRTC's `bye` frame carries it end-to-end,
      // and PartialMesh must see 'local_close'/'capacity_shed' to know an
      // intentional topology change from a transport failure.
      this.markPeerTransportStale(peerId, Boolean(data?.reason), String(data?.reason ?? ''), `connection-${state}`);
    }
  }

  private scheduleTransientDisconnectCheck(peerId: string): void {
    if (this.transientDisconnectTimers.has(peerId)) return;
    const timer = setTimeout(() => {
      this.transientDisconnectTimers.delete(peerId);
      if (this.intentionallyDisconnected) return;
      const entry = this.client?.mesh?.connections?.get?.(peerId);
      const connectionState = String(entry?.connection?.connectionState ?? entry?.state ?? '').toLowerCase();
      const channelOpen = entry?.channel?.readyState === 'open';
      if (channelOpen || connectionState === 'connected' || connectionState === 'connecting') return;
      this.markPeerTransportStale(peerId, false, '', 'transient-disconnect-timeout');
    }, TRANSIENT_DISCONNECT_GRACE_MS);
    (timer as { unref?: () => void }).unref?.();
    this.transientDisconnectTimers.set(peerId, timer);
  }

  private clearTransientDisconnectTimer(peerId: string): void {
    const timer = this.transientDisconnectTimers.get(peerId);
    if (timer) clearTimeout(timer);
    this.transientDisconnectTimers.delete(peerId);
  }

  private clearTransientDisconnectTimers(): void {
    for (const timer of this.transientDisconnectTimers.values()) clearTimeout(timer);
    this.transientDisconnectTimers.clear();
  }

  private handleNegotiationFailure(data: { peerId?: string; reason?: string }): void {
    const peerId = this.normalizePeerId(data?.peerId);
    const reason = String(data?.reason ?? 'unknown');
    this.emitter.emit('signaling:log', {
      message: `[webrtc] ${peerId} negotiation failed: ${reason}`,
    });
    if (!peerId || this.isSelfAlias(peerId)) return;

    // Replaying the same discovery row is not evidence that a target recovered.
    // Require a newer relay heartbeat before this failed peer becomes active
    // again, otherwise every discovery refresh recreates the exhausted offer.
    this.failedPeerAdvertisementAtMs.set(
      peerId,
      this.knownPeerAdvertisedAtMs.get(peerId) ?? Date.now(),
    );

    // Surface terminal ownership failure separately from an ordinary close so
    // the mesh can quarantine this exact candidate while rotating to another.
    this.emitter.emit('rtc:negotiation-failed', { peerId, reason });

    // FreeRTC emits this only after it has exhausted ownership of the current
    // negotiation. Release that dead generation immediately so PartialMesh can
    // remove its pending dial and use a fresh discovery candidate instead of
    // waiting for a browser-specific connection-state event or the 45s guard.
    this.releaseStalePeerImmediately(peerId, true, reason, 'negotiation-failed');
  }

  private markPeerTransportStale(peerId: string, forceNotify = false, reason = '', origin = 'transport-stale'): void {
    this.releaseStalePeerImmediately(peerId, forceNotify, reason, origin);
  }

  private observeDataChannel(peerId: string, channel: any): void {
    if (!channel || (typeof channel !== 'object' && typeof channel !== 'function')) return;
    if (this.observedDataChannels.has(channel)) return;
    this.observedDataChannels.add(channel);
    channel.addEventListener?.('open', () => {
      const current = this.client?.mesh?.connections?.get?.(peerId);
      if (current?.channel !== channel || channel.readyState !== 'open') return;
      this.activateOpenDataChannel(peerId, channel);
    }, { once: true });
    channel.addEventListener?.('close', () => {
      const current = this.client?.mesh?.connections?.get?.(peerId);
      if (this.intentionallyDisconnected || current?.channel !== channel) return;
      this.markPeerTransportStale(peerId, false, '', 'channel-closed');
    }, { once: true });
  }

  private activateOpenDataChannel(peerId: string, channel: any): void {
    const current = this.client?.mesh?.connections?.get?.(peerId);
    if (current?.channel !== channel || channel?.readyState !== 'open') return;
    this.observeDataChannel(peerId, channel);
    if (this.connectedPeers.has(peerId)) return;
    this.connectedPeers.add(peerId);
    this.nudgeIntervalMs = NUDGE_MIN_INTERVAL_MS;
    this.emitter.emit('rtc:connected', { peerId });
  }

  // A refusal on a transport that is still connecting, or whose channel is
  // open or opening, is a race with the open, not proof the edge is gone.
  // Releasing on it dropped every peer the instant it connected.
  private transportStillOpening(peerId: string): boolean {
    const entry = this.client?.mesh?.connections?.get?.(peerId);
    if (!entry) return false;
    const channelState = entry.channel?.readyState;
    if (channelState === 'open' || channelState === 'connecting') return true;
    const connectionState = entry.connection?.connectionState;
    return connectionState === 'connecting' || connectionState === 'new' || connectionState === 'connected';
  }

  private releaseStalePeerImmediately(peerId: string, forceNotify = false, reason = '', origin = ''): void {
    if (this.intentionallyDisconnected) return;
    if (this.recoveringPeerIds.has(peerId) && !forceNotify) return;
    this.clearTransientDisconnectTimer(peerId);
    const entry = this.client?.mesh?.connections?.get?.(peerId);
    const wasConnected = this.connectedPeers.has(peerId);
    if (!entry && !wasConnected && !forceNotify) return;

    this.recoveringPeerIds.add(peerId);
    this.client?.mesh?.connections?.delete?.(peerId);
    this.connectedPeers.delete(peerId);
    try { entry?.channel?.close?.(); } catch { /* best effort */ }
    try { entry?.connection?.close?.(); } catch { /* best effort */ }

    this.emitter.emit('signaling:log', {
      message: `[webrtc] stale transport to ${peerId} released immediately (${origin || 'unspecified'}${reason ? `: ${reason}` : ''}); redialing`,
    });
    // Each failed link backs nudging off further; the nudge's own discover
    // replaces the extra one this used to send.
    this.nudgeIntervalMs = Math.min(this.nudgeIntervalMs * 2, NUDGE_MAX_INTERVAL_MS);
    this.nudgeSignaling();
    this.emitter.emit('rtc:disconnected', reason ? { peerId, reason } : { peerId });
  }

  private waitForOpenDataChannel(peerId: string): void {
    if (this.connectedPeers.has(peerId)) return;
    const entry = this.client?.mesh?.connections?.get?.(peerId);
    const failed = !entry
      || entry?.connection?.connectionState === 'failed'
      || entry?.connection?.connectionState === 'closed';
    if (failed) {
      this.releaseStalePeerImmediately(peerId, false, '', 'wait-open-failed');
      return;
    }
    if (!entry.channel) return;
    this.observeDataChannel(peerId, entry.channel);
    this.activateOpenDataChannel(peerId, entry.channel);
  }

  private clearDisconnectGraceTimer(peerId: string): void {
    this.recoveringPeerIds.delete(peerId);
    this.clearTransientDisconnectTimer(peerId);
  }

  private clearDisconnectGraceTimers(): void {
    this.recoveringPeerIds.clear();
    this.clearTransientDisconnectTimers();
  }

  private clearRecoveryProbeTimer(): void {
    if (this.recoveryProbeTimer) clearTimeout(this.recoveryProbeTimer);
    this.recoveryProbeTimer = null;
  }

  /** Leave this relay for the next listed one now (it refused before registering this peer). */
  private advanceToNextRelay(reason: string): void {
    if (this.signalUrls.length < 2 || this.connectedPeers.size > 0) return;
    const previousSignalUrl = this.activeSignalUrl;
    const staleClient = this.client;
    this.clientGeneration += 1;
    this.client = null;
    this.clearRecoveryProbeTimer();
    this.activeSignalIndex = (this.activeSignalIndex + 1) % this.signalUrls.length;
    this.recyclingSignalingTransport = false;
    this.waitingForTransportClose = false;
    try { staleClient?.disconnect?.(); } catch { /* best effort */ }
    this.emitter.emit('signaling:log', { message: `[signal] ${reason}; trying ${this.activeSignalUrl}` });
    this.emitter.emit('relay:failed', { signalUrl: previousSignalUrl, reason });
    this.connect();
  }

  private startRecoveryProbe(reason: string, recycleOnTimeout: boolean): void {
    this.clearRecoveryProbeTimer();
    this.recoveryProbeTimer = setTimeout(() => {
      this.recoveryProbeTimer = null;
      if (this.intentionallyDisconnected) return;
      // Hidden tabs skip the slow-discovery checks, but not a relay that is
      // gone: with no registration they move on like a visible tab.
      if (typeof document !== 'undefined' && document.hidden && this.client?.isRegistered) return;
      // The relay was released on purpose while this probe waited: nothing is missing.
      if (this.client?.relayIdle === true) return;
      if (recycleOnTimeout) {
        this.healthProbeMisses += 1;
        if (this.healthProbeMisses < HEALTH_PROBE_MISSES_BEFORE_RECYCLE && this.client?.isRegistered) {
          this.emitter.emit('signaling:log', {
            message: `[signal] ${reason}: discovery slow (${this.healthProbeMisses}/${HEALTH_PROBE_MISSES_BEFORE_RECYCLE}); staying on this relay and re-announcing`,
          });
          this.nudgeSignaling(true);
          return;
        }
        this.healthProbeMisses = 0;
        this.recycleStaleSignalingTransport(reason);
        return;
      }
      this.emitter.emit('signaling:log', {
        message: `[signal] ${reason}: discovery stale; re-announcing without replacing FreeRTC`,
      });
      this.nudgeSignaling(true);
    }, RECOVERY_PROBE_TIMEOUT_MS);
  }

  /**
   * A bootstrap answer that names the same peers as last time told us nothing,
   * so the next ask waits longer. A different set is news: ask at full speed
   * again.
   */
  private noteBootstrapAnswer(candidates: readonly { peerId?: string | null }[]): void {
    const peerIds = (Array.isArray(candidates) ? candidates : [])
      .map((candidate) => this.normalizePeerId(candidate?.peerId))
      .filter(Boolean);
    const fingerprint = Array.from(new Set(peerIds)).sort().join(',');
    if (fingerprint === this.lastBootstrapFingerprint) {
      this.healthBootstrapWaitMs = Math.min(this.healthBootstrapWaitMs * 2, SIGNALING_HEALTH_MAX_INTERVAL_MS);
      return;
    }
    this.lastBootstrapFingerprint = fingerprint;
    this.healthBootstrapWaitMs = SIGNALING_HEALTH_INTERVAL_MS;
  }

  /** Something changed that the relay may know about: ask it now. */
  private resetHealthBootstrapWait(): void {
    this.healthBootstrapWaitMs = SIGNALING_HEALTH_INTERVAL_MS;
    this.lastBootstrapFingerprint = null;
  }

  private startSignalingHealthLoop(): void {
    if (this.signalingHealthTimer) return;
    this.signalingHealthTimer = setInterval(() => {
      if (this.intentionallyDisconnected || this.recyclingSignalingTransport || this.recoveryProbeTimer) return;
      // A relay released on purpose has no acknowledgement to wait for; the client wakes it itself.
      if (this.client?.relayIdle === true) return;
      // A tab with no relay at all recovers whether it is shown or not: a
      // background tab whose relay went down otherwise never moved to
      // another one, and drifted to no peers.
      if (!this.client?.isRegistered) {
        this.ensureRegistrationRecoveryProbe('health check');
        this.client?.connect?.();
        return;
      }
      if (typeof document !== 'undefined' && document.hidden) return;
      if (Date.now() - this.lastBootstrapAtMs < this.healthBootstrapWaitMs) return;
      this.emitter.emit('signaling:log', {
        message: '[signal] health check: awaiting relay acknowledgement',
      });
      this.startRecoveryProbe('health check', true);
      this.client?.requestBootstrap?.(Array.from(this.selfAliases));
    }, SIGNALING_HEALTH_INTERVAL_MS);
  }

  private scheduleInitialSignalingHealthCheck(): void {
    if (this.initialSignalingHealthTimer) clearTimeout(this.initialSignalingHealthTimer);
    this.initialSignalingHealthTimer = setTimeout(() => {
      this.initialSignalingHealthTimer = null;
      if (this.intentionallyDisconnected || this.recyclingSignalingTransport || this.recoveryProbeTimer) return;
      if (this.client?.relayIdle === true) return;
      if (!this.client?.isRegistered) {
        this.ensureRegistrationRecoveryProbe('initial health check');
        this.client?.connect?.();
        return;
      }
      if (typeof document !== 'undefined' && document.hidden) return;
      if (this.connectedPeers.size > 0) return;
      this.emitter.emit('signaling:log', {
        message: '[signal] initial health check: awaiting relay acknowledgement',
      });
      this.startRecoveryProbe('initial health check', true);
      this.client?.requestBootstrap?.(Array.from(this.selfAliases));
    }, INITIAL_SIGNALING_HEALTH_DELAY_MS);
  }

  private stopSignalingHealthLoop(): void {
    if (this.initialSignalingHealthTimer) clearTimeout(this.initialSignalingHealthTimer);
    this.initialSignalingHealthTimer = null;
    if (this.signalingHealthTimer) clearInterval(this.signalingHealthTimer);
    this.signalingHealthTimer = null;
  }

  private recycleStaleSignalingTransport(reason: string): void {
    if (this.intentionallyDisconnected || this.signalingPaused || this.recyclingSignalingTransport || !this.client) return;
    // A relay connection still opening is left to finish (see freertc's
    // SOCKET_OPEN_DEADLINE_MS): replacing it put the next attempt at the back
    // of a busy relay's queue, again and again, and the peer never got a relay.
    if (this.client.signalingOpening === true) {
      this.emitter.emit('signaling:log', { message: `[signal] ${reason}: relay connection still opening; waiting for it` });
      return;
    }
    this.recyclingSignalingTransport = true;
    this.signalingConnected = false;
    this.clearRecoveryProbeTimer();
    this.clearDisconnectGraceTimers();
    // Whatever the old relay last said about the room does not carry over to
    // the next one, so the replacement is asked at full speed.
    this.resetHealthBootstrapWait();

    // FreeRTC owns backoff while a selected relay may still recover. Once the
    // adapter's acknowledgement deadline expires, however, an isolated client
    // must try the next configured federated relay instead of reconnecting to
    // the same dead WebSocket forever. Never replace the client while an open
    // WebRTC edge exists: those data channels do not depend on signaling and
    // must survive a transient relay outage.
    if (this.signalUrls.length > 1 && this.connectedPeers.size === 0) {
      const previousSignalUrl = this.activeSignalUrl;
      const staleClient = this.client;
      this.clientGeneration += 1;
      this.client = null;
      this.activeSignalIndex = (this.activeSignalIndex + 1) % this.signalUrls.length;
      this.recyclingSignalingTransport = false;
      this.waitingForTransportClose = false;
      try { staleClient?.disconnect?.(); } catch { /* best effort */ }
      this.emitter.emit('signaling:log', {
        message: `[signal] ${reason}: ${previousSignalUrl} did not acknowledge; trying federated relay ${this.activeSignalUrl}`,
      });
      this.emitter.emit('relay:failed', { signalUrl: previousSignalUrl, reason });
      this.connect();
      return;
    }

    // With open peer channels, move to the next relay instead of retrying a
    // dead one forever: signaling moves, the channels stay up. A local relay
    // that comes back is returned to by PartialMesh's directory check.
    if (this.signalUrls.length > 1 && typeof this.client.switchRelay === 'function') {
      const previousSignalUrl = this.activeSignalUrl;
      this.activeSignalIndex = (this.activeSignalIndex + 1) % this.signalUrls.length;
      this.waitingForTransportClose = false;
      this.emitter.emit('signaling:log', {
        message: `[signal] ${reason}: ${previousSignalUrl} did not acknowledge; moving to ${this.activeSignalUrl} and keeping peer channels`,
      });
      this.emitter.emit('relay:failed', { signalUrl: previousSignalUrl, reason });
      try {
        this.ensureRegistrationRecoveryProbe('relay switch');
        this.client.switchRelay(this.activeSignalUrl, reason);
      } catch (error) {
        this.emitter.emit('error', error);
      }
      this.recyclingSignalingTransport = false;
      return;
    }

    if (typeof this.client.reconnectSignaling === 'function') {
      this.waitingForTransportClose = false;
      this.emitter.emit('signaling:log', {
        message: `[signal] ${reason}: relay did not acknowledge; reconnecting signaling without closing peer channels`,
      });
      try {
        this.ensureRegistrationRecoveryProbe('transport reconnect');
        this.client.reconnectSignaling(reason);
        this.recyclingSignalingTransport = false;
      } catch (error) {
        this.recyclingSignalingTransport = false;
        this.clearRecoveryProbeTimer();
        this.emitter.emit('error', error);
      }
      return;
    }

    // Compatibility fallback for an older FreeRTC client. Only a fully
    // isolated peer may use the legacy full disconnect, because it tears down
    // every WebRTC edge as well as signaling.
    if (this.connectedPeers.size > 0) {
      this.recyclingSignalingTransport = false;
      this.emitter.emit('signaling:log', {
        message: `[signal] ${reason}: relay acknowledgement missing; preserving healthy peer channels and refreshing discovery`,
      });
      this.nudgeSignaling(true);
      return;
    }

    this.waitingForTransportClose = true;
    this.emitter.emit('signaling:log', {
      message: `[signal] ${reason}: relay did not acknowledge; recycling stale transport in the same FreeRTC client`,
    });
    try {
      this.client.disconnect?.();
    } catch {
      this.resumeSameClientTransport();
      return;
    }
    // disconnect() has already completed local teardown; do not wait for a
    // close event from a potentially zombie socket before reopening.
    this.resumeSameClientTransport();
  }

  private resumeSameClientTransport(): void {
    if (!this.recyclingSignalingTransport || !this.waitingForTransportClose || this.intentionallyDisconnected) return;
    this.waitingForTransportClose = false;
    this.recyclingSignalingTransport = false;
    this.emitter.emit('signaling:log', {
      message: '[signal] reconnecting stale transport with existing FreeRTC client',
    });
    try {
      this.ensureRegistrationRecoveryProbe('transport reconnect');
      this.client?.connect?.();
    } catch (error) {
      this.clearRecoveryProbeTimer();
      this.emitter.emit('error', error);
    }
  }

  private flushPendingTransportRestoreFailures(): void {
    if (!this.recyclingSignalingTransport && this.pendingTransportRestorePeerIds.size === 0) return;
    this.recyclingSignalingTransport = false;
    this.waitingForTransportClose = false;
    for (const peerId of Array.from(this.pendingTransportRestorePeerIds)) {
      this.pendingTransportRestorePeerIds.delete(peerId);
      if (!this.connectedPeers.delete(peerId)) continue;
      this.emitter.emit('rtc:disconnected', { peerId, reason: 'signaling-transport-restore-failed' });
    }
  }

  private attachLifecycleListeners(): void {
    if (this.lifecycleListenersAttached) return;
    this.lifecycleListenersAttached = true;
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
      document.addEventListener('resume', this.handleVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', this.handleWindowFocus);
      window.addEventListener('online', this.handleWindowOnline);
      window.addEventListener('pageshow', this.handlePageShow);
    }
  }

  private detachLifecycleListeners(): void {
    if (!this.lifecycleListenersAttached) return;
    this.lifecycleListenersAttached = false;
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
      document.removeEventListener('resume', this.handleVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('focus', this.handleWindowFocus);
      window.removeEventListener('online', this.handleWindowOnline);
      window.removeEventListener('pageshow', this.handlePageShow);
    }
  }

}

export default FreeRTCClientAdapter;
