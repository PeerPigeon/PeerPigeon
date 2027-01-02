"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/index.ts
var index_exports = {};
__export(index_exports, {
  APPS_ROOM: () => APPS_ROOM,
  BLOB_SWARM_TYPE: () => BLOB_SWARM_TYPE,
  DEFAULT_CLOSE_SIGNALING_RELAY_COUNT: () => DEFAULT_CLOSE_SIGNALING_RELAY_COUNT,
  DEFAULT_SIGNALING_SERVERS: () => DEFAULT_SIGNALING_SERVERS,
  FileShares: () => FileShares,
  GossipProtocol: () => GossipProtocol,
  IndexedDbBlobCache: () => IndexedDbBlobCache,
  MAX_BLOB_BYTES: () => MAX_BLOB_BYTES,
  MESH_SIGNAL_PAYLOAD_TYPE: () => MESH_SIGNAL_PAYLOAD_TYPE,
  MediaStreams: () => MediaStreams,
  MemoryBlobCache: () => MemoryBlobCache,
  MemoryRoomStatsStore: () => MemoryRoomStatsStore,
  MemoryServerRecordStore: () => MemoryServerRecordStore,
  NEGOTIATION_ACTIVE_ICE_DEADLINE_MS: () => NEGOTIATION_ACTIVE_ICE_DEADLINE_MS,
  NEGOTIATION_DEAD_TRANSPORT_DEADLINE_MS: () => NEGOTIATION_DEAD_TRANSPORT_DEADLINE_MS,
  NEGOTIATION_OFFER_DEADLINE_MS: () => NEGOTIATION_OFFER_DEADLINE_MS,
  PartialMesh: () => PartialMesh,
  PeerPigeonCryptoProtocol: () => PeerPigeonCryptoProtocol,
  PeerPigeonNode: () => PeerPigeonNode,
  PeerPigeonPages: () => PeerPigeonPages,
  PeerPigeonStorage: () => PeerPigeonStorage,
  RELAY_CANDIDATES: () => RELAY_CANDIDATES,
  RELAY_SCORE_STORAGE_KEY: () => RELAY_SCORE_STORAGE_KEY,
  RELAY_SWITCH_MARGIN: () => RELAY_SWITCH_MARGIN,
  RELAY_VIRTUAL_IDS: () => RELAY_VIRTUAL_IDS,
  RelayScoreBook: () => RelayScoreBook,
  RoomStats: () => RoomStats,
  STORAGE_REPLICAS: () => STORAGE_REPLICAS,
  STORAGE_SERVER_NETWORK: () => STORAGE_SERVER_NETWORK,
  STORAGE_SERVER_ROLE: () => STORAGE_SERVER_ROLE,
  STORAGE_SERVER_ROOM: () => STORAGE_SERVER_ROOM,
  StorageServer: () => StorageServer,
  StorageServerLink: () => StorageServerLink,
  WroteBook: () => WroteBook,
  WroteList: () => WroteList,
  appListing: () => appListing,
  blobAddress: () => blobAddress,
  checkIce: () => checkIce,
  chooseRelays: () => chooseRelays,
  clearRememberedLocalRelays: () => clearRememberedLocalRelays,
  default: () => index_default,
  directRelaySupported: () => directRelaySupported,
  discoverClosestSignalingServer: () => discoverClosestSignalingServer,
  discoverClosestSignalingServers: () => discoverClosestSignalingServers,
  discoverSignalingRelays: () => discoverSignalingRelays,
  ensureNodeWebRtc: () => ensureNodeWebRtc,
  grantText: () => grantText,
  isHealthy: () => isHealthy,
  isMeshSignalPayload: () => isMeshSignalPayload,
  openBlob: () => openBlob,
  ownedRoomOf: () => ownedRoomOf,
  packPoints: () => packPoints,
  pagesTerm: () => pagesTerm,
  pagesWords: () => pagesWords,
  rankSignalingServersByDistance: () => rankSignalingServersByDistance,
  reachableFromThisPage: () => reachableFromThisPage,
  relayDisplayName: () => relayDisplayName,
  relayNameOf: () => relayNameOf,
  relayScore: () => relayScore,
  revokeText: () => revokeText,
  roomRoutingKey: () => roomRoutingKey,
  sealBlob: () => sealBlob,
  selectClosestSignalingServer: () => selectClosestSignalingServer,
  sha1Hex: () => sha1Hex,
  statsText: () => statsText,
  unpackPoints: () => unpackPoints,
  validRoom: () => validRoom,
  visitorOf: () => visitorOf,
  webRtcSource: () => webRtcSource,
  withoutAddresses: () => withoutAddresses,
  wroteHash: () => wroteHash,
  wroteRoomOf: () => wroteRoomOf,
  wroteRootOf: () => wroteRootOf,
  wroteSlotKey: () => wroteSlotKey,
  wroteSlotOf: () => wroteSlotOf,
  wroteTag: () => wroteTag
});
module.exports = __toCommonJS(index_exports);
var import_client3 = require("freertc/client");

// src/freertc-client-adapter.ts
var import_client = require("freertc/client");
var RECOVERY_PROBE_TIMEOUT_MS = 12e3;
var HEALTH_PROBE_MISSES_BEFORE_RECYCLE = 3;
var TRANSIENT_DISCONNECT_GRACE_MS = 3e3;
var NUDGE_BURST = 4;
var NUDGE_MIN_INTERVAL_MS = 2e3;
var NUDGE_MAX_INTERVAL_MS = 6e4;
var INITIAL_SIGNALING_HEALTH_DELAY_MS = 1e3;
var SIGNALING_HEALTH_INTERVAL_MS = 15e3;
var SIGNALING_HEALTH_MAX_INTERVAL_MS = 5 * 6e4;
var DISCOVERY_ABSENCE_GRACE_MS = 3e4;
var DISCOVERY_ACTIVE_MAX_AGE_MS = 35e3;
function generateMessageId(bytesLength = 8) {
  const bytes = new Uint8Array(bytesLength);
  const webCrypto = globalThis.window?.crypto ?? globalThis.crypto;
  webCrypto.getRandomValues(bytes);
  return Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
}
var Emitter = class {
  constructor() {
    this.handlers = /* @__PURE__ */ new Map();
  }
  on(event, handler) {
    const set = this.handlers.get(event) ?? /* @__PURE__ */ new Set();
    set.add(handler);
    this.handlers.set(event, set);
  }
  emit(event, ...args) {
    const set = this.handlers.get(event);
    if (!set) return;
    for (const handler of set) {
      try {
        handler(...args);
      } catch {
      }
    }
  }
};
function isAttentionChangeOnly(reason) {
  return /focus|visib/i.test(String(reason || ""));
}
var FreeRTCClientAdapter = class {
  constructor(signalUrls, options) {
    // The role each listed peer was announced with (capabilities.role).
    this.peerRoles = /* @__PURE__ */ new Map();
    this.emitter = new Emitter();
    this.knownPeers = /* @__PURE__ */ new Set();
    this.knownPeerLastSeenAtMs = /* @__PURE__ */ new Map();
    this.knownPeerAdvertisedAtMs = /* @__PURE__ */ new Map();
    this.failedPeerAdvertisementAtMs = /* @__PURE__ */ new Map();
    this.selfAliases = /* @__PURE__ */ new Set();
    this.connectedPeers = /* @__PURE__ */ new Set();
    this.pendingTransportRestorePeerIds = /* @__PURE__ */ new Set();
    this.recoveringPeerIds = /* @__PURE__ */ new Set();
    this.transientDisconnectTimers = /* @__PURE__ */ new Map();
    this.observedDataChannels = /* @__PURE__ */ new WeakSet();
    this.client = null;
    this.nudgeTokens = NUDGE_BURST;
    this.nudgeRefilledAtMs = Date.now();
    this.nudgeIntervalMs = NUDGE_MIN_INTERVAL_MS;
    this.nudgeTimer = null;
    this.joinedOnce = false;
    this.intentionallyDisconnected = false;
    this.signalingConnected = false;
    this.recoveryProbeTimer = null;
    this.initialSignalingHealthTimer = null;
    this.signalingHealthTimer = null;
    this.lastBootstrapAtMs = 0;
    this.healthBootstrapWaitMs = SIGNALING_HEALTH_INTERVAL_MS;
    this.lastBootstrapFingerprint = null;
    this.healthProbeMisses = 0;
    this.recyclingSignalingTransport = false;
    this.waitingForTransportClose = false;
    this.clientGeneration = 0;
    this.activeSignalIndex = 0;
    // Relays that refused or closed before registering this peer, since it last registered anywhere. The
    // next listed relay is tried at once for each, until every one has refused (then the usual timing).
    this.refusedBeforeRegistering = 0;
    this.lifecycleListenersAttached = false;
    this.previousIdentityWithdrawalStarted = false;
    this.previousIdentityWithdrawalHandles = [];
    this.handleVisibilityChange = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      this.recoverAfterInactivity("visible");
    };
    this.handleWindowFocus = () => {
      this.recoverAfterInactivity("focus");
    };
    this.handleWindowOnline = () => {
      this.recoverAfterInactivity("online");
    };
    this.handlePageShow = () => {
      this.recoverAfterInactivity("pageshow");
    };
    this.signalingPaused = false;
    const normalizedSignalUrls = Array.from(new Set(
      (Array.isArray(signalUrls) ? signalUrls : [signalUrls]).map((url) => String(url || "").trim()).filter(Boolean)
    ));
    if (normalizedSignalUrls.length === 0) {
      throw new Error("At least one FreeRTC signaling relay is required");
    }
    this.signalUrls = normalizedSignalUrls;
    this.role = options?.role ?? null;
    this.identityMode = options?.identityMode ?? "transition";
    this.networkId = options?.networkId ?? "default-session";
    this.roomId = options?.roomId ?? this.networkId;
    this.identity = options?.identity ?? null;
    this.requestedPeerId = this.identity?.peerId ?? options?.peerId ?? generateMessageId(32);
    this.previousIdentity = options?.previousIdentity ?? null;
    this.previousPeerId = this.normalizePeerId(options?.previousIdentity?.peerId ?? options?.previousPeerId) || null;
    this.previousPeerSignalUrls = Array.from(new Set(
      (options?.previousPeerSignalUrls?.length ? options.previousPeerSignalUrls : normalizedSignalUrls).map((url) => String(url || "").trim()).filter(Boolean)
    ));
    this.retiredPeerIds = Array.from(new Set(
      (options?.retiredPeerIds ?? []).map((peerId) => this.normalizePeerId(peerId)).filter((peerId) => peerId && peerId !== this.requestedPeerId)
    ));
    this.defaultIceServers = options?.iceServers ?? null;
    this.trickleIce = options?.trickleIce ?? true;
    this.meshSignaling = options?.meshSignaling ?? null;
    this.relayOnDemand = (options?.relayOnDemand ?? true) && this.meshSignaling !== null && this.role !== "storage";
    this.relayHold = options?.relayHold ?? null;
    this.addSelfAlias(this.requestedPeerId);
    this.addSelfAlias(this.previousPeerId);
    for (const peerId of this.retiredPeerIds) this.addSelfAlias(peerId);
  }
  /** Bytes waiting in the data channel to a peer, not yet sent; null without an open channel to it. */
  bufferedAmount(peerId) {
    try {
      const channel = this.client?.mesh?.connections?.get?.(this.normalizePeerId(peerId))?.channel;
      if (!channel || channel.readyState !== "open") return null;
      const n = Number(channel.bufferedAmount);
      return Number.isFinite(n) ? n : null;
    } catch {
      return null;
    }
  }
  /** Another data channel on the WebRTC link to a peer (unordered, no retransmits by default); null without one. */
  openSideChannel(peerId, name, init) {
    try {
      return this.client?.openSideChannel?.(peerId, name, init) ?? null;
    } catch {
      return null;
    }
  }
  on(event, handler) {
    this.emitter.on(event, handler);
  }
  /** The relay this peer signals through now. */
  get currentSignalUrl() {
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
  pauseSignaling() {
    this.signalingPaused = true;
    this.stopSignalingHealthLoop();
    this.clearRecoveryProbeTimer();
    return this.client?.pauseSignaling?.() === true;
  }
  resumeSignaling() {
    if (!this.signalingPaused) return false;
    this.signalingPaused = false;
    const resumed = this.client?.resumeSignaling?.() === true;
    this.ensureRegistrationRecoveryProbe("relay resumed");
    return resumed;
  }
  get isSignalingPaused() {
    return this.signalingPaused;
  }
  switchSignalUrl(signalUrl, reason = "relay_switch") {
    const url = String(signalUrl || "").trim();
    if (this.signalingPaused) return false;
    if (!url || url === this.activeSignalUrl) return false;
    this.signalUrls = [url, ...this.signalUrls.filter((existing) => existing !== url)];
    this.activeSignalIndex = 0;
    this.emitter.emit("signaling:log", { message: `[signal] ${reason}: moving signaling to ${url}` });
    if (this.client && typeof this.client.switchRelay === "function") {
      this.ensureRegistrationRecoveryProbe("relay switch");
      this.client.switchRelay(url, reason);
    }
    return true;
  }
  get activeSignalUrl() {
    return this.signalUrls[this.activeSignalIndex % this.signalUrls.length];
  }
  emitConnectedIfNeeded(signalUrl = this.activeSignalUrl) {
    const wasConnected = this.signalingConnected;
    this.signalingConnected = true;
    if (!wasConnected) {
      this.emitter.emit("connected", {
        clientId: this.requestedPeerId,
        requestedClientId: this.requestedPeerId,
        previousClientId: this.previousPeerId,
        signalUrl
      });
      this.scheduleInitialSignalingHealthCheck();
    }
    this.startSignalingHealthLoop();
  }
  ensureRegistrationRecoveryProbe(reason) {
    if (this.recoveryProbeTimer || this.intentionallyDisconnected) return;
    this.emitter.emit("signaling:log", {
      message: `[signal] ${reason}: waiting for registration acknowledgement`
    });
    this.startRecoveryProbe(`${reason} registration`, true);
  }
  withdrawPreviousIdentity() {
    if (this.previousIdentityWithdrawalStarted || !this.previousPeerId) return;
    this.previousIdentityWithdrawalStarted = true;
    for (const signalUrl of this.previousPeerSignalUrls) {
      try {
        this.previousIdentityWithdrawalHandles.push((0, import_client.withdrawSignalingIdentity)({
          identity: this.previousIdentity,
          peerId: this.previousPeerId,
          networkId: this.networkId,
          roomId: this.roomId,
          signalUrl,
          reason: "peer_reload"
        }));
        this.emitter.emit("signaling:log", {
          message: `[signal] withdrawing previous reload identity ${this.previousPeerId.slice(0, 8)} from ${signalUrl}`
        });
      } catch {
      }
    }
  }
  connect() {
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
      this.ensureRegistrationRecoveryProbe("connect");
      this.client.connect?.();
      return;
    }
    const generation = ++this.clientGeneration;
    const signalUrl = this.activeSignalUrl;
    let nextClient = null;
    const isCurrentClient = () => this.clientGeneration === generation && !this.intentionallyDisconnected;
    let leftThisRelay = false;
    const leaveIfRefused = () => {
      if (leftThisRelay || !isCurrentClient() || this.intentionallyDisconnected || this.signalUrls.length < 2 || this.connectedPeers.size > 0 || this.refusedBeforeRegistering >= this.signalUrls.length - 1) return;
      leftThisRelay = true;
      this.refusedBeforeRegistering += 1;
      queueMicrotask(() => {
        if (!isCurrentClient() || this.intentionallyDisconnected || this.signalingConnected) return;
        this.advanceToNextRelay(`${signalUrl} refused before registering`);
      });
    };
    nextClient = (0, import_client.createSignalingClient)({
      identity: this.identity,
      identityMode: this.identityMode,
      peerId: this.requestedPeerId,
      networkId: this.networkId,
      roomId: this.roomId,
      signalUrl,
      iceServers: this.defaultIceServers ?? void 0,
      trickleIce: this.trickleIce,
      capabilities: this.role ? { role: this.role } : {},
      autoConnect: false,
      // More channels on a peer's WebRTC link (media), opened in band: the relay never carries them.
      onSideChannel: (event) => {
        this.emitter.emit("sidechannel", event);
      },
      relay: this.relayOnDemand ? { mode: "on-demand", ...this.relayHold ? { hold: this.relayHold } : {} } : {},
      onRelayStateChange: ({ state } = {}) => {
        if (!isCurrentClient()) return;
        this.emitter.emit("signaling:log", { message: `[signal] relay ${String(state)} on ${signalUrl}` });
      },
      // The mesh is asked first for every addressed frame; the relay only
      // carries what the mesh cannot route.
      signalTransport: (envelope) => {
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
      onResume: ({ reason } = {}) => {
        this.recoverAfterInactivity(String(reason || "clock_jump"));
      },
      onLog: (message) => {
        if (!isCurrentClient()) return;
        this.emitter.emit("signaling:log", { message: String(message ?? "") });
      },
      onRegistered: () => {
        if (!isCurrentClient()) return;
        this.refusedBeforeRegistering = 0;
        this.emitConnectedIfNeeded(signalUrl);
        this.flushPendingTransportRestoreFailures();
        this.startRecoveryProbe("registration", false);
        nextClient?.requestBootstrap?.(Array.from(this.selfAliases));
      },
      onBootstrap: (candidates) => {
        if (!isCurrentClient()) return;
        this.lastBootstrapAtMs = Date.now();
        this.healthProbeMisses = 0;
        this.noteBootstrapAnswer(candidates);
        this.clearRecoveryProbeTimer();
        this.handleBootstrapCandidates(candidates);
      },
      onConnectionStateChange: (data) => {
        if (!isCurrentClient()) return;
        this.handleConnectionState(data);
      },
      onDataMessage: (data) => {
        if (!isCurrentClient()) return;
        const peerId = this.normalizePeerId(data?.peerId);
        if (!peerId || this.isSelfAlias(peerId)) return;
        this.emitter.emit("rtc:data", { peerId, data: data.data });
      },
      onNegotiationFailure: (data) => {
        if (!isCurrentClient()) return;
        this.handleNegotiationFailure(data);
      },
      // A relay says no relay has this peer: it has left.
      onPeerGone: (data) => {
        if (!isCurrentClient()) return;
        const peerId = this.normalizePeerId(data?.peerId);
        if (!peerId || this.isSelfAlias(peerId)) return;
        this.emitter.emit("peer:gone", { peerId });
      },
      onStatusChange: (status) => {
        if (!isCurrentClient()) return;
        const normalizedStatus = String(status).toLowerCase();
        this.emitter.emit("signaling:log", {
          message: `[signal] FreeRTC ${normalizedStatus} on ${signalUrl}`
        });
        if (normalizedStatus === "connected" || normalizedStatus === "connecting") return;
        if (normalizedStatus === "error") {
          if (!this.signalingConnected) leaveIfRefused();
          return;
        }
        if (!normalizedStatus.startsWith("disconnected")) return;
        const wasConnected = this.signalingConnected;
        this.signalingConnected = false;
        if (this.recyclingSignalingTransport) {
          if (wasConnected) this.emitter.emit("disconnected");
          this.resumeSameClientTransport();
          return;
        }
        if (wasConnected && !this.intentionallyDisconnected) {
          this.emitter.emit("disconnected");
        }
        if (!wasConnected) leaveIfRefused();
      }
    });
    this.client = nextClient;
    this.emitter.emit("signaling:log", { message: `[signal] trying relay ${signalUrl}` });
    this.ensureRegistrationRecoveryProbe("initial connect");
    nextClient.connect();
  }
  disconnect() {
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
      try {
        handle.close();
      } catch {
      }
    }
    this.previousIdentityWithdrawalHandles = [];
    try {
      this.client?.disconnect?.();
    } catch {
    }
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
  isConnected() {
    return Boolean(this.client?.isRegistered || this.client?.relayIdle === true);
  }
  joinSession(sessionId) {
    if (sessionId && sessionId !== this.roomId) {
      this.emitter.emit("error", new Error("FreeRTC adapter does not support changing room after initialization"));
      return;
    }
    this.client?.requestBootstrap?.(Array.from(this.selfAliases));
  }
  async initiateConnection(peerId, iceServers) {
    const id = this.normalizePeerId(peerId);
    if (!id || this.isSelfAlias(id)) {
      throw new Error("Cannot connect to a current or retired local peer ID");
    }
    if (!this.client || !this.client.isRegistered && this.client.relayIdle !== true && !this.canSignalViaMesh(id)) {
      throw new Error("Not connected");
    }
    await this.client.initiateConnection(id, iceServers ?? this.defaultIceServers ?? void 0);
  }
  canSignalViaMesh(peerId) {
    const id = this.normalizePeerId(peerId);
    if (!id || this.isSelfAlias(id)) return false;
    try {
      return this.meshSignaling?.canRoute(id) === true;
    } catch {
      return false;
    }
  }
  /** A signaling frame that arrived over the mesh rather than the relay. */
  injectSignal(envelope) {
    if (!this.client) return false;
    try {
      return this.client.injectSignal?.(envelope) === true;
    } catch {
      return false;
    }
  }
  /** Re-announce and refresh discovery. `force` skips the budget, for explicit recovery. */
  nudgeSignaling(force = false) {
    const now3 = Date.now();
    this.nudgeTokens = Math.min(NUDGE_BURST, this.nudgeTokens + (now3 - this.nudgeRefilledAtMs) / this.nudgeIntervalMs);
    this.nudgeRefilledAtMs = now3;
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
  recoverAfterInactivity(reason = "resume") {
    if (this.intentionallyDisconnected || this.signalingPaused) return false;
    this.clearRecoveryProbeTimer();
    this.recoveringPeerIds.clear();
    this.pendingTransportRestorePeerIds.clear();
    this.recyclingSignalingTransport = false;
    this.waitingForTransportClose = false;
    this.lastBootstrapAtMs = 0;
    this.healthProbeMisses = 0;
    this.resetHealthBootstrapWait();
    if (!isAttentionChangeOnly(reason)) this.client?.resetRecoveryBackoffs?.();
    this.emitter.emit("lifecycle:resume", { reason });
    for (const peerId of Array.from(this.connectedPeers)) {
      const entry = this.client?.mesh?.connections?.get?.(peerId);
      const connectionState = String(entry?.connection?.connectionState ?? entry?.state ?? "").toLowerCase();
      const channelState = String(entry?.channel?.readyState ?? "").toLowerCase();
      if (!entry || channelState !== "open" || connectionState === "failed" || connectionState === "closed" || connectionState === "dead") {
        this.releaseStalePeerImmediately(peerId, false, "", "resume-channel-not-open");
        continue;
      }
      if (connectionState === "disconnected" || connectionState === "recovering") {
        this.releaseStalePeerImmediately(peerId, false, "", "resume-disconnected");
      }
    }
    if (!this.client?.isRegistered) {
      this.emitter.emit("signaling:log", { message: `[signal] ${reason} recovery: reconnecting signaling` });
      this.ensureRegistrationRecoveryProbe(reason);
      this.client?.connect?.();
      return true;
    }
    this.emitter.emit("signaling:log", { message: `[signal] ${reason} recovery: refreshing discovery` });
    if (!isAttentionChangeOnly(reason)) this.client?.probeSignaling?.(reason);
    this.startRecoveryProbe(reason, true);
    this.nudgeSignaling(true);
    return true;
  }
  closeConnection(peerId, reason = "local_close") {
    const id = this.normalizePeerId(peerId);
    if (!id) return;
    this.clearDisconnectGraceTimer(id);
    const entry = this.client?.mesh?.connections?.get?.(id);
    const wasConnected = this.connectedPeers.delete(id);
    let closedByClient = false;
    if (typeof this.client?.closePeerConnection === "function") {
      try {
        this.client.closePeerConnection(id, reason);
        closedByClient = true;
      } catch {
      }
    }
    if (!closedByClient) {
      this.client?.mesh?.connections?.delete?.(id);
      try {
        entry?.channel?.close?.();
      } catch {
      }
      try {
        entry?.connection?.close?.();
      } catch {
      }
    }
    if (entry || wasConnected) {
      this.emitter.emit("rtc:disconnected", { peerId: id, reason });
    }
  }
  send(peerId, data) {
    try {
      this.client?.sendData(data, peerId);
    } catch (error) {
      if (this.sendFailureIsTerminal(this.normalizePeerId(peerId), error)) {
        this.releaseStalePeerImmediately(this.normalizePeerId(peerId), false, String(error?.message ?? ""), "send-refused");
      }
      throw error;
    }
  }
  broadcast(data) {
    for (const peerId of Array.from(this.connectedPeers)) {
      try {
        this.client?.sendData(data, peerId);
      } catch (error) {
        if (this.sendFailureIsTerminal(peerId, error)) {
          this.releaseStalePeerImmediately(peerId, false, String(error?.message ?? ""), "broadcast-refused");
        }
      }
    }
  }
  // A send failure releases an edge only when the transport itself says it
  // is gone. A refusal marked transient, a channel still opening, or a
  // connection that still reports connected is left to the pong proof and
  // the connection-state events; releasing on the exception alone made a
  // browser's first frame over a fresh channel tear the pair down.
  sendFailureIsTerminal(peerId, error) {
    if (error?.transient) return false;
    if (this.transportStillOpening(peerId)) return false;
    const entry = this.client?.mesh?.connections?.get?.(peerId);
    if (!entry) return true;
    const state = String(entry.state ?? entry.connection?.connectionState ?? "").toLowerCase();
    return state === "failed" || state === "closed" || state === "dead";
  }
  normalizePeerId(peerId) {
    return String(peerId ?? "").trim();
  }
  addSelfAlias(peerId) {
    const id = this.normalizePeerId(peerId);
    if (id) this.selfAliases.add(id);
  }
  isSelfAlias(peerId) {
    const id = this.normalizePeerId(peerId);
    return Boolean(id && this.selfAliases.has(id));
  }
  /** The role a relay listed this peer with, or null. */
  getPeerRole(peerId) {
    return this.peerRoles.get(this.normalizePeerId(peerId)) ?? null;
  }
  handleBootstrapCandidates(candidates) {
    const now3 = Date.now();
    const normalizedCandidates = (Array.isArray(candidates) ? candidates : []).map((candidate) => ({
      peerId: this.normalizePeerId(candidate?.peerId),
      advertisedAt: Number(candidate?.advertisedAt),
      listedAt: Number(candidate?.listedAt),
      role: typeof (candidate?.role ?? candidate?.capabilities?.role) === "string" ? String(candidate?.role ?? candidate?.capabilities?.role) : null
    })).filter(({ peerId }) => peerId && !this.isSelfAlias(peerId));
    for (const { peerId, role } of normalizedCandidates) {
      if (role) this.peerRoles.set(peerId, role);
      else this.peerRoles.delete(peerId);
    }
    const snapshotPeers = new Set(normalizedCandidates.map(({ peerId }) => peerId));
    const activeSnapshotPeers = /* @__PURE__ */ new Set();
    for (const { peerId, advertisedAt, listedAt } of normalizedCandidates) {
      this.knownPeerLastSeenAtMs.set(peerId, now3);
      if (Number.isFinite(advertisedAt)) {
        const previous = this.knownPeerAdvertisedAtMs.get(peerId) ?? Number.NEGATIVE_INFINITY;
        this.knownPeerAdvertisedAtMs.set(peerId, Math.max(previous, advertisedAt));
      }
      const failedAdvertisementAt = this.failedPeerAdvertisementAtMs.get(peerId);
      const hasNewAdvertisement = failedAdvertisementAt == null || Number.isFinite(advertisedAt) && advertisedAt > failedAdvertisementAt;
      const age = Number.isFinite(listedAt) ? listedAt - advertisedAt : now3 - advertisedAt;
      const isFresh = !Number.isFinite(advertisedAt) || age <= DISCOVERY_ACTIVE_MAX_AGE_MS;
      if (hasNewAdvertisement && isFresh) {
        activeSnapshotPeers.add(peerId);
        if (failedAdvertisementAt != null) this.failedPeerAdvertisementAtMs.delete(peerId);
      }
    }
    const nextPeers = new Set(snapshotPeers);
    for (const peerId of this.knownPeers) {
      if (snapshotPeers.has(peerId)) continue;
      const lastSeenAt = this.knownPeerLastSeenAtMs.get(peerId) ?? now3;
      if (now3 - lastSeenAt < DISCOVERY_ABSENCE_GRACE_MS) {
        nextPeers.add(peerId);
      } else {
        this.knownPeerLastSeenAtMs.delete(peerId);
        this.knownPeerAdvertisedAtMs.delete(peerId);
        this.failedPeerAdvertisementAtMs.delete(peerId);
        this.emitter.emit("peer-left", { peerId });
      }
    }
    const peerList = Array.from(nextPeers);
    if (!this.joinedOnce) {
      this.joinedOnce = true;
      this.emitter.emit("joined", { sessionId: this.roomId, clients: peerList });
    }
    for (const peerId of peerList) {
      if (!this.knownPeers.has(peerId)) this.emitter.emit("peer-joined", { peerId });
    }
    this.knownPeers.clear();
    for (const peerId of nextPeers) this.knownPeers.add(peerId);
    this.emitter.emit("peers-updated", {
      peers: peerList,
      activePeers: Array.from(activeSnapshotPeers)
    });
  }
  handleConnectionState(data) {
    if (this.recyclingSignalingTransport || this.pendingTransportRestorePeerIds.size > 0) return;
    const peerId = this.normalizePeerId(data?.peerId);
    const state = String(data?.state ?? "").toLowerCase();
    if (!peerId || this.isSelfAlias(peerId)) {
      if (peerId) this.closeConnection(peerId);
      return;
    }
    if (state === "connecting") {
      this.recoveringPeerIds.delete(peerId);
      this.clearTransientDisconnectTimer(peerId);
      this.emitter.emit("rtc:connecting", { peerId });
      return;
    }
    if (state === "connected") {
      this.recoveringPeerIds.delete(peerId);
      this.clearTransientDisconnectTimer(peerId);
      this.failedPeerAdvertisementAtMs.delete(peerId);
      this.waitForOpenDataChannel(peerId);
      return;
    }
    if (state === "disconnected" || state === "recovering") {
      this.scheduleTransientDisconnectCheck(peerId);
      return;
    }
    if (state === "failed" || state === "closed") {
      this.clearTransientDisconnectTimer(peerId);
      this.markPeerTransportStale(peerId, Boolean(data?.reason), String(data?.reason ?? ""), `connection-${state}`);
    }
  }
  scheduleTransientDisconnectCheck(peerId) {
    if (this.transientDisconnectTimers.has(peerId)) return;
    const timer = setTimeout(() => {
      this.transientDisconnectTimers.delete(peerId);
      if (this.intentionallyDisconnected) return;
      const entry = this.client?.mesh?.connections?.get?.(peerId);
      const connectionState = String(entry?.connection?.connectionState ?? entry?.state ?? "").toLowerCase();
      const channelOpen = entry?.channel?.readyState === "open";
      if (channelOpen || connectionState === "connected" || connectionState === "connecting") return;
      this.markPeerTransportStale(peerId, false, "", "transient-disconnect-timeout");
    }, TRANSIENT_DISCONNECT_GRACE_MS);
    timer.unref?.();
    this.transientDisconnectTimers.set(peerId, timer);
  }
  clearTransientDisconnectTimer(peerId) {
    const timer = this.transientDisconnectTimers.get(peerId);
    if (timer) clearTimeout(timer);
    this.transientDisconnectTimers.delete(peerId);
  }
  clearTransientDisconnectTimers() {
    for (const timer of this.transientDisconnectTimers.values()) clearTimeout(timer);
    this.transientDisconnectTimers.clear();
  }
  handleNegotiationFailure(data) {
    const peerId = this.normalizePeerId(data?.peerId);
    const reason = String(data?.reason ?? "unknown");
    this.emitter.emit("signaling:log", {
      message: `[webrtc] ${peerId} negotiation failed: ${reason}`
    });
    if (!peerId || this.isSelfAlias(peerId)) return;
    this.failedPeerAdvertisementAtMs.set(
      peerId,
      this.knownPeerAdvertisedAtMs.get(peerId) ?? Date.now()
    );
    this.emitter.emit("rtc:negotiation-failed", { peerId, reason });
    this.releaseStalePeerImmediately(peerId, true, reason, "negotiation-failed");
  }
  markPeerTransportStale(peerId, forceNotify = false, reason = "", origin = "transport-stale") {
    this.releaseStalePeerImmediately(peerId, forceNotify, reason, origin);
  }
  observeDataChannel(peerId, channel) {
    if (!channel || typeof channel !== "object" && typeof channel !== "function") return;
    if (this.observedDataChannels.has(channel)) return;
    this.observedDataChannels.add(channel);
    channel.addEventListener?.("open", () => {
      const current = this.client?.mesh?.connections?.get?.(peerId);
      if (current?.channel !== channel || channel.readyState !== "open") return;
      this.activateOpenDataChannel(peerId, channel);
    }, { once: true });
    channel.addEventListener?.("close", () => {
      const current = this.client?.mesh?.connections?.get?.(peerId);
      if (this.intentionallyDisconnected || current?.channel !== channel) return;
      this.markPeerTransportStale(peerId, false, "", "channel-closed");
    }, { once: true });
  }
  activateOpenDataChannel(peerId, channel) {
    const current = this.client?.mesh?.connections?.get?.(peerId);
    if (current?.channel !== channel || channel?.readyState !== "open") return;
    this.observeDataChannel(peerId, channel);
    if (this.connectedPeers.has(peerId)) return;
    this.connectedPeers.add(peerId);
    this.nudgeIntervalMs = NUDGE_MIN_INTERVAL_MS;
    this.emitter.emit("rtc:connected", { peerId });
  }
  // A refusal on a transport that is still connecting, or whose channel is
  // open or opening, is a race with the open, not proof the edge is gone.
  // Releasing on it dropped every peer the instant it connected.
  transportStillOpening(peerId) {
    const entry = this.client?.mesh?.connections?.get?.(peerId);
    if (!entry) return false;
    const channelState = entry.channel?.readyState;
    if (channelState === "open" || channelState === "connecting") return true;
    const connectionState = entry.connection?.connectionState;
    return connectionState === "connecting" || connectionState === "new" || connectionState === "connected";
  }
  releaseStalePeerImmediately(peerId, forceNotify = false, reason = "", origin = "") {
    if (this.intentionallyDisconnected) return;
    if (this.recoveringPeerIds.has(peerId) && !forceNotify) return;
    this.clearTransientDisconnectTimer(peerId);
    const entry = this.client?.mesh?.connections?.get?.(peerId);
    const wasConnected = this.connectedPeers.has(peerId);
    if (!entry && !wasConnected && !forceNotify) return;
    this.recoveringPeerIds.add(peerId);
    this.client?.mesh?.connections?.delete?.(peerId);
    this.connectedPeers.delete(peerId);
    try {
      entry?.channel?.close?.();
    } catch {
    }
    try {
      entry?.connection?.close?.();
    } catch {
    }
    this.emitter.emit("signaling:log", {
      message: `[webrtc] stale transport to ${peerId} released immediately (${origin || "unspecified"}${reason ? `: ${reason}` : ""}); redialing`
    });
    this.nudgeIntervalMs = Math.min(this.nudgeIntervalMs * 2, NUDGE_MAX_INTERVAL_MS);
    this.nudgeSignaling();
    this.emitter.emit("rtc:disconnected", reason ? { peerId, reason } : { peerId });
  }
  waitForOpenDataChannel(peerId) {
    if (this.connectedPeers.has(peerId)) return;
    const entry = this.client?.mesh?.connections?.get?.(peerId);
    const failed = !entry || entry?.connection?.connectionState === "failed" || entry?.connection?.connectionState === "closed";
    if (failed) {
      this.releaseStalePeerImmediately(peerId, false, "", "wait-open-failed");
      return;
    }
    if (!entry.channel) return;
    this.observeDataChannel(peerId, entry.channel);
    this.activateOpenDataChannel(peerId, entry.channel);
  }
  clearDisconnectGraceTimer(peerId) {
    this.recoveringPeerIds.delete(peerId);
    this.clearTransientDisconnectTimer(peerId);
  }
  clearDisconnectGraceTimers() {
    this.recoveringPeerIds.clear();
    this.clearTransientDisconnectTimers();
  }
  clearRecoveryProbeTimer() {
    if (this.recoveryProbeTimer) clearTimeout(this.recoveryProbeTimer);
    this.recoveryProbeTimer = null;
  }
  /** Leave this relay for the next listed one now (it refused before registering this peer). */
  advanceToNextRelay(reason) {
    if (this.signalUrls.length < 2 || this.connectedPeers.size > 0) return;
    const previousSignalUrl = this.activeSignalUrl;
    const staleClient = this.client;
    this.clientGeneration += 1;
    this.client = null;
    this.clearRecoveryProbeTimer();
    this.activeSignalIndex = (this.activeSignalIndex + 1) % this.signalUrls.length;
    this.recyclingSignalingTransport = false;
    this.waitingForTransportClose = false;
    try {
      staleClient?.disconnect?.();
    } catch {
    }
    this.emitter.emit("signaling:log", { message: `[signal] ${reason}; trying ${this.activeSignalUrl}` });
    this.emitter.emit("relay:failed", { signalUrl: previousSignalUrl, reason });
    this.connect();
  }
  startRecoveryProbe(reason, recycleOnTimeout) {
    this.clearRecoveryProbeTimer();
    this.recoveryProbeTimer = setTimeout(() => {
      this.recoveryProbeTimer = null;
      if (this.intentionallyDisconnected) return;
      if (typeof document !== "undefined" && document.hidden && this.client?.isRegistered) return;
      if (this.client?.relayIdle === true) return;
      if (recycleOnTimeout) {
        this.healthProbeMisses += 1;
        if (this.healthProbeMisses < HEALTH_PROBE_MISSES_BEFORE_RECYCLE && this.client?.isRegistered) {
          this.emitter.emit("signaling:log", {
            message: `[signal] ${reason}: discovery slow (${this.healthProbeMisses}/${HEALTH_PROBE_MISSES_BEFORE_RECYCLE}); staying on this relay and re-announcing`
          });
          this.nudgeSignaling(true);
          return;
        }
        this.healthProbeMisses = 0;
        this.recycleStaleSignalingTransport(reason);
        return;
      }
      this.emitter.emit("signaling:log", {
        message: `[signal] ${reason}: discovery stale; re-announcing without replacing FreeRTC`
      });
      this.nudgeSignaling(true);
    }, RECOVERY_PROBE_TIMEOUT_MS);
  }
  /**
   * A bootstrap answer that names the same peers as last time told us nothing,
   * so the next ask waits longer. A different set is news: ask at full speed
   * again.
   */
  noteBootstrapAnswer(candidates) {
    const peerIds = (Array.isArray(candidates) ? candidates : []).map((candidate) => this.normalizePeerId(candidate?.peerId)).filter(Boolean);
    const fingerprint = Array.from(new Set(peerIds)).sort().join(",");
    if (fingerprint === this.lastBootstrapFingerprint) {
      this.healthBootstrapWaitMs = Math.min(this.healthBootstrapWaitMs * 2, SIGNALING_HEALTH_MAX_INTERVAL_MS);
      return;
    }
    this.lastBootstrapFingerprint = fingerprint;
    this.healthBootstrapWaitMs = SIGNALING_HEALTH_INTERVAL_MS;
  }
  /** Something changed that the relay may know about: ask it now. */
  resetHealthBootstrapWait() {
    this.healthBootstrapWaitMs = SIGNALING_HEALTH_INTERVAL_MS;
    this.lastBootstrapFingerprint = null;
  }
  startSignalingHealthLoop() {
    if (this.signalingHealthTimer) return;
    this.signalingHealthTimer = setInterval(() => {
      if (this.intentionallyDisconnected || this.recyclingSignalingTransport || this.recoveryProbeTimer) return;
      if (this.client?.relayIdle === true) return;
      if (!this.client?.isRegistered) {
        this.ensureRegistrationRecoveryProbe("health check");
        this.client?.connect?.();
        return;
      }
      if (typeof document !== "undefined" && document.hidden) return;
      if (Date.now() - this.lastBootstrapAtMs < this.healthBootstrapWaitMs) return;
      this.emitter.emit("signaling:log", {
        message: "[signal] health check: awaiting relay acknowledgement"
      });
      this.startRecoveryProbe("health check", true);
      this.client?.requestBootstrap?.(Array.from(this.selfAliases));
    }, SIGNALING_HEALTH_INTERVAL_MS);
  }
  scheduleInitialSignalingHealthCheck() {
    if (this.initialSignalingHealthTimer) clearTimeout(this.initialSignalingHealthTimer);
    this.initialSignalingHealthTimer = setTimeout(() => {
      this.initialSignalingHealthTimer = null;
      if (this.intentionallyDisconnected || this.recyclingSignalingTransport || this.recoveryProbeTimer) return;
      if (this.client?.relayIdle === true) return;
      if (!this.client?.isRegistered) {
        this.ensureRegistrationRecoveryProbe("initial health check");
        this.client?.connect?.();
        return;
      }
      if (typeof document !== "undefined" && document.hidden) return;
      if (this.connectedPeers.size > 0) return;
      this.emitter.emit("signaling:log", {
        message: "[signal] initial health check: awaiting relay acknowledgement"
      });
      this.startRecoveryProbe("initial health check", true);
      this.client?.requestBootstrap?.(Array.from(this.selfAliases));
    }, INITIAL_SIGNALING_HEALTH_DELAY_MS);
  }
  stopSignalingHealthLoop() {
    if (this.initialSignalingHealthTimer) clearTimeout(this.initialSignalingHealthTimer);
    this.initialSignalingHealthTimer = null;
    if (this.signalingHealthTimer) clearInterval(this.signalingHealthTimer);
    this.signalingHealthTimer = null;
  }
  recycleStaleSignalingTransport(reason) {
    if (this.intentionallyDisconnected || this.signalingPaused || this.recyclingSignalingTransport || !this.client) return;
    if (this.client.signalingOpening === true) {
      this.emitter.emit("signaling:log", { message: `[signal] ${reason}: relay connection still opening; waiting for it` });
      return;
    }
    this.recyclingSignalingTransport = true;
    this.signalingConnected = false;
    this.clearRecoveryProbeTimer();
    this.clearDisconnectGraceTimers();
    this.resetHealthBootstrapWait();
    if (this.signalUrls.length > 1 && this.connectedPeers.size === 0) {
      const previousSignalUrl = this.activeSignalUrl;
      const staleClient = this.client;
      this.clientGeneration += 1;
      this.client = null;
      this.activeSignalIndex = (this.activeSignalIndex + 1) % this.signalUrls.length;
      this.recyclingSignalingTransport = false;
      this.waitingForTransportClose = false;
      try {
        staleClient?.disconnect?.();
      } catch {
      }
      this.emitter.emit("signaling:log", {
        message: `[signal] ${reason}: ${previousSignalUrl} did not acknowledge; trying federated relay ${this.activeSignalUrl}`
      });
      this.emitter.emit("relay:failed", { signalUrl: previousSignalUrl, reason });
      this.connect();
      return;
    }
    if (this.signalUrls.length > 1 && typeof this.client.switchRelay === "function") {
      const previousSignalUrl = this.activeSignalUrl;
      this.activeSignalIndex = (this.activeSignalIndex + 1) % this.signalUrls.length;
      this.waitingForTransportClose = false;
      this.emitter.emit("signaling:log", {
        message: `[signal] ${reason}: ${previousSignalUrl} did not acknowledge; moving to ${this.activeSignalUrl} and keeping peer channels`
      });
      this.emitter.emit("relay:failed", { signalUrl: previousSignalUrl, reason });
      try {
        this.ensureRegistrationRecoveryProbe("relay switch");
        this.client.switchRelay(this.activeSignalUrl, reason);
      } catch (error) {
        this.emitter.emit("error", error);
      }
      this.recyclingSignalingTransport = false;
      return;
    }
    if (typeof this.client.reconnectSignaling === "function") {
      this.waitingForTransportClose = false;
      this.emitter.emit("signaling:log", {
        message: `[signal] ${reason}: relay did not acknowledge; reconnecting signaling without closing peer channels`
      });
      try {
        this.ensureRegistrationRecoveryProbe("transport reconnect");
        this.client.reconnectSignaling(reason);
        this.recyclingSignalingTransport = false;
      } catch (error) {
        this.recyclingSignalingTransport = false;
        this.clearRecoveryProbeTimer();
        this.emitter.emit("error", error);
      }
      return;
    }
    if (this.connectedPeers.size > 0) {
      this.recyclingSignalingTransport = false;
      this.emitter.emit("signaling:log", {
        message: `[signal] ${reason}: relay acknowledgement missing; preserving healthy peer channels and refreshing discovery`
      });
      this.nudgeSignaling(true);
      return;
    }
    this.waitingForTransportClose = true;
    this.emitter.emit("signaling:log", {
      message: `[signal] ${reason}: relay did not acknowledge; recycling stale transport in the same FreeRTC client`
    });
    try {
      this.client.disconnect?.();
    } catch {
      this.resumeSameClientTransport();
      return;
    }
    this.resumeSameClientTransport();
  }
  resumeSameClientTransport() {
    if (!this.recyclingSignalingTransport || !this.waitingForTransportClose || this.intentionallyDisconnected) return;
    this.waitingForTransportClose = false;
    this.recyclingSignalingTransport = false;
    this.emitter.emit("signaling:log", {
      message: "[signal] reconnecting stale transport with existing FreeRTC client"
    });
    try {
      this.ensureRegistrationRecoveryProbe("transport reconnect");
      this.client?.connect?.();
    } catch (error) {
      this.clearRecoveryProbeTimer();
      this.emitter.emit("error", error);
    }
  }
  flushPendingTransportRestoreFailures() {
    if (!this.recyclingSignalingTransport && this.pendingTransportRestorePeerIds.size === 0) return;
    this.recyclingSignalingTransport = false;
    this.waitingForTransportClose = false;
    for (const peerId of Array.from(this.pendingTransportRestorePeerIds)) {
      this.pendingTransportRestorePeerIds.delete(peerId);
      if (!this.connectedPeers.delete(peerId)) continue;
      this.emitter.emit("rtc:disconnected", { peerId, reason: "signaling-transport-restore-failed" });
    }
  }
  attachLifecycleListeners() {
    if (this.lifecycleListenersAttached) return;
    this.lifecycleListenersAttached = true;
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", this.handleVisibilityChange);
      document.addEventListener("resume", this.handleVisibilityChange);
    }
    if (typeof window !== "undefined") {
      window.addEventListener("focus", this.handleWindowFocus);
      window.addEventListener("online", this.handleWindowOnline);
      window.addEventListener("pageshow", this.handlePageShow);
    }
  }
  detachLifecycleListeners() {
    if (!this.lifecycleListenersAttached) return;
    this.lifecycleListenersAttached = false;
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this.handleVisibilityChange);
      document.removeEventListener("resume", this.handleVisibilityChange);
    }
    if (typeof window !== "undefined") {
      window.removeEventListener("focus", this.handleWindowFocus);
      window.removeEventListener("online", this.handleWindowOnline);
      window.removeEventListener("pageshow", this.handlePageShow);
    }
  }
};
var freertc_client_adapter_default = FreeRTCClientAdapter;

// src/sha1.ts
var rotateLeft = (value, bits) => (value << bits | value >>> 32 - bits) >>> 0;
function sha1Hex(value) {
  const bytes = new TextEncoder().encode(String(value ?? ""));
  const bitLength = bytes.length * 8;
  const paddedLength = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLength);
  padded.set(bytes);
  padded[bytes.length] = 128;
  const paddedView = new DataView(padded.buffer);
  paddedView.setUint32(paddedLength - 8, Math.floor(bitLength / 4294967296), false);
  paddedView.setUint32(paddedLength - 4, bitLength >>> 0, false);
  let h0 = 1732584193;
  let h1 = 4023233417;
  let h2 = 2562383102;
  let h3 = 271733878;
  let h4 = 3285377520;
  const words = new Uint32Array(80);
  for (let offset = 0; offset < paddedLength; offset += 64) {
    for (let index = 0; index < 16; index += 1) {
      words[index] = paddedView.getUint32(offset + index * 4, false);
    }
    for (let index = 16; index < 80; index += 1) {
      words[index] = rotateLeft(
        words[index - 3] ^ words[index - 8] ^ words[index - 14] ^ words[index - 16],
        1
      );
    }
    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    for (let index = 0; index < 80; index += 1) {
      let f;
      let k;
      if (index < 20) {
        f = b & c | ~b & d;
        k = 1518500249;
      } else if (index < 40) {
        f = b ^ c ^ d;
        k = 1859775393;
      } else if (index < 60) {
        f = b & c | b & d | c & d;
        k = 2400959708;
      } else {
        f = b ^ c ^ d;
        k = 3395469782;
      }
      const next = rotateLeft(a, 5) + f + e + k + words[index] >>> 0;
      e = d;
      d = c;
      c = rotateLeft(b, 30);
      b = a;
      a = next;
    }
    h0 = h0 + a >>> 0;
    h1 = h1 + b >>> 0;
    h2 = h2 + c >>> 0;
    h3 = h3 + d >>> 0;
    h4 = h4 + e >>> 0;
  }
  return [h0, h1, h2, h3, h4].map((word) => word.toString(16).padStart(8, "0")).join("");
}

// src/peer-sign.ts
var import_p256 = require("@noble/curves/p256");
var import_sha2 = require("@noble/hashes/sha2");
var import_utils = require("@noble/hashes/utils");
var encoder = new TextEncoder();
function b64UrlToBytes(text) {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new Error("not base64url");
  const b642 = text.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4);
  return Uint8Array.from(atob(b642), (c) => c.charCodeAt(0));
}
function bytesToB64Url(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 32768) bin += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function publicKeyBytes(publicKey) {
  const [x, y] = publicKey.split(".");
  if (!x || !y) throw new Error("not a public key");
  const xb = b64UrlToBytes(x);
  const yb = b64UrlToBytes(y);
  if (xb.length !== 32 || yb.length !== 32) throw new Error("not a P-256 public key");
  const out = new Uint8Array(65);
  out[0] = 4;
  out.set(xb, 1);
  out.set(yb, 33);
  return out;
}
function signAsPeer(text, privateKey) {
  const hash = (0, import_sha2.sha256)(encoder.encode(text));
  return bytesToB64Url(import_p256.p256.sign(hash, b64UrlToBytes(privateKey), { lowS: true }).toCompactRawBytes());
}
var verified = /* @__PURE__ */ new Map();
var VERIFIED_MAX = 2e4;
function verifyAsPeer(text, signature, publicKey) {
  try {
    const sig = b64UrlToBytes(signature);
    if (sig.length !== 64) return false;
    const hash = (0, import_sha2.sha256)(encoder.encode(text));
    const key = `${publicKey}
${signature}
${(0, import_utils.bytesToHex)(hash)}`;
    const known = verified.get(key);
    if (known !== void 0) return known;
    const ok = import_p256.p256.verify(sig, hash, publicKeyBytes(publicKey), { lowS: true, format: "compact" });
    if (verified.size >= VERIFIED_MAX) verified.clear();
    verified.set(key, ok);
    return ok;
  } catch {
    return false;
  }
}
var idByKey = /* @__PURE__ */ new Map();
function peerIdOfKey(publicKey) {
  let id = idByKey.get(publicKey);
  if (!id) {
    id = (0, import_utils.bytesToHex)((0, import_sha2.sha256)(encoder.encode(JSON.stringify(["freertc-peer", 1, publicKey]))));
    if (idByKey.size > 1e4) idByKey.clear();
    idByKey.set(publicKey, id);
  }
  return id;
}
function signedByPeer(peerId, text, signature, publicKey) {
  if (typeof signature !== "string" || typeof publicKey !== "string") return false;
  try {
    if (peerIdOfKey(publicKey) !== String(peerId).toLowerCase()) return false;
  } catch {
    return false;
  }
  return verifyAsPeer(text, signature, publicKey);
}

// src/gossip.ts
var LARGE_DIRECT_CHARS = 16 * 1024;
var LARGE_DIRECT_PATHS = { known: 2, unknown: 5 };
var RELIABLE_REPAIR_TYPE = "pp-gossip-repair-v1";
var GOSSIP_AGGREGATE_PROTOCOL = "gossip-echo/1";
var CECR_ID_WIDTH_BITS = 256;
var CECR_ID_HEX_LENGTH = CECR_ID_WIDTH_BITS / 4;
var CECR_ID_MAX = (1n << BigInt(CECR_ID_WIDTH_BITS)) - 1n;
var CECR_WEIGHT_DENOMINATOR = 1e6;
var MAX_RECEIPT_DELTAS_PER_SYNC = 32;
var MAX_DELIVERY_PEERS = 4096;
var MAX_REPAIR_ATTEMPTS_PER_TARGET = 3;
var DEFAULT_ANTI_ENTROPY_SUMMARY_SIZE = 256;
var DEFAULT_ANTI_ENTROPY_REQUEST_SIZE = 64;
var MAX_ROUTE_TRACE_PEERS = 32;
var ROUTE_ACK_BATCH_MS = 150;
var ROUTE_ACK_MAX_PEERS = 128;
var _GossipProtocol = class _GossipProtocol {
  constructor(mesh, options = {}) {
    this.messageLog = /* @__PURE__ */ new Map();
    this.maxTrackedMessages = 12e3;
    this.maxTrackedDirectIds = 12e3;
    // Retained copies exist so a late peer can be repaired. A count bound alone
    // let a node that publishes large records every few seconds hold hundreds
    // of megabytes of payload copies inside the retention window. Retention is
    // bounded in bytes, and a payload past the per-message bound is not
    // retained at all: the storage layer repairs records itself.
    this.maxRetainedBytes = 24 * 1024 * 1024;
    this.maxRetainedMessageBytes = 256 * 1024;
    this.retainedBytes = 0;
    this.trackingRetentionMs = 10 * 6e4;
    this.cecrViewChangedAtMs = Date.now();
    this.cecrCurrentExtrema = null;
    this.cecrRemoteStates = /* @__PURE__ */ new Map();
    this.cecrSyncTimer = null;
    this.trackingCleanupTimer = null;
    this.seenDirectIds = /* @__PURE__ */ new Map();
    this.learnedRoutes = /* @__PURE__ */ new Map();
    // Per broadcast: the neighbour it first arrived from (where route acks go)
    // and the acks waiting to be sent there in one frame.
    this.routeAckParents = /* @__PURE__ */ new Map();
    this.pendingRouteAcks = /* @__PURE__ */ new Map();
    this.deliveryStates = /* @__PURE__ */ new Map();
    this.aggregateStates = /* @__PURE__ */ new Map();
    this.retainedMessages = /* @__PURE__ */ new Map();
    this.dirtyDeliveryReceiptIds = /* @__PURE__ */ new Set();
    this.gossipFanoutCursor = 0;
    this.cecrFanoutCursor = 0;
    this.antiEntropyFanoutCursor = 0;
    this.initialSpreadRepairQueued = false;
    this.destroyed = false;
    this.callbacks = {};
    this.peers = /* @__PURE__ */ new Map();
    /** Messages refused because the peer they name did not sign them. */
    this.forgedMessages = 0;
    /** Peers that have signed: from then on nothing unsigned is taken "from" them. */
    this.signers = /* @__PURE__ */ new Set();
    this.lastSummaryByPeer = /* @__PURE__ */ new Map();
    this.initialSpreadRepairAtMs = 0;
    this.mesh = mesh;
    this.maxHops = options.maxHops ?? 5;
    this.maxDirectHops = options.maxDirectHops ?? CECR_ID_WIDTH_BITS;
    this.cecrCoordinateWeight = Math.max(0, Math.min(1, options.cecrCoordinateWeight ?? 0.35));
    this.cecrExtremaMaxAgeMs = Math.max(1e3, options.cecrExtremaMaxAgeMs ?? 2e4);
    this.cecrRequireConsensus = options.cecrRequireConsensus ?? true;
    this.cecrConvergenceRounds = Math.max(1, Math.floor(options.cecrConvergenceRounds ?? 3));
    this.deliveryTimeoutMs = Math.max(2e3, options.deliveryTimeoutMs ?? 3e4);
    this.deliveryRepairIntervalMs = Math.max(1e3, options.deliveryRepairIntervalMs ?? 5e3);
    this.learnRoutes = options.learnRoutes ?? true;
    this.learnedRouteMaxAgeMs = Math.max(1e3, options.learnedRouteMaxAgeMs ?? 3e4);
    this.antiEntropySummarySize = Math.max(
      1,
      Math.min(this.maxTrackedMessages, Math.floor(options.antiEntropySummarySize ?? DEFAULT_ANTI_ENTROPY_SUMMARY_SIZE))
    );
    this.antiEntropyRequestSize = Math.max(
      1,
      Math.min(this.antiEntropySummarySize, Math.floor(options.antiEntropyRequestSize ?? DEFAULT_ANTI_ENTROPY_REQUEST_SIZE))
    );
    this.setupMeshListeners();
    this.startCecrSyncLoop();
    this.startTrackingCleanupLoop();
  }
  setupMeshListeners() {
    this.mesh.on("peer:data", ({ peerId, data }) => {
      const parsed = this.tryParseGossipMessage(data);
      if (!parsed) return;
      if (parsed.type === "direct") {
        this.handleIncomingDirect(parsed, peerId);
      } else if (parsed.type === "cecr-state") {
        this.handleIncomingCecrState(parsed, peerId);
      } else if (parsed.type === "cecr-dr") {
        this.handleIncomingCecrDeliveryState(parsed, peerId);
      } else if (parsed.type === "gossip-echo") {
        this.handleIncomingAggregate(parsed, peerId);
      } else if (parsed.type === "gossip-ae") {
        this.handleGossipAntiEntropy(parsed, peerId);
      } else if (parsed.type === "route-ack") {
        this.handleIncomingRouteAck(parsed, peerId);
      } else {
        this.handleIncomingMessage(parsed, peerId);
      }
    });
    this.mesh.on("peer:connected", (peerId) => {
      this.peers.set(peerId, { connected: true, timestamp: Date.now() });
      for (const messageId of this.deliveryStates.keys()) {
        this.dirtyDeliveryReceiptIds.add(messageId);
      }
      this.publishCecrState(peerId);
      this.publishGossipAntiEntropy(peerId);
      this.emit("peerConnected", { peerId });
    });
    this.mesh.on("peer:disconnected", (peerId) => {
      this.peers.delete(peerId);
      this.cecrRemoteStates.delete(peerId);
      this.lastSummaryByPeer.delete(peerId);
      this.forgetRoutesVia(peerId);
      this.publishCecrState();
      this.emit("peerDisconnected", { peerId });
    });
  }
  startCecrSyncLoop() {
    if (this.cecrSyncTimer) return;
    this.cecrSyncTimer = setInterval(() => {
      this.maintainTrackedDeliveries();
      this.maintainAggregateDeliveries();
      this.publishCecrState();
      this.publishGossipAntiEntropy();
    }, 2e3);
  }
  startTrackingCleanupLoop() {
    if (this.trackingCleanupTimer) return;
    this.trackingCleanupTimer = setInterval(() => {
      this.maintainTrackedDeliveries();
      this.maintainAggregateDeliveries();
      this.pruneTracking();
    }, 3e4);
  }
  /**
   * Broadcast an application payload using gossip-style re-propagation.
   */
  // ─── Who sent it ──────────────────────────────────────────────────
  // A message names its sender (gossip) or origin (direct); a peer that has an identity signs what it
  // originates and takes such a message only when the peer it names signed it. Hops, paths and delivery
  // bits change on the way and are not signed; everything the sender wrote is.
  ownIdentity() {
    const identity = this.mesh.getPeerIdentity?.() ?? null;
    return identity && identity.peerId === this.mesh.getClientId() ? identity : null;
  }
  static gossipText(m) {
    return JSON.stringify(["pp-gossip", 1, m.id, m.timestamp, m.sender, m.maxHops, m.data ?? null, m.metadata ?? {}]);
  }
  static directText(m) {
    return JSON.stringify(["pp-direct", 1, m.id, m.from, m.to, m.timestamp, m.maxHops, m.originConfigId ?? null, m.originViewId ?? null, m.data ?? null]);
  }
  getForgedMessageCount() {
    return this.forgedMessages;
  }
  /**
   * Whether this peer should take a message said to be from `sender`, signed as given. In transition an
   * unsigned one (an older peer's) is taken unless its sender has signed before; a bad signature never is.
   */
  signatureHolds(sender, text, sig, key) {
    if (!this.ownIdentity()) return true;
    if (sig === void 0 && key === void 0 && sender && this.mesh.getIdentityMode?.() !== "required" && !this.signers.has(sender)) return true;
    if (sender && signedByPeer(sender, text, sig, key)) {
      if (this.signers.size > 1e4) this.signers.clear();
      this.signers.add(sender);
      return true;
    }
    this.forgedMessages += 1;
    return false;
  }
  broadcast(data, metadata = {}, options = {}) {
    const sender = this.mesh.getClientId();
    const connected = this.mesh.getConnectedPeers();
    const global = this.mesh.getGlobalPeers?.() ?? connected;
    const networkSize = Math.max(connected.length, global.length, 1);
    const canonicalPeers = this.canonicalPeerSet();
    const timestamp = Date.now();
    const spreadDeadlineAt = timestamp + Math.max(2e3, options.deliveryTimeoutMs ?? this.deliveryTimeoutMs);
    const messageId = this.generateMessageId(sender);
    let delivery;
    let deliveryPeers = null;
    if (options.trackDelivery && sender) {
      deliveryPeers = canonicalPeers;
      const senderIndex = deliveryPeers.indexOf(sender);
      const bits = this.createDeliveryBits(deliveryPeers.length);
      if (senderIndex >= 0) this.setDeliveryBit(bits, senderIndex);
      delivery = {
        setHash: this.canonicalSetHash(deliveryPeers),
        size: deliveryPeers.length,
        bits: this.deliveryBitsToHex(bits),
        deadlineAt: spreadDeadlineAt
      };
    }
    const aggregate = options.aggregateDelivery && sender ? {
      protocol: GOSSIP_AGGREGATE_PROTOCOL,
      deadlineAt: spreadDeadlineAt
    } : void 0;
    const message = {
      id: messageId,
      timestamp,
      hops: 0,
      // Ensure messages can cross long sparse paths (e.g. saturation/rebalance chains).
      maxHops: Math.max(this.maxHops, networkSize * 2),
      sender,
      data,
      metadata,
      type: "gossip",
      ...sender ? { path: [this.compactRoutePeerId(sender)] } : {},
      spread: {
        protocol: "gossip-spread/1",
        setHash: this.canonicalSetHash(canonicalPeers),
        size: canonicalPeers.length,
        deadlineAt: spreadDeadlineAt
      },
      ...delivery ? { delivery } : {},
      ...aggregate ? { aggregate } : {}
    };
    const identity = this.ownIdentity();
    if (identity && sender) {
      message.senderKey = identity.publicKey;
      message.sig = signAsPeer(_GossipProtocol.gossipText(message), identity.privateKey);
    }
    this.messageLog.set(message.id, {
      timestamp: message.timestamp,
      sender: message.sender,
      hops: 0
    });
    this.retainGossipMessage(message);
    if (this.messageLog.size > this.maxTrackedMessages) {
      this.pruneTracking(message.timestamp);
    }
    if (delivery && deliveryPeers) {
      this.registerTrackedDelivery(message, deliveryPeers, true);
    }
    if (aggregate && sender) {
      this.registerAggregateDelivery(message, null);
    }
    this.propagate(message);
    this.emit("messageReceived", { message, local: true, receivedAt: message.timestamp });
    return message.id;
  }
  /**
   * Broadcast with delivery tracking enabled for the known-peer snapshot.
   */
  broadcastReliable(data, metadata = {}, options = {}) {
    return this.broadcast(data, metadata, { ...options, trackDelivery: true });
  }
  /**
   * Return the sender-visible delivery state for a tracked gossip message.
   */
  getDeliveryStatus(messageId) {
    const state = this.deliveryStates.get(messageId);
    if (!state) return null;
    return this.deliveryStatusForState(state);
  }
  /**
   * Propagate to the CECR v1 fan-out budget. Selection rotates over the
   * sorted neighbor set so every eligible connection is chosen fairly.
   */
  propagate(message, exceptPeerId) {
    if (Date.now() > this.initialSpreadDeadlineAt(message)) return [];
    const excluded = /* @__PURE__ */ new Set();
    if (message.sender) excluded.add(message.sender);
    if (exceptPeerId) excluded.add(exceptPeerId);
    const connectedPeers = this.selectFanoutPeers(excluded, "gossip");
    const deliveryState = this.deliveryStates.get(message.id);
    const aggregateState = message.aggregate ? this.aggregateStates.get(message.id) : null;
    if (aggregateState) {
      for (const peerId of connectedPeers) {
        if (!aggregateState.children.has(peerId)) {
          aggregateState.children.set(peerId, {
            confirmedTotal: 0,
            maxHops: message.hops,
            settled: false
          });
        }
      }
      this.refreshAggregateState(aggregateState);
    }
    const sentPeers = [];
    const now3 = Date.now();
    const heldMs = Math.max(0, now3 - (this.messageLog.get(message.id)?.timestamp ?? now3));
    const transitSoFar = Number.isFinite(message.transitMs) ? Number(message.transitMs) : 0;
    for (const peerId of connectedPeers) {
      const rtt = this.mesh.getLinkRttMs?.(peerId) ?? null;
      const forwarded = {
        ...message,
        transitMs: Math.round(transitSoFar + heldMs + (rtt && rtt > 0 ? rtt / 2 : 0)),
        hops: message.hops + 1,
        path: this.extendRoutePath(message.path, peerId),
        sentAt: [...Array.isArray(message.sentAt) ? message.sentAt.filter((t) => typeof t === "number").slice(-(MAX_ROUTE_TRACE_PEERS - 1)) : [], Date.now()],
        ...deliveryState ? { delivery: this.deliveryEnvelopeForState(deliveryState) } : {}
      };
      try {
        this.mesh.send(peerId, JSON.stringify(forwarded));
        sentPeers.push(peerId);
      } catch {
        if (aggregateState) {
          aggregateState.children.set(peerId, {
            confirmedTotal: 0,
            maxHops: message.hops,
            settled: true
          });
          this.refreshAggregateState(aggregateState);
        }
      }
    }
    if (aggregateState) this.publishAggregateState(aggregateState);
    return sentPeers;
  }
  /**
   * Handle an incoming message from the mesh.
   */
  handleIncomingMessage(message, fromPeerId) {
    const receivedAt = Date.now();
    if (receivedAt > this.initialSpreadDeadlineAt(message)) {
      if (!this.messageLog.has(message.id)) {
        this.messageLog.set(message.id, { timestamp: receivedAt, sender: message.sender, hops: message.hops });
        if (this.messageLog.size > this.maxTrackedMessages) this.pruneTracking();
      }
      return;
    }
    const alreadySeen = this.messageLog.has(message.id);
    if (!alreadySeen && !this.signatureHolds(message.sender, _GossipProtocol.gossipText(message), message.sig, message.senderKey)) return;
    this.retainGossipMessage(message);
    if (message.delivery) {
      this.registerTrackedDelivery(message, null, true);
    }
    if (message.aggregate) {
      const aggregateState = this.aggregateStates.get(message.id);
      if (alreadySeen) {
        if (aggregateState?.parentPeerId === fromPeerId) {
          this.publishAggregateState(aggregateState, true);
        } else {
          this.sendAggregateResponse(message, fromPeerId, 0, message.hops, true);
        }
      } else {
        this.registerAggregateDelivery(message, fromPeerId);
      }
    }
    if (message.sender) this.learnRoute(message.sender, fromPeerId, message.hops, receivedAt);
    if (alreadySeen) return;
    this.messageLog.set(message.id, {
      timestamp: receivedAt,
      sender: message.sender,
      hops: message.hops
    });
    const self = this.mesh.getClientId();
    if (this.learnRoutes && self && message.sender && message.sender !== self) {
      this.routeAckParents.set(message.id, { parent: fromPeerId, at: receivedAt, forwarded: /* @__PURE__ */ new Set() });
      this.queueRouteAck(message.id, fromPeerId, this.compactRoutePeerId(self), 1);
    }
    if (this.messageLog.size > this.maxTrackedMessages) {
      this.pruneTracking();
    }
    if (message.hops < message.maxHops) {
      this.propagate(message, fromPeerId);
    }
    this.emit("messageReceived", { message, local: false, fromPeer: fromPeerId, receivedAt });
  }
  // ─── Epidemic anti-entropy ────────────────────────────────────────
  retainGossipMessage(message, retainedAt = Date.now()) {
    if (this.retainedMessages.has(message.id)) return;
    try {
      const serialized = JSON.stringify(message);
      if (serialized.length > this.maxRetainedMessageBytes) return;
      const snapshot = JSON.parse(serialized);
      const peers = this.canonicalPeerSet();
      this.retainedMessages.set(message.id, {
        message: snapshot,
        retainedAt,
        viewId: this.canonicalSetHash(peers),
        viewSize: peers.length,
        bytes: serialized.length
      });
      this.retainedBytes += serialized.length;
      this.scheduleInitialSpreadRepair(retainedAt);
    } catch {
      return;
    }
    while (this.retainedMessages.size > this.maxTrackedMessages || this.retainedBytes > this.maxRetainedBytes) {
      const oldest = this.retainedMessages.keys().next().value;
      if (!oldest) break;
      this.dropRetained(oldest);
    }
  }
  dropRetained(messageId) {
    const retained = this.retainedMessages.get(messageId);
    if (!retained) return;
    this.retainedMessages.delete(messageId);
    this.retainedBytes = Math.max(0, this.retainedBytes - (retained.bytes ?? 0));
  }
  /** Bytes of message copies currently held for repair. */
  getRetainedBytes() {
    return this.retainedBytes;
  }
  extendRoutePath(path, ...peerIds) {
    const normalized = Array.isArray(path) ? path.filter((peerId) => typeof peerId === "string" && peerId.length > 0 && peerId.length <= 512).map((peerId) => this.compactRoutePeerId(peerId)).slice(-MAX_ROUTE_TRACE_PEERS) : [];
    for (const peerId of peerIds) {
      const compactPeerId = this.compactRoutePeerId(peerId);
      if (!compactPeerId || normalized[normalized.length - 1] === compactPeerId) continue;
      normalized.push(compactPeerId);
    }
    if (normalized.length <= MAX_ROUTE_TRACE_PEERS) return normalized;
    return [normalized[0], ...normalized.slice(-(MAX_ROUTE_TRACE_PEERS - 1))];
  }
  compactRoutePeerId(peerId) {
    const value = String(peerId ?? "").trim();
    return /^[0-9a-f]{40}$/i.test(value) ? value.toLowerCase() : sha1Hex(value);
  }
  scheduleInitialSpreadRepair(_startedAt = Date.now()) {
    if (this.initialSpreadRepairQueued || this.destroyed) return;
    this.initialSpreadRepairQueued = true;
    const elapsed = Date.now() - this.initialSpreadRepairAtMs;
    const run = () => {
      this.initialSpreadRepairQueued = false;
      if (this.destroyed) return;
      this.initialSpreadRepairAtMs = Date.now();
      this.publishGossipAntiEntropy();
      this.maintainTrackedDeliveries();
    };
    if (elapsed >= _GossipProtocol.INITIAL_SPREAD_REPAIR_MIN_INTERVAL_MS) {
      queueMicrotask(run);
    } else {
      const timer = setTimeout(run, _GossipProtocol.INITIAL_SPREAD_REPAIR_MIN_INTERVAL_MS - elapsed);
      timer.unref?.();
    }
  }
  validSpreadEnvelope(message) {
    const spread = message.spread;
    if (!spread || spread.protocol !== "gossip-spread/1" || typeof spread.setHash !== "string" || !/^[0-9a-f]{16}$/i.test(spread.setHash) || !Number.isInteger(spread.size) || spread.size < 1 || spread.size > MAX_DELIVERY_PEERS || !Number.isFinite(spread.deadlineAt) || spread.deadlineAt <= message.timestamp) return null;
    return spread;
  }
  initialSpreadDeadlineAt(message) {
    const spread = this.validSpreadEnvelope(message);
    if (spread) return spread.deadlineAt;
    const envelopeDeadlines = [message.delivery?.deadlineAt, message.aggregate?.deadlineAt].map((value) => Number(value)).filter((value) => Number.isFinite(value) && value > message.timestamp);
    if (envelopeDeadlines.length > 0) return Math.min(...envelopeDeadlines);
    return Number(message.timestamp) + this.deliveryTimeoutMs;
  }
  canContinueInitialSpread(message, targetPeerId, now3 = Date.now(), view) {
    if (now3 > this.initialSpreadDeadlineAt(message)) return false;
    const spread = this.validSpreadEnvelope(message);
    if (!spread) return targetPeerId == null;
    if (!targetPeerId) return true;
    const retained = this.retainedMessages.get(message.id);
    if (!retained) return false;
    const peers = view?.peers ?? this.canonicalPeerSet();
    if (peers.length !== retained.viewSize) return false;
    const hash = view?.hash ?? this.canonicalSetHash(peers);
    if (hash !== retained.viewId) return false;
    return peers.includes(targetPeerId);
  }
  initialSpreadComplete(message) {
    const spread = this.validSpreadEnvelope(message);
    if (!spread) return false;
    const deliveryState = this.deliveryStates.get(message.id);
    if (deliveryState && this.deliveryStatusForState(deliveryState).complete) return true;
    const aggregateState = this.aggregateStates.get(message.id);
    const retained = this.retainedMessages.get(message.id);
    const expectedSize = Math.max(
      spread.size,
      retained?.viewSize ?? 0,
      this.cecrNetworkSizeEstimate().size
    );
    return !!aggregateState && aggregateState.settled && aggregateState.confirmedTotal >= expectedSize;
  }
  recentRetainedMessageIds(targetPeerId, now3 = Date.now()) {
    const minRetainedAt = now3 - this.trackingRetentionMs;
    const peers = this.canonicalPeerSet();
    const view = { peers, hash: this.canonicalSetHash(peers) };
    const messageIds = [];
    for (const [messageId, retained] of this.retainedMessages) {
      if (retained.retainedAt < minRetainedAt) continue;
      if (retained.viewSize !== peers.length) continue;
      if (now3 > this.initialSpreadDeadlineAt(retained.message)) continue;
      if (this.initialSpreadComplete(retained.message)) continue;
      if (!this.canContinueInitialSpread(retained.message, targetPeerId, now3, view)) continue;
      messageIds.push(messageId);
    }
    return messageIds.slice(-this.antiEntropySummarySize);
  }
  publishGossipAntiEntropy(targetPeerId) {
    const self = this.mesh.getClientId();
    if (!self) return;
    const connected = new Set(this.mesh.getConnectedPeers());
    const targets = targetPeerId && connected.has(targetPeerId) ? [targetPeerId] : this.selectFanoutPeers(/* @__PURE__ */ new Set(), "anti-entropy");
    if (targets.length === 0) return;
    const now3 = Date.now();
    for (const peerId of targets) {
      const retainedIds = this.recentRetainedMessageIds(peerId, now3);
      if (retainedIds.length === 0) {
        this.lastSummaryByPeer.delete(peerId);
        continue;
      }
      const last = this.lastSummaryByPeer.get(peerId);
      const full = !last || targetPeerId != null || now3 - last.fullAt >= _GossipProtocol.ANTI_ENTROPY_RESEND_MS;
      const messageIds = full ? retainedIds : retainedIds.filter((messageId) => !last.told.has(messageId));
      if (messageIds.length === 0) continue;
      if (full) {
        this.lastSummaryByPeer.set(peerId, { told: new Set(retainedIds), fullAt: now3 });
      } else {
        for (const messageId of messageIds) last.told.add(messageId);
      }
      const message = {
        id: this.generateMessageId(self),
        type: "gossip-ae",
        protocol: "gossip-ae/1",
        from: self,
        timestamp: Date.now(),
        mode: "summary",
        messageIds
      };
      try {
        this.mesh.send(peerId, JSON.stringify(message));
      } catch {
      }
    }
  }
  handleGossipAntiEntropy(message, fromPeerId) {
    if (message.from !== fromPeerId || message.protocol !== "gossip-ae/1" || message.mode !== "summary" && message.mode !== "request" || !Array.isArray(message.messageIds)) return;
    const limit = message.mode === "summary" ? this.antiEntropySummarySize : this.antiEntropyRequestSize;
    const messageIds = Array.from(new Set(
      message.messageIds.filter((messageId) => typeof messageId === "string" && messageId.length <= 512).slice(0, limit)
    ));
    if (message.mode === "summary") {
      const missing = messageIds.filter((messageId) => !this.retainedMessages.has(messageId) && !this.messageLog.has(messageId)).slice(0, this.antiEntropyRequestSize);
      if (missing.length === 0) return;
      const request = {
        id: this.generateMessageId(this.mesh.getClientId()),
        type: "gossip-ae",
        protocol: "gossip-ae/1",
        from: this.mesh.getClientId() ?? "",
        timestamp: Date.now(),
        mode: "request",
        messageIds: missing
      };
      if (!request.from) return;
      try {
        this.mesh.send(fromPeerId, JSON.stringify(request));
      } catch {
      }
      return;
    }
    for (const messageId of messageIds) {
      const retained = this.retainedMessages.get(messageId);
      if (!retained) continue;
      if (this.initialSpreadComplete(retained.message) || !this.canContinueInitialSpread(retained.message, fromPeerId)) continue;
      const replays = retained.replayedTo ?? (retained.replayedTo = /* @__PURE__ */ new Map());
      const replayed = replays.get(fromPeerId) ?? 0;
      if (replayed >= _GossipProtocol.MAX_REPLAYS_PER_PEER) continue;
      replays.set(fromPeerId, replayed + 1);
      const deliveryState = this.deliveryStates.get(messageId);
      const repaired = {
        ...retained.message,
        hops: Math.max(0, Math.floor(Number(retained.message.hops) || 0)) + 1,
        path: this.extendRoutePath(retained.message.path, fromPeerId),
        ...deliveryState ? { delivery: this.deliveryEnvelopeForState(deliveryState) } : {}
      };
      const aggregateState = repaired.aggregate ? this.aggregateStates.get(messageId) : null;
      if (aggregateState && !aggregateState.children.has(fromPeerId)) {
        aggregateState.children.set(fromPeerId, {
          confirmedTotal: 0,
          maxHops: repaired.hops,
          settled: false
        });
        this.refreshAggregateState(aggregateState);
      }
      try {
        this.mesh.send(fromPeerId, JSON.stringify(repaired));
      } catch {
        if (aggregateState) {
          aggregateState.children.set(fromPeerId, {
            confirmedTotal: 0,
            maxHops: repaired.hops,
            settled: true
          });
          this.refreshAggregateState(aggregateState);
          this.publishAggregateState(aggregateState);
        }
      }
    }
  }
  // ─── Reverse aggregate delivery inference ──────────────────────────────
  registerAggregateDelivery(message, parentPeerId) {
    if (!message.aggregate || !message.sender) return null;
    const existing = this.aggregateStates.get(message.id);
    if (existing) return existing;
    if (message.aggregate.protocol !== GOSSIP_AGGREGATE_PROTOCOL || !Number.isFinite(message.aggregate.deadlineAt) || message.aggregate.deadlineAt <= 0) return null;
    const now3 = Date.now();
    const state = {
      messageId: message.id,
      sender: message.sender,
      parentPeerId,
      localHops: Math.max(0, Math.floor(Number(message.hops) || 0)),
      children: /* @__PURE__ */ new Map(),
      confirmedTotal: 1,
      maxHops: Math.max(0, Math.floor(Number(message.hops) || 0)),
      settled: false,
      createdAt: message.timestamp,
      updatedAt: now3,
      deadlineAt: message.aggregate.deadlineAt,
      lastSentSignature: "",
      lastStatusSignature: "",
      settledEmitted: false
    };
    this.aggregateStates.set(message.id, state);
    return state;
  }
  refreshAggregateState(state) {
    let confirmedTotal = 1;
    let maxHops = state.localHops;
    let settled = true;
    for (const child of state.children.values()) {
      confirmedTotal += Math.max(0, Math.floor(child.confirmedTotal));
      maxHops = Math.max(maxHops, Math.max(0, Math.floor(child.maxHops)));
      if (!child.settled) settled = false;
    }
    const changed = confirmedTotal !== state.confirmedTotal || maxHops !== state.maxHops || settled !== state.settled;
    if (!changed) return false;
    state.confirmedTotal = confirmedTotal;
    state.maxHops = maxHops;
    state.settled = settled;
    state.updatedAt = Date.now();
    if (!settled) state.settledEmitted = false;
    return true;
  }
  aggregateStatusForState(state) {
    const confirmedPeerCount = Math.max(0, state.confirmedTotal - 1);
    const knownPeerCount = Math.max(0, this.canonicalPeerSet().length - 1);
    return {
      messageId: state.messageId,
      sender: state.sender,
      confirmedPeerCount,
      inferredAudienceCount: Math.max(knownPeerCount, confirmedPeerCount),
      maxConfirmedHops: state.maxHops,
      settled: state.settled,
      createdAt: state.createdAt,
      updatedAt: state.updatedAt,
      deadlineAt: state.deadlineAt
    };
  }
  /** Return the sender's constant-size reverse aggregate for a broadcast. */
  getAggregateDeliveryStatus(messageId) {
    const state = this.aggregateStates.get(messageId);
    if (!state || state.sender !== this.mesh.getClientId()) return null;
    return this.aggregateStatusForState(state);
  }
  emitAggregateStatus(state) {
    if (state.sender !== this.mesh.getClientId()) return;
    const status = this.aggregateStatusForState(state);
    const signature = [
      status.confirmedPeerCount,
      status.inferredAudienceCount,
      status.maxConfirmedHops,
      status.settled
    ].join(":");
    if (signature === state.lastStatusSignature) return;
    state.lastStatusSignature = signature;
    this.emit("aggregateProgress", status);
    if (status.settled && !state.settledEmitted) {
      state.settledEmitted = true;
      this.emit("aggregateSettled", status);
    }
  }
  sendAggregateResponse(source, toPeerId, confirmedTotal, maxHops, settled) {
    const self = this.mesh.getClientId();
    if (!self || !source.sender || !toPeerId) return false;
    const response = {
      id: this.generateMessageId(self),
      type: "gossip-echo",
      protocol: GOSSIP_AGGREGATE_PROTOCOL,
      messageId: source.id,
      sender: source.sender,
      from: self,
      timestamp: Date.now(),
      confirmedTotal: Math.max(0, Math.floor(confirmedTotal)),
      maxHops: Math.max(0, Math.floor(maxHops)),
      settled
    };
    try {
      this.mesh.send(toPeerId, JSON.stringify(response));
      return true;
    } catch {
      return false;
    }
  }
  publishAggregateState(state, force = false) {
    if (!state.parentPeerId) {
      this.emitAggregateStatus(state);
      return;
    }
    if (!state.settled) return;
    const signature = `${state.confirmedTotal}:${state.maxHops}:${state.settled}`;
    if (!force && signature === state.lastSentSignature) return;
    if (this.sendAggregateResponse(
      { id: state.messageId, sender: state.sender },
      state.parentPeerId,
      state.confirmedTotal,
      state.maxHops,
      state.settled
    )) {
      state.lastSentSignature = signature;
    }
  }
  handleIncomingAggregate(message, fromPeerId) {
    if (message.protocol !== GOSSIP_AGGREGATE_PROTOCOL || message.from !== fromPeerId || !Number.isSafeInteger(message.confirmedTotal) || message.confirmedTotal < 0 || !Number.isSafeInteger(message.maxHops) || message.maxHops < 0) return;
    const state = this.aggregateStates.get(message.messageId);
    if (!state || state.sender !== message.sender) return;
    const child = state.children.get(fromPeerId);
    if (!child) return;
    const next = {
      confirmedTotal: Math.max(child.confirmedTotal, message.confirmedTotal),
      maxHops: Math.max(child.maxHops, message.maxHops),
      settled: message.settled
    };
    if (next.confirmedTotal === child.confirmedTotal && next.maxHops === child.maxHops && next.settled === child.settled) return;
    state.children.set(fromPeerId, next);
    this.refreshAggregateState(state);
    this.publishAggregateState(state);
  }
  maintainAggregateDeliveries(now3 = Date.now()) {
    for (const state of this.aggregateStates.values()) {
      if (now3 >= state.deadlineAt && !state.settled) {
        for (const [peerId, child] of state.children.entries()) {
          if (child.settled) continue;
          state.children.set(peerId, { ...child, settled: true });
        }
        this.refreshAggregateState(state);
      }
      this.publishAggregateState(state);
      if (!state.parentPeerId) this.emitAggregateStatus(state);
    }
  }
  // ─── Tracked delivery receipts ──────────────────────────────────────────
  createDeliveryBits(size) {
    return new Uint8Array(Math.ceil(Math.max(0, size) / 8));
  }
  setDeliveryBit(bits, index) {
    if (index < 0 || index >= bits.length * 8) return false;
    const byteIndex = Math.floor(index / 8);
    const mask = 1 << index % 8;
    const before = bits[byteIndex];
    bits[byteIndex] |= mask;
    return bits[byteIndex] !== before;
  }
  hasDeliveryBit(bits, index) {
    if (index < 0 || index >= bits.length * 8) return false;
    return (bits[Math.floor(index / 8)] & 1 << index % 8) !== 0;
  }
  deliveryBitsToHex(bits) {
    return Array.from(bits, (value) => value.toString(16).padStart(2, "0")).join("");
  }
  deliveryBitsFromHex(hex2, size) {
    const normalized = String(hex2 || "").trim().toLowerCase();
    const byteLength = Math.ceil(size / 8);
    if (!/^[0-9a-f]*$/.test(normalized) || normalized.length !== byteLength * 2) return null;
    const bits = new Uint8Array(byteLength);
    for (let index = 0; index < byteLength; index += 1) {
      bits[index] = Number.parseInt(normalized.slice(index * 2, index * 2 + 2), 16);
    }
    return bits;
  }
  mergeDeliveryBits(target, incoming) {
    if (target.length !== incoming.length) return false;
    let changed = false;
    for (let index = 0; index < target.length; index += 1) {
      const merged = target[index] | incoming[index];
      if (merged !== target[index]) {
        target[index] = merged;
        changed = true;
      }
    }
    return changed;
  }
  deliveryEnvelopeForState(state) {
    return {
      setHash: state.setHash,
      size: state.size,
      bits: this.deliveryBitsToHex(state.bits),
      deadlineAt: state.deadlineAt
    };
  }
  deliveryReceiptForState(state) {
    return {
      messageId: state.messageId,
      sender: state.sender,
      ...this.deliveryEnvelopeForState(state)
    };
  }
  validateDeliveryEnvelope(envelope) {
    if (!envelope || typeof envelope !== "object") return null;
    if (typeof envelope.setHash !== "string" || !/^[0-9a-f]{16}$/i.test(envelope.setHash)) return null;
    if (!Number.isInteger(envelope.size) || envelope.size < 1 || envelope.size > MAX_DELIVERY_PEERS) return null;
    if (!Number.isFinite(envelope.deadlineAt) || envelope.deadlineAt <= 0) return null;
    return this.deliveryBitsFromHex(envelope.bits, envelope.size);
  }
  reconstructDeliveryPeers(state) {
    const peers = this.canonicalPeerSet();
    if (peers.length !== state.size || this.canonicalSetHash(peers) !== state.setHash) return null;
    state.peerIds = peers;
    return peers;
  }
  registerTrackedDelivery(message, knownPeerIds, receivedLocally) {
    if (!message.delivery || !message.sender) return null;
    const incomingBits = this.validateDeliveryEnvelope(message.delivery);
    if (!incomingBits) return null;
    let state = this.deliveryStates.get(message.id);
    let changed = false;
    if (!state) {
      state = {
        messageId: message.id,
        sender: message.sender,
        setHash: message.delivery.setHash,
        size: message.delivery.size,
        bits: incomingBits,
        peerIds: knownPeerIds ? knownPeerIds.slice() : null,
        message,
        createdAt: message.timestamp,
        updatedAt: Date.now(),
        deadlineAt: message.delivery.deadlineAt,
        completedAt: null,
        timedOut: false,
        lastStatusSignature: "",
        repairAttemptsByPeer: /* @__PURE__ */ new Map()
      };
      this.deliveryStates.set(message.id, state);
      changed = true;
    } else {
      if (state.sender !== message.sender || state.setHash !== message.delivery.setHash || state.size !== message.delivery.size || state.deadlineAt !== message.delivery.deadlineAt) {
        return null;
      }
      changed = this.mergeDeliveryBits(state.bits, incomingBits);
      state.message = state.message ?? message;
      if (knownPeerIds) state.peerIds = knownPeerIds.slice();
    }
    const peers = state.peerIds ?? this.reconstructDeliveryPeers(state);
    if (receivedLocally && peers) {
      const self = this.mesh.getClientId();
      const selfIndex = self ? peers.indexOf(self) : -1;
      if (selfIndex >= 0 && this.setDeliveryBit(state.bits, selfIndex)) changed = true;
    }
    if (changed) {
      state.updatedAt = Date.now();
      this.dirtyDeliveryReceiptIds.add(state.messageId);
      this.emitDeliveryStatus(state);
    }
    return state;
  }
  mergeDeliveryReceipt(receipt) {
    if (!receipt || typeof receipt.messageId !== "string" || typeof receipt.sender !== "string") return;
    const incomingBits = this.validateDeliveryEnvelope(receipt);
    if (!incomingBits) return;
    let state = this.deliveryStates.get(receipt.messageId);
    let changed = false;
    if (!state) {
      state = {
        messageId: receipt.messageId,
        sender: receipt.sender,
        setHash: receipt.setHash,
        size: receipt.size,
        bits: incomingBits,
        peerIds: null,
        message: null,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        deadlineAt: receipt.deadlineAt,
        completedAt: null,
        timedOut: false,
        lastStatusSignature: "",
        repairAttemptsByPeer: /* @__PURE__ */ new Map()
      };
      this.deliveryStates.set(receipt.messageId, state);
      changed = true;
    } else {
      if (state.sender !== receipt.sender || state.setHash !== receipt.setHash || state.size !== receipt.size || state.deadlineAt !== receipt.deadlineAt) return;
      changed = this.mergeDeliveryBits(state.bits, incomingBits);
    }
    if (!state.peerIds) this.reconstructDeliveryPeers(state);
    if (changed) {
      state.updatedAt = Date.now();
      this.dirtyDeliveryReceiptIds.add(state.messageId);
      this.emitDeliveryStatus(state);
    }
  }
  deliveryStatusForState(state) {
    const peers = state.peerIds ?? this.reconstructDeliveryPeers(state) ?? [];
    const audiencePeerIds = peers.filter((peerId) => peerId !== state.sender);
    const deliveredPeerIds = audiencePeerIds.filter((peerId) => {
      const index = peers.indexOf(peerId);
      return index >= 0 && this.hasDeliveryBit(state.bits, index);
    });
    const deliveredSet = new Set(deliveredPeerIds);
    const pendingPeerIds = audiencePeerIds.filter((peerId) => !deliveredSet.has(peerId));
    return {
      messageId: state.messageId,
      sender: state.sender,
      membershipHash: state.setHash,
      audiencePeerIds,
      deliveredPeerIds,
      pendingPeerIds,
      audienceCount: audiencePeerIds.length,
      deliveredCount: deliveredPeerIds.length,
      complete: peers.length === state.size && pendingPeerIds.length === 0,
      timedOut: state.timedOut,
      createdAt: state.createdAt,
      updatedAt: state.updatedAt,
      deadlineAt: state.deadlineAt
    };
  }
  emitDeliveryStatus(state) {
    if (state.sender !== this.mesh.getClientId()) return;
    const status = this.deliveryStatusForState(state);
    const signature = `${status.deliveredPeerIds.join("|")}::${status.pendingPeerIds.join("|")}::${status.timedOut}`;
    if (signature !== state.lastStatusSignature) {
      state.lastStatusSignature = signature;
      this.emit("deliveryProgress", status);
    }
    if (status.complete && state.completedAt == null) {
      state.completedAt = Date.now();
      this.emit("deliveryComplete", status);
    }
  }
  selectRepairOwner(state, targetPeerId) {
    const peers = state.peerIds ?? this.reconstructDeliveryPeers(state);
    if (!peers) return null;
    const delivered = peers.filter((_, index) => this.hasDeliveryBit(state.bits, index));
    let owner = null;
    let ownerScore = null;
    for (const candidate of delivered) {
      const score = this.canonicalSetHash([state.messageId, targetPeerId, candidate]);
      if (ownerScore == null || score < ownerScore) {
        owner = candidate;
        ownerScore = score;
      }
    }
    return owner;
  }
  maintainTrackedDeliveries(now3 = Date.now()) {
    const self = this.mesh.getClientId();
    if (!self) return;
    for (const state of this.deliveryStates.values()) {
      const peers = state.peerIds ?? this.reconstructDeliveryPeers(state);
      if (state.message && peers) {
        const selfIndex = peers.indexOf(self);
        if (selfIndex >= 0 && this.setDeliveryBit(state.bits, selfIndex)) {
          state.updatedAt = now3;
          this.dirtyDeliveryReceiptIds.add(state.messageId);
          this.emitDeliveryStatus(state);
        }
      }
      const status = this.deliveryStatusForState(state);
      if (status.complete) continue;
      if (now3 >= state.deadlineAt) {
        if (!state.timedOut) {
          state.timedOut = true;
          state.updatedAt = now3;
          this.emitDeliveryStatus(state);
          if (state.sender === self) this.emit("deliveryTimeout", this.deliveryStatusForState(state));
        }
        continue;
      }
      if (!state.message || !peers) continue;
      for (const targetPeerId of status.pendingPeerIds) {
        if (!this.canContinueInitialSpread(state.message, targetPeerId, now3)) continue;
        if (this.selectRepairOwner(state, targetPeerId) !== self) continue;
        const attempt = state.repairAttemptsByPeer.get(targetPeerId) ?? { attempts: 0, lastAttemptAt: 0 };
        if (attempt.attempts >= MAX_REPAIR_ATTEMPTS_PER_TARGET) continue;
        if (now3 - attempt.lastAttemptAt < this.deliveryRepairIntervalMs) continue;
        const repairMessage = {
          ...state.message,
          delivery: this.deliveryEnvelopeForState(state)
        };
        const repairId = this.sendDirect(targetPeerId, {
          __peerPigeonType: RELIABLE_REPAIR_TYPE,
          message: repairMessage
        });
        if (repairId) {
          state.repairAttemptsByPeer.set(targetPeerId, {
            attempts: attempt.attempts + 1,
            lastAttemptAt: now3
          });
        }
      }
    }
  }
  reliableRepairMessage(data) {
    let candidate = data;
    if (typeof candidate === "string") {
      try {
        candidate = JSON.parse(candidate);
      } catch {
        return null;
      }
    }
    if (!candidate || typeof candidate !== "object") return null;
    const value = candidate;
    if (value.__peerPigeonType !== RELIABLE_REPAIR_TYPE || !value.message || typeof value.message !== "object") {
      return null;
    }
    const message = value.message;
    if (message.type !== "gossip" || typeof message.id !== "string" || !message.delivery) return null;
    return message;
  }
  // ─── Direct / XOR-routed messaging ───────────────────────────────────────
  peerIdToNumeric(peerId) {
    try {
      const hex2 = peerId.replace(/-/g, "").toLowerCase();
      if (hex2.length !== CECR_ID_HEX_LENGTH || !/^[0-9a-f]+$/.test(hex2)) return null;
      return BigInt("0x" + hex2);
    } catch {
      return null;
    }
  }
  canonicalPeerSet() {
    const universe = /* @__PURE__ */ new Set();
    const self = this.mesh.getClientId();
    if (self) universe.add(self);
    for (const peerId of this.mesh.getGlobalPeers?.() ?? []) universe.add(peerId);
    return Array.from(universe).sort();
  }
  canonicalSetHash(peerIds) {
    const input = peerIds.join("\n");
    let hash = 0xcbf29ce484222325n;
    const prime = 0x100000001b3n;
    const mod = 0xFFFFFFFFFFFFFFFFn;
    for (let i = 0; i < input.length; i++) {
      hash ^= BigInt(input.charCodeAt(i));
      hash = hash * prime & mod;
    }
    return hash.toString(16).padStart(16, "0");
  }
  cecrConfigId() {
    const membership = this.mesh.getCecrMembershipConfig?.() ?? {
      leaseMs: 0,
      gossipIntervalMs: 0,
      tombstoneRetentionMs: 0,
      clockSkewMs: 0
    };
    return this.canonicalSetHash([JSON.stringify({
      protocol: "cecr/1",
      idWidthBits: CECR_ID_WIDTH_BITS,
      hashProfile: "fnv1a64-compat",
      signatureProfile: "unsigned-partial",
      coordinateWeightNumerator: Math.round(this.cecrCoordinateWeight * CECR_WEIGHT_DENOMINATOR),
      coordinateWeightDenominator: CECR_WEIGHT_DENOMINATOR,
      maxDirectHops: this.maxDirectHops,
      convergenceRounds: this.cecrConvergenceRounds,
      xorBucketRedundancy: 1,
      membership
    })]);
  }
  cecrFanout(connectedDegree = this.mesh.getConnectedPeers().length) {
    const liveN = Math.max(1, this.canonicalPeerSet().length, Math.max(0, connectedDegree) + 1);
    return Math.min(Math.max(0, connectedDegree), Math.ceil(Math.log2(liveN)));
  }
  selectFanoutPeers(excluded, channel) {
    const connected = Array.from(new Set(this.mesh.getConnectedPeers())).sort();
    const budget = this.cecrFanout(connected.length);
    const eligible = connected.filter((peerId) => !excluded.has(peerId));
    const count = Math.min(budget, eligible.length);
    if (count <= 0) return [];
    const cursor = channel === "gossip" ? this.gossipFanoutCursor : channel === "cecr" ? this.cecrFanoutCursor : this.antiEntropyFanoutCursor;
    const start = cursor % eligible.length;
    const selected = [];
    for (let offset = 0; offset < count; offset += 1) {
      selected.push(eligible[(start + offset) % eligible.length]);
    }
    if (channel === "gossip") {
      this.gossipFanoutCursor = (start + count) % eligible.length;
    } else if (channel === "cecr") {
      this.cecrFanoutCursor = (start + count) % eligible.length;
    } else {
      this.antiEntropyFanoutCursor = (start + count) % eligible.length;
    }
    return selected;
  }
  updateCecrExtremaSnapshot() {
    const canonicalPeers = this.canonicalPeerSet();
    const setHash = this.canonicalSetHash(canonicalPeers);
    let min = null;
    let max = null;
    let count = 0;
    for (const peerId of canonicalPeers) {
      const value = this.peerIdToNumeric(peerId);
      if (value == null) return null;
      if (min == null || value < min) min = value;
      if (max == null || value > max) max = value;
      count++;
    }
    if (min == null || max == null || count < 2 || min === max) {
      if (this.cecrCurrentExtrema) {
        this.cecrCurrentExtrema = null;
        this.cecrViewChangedAtMs = Date.now();
      }
      return null;
    }
    const next = {
      min,
      max,
      updatedAtMs: Date.now(),
      size: count,
      setHash
    };
    if (!this.cecrCurrentExtrema || this.cecrCurrentExtrema.min !== next.min || this.cecrCurrentExtrema.max !== next.max || this.cecrCurrentExtrema.size !== next.size || this.cecrCurrentExtrema.setHash !== next.setHash) {
      this.cecrCurrentExtrema = next;
      this.cecrViewChangedAtMs = next.updatedAtMs;
    } else {
      this.cecrCurrentExtrema.updatedAtMs = next.updatedAtMs;
    }
    return this.cecrCurrentExtrema;
  }
  effectiveCecrCoordinateWeight() {
    const current = this.updateCecrExtremaSnapshot();
    if (!current) return 0;
    if (!this.hasCecrConsensus(current)) return 0;
    if (this.getCecrOverlaySnapshot().degraded) return 0;
    return this.cecrCoordinateWeight;
  }
  hasCecrConsensus(local) {
    if (!this.cecrRequireConsensus) return true;
    const now3 = Date.now();
    if (now3 - local.updatedAtMs > this.cecrExtremaMaxAgeMs) return false;
    const gossipIntervalMs = this.mesh.getCecrMembershipConfig?.().gossipIntervalMs ?? 2e3;
    if (now3 - this.cecrViewChangedAtMs < this.cecrConvergenceRounds * gossipIntervalMs) return false;
    if ((this.mesh.getCecrMembershipEquivocations?.().length ?? 0) > 0) return false;
    const configId = this.cecrConfigId();
    const connectedPeers = this.mesh.getConnectedPeers();
    for (const peerId of connectedPeers) {
      const remote = this.cecrRemoteStates.get(peerId);
      if (!remote) return false;
      if (now3 - remote.updatedAtMs > this.cecrExtremaMaxAgeMs) return false;
      if (remote.configId !== configId || remote.viewId !== local.setHash) return false;
      if (remote.matchingRounds < this.cecrConvergenceRounds) return false;
      if (remote.setHash !== local.setHash) return false;
      if (remote.size !== local.size) return false;
      if (remote.min !== local.min || remote.max !== local.max) return false;
    }
    return true;
  }
  cecrNetworkSizeEstimate(now3 = Date.now()) {
    let best = {
      size: Math.max(1, this.canonicalPeerSet().length),
      observedAt: now3
    };
    const maxAgeMs = this.cecrExtremaMaxAgeMs;
    for (const state of this.aggregateStates.values()) {
      if (now3 - state.updatedAt > maxAgeMs) continue;
      if (state.confirmedTotal > best.size || state.confirmedTotal === best.size && state.updatedAt > best.observedAt) {
        best = { size: state.confirmedTotal, observedAt: state.updatedAt };
      }
    }
    for (const remote of this.cecrRemoteStates.values()) {
      if (now3 - remote.networkSizeObservedAt > maxAgeMs) continue;
      if (remote.networkSizeEstimate > best.size || remote.networkSizeEstimate === best.size && remote.networkSizeObservedAt > best.observedAt) {
        best = {
          size: remote.networkSizeEstimate,
          observedAt: remote.networkSizeObservedAt
        };
      }
    }
    return best;
  }
  publishCecrState(targetPeerId) {
    const self = this.mesh.getClientId();
    if (!self) return;
    const connected = new Set(this.mesh.getConnectedPeers());
    const targets = targetPeerId && connected.has(targetPeerId) ? [targetPeerId] : this.selectFanoutPeers(/* @__PURE__ */ new Set(), "cecr");
    const extrema = this.updateCecrExtremaSnapshot();
    const canonicalPeers = this.canonicalPeerSet();
    const numericPeers = canonicalPeers.map((peerId) => this.peerIdToNumeric(peerId)).filter((value) => value != null);
    if (numericPeers.length !== canonicalPeers.length || numericPeers.length === 0) {
      this.publishCecrDeliveryState(targets, self);
      return;
    }
    let min = numericPeers[0];
    let max = numericPeers[0];
    for (const value of numericPeers.slice(1)) {
      if (value < min) min = value;
      if (value > max) max = value;
    }
    const networkSize = this.cecrNetworkSizeEstimate();
    const message = {
      id: this.generateMessageId(self),
      type: "cecr-state",
      protocol: "cecr/1",
      configId: this.cecrConfigId(),
      viewId: extrema?.setHash ?? this.canonicalSetHash(canonicalPeers),
      from: self,
      timestamp: Date.now(),
      setHash: extrema?.setHash ?? this.canonicalSetHash(canonicalPeers),
      minHex: (extrema?.min ?? min).toString(16).padStart(CECR_ID_HEX_LENGTH, "0"),
      maxHex: (extrema?.max ?? max).toString(16).padStart(CECR_ID_HEX_LENGTH, "0"),
      size: extrema?.size ?? canonicalPeers.length,
      networkSizeEstimate: networkSize.size,
      networkSizeObservedAt: networkSize.observedAt
    };
    let sent = false;
    for (const peerId of targets) {
      try {
        this.mesh.send(peerId, JSON.stringify(message));
        sent = true;
      } catch {
      }
    }
    if (sent || targets.length > 0) this.publishCecrDeliveryState(targets, self);
  }
  publishCecrDeliveryState(targets, self) {
    const receiptIds = Array.from(this.dirtyDeliveryReceiptIds).slice(0, MAX_RECEIPT_DELTAS_PER_SYNC);
    if (receiptIds.length === 0 || targets.length === 0) return;
    const message = {
      id: this.generateMessageId(self),
      type: "cecr-dr",
      protocol: "cecr-dr/1",
      from: self,
      timestamp: Date.now(),
      receipts: receiptIds.map((messageId) => this.deliveryStates.get(messageId)).filter((state) => !!state).map((state) => this.deliveryReceiptForState(state))
    };
    let sent = false;
    for (const peerId of targets) {
      try {
        this.mesh.send(peerId, JSON.stringify(message));
        sent = true;
      } catch {
      }
    }
    if (sent) {
      for (const messageId of receiptIds) this.dirtyDeliveryReceiptIds.delete(messageId);
    }
  }
  handleIncomingCecrState(message, fromPeerId) {
    if (message.from !== fromPeerId) return;
    if (!message.setHash || typeof message.setHash !== "string") return;
    if (!Number.isFinite(message.size) || message.size < 1) return;
    try {
      const now3 = Date.now();
      const min = BigInt("0x" + message.minHex);
      const max = BigInt("0x" + message.maxHex);
      if (min > max) return;
      const configId = message.configId ?? "";
      const viewId = message.viewId ?? message.setHash;
      const previous = this.cecrRemoteStates.get(fromPeerId);
      const matchingRounds = previous && previous.configId === configId && previous.viewId === viewId ? previous.matchingRounds + 1 : 1;
      const networkSizeEstimate = Number.isSafeInteger(message.networkSizeEstimate) ? Math.max(Math.floor(message.size), Math.floor(message.networkSizeEstimate ?? message.size)) : Math.floor(message.size);
      const requestedObservedAt = Number.isSafeInteger(message.networkSizeObservedAt) ? Math.floor(message.networkSizeObservedAt ?? message.timestamp) : Math.floor(message.timestamp);
      const clockSkewMs = this.mesh.getCecrMembershipConfig?.().clockSkewMs ?? 5e3;
      const networkSizeObservedAt = requestedObservedAt > 0 && requestedObservedAt <= now3 + clockSkewMs ? requestedObservedAt : now3;
      this.cecrRemoteStates.set(fromPeerId, {
        configId,
        viewId,
        setHash: message.setHash,
        min,
        max,
        size: Math.floor(message.size),
        networkSizeEstimate,
        networkSizeObservedAt,
        updatedAtMs: now3,
        matchingRounds
      });
      this.emit("cecrStateChanged", this.getCecrState());
    } catch {
    }
  }
  handleIncomingCecrDeliveryState(message, fromPeerId) {
    if (message.from !== fromPeerId || message.protocol !== "cecr-dr/1" || !Array.isArray(message.receipts)) return;
    for (const receipt of message.receipts.slice(0, MAX_RECEIPT_DELTAS_PER_SYNC)) {
      this.mergeDeliveryReceipt(receipt);
    }
  }
  bucketRank(distance) {
    return distance === 0n ? -1 : distance.toString(2).length - 1;
  }
  hybridScore(peerId, target, extrema) {
    const peer = this.peerIdToNumeric(peerId);
    if (peer == null) return null;
    const span = extrema.max - extrema.min;
    if (span <= 0n) return null;
    const weight = BigInt(Math.round(this.cecrCoordinateWeight * CECR_WEIGHT_DENOMINATOR));
    const inverse = BigInt(CECR_WEIGHT_DENOMINATOR) - weight;
    const coordinateDistance = peer >= target ? peer - target : target - peer;
    const xor = peer ^ target;
    return weight * coordinateDistance * CECR_ID_MAX + inverse * xor * span;
  }
  orderedRouteCandidates(targetPeerId, exclude, originConfigId) {
    const selfId = this.mesh.getClientId();
    if (!selfId) return [];
    const self = this.peerIdToNumeric(selfId);
    const target = this.peerIdToNumeric(targetPeerId);
    if (self == null || target == null) return [];
    const candidates = Array.from(new Set(this.mesh.getConnectedPeers())).filter((peerId) => peerId !== exclude).map((peerId) => ({ peerId, numeric: this.peerIdToNumeric(peerId) })).filter((candidate) => candidate.numeric != null);
    const selfXor = self ^ target;
    const selfRank = this.bucketRank(selfXor);
    const progress = candidates.filter(({ numeric }) => this.bucketRank(numeric ^ target) < selfRank);
    const coordinateReady = originConfigId === this.cecrConfigId() && this.effectiveCecrCoordinateWeight() > 0;
    const extrema = coordinateReady ? this.cecrCurrentExtrema ?? this.updateCecrExtremaSnapshot() : null;
    if (progress.length > 0) {
      return progress.sort((left, right) => {
        if (extrema) {
          const leftScore = this.hybridScore(left.peerId, target, extrema);
          const rightScore = this.hybridScore(right.peerId, target, extrema);
          if (leftScore != null && rightScore != null && leftScore !== rightScore) {
            return leftScore < rightScore ? -1 : 1;
          }
        }
        const leftXor = left.numeric ^ target;
        const rightXor = right.numeric ^ target;
        if (leftXor !== rightXor) return leftXor < rightXor ? -1 : 1;
        if (left.numeric !== right.numeric) return left.numeric < right.numeric ? -1 : 1;
        return left.peerId.localeCompare(right.peerId);
      }).map(({ peerId }) => peerId);
    }
    return candidates.filter(({ numeric }) => (numeric ^ target) < selfXor).sort((left, right) => {
      const leftXor = left.numeric ^ target;
      const rightXor = right.numeric ^ target;
      if (leftXor !== rightXor) return leftXor < rightXor ? -1 : 1;
      if (left.numeric !== right.numeric) return left.numeric < right.numeric ? -1 : 1;
      return left.peerId.localeCompare(right.peerId);
    }).map(({ peerId }) => peerId);
  }
  getCecrOverlaySnapshot() {
    const selfId = this.mesh.getClientId();
    const livePeerIds = this.canonicalPeerSet();
    const self = selfId ? this.peerIdToNumeric(selfId) : null;
    const live = livePeerIds.map((peerId) => ({ peerId, numeric: this.peerIdToNumeric(peerId) })).filter((peer) => peer.numeric != null);
    const connected = new Set(this.mesh.getConnectedPeers());
    if (!selfId || self == null || live.length !== livePeerIds.length) {
      return {
        xorBucketCoverage: false,
        coordinateAdjacency: false,
        missingXorBuckets: [],
        missingCoordinatePeerIds: [],
        degraded: true
      };
    }
    const requiredBuckets = /* @__PURE__ */ new Set();
    const connectedBuckets = /* @__PURE__ */ new Set();
    for (const peer of live) {
      if (peer.peerId === selfId) continue;
      requiredBuckets.add(this.bucketRank(self ^ peer.numeric));
      if (connected.has(peer.peerId)) connectedBuckets.add(this.bucketRank(self ^ peer.numeric));
    }
    const missingXorBuckets = Array.from(requiredBuckets).filter((rank) => !connectedBuckets.has(rank)).sort((left, right) => left - right);
    const sorted = live.slice().sort((left, right) => {
      if (left.numeric !== right.numeric) return left.numeric < right.numeric ? -1 : 1;
      return left.peerId.localeCompare(right.peerId);
    });
    const selfIndex = sorted.findIndex((peer) => peer.peerId === selfId);
    const requiredCoordinatePeers = /* @__PURE__ */ new Set();
    if (selfIndex > 0) requiredCoordinatePeers.add(sorted[selfIndex - 1].peerId);
    if (selfIndex >= 0 && selfIndex + 1 < sorted.length) requiredCoordinatePeers.add(sorted[selfIndex + 1].peerId);
    const missingCoordinatePeerIds = Array.from(requiredCoordinatePeers).filter((peerId) => !connected.has(peerId)).sort();
    const xorBucketCoverage = missingXorBuckets.length === 0;
    const coordinateAdjacency = selfIndex >= 0 && missingCoordinatePeerIds.length === 0;
    return {
      xorBucketCoverage,
      coordinateAdjacency,
      missingXorBuckets,
      missingCoordinatePeerIds,
      degraded: !xorBucketCoverage || !coordinateAdjacency
    };
  }
  /**
   * Send a direct message to a specific peer, routed through the mesh via XOR distance.
   * Delivers even if there is no direct connection to the target.
   */
  /**
   * Whether a direct frame for this peer has somewhere to go right now: the
   * peer is a connected neighbour, or it is in the live membership and at
   * least one neighbour makes XOR progress toward it. Signaling asks this
   * before choosing the mesh over a relay for a negotiation frame.
   */
  canRouteDirect(targetPeerId) {
    const self = this.mesh.getClientId();
    const target = String(targetPeerId ?? "").trim();
    if (!self || !target || target === self) return false;
    const connected = this.mesh.getConnectedPeers();
    if (connected.includes(target)) return true;
    if (connected.length === 0) return false;
    if (!this.canonicalPeerSet().includes(target)) return false;
    return this.orderedRouteCandidates(target, void 0, this.cecrConfigId()).length > 0;
  }
  /**
   * `connectedOnly` addresses a peer this node is connected to right now, whatever the converged
   * membership view says. The key exchange that runs the moment two peers connect needs it: the
   * view takes a few membership rounds to include a new neighbour, and refusing the frame
   * meant encrypted direct messages waited for the next ten-second announce.
   */
  sendDirect(targetPeerId, data, options = {}) {
    const from = this.mesh.getClientId();
    if (!from) return null;
    const message = {
      id: this.generateMessageId(from),
      type: "direct",
      from,
      to: targetPeerId,
      data,
      hops: 0,
      maxHops: this.maxDirectHops,
      timestamp: Date.now(),
      path: [this.compactRoutePeerId(from)],
      originConfigId: this.cecrConfigId(),
      originViewId: this.canonicalSetHash(this.canonicalPeerSet())
    };
    const identity = this.ownIdentity();
    if (identity) {
      message.fromKey = identity.publicKey;
      message.sig = signAsPeer(_GossipProtocol.directText(message), identity.privateKey);
    }
    this.markDirectSeen(message.id, message.timestamp);
    return this.routeDirect(message, null, options.connectedOnly === true) ? message.id : null;
  }
  routeDirect(message, fromPeerId, viaNeighbour = false) {
    const self = this.mesh.getClientId();
    if (message.to === self) {
      if (!this.signatureHolds(message.from, _GossipProtocol.directText(message), message.sig, message.fromKey)) return true;
      const repairedMessage = this.reliableRepairMessage(message.data);
      if (repairedMessage) {
        const repairPath = this.extendRoutePath(
          repairedMessage.path,
          ...Array.isArray(message.path) ? message.path.slice(1) : [self].filter(Boolean)
        );
        this.handleIncomingMessage({
          ...repairedMessage,
          hops: Math.max(0, Math.floor(Number(repairedMessage.hops) || 0)) + Math.max(1, Math.floor(Number(message.hops) || 0)),
          path: repairPath
        }, fromPeerId ?? message.from);
        return true;
      }
      this.emit("directMessageReceived", { message });
      return true;
    }
    const connected = this.mesh.getConnectedPeers();
    if (message.hops >= message.maxHops) return false;
    const routable = viaNeighbour && connected.includes(message.to) || this.canonicalPeerSet().includes(message.to);
    if (connected.includes(message.to)) {
      try {
        this.mesh.send(message.to, JSON.stringify({
          ...message,
          hops: message.hops + 1,
          path: this.extendRoutePath(message.path, message.to)
        }));
        return true;
      } catch {
      }
    }
    const onPathIds = new Set(Array.isArray(message.path) ? message.path : []);
    const learned = this.learnedRouteFor(message.to);
    const isLarge = JSON.stringify(message).length > LARGE_DIRECT_CHARS;
    if (isLarge && !routable && !learned) return false;
    if (fromPeerId === null) {
      const firstHops = [];
      const add = (peerId) => {
        if (peerId && peerId !== self && connected.includes(peerId) && !firstHops.includes(peerId) && !onPathIds.has(this.compactRoutePeerId(peerId))) firstHops.push(peerId);
      };
      add(learned);
      if (routable) for (const next of this.orderedRouteCandidates(message.to, void 0, message.originConfigId)) add(next);
      for (const next of this.neighboursNearest(message.to, connected)) add(next);
      const paths = isLarge ? Math.min(learned ? LARGE_DIRECT_PATHS.known : LARGE_DIRECT_PATHS.unknown, firstHops.length) : this.directPathCount(message.to, firstHops.length);
      let sent = 0;
      for (const next of firstHops) {
        if (sent >= paths) break;
        try {
          this.mesh.send(next, JSON.stringify({
            ...message,
            hops: message.hops + 1,
            path: this.extendRoutePath(message.path, next)
          }));
          sent += 1;
        } catch {
          if (next === learned) this.forgetRoutesVia(next);
        }
      }
      if (sent > 0) return true;
    }
    if (learned && learned !== fromPeerId && connected.includes(learned) && !onPathIds.has(this.compactRoutePeerId(learned))) {
      try {
        this.mesh.send(learned, JSON.stringify({
          ...message,
          hops: message.hops + 1,
          path: this.extendRoutePath(message.path, learned)
        }));
        return true;
      } catch {
        this.forgetRoutesVia(learned);
      }
    }
    if (routable) {
      for (const next of this.orderedRouteCandidates(
        message.to,
        fromPeerId ?? void 0,
        message.originConfigId
      )) {
        try {
          this.mesh.send(next, JSON.stringify({
            ...message,
            hops: message.hops + 1,
            path: this.extendRoutePath(message.path, next)
          }));
          return true;
        } catch {
        }
      }
    }
    let forwarded = false;
    for (const next of isLarge ? this.neighboursNearest(message.to, connected) : connected) {
      if (next === fromPeerId || onPathIds.has(this.compactRoutePeerId(next))) continue;
      try {
        this.mesh.send(next, JSON.stringify({
          ...message,
          hops: message.hops + 1,
          path: this.extendRoutePath(message.path, next)
        }));
        forwarded = true;
        if (isLarge) break;
      } catch {
      }
    }
    return forwarded;
  }
  // ─── CECR v1.2 learned routes and route acks ──────────────────────
  learnRoute(target, via, hops, at = Date.now()) {
    if (!this.learnRoutes || !target || !via) return;
    const self = this.mesh.getClientId();
    if (target === self || via === self) return;
    this.learnCompactRoute(this.compactRoutePeerId(target), via, hops, at);
  }
  learnCompactRoute(compactTarget, via, hops, at = Date.now()) {
    if (!this.learnRoutes || !compactTarget || !via) return;
    const self = this.mesh.getClientId();
    if (self && compactTarget === this.compactRoutePeerId(self)) return;
    const h = Math.max(1, Math.floor(Number(hops) || 1));
    const current = this.learnedRoutes.get(compactTarget);
    const usable = current && at - current.at < this.learnedRouteMaxAgeMs && this.mesh.getConnectedPeers().includes(current.via);
    if (!usable || current.via === via || h <= current.hops) {
      this.learnedRoutes.set(compactTarget, { via, hops: h, at });
      if (this.learnedRoutes.size > this.maxTrackedDirectIds) {
        const oldest = this.learnedRoutes.keys().next().value;
        if (oldest) this.learnedRoutes.delete(oldest);
      }
    }
  }
  learnedRouteFor(target) {
    if (!this.learnRoutes) return null;
    const route = this.learnedRoutes.get(this.compactRoutePeerId(target));
    if (!route) return null;
    if (Date.now() - route.at >= this.learnedRouteMaxAgeMs) return null;
    return route.via;
  }
  forgetRoutesVia(peerId) {
    for (const [target, route] of this.learnedRoutes) {
      if (route.via === peerId) this.learnedRoutes.delete(target);
    }
  }
  /** Learned routes, for diagnostics: compact target id -> { via, hops, ageMs }. */
  getLearnedRoutes() {
    const now3 = Date.now();
    return Array.from(this.learnedRoutes.entries()).map(([target, route]) => ({
      target,
      via: route.via,
      hops: route.hops,
      ageMs: now3 - route.at
    }));
  }
  // A route ack goes one hop back up a broadcast's path, toward the
  // neighbour the broadcast came from. Acks for one broadcast are batched
  // for ROUTE_ACK_BATCH_MS, so each link carries about one ack frame per
  // broadcast whatever the number of peers below it.
  queueRouteAck(messageId, parent, compactPeer, hops) {
    let pending = this.pendingRouteAcks.get(messageId);
    if (!pending) {
      pending = { parent, reached: /* @__PURE__ */ new Map(), timer: null };
      this.pendingRouteAcks.set(messageId, pending);
    }
    const known = pending.reached.get(compactPeer);
    if (known === void 0 || hops < known) pending.reached.set(compactPeer, hops);
    if (!pending.timer && !this.destroyed) {
      pending.timer = setTimeout(() => this.flushRouteAck(messageId), ROUTE_ACK_BATCH_MS);
    }
  }
  flushRouteAck(messageId) {
    const pending = this.pendingRouteAcks.get(messageId);
    this.pendingRouteAcks.delete(messageId);
    if (!pending || this.destroyed || pending.reached.size === 0) return;
    const entries = Array.from(pending.reached.entries());
    for (let i = 0; i < entries.length; i += ROUTE_ACK_MAX_PEERS) {
      const ack = {
        type: "route-ack",
        id: messageId,
        reached: entries.slice(i, i + ROUTE_ACK_MAX_PEERS).map(([peer, hops]) => [peer, hops])
      };
      try {
        this.mesh.send(pending.parent, JSON.stringify(ack));
      } catch {
        return;
      }
    }
  }
  handleIncomingRouteAck(message, fromPeerId) {
    if (!this.learnRoutes || !Array.isArray(message.reached)) return;
    const now3 = Date.now();
    const parent = this.routeAckParents.get(message.id);
    for (const item of message.reached.slice(0, ROUTE_ACK_MAX_PEERS)) {
      if (!Array.isArray(item) || typeof item[0] !== "string" || !/^[0-9a-f]{40}$/.test(item[0])) continue;
      const hops = Math.max(1, Math.floor(Number(item[1]) || 1));
      this.learnCompactRoute(item[0], fromPeerId, hops, now3);
      if (parent && parent.parent !== fromPeerId && now3 - parent.at < this.learnedRouteMaxAgeMs && !parent.forwarded.has(item[0])) {
        parent.forwarded.add(item[0]);
        this.queueRouteAck(message.id, parent.parent, item[0], hops + 1);
      }
    }
  }
  /**
   * CECR v1.3: how many paths a direct message for a non-neighbour takes.
   *   estimatedHops = ceil(log2(estimated network size)) - leading ID bits shared with the target
   *   paths         = 1 + ceil(log2(1 + estimatedHops)), at least 2, at most `available`
   * A target sharing a longer prefix sits in a smaller part of the ID space,
   * so it is fewer hops away and needs fewer paths.
   */
  directPathCount(targetPeerId, available) {
    if (available <= 0) return 0;
    const size = Math.max(2, this.cecrNetworkSizeEstimate().size);
    const self = this.peerIdToNumeric(this.mesh.getClientId() ?? "");
    const target = this.peerIdToNumeric(targetPeerId);
    const sharedBits = self != null && target != null ? CECR_ID_WIDTH_BITS - 1 - this.bucketRank(self ^ target) : 0;
    const estimatedHops = Math.max(1, Math.ceil(Math.log2(size)) - Math.max(0, sharedBits));
    const paths = 1 + Math.ceil(Math.log2(1 + estimatedHops));
    return Math.min(available, Math.max(2, paths));
  }
  /** Neighbours ordered by raw XOR distance to the target (unknown IDs last). */
  neighboursNearest(targetPeerId, neighbours) {
    const target = this.peerIdToNumeric(targetPeerId);
    if (target == null) return [...neighbours];
    return [...neighbours].sort((a, b) => {
      const da = this.peerIdToNumeric(a);
      const db = this.peerIdToNumeric(b);
      if (da == null || db == null) return da == null ? 1 : -1;
      const xa = da ^ target;
      const xb = db ^ target;
      return xa < xb ? -1 : xa > xb ? 1 : 0;
    });
  }
  handleIncomingDirect(message, fromPeerId) {
    if (typeof message.from === "string") this.learnRoute(message.from, fromPeerId, Math.max(1, Number(message.hops) || 1));
    if (this.seenDirectIds.has(message.id)) return;
    this.markDirectSeen(message.id, message.timestamp);
    this.routeDirect(message, fromPeerId);
  }
  getCecrConfig() {
    const membership = this.mesh.getCecrMembershipConfig?.() ?? {
      leaseMs: 0,
      gossipIntervalMs: 0,
      tombstoneRetentionMs: 0,
      clockSkewMs: 0
    };
    return Object.freeze({
      protocol: "cecr/1",
      configId: this.cecrConfigId(),
      idWidthBits: CECR_ID_WIDTH_BITS,
      hashProfile: "fnv1a64-compat",
      signatureProfile: "unsigned-partial",
      coordinateWeightNumerator: Math.round(this.cecrCoordinateWeight * CECR_WEIGHT_DENOMINATOR),
      coordinateWeightDenominator: CECR_WEIGHT_DENOMINATOR,
      extremaMaxAgeMs: this.cecrExtremaMaxAgeMs,
      requireConsensus: this.cecrRequireConsensus,
      maxDirectHops: this.maxDirectHops,
      membershipLeaseMs: membership.leaseMs,
      membershipGossipIntervalMs: membership.gossipIntervalMs,
      membershipTombstoneRetentionMs: membership.tombstoneRetentionMs,
      membershipClockSkewMs: membership.clockSkewMs,
      convergenceRounds: this.cecrConvergenceRounds,
      xorBucketRedundancy: 1
    });
  }
  getCecrState() {
    const livePeerIds = this.canonicalPeerSet();
    const extrema = this.updateCecrExtremaSnapshot();
    const overlay = this.getCecrOverlaySnapshot();
    const connectedDegree = this.mesh.getConnectedPeers().length;
    const gossipIntervalMs = this.mesh.getCecrMembershipConfig?.().gossipIntervalMs ?? 2e3;
    return {
      protocol: "cecr/1",
      conformance: "partial",
      configId: this.cecrConfigId(),
      peerId: this.mesh.getClientId(),
      livePeerIds,
      viewId: this.canonicalSetHash(livePeerIds),
      viewStableForMs: Math.max(0, Date.now() - this.cecrViewChangedAtMs),
      requiredStableForMs: this.cecrConvergenceRounds * gossipIntervalMs,
      size: livePeerIds.length,
      networkSizeEstimate: this.cecrNetworkSizeEstimate().size,
      minHex: extrema?.min.toString(16).padStart(CECR_ID_HEX_LENGTH, "0") ?? null,
      maxHex: extrema?.max.toString(16).padStart(CECR_ID_HEX_LENGTH, "0") ?? null,
      coordinateReady: !!extrema && this.hasCecrConsensus(extrema) && !overlay.degraded,
      connectedDegree,
      fanout: this.cecrFanout(connectedDegree),
      membershipRecords: this.mesh.getCecrMembershipRecords?.() ?? [],
      membershipEquivocations: this.mesh.getCecrMembershipEquivocations?.() ?? [],
      overlay,
      limitations: [
        "gossip, routed direct frames and membership records are signed by the peer they name (peer-sign.ts); link-local frames (CECR state, delivery receipts, echoes, anti-entropy) are taken only from the neighbour on that link, unsigned",
        "viewId uses the legacy 64-bit membership digest",
        "incarnation persistence is not available for applications that reuse a peer identity across processes"
      ]
    };
  }
  /** The peers linked to this one now (storage rooms opened later send them a digest, storage spec §16.2). */
  connectedPeers() {
    try {
      return this.mesh.getConnectedPeers();
    } catch {
      return [];
    }
  }
  getStats() {
    const now3 = Date.now();
    const messages = Array.from(this.messageLog.entries()).map(([id, info]) => ({
      id,
      timestamp: info.timestamp,
      sender: info.sender,
      hops: info.hops,
      age: now3 - info.timestamp
    }));
    return {
      totalMessagesTracked: this.messageLog.size,
      recentMessages: messages.filter((m) => m.age < 6e4),
      connectedPeers: this.mesh.getConnectedPeers().length,
      discoveredPeers: this.mesh.getDiscoveredPeers().length
    };
  }
  cleanup(maxAgeMs = 10 * 6e4) {
    const now3 = Date.now();
    for (const [id, info] of this.messageLog.entries()) {
      if (now3 - info.timestamp > maxAgeMs) {
        this.messageLog.delete(id);
        this.dropRetained(id);
      }
    }
    for (const [id, timestamp] of this.seenDirectIds.entries()) {
      if (now3 - timestamp > maxAgeMs) {
        this.seenDirectIds.delete(id);
      }
    }
    this.pruneRouteLearning(now3);
  }
  pruneRouteLearning(now3 = Date.now()) {
    for (const [id, parent] of this.routeAckParents) {
      if (now3 - parent.at > this.learnedRouteMaxAgeMs) this.routeAckParents.delete(id);
    }
    for (const [target, route] of this.learnedRoutes) {
      if (now3 - route.at > this.learnedRouteMaxAgeMs) this.learnedRoutes.delete(target);
    }
  }
  markDirectSeen(id, timestamp) {
    this.seenDirectIds.set(id, timestamp || Date.now());
    if (this.seenDirectIds.size > this.maxTrackedDirectIds) {
      this.pruneTracking();
    }
  }
  pruneTracking(now3 = Date.now()) {
    const minTimestamp = now3 - this.trackingRetentionMs;
    this.pruneRouteLearning(now3);
    for (const [id, info] of this.messageLog.entries()) {
      if (info.timestamp >= minTimestamp) {
        break;
      }
      this.messageLog.delete(id);
      this.dropRetained(id);
    }
    while (this.messageLog.size > this.maxTrackedMessages) {
      const oldest = this.messageLog.keys().next().value;
      if (!oldest) break;
      this.messageLog.delete(oldest);
      this.dropRetained(oldest);
    }
    for (const [id, retained] of this.retainedMessages.entries()) {
      if (retained.retainedAt < minTimestamp || now3 > this.initialSpreadDeadlineAt(retained.message)) this.dropRetained(id);
    }
    while (this.retainedMessages.size > this.maxTrackedMessages) {
      const oldest = this.retainedMessages.keys().next().value;
      if (!oldest) break;
      this.dropRetained(oldest);
    }
    for (const [id, timestamp] of this.seenDirectIds.entries()) {
      if (timestamp >= minTimestamp) {
        break;
      }
      this.seenDirectIds.delete(id);
    }
    while (this.seenDirectIds.size > this.maxTrackedDirectIds) {
      const oldest = this.seenDirectIds.keys().next().value;
      if (!oldest) break;
      this.seenDirectIds.delete(oldest);
    }
    for (const [id, state] of this.deliveryStates.entries()) {
      const terminalAt = state.completedAt ?? (state.timedOut ? state.deadlineAt : null);
      const expired = terminalAt != null ? now3 - terminalAt > this.trackingRetentionMs : now3 - state.createdAt > this.trackingRetentionMs;
      if (!expired) continue;
      this.deliveryStates.delete(id);
      this.dirtyDeliveryReceiptIds.delete(id);
    }
    for (const [id, state] of this.aggregateStates.entries()) {
      if (now3 - Math.max(state.updatedAt, state.deadlineAt) <= this.trackingRetentionMs) continue;
      this.aggregateStates.delete(id);
    }
  }
  on(event, callback) {
    const existing = this.callbacks[event];
    if (existing) {
      existing.add(callback);
      return;
    }
    this.callbacks[event] = /* @__PURE__ */ new Set([callback]);
  }
  off(event, callback) {
    const existing = this.callbacks[event];
    if (!existing) return;
    existing.delete(callback);
  }
  destroy() {
    this.destroyed = true;
    this.messageLog.clear();
    this.peers.clear();
    this.seenDirectIds.clear();
    for (const pending of this.pendingRouteAcks.values()) {
      if (pending.timer) clearTimeout(pending.timer);
    }
    this.pendingRouteAcks.clear();
    this.routeAckParents.clear();
    this.learnedRoutes.clear();
    this.deliveryStates.clear();
    this.aggregateStates.clear();
    this.retainedMessages.clear();
    this.retainedBytes = 0;
    this.initialSpreadRepairQueued = false;
    this.dirtyDeliveryReceiptIds.clear();
    this.cecrRemoteStates.clear();
    if (this.cecrSyncTimer) {
      clearInterval(this.cecrSyncTimer);
      this.cecrSyncTimer = null;
    }
    if (this.trackingCleanupTimer) {
      clearInterval(this.trackingCleanupTimer);
      this.trackingCleanupTimer = null;
    }
    this.callbacks = {};
  }
  emit(event, data) {
    const cbs = this.callbacks[event];
    if (!cbs) return;
    for (const cb of cbs) {
      try {
        cb(data);
      } catch {
      }
    }
  }
  tryParseGossipMessage(raw) {
    const toEnvelope = (value) => {
      if (!value) return null;
      if (typeof value === "object" && typeof value.id === "string" && typeof value.type === "string") {
        return value;
      }
      let text;
      if (typeof value === "string") {
        text = value;
      } else if (value instanceof ArrayBuffer) {
        text = new TextDecoder().decode(new Uint8Array(value));
      } else if (ArrayBuffer.isView(value)) {
        text = new TextDecoder().decode(value);
      } else if (typeof value?.toString === "function") {
        text = value.toString();
      } else {
        return null;
      }
      try {
        return JSON.parse(text);
      } catch {
        return null;
      }
    };
    const parsed = toEnvelope(raw);
    if (!parsed || typeof parsed !== "object" || typeof parsed.id !== "string") return null;
    if (parsed.type === "gossip") {
      return parsed;
    }
    if (parsed.type === "route-ack" && Array.isArray(parsed.reached)) {
      return parsed;
    }
    if (parsed.type === "direct" && typeof parsed.from === "string" && typeof parsed.to === "string") {
      return parsed;
    }
    if (parsed.type === "cecr-state" && typeof parsed.from === "string" && typeof parsed.setHash === "string" && typeof parsed.minHex === "string" && typeof parsed.maxHex === "string" && typeof parsed.size === "number") {
      return parsed;
    }
    if (parsed.type === "cecr-dr" && parsed.protocol === "cecr-dr/1" && typeof parsed.from === "string" && Array.isArray(parsed.receipts)) {
      return parsed;
    }
    if (parsed.type === "gossip-echo" && parsed.protocol === GOSSIP_AGGREGATE_PROTOCOL && typeof parsed.messageId === "string" && typeof parsed.sender === "string" && typeof parsed.from === "string" && typeof parsed.confirmedTotal === "number" && typeof parsed.maxHops === "number" && typeof parsed.settled === "boolean") {
      return parsed;
    }
    if (parsed.type === "gossip-ae" && parsed.protocol === "gossip-ae/1" && typeof parsed.from === "string" && (parsed.mode === "summary" || parsed.mode === "request") && Array.isArray(parsed.messageIds)) {
      return parsed;
    }
    return null;
  }
  generateMessageId(sender) {
    const safeSender = (sender ?? "unknown").toString();
    const senderId = sha1Hex(safeSender);
    try {
      const bytes = new Uint8Array(16);
      globalThis.crypto.getRandomValues(bytes);
      const nonce = Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
      return `${senderId}-${nonce}`;
    } catch {
      return `${senderId}-${Date.now()}-${Math.random().toString(36).slice(2, 15)}`;
    }
  }
};
// A repair round per retained message was a summary to every fan-out peer
// for every message that arrived: twenty-five a second on a busy link. One
// round per half second carries the same information; the two-second sync
// loop still runs behind it.
_GossipProtocol.INITIAL_SPREAD_REPAIR_MIN_INTERVAL_MS = 500;
_GossipProtocol.MAX_REPLAYS_PER_PEER = 3;
// A summary lists only the retained ids a peer has not been told about
// since its last full summary; the full list goes at most once per resend
// interval. Re-listing every id in flight on every change — a hundred and
// eighty ids, twenty kilobytes, three frames, a few times a second per
// link on a busy fleet — was the largest flow on every link.
_GossipProtocol.ANTI_ENTROPY_RESEND_MS = 3e4;
var GossipProtocol = _GossipProtocol;

// src/subtle.ts
var import_unsea = require("unsea");
var subtle = () => (0, import_unsea.getSubtle)();

// src/relay-choice.ts
var RELAY_CANDIDATES = 5;
var RELAY_VIRTUAL_IDS = 4;
var RELAY_SWITCH_MARGIN = 0.3;
var UNMEASURED_JOIN_MS = 600;
var TUNNEL_PENALTY_MS = 300;
var MAX_FAILURE_RATE = 0.05;
var MAX_LOAD_RATIO = 0.9;
var SCORE_MAX_AGE_MS = 24 * 60 * 6e4;
var OWN_WEIGHT = 3;
var JOIN_EMA = 0.3;
var MAX_BOOK_ENTRIES = 256;
var NODE_ID_RE = /^[0-9a-f]{64}$/;
var TUNNEL_PATH_RE = /\/t\/[0-9a-f]{64}\/ws(?:[?#].*)?$/;
function hexBytes(hex2) {
  return Uint8Array.from({ length: hex2.length / 2 }, (_, i) => Number.parseInt(hex2.slice(i * 2, i * 2 + 2), 16));
}
async function sha256Bytes(text) {
  return new Uint8Array(await subtle().digest("SHA-256", new TextEncoder().encode(text)));
}
function compareDistance(a, b, target) {
  for (let i = 0; i < target.length; i += 1) {
    const da = a[i] ^ target[i];
    const db = b[i] ^ target[i];
    if (da !== db) return da - db;
  }
  return 0;
}
async function roomRoutingKey(network, room) {
  return sha256Bytes(JSON.stringify(["freertc-kad", 1, "scope", network, room]));
}
async function virtualIds(nodeId, count = RELAY_VIRTUAL_IDS) {
  const ids = [hexBytes(nodeId)];
  for (let i = 1; i < count; i += 1) ids.push(await sha256Bytes(`${nodeId}:${i}`));
  return ids;
}
function nearest(ids, target) {
  return ids.reduce((best, id) => compareDistance(id, best, target) < 0 ? id : best);
}
var FAILURE_HALF_LIFE_MS = 10 * 6e4;
function failureFade(ageMs) {
  return ageMs <= 0 ? 1 : 0.5 ** (ageMs / FAILURE_HALF_LIFE_MS);
}
function failureRate(m) {
  if (!m || m.attempts <= 0) return 0;
  return Math.min(1, m.failures / m.attempts);
}
function loadRatio(relay) {
  const capacity = Number(relay.capacity || 0);
  return capacity > 0 ? Math.min(1, Number(relay.connections || 0) / capacity) : 0;
}
function isHealthy(relay, m) {
  if (loadRatio(relay) >= MAX_LOAD_RATIO) return false;
  if (m && m.attempts >= 2 && failureRate(m) > MAX_FAILURE_RATE) return false;
  return true;
}
function relayScore(relay, m) {
  const joinMs = m?.joinMs ?? UNMEASURED_JOIN_MS;
  return joinMs + 2e3 * failureRate(m) + 1e3 * loadRatio(relay) + (relay.tunnelOnly ? TUNNEL_PENALTY_MS : 0);
}
async function chooseRelays(options) {
  const relays = dedupeRelays(options.relays);
  if (relays.length === 0) return [];
  const measure = options.measurements ?? (() => null);
  const roomKey = await roomRoutingKey(options.network, options.room);
  const peerKey = NODE_ID_RE.test(options.peerId) ? hexBytes(options.peerId) : await sha256Bytes(options.peerId);
  const placed = await Promise.all(relays.map(async (relay) => {
    const ids = await virtualIds(relay.nodeId, Math.max(1, options.virtualIds ?? RELAY_VIRTUAL_IDS));
    return { relay, toRoom: nearest(ids, roomKey), toPeer: nearest(ids, peerKey) };
  }));
  const isDirect = (entry) => entry.relay.url.startsWith("webrtc-direct://") || entry.relay.url.startsWith("ws://127.0.0.1:");
  const ranked = placed.map((entry) => {
    const m = measure(entry.relay.nodeId);
    const healthy = isHealthy(entry.relay, m);
    const local = entry.relay.kind === "local";
    const tunnelled = TUNNEL_PATH_RE.test(entry.relay.url);
    const tier = isDirect(entry) ? healthy ? 0 : 1 : local ? healthy ? tunnelled ? 2.5 : 2 : 4 : healthy ? 3 : 5;
    return { ...entry, tier, score: relayScore(entry.relay, m) };
  }).sort((a, b) => a.tier - b.tier || compareDistance(a.toPeer, b.toPeer, peerKey) || a.score - b.score || a.relay.url.localeCompare(b.relay.url));
  const rest = [];
  if (options.previousUrl) {
    const previous = ranked.findIndex((entry) => entry.relay.url === options.previousUrl);
    if (previous > 0) {
      const best = ranked[0];
      const kept = ranked[previous];
      const clearlyBetter = best.tier < kept.tier || best.tier === kept.tier && best.score < kept.score * (1 - RELAY_SWITCH_MARGIN);
      if (!clearlyBetter) {
        ranked.splice(previous, 1);
        ranked.unshift(kept);
      }
    }
  }
  return [...ranked, ...rest].map((entry) => entry.relay.url);
}
function dedupeRelays(relays) {
  const byUrl = /* @__PURE__ */ new Map();
  for (const relay of relays) {
    if (!relay?.url || !NODE_ID_RE.test(String(relay.nodeId || ""))) continue;
    if (!byUrl.has(relay.url)) byUrl.set(relay.url, relay);
  }
  return Array.from(byUrl.values());
}
var RELAY_SCORE_STORAGE_KEY = "peerpigeon:relay-scores:v1";
var MAX_SHARED_SOURCES = 16;
var PERSISTED_SHARED_SOURCES = 4;
function freshMeasurement(m, now3) {
  const value = m;
  if (!value || typeof value !== "object") return null;
  const at = Number(value.at);
  if (!Number.isFinite(at) || now3 - at > SCORE_MAX_AGE_MS || at > now3 + 6e4) return null;
  const attempts = Math.max(0, Math.min(1e6, Number(value.attempts) || 0));
  const failures = Math.max(0, Math.min(attempts, Number(value.failures) || 0));
  const joinMs = value.joinMs === null || value.joinMs === void 0 ? null : Number(value.joinMs);
  return {
    joinMs: joinMs !== null && Number.isFinite(joinMs) && joinMs >= 0 ? Math.min(6e4, joinMs) : null,
    attempts,
    failures,
    at
  };
}
var RelayScoreBook = class _RelayScoreBook {
  constructor(options = {}) {
    this.entries = /* @__PURE__ */ new Map();
    this.now = options.now ?? (() => Date.now());
    this.storage = options.storage === void 0 ? _RelayScoreBook.defaultStorage() : options.storage;
    this.load();
  }
  static defaultStorage() {
    try {
      const storage = globalThis.localStorage;
      return storage && typeof storage.getItem === "function" ? storage : null;
    } catch {
      return null;
    }
  }
  entry(nodeId) {
    let entry = this.entries.get(nodeId);
    if (!entry) {
      entry = { own: null, shared: /* @__PURE__ */ new Map() };
      this.entries.set(nodeId, entry);
      if (this.entries.size > MAX_BOOK_ENTRIES) {
        const oldest = this.entries.keys().next().value;
        if (oldest !== void 0 && oldest !== nodeId) this.entries.delete(oldest);
      }
    }
    return entry;
  }
  /** Record one of this peer's own joins through a relay. */
  recordJoin(nodeId, result) {
    if (!NODE_ID_RE.test(nodeId)) return;
    const entry = this.entry(nodeId);
    const own = entry.own ?? { joinMs: null, attempts: 0, failures: 0, at: 0 };
    if (own.at > 0) {
      const fade = failureFade(this.now() - own.at);
      own.attempts *= fade;
      own.failures *= fade;
    }
    own.attempts += 1;
    if (!result.ok) own.failures += 1;
    const joinMs = Number(result.joinMs);
    if (result.ok && Number.isFinite(joinMs) && joinMs >= 0) {
      own.joinMs = own.joinMs === null ? joinMs : own.joinMs * (1 - JOIN_EMA) + joinMs * JOIN_EMA;
    }
    own.at = this.now();
    entry.own = own;
    this.save();
  }
  /** Merge scores another peer shared. Only its own measurements, one set per source. */
  mergeShared(sourcePeerId, scores) {
    if (!sourcePeerId || !Array.isArray(scores)) return;
    const now3 = this.now();
    for (const score of scores.slice(0, 32)) {
      if (!NODE_ID_RE.test(String(score?.nodeId || ""))) continue;
      const m = freshMeasurement(score, now3);
      if (!m) continue;
      const entry = this.entry(score.nodeId);
      entry.shared.set(sourcePeerId, m);
      while (entry.shared.size > MAX_SHARED_SOURCES) {
        const oldest = entry.shared.keys().next().value;
        if (oldest === void 0) break;
        entry.shared.delete(oldest);
      }
    }
    this.save();
  }
  /** The combined measurement for a relay, own counted OWN_WEIGHT times. */
  measurement(nodeId) {
    const entry = this.entries.get(nodeId);
    if (!entry) return null;
    const now3 = this.now();
    const parts = [];
    const own = entry.own && freshMeasurement(entry.own, now3);
    if (own) parts.push({ m: own, weight: OWN_WEIGHT });
    for (const shared of entry.shared.values()) {
      const m = freshMeasurement(shared, now3);
      if (m) parts.push({ m, weight: 1 });
    }
    if (parts.length === 0) return null;
    let attempts = 0;
    let failures = 0;
    let joinSum = 0;
    let joinWeight = 0;
    let at = 0;
    for (const { m, weight } of parts) {
      const fade = failureFade(now3 - m.at);
      attempts += m.attempts * weight;
      failures += m.failures * weight * fade;
      if (m.joinMs !== null) {
        joinSum += m.joinMs * weight;
        joinWeight += weight;
      }
      at = Math.max(at, m.at);
    }
    return { joinMs: joinWeight ? joinSum / joinWeight : null, attempts, failures, at };
  }
  /** This peer's own measurements, to share with others. */
  ownScores(limit = 8) {
    const now3 = this.now();
    const out = [];
    for (const [nodeId, entry] of this.entries) {
      const own = entry.own && freshMeasurement(entry.own, now3);
      if (own) out.push({ nodeId, ...own });
    }
    return out.sort((a, b) => b.at - a.at).slice(0, limit);
  }
  load() {
    if (!this.storage) return;
    try {
      const raw = JSON.parse(this.storage.getItem(RELAY_SCORE_STORAGE_KEY) || "{}");
      const now3 = this.now();
      for (const [nodeId, own] of Object.entries(raw?.own ?? {})) {
        if (!NODE_ID_RE.test(nodeId)) continue;
        const m = freshMeasurement(own, now3);
        if (m) this.entry(nodeId).own = m;
      }
      for (const [nodeId, sources] of Object.entries(raw?.shared ?? {})) {
        if (!NODE_ID_RE.test(nodeId) || !sources || typeof sources !== "object") continue;
        for (const [source, shared] of Object.entries(sources).slice(0, PERSISTED_SHARED_SOURCES)) {
          const m = freshMeasurement(shared, now3);
          if (m) this.entry(nodeId).shared.set(source, m);
        }
      }
    } catch {
    }
  }
  save() {
    if (!this.storage) return;
    try {
      const own = {};
      const shared = {};
      for (const [nodeId, entry] of this.entries) {
        if (entry.own) own[nodeId] = entry.own;
        const recent = Array.from(entry.shared.entries()).slice(-PERSISTED_SHARED_SOURCES);
        if (recent.length) shared[nodeId] = Object.fromEntries(recent);
      }
      this.storage.setItem(RELAY_SCORE_STORAGE_KEY, JSON.stringify({ own, shared }));
    } catch {
    }
  }
};

// src/storage.ts
var import_unsea4 = require("unsea");

// src/storage-servers.ts
var import_unsea3 = require("unsea");

// src/room-stats.ts
var MemoryRoomStatsStore = class {
  constructor() {
    this.rooms = /* @__PURE__ */ new Map();
  }
  async load(room) {
    return this.rooms.get(room) ?? null;
  }
  async save(room, history) {
    this.rooms.set(room, JSON.parse(JSON.stringify(history)));
  }
};
var MINUTE_MS = 6e4;
var HOUR_MS = 36e5;
var DAY_MS = 864e5;
var KEEP_MINUTES_MS = 26 * HOUR_MS;
var KEEP_SUMMARIES_MS = 400 * DAY_MS;
var SAVE_EVERY_MS = 5 * MINUTE_MS;
var RoomStats = class {
  constructor(store = new MemoryRoomStatsStore()) {
    this.store = store;
    this.live = /* @__PURE__ */ new Map();
  }
  open(room) {
    let l = this.live.get(room);
    if (!l) {
      l = this.store.load(room).catch(() => null).then((h) => ({
        history: h ?? { minutes: [], hours: [], days: [] },
        hourAt: 0,
        hourSeen: /* @__PURE__ */ new Set(),
        dayAt: 0,
        daySeen: /* @__PURE__ */ new Set(),
        savedAt: Date.now()
      }));
      this.live.set(room, l);
    }
    return l;
  }
  /**
   * One minute's look at a room: who is in it (people: a visitor id each, the same person once however
   * many tabs), and how many peers with a role (bots and the like).
   */
  async sample(room, people, roles, now3 = Date.now()) {
    const l = await this.open(room);
    const h = l.history;
    const at = Math.floor(now3 / MINUTE_MS) * MINUTE_MS;
    const unique = [...new Set(people)];
    const sample = { at, people: unique.length, roles };
    if (h.minutes.length && h.minutes[h.minutes.length - 1].at === at) h.minutes[h.minutes.length - 1] = sample;
    else h.minutes.push(sample);
    while (h.minutes.length && h.minutes[0].at < now3 - KEEP_MINUTES_MS) h.minutes.shift();
    const hourAt = Math.floor(now3 / HOUR_MS) * HOUR_MS;
    const dayAt = Math.floor(now3 / DAY_MS) * DAY_MS;
    let rolled = false;
    if (l.hourAt !== hourAt) {
      l.hourAt = hourAt;
      l.hourSeen = /* @__PURE__ */ new Set();
      rolled = true;
    }
    if (l.dayAt !== dayAt) {
      l.dayAt = dayAt;
      l.daySeen = /* @__PURE__ */ new Set();
    }
    for (const p of unique) {
      l.hourSeen.add(p);
      l.daySeen.add(p);
    }
    this.summarize(h.hours, hourAt, h.minutes.filter((m) => m.at >= hourAt && m.at < hourAt + HOUR_MS), l.hourSeen.size);
    this.summarize(h.days, dayAt, h.minutes.filter((m) => m.at >= dayAt && m.at < dayAt + DAY_MS), l.daySeen.size, h.hours.filter((x) => x.at >= dayAt && x.at < dayAt + DAY_MS));
    for (const list of [h.hours, h.days]) while (list.length && list[0].at < now3 - KEEP_SUMMARIES_MS) list.shift();
    if (rolled || now3 - l.savedAt >= SAVE_EVERY_MS) {
      l.savedAt = now3;
      await this.store.save(room, h).catch(() => {
      });
    }
  }
  /** The summary for the period starting at `at`, from its minutes (or, for a day, also its earlier hours). */
  summarize(list, at, minutes, visitors, hours = []) {
    if (!minutes.length && !hours.length) return;
    const peaks = [...minutes.map((m) => m.people), ...hours.map((x) => x.peak)];
    const people = minutes.length ? minutes.reduce((s, m) => s + m.people, 0) / minutes.length : hours.reduce((s, x) => s + x.avg, 0) / hours.length;
    const roles = minutes.length ? minutes.reduce((s, m) => s + m.roles, 0) / minutes.length : hours.reduce((s, x) => s + x.roles, 0) / hours.length;
    const entry = { at, avg: Math.round(people * 10) / 10, peak: Math.max(...peaks), roles: Math.round(roles * 10) / 10, visitors };
    if (list.length && list[list.length - 1].at === at) list[list.length - 1] = entry;
    else list.push(entry);
  }
  /**
   * A room's history from `from` to `to` (ms), in steps that keep it to a few hundred points: a minute for
   * up to 2 hours, 5 minutes for up to 26 hours, an hour for up to 35 days, else a day. A step's `people`
   * is its average, `peak` its most; `visitors` (hours and days) the different peers seen in it.
   */
  async read(room, from, to) {
    const h = (await this.open(room)).history;
    const span = to - from;
    if (span <= 26 * HOUR_MS) {
      const step2 = span <= 2 * HOUR_MS ? MINUTE_MS : 5 * MINUTE_MS;
      const buckets = /* @__PURE__ */ new Map();
      for (const m of h.minutes) {
        if (m.at < from || m.at > to) continue;
        const at = Math.floor(m.at / step2) * step2;
        let b = buckets.get(at);
        if (!b) buckets.set(at, b = []);
        b.push(m);
      }
      const round = (n) => Math.round(n * 10) / 10;
      return {
        step: step2,
        points: [...buckets].map(([at, ms]) => ({
          at,
          people: round(ms.reduce((s, m) => s + m.people, 0) / ms.length),
          peak: Math.max(...ms.map((m) => m.people)),
          roles: round(ms.reduce((s, m) => s + m.roles, 0) / ms.length)
        }))
      };
    }
    const step = span <= 35 * DAY_MS ? HOUR_MS : DAY_MS;
    const list = step === HOUR_MS ? h.hours : h.days;
    return { step, points: list.filter((x) => x.at >= from - step && x.at <= to).map((x) => ({ at: x.at, people: x.avg, peak: x.peak, roles: x.roles, visitors: x.visitors })) };
  }
  /**
   * The room's newest point in each step a reader can be showing (a minute, 5 minutes, an hour, a day),
   * as read() gives them: sent to a page that follows the room, after each sample, so it needs no asking.
   */
  async current(room, now3 = Date.now()) {
    const h = (await this.open(room)).history;
    const last = h.minutes[h.minutes.length - 1] ?? null;
    const fiveAt = Math.floor(now3 / (5 * MINUTE_MS)) * 5 * MINUTE_MS;
    const five = h.minutes.filter((m) => m.at >= fiveAt);
    const round = (n) => Math.round(n * 10) / 10;
    const hour = h.hours[h.hours.length - 1] ?? null;
    const day = h.days[h.days.length - 1] ?? null;
    return {
      minute: last ? { at: last.at, people: last.people, peak: last.people, roles: last.roles } : null,
      five: five.length ? { at: fiveAt, people: round(five.reduce((t, m) => t + m.people, 0) / five.length), peak: Math.max(...five.map((m) => m.people)), roles: round(five.reduce((t, m) => t + m.roles, 0) / five.length) } : null,
      hour: hour ? { at: hour.at, people: hour.avg, peak: hour.peak, roles: hour.roles, visitors: hour.visitors } : null,
      day: day ? { at: day.at, people: day.avg, peak: day.peak, roles: day.roles, visitors: day.visitors } : null
    };
  }
  /** The rooms with a history so far, in memory. */
  rooms() {
    return [...this.live.keys()];
  }
};
var packPoints = (points) => points.map((p) => p.visitors === void 0 ? [p.at, p.people, p.peak, p.roles] : [p.at, p.people, p.peak, p.roles, p.visitors]);
var unpackPoints = (packed) => (Array.isArray(packed) ? packed : []).filter((p) => Array.isArray(p) && p.length >= 4 && p.every((n) => typeof n === "number" && Number.isFinite(n))).map((p) => ({ at: p[0], people: p[1], peak: p[2], roles: p[3], ...p.length > 4 ? { visitors: p[4] } : {} }));

// src/pages.ts
var ROOT_KEY = "pages";
var DEFAULT_PAGE_BYTES = 32 * 1024;
var PAGES_PER_CHUNK = 256;
var PIECE_GAP = 1e3;
var MAX_TERM = 64;
var BM25_K1 = 1.2;
var BM25_B = 0.75;
var LANES = 6;
var READ_LANES = 16;
var READ_AHEAD = 4;
async function inLanes(items, n, f) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await f(items[i]);
    }
  }));
  return out;
}
var PUT_TRIES = 5;
var emptyRoot = (search) => ({ v: 1, kind: "peerpigeon-pages", trees: { d: { chunks: [], n: 0 }, i: { chunks: [], n: 0 } }, docs: 0, words: 0, nextDoc: 0, search, index: 2, at: 0 });
var turn = () => new Promise((r) => setTimeout(r, 0));
var hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
var enc = new TextEncoder();
var dec = new TextDecoder();
var b64 = (b) => {
  let s = "";
  for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768));
  return btoa(s);
};
var unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
var sizeOf = (e) => JSON.stringify(e).length + 1;
function spot(list, key, first) {
  let lo = 0, hi = list.length - 1, at = 0;
  while (lo <= hi) {
    const mid = lo + hi >> 1;
    if (first(list[mid]) <= key) {
      at = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return at;
}
function find(entries, key) {
  let lo = 0, hi = entries.length - 1;
  while (lo <= hi) {
    const mid = lo + hi >> 1, k = entries[mid][0];
    if (k === key) return mid;
    if (k < key) lo = mid + 1;
    else hi = mid - 1;
  }
  return -lo - 1;
}
async function sortChanges(list) {
  const RUN = 8192;
  const tagged = new Array(list.length);
  for (let i = 0; i < list.length; i++) {
    tagged[i] = [list[i], i];
    if (i % 1e5 === 0) await turn();
  }
  const cmp = (a, b) => a[0][0] < b[0][0] ? -1 : a[0][0] > b[0][0] ? 1 : a[1] - b[1];
  let runs = [];
  for (let i = 0; i < tagged.length; i += RUN) {
    runs.push(tagged.slice(i, i + RUN).sort(cmp));
    await turn();
  }
  while (runs.length > 1) {
    const next = [];
    for (let r = 0; r < runs.length; r += 2) {
      const a = runs[r], b = runs[r + 1];
      if (!b) {
        next.push(a);
        continue;
      }
      const out2 = new Array(a.length + b.length);
      let i = 0, j = 0, k = 0;
      while (i < a.length || j < b.length) {
        out2[k++] = j >= b.length || i < a.length && cmp(a[i], b[j]) <= 0 ? a[i++] : b[j++];
        if (k % 1e4 === 0) await turn();
      }
      next.push(out2);
    }
    runs = next;
  }
  const out = [];
  let n = 0;
  for (const [x] of runs[0] ?? []) {
    if (out.length && out[out.length - 1][0] === x[0]) out[out.length - 1] = x;
    else out.push(x);
    if (++n % 1e4 === 0) await turn();
  }
  return out;
}
var segmenter = (() => {
  try {
    return typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter(void 0, { granularity: "word" }) : null;
  } catch {
    return null;
  }
})();
function pagesTerm(word) {
  return word.normalize("NFKD").replace(/\p{M}+/gu, "").toLowerCase().normalize("NFC").slice(0, MAX_TERM);
}
function pagesWords(text) {
  const out = [];
  if (segmenter) {
    for (const s of segmenter.segment(text)) if (s.isWordLike) {
      const t = pagesTerm(s.segment);
      if (t && !/\s/.test(t)) out.push(t);
    }
  } else {
    for (const m of text.matchAll(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu)) {
      const t = pagesTerm(m[0]);
      if (t) out.push(t);
    }
  }
  return out;
}
function wordsOf(value) {
  const terms = /* @__PURE__ */ new Map();
  let pos = 0, length = 0;
  const walk = (v, depth) => {
    if (depth > 64 || v === null || v === void 0) return;
    if (typeof v === "string") {
      for (const t of pagesWords(v)) {
        let l = terms.get(t);
        if (!l) terms.set(t, l = []);
        l.push(pos++);
        length++;
      }
      pos += PIECE_GAP;
    } else if (Array.isArray(v)) for (const x of v) walk(x, depth + 1);
    else if (typeof v === "object") for (const k of Object.keys(v).sort()) walk(v[k], depth + 1);
  };
  walk(value, 0);
  return { terms, length };
}
var postingKey = (term, doc) => `t ${term} ${doc}`;
var docKey = (doc) => `d ${doc}`;
var keyKey = (key) => `k ${key}`;
var PeerPigeonPages = class {
  constructor(room, blobs, options) {
    this.key = null;
    this.root = null;
    /** Pages and chunks by hash: they never change, so once read they are kept (a few hundred at most). */
    this.cache = /* @__PURE__ */ new Map();
    /** Pages being read now: asked for twice, read once. */
    this.reading = /* @__PURE__ */ new Map();
    this.writing = Promise.resolve();
    const name = String(options?.name ?? "").trim();
    if (!name) throw new Error("A pages store needs a name");
    this.name = name;
    this.room = room;
    this.blobs = blobs;
    this.passphrase = String(options.passphrase ?? "");
    this.secret = String(options.secret ?? "");
    this.encrypted = !!(this.passphrase || this.secret);
    this.pageBytes = Math.max(4096, Math.min(12e4, Number(options.pageBytes) || DEFAULT_PAGE_BYTES));
    this.wantSearch = options.search !== false;
    this.textOf = typeof options.text === "function" ? options.text : (_key, value) => value;
    this.lease = options.lease === true;
  }
  // ---------------------------------------------------------------- sealing
  async cryptoKey() {
    if (this.key) return this.key;
    if (this.secret) {
      const raw = await subtle().digest("SHA-256", enc.encode(`peerpigeon-pages-key-v1|${this.name}|${this.secret}`));
      this.key = await subtle().importKey("raw", raw, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
      return this.key;
    }
    const base = await subtle().importKey("raw", enc.encode(this.passphrase), "PBKDF2", false, ["deriveKey"]);
    this.key = await subtle().deriveKey(
      { name: "PBKDF2", hash: "SHA-256", salt: enc.encode(`peerpigeon-pages-v1|${this.name}`), iterations: 21e4 },
      base,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
    return this.key;
  }
  /** What leaves this device: the JSON, or (with a passphrase) its ciphertext with its IV in front. */
  async seal(value) {
    const plain = enc.encode(JSON.stringify(value));
    if (!this.encrypted) return plain;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await subtle().encrypt({ name: "AES-GCM", iv }, await this.cryptoKey(), plain));
    const out = new Uint8Array(12 + ct.length);
    out.set(iv);
    out.set(ct, 12);
    return out;
  }
  async open(bytes) {
    if (!this.encrypted) return JSON.parse(dec.decode(bytes));
    if (bytes.length < 29) throw new Error("Not this pages store\u2019s data");
    try {
      const plain = await subtle().decrypt({ name: "AES-GCM", iv: bytes.subarray(0, 12) }, await this.cryptoKey(), bytes.subarray(12));
      return JSON.parse(dec.decode(plain));
    } catch {
      throw new Error("This pages store can\u2019t be read with that passphrase");
    }
  }
  // ---------------------------------------------------------------- blobs and the root
  async putObject(value) {
    const bytes = await this.seal(value);
    const h = hex(await subtle().digest("SHA-256", bytes));
    let took = 0;
    for (let attempt = 0; attempt < PUT_TRIES && !took; attempt++) {
      if (attempt) await new Promise((r) => setTimeout(r, 1e3 * attempt));
      took = await this.blobs.putBlob(bytes, this.lease ? { lease: true } : void 0).catch((e) => {
        if (/at most/.test(String(e?.message))) throw new Error("An entry is too big for a page of the pages store (about 150 KB at most)");
        return 0;
      });
    }
    if (!took) throw new Error("No storage server took a page of the pages store: try again once they are linked");
    this.cache.set(h, value);
    return h;
  }
  async getObject(h) {
    const kept = this.cache.get(h);
    if (kept !== void 0) {
      this.cache.delete(h);
      this.cache.set(h, kept);
      return kept;
    }
    let read = this.reading.get(h);
    if (!read) {
      read = (async () => {
        const bytes = await this.blobs.getBlob(h);
        if (!bytes) throw new Error("A page of the pages could not be found on the mesh just now");
        const value = await this.open(bytes);
        this.cache.set(h, value);
        if (this.cache.size > 1024) this.cache.delete(this.cache.keys().next().value);
        return value;
      })().finally(() => this.reading.delete(h));
      this.reading.set(h, read);
    }
    return await read;
  }
  /** Pages wanted soon, asked for now (in the background): the read waits on them only if it gets there first. */
  readAhead(hashes) {
    for (const h of hashes) if (!this.cache.has(h) && !this.reading.has(h)) void this.getObject(h).catch(() => {
    });
  }
  /** The pages store's root, as the storage servers have it now (a new pages store: an empty one). */
  async load() {
    const rec = await this.room.fetch?.("public", ROOT_KEY).catch(() => null) ?? await this.room.get("public", ROOT_KEY).catch(() => null);
    const raw = rec?.value;
    if (!raw) {
      this.root = emptyRoot(this.wantSearch);
      return this;
    }
    if (!!raw.enc !== this.encrypted) throw new Error(raw.enc ? "This pages store is encrypted: open it with its passphrase" : "This pages store isn\u2019t encrypted: open it without a passphrase");
    const root = raw.enc ? await this.open(unb64(String(raw.d ?? ""))) : raw.root;
    if (!root || root.kind !== "peerpigeon-pages" || root.v !== 1) throw new Error("Not a pages store");
    this.root = root;
    return this;
  }
  /**
   * Every page and chunk the pages store's root names, renewed on the servers (a pages store with a lease): resolves
   * with how many. Whether they could all be read is checked too: false when one is gone.
   */
  async renew() {
    if (!this.lease || !this.blobs.renewBlobs) return { renewed: 0, whole: true };
    const root = await this.rootNow();
    const hashes = [];
    let whole = true;
    for (const tree of [root.trees.d, root.trees.i]) {
      for (const c of tree.chunks) {
        hashes.push(c.h);
        try {
          for (const p of (await this.getObject(c.h)).pages) hashes.push(p.h);
        } catch {
          whole = false;
        }
      }
    }
    await this.blobs.renewBlobs(hashes);
    return { renewed: hashes.length, whole };
  }
  /** Starts the pages store again, empty (its pages gone from the servers): written by the next change. */
  startOver() {
    this.root = emptyRoot(this.wantSearch);
    this.cache.clear();
  }
  async rootNow() {
    if (!this.root) await this.load();
    return this.root;
  }
  async saveRoot(root) {
    root.at = Date.now();
    const value = this.encrypted ? { v: 1, enc: true, d: b64(await this.seal(root)) } : { v: 1, enc: false, root };
    await this.room.put("public", ROOT_KEY, value, { waitForServers: true });
    this.root = root;
  }
  // ---------------------------------------------------------------- reading a tree
  async pagesOf(tree) {
    const all = [];
    for (const c of tree.chunks) all.push(...(await this.getObject(c.h)).pages);
    return all;
  }
  /** The page a key belongs on, and its entries. */
  async pageFor(tree, key) {
    if (!tree.chunks.length) return null;
    const chunk = await this.getObject(tree.chunks[spot(tree.chunks, key, (c) => c.first)].h);
    if (!chunk.pages.length) return null;
    return (await this.getObject(chunk.pages[spot(chunk.pages, key, (p) => p.first)].h)).e;
  }
  async treeGet(tree, key) {
    const e = await this.pageFor(tree, key);
    if (!e) return void 0;
    const i = find(e, key);
    return i >= 0 ? e[i][1] : void 0;
  }
  /** Entries in key order from where a range starts, across pages, as long as `go` says so. */
  async *treeScan(tree, range) {
    if (!tree.chunks.length) return;
    const from = range.gte ?? range.gt ?? range.prefix ?? "";
    const before = (k) => range.gte !== void 0 && k < range.gte || range.gt !== void 0 && k <= range.gt || range.prefix !== void 0 && k < range.prefix;
    const after = (k) => range.lte !== void 0 && k > range.lte || range.lt !== void 0 && k >= range.lt || range.prefix !== void 0 && !k.startsWith(range.prefix) && k > range.prefix;
    let n = 0;
    for (let c = spot(tree.chunks, from, (x) => x.first); c < tree.chunks.length; c++) {
      const pages = (await this.getObject(tree.chunks[c].h)).pages;
      for (let p = c === spot(tree.chunks, from, (x) => x.first) ? spot(pages, from, (x) => x.first) : 0; p < pages.length; p++) {
        this.readAhead(pages.slice(p + 1, p + 1 + READ_AHEAD).map((x) => x.h));
        const e = (await this.getObject(pages[p].h)).e;
        let i = 0;
        if (from) {
          const at = find(e, from);
          i = at >= 0 ? at : -at - 1;
        }
        for (; i < e.length; i++) {
          const k = e[i][0];
          if (before(k)) continue;
          if (after(k)) return;
          yield e[i];
          if (range.limit && n + 1 >= range.limit) return;
          if (++n % 2e3 === 0) await turn();
        }
      }
    }
  }
  // ---------------------------------------------------------------- changing a tree
  /**
   * Changes (sorted by key, one per key) made to a tree: each page they land on is merged with them and
   * written again as one or more pages; the pages they don't touch stay as they are.
   */
  async treeApply(tree, changes, progress) {
    if (!changes.length) return tree;
    const old = await this.pagesOf(tree);
    const out = [];
    let c = 0, n = tree.n, written = 0;
    const writes = [];
    let lanes = 0;
    const write = async (entries, into) => {
      const ref = { h: "", first: entries[0][0], n: entries.length, size: 0 };
      into.push(ref);
      const job = (async () => {
        while (lanes >= LANES) await turn();
        lanes++;
        try {
          ref.h = await this.putObject({ e: entries });
        } finally {
          lanes--;
        }
        progress?.(++written);
      })();
      writes.push(job);
    };
    const cut = async (entries, into) => {
      let start = 0, bytes = 0;
      for (let i = 0; i < entries.length; i++) {
        const s = sizeOf(entries[i]);
        if (bytes + s > this.pageBytes && i > start) {
          await write(entries.slice(start, i), into);
          start = i;
          bytes = 0;
        }
        bytes += s;
        if (i % 1e3 === 0) await turn();
      }
      if (start < entries.length) await write(entries.slice(start), into);
    };
    if (!old.length) {
      const entries = [];
      for (let i = 0; i < changes.length; i++) {
        if (changes[i][1] !== void 0) entries.push(changes[i]);
        if (i % 5e4 === 0) await turn();
      }
      n = entries.length;
      if (entries.length) await cut(entries, out);
    } else {
      for (let p = 0; p < old.length; p++) {
        const next = p + 1 < old.length ? old[p + 1].first : null;
        const mine = [];
        while (c < changes.length && (next === null || changes[c][0] < next)) mine.push(changes[c++]);
        if (!mine.length) {
          out.push(old[p]);
          continue;
        }
        const was = (await this.getObject(old[p].h)).e;
        const merged = [];
        let i = 0, j = 0;
        while (i < was.length || j < mine.length) {
          if (j >= mine.length || i < was.length && was[i][0] < mine[j][0]) {
            merged.push(was[i++]);
            continue;
          }
          if (i < was.length && was[i][0] === mine[j][0]) {
            i++;
            n--;
          }
          const [k, v] = mine[j++];
          if (v !== void 0) {
            merged.push([k, v]);
            n++;
          }
        }
        if (merged.length) await cut(merged, out);
        await turn();
      }
    }
    await Promise.all(writes);
    const chunks = [];
    const oldChunks = /* @__PURE__ */ new Map();
    for (const ch of tree.chunks) oldChunks.set((await this.getObject(ch.h)).pages.map((x) => x.h).join(","), ch);
    for (let i = 0; i < out.length; i += PAGES_PER_CHUNK) {
      const pages = out.slice(i, i + PAGES_PER_CHUNK);
      const same = oldChunks.get(pages.map((x) => x.h).join(","));
      chunks.push(same ?? { h: await this.putObject({ pages }), first: pages[0].first, pages: pages.length, n: pages.reduce((a, x) => a + x.n, 0) });
    }
    return { chunks, n };
  }
  /** One write at a time: each starts from the root the last one left. */
  serial(f) {
    const run = this.writing.then(f, f);
    this.writing = run.catch(() => {
    });
    return run;
  }
  // ---------------------------------------------------------------- what an app uses
  /** How big the pages store is. */
  async stats() {
    const r = await this.rootNow();
    const pages = (t) => t.chunks.reduce((a, c) => a + c.pages, 0);
    return { entries: r.trees.d.n, pages: pages(r.trees.d), indexEntries: r.trees.i.n, indexPages: pages(r.trees.i), encrypted: this.encrypted, search: r.search, updatedAt: r.at };
  }
  /** One entry's value (undefined: no such key). */
  async get(key) {
    return await this.treeGet((await this.rootNow()).trees.d, String(key));
  }
  /** Entries in key order: between keys, or starting with a prefix. */
  async *range(range = {}) {
    for await (const e of this.treeScan((await this.rootNow()).trees.d, range)) yield e;
  }
  /** Several entries' values at once (their pages read side by side), in the order asked. */
  async getMany(keys) {
    return inLanes(keys.map(String), READ_LANES, (k) => this.get(k));
  }
  async set(key, value) {
    await this.setMany([[key, value]]);
  }
  async delete(key) {
    await this.setMany([[key, void 0]]);
  }
  /**
   * Many entries at once (an import): [key, value] pairs, or an object of them; a value of undefined
   * deletes its key. Much faster than one at a time: each page is written once.
   */
  setMany(entries, onProgress) {
    return this.serial(async () => {
      const list = [];
      const iter = typeof entries[Symbol.iterator] === "function" ? entries : Object.entries(entries);
      for (const [k, v] of iter) {
        if (typeof k !== "string") throw new Error("A key is a string");
        list.push([k, v === void 0 ? void 0 : JSON.parse(JSON.stringify(v))]);
      }
      const changes = await sortChanges(list);
      const root = JSON.parse(JSON.stringify(await this.rootNow()));
      if (root.search && root.trees.d.n && root.index !== 2) throw new Error("This pages store was made by an earlier version: import it again under a new name");
      const total = changes.length;
      let pagesWritten = 0;
      const index = [];
      if (root.search) {
        const fresh = !root.trees.d.n;
        for (let i = 0; i < changes.length; i++) {
          const [key, value] = changes[i];
          let doc;
          if (!fresh) {
            const had = await this.treeGet(root.trees.d, key);
            doc = had === void 0 ? void 0 : await this.treeGet(root.trees.i, keyKey(key));
            if (had !== void 0 && doc) {
              const { terms, length } = wordsOf(this.textOf(key, had));
              for (const t of terms.keys()) index.push([postingKey(t, doc), void 0]);
              root.docs--;
              root.words -= length;
              if (value === void 0) {
                index.push([docKey(doc), void 0], [keyKey(key), void 0]);
              }
            }
          }
          if (value !== void 0) {
            doc ?? (doc = (root.nextDoc++).toString(36));
            const { terms, length } = wordsOf(this.textOf(key, value));
            for (const [t, at] of terms) index.push([postingKey(t, doc), [length, ...at]]);
            index.push([docKey(doc), [key, length]], [keyKey(key), doc]);
            root.docs++;
            root.words += length;
          }
          if (i % 100 === 0) {
            onProgress?.({ done: i, total, stage: "indexing" });
            await turn();
          }
        }
      }
      onProgress?.({ done: 0, total, stage: "writing" });
      root.trees.d = await this.treeApply(root.trees.d, changes, () => onProgress?.({ done: ++pagesWritten, total, stage: "writing" }));
      if (index.length) {
        const merged = await sortChanges(index);
        root.trees.i = await this.treeApply(root.trees.i, merged, () => onProgress?.({ done: ++pagesWritten, total, stage: "writing" }));
      }
      await this.saveRoot(root);
      onProgress?.({ done: total, total, stage: "writing" });
      return { written: total, pages: pagesWritten };
    });
  }
  /**
   * Full text search. Words must all be there (in any order); "a phrase" in quotes must be there as
   * written; a word ending in * matches every word starting with it (lov*). Best first (BM25).
   */
  async search(query, options = {}) {
    const started = Date.now();
    const root = await this.rootNow();
    if (!root.search) throw new Error("This pages store isn\u2019t indexed for search");
    const limit = Math.max(1, Math.min(1e3, options.limit ?? 20));
    const clauses = [];
    for (const m of String(query ?? "").matchAll(/"([^"]*)"|(\S+)/g)) {
      if (m[1] !== void 0) {
        const terms2 = pagesWords(m[1]);
        if (terms2.length) clauses.push({ kind: terms2.length > 1 ? "phrase" : "word", terms: terms2 });
        continue;
      }
      const raw = m[2];
      const star = raw.endsWith("*");
      const terms = pagesWords(star ? raw.slice(0, -1) : raw);
      if (!terms.length) continue;
      if (star) {
        clauses.push(...terms.slice(0, -1).map((t) => ({ kind: "word", terms: [t] })));
        clauses.push({ kind: "prefix", terms: [terms[terms.length - 1]] });
      } else clauses.push(...terms.map((t) => ({ kind: "word", terms: [t] })));
    }
    if (!clauses.length) return { hits: [], total: 0, ms: Date.now() - started };
    const tree = root.trees.i;
    const withLength = root.index === 2;
    const lengths = /* @__PURE__ */ new Map();
    const postings = async (term, prefix) => {
      const out = /* @__PURE__ */ new Map();
      for await (const [k, v] of this.treeScan(tree, { prefix: prefix ? `t ${term}` : `t ${term} ` })) {
        const doc = k.slice(k.lastIndexOf(" ") + 1);
        let at = v;
        if (withLength) {
          lengths.set(doc, at[0]);
          at = at.slice(1);
        }
        const had = out.get(doc);
        if (had) had.push(...at);
        else out.set(doc, [...at]);
      }
      return out;
    };
    const scored = [];
    let docs = null;
    const perClause = [];
    for (const c of clauses) {
      let hits2;
      if (c.kind === "phrase") {
        const lists = [];
        for (const t of c.terms) lists.push(await postings(t, false));
        hits2 = /* @__PURE__ */ new Map();
        for (const [doc, first] of lists[0]) {
          if (!lists.every((l) => l.has(doc))) continue;
          const sets = lists.map((l) => new Set(l.get(doc)));
          const at = first.filter((p) => sets.every((s, i) => s.has(p + i)));
          if (at.length) hits2.set(doc, at);
        }
      } else hits2 = await postings(c.terms[0], c.kind === "prefix");
      perClause.push({ tf: new Map([...hits2].map(([d, p]) => [d, p.length])), df: hits2.size });
      const was = docs;
      docs = was ? new Map([...was.entries()].filter((x) => hits2.has(x[0]))) : hits2;
      if (!docs.size) break;
      await turn();
    }
    const found = docs ? [...docs.keys()] : [];
    for (const doc of found) scored.push({ doc, tf: perClause.map((x) => x.tf.get(doc) ?? 0), df: perClause.map((x) => x.df) });
    const N = Math.max(1, root.docs);
    const avg = root.words / N || 1;
    if (!withLength) {
      const ds = await inLanes(scored, READ_LANES, (x) => this.treeGet(tree, docKey(x.doc)));
      scored.forEach((x, i) => {
        if (ds[i]) lengths.set(x.doc, ds[i][1]);
      });
    }
    const ranked = [];
    for (let i = 0; i < scored.length; i++) {
      const s = scored[i];
      const len = lengths.get(s.doc) || 1;
      let score = 0;
      for (let j = 0; j < s.tf.length; j++) {
        const idf = Math.log(1 + (N - s.df[j] + 0.5) / (s.df[j] + 0.5));
        score += idf * (s.tf[j] * (BM25_K1 + 1)) / (s.tf[j] + BM25_K1 * (1 - BM25_B + BM25_B * len / avg));
      }
      ranked.push({ doc: s.doc, score });
      if (i % 5e3 === 0) await turn();
    }
    ranked.sort((a, b) => b.score - a.score || parseInt(a.doc, 36) - parseInt(b.doc, 36));
    const top = ranked.slice(0, limit);
    const keys = await inLanes(top, READ_LANES, async (r) => (await this.treeGet(tree, docKey(r.doc)))?.[0]);
    const hits = top.map((r, i) => ({ key: keys[i], score: r.score })).filter((h) => typeof h.key === "string");
    if (options.values !== false) {
      const values = await inLanes(hits, READ_LANES, (h) => this.get(h.key));
      hits.forEach((h, i) => {
        h.value = values[i];
      });
    }
    return { hits, total: ranked.length, ms: Date.now() - started };
  }
};

// src/wrote.ts
var import_unsea2 = require("unsea");
var WROTE = "pp-wrote-v1";
var PAGE_BYTES = 4 * 1024;
var DAY_MS2 = 24 * 60 * 6e4;
var TRIES = 6;
var FRESH_MS = 6e4;
var MAX_READERS = 200;
var digest = async (text) => new Uint8Array(await subtle().digest("SHA-256", new TextEncoder().encode(text)));
var hexOf = async (text) => [...await digest(text)].map((x) => x.toString(16).padStart(2, "0")).join("");
var wroteHash = async (text) => btoa(String.fromCharCode(...await digest(text))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
var wroteRoomOf = (pub, qpub) => hexOf(`pp-wrote-room-v1:${pub}:${qpub}`);
var wroteSlotOf = (room) => hexOf(`pp-wrote-root-v1:${room}`);
var tag = null;
var wroteTag = () => tag ?? (tag = hexOf("pp-wrote-tag-v1").then((h) => h.slice(0, 16)));
var wroteSlotKey = (room, slot) => wroteHash(`pp-wrote-slot-v1:${room}:${slot}`);
var wroteText = (r) => JSON.stringify([WROTE, r.pub, r.qpub, r.seq, r.prev, r.near, r.root]);
function isWroteKeys(k) {
  const v = k;
  return !!v && [v.pub, v.priv, v.qpub, v.qpriv].every((x) => typeof x === "string" && x.length > 0);
}
async function wroteRootOf(rec) {
  try {
    const r = rec?.blob;
    if (!rec || !r || r.pp !== WROTE || typeof r.pub !== "string" || typeof r.qpub !== "string" || !r.pub || !r.qpub || typeof r.qsig !== "string" || typeof r.near !== "string") return null;
    if (r.near && (!/^[0-9a-f]{16}$/.test(r.near) || r.prev !== 0)) return null;
    if (!Number.isSafeInteger(r.seq) || !Number.isSafeInteger(r.prev) || r.prev < 0 || r.seq <= r.prev || rec.at !== r.seq) return null;
    if (rec.tag !== await wroteTag() || rec.room !== await wroteRoomOf(r.pub, r.qpub) || rec.slot !== await wroteSlotOf(rec.room)) return null;
    if (!r.qsig.startsWith("pq1.")) return null;
    return await (0, import_unsea2.verifyMessage)(wroteText(r), r.qsig, { pub: r.pub, qpub: r.qpub }) ? r : null;
  } catch {
    return null;
  }
}
function noServers(cache) {
  return {
    cache,
    on: () => () => {
    },
    keep: () => {
    },
    renewBlobs: async () => {
    },
    putBlob: async () => 0,
    getEach: async () => ({ asked: 0, answers: [] }),
    putEach: async () => [],
    getBlob: async (hash) => {
      const s = await cache.get(await blobAddress(hash)).catch(() => null);
      return s ? openBlob(hash, s) : null;
    }
  };
}
function firstOf(asks) {
  return new Promise((resolve) => {
    let open = asks.length;
    if (!open) resolve(null);
    for (const a of asks) void a.catch(() => null).then((v) => {
      if (v !== null) resolve(v);
      else if (--open === 0) resolve(null);
    });
  });
}
var MAX_NEAR = 4;
var READING_MS = 1500;
var WroteList = class {
  constructor(link, pub, qpub) {
    this.link = link;
    this.pub = pub;
    this.qpub = qpub;
    /** The newest root seen (never gone back from: §20.6), and its record's place. */
    this.current = null;
    this.place = null;
    this.keys = null;
    this.readAt = 0;
    this.reading = null;
    this.readNext = null;
    /** Entries not yet seen in a root from the servers, by K. */
    this.waiting = /* @__PURE__ */ new Map();
    this.writing = null;
    this.writeAgain = null;
    this.renewedAt = 0;
    this.refused = false;
    /** The root a write under way started from. */
    this.base = 0;
    /** Bytes of roots sent (for measuring). */
    this.sent = 0;
    // ---------------------------------------------------------------- the mesh (§20.10)
    /** Roots of this writer's devices that were away from the servers, by `near`, the newest last. */
    this.nears = /* @__PURE__ */ new Map();
    this.meshes = /* @__PURE__ */ new Set();
    this.meshReads = 0;
    this.meshDone = [];
    /** This device's own list of what the servers have not been seen to have: its pages, kept while it is used. */
    this.ownPages = /* @__PURE__ */ new Map();
    this.nearId = [...globalThis.crypto.getRandomValues(new Uint8Array(8))].map((x) => x.toString(16).padStart(2, "0")).join("");
    this.nearPages = null;
    this.nearRoot = null;
    this.nearHas = /* @__PURE__ */ new Map();
    this.makingNear = Promise.resolve();
    this.nearMade = 0;
    const room = {
      get: async () => this.current ? { value: { v: 1, enc: false, root: this.current.root } } : null,
      put: async (_space, _key, value) => this.putRoot(value.root)
    };
    this.pages = new PeerPigeonPages(room, this.blobs(), { name: `peerpigeon-wrote:${pub}`, search: false, pageBytes: PAGE_BYTES, lease: true });
  }
  where() {
    return this.place ?? (this.place = wroteRoomOf(this.pub, this.qpub).then(async (room) => ({ room, slot: await wroteSlotOf(room) })));
  }
  /** Pages from the link (this page's own, its neighbours', the servers'), or from the peer asked now. */
  blobs() {
    return {
      putBlob: (b, o) => this.link.putBlob(b, o),
      renewBlobs: (h) => this.link.renewBlobs(h),
      getBlob: async (hash) => {
        const address = await blobAddress(hash), list = (await this.where()).room;
        return firstOf([
          this.link.getBlob(hash),
          ...[...this.meshes].map(async ({ mesh, peer }) => {
            const sealed = (await mesh.ask(peer, list, { addrs: [address] }))?.blobs?.[address];
            const bytes = sealed ? await openBlob(hash, sealed) : null;
            if (bytes) void this.link.cache.put(address, sealed).catch(() => {
            });
            return bytes;
          })
        ]);
      }
    };
  }
  reader(root) {
    return new PeerPigeonPages({ get: async () => ({ value: { v: 1, enc: false, root: root.root } }), put: async () => {
    } }, this.blobs(), { name: `peerpigeon-wrote:${this.pub}`, search: false, pageBytes: PAGE_BYTES });
  }
  /** A root a peer gave: kept when it holds and is newer than the one had. */
  async takeGiven(rec) {
    const r = await wroteRootOf(rec);
    if (!r || r.pub !== this.pub || r.qpub !== this.qpub) return;
    if (!r.near) {
      await this.take(r);
      return;
    }
    if ((this.nears.get(r.near)?.root.seq ?? -1) >= r.seq) return;
    const { room, slot, tag: tag2, at, blob } = rec;
    this.nears.delete(r.near);
    this.nears.set(r.near, { rec: { room, slot, tag: tag2, at, blob }, root: r, pages: await this.reader(r).load() });
    while (this.nears.size > MAX_NEAR) this.nears.delete(this.nears.keys().next().value);
  }
  /** Whether any root had so far proves it. */
  async had(ok, k) {
    if (this.current && ok(await this.entry(k).catch(() => void 0))) return true;
    for (const { pages } of [...this.nears.values()].reverse()) if (ok(await this.entry(k, pages).catch(() => void 0))) return true;
    return false;
  }
  /** Asks the mesh, the peer nearest the change first, until one's list proves it. */
  async fromMesh(mesh, ok, k) {
    const list = (await this.where()).room;
    this.meshReads++;
    try {
      for (const peer of mesh.peers) {
        const have = { ...this.current ? { "": this.current.seq } : {} };
        for (const [near, n] of this.nears) have[near] = n.root.seq;
        const given = await mesh.ask(peer, list, { have }).catch(() => null);
        if (!given) continue;
        for (const rec of (given.roots ?? []).slice(0, MAX_NEAR + 1)) await this.takeGiven(rec);
        const at = { mesh, peer };
        this.meshes.add(at);
        try {
          if (await this.had(ok, k)) return true;
        } finally {
          this.meshes.delete(at);
        }
      }
      return false;
    } finally {
      if (--this.meshReads === 0) for (const done of this.meshDone.splice(0)) done();
    }
  }
  /** What this node has of the list that is newer than `have`, for a peer that asks. */
  async give(have = {}) {
    if (this.meshReads) await Promise.race([new Promise((r) => this.meshDone.push(r)), new Promise((r) => setTimeout(r, READING_MS))]);
    if (this.keys) await this.makeNear();
    const newer = (near, seq) => !(typeof have[near] === "number" && have[near] >= seq);
    const out = [];
    if (this.current && newer("", this.current.seq)) out.push(await this.record(this.current));
    for (const n of this.nears.values()) if (newer(n.root.near, n.root.seq)) out.push(n.rec);
    return out;
  }
  /** Whether this node has anything of it to give. */
  get held() {
    return !!this.current || this.nears.size > 0 || this.waiting.size > 0;
  }
  /** A page of this device's own list, as sealed. */
  page(address) {
    return this.ownPages.get(address);
  }
  async record(root) {
    const { room, slot } = await this.where();
    return { room, slot, tag: await wroteTag(), at: root.seq, blob: root };
  }
  makeNear() {
    return this.makingNear = this.makingNear.catch(() => {
    }).then(async () => {
      const keys = this.keys;
      const items = [...this.waiting.values()].filter((i) => this.nearHas.get(i.k)?.v !== i.v);
      if (!keys || !items.length) return;
      this.nearPages ?? (this.nearPages = new PeerPigeonPages({
        get: async () => this.nearRoot ? { value: { v: 1, enc: false, root: this.nearRoot } } : null,
        put: async (_s, _k, value) => {
          this.nearRoot = value.root;
        }
      }, {
        putBlob: async (bytes) => {
          const { address, sealed } = await sealBlob(bytes);
          this.ownPages.set(address, sealed);
          return 1;
        },
        getBlob: async (hash) => {
          const s = this.ownPages.get(await blobAddress(hash));
          return s ? openBlob(hash, s) : null;
        },
        // Told every page still used: the others go.
        renewBlobs: async (hashes) => {
          const used = new Set(await Promise.all(hashes.map(blobAddress)));
          for (const a of [...this.ownPages.keys()]) if (!used.has(a)) this.ownPages.delete(a);
        }
      }, { name: `peerpigeon-wrote:${this.pub}`, search: false, pageBytes: PAGE_BYTES }));
      await this.nearPages.setMany(items.map((i) => [i.k, [i.v, i.at]]));
      for (const i of items) this.nearHas.set(i.k, i);
      if (++this.nearMade % 32 === 0) await this.nearPages.renew();
      const seq = Math.max(Date.now(), (this.nears.get(this.nearId)?.root.seq ?? 0) + 1);
      const bare = { pp: WROTE, pub: this.pub, qpub: this.qpub, seq, prev: 0, near: this.nearId, root: structuredClone(this.nearRoot) };
      const root = { ...bare, qsig: await (0, import_unsea2.signMessage)(wroteText(bare), keys) };
      this.nears.delete(this.nearId);
      this.nears.set(this.nearId, { rec: await this.record(root), root, pages: this.nearPages });
    });
  }
  /** Entries in the list as last read. */
  get seq() {
    return this.current?.seq ?? 0;
  }
  get root() {
    return this.current;
  }
  async size() {
    return this.current ? (await this.pages.stats()).entries : 0;
  }
  async take(root) {
    if (this.current && root.seq <= this.current.seq) return false;
    this.current = root;
    await this.pages.load();
    return true;
  }
  // ---------------------------------------------------------------- reading
  /** The newest root the servers have, asked now; asks made meanwhile share the next one. */
  refresh() {
    if (!this.reading) return this.reading = this.readRoot().finally(() => {
      this.reading = null;
    });
    return this.readNext ?? (this.readNext = this.reading.catch(() => {
    }).then(() => {
      this.readNext = null;
      return this.refresh();
    }));
  }
  async readRoot() {
    const { room, slot } = await this.where();
    const { asked, answers } = await this.link.getEach(room, slot);
    let best = null;
    for (const rec of answers.filter((r) => !!r).sort((a, b) => b.at - a.at)) {
      if (this.current && rec.at <= this.current.seq) break;
      best = await wroteRootOf(rec);
      if (best && !best.near) break;
      best = null;
    }
    if (best) await this.take(best);
    if (this.current && answers.length) {
      this.readAt = Date.now();
      return "ok";
    }
    if (!answers.length) return "unreached";
    return answers.length === asked ? "none" : "unreached";
  }
  async entry(k, pages = this.pages) {
    const e = await pages.get(k);
    return Array.isArray(e) && typeof e[0] === "string" && typeof e[1] === "number" ? e : void 0;
  }
  /**
   * Whether the list holds this entry (§20.6). v null: only that the slot was written at that time (§20.8).
   * mesh: peers to ask too; `first` when the change came from them, else after the servers.
   */
  async holds(k, v, at, mesh) {
    const ok = (e) => !!e && e[1] === at && (v === null || e[0] === v);
    if (this.keys) await this.makeNear().catch(() => {
    });
    if (await this.had(ok, k)) return "proven";
    if (mesh?.first && await this.fromMesh(mesh.via, ok, k)) return "proven";
    const said = await this.fromServers(k, ok, at);
    if (said !== "proven" && mesh && !mesh.first && await this.fromMesh(mesh.via, ok, k)) return "proven";
    return said;
  }
  async fromServers(k, ok, at) {
    try {
      if (this.current && Date.now() - this.readAt < FRESH_MS && this.current.seq > at + FRESH_MS) return "unproven";
      const before = this.seq;
      const now3 = await this.refresh();
      if (this.current && this.seq !== before && ok(await this.entry(k))) return "proven";
      return now3 === "ok" && this.seq >= at ? "unproven" : "unknown";
    } catch {
      return "unknown";
    }
  }
  /** Whether its root has been read (from the servers, or kept from them). */
  get read() {
    return !!this.current;
  }
  // ---------------------------------------------------------------- writing
  /** Writes with these keys from now on (this person's own list). */
  own(keys) {
    if (this.keys) return this;
    this.keys = keys;
    void this.where().then(({ room }) => {
      this.link.on((event) => {
        if (event.type === "servers" && event.room === room && event.servers.length && (this.waiting.size || !this.renewedAt)) void this.flush();
        if (event.type === "changed" && event.rec.room === room && event.rec.at > this.seq) {
          void wroteRootOf(event.rec).then(async (r) => {
            if (r && !r.near && await this.take(r) && this.waiting.size) await this.flush();
          }).catch(() => {
          });
        }
      });
      this.link.keep(room);
    });
    return this;
  }
  /** Whether everything given to add is in the list on the servers as last written. */
  async settled() {
    return !this.waiting.size || await this.flush();
  }
  /** Puts entries in the list; resolves true once a server has the root that holds them. */
  add(items) {
    for (const item of items) {
      const had = this.waiting.get(item.k);
      if (!had || had.at <= item.at) this.waiting.set(item.k, item);
    }
    return this.flush();
  }
  /** Writes what waits, now; changes made during a write go together in the next one. */
  flush() {
    if (!this.keys) return Promise.resolve(false);
    if (!this.writing) return this.writing = this.write().catch(() => false).finally(() => {
      this.writing = null;
    });
    return this.writeAgain ?? (this.writeAgain = this.writing.then(() => {
      this.writeAgain = null;
      return this.flush();
    }));
  }
  async write() {
    let again = false;
    for (let attempt = 0; attempt < TRIES; attempt++) {
      if (attempt > 1) await new Promise((r) => setTimeout(r, Math.random() * 200 * attempt));
      if (await this.refresh() === "unreached") return false;
      const items = [...this.waiting.values()];
      const have = await Promise.all(items.map((i) => this.current ? this.entry(i.k) : void 0));
      const need = [];
      items.forEach((item, i) => {
        const h = have[i];
        if (h && !again && (h[1] > item.at || h[1] === item.at && h[0] === item.v)) {
          if (this.waiting.get(item.k) === item) this.waiting.delete(item.k);
          item.done?.();
        } else need.push(item);
      });
      if (!need.length) {
        this.renew();
        return true;
      }
      this.refused = false;
      this.base = this.seq;
      try {
        await this.pages.setMany(need.map((i) => [i.k, [i.v, i.at]]));
        if (!this.refused) {
          this.renew();
          return true;
        }
        again = true;
      } catch {
      }
    }
    return false;
  }
  async putRoot(root) {
    const keys = this.keys;
    if (!keys) throw new Error("Not this person\u2019s list to write");
    const { room, slot } = await this.where();
    const prev = this.seq;
    if (prev !== this.base) throw new Error("A newer list came meanwhile");
    const seq = Math.max(Date.now(), prev + 1);
    const bare = { pp: WROTE, pub: this.pub, qpub: this.qpub, seq, prev, near: "", root };
    const signed = { ...bare, qsig: await (0, import_unsea2.signMessage)(wroteText(bare), keys) };
    const rec = { room, slot, tag: await wroteTag(), at: seq, blob: signed };
    this.sent += JSON.stringify(rec).length;
    const acks = await this.link.putEach(rec, await hexOf(`pp-wrote-write-v1:${keys.qpriv}`));
    const took = acks.filter((a) => a.ok).length;
    if (acks.some((a) => a.why === "behind")) this.refused = true;
    if (!took) throw new Error("No storage server took the list");
    if (!this.current || seq > this.current.seq) {
      this.current = signed;
      this.readAt = Date.now();
    }
  }
  /** §20.5: the pages' leases start again, once a day at most. */
  renew() {
    if (!this.current || Date.now() - this.renewedAt < DAY_MS2) return;
    this.renewedAt = Date.now();
    void this.renewPages().catch(() => {
      this.renewedAt = 0;
    });
  }
  renewPages() {
    return this.pages.renew();
  }
};
var _WroteBook = class _WroteBook {
  constructor(link) {
    this.link = link;
    this.lists = /* @__PURE__ */ new Map();
    this.mine = /* @__PURE__ */ new Map();
    /** The lists by their room (§20.2), for a peer that asks. */
    this.byRoom = /* @__PURE__ */ new Map();
  }
  static of(link) {
    let b = this.books.get(link);
    if (!b) this.books.set(link, b = new _WroteBook(link));
    return b;
  }
  made(list) {
    void wroteRoomOf(list.pub, list.qpub).then((room) => {
      this.byRoom.set(room, list);
    });
    return list;
  }
  list(room) {
    return this.byRoom.get(room) ?? null;
  }
  /** A page a peer asks for by address, sealed. */
  async page(address) {
    for (const l of this.mine.values()) {
      const p = l.page(address);
      if (p) return p;
    }
    return await this.link.cache.get(address).catch(() => null);
  }
  /** Someone's list, to read. */
  reader(pub, qpub) {
    const id = `${pub}:${qpub}`;
    const own = this.mine.get(id);
    if (own) return own;
    const l = this.lists.get(id) ?? this.made(new WroteList(this.link, pub, qpub));
    this.lists.delete(id);
    this.lists.set(id, l);
    if (this.lists.size > MAX_READERS) {
      const old = this.lists.keys().next().value, gone = this.lists.get(old);
      this.lists.delete(old);
      for (const [room, kept] of this.byRoom) if (kept === gone) this.byRoom.delete(room);
    }
    return l;
  }
  /** One's own list, to write. */
  writer(keys) {
    const id = `${keys.pub}:${keys.qpub}`;
    let l = this.mine.get(id);
    if (!l) {
      l = this.lists.get(id) ?? this.made(new WroteList(this.link, keys.pub, keys.qpub));
      this.lists.delete(id);
      this.mine.set(id, l);
    }
    return l.own(keys);
  }
};
_WroteBook.books = /* @__PURE__ */ new WeakMap();
var WroteBook = _WroteBook;

// src/storage-servers.ts
var STORAGE_SERVER_NETWORK = "peerpigeon-storage";
var STORAGE_SERVER_ROOM = "servers";
var STORAGE_SERVER_ROLE = "storage";
var STORAGE_REPLICAS = 3;
var REQUEST_TIMEOUT_MS = 4e3;
var BLOB_GET_MS = 5e3;
var BLOB_PUT_MS = 8e3;
var BLOB_TRIES = 2;
var PUT_GRACE_MS = 1500;
var SWARM_PEERS = 6;
var SWARM_ASK_MS = 3e3;
var BLOB_SWARM_TYPE = "pp-blob-swarm";
var BYTES_WAIT_MS = 1500;
var BATCH_RECORDS = 64;
var BATCH_BYTES = 96 * 1024;
var LISTING_LOW_WATER = 64 * 1024;
var LISTING_STALL_MS = 3e4;
var SYNC_ANSWER_MS = 4e3;
var SYNC_TRIES = 3;
var SYNC_FULL_MS = 6e4;
var PP = "pp-ss-v1";
async function ownerText(rec) {
  return `pp-ss-owner-v1:${rec.room}:${rec.slot}:${rec.at}:${await sha256Hex(JSON.stringify(rec.blob))}`;
}
async function ownerSigned(rec) {
  if (rec.owner === void 0 && rec.osig === void 0) return true;
  if (typeof rec.owner !== "string" || typeof rec.osig !== "string") return false;
  try {
    return await (0, import_unsea3.verifyMessage)(await ownerText(rec), rec.osig, rec.owner);
  } catch {
    return false;
  }
}
var MAX_BLOB_BYTES = 160 * 1024;
var hexBytes2 = (hex2) => Uint8Array.from(hex2.match(/../g), (h) => parseInt(h, 16));
async function sha256Bytes2(bytes) {
  const digest2 = await subtle().digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest2), (b) => b.toString(16).padStart(2, "0")).join("");
}
async function blobKey(hash) {
  const key = await subtle().importKey("raw", hexBytes2(await sha256Hex(`pp-blob-key-v1:${hash}`)), "AES-GCM", false, ["encrypt", "decrypt"]);
  return { key, iv: hexBytes2(await sha256Hex(`pp-blob-iv-v1:${hash}`)).slice(0, 12) };
}
function blobAddress(hash) {
  return sha256Hex(`pp-blob-addr-v1:${hash}`);
}
async function sealBlob(bytes) {
  const hash = await sha256Bytes2(bytes);
  const { key, iv } = await blobKey(hash);
  const sealed = new Uint8Array(await subtle().encrypt({ name: "AES-GCM", iv }, key, bytes));
  return { hash, address: await blobAddress(hash), sealed };
}
async function openBlob(hash, sealed) {
  try {
    const { key, iv } = await blobKey(hash);
    const bytes = new Uint8Array(await subtle().decrypt({ name: "AES-GCM", iv }, key, sealed));
    return await sha256Bytes2(bytes) === hash ? bytes : null;
  } catch {
    return null;
  }
}
function toB64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(s);
}
function fromB64(text) {
  const s = atob(text);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
async function sha256Hex(text) {
  const digest2 = await subtle().digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest2), (b) => b.toString(16).padStart(2, "0")).join("");
}
function xorDistance(a, b) {
  return BigInt(`0x${a.startsWith("o") ? a.slice(1) : a}`) ^ BigInt(`0x${b.startsWith("o") ? b.slice(1) : b}`);
}
async function ownedRoomOf(owner) {
  return `o${await sha256Hex(`pp-ss-owned-room-v1:${owner}`)}`;
}
function validRoom(v) {
  if (typeof v !== "string") return false;
  const id = v;
  return /^o?[0-9a-f]{64}$/.test(id);
}
function closestIds(target, ids, hashed, count = STORAGE_REPLICAS) {
  return [...ids].filter((id) => hashed.has(id)).map((id) => ({ id, d: xorDistance(hashed.get(id), target) })).sort((x, y) => x.d < y.d ? -1 : x.d > y.d ? 1 : 0).slice(0, count).map((x) => x.id);
}
function soonAfter(asks, wanted) {
  return new Promise((resolve) => {
    const out = asks.map(() => null);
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
var strip = ({ wh: _wh, wl: _wl, ...rec }) => rec;
function isMsg(data) {
  return !!data && typeof data === "object" && data.pp === PP && typeof data.t === "string";
}
function validId(v, len = 64) {
  return typeof v === "string" && v.length === len && /^[0-9a-f]+$/.test(v);
}
function validSlots(v, max = CLEAR_MAX_SLOTS) {
  return Array.isArray(v) && v.length > 0 && v.length <= max && v.every((s) => validId(s));
}
function validRecord(rec) {
  const r = rec;
  return !!r && validRoom(r.room) && validId(r.slot) && validId(r.tag, 16) && Number.isFinite(r.at) && r.blob !== void 0;
}
function batches(items) {
  const out = [];
  let cur = [], bytes = 0;
  for (const item of items) {
    const size = JSON.stringify(item).length;
    if (cur.length && (cur.length >= BATCH_RECORDS || bytes + size > BATCH_BYTES)) {
      out.push(cur);
      cur = [];
      bytes = 0;
    }
    cur.push(item);
    bytes += size;
  }
  if (cur.length) out.push(cur);
  return out;
}
var BLOB_COPY_GAP_MS = 20;
var BLOB_ASK_COUNT = 1e3;
var BLOB_ASK_TRIES = 6;
async function sendLater(node, peerId, msg) {
  for (let wait = 50, spent = 0; spent < 15e3; spent += wait, wait = Math.min(500, wait * 2)) {
    await new Promise((r) => setTimeout(r, wait));
    if (!node.getConnectedPeers().includes(peerId)) return false;
    if (node.sendDirect(peerId, msg) !== null) return true;
  }
  return false;
}
async function sendBytesSoon(node, peerId, meta, bytes) {
  if (node.sendBytes(peerId, meta, bytes)) {
    noBytesTo.get(node)?.delete(peerId);
    return true;
  }
  const until = noBytesTo.get(node)?.get(peerId) ?? 0;
  if (until > Date.now()) return false;
  for (let wait = 10, spent = 0; spent < BYTES_WAIT_MS; spent += wait, wait = Math.min(200, wait * 2)) {
    await new Promise((r) => setTimeout(r, wait));
    if (!node.getConnectedPeers().includes(peerId)) return false;
    if (node.sendBytes(peerId, meta, bytes)) return true;
  }
  let peers = noBytesTo.get(node);
  if (!peers) noBytesTo.set(node, peers = /* @__PURE__ */ new Map());
  peers.set(peerId, Date.now() + NO_BYTES_MS);
  return false;
}
var noBytesTo = /* @__PURE__ */ new WeakMap();
var NO_BYTES_MS = 3e4;
var reqCounter = 0;
var newReq = () => `${Date.now().toString(36)}-${(reqCounter++).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
function race(tasks, stop) {
  return new Promise((resolve) => {
    if (!tasks.length) {
      resolve(null);
      return;
    }
    let open = tasks.length, settled = false;
    for (const task of tasks) {
      void task().catch(() => null).then((v) => {
        if (settled) return;
        if (v !== null && v !== void 0) {
          settled = true;
          stop.done = true;
          resolve(v);
          return;
        }
        if (--open === 0) {
          settled = true;
          resolve(null);
        }
      });
    }
  });
}
var MemoryBlobCache = class {
  constructor(maxBytes = 48 * 1024 * 1024) {
    this.maxBytes = maxBytes;
    this.map = /* @__PURE__ */ new Map();
    this.bytes = 0;
  }
  async get(address) {
    const v = this.map.get(address);
    if (!v) return null;
    this.map.delete(address);
    this.map.set(address, v);
    return v;
  }
  async put(address, sealed) {
    if (this.map.has(address)) return;
    this.map.set(address, sealed);
    this.bytes += sealed.length;
    for (const [k, v] of this.map) {
      if (this.bytes <= this.maxBytes) break;
      this.map.delete(k);
      this.bytes -= v.length;
    }
  }
};
var IndexedDbBlobCache = class {
  constructor(dbName = "peerpigeon-blobs-v1", maxBlobs = 1024) {
    this.dbName = dbName;
    this.maxBlobs = maxBlobs;
    this.db = null;
    this.memory = new MemoryBlobCache(16 * 1024 * 1024);
    this.puts = 0;
  }
  open() {
    return this.db ?? (this.db = new Promise((resolve) => {
      try {
        const req = indexedDB.open(this.dbName, 1);
        req.onupgradeneeded = () => {
          const store = req.result.createObjectStore("b");
          store.createIndex("at", "at");
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    }));
  }
  async get(address) {
    const hit = await this.memory.get(address);
    if (hit) return hit;
    const db = await this.open();
    if (!db) return null;
    const v = await new Promise((resolve) => {
      try {
        const r = db.transaction("b", "readonly").objectStore("b").get(address);
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => resolve(void 0);
      } catch {
        resolve(void 0);
      }
    });
    const sealed = v?.s instanceof Uint8Array ? v.s : v?.s instanceof ArrayBuffer ? new Uint8Array(v.s) : null;
    if (sealed) await this.memory.put(address, sealed);
    return sealed;
  }
  async put(address, sealed) {
    await this.memory.put(address, sealed);
    const db = await this.open();
    if (!db) return;
    await new Promise((resolve) => {
      try {
        const tx = db.transaction("b", "readwrite");
        tx.objectStore("b").put({ s: sealed.slice(), at: Date.now() }, address);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      } catch {
        resolve();
      }
    });
    if (++this.puts % 32 === 0) await this.trim(db);
  }
  /** The oldest go once there are more than maxBlobs. */
  trim(db) {
    return new Promise((resolve) => {
      try {
        const tx = db.transaction("b", "readwrite");
        const store = tx.objectStore("b");
        const count = store.count();
        count.onsuccess = () => {
          let extra = count.result - this.maxBlobs;
          if (extra <= 0) return;
          const cursor = store.index("at").openKeyCursor();
          cursor.onsuccess = () => {
            const c = cursor.result;
            if (!c || extra-- <= 0) return;
            store.delete(c.primaryKey);
            c.continue();
          };
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      } catch {
        resolve();
      }
    });
  }
};
function defaultBlobCache() {
  return typeof indexedDB !== "undefined" ? new IndexedDbBlobCache() : new MemoryBlobCache();
}
var StorageServerLink = class {
  constructor(node) {
    this.node = node;
    this.hashed = /* @__PURE__ */ new Map();
    this.pending = /* @__PURE__ */ new Map();
    /** Servers that have sent us bytes (a blob, as bytes): they read them too. */
    this.readsBytes = /* @__PURE__ */ new Set();
    this.listings = /* @__PURE__ */ new Map();
    this.rooms = /* @__PURE__ */ new Map();
    this.visitors = /* @__PURE__ */ new Map();
    /** This peer's role in its own network (a bot's 'bot'), told to the servers with each watch. */
    this.role = null;
    this.listeners = /* @__PURE__ */ new Set();
    /** Servers whose own numbers this peer follows. */
    this.statsFollowing = /* @__PURE__ */ new Map();
    /** What to call when a follow ends because the link to its server dropped, by server (and room). */
    this.followEnds = /* @__PURE__ */ new Map();
    /** Rooms whose history this peer follows, by server and room. */
    this.following = /* @__PURE__ */ new Map();
    this.timer = null;
    this.closed = false;
    this.refreshing = null;
    this.refreshAgain = false;
    /** Servers that answered this page's recent blob reads, newest first. */
    this.blobHolders = [];
    /** Blob asks in a row that a linked server did not answer at all, by server. */
    this.silent = /* @__PURE__ */ new Map();
    // ---------- the swarm: pages that have had a blob give it to their neighbours
    this.swarmHost = null;
    /** Where this page keeps the blobs it has had (sealed, as the servers keep them). */
    this.cache = defaultBlobCache();
    node.on("message", (m) => {
      if (m.kind === "direct" && m.fromPeerId) this.onMessage(m.fromPeerId, m.data);
    });
    node.on("peerConnected", () => void this.refresh());
    node.on("peerDisconnected", (peerId) => {
      this.failPending(peerId);
      this.endFollowing(peerId);
      void this.refresh();
    });
    node.mesh?.on?.("peer:discovered", () => void this.refresh());
  }
  endFollowing(serverId) {
    for (const [key, end] of [...this.followEnds]) {
      if (key !== serverId && !key.startsWith(`${serverId}:`)) continue;
      this.followEnds.delete(key);
      this.statsFollowing.delete(key);
      this.following.delete(key);
      try {
        end();
      } catch {
      }
    }
  }
  /** The link's own relay socket closed, links kept (PeerPigeonNode.pauseRelay), and back. */
  pauseRelay() {
    this.node.pauseRelay();
  }
  resumeRelay() {
    this.node.resumeRelay();
  }
  async start() {
    await this.node.start();
    this.timer = setInterval(() => void this.refresh(), 2e3);
    this.timer.unref?.();
  }
  async close() {
    this.closed = true;
    if (this.timer) clearInterval(this.timer);
    for (const p of this.pending.values()) {
      clearTimeout(p.timer);
      p.resolve(null);
    }
    this.pending.clear();
    await this.node.destroy().catch(() => {
    });
  }
  on(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  /**
   * Keep this room: link to its closest servers, and hear of changes to it. `visitor` (see visitorOf) lets
   * the servers count the same person once, from visit to visit, though the peer id is new each time.
   */
  keep(room, visitor) {
    if (!this.rooms.has(room)) this.rooms.set(room, []);
    if (visitor) this.visitors.set(room, visitor);
    void this.refresh();
  }
  /** The linked servers that keep this room, closest first. */
  serversFor(room) {
    return this.rooms.get(room) ?? [];
  }
  /** Every server listed in the servers' scope. */
  async knownServers() {
    const ids = /* @__PURE__ */ new Set();
    for (const id of [...this.node.getDiscoveredPeers(), ...this.node.getConnectedPeers()]) {
      if (this.node.getPeerRole(id) === STORAGE_SERVER_ROLE) ids.add(id);
    }
    for (const id of ids) if (!this.hashed.has(id)) this.hashed.set(id, await sha256Hex(id));
    return [...ids];
  }
  /** Looks again at the servers; one asked for while a look is under way runs after it. */
  refresh() {
    if (this.refreshing) {
      this.refreshAgain = true;
      return this.refreshing;
    }
    return this.refreshing = (async () => {
      do {
        this.refreshAgain = false;
        await this.refreshNow().catch(() => {
        });
      } while (this.refreshAgain && !this.closed);
    })().finally(() => {
      this.refreshing = null;
    });
  }
  async refreshNow() {
    if (this.closed) return;
    const known = await this.knownServers();
    const linked = new Set(this.node.getConnectedPeers());
    const wanted = /* @__PURE__ */ new Set();
    for (const [room, before] of this.rooms) {
      const closest = closestIds(room, known, this.hashed);
      for (const id of closest) {
        wanted.add(id);
        if (!linked.has(id)) this.node.connectToPeer(id);
      }
      const now3 = closest.filter((id) => linked.has(id));
      const fresh = now3.filter((id) => !before.includes(id));
      this.rooms.set(room, now3);
      for (const id of fresh) this.send(id, { pp: PP, t: "watch", room, ...this.visitors.has(room) ? { v: this.visitors.get(room) } : {}, ...this.role ? { r: this.role } : {} });
      if (fresh.length || now3.length !== before.length) this.emit({ type: "servers", room, servers: now3 });
    }
  }
  emit(event) {
    for (const l of this.listeners) {
      try {
        l(event);
      } catch {
      }
    }
  }
  send(peerId, msg) {
    if (this.node.sendDirect(peerId, msg) !== null) return true;
    void sendLater(this.node, peerId, msg);
    return true;
  }
  ask(peerId, msg, timeoutMs = REQUEST_TIMEOUT_MS, bytes) {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(msg.req);
        this.listings.delete(msg.req);
        resolve(null);
      }, timeoutMs);
      this.pending.set(msg.req, { resolve, timer, from: peerId });
      if (bytes) {
        void sendBytesSoon(this.node, peerId, msg, bytes).then((ok) => {
          if (!ok) this.send(peerId, { ...msg, d: toB64(bytes) });
        });
        return;
      }
      if (!this.send(peerId, msg)) {
        clearTimeout(timer);
        this.pending.delete(msg.req);
        resolve(null);
      }
    });
  }
  failPending(peerId) {
    for (const [req, p] of this.pending) if (p.from === peerId || p.from === `swarm:${peerId}`) {
      clearTimeout(p.timer);
      this.pending.delete(req);
      this.listings.delete(req);
      p.resolve(null);
    }
  }
  onMessage(from, data) {
    if (!isMsg(data)) return;
    if (data.t === "statsnow") {
      const f = this.statsFollowing.get(from);
      if (f && data.stats && typeof data.stats === "object") {
        try {
          f(data.stats);
        } catch {
        }
      }
      return;
    }
    if (data.t === "roomnow") {
      const f = this.following.get(`${from}:${data.room}`);
      if (f) {
        const one = (v) => unpackPoints(Array.isArray(v) ? [v] : [])[0] ?? null;
        try {
          f({ minute: one(data.minute), five: one(data.five), hour: one(data.hour), day: one(data.day) });
        } catch {
        }
      }
      return;
    }
    if (data.t === "changed") {
      if (validRecord(data.rec)) this.emit({ type: "changed", rec: data.rec });
      return;
    }
    if (data.t === "cleared") {
      if (validRoom(data.room) && validSlots(data.slots) && typeof data.at === "number" && typeof data.sig === "string" && typeof data.by === "string") {
        this.emit({ type: "cleared", server: from, room: data.room, slots: data.slots, at: data.at, sig: data.sig, by: data.by, ...data.erase ? { erase: true } : {}, ...typeof data.qpub === "string" && typeof data.qsig === "string" ? { qpub: data.qpub, qsig: data.qsig } : {} });
      }
      return;
    }
    if (data.t === "listed") {
      const got = this.listings.get(data.req) ?? [];
      got.push(...Array.isArray(data.recs) ? data.recs.filter(validRecord) : []);
      if (data.more) {
        this.listings.set(data.req, got);
        const p2 = this.pending.get(data.req);
        if (p2 && p2.from === from) {
          clearTimeout(p2.timer);
          p2.timer = setTimeout(() => {
            this.pending.delete(data.req);
            this.listings.delete(data.req);
            p2.resolve(null);
          }, REQUEST_TIMEOUT_MS);
        }
        return;
      }
      this.listings.delete(data.req);
      const p = this.pending.get(data.req);
      if (p && p.from === from) {
        clearTimeout(p.timer);
        this.pending.delete(data.req);
        p.resolve({ ...data, recs: got });
      }
      return;
    }
    if (data.t === "ack" || data.t === "got" || data.t === "back" || data.t === "bgot" || data.t === "statsr" || data.t === "revoked" || data.t === "clearr" || data.t === "roomstatsr" || data.t === "roomfollowed" || data.t === "statsfollowed") {
      if ("bytes" in data && data.bytes instanceof Uint8Array) this.readsBytes.add(from);
      const p = this.pending.get(data.req);
      if (p && p.from === from) {
        clearTimeout(p.timer);
        this.pending.delete(data.req);
        p.resolve(data);
      }
    }
  }
  /**
   * Who runs a server, and its stats when `sign` (the owner's signer, given the text to sign) is that
   * owner's. Links to the server first if needed (waiting up to `waitMs`); null if it cannot be reached.
   */
  async serverStats(serverId, sign, waitMs = 6e3, pass) {
    if (!this.node.getConnectedPeers().includes(serverId)) {
      this.node.connectToPeer(serverId);
      const until = Date.now() + waitMs;
      while (!this.node.getConnectedPeers().includes(serverId) && Date.now() < until && !this.closed) await new Promise((r) => setTimeout(r, 100));
      if (!this.node.getConnectedPeers().includes(serverId)) return null;
    }
    const at = Date.now();
    const sig = sign ? await sign(statsText(serverId, at)).catch(() => void 0) : void 0;
    const answer = await this.ask(serverId, { pp: PP, t: "stats", req: newReq(), ...sig ? { at, sig } : {}, ...sig && pass ? { by: pass.by, until: pass.until, gsig: pass.gsig } : {} });
    if (answer?.t !== "statsr") return null;
    const owner = typeof answer.owner === "string" ? answer.owner : null;
    const machine = answer.stats && answer.machine && typeof answer.machine === "object" && !Array.isArray(answer.machine) ? answer.machine : void 0;
    return answer.stats && typeof answer.stats === "object" ? { owner, stats: answer.stats, ...machine ? { machine } : {} } : { owner };
  }
  /**
   * How many were in `room` (a storage room id) from `from` to `to`, as one server saw it, asked as the
   * owner or with the owner's pass (signed the same way as serverStats). Null if it cannot be reached or
   * the ask is refused.
   */
  async roomStats(serverId, room, from, to, sign, pass, waitMs = 6e3) {
    if (!this.node.getConnectedPeers().includes(serverId)) {
      this.node.connectToPeer(serverId);
      const until = Date.now() + waitMs;
      while (!this.node.getConnectedPeers().includes(serverId) && Date.now() < until && !this.closed) await new Promise((r) => setTimeout(r, 100));
      if (!this.node.getConnectedPeers().includes(serverId)) return null;
    }
    const at = Date.now();
    const sig = await sign(statsText(serverId, at)).catch(() => null);
    if (!sig) return null;
    const answer = await this.ask(serverId, { pp: PP, t: "roomstats", req: newReq(), room, from, to, at, sig, ...pass ? { by: pass.by, until: pass.until, gsig: pass.gsig } : {} });
    if (answer?.t !== "roomstatsr" || !answer.ok || typeof answer.step !== "number") return null;
    return { step: answer.step, points: unpackPoints(answer.points) };
  }
  /**
   * Follow a server's own numbers: `onStats` gets them now and again whenever they change. Asked as
   * serverStats is (the owner, or a pass). Resolves to { startedAt, stop }, or null if refused or not
   * reached. Ends by itself when the link to the server drops.
   */
  async followServerStats(serverId, sign, onStats, pass, onEnd, waitMs = 6e3) {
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
    const answer = await this.ask(serverId, { pp: PP, t: "statsfollow", req: newReq(), at, sig, ...pass ? { by: pass.by, until: pass.until, gsig: pass.gsig } : {} });
    if (answer?.t !== "statsfollowed" || !answer.ok) {
      if (this.statsFollowing.get(serverId) === onStats) this.statsFollowing.delete(serverId);
      return null;
    }
    if (onEnd) this.followEnds.set(serverId, onEnd);
    return {
      startedAt: typeof answer.startedAt === "number" ? answer.startedAt : Date.now(),
      stop: () => {
        if (this.statsFollowing.get(serverId) !== onStats) return;
        this.statsFollowing.delete(serverId);
        this.followEnds.delete(serverId);
        this.send(serverId, { pp: PP, t: "statsfollow", req: newReq(), stop: true });
      }
    };
  }
  /**
   * Follow a room's history at a server: after each minute's count, `onNow` gets the room's newest point in
   * each step. Asked as roomStats is (the owner, or a pass). Resolves to a function that stops it, or null
   * if the server refused or could not be reached. Ends by itself when the link to the server drops.
   */
  async followRoomStats(serverId, room, sign, onNow, pass, waitMs = 6e3, onEnd) {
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
    const answer = await this.ask(serverId, { pp: PP, t: "roomfollow", req: newReq(), room, at, sig, ...pass ? { by: pass.by, until: pass.until, gsig: pass.gsig } : {} });
    if (answer?.t !== "roomfollowed" || !answer.ok) {
      if (this.following.get(key) === onNow) this.following.delete(key);
      return null;
    }
    if (onEnd) this.followEnds.set(key, onEnd);
    return () => {
      if (this.following.get(key) !== onNow) return;
      this.following.delete(key);
      this.followEnds.delete(key);
      this.send(serverId, { pp: PP, t: "roomfollow", req: newReq(), room, stop: true });
    };
  }
  /**
   * The owner takes `member`'s pass back at a server (restore: gives it back); `sign` signs as the owner.
   * Resolves true once the server has it, false if it refused or could not be reached.
   */
  async revokePass(serverId, member, sign, restore = false, waitMs = 6e3) {
    if (!this.node.getConnectedPeers().includes(serverId)) {
      this.node.connectToPeer(serverId);
      const until = Date.now() + waitMs;
      while (!this.node.getConnectedPeers().includes(serverId) && Date.now() < until && !this.closed) await new Promise((r) => setTimeout(r, 100));
      if (!this.node.getConnectedPeers().includes(serverId)) return false;
    }
    const at = Date.now();
    const sig = await sign(revokeText(serverId, member, at, restore)).catch(() => null);
    if (!sig) return false;
    const answer = await this.ask(serverId, { pp: PP, t: "revoke", req: newReq(), member, at, sig, ...restore ? { restore: true } : {} });
    return answer?.t === "revoked" && answer.ok === true;
  }
  /** Links to a server if it is not linked yet, waiting up to `waitMs`; whether it is linked. */
  async linkTo(serverId, waitMs) {
    if (this.node.getConnectedPeers().includes(serverId)) return true;
    this.node.connectToPeer(serverId);
    const until = Date.now() + waitMs;
    while (!this.node.getConnectedPeers().includes(serverId) && Date.now() < until && !this.closed) await new Promise((r) => setTimeout(r, 100));
    return this.node.getConnectedPeers().includes(serverId);
  }
  /** Every record one server holds for a room (links to it first if needed); null if it cannot be reached. */
  async listAt(serverId, room, waitMs = 6e3) {
    if (!validRoom(room) || !await this.linkTo(serverId, waitMs)) return null;
    const req = newReq();
    this.listings.set(req, []);
    const answer = await this.ask(serverId, { pp: PP, t: "list", req, room });
    return answer?.t === "listed" ? answer.recs.filter((r) => r.room === room) : null;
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
  async clearAt(serverId, room, slots, sign, waitMs = 6e3, options = {}) {
    const all = [...new Set(slots)];
    if (!validRoom(room) || !validSlots(all, Infinity) || !await this.linkTo(serverId, waitMs)) return null;
    let moved = 0;
    for (let i = 0; i < all.length; i += CLEAR_MAX_SLOTS) {
      const part = all.slice(i, i + CLEAR_MAX_SLOTS);
      const at = Date.now();
      const text = clearText(serverId, room, part, at, !!options.erase);
      const sig = await sign(text).catch(() => null);
      const qsig = options.hybrid ? await options.hybrid.sign(text).catch(() => null) : void 0;
      if (!sig || qsig === null) return null;
      const answer = await this.ask(serverId, {
        pp: PP,
        t: "clear",
        req: newReq(),
        room,
        slots: part,
        at,
        sig,
        ...options.erase ? { erase: true } : {},
        ...options.by ? { by: options.by } : {},
        ...options.hybrid && qsig ? { qpub: options.hybrid.qpub, qsig } : {}
      });
      if (answer?.t !== "clearr" || !answer.ok) return null;
      moved += answer.moved ?? 0;
    }
    return moved;
  }
  /** Writes a record to the servers closest to its room (linking to them if needed): what each answered. */
  async putEach(rec, write) {
    const acks = await soonAfter((await this.serversForBlob(rec.room)).map((id) => this.ask(id, { pp: PP, t: "put", req: newReq(), rec, write })), (a) => a?.t === "ack");
    return acks.map((a) => a?.t === "ack" ? { ok: a.ok, ...a.why ? { why: a.why } : {} } : { ok: false });
  }
  /**
   * A record as each server closest to its room has it (linking to them if needed; the room need not be
   * kept): how many there are to ask, and the answers of those that gave one (null: it has none).
   */
  async getEach(room, slot) {
    const linked = await this.serversForBlob(room);
    const asked = closestIds(room, await this.knownServers(), this.hashed).length;
    const got = await soonAfter(linked.map((id) => this.ask(id, { pp: PP, t: "get", req: newReq(), room, slot })), (a) => a?.t === "got" && !!a.rec);
    const answers = [];
    for (const a of got) if (a?.t === "got") answers.push(a.rec && validRecord(a.rec) && a.rec.room === room && a.rec.slot === slot ? a.rec : null);
    return { asked, answers };
  }
  /** Writes a record to the room's servers; resolves with how many took it. */
  async put(rec, write) {
    return (await this.putAnswers(rec, write)).took;
  }
  /** put, and whether a server refused it for want of its writer's list (§20.12): worth sending again once that is there. */
  async putAnswers(rec, write) {
    const servers = this.serversFor(rec.room);
    const acks = await Promise.all(servers.map((id) => this.ask(id, { pp: PP, t: "put", req: newReq(), rec, write })));
    return {
      took: acks.filter((a) => a?.t === "ack" && a.ok).length,
      unlisted: acks.some((a) => a?.t === "ack" && !a.ok && (a.why === "later" || a.why === "not-proven"))
    };
  }
  /** The newest copy of a record the room's servers hold, or null. */
  async get(room, slot) {
    const answers = await Promise.all(this.serversFor(room).map((id) => this.ask(id, { pp: PP, t: "get", req: newReq(), room, slot })));
    let best = null;
    for (const a of answers) if (a?.t === "got" && a.rec && validRecord(a.rec) && a.rec.slot === slot && (!best || a.rec.at > best.at)) best = a.rec;
    return best;
  }
  /** The servers closest to a blob's address, linked (waits up to `waitMs` for new links). */
  async serversForBlob(address, waitMs = 4e3) {
    const closest = closestIds(address, await this.knownServers(), this.hashed);
    const linked = () => closest.filter((id) => this.node.getConnectedPeers().includes(id));
    for (const id of closest) if (!this.node.getConnectedPeers().includes(id)) this.node.connectToPeer(id);
    const until = Date.now() + waitMs;
    while (!linked().length && closest.length && Date.now() < until) await new Promise((r) => setTimeout(r, 100));
    return linked();
  }
  /** Whether any server is known in the scope (linked or not). */
  async hasServers() {
    return (await this.knownServers()).length > 0;
  }
  /**
   * Keeps content on the servers closest to it; resolves with how many took it. It resolves once one has
   * taken it and the others have had a moment more (the servers pass it on among themselves), not after
   * the slowest: a server whose answer was lost held each piece of a picture up to 20 s.
   */
  async putBlob(bytes, options = {}) {
    if (bytes.length > MAX_BLOB_BYTES) throw new Error(`a blob is at most ${MAX_BLOB_BYTES} bytes`);
    const { address, sealed } = await sealBlob(bytes);
    void this.cache.put(address, sealed).catch(() => {
    });
    const servers = await this.serversForBlob(address);
    if (!servers.length) return 0;
    return new Promise((resolve) => {
      let took = 0, open = servers.length, done = false;
      let grace = null;
      const finish = () => {
        if (!done) {
          done = true;
          if (grace) clearTimeout(grace);
          resolve(took);
        }
      };
      for (const id of servers) {
        void this.putOn(id, address, sealed, options.lease === true).then((ok) => {
          if (ok) {
            took++;
            grace ?? (grace = setTimeout(finish, PUT_GRACE_MS));
          }
          if (--open === 0) finish();
        });
      }
    });
  }
  /**
   * Room pages-store pages still in use (by their content hash, as getBlob takes them): each of their servers
   * starts their time again. Pages put without a lease aren't affected.
   */
  async renewBlobs(hashes) {
    const byServer = /* @__PURE__ */ new Map();
    for (const h of hashes) {
      if (!validId(h)) continue;
      const address = await blobAddress(h);
      for (const id of await this.serversForBlob(address, 0)) {
        let l = byServer.get(id);
        if (!l) byServer.set(id, l = []);
        l.push(address);
      }
    }
    for (const [id, addrs] of byServer) for (let i = 0; i < addrs.length; i += 2e3) this.send(id, { pp: PP, t: "renew", addrs: addrs.slice(i, i + 2e3) });
  }
  /** One server takes a blob: asked again when its answer does not come (a frame lost on the way). */
  async putOn(id, address, sealed, lease = false) {
    for (let attempt = 0; attempt < BLOB_TRIES && !this.closed; attempt++) {
      if (!this.node.getConnectedPeers().includes(id)) return false;
      const req = newReq();
      const a = this.readsBytes.has(id) ? await this.ask(id, { pp: PP, t: "bput", req, addr: address, ...lease ? { lease: 1 } : {} }, BLOB_PUT_MS, sealed) : await this.ask(id, { pp: PP, t: "bput", req, addr: address, d: toB64(sealed), ...lease ? { lease: 1 } : {} }, BLOB_PUT_MS);
      if (a) {
        this.answered(id);
        return a.t === "back" && a.ok;
      }
    }
    this.unanswered(id);
    return false;
  }
  heldBy(id) {
    const at = this.blobHolders.indexOf(id);
    if (at !== 0) {
      if (at > 0) this.blobHolders.splice(at, 1);
      this.blobHolders.unshift(id);
      this.blobHolders.length = Math.min(this.blobHolders.length, 4);
    }
  }
  answered(id) {
    this.silent.delete(id);
  }
  /**
   * A linked server that answers no blob ask, twice over, has a link that only looks alive (after a
   * computer slept, say): it is dropped, so the link is made again (refresh) instead of every piece
   * waiting it out.
   */
  unanswered(id) {
    const n = (this.silent.get(id) ?? 0) + 1;
    this.silent.set(id, n);
    if (n < 2 || !this.node.getConnectedPeers().includes(id)) return;
    this.silent.delete(id);
    try {
      this.node.mesh?.disconnectFromPeer?.(id, "storage_unanswered");
    } catch {
    }
  }
  /** A blob from one server (linking to it first, a while at most); the sealed bytes, or null. */
  async blobFrom(id, address, stop) {
    const linked = () => this.node.getConnectedPeers().includes(id);
    if (!linked()) {
      this.node.connectToPeer(id);
      for (const until = Date.now() + 6e3; !linked() && Date.now() < until && !stop.done; ) await new Promise((r) => setTimeout(r, 100));
    }
    for (let attempt = 0; attempt < BLOB_TRIES && !stop.done && linked(); attempt++) {
      const a = await this.ask(id, { pp: PP, t: "bget", req: newReq(), addr: address, bin: 1 }, BLOB_GET_MS);
      if (!a) continue;
      this.answered(id);
      return a.t !== "bgot" ? null : a.bytes instanceof Uint8Array ? a.bytes : typeof a.d === "string" ? fromB64(a.d) : null;
    }
    if (!stop.done && linked()) this.unanswered(id);
    return null;
  }
  /**
   * Content by its SHA-256, checked; null if nobody has it. From this page's own copy first, else asked
   * of the neighbours (pages that have had it: see swarm) and of the servers at once, the first that has
   * it wins. Then kept here, for this page and for neighbours that ask.
   */
  async getBlob(hash) {
    const address = await blobAddress(hash);
    const kept = await this.cache.get(address).catch(() => null);
    if (kept) {
      const bytes = await openBlob(hash, kept);
      if (bytes) return bytes;
    }
    const stop = { done: false };
    const open = (from) => async (sealed) => {
      const bytes = sealed ? await openBlob(hash, sealed) : null;
      if (bytes) {
        if (from) this.heldBy(from);
        void this.cache.put(address, sealed).catch(() => {
        });
      }
      return bytes;
    };
    const fromPeers = this.swarmPeers().map((peer) => () => this.askPeer(peer, address).then(open(null)));
    const fromServers = async () => {
      for (const until = Date.now() + 4e3; !(await this.knownServers()).length && Date.now() < until && !stop.done; ) {
        await new Promise((r) => setTimeout(r, 200));
      }
      const linkedNow = new Set(this.node.getConnectedPeers());
      const known = await this.knownServers();
      const first = [.../* @__PURE__ */ new Set([...this.blobHolders.filter((id) => linkedNow.has(id)), ...closestIds(address, known, this.hashed)])];
      const found = await race(first.map((id) => () => this.blobFrom(id, address, stop).then(open(id))), stop);
      if (found || stop.done) return found;
      const rest = (await this.knownServers()).filter((id) => !first.includes(id));
      return race(rest.map((id) => () => this.blobFrom(id, address, stop).then(open(id))), stop);
    };
    return race([...fromPeers, fromServers], stop);
  }
  /**
   * Share blobs with the neighbours on the app's own mesh (`host`: the app's node): this page answers
   * their asks for blobs it has had, and asks them as it asks the servers. A blob is sealed by its hash
   * and checked against it on arrival, so a neighbour can neither read one it was not given the hash of
   * nor pass off anything else.
   */
  swarm(host) {
    this.swarmHost = host;
    host.onMessage((from, data) => void this.onSwarm(from, data));
    host.onPeerGone((peerId) => this.failPending(peerId));
  }
  /** The neighbours to ask, a few at most. */
  swarmPeers() {
    return (this.swarmHost?.getConnectedPeers() ?? []).slice(0, SWARM_PEERS);
  }
  askPeer(peer, address) {
    const host = this.swarmHost;
    if (!host) return Promise.resolve(null);
    const req = newReq();
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(req);
        resolve(null);
      }, SWARM_ASK_MS);
      this.pending.set(req, { resolve, timer, from: `swarm:${peer}` });
      if (!host.sendDirect(peer, { __ppType: BLOB_SWARM_TYPE, t: "sget", req, addr: address, bin: 1 })) {
        clearTimeout(timer);
        this.pending.delete(req);
        resolve(null);
      }
    }).then((a) => a?.t !== "bgot" ? null : a.bytes instanceof Uint8Array ? a.bytes : typeof a.d === "string" ? fromB64(a.d) : null);
  }
  async onSwarm(from, data) {
    const host = this.swarmHost;
    if (!host || typeof data.req !== "string" || data.req.length > 64) return;
    if (data.t === "sget") {
      if (!validId(data.addr) || !host.getConnectedPeers().includes(from)) return;
      const sealed = await this.cache.get(data.addr).catch(() => null);
      const meta = { __ppType: BLOB_SWARM_TYPE, t: "shave", req: data.req };
      if (sealed && data.bin && await sendBytesSoon(host, from, meta, sealed)) return;
      try {
        host.sendDirect(from, { ...meta, d: sealed ? toB64(sealed) : null });
      } catch {
      }
      return;
    }
    if (data.t === "shave") {
      const p = this.pending.get(data.req);
      if (!p || p.from !== `swarm:${from}`) return;
      clearTimeout(p.timer);
      this.pending.delete(data.req);
      p.resolve({ pp: PP, t: "bgot", req: data.req, ...data.bytes instanceof Uint8Array ? { bytes: data.bytes } : { d: typeof data.d === "string" ? data.d : null } });
    }
  }
  /**
   * What the room's servers took after the times given (by server: their own clocks, as an earlier answer
   * gave them), of one space (`tag`), the newest copy of each; and each server's time now. A server not in
   * `since`, or one from before `since` existed, answers with everything it holds.
   */
  async listSince(room, tag2, since) {
    const ids = this.serversFor(room);
    const answers = await Promise.all(ids.map((id) => {
      const req = newReq();
      this.listings.set(req, []);
      return this.ask(id, { pp: PP, t: "list", req, room, ...tag2 ? { tag: tag2 } : {}, ...typeof since[id] === "number" ? { since: since[id] } : {} });
    }));
    const best = /* @__PURE__ */ new Map();
    const now3 = {};
    answers.forEach((a, i) => {
      if (a?.t !== "listed") return;
      if (typeof a.now === "number") now3[ids[i]] = a.now;
      for (const r of a.recs) if (r.room === room && (!tag2 || r.tag === tag2) && (best.get(r.slot)?.at ?? -1) < r.at) best.set(r.slot, r);
    });
    return { recs: [...best.values()], now: now3 };
  }
  /** Every record the room's servers hold (of one space, with `tag`), the newest copy of each. */
  async list(room, tag2) {
    const answers = await Promise.all(this.serversFor(room).map((id) => {
      const req = newReq();
      this.listings.set(req, []);
      return this.ask(id, { pp: PP, t: "list", req, room, ...tag2 ? { tag: tag2 } : {} });
    }));
    const best = /* @__PURE__ */ new Map();
    for (const a of answers) {
      if (a?.t !== "listed") continue;
      for (const r of a.recs) if (r.room === room && (!tag2 || r.tag === tag2) && (best.get(r.slot)?.at ?? -1) < r.at) best.set(r.slot, r);
    }
    return [...best.values()];
  }
};
var MemoryServerRecordStore = class {
  constructor() {
    this.byRoom = /* @__PURE__ */ new Map();
    this.blobMap = /* @__PURE__ */ new Map();
    this.leases = /* @__PURE__ */ new Map();
    this.clearedMap = /* @__PURE__ */ new Map();
  }
  async get(room, slot) {
    return this.byRoom.get(room)?.get(slot) ?? null;
  }
  async put(rec) {
    let m = this.byRoom.get(rec.room);
    if (!m) this.byRoom.set(rec.room, m = /* @__PURE__ */ new Map());
    m.set(rec.slot, rec);
  }
  async list(room, tag2) {
    return [...this.byRoom.get(room)?.values() ?? []].filter((r) => !tag2 || r.tag === tag2);
  }
  async rooms() {
    return [...this.byRoom.keys()];
  }
  async getBlob(address) {
    return this.blobMap.get(address) ?? null;
  }
  async putBlob(address, sealed) {
    this.blobMap.set(address, sealed);
  }
  async blobs() {
    return [...this.blobMap.keys()];
  }
  async hasBlobs(addresses) {
    return addresses.map((a) => this.blobMap.has(a));
  }
  async blobUsage() {
    let bytes = 0;
    for (const b of this.blobMap.values()) bytes += b.length;
    return { count: this.blobMap.size, bytes };
  }
  async leaseBlob(address, at) {
    this.leases.set(address, at);
  }
  async keepBlob(address) {
    this.leases.delete(address);
  }
  async blobLease(address) {
    return this.blobMap.has(address) ? this.leases.get(address) ?? null : null;
  }
  async dropExpiredBlobs(before) {
    const out = [];
    for (const [a, at] of this.leases) if (at < before) {
      this.leases.delete(a);
      this.blobMap.delete(a);
      out.push(a);
    }
    return out;
  }
  async remove(room, slots, at, _options) {
    let moved = 0;
    for (const slot of slots) {
      if (this.byRoom.get(room)?.delete(slot)) moved++;
      this.clearedMap.set(`${room}:${slot}`, Math.max(at, this.clearedMap.get(`${room}:${slot}`) ?? 0));
    }
    if (this.byRoom.get(room)?.size === 0) this.byRoom.delete(room);
    return moved;
  }
  async clearedAt(room, slot) {
    return this.clearedMap.get(`${room}:${slot}`) ?? 0;
  }
};
var visitorOf = (room, key) => sha256Hex(`peerpigeon:visitor:v1:${room}:${key}`);
var statsText = (serverId, at) => `pp-ss-stats-v1:${serverId}:${at}`;
var STATS_SKEW_MS = 5 * 6e4;
var grantText = (owner, member, until) => JSON.stringify(["pp-console-grant", 1, owner, member, until]);
var revokeText = (serverId, member, at, restore) => JSON.stringify(["pp-ss-revoke", 1, serverId, member, at, restore]);
var LEARN_MS = 4e3;
var CLEAR_MAX_SLOTS = 200;
var clearText = (serverId, room, slots, at, erase = false) => erase ? JSON.stringify(["pp-ss-clear", 2, serverId, room, [...slots].sort(), at, "erase"]) : JSON.stringify(["pp-ss-clear", 1, serverId, room, [...slots].sort(), at]);
var StorageServer = class {
  constructor(node, store = new MemoryServerRecordStore(), options = {}) {
    this.node = node;
    this.store = store;
    this.options = options;
    this.hashed = /* @__PURE__ */ new Map();
    /** For each room: the peers watching it, who each is (its visitor id, else the peer id), and its role. */
    this.watchers = /* @__PURE__ */ new Map();
    /** §19.1: for each room, the servers closest to it that are owed its records, or have them. */
    this.placed = /* @__PURE__ */ new Map();
    /**
     * §19.1: for each server, the records it is still owed: by room, 'all' of them or each slot with the time
     * (`at`) of the record owed. Taken out only once that server has them.
     */
    this.owed = /* @__PURE__ */ new Map();
    /** §19.4: the servers being handed what they are owed right now. */
    this.handing = /* @__PURE__ */ new Set();
    /** §19.2: servers that said they are full, and until when they are left alone. */
    this.fullUntil = /* @__PURE__ */ new Map();
    /** For each blob: the servers last given it. */
    this.placedBlobs = /* @__PURE__ */ new Map();
    this.selfHash = "";
    this.timer = null;
    this.onChange = null;
    this.startedAt = Date.now();
    /** The peers following this server's own numbers, and whose pass each came with (null: the owner's). */
    this.statsFollowers = /* @__PURE__ */ new Map();
    this.statsTimer = null;
    this.statsSent = "";
    /** For each room: the peers following its history, and whose pass each came with (null: the owner's). */
    this.followers = /* @__PURE__ */ new Map();
    this.sampler = null;
    this.sweeper = null;
    /** §15.4: each peer's listing parts not yet in its link, in order, and whether they are being sent. */
    this.listingQueues = /* @__PURE__ */ new Map();
    this.taking = /* @__PURE__ */ new Map();
    this.learning = Promise.resolve();
    this.askedFor = /* @__PURE__ */ new Set();
    this.reads = null;
    this.writers = /* @__PURE__ */ new Map();
    /** Set by close(): a copy under way stops at its next blob. */
    this.stopped = false;
    this.rebalancing = null;
    this.rebalanceAgain = false;
    this.placing = null;
    this.placeAgain = false;
    /** Whether another server has a record this one asked it about, by req: its `at` there, 0 for none (§19.3). */
    this.asked = /* @__PURE__ */ new Map();
    /** Asks about blobs waiting for the other server's answer ('bhas'), by req. */
    this.held = /* @__PURE__ */ new Map();
    /** Asks in a row that a server did not answer, by server. */
    this.unheard = /* @__PURE__ */ new Map();
    /**
     * The blobs that every one of their servers linked now has, for these servers and links (§17.3): a look with
     * nothing to do costs next to nothing, however many blobs there are.
     */
    this.settled = /* @__PURE__ */ new Set();
    this.settledFor = "";
    /** Copies waiting for the receiving server's answer ('back'), by req. */
    this.copies = /* @__PURE__ */ new Map();
    const kept = /* @__PURE__ */ new Set();
    this.required = options.proofs === "required";
    this.history = new RoomStats(options.roomStats);
    const whose = /* @__PURE__ */ new Map();
    this.lists = options.lists ?? { get: (pub) => whose.get(pub), set: (pub, list) => {
      whose.set(pub, list);
    } };
    this.revoked = options.revoked ?? { has: (m) => kept.has(m), set: (m, r) => {
      if (r) kept.add(m);
      else kept.delete(m);
    } };
    node.on("message", (m) => {
      if (m.kind === "direct" && m.fromPeerId) void this.onMessage(m.fromPeerId, m.data).catch(() => {
      });
    });
    node.on("peerConnected", () => void this.rebalance());
    node.on("peerDisconnected", (peerId) => {
      for (const [room, w] of this.watchers) if (w.delete(peerId)) void this.sampleRoom(room);
      for (const f of this.followers.values()) f.delete(peerId);
      this.statsFollowers.delete(peerId);
      void this.rebalance();
    });
    node.mesh?.on?.("peer:discovered", () => void this.rebalance());
  }
  /** Called with each record this server takes (a write, or one handed to it). */
  onRecord(listener) {
    this.onChange = listener;
  }
  async start() {
    await this.learnLists();
    await this.node.start();
    this.timer = setInterval(() => void this.rebalance(), 1e4);
    this.timer.unref?.();
    this.sampler = setInterval(() => void this.sampleRooms(), MINUTE_MS);
    this.sampler.unref?.();
    let hours = 0;
    this.sweeper = setInterval(() => void (hours++ % 24 ? Promise.resolve(0) : this.renewLists().catch(() => 0)).then(() => this.dropOldPages()), 60 * MINUTE_MS);
    this.sweeper.unref?.();
  }
  /** Room pages-store pages nobody renewed for pageDays: dropped. Resolves with how many. */
  async dropOldPages(now3 = Date.now()) {
    if (!this.store.dropExpiredBlobs) return 0;
    const days = Number(this.options.pageDays ?? 7);
    if (!(days > 0)) return 0;
    const gone = await this.store.dropExpiredBlobs(now3 - days * 24 * 60 * MINUTE_MS).catch(() => []);
    for (const a of gone) this.placedBlobs.delete(a);
    return gone.length;
  }
  /** The server's numbers to those following them, when they changed. */
  async sendStats() {
    if (!this.statsFollowers.size) {
      if (this.statsTimer) clearInterval(this.statsTimer);
      this.statsTimer = null;
      this.statsSent = "";
      return;
    }
    const stats = await this.stats();
    const text = JSON.stringify(stats);
    if (text === this.statsSent) return;
    this.statsSent = text;
    const linked = new Set(this.node.getConnectedPeers());
    for (const peer of this.statsFollowers.keys()) if (linked.has(peer)) this.send(peer, { pp: PP, t: "statsnow", stats });
  }
  /** Once a minute: how many are in each room watched here (people, and peers with a role). */
  async sampleRooms(now3 = Date.now()) {
    for (const room of this.watchers.keys()) await this.sampleRoom(room, now3);
  }
  /**
   * One room's count now (the minute's, replaced as it changes), sent at once to the pages following it.
   * Taken each minute, and also the moment someone starts or stops watching the room, so a page sees a
   * peer come and go within seconds, not at the next minute.
   */
  async sampleRoom(room, now3 = Date.now()) {
    const peers = this.watchers.get(room);
    if (!peers) return;
    const linked = new Set(this.node.getConnectedPeers());
    const people = [];
    let roles = 0;
    for (const [peer, { who, role: told }] of peers) {
      if (!linked.has(peer)) continue;
      const role = told ?? this.node.getPeerRole(peer);
      if (role && role !== "client") roles++;
      else people.push(who);
    }
    await this.history.sample(room, people, roles, now3).catch(() => {
    });
    const following = this.followers.get(room);
    if (following?.size) {
      const c = await this.history.current(room, now3);
      const one = (p) => p ? packPoints([p])[0] : void 0;
      const msg = { pp: PP, t: "roomnow", room, minute: one(c.minute), five: one(c.five), hour: one(c.hour), day: one(c.day) };
      for (const peer of following.keys()) if (linked.has(peer)) this.send(peer, msg);
    }
  }
  async close() {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    if (this.sampler) clearInterval(this.sampler);
    if (this.sweeper) clearInterval(this.sweeper);
    if (this.statsTimer) clearInterval(this.statsTimer);
    await this.node.destroy().catch(() => {
    });
  }
  async stats() {
    const rooms = await this.store.rooms();
    let records = 0;
    for (const room of rooms) records += (await this.store.list(room)).length;
    const linked = this.node.getConnectedPeers();
    const servers = linked.filter((id) => this.node.getPeerRole(id) === STORAGE_SERVER_ROLE).length;
    const b = await this.store.blobUsage?.() ?? { count: 0, bytes: 0 };
    return { rooms: rooms.length, records, blobs: b.count, blobBytes: b.bytes, servers, clients: linked.length - servers };
  }
  /** What this server tells its owner about the machine it runs on (options.machine; storage spec §10.4), or null. */
  async machine() {
    if (!this.options.machine) return null;
    try {
      const m = await this.options.machine();
      return m && typeof m === "object" && !Array.isArray(m) ? m : null;
    } catch {
      return null;
    }
  }
  /** The owner this server was given, or null. */
  owner() {
    const value = typeof this.options.owner === "function" ? this.options.owner() : this.options.owner;
    return typeof value === "string" && value.trim() ? value.trim() : null;
  }
  async self() {
    const id = this.node.getClientId() ?? "";
    if (id && !this.hashed.has(id)) this.hashed.set(id, await sha256Hex(id));
    this.selfHash = this.hashed.get(id) ?? "";
    return id;
  }
  /** Every server known in the scope, this one included. */
  async servers() {
    const ids = /* @__PURE__ */ new Set();
    const selfId = await this.self();
    if (selfId) ids.add(selfId);
    for (const id of [...this.node.getDiscoveredPeers(), ...this.node.getConnectedPeers()]) {
      if (this.node.getPeerRole(id) === STORAGE_SERVER_ROLE) ids.add(id);
    }
    for (const id of ids) if (!this.hashed.has(id)) this.hashed.set(id, await sha256Hex(id));
    return [...ids];
  }
  /**
   * §15.4: a listing's parts, put into the link one at a time and only while its send buffer is low, so
   * other answers to that peer (sent at once by send) never wait behind more than about one part.
   */
  sendListing(peerId, parts) {
    let q = this.listingQueues.get(peerId);
    if (!q) this.listingQueues.set(peerId, q = { parts: [], running: false });
    q.parts.push(...parts);
    if (!q.running) void this.pumpListing(peerId, q);
  }
  async pumpListing(peerId, q) {
    q.running = true;
    let wait = 10, stalledSince = 0;
    try {
      while (q.parts.length) {
        if (!this.node.getConnectedPeers().includes(peerId)) {
          q.parts.length = 0;
          break;
        }
        const buffered = this.node.sendBuffered?.(peerId) ?? null;
        const room = buffered === null || buffered <= LISTING_LOW_WATER;
        if (room && this.node.sendDirect(peerId, q.parts[0]) !== null) {
          q.parts.shift();
          wait = 10;
          stalledSince = 0;
          continue;
        }
        if (!stalledSince) stalledSince = Date.now();
        else if (Date.now() - stalledSince > LISTING_STALL_MS) {
          q.parts.length = 0;
          break;
        }
        await new Promise((r) => setTimeout(r, wait));
        wait = Math.min(200, wait * 2);
      }
    } finally {
      q.running = false;
      if (!q.parts.length) this.listingQueues.delete(peerId);
    }
  }
  send(peerId, msg) {
    if (this.node.sendDirect(peerId, msg) !== null) return true;
    void sendLater(this.node, peerId, msg);
    return true;
  }
  /** Takes a record if it is new or newer, and its write token (or hash) is the slot's. */
  async take(rec, handedOver = false) {
    const known = this.required && typeof rec.owner === "string" ? await this.lists.get(rec.owner) ?? null : null;
    if (this.required && (known || rec.wl !== void 0)) {
      const why = await this.unproven(known ? { ...rec, wl: known } : rec);
      if (why) return { ok: false, why };
    }
    const id = `${rec.room}:${rec.slot}`;
    const turn2 = (this.taking.get(id) ?? Promise.resolve()).catch(() => {
    }).then(() => this.takeNow(rec, handedOver, !!known));
    this.taking.set(id, turn2);
    if (!known && rec.wl !== void 0) void turn2.then((said) => said.ok ? this.learnFrom(rec) : void 0).catch(() => {
    });
    void turn2.catch(() => {
    }).then(() => {
      if (this.taking.get(id) === turn2) this.taking.delete(id);
    });
    return turn2;
  }
  async takeNow(rec, handedOver, byKnown) {
    const have = await this.store.get(rec.room, rec.slot);
    const asRoot = await this.takeRoot(rec, have, handedOver);
    if (asRoot) return asRoot;
    if (!await ownerSigned(rec)) return { ok: false, why: "bad-signature" };
    if (rec.room.startsWith("o") && (typeof rec.owner !== "string" || await ownedRoomOf(rec.owner) !== rec.room)) return { ok: false, why: "not-owner" };
    if (this.required && !byKnown && have?.wl !== void 0 && have.wl !== rec.wl) return { ok: false, why: "not-proven" };
    if (have) {
      if (have.wh !== rec.wh) return { ok: false, why: "not-yours" };
      if (have.owner !== void 0 && have.owner !== rec.owner) return { ok: false, why: "not-owner" };
      if (have.once) return { ok: have.at === rec.at, ...have.at === rec.at ? {} : { why: "frozen" } };
      if (have.at >= rec.at) return { ok: true };
    }
    if (this.store.clearedAt && rec.at <= await this.store.clearedAt(rec.room, rec.slot)) return { ok: true, why: "cleared" };
    rec.seen = Date.now();
    try {
      await this.store.put(rec);
    } catch {
      return { ok: false, why: "full" };
    }
    this.onChange?.(rec);
    return { ok: true };
  }
  /**
   * A list's root (§20.4): it proves itself, so it is taken on that alone, over anything in its slot that is not
   * one. null: neither this record nor the one in its slot is a root.
   */
  async takeRoot(rec, have, handedOver) {
    const tag2 = await wroteTag();
    if (rec.tag !== tag2 && have?.tag !== tag2) return null;
    const root = await wroteRootOf(rec);
    if (!root || root.near) return { ok: false, why: "bad-signature" };
    const known = await this.knownList(root.pub, rec.room);
    if (this.required && known !== rec.room) return { ok: false, why: "not-yours" };
    if (have && have.tag === tag2 && await wroteRootOf(have)) {
      if (have.at === rec.at && JSON.stringify(have.blob) === JSON.stringify(rec.blob)) return { ok: true };
      if (!handedOver && root.prev < have.at) return { ok: false, why: "behind" };
      if (have.at >= rec.at) return { ok: true };
    }
    try {
      await this.store.put({ ...rec, seen: Date.now() });
    } catch {
      return { ok: false, why: "full" };
    }
    this.onChange?.(rec);
    return { ok: true };
  }
  /**
   * §20.11: the list this server knows for a key: the first it saw, kept for good. `seen`: one whose root just held
   * with both of its keys, which is the known one from now on when there was none.
   */
  knownList(pub, seen) {
    const turn2 = this.learning.then(async () => {
      const known = await this.lists.get(pub);
      if (!known) await this.lists.set(pub, seen);
      return known || seen;
    });
    this.learning = turn2.catch(() => {
    });
    return turn2;
  }
  /** §20.11: the list a record names for its owner, when this server knows none: read where it is kept, and known once it holds. */
  async learnFrom(rec) {
    if (!validId(rec.wl) || typeof rec.owner !== "string" || await this.lists.get(rec.owner)) return;
    const ask = `${rec.owner}:${rec.wl}`;
    if (this.askedFor.has(ask)) return;
    this.askedFor.add(ask);
    const later = setTimeout(() => this.askedFor.delete(ask), LEARN_MS);
    later.unref?.();
    for (let i = 0; i < 3 && !this.stopped; i++) {
      const list = await this.listOf(rec.wl);
      if (list) {
        if (list.pub === rec.owner) await this.knownList(rec.owner, rec.wl);
        return;
      }
      await new Promise((r) => setTimeout(r, LEARN_MS / 4));
    }
  }
  /** The lists whose roots are here already, for keys with none known: the oldest root first. Resolves with how many lists. */
  async learnLists() {
    const roots = [];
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
  async checkProofs() {
    const n = { proven: 0, unproven: 0, unknown: 0, noList: 0 };
    for (const room of await this.store.rooms()) {
      for (const rec of await this.store.list(room)) {
        if (this.stopped) return n;
        if (typeof rec.owner !== "string") continue;
        const known = await this.lists.get(rec.owner);
        if (!known) {
          n.noList++;
          continue;
        }
        const list = await this.listOf(known);
        const said = !list ? "unknown" : list.pub !== rec.owner ? "unproven" : await list.holds(await wroteSlotKey(rec.room, rec.slot), null, rec.at);
        n[said === "unknown" && list?.read ? "unproven" : said]++;
      }
    }
    return n;
  }
  /** This server as someone who reads lists: its own copy first, then the other servers'. */
  asReader() {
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
      const now3 = Date.now();
      for (const h of hashes) {
        const address = await blobAddress(h);
        if (store.leaseBlob && await store.blobLease?.(address) != null) await store.leaseBlob(address, now3);
      }
      await others.renewBlobs(hashes);
    };
    return this.reads = link;
  }
  /** §20.8: why a record may not be taken for want of its writer's proof; null when it may. */
  async unproven(rec) {
    if (!validId(rec.wl) || typeof rec.owner !== "string") return "not-proven";
    const have = await this.store.get(rec.room, rec.slot);
    if (have && have.at >= rec.at) return null;
    const list = await this.listOf(rec.wl);
    if (!list) return "later";
    if (list.pub !== rec.owner) return "not-proven";
    const proof = await list.holds(await wroteSlotKey(rec.room, rec.slot), null, rec.at);
    return proof === "proven" ? null : proof === "unproven" ? "not-proven" : "later";
  }
  /** The list kept in a room (§20.2), to read from; null when no server gave its root. */
  async listOf(room) {
    const had = this.writers.get(room);
    if (had) return had;
    const { answers } = await this.asReader().getEach(room, await wroteSlotOf(room));
    for (const a of answers) {
      const root = await wroteRootOf(a);
      if (!root || root.near) continue;
      const list = new WroteList(this.asReader(), root.pub, root.qpub);
      this.writers.set(room, list);
      if (this.writers.size > 500) this.writers.delete(this.writers.keys().next().value);
      return list;
    }
    return null;
  }
  /** §20.5: the pages of every list whose root is here, their leases started again. Resolves with how many lists. */
  async renewLists() {
    let lists = 0;
    for (const room of await this.store.rooms()) {
      if (this.stopped) break;
      if (!validId(room)) continue;
      const root = await wroteRootOf(await this.store.get(room, await wroteSlotOf(room)));
      if (!root) continue;
      const pages = new PeerPigeonPages({ get: async () => ({ value: { v: 1, enc: false, root: root.root } }), put: async () => {
      } }, this.asReader(), { name: `peerpigeon-wrote:${root.pub}`, search: false, lease: true });
      if ((await pages.renew().catch(() => null))?.whole) lists++;
    }
    return lists;
  }
  /** An ask signed, for this server and recently, by its owner or by someone holding the owner's pass. */
  async askedByOwner(data) {
    const owner = this.owner();
    if (!owner || typeof data.sig !== "string" || typeof data.at !== "number" || Math.abs(Date.now() - data.at) > STATS_SKEW_MS) return false;
    let signer = owner;
    if (typeof data.by === "string") {
      const now3 = Date.now();
      const valid = typeof data.until === "number" && (data.until === 0 || data.until >= now3) && typeof data.gsig === "string" && await (0, import_unsea3.verifyMessage)(grantText(owner, data.by, data.until), data.gsig, owner).catch(() => false) && !await this.revoked.has(data.by);
      signer = valid ? data.by : null;
    }
    if (!signer) return false;
    try {
      return await (0, import_unsea3.verifyMessage)(statsText(this.node.getClientId() ?? "", data.at), data.sig, signer);
    } catch {
      return false;
    }
  }
  async onMessage(from, data) {
    if (!isMsg(data)) return;
    switch (data.t) {
      case "back": {
        if (typeof data.req === "string") this.copies.get(data.req)?.(data.ok === true);
        return;
      }
      case "got": {
        if (typeof data.req === "string") this.asked.get(data.req)?.(typeof data.rec?.at === "number" ? data.rec.at : 0);
        return;
      }
      case "put": {
        if (!validRecord(data.rec) || !validId(data.write)) return void this.send(from, { pp: PP, t: "ack", req: data.req, ok: false, why: "bad" });
        const rec = {
          room: data.rec.room,
          slot: data.rec.slot,
          tag: data.rec.tag,
          at: data.rec.at,
          blob: data.rec.blob,
          wh: await sha256Hex(data.write),
          ...data.rec.once ? { once: true } : {},
          ...typeof data.rec.owner === "string" ? { owner: data.rec.owner, osig: String(data.rec.osig ?? "") } : {}
        };
        if (typeof data.rec.wl === "string") rec.wl = data.rec.wl;
        const before = await this.store.get(rec.room, rec.slot);
        const result = await this.take(rec);
        this.send(from, { pp: PP, t: "ack", req: data.req, ...result, at: rec.at });
        if (result.ok && !result.why && (!before || before.at < rec.at)) {
          for (const peer of this.watchers.get(rec.room)?.keys() ?? []) if (peer !== from) this.send(peer, { pp: PP, t: "changed", rec: strip(rec) });
          for (const id of await this.place(rec.room)) this.oweRecord(id, rec);
        }
        return;
      }
      case "get": {
        const rec = validRoom(data.room) && validId(data.slot) ? await this.store.get(data.room, data.slot) : null;
        this.send(from, { pp: PP, t: "got", req: data.req, rec: rec ? strip(rec) : null });
        return;
      }
      case "list": {
        const now3 = Date.now();
        const since = typeof data.since === "number" && Number.isFinite(data.since) ? data.since : null;
        const recs = validRoom(data.room) ? (await this.store.list(data.room, typeof data.tag === "string" ? data.tag : void 0)).filter((r) => since === null || (r.seen ?? 0) > since).map(strip) : [];
        const parts = batches(recs);
        if (!parts.length) parts.push([]);
        this.sendListing(from, parts.map((part, i) => ({ pp: PP, t: "listed", req: data.req, recs: part, more: i < parts.length - 1, now: now3 })));
        return;
      }
      case "watch": {
        if (!validRoom(data.room)) return;
        let w = this.watchers.get(data.room);
        if (!w) this.watchers.set(data.room, w = /* @__PURE__ */ new Map());
        const fresh = !w.has(from);
        w.set(from, { who: validId(data.v) ? data.v : from, role: typeof data.r === "string" && /^[a-z0-9][a-z0-9-]{0,31}$/.test(data.r) ? data.r : null });
        if (fresh) void this.sampleRoom(data.room);
        return;
      }
      case "bput": {
        const sealed = data.bytes instanceof Uint8Array ? data.bytes : typeof data.d === "string" && data.d.length <= Math.ceil(MAX_BLOB_BYTES / 3) * 4 + 64 ? fromB64(data.d) : null;
        let ok = !!this.store.putBlob && validId(data.addr) && !!sealed && sealed.length <= MAX_BLOB_BYTES + 64;
        if (ok) {
          const have = this.store.hasBlobs ? (await this.store.hasBlobs([data.addr]))[0] : await this.store.getBlob(data.addr);
          const lease = data.lease === 1;
          if (!have) {
            const kept = await this.store.putBlob(data.addr, sealed).then(() => true, () => false);
            if (!kept) ok = false;
            else if (lease) await this.store.leaseBlob?.(data.addr, Date.now());
            if (this.node.getPeerRole(from) !== STORAGE_SERVER_ROLE) {
              const selfId = this.node.getClientId();
              for (const id of closestIds(data.addr, await this.servers(), this.hashed)) {
                if (id !== selfId && id !== from && this.node.getConnectedPeers().includes(id)) this.send(id, { pp: PP, t: "bput", addr: data.addr, d: typeof data.d === "string" ? data.d : toB64(sealed), ...lease ? { lease: 1 } : {} });
              }
            }
          } else if (!lease) {
            await this.store.keepBlob?.(data.addr);
          } else if (await this.store.blobLease?.(data.addr) != null) {
            await this.store.leaseBlob?.(data.addr, Date.now());
          }
        }
        if (data.req) this.send(from, { pp: PP, t: "back", req: data.req, ok });
        return;
      }
      case "renew": {
        if (!Array.isArray(data.addrs) || !this.store.blobLease || !this.store.leaseBlob) return;
        const now3 = Date.now();
        for (const a of data.addrs.slice(0, 5e3)) if (validId(a) && await this.store.blobLease(a) != null) await this.store.leaseBlob(a, now3);
        return;
      }
      case "bhave": {
        if (this.node.getPeerRole(from) !== STORAGE_SERVER_ROLE || !Array.isArray(data.addrs) || data.addrs.length > 2 * BLOB_ASK_COUNT || !Array.isArray(data.leased)) return;
        const leased = new Set(data.leased);
        const here = await this.holds(data.addrs);
        const no = [];
        for (const [i, addr] of data.addrs.entries()) {
          if (!here[i] || !leased.has(i) && await this.store.blobLease?.(addr) != null) no.push(i);
        }
        this.send(from, { pp: PP, t: "bhas", req: data.req, no });
        return;
      }
      case "bhas": {
        if (typeof data.req === "string" && Array.isArray(data.no)) this.held.get(data.req)?.(data.no);
        return;
      }
      case "bget": {
        const sealed = validId(data.addr) && this.store.getBlob ? await this.store.getBlob(data.addr) : null;
        if (sealed && data.bin && await sendBytesSoon(this.node, from, { pp: PP, t: "bgot", req: data.req }, sealed)) return;
        this.send(from, { pp: PP, t: "bgot", req: data.req, d: sealed ? toB64(sealed) : null });
        return;
      }
      case "stats": {
        const owner = this.owner();
        const ok = await this.askedByOwner(data);
        const machine = ok ? await this.machine() : null;
        this.send(from, { pp: PP, t: "statsr", req: data.req, owner, ...ok ? { stats: { ...await this.stats(), uptimeMs: Date.now() - this.startedAt }, ...machine ? { machine } : {} } : {} });
        return;
      }
      case "roomstats": {
        const fine = validRoom(data.room) && typeof data.from === "number" && typeof data.to === "number" && data.to > data.from && await this.askedByOwner(data);
        if (!fine) return void this.send(from, { pp: PP, t: "roomstatsr", req: data.req, ok: false });
        const got = await this.history.read(data.room, data.from, data.to);
        this.send(from, { pp: PP, t: "roomstatsr", req: data.req, ok: true, step: got.step, points: packPoints(got.points) });
        return;
      }
      case "statsfollow": {
        if (data.stop) {
          this.statsFollowers.delete(from);
          return;
        }
        if (!await this.askedByOwner(data)) return void this.send(from, { pp: PP, t: "statsfollowed", req: data.req, ok: false });
        this.statsFollowers.set(from, typeof data.by === "string" ? data.by : null);
        this.send(from, { pp: PP, t: "statsfollowed", req: data.req, ok: true, startedAt: this.startedAt });
        this.send(from, { pp: PP, t: "statsnow", stats: await this.stats() });
        if (!this.statsTimer) {
          this.statsTimer = setInterval(() => void this.sendStats(), 5e3);
          this.statsTimer.unref?.();
        }
        return;
      }
      case "roomfollow": {
        if (!validRoom(data.room)) return void this.send(from, { pp: PP, t: "roomfollowed", req: data.req, ok: false });
        if (data.stop) {
          this.followers.get(data.room)?.delete(from);
          return;
        }
        if (!await this.askedByOwner(data)) return void this.send(from, { pp: PP, t: "roomfollowed", req: data.req, ok: false });
        let f = this.followers.get(data.room);
        if (!f) this.followers.set(data.room, f = /* @__PURE__ */ new Map());
        f.set(from, typeof data.by === "string" ? data.by : null);
        this.send(from, { pp: PP, t: "roomfollowed", req: data.req, ok: true });
        return;
      }
      case "revoke": {
        const owner = this.owner();
        let ok = false;
        if (owner && typeof data.member === "string" && typeof data.sig === "string" && typeof data.at === "number" && Math.abs(Date.now() - data.at) <= STATS_SKEW_MS) {
          try {
            ok = await (0, import_unsea3.verifyMessage)(revokeText(this.node.getClientId() ?? "", data.member, data.at, !!data.restore), data.sig, owner);
          } catch {
            ok = false;
          }
          if (ok) await this.revoked.set(data.member, !data.restore);
          if (ok && !data.restore) {
            for (const f of this.followers.values()) for (const [peer, by] of f) if (by === data.member) f.delete(peer);
          }
          if (ok && !data.restore) {
            for (const [peer, by] of this.statsFollowers) if (by === data.member) this.statsFollowers.delete(peer);
          }
        }
        this.send(from, { pp: PP, t: "revoked", req: data.req, ok });
        return;
      }
      case "clear": {
        const by = typeof data.by === "string" && data.by ? data.by : null;
        const signer = by ? validRoom(data.room) && data.room === await ownedRoomOf(by) ? by : null : this.owner();
        const erase = data.erase === true;
        const id = this.node.getClientId() ?? "";
        const fine = !!signer && validRoom(data.room) && validSlots(data.slots) && typeof data.sig === "string" && typeof data.at === "number" && Math.abs(Date.now() - data.at) <= STATS_SKEW_MS && await (0, import_unsea3.verifyMessage)(clearText(id, data.room, data.slots, data.at, erase), data.sig, signer).catch(() => false);
        if (!fine) return void this.send(from, { pp: PP, t: "clearr", req: data.req, ok: false, why: "not-owner" });
        const hybrid = data.qsig !== void 0 || data.qpub !== void 0;
        const held = hybrid && typeof data.qpub === "string" && typeof data.qsig === "string" && await (0, import_unsea3.verifyMessage)(clearText(id, data.room, data.slots, data.at, erase), data.qsig, { pub: signer, qpub: data.qpub }).catch(() => false);
        if (hybrid && !held) return void this.send(from, { pp: PP, t: "clearr", req: data.req, ok: false, why: "bad-signature" });
        const list = this.required ? await this.lists.get(signer) : null;
        if (list && (!held || await wroteRoomOf(signer, data.qpub) !== list)) return void this.send(from, { pp: PP, t: "clearr", req: data.req, ok: false, why: "not-proven" });
        if (!this.store.remove) return void this.send(from, { pp: PP, t: "clearr", req: data.req, ok: false, why: "unsupported" });
        const moved = await this.store.remove(data.room, data.slots, data.at, erase ? { erase: true } : void 0);
        this.send(from, { pp: PP, t: "clearr", req: data.req, ok: true, moved });
        for (const peer of this.watchers.get(data.room)?.keys() ?? []) {
          this.send(peer, { pp: PP, t: "cleared", room: data.room, slots: data.slots, at: data.at, sig: data.sig, by: signer, ...erase ? { erase: true } : {}, ...held ? { qpub: data.qpub, qsig: data.qsig } : {} });
        }
        return;
      }
      case "sync": {
        if (this.node.getPeerRole(from) !== STORAGE_SERVER_ROLE || !Array.isArray(data.recs)) return;
        let ok = true;
        for (const rec of data.recs) {
          if (!validRecord(rec) || !validId(rec.wh)) continue;
          const before = await this.store.get(rec.room, rec.slot);
          const result = await this.take(rec, true);
          if (!result.ok && (result.why === "full" || result.why === "later")) ok = false;
          if (result.ok && !result.why && (!before || before.at < rec.at)) {
            for (const peer of this.watchers.get(rec.room)?.keys() ?? []) this.send(peer, { pp: PP, t: "changed", rec: strip(rec) });
          }
        }
        if (typeof data.req === "string") this.send(from, { pp: PP, t: "back", req: data.req, ok });
        return;
      }
    }
  }
  rebalance() {
    const records = this.placeRecords();
    if (this.rebalancing) {
      this.rebalanceAgain = true;
      return records;
    }
    this.rebalancing = (async () => {
      do {
        this.rebalanceAgain = false;
        await this.copyBlobs().catch(() => {
        });
      } while (this.rebalanceAgain);
    })().finally(() => {
      this.rebalancing = null;
    });
    return Promise.all([records, this.rebalancing]).then(() => {
    });
  }
  /**
   * §19.1: each room's records owed to the servers now closest to it that weren't before (a server that joins
   * gets the rooms it is now closest for, and when one leaves, the next closest gets its rooms), and whatever
   * is owed to a linked server handed to it.
   */
  placeRecords() {
    if (this.placing) {
      this.placeAgain = true;
      return this.placing;
    }
    return this.placing = (async () => {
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
        } catch {
        }
      } while (this.placeAgain);
    })().finally(() => {
      this.placing = null;
    });
  }
  /** The other servers closest to a room now; one that wasn't before is owed all of it, one that no longer is, nothing. */
  async place(room) {
    const selfId = this.node.getClientId();
    const closest = new Set(closestIds(room, await this.servers(), this.hashed).filter((id) => id !== selfId));
    const before = this.placed.get(room);
    for (const id of before ?? []) if (!closest.has(id)) this.owed.get(id)?.delete(room);
    for (const id of closest) {
      if (before?.has(id)) continue;
      let rooms = this.owed.get(id);
      if (!rooms) this.owed.set(id, rooms = /* @__PURE__ */ new Map());
      rooms.set(room, "all");
    }
    this.placed.set(room, closest);
    return closest;
  }
  /** A record just taken: owed to that server, and sent to it at once (§19.4: not behind what else it is owed). */
  oweRecord(id, rec) {
    let rooms = this.owed.get(id);
    if (!rooms) this.owed.set(id, rooms = /* @__PURE__ */ new Map());
    let slots = rooms.get(rec.room);
    if (!slots) rooms.set(rec.room, slots = /* @__PURE__ */ new Map());
    if (slots !== "all") slots.set(rec.slot, rec.at);
    if (!this.node.getConnectedPeers().includes(id)) {
      this.node.connectToPeer(id);
      return;
    }
    if (this.handing.has(id) || slots === "all") {
      this.send(id, { pp: PP, t: "sync", recs: [rec] });
      void this.handOver(id);
      return;
    }
    void this.syncPart(id, [rec]).then((how) => {
      if (how === "kept") this.settle(id, [rec]);
    }).catch(() => {
    });
  }
  /** These records are with that server now. One written again meanwhile (a later `at`) is still owed. */
  settle(id, recs) {
    for (const rec of recs) {
      const slots = this.owed.get(id)?.get(rec.room);
      if (!(slots instanceof Map)) continue;
      if ((slots.get(rec.slot) ?? Infinity) <= rec.at) slots.delete(rec.slot);
      if (!slots.size) this.owed.get(id).delete(rec.room);
    }
  }
  /** Hands a linked server what it is owed, a part at a time, until it has it all or stops answering (§19.4). */
  async handOver(id) {
    if (this.handing.has(id) || (this.fullUntil.get(id) ?? 0) > Date.now()) return;
    this.handing.add(id);
    try {
      for (; ; ) {
        const next = this.owed.get(id)?.entries().next().value;
        if (!next || this.stopped) return;
        const [room, what] = next;
        const recs = what === "all" ? await this.store.list(room) : (await Promise.all([...what.keys()].map((slot) => this.store.get(room, slot)))).filter((rec) => !!rec);
        const rooms = this.owed.get(id);
        if (!rooms || rooms.get(room) !== what) continue;
        if (what === "all") rooms.set(room, new Map(recs.map((rec) => [rec.slot, rec.at])));
        else for (const slot of [...what.keys()]) if (!recs.some((rec) => rec.slot === slot)) what.delete(slot);
        if (!recs.length) {
          const left = rooms.get(room);
          if (left instanceof Map && !left.size) rooms.delete(room);
          continue;
        }
        for (const part of batches(recs)) {
          const how = await this.syncPart(id, part);
          if (how === "full") {
            this.fullUntil.set(id, Date.now() + SYNC_FULL_MS);
            return;
          }
          if (how === "unknown") {
            const left = rooms.get(room);
            if (left) {
              rooms.delete(room);
              rooms.set(room, left);
            }
            return;
          }
          this.settle(id, part);
          if (this.stopped) return;
        }
      }
    } catch {
    } finally {
      this.handing.delete(id);
    }
  }
  /** One message whose answer comes back under its req, or null when none does in time. */
  answered(waiting, id, msg) {
    return new Promise((resolve) => {
      const done = (v) => {
        clearTimeout(timer);
        waiting.delete(msg.req);
        resolve(v);
      };
      const timer = setTimeout(() => done(null), SYNC_ANSWER_MS);
      waiting.set(msg.req, done);
      this.send(id, msg);
    });
  }
  /** Records handed to a linked server: 'kept' once it says so or has them, 'full', or 'unknown' when it doesn't answer. */
  async syncPart(id, recs) {
    for (let i = 0; i < SYNC_TRIES; i++) {
      if (this.stopped || !this.node.getConnectedPeers().includes(id)) return "unknown";
      const ok = await this.answered(this.copies, id, { pp: PP, t: "sync", recs, req: newReq() });
      if (ok !== null) return ok ? "kept" : "full";
      const last = recs[recs.length - 1];
      const at = await this.answered(this.asked, id, { pp: PP, t: "get", req: newReq(), room: last.room, slot: last.slot });
      if (at === null) return "unknown";
      if (at >= last.at) return "kept";
    }
    return "kept";
  }
  /** Which of these blobs this server has. */
  async holds(addrs) {
    if (!this.store.getBlob) return addrs.map(() => false);
    if (this.store.hasBlobs) return this.store.hasBlobs(addrs);
    const all = new Set(await this.store.blobs?.());
    return addrs.map((a) => all.has(a));
  }
  /** Each blob to the closest servers that don't have it: asked first (§17.2), then one at a time (§17). */
  async copyBlobs() {
    if (!this.store.blobs || !this.store.getBlob) return;
    const servers = await this.servers();
    const selfId = this.node.getClientId();
    const others = servers.filter((id) => id !== selfId);
    const linkedNow = () => {
      const up = new Set(this.node.getConnectedPeers());
      return others.filter((id) => up.has(id));
    };
    const linked = linkedNow();
    if (!linked.length) return;
    const now3 = `${[...others].sort().join()}|${[...linked].sort().join()}`;
    if (now3 !== this.settledFor) {
      this.settled.clear();
      this.settledFor = now3;
    }
    const stalled = /* @__PURE__ */ new Set();
    const isOld = (id) => (this.unheard.get(id) ?? 0) >= BLOB_ASK_TRIES;
    const todo = (await this.store.blobs()).filter((addr) => !this.settled.has(addr));
    for (let from = 0; from < todo.length; from += BLOB_ASK_COUNT) {
      const part = todo.slice(from, from + BLOB_ASK_COUNT);
      const closest = /* @__PURE__ */ new Map();
      const wanted = /* @__PURE__ */ new Map();
      for (const addr of part) {
        const ids = servers.length <= STORAGE_REPLICAS ? others : closestIds(addr, servers, this.hashed).filter((id) => id !== selfId);
        closest.set(addr, ids);
        const given = this.placedBlobs.get(addr) ?? [];
        for (const id of ids) {
          if (given.includes(id) || !linked.includes(id)) continue;
          let l = wanted.get(id);
          if (!l) wanted.set(id, l = []);
          l.push(addr);
        }
      }
      const give = (addr, ids) => this.placedBlobs.set(addr, [.../* @__PURE__ */ new Set([...(this.placedBlobs.get(addr) ?? []).filter((id) => closest.get(addr).includes(id)), ...ids])]);
      const leases = /* @__PURE__ */ new Map();
      for (const addr of new Set([...wanted.values()].flat())) leases.set(addr, await this.store.blobLease?.(addr) != null);
      await Promise.all([...wanted].map(async ([id, addrs]) => {
        if (stalled.has(id) || isOld(id)) return;
        const leased = addrs.flatMap((a, i) => leases.get(a) ? [i] : []);
        const no = await this.answered(this.held, id, { pp: PP, t: "bhave", req: newReq(), addrs, leased });
        if (!no) {
          this.unheard.set(id, (this.unheard.get(id) ?? 0) + 1);
          if (!isOld(id)) stalled.add(id);
          return;
        }
        this.unheard.set(id, -Infinity);
        const missing = new Set(no);
        for (const [i, addr] of addrs.entries()) if (!missing.has(i)) give(addr, [id]);
      }));
      for (const addr of part) {
        if (this.stopped) return;
        const owed = () => closest.get(addr).filter((id) => linked.includes(id) && !(this.placedBlobs.get(addr) ?? []).includes(id));
        if (!owed().length) {
          this.settled.add(addr);
          continue;
        }
        const up = new Set(linkedNow());
        const to = owed().filter((id) => !stalled.has(id) && up.has(id));
        if (!to.length) continue;
        const sealed = await this.store.getBlob(addr);
        if (!sealed) continue;
        const d = toB64(sealed);
        const sent = [];
        const started = Date.now();
        for (const id of to) {
          if (await this.copyBlob(id, { pp: PP, t: "bput", addr, d, ...leases.get(addr) ? { lease: 1 } : {} })) sent.push(id);
          else stalled.add(id);
        }
        if (sent.length) give(addr, sent);
        if (!owed().length) this.settled.add(addr);
        await new Promise((r) => setTimeout(r, Math.max(BLOB_COPY_GAP_MS, Date.now() - started)));
      }
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  /** One blob to another server, true once it says it kept it (BLOB_PUT_MS at most). */
  copyBlob(peerId, msg) {
    const req = newReq();
    return new Promise((resolve) => {
      const done = (ok) => {
        clearTimeout(timer);
        this.copies.delete(req);
        resolve(ok);
      };
      const timer = setTimeout(() => done(false), BLOB_PUT_MS);
      this.copies.set(req, done);
      void this.sendInTurn(peerId, { ...msg, req }).then((went) => {
        if (!went) this.copies.get(req)?.(false);
      });
    });
  }
  /** One message to a linked peer, waiting (up to 15 s) while its send buffer is full; false if it didn't go. */
  async sendInTurn(peerId, msg) {
    if (!this.node.getConnectedPeers().includes(peerId)) return false;
    if (this.node.sendDirect(peerId, msg) !== null) return true;
    return sendLater(this.node, peerId, msg);
  }
};

// src/storage.ts
var WROTE_ASK_MS = 2500;
var WROTE_SILENT_MS = 3e4;
var WHO_PEERS = 4;
var WHO_GRACE_MS = 400;
var LIST_ID = /^[0-9a-f]{64}$/;
var meshOnly = /* @__PURE__ */ new WeakMap();
var UNLISTED_SPACE = "__unlisted";
var TOMBSTONE_SPACE = "~deleted";
var PAGES_SPACES = ["public", "user", "epublic"];
var WRITTEN_SPACE = "pp-written";
var COVERED_SPACE = "pp-covered";
var COVER_LANES = 8;
var TOMBSTONE_KEEP_MS = 180 * 24 * 60 * 60 * 1e3;
var MemoryStorageDriver = class {
  constructor() {
    this.map = /* @__PURE__ */ new Map();
  }
  async get(pk) {
    return this.map.get(pk) ?? null;
  }
  async put(record) {
    this.map.set(record.pk, record);
  }
  async delete(pk) {
    this.map.delete(pk);
  }
  async listBySpace(space) {
    const out = [];
    for (const value of this.map.values()) {
      if (value.space === space) out.push(value);
    }
    out.sort((a, b) => a.key.localeCompare(b.key));
    return out;
  }
  close() {
  }
};
var IndexedDbStorageDriver = class _IndexedDbStorageDriver {
  constructor(db, storeName) {
    this.db = db;
    this.storeName = storeName;
  }
  static async create(dbName, storeName) {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open(dbName, 1);
      req.onupgradeneeded = () => {
        const next = req.result;
        if (!next.objectStoreNames.contains(storeName)) {
          const store = next.createObjectStore(storeName, { keyPath: "pk" });
          store.createIndex("space", "space", { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error("Failed to open IndexedDB"));
    });
    return new _IndexedDbStorageDriver(db, storeName);
  }
  async get(pk) {
    return await this.runRead((store) => store.get(pk)).then((value) => value ?? null);
  }
  async put(record) {
    await this.runWrite((store) => store.put(record));
  }
  async delete(pk) {
    await this.runWrite((store) => store.delete(pk));
  }
  async listBySpace(space) {
    return await this.runRead((store) => {
      const index = store.index("space");
      const request = index.getAll(space);
      return request;
    });
  }
  close() {
    this.db.close();
  }
  runRead(factory) {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(this.storeName, "readonly");
      const store = tx.objectStore(this.storeName);
      const req = factory(store);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error("IndexedDB read failed"));
    });
  }
  runWrite(factory) {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(this.storeName, "readwrite");
      const store = tx.objectStore(this.storeName);
      const req = factory(store);
      req.onerror = () => reject(req.error ?? new Error("IndexedDB write failed"));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed"));
      tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted"));
    });
  }
};
function signerOf(k) {
  if (!k?.pub || !k?.priv) return null;
  return { pub: k.pub, priv: k.priv, ...isWroteKeys(k) ? { qpub: k.qpub, qpriv: k.qpriv } : {} };
}
var RETRIEVE_ANSWER_MIN_INTERVAL_MS = 1e3;
var RETRIEVE_RETRY_ANSWER_MIN_INTERVAL_MS = 250;
var RETRIEVE_RETRY_MS = 1200;
var RETRIEVE_FIRST_WAIT_MS = 1500;
var RETRIEVE_MIN_WAIT_MS = 600;
var DIGEST_MAX_ENTRIES = 4e3;
var DIGEST_MAX_PUSHES = 1e3;
var DIGEST_SEND_ATTEMPTS = 6;
var DIGEST_RETRY_MS = 500;
var REPLICATED_SPACES = ["public", "user"];
var PeerPigeonStorage = class {
  constructor(options) {
    this.storeName = "records";
    this.driver = null;
    this.listeners = /* @__PURE__ */ new Set();
    this.subscribedKeys = /* @__PURE__ */ new Set();
    this.subscribedEntries = /* @__PURE__ */ new Map();
    this.retrieveAnsweredAt = /* @__PURE__ */ new Map();
    // How long recent Gets took to be answered (ms), newest last.
    this.retrieveAnswerTimes = [];
    this.pendingRetrieveRequests = /* @__PURE__ */ new Map();
    this.closed = false;
    // Storage servers, when there are any (see storage-servers.ts).
    this.servers = null;
    this.serverIds = null;
    this.serversReady = false;
    // Settles when the room's servers are first linked, or when the wait for them runs out.
    this.serversWait = null;
    this.serversWaitDone = null;
    this.migrating = null;
    /** The room's pages store (pages-storage.md): its records as last folded, and when each server had taken them. */
    this.pages = null;
    this.pagesSeen = {};
    this.pagesReadAt = 0;
    this.pagesReading = null;
    /** What the next root written says each server's time was (set by a fold just before it writes). */
    this.foldSeen = {};
    /** Pages store entries already checked: whether each may be read. */
    this.checkedEntries = /* @__PURE__ */ new Map();
    this.healMarginMs = 6e4;
    this.healEveryMs = 36e5;
    this.lastRenew = 0;
    this.lastHeal = 0;
    this.healSeeded = false;
    this.folding = null;
    this.foldTimer = null;
    this.lastFold = 0;
    this.instanceId = `storage-${Math.random().toString(36).slice(2, 11)}`;
    this.crossTabChannel = null;
    this.crossTabSeenNoticeIds = /* @__PURE__ */ new Set();
    // The mesh (§20.10)
    this.wroteAsks = /* @__PURE__ */ new Map();
    this.silent = /* @__PURE__ */ new Map();
    this.listing = Promise.resolve();
    this.covering = null;
    this.coverTimer = null;
    const userId = String(options.userId ?? "").trim();
    if (!userId) {
      throw new Error("PeerPigeonStorage requires a non-empty userId");
    }
    this.userId = userId;
    this.peerId = String(options.peerId ?? "").trim();
    this.gossip = options.gossip ?? null;
    this.sessionId = String(options.sessionId ?? "default-session").trim() || "default-session";
    this.syncSecret = String(options.syncSecret ?? "").trim();
    this.dbName = String(options.dbName ?? "peerpigeon-storage-v1").trim() || "peerpigeon-storage-v1";
    this.syncFilter = typeof options.syncFilter === "function" ? options.syncFilter : null;
    this.replicate = (Array.isArray(options.replicate) ? options.replicate : []).map((p) => String(p)).filter(Boolean);
    this.moveToServers = options.moveToServers !== false;
    this.serverWaitMs = Math.max(0, Number(options.serverWaitMs ?? 8e3));
    this.searchOption = options.search === true;
    this.foldOption = options.fold === false ? false : {
      records: Math.max(1, Number(options.fold?.records ?? 200)),
      everyMs: Math.max(1e3, Number(options.fold?.everyMs ?? 5 * 6e4))
    };
    this.owner = String(options.owner ?? "").trim() || null;
    this.clearers = new Set((Array.isArray(options.clearers) ? options.clearers : []).map((k) => String(k).trim()).filter(Boolean));
    this.signingKeys = signerOf(options.signingKeys);
    this.required = options.proofs === "required";
    this.qpubOption = options.qpubOf;
    this.coverAfterMs = options.coverAfterMs ?? 15e3;
    this.ownSigningKeys = this.signingKeys;
    this.onGossipMessageBound = (data) => {
      this.handleGossipMessage(data).catch(() => {
      });
    };
    this.onDirectMessageBound = (data) => {
      const message = data?.message;
      if (!message || typeof message !== "object") return;
      this.handleGossipMessage({
        message: { data: message.data },
        local: false,
        ...typeof message.from === "string" ? { fromPeer: message.from } : {}
      }).catch(() => {
      });
    };
    this.onPeerConnectedBound = ({ peerId }) => {
      this.sendDigest(peerId).catch(() => {
      });
    };
    this.crossTabStorageEventBound = (event) => {
      this.handleCrossTabStorageEvent(event);
    };
    this.crossTabChannelMessageBound = (event) => {
      this.handleCrossTabChannelMessage(event);
    };
  }
  async init() {
    if (this.closed) {
      throw new Error("PeerPigeonStorage is closed");
    }
    if (this.driver) return;
    this.driver = await this.createDriver();
    this.setupCrossTabSync();
    if (this.gossip) {
      this.gossip.on("messageReceived", this.onGossipMessageBound);
      this.gossip.on("directMessageReceived", this.onDirectMessageBound);
      this.gossip.on("peerConnected", this.onPeerConnectedBound);
      for (const peerId of this.gossip.connectedPeers?.() ?? []) {
        this.sendDigest(peerId).catch(() => {
        });
      }
    }
  }
  on(event, listener) {
    if (event !== "change") return;
    this.listeners.add(listener);
  }
  subscribe(listener) {
    this.on("change", listener);
    return () => {
      this.off("change", listener);
    };
  }
  /** Subscribe to remote updates for one exact storage-space/key pair. */
  subscribeKey(space, key) {
    const normalizedKey = this.normalizeKey(key);
    const subscriptionKey = this.makePk(space, normalizedKey);
    this.subscribedKeys.add(subscriptionKey);
    this.subscribedEntries.set(subscriptionKey, { space, key: normalizedKey });
    return () => this.unsubscribeKey(space, normalizedKey);
  }
  /** Stop accepting remote updates for one exact storage-space/key pair. */
  unsubscribeKey(space, key) {
    const normalizedKey = this.normalizeKey(key);
    const subscriptionKey = this.makePk(space, normalizedKey);
    this.subscribedKeys.delete(subscriptionKey);
    this.subscribedEntries.delete(subscriptionKey);
  }
  /** Return whether this instance accepts remote updates for a key. */
  isSubscribed(space, key) {
    const normalizedKey = this.normalizeKey(key);
    return this.subscribedKeys.has(this.makePk(space, normalizedKey));
  }
  /** Update the mesh peer ID recorded on subsequent local mutations. */
  setPeerId(peerId) {
    this.peerId = String(peerId ?? "").trim();
  }
  off(event, listener) {
    if (event !== "change") return;
    this.listeners.delete(listener);
  }
  async put(space, key, value, options = {}) {
    if (this.owner && this.signingKeys?.pub !== this.owner) throw new Error("Only its owner writes to this room");
    if ((space === "user" || space === "frozen") && !await this.requireDriver().get(this.makePk(space, key)) && await this.serversLinked()) {
      await this.readFromServers(space, key);
    }
    const mutation = await this.applyLocalUpsert(space, key, value, options, false);
    await this.listFirst(mutation);
    if (space !== "private" && !options.silent) {
      await this.broadcastMutation(mutation);
    }
    const waits = !!(options.waitForServers || options.requireServers);
    let taken = 0;
    if (space !== "private") {
      if (waits) {
        if (await this.serversLinked()) taken = await this.pushToServers(mutation);
      } else void this.pushToServers(mutation);
    }
    if (options.requireServers && taken < 1) {
      throw Object.assign(new Error("No storage server took the write: it is in this node alone"), { code: "no-servers" });
    }
    const record = await this.get(space, key);
    return waits && record ? { ...record, servers: taken } : record;
  }
  async putSystem(space, key, value, options = {}) {
    if (space !== "epublic") {
      throw new Error("putSystem is only allowed for epublic space");
    }
    const mutation = await this.applyLocalUpsert(space, key, value, options, true);
    await this.listFirst(mutation);
    await this.broadcastMutation(mutation);
    void this.pushToServers(mutation);
    return await this.get(space, key);
  }
  async get(space, key) {
    const driver = this.requireDriver();
    const pk = this.makePk(space, key);
    let persisted = await driver.get(pk);
    if (!persisted && space !== "private" && await this.serversLinked()) {
      await this.readFromServers(space, this.normalizeKey(key));
      persisted = await driver.get(pk);
    }
    if (!persisted) return null;
    let value;
    try {
      value = await this.decodeValueForRead(persisted, this.userId);
    } catch {
      if (space === "private") return null;
      throw new Error("Failed to decode storage value");
    }
    return {
      space: persisted.space,
      key: persisted.key,
      value,
      ownerId: persisted.ownerId,
      modifiedBy: persisted.modifiedBy ?? null,
      signer: persisted.signer ?? null,
      createdAt: persisted.createdAt,
      updatedAt: persisted.updatedAt,
      version: this.normalizeStorageVersion(persisted.version, this.versionSourceToken(persisted.ownerId ?? this.userId))
    };
  }
  /**
   * The record as the room's storage servers have it now (taken here when it is newer than the copy kept
   * here), else the copy kept here. get() reads the servers only when nothing is kept here, so a page that
   * read a record before goes on seeing that copy until a change reaches it; fetch() asks first.
   */
  async fetch(space, key) {
    if (space !== "private" && await this.serversLinked()) await this.readFromServers(space, this.normalizeKey(key));
    return this.get(space, key);
  }
  async retrieve(space, key, options = {}) {
    const normalizedKey = this.normalizeKey(key);
    this.subscribeKey(space, normalizedKey);
    const existing = await this.get(space, normalizedKey);
    if (space === "private") return existing;
    if (!this.gossip) return existing;
    const reqId = `${this.makeMutationId(this.userId)}-req`;
    const request = {
      __ppType: "pp-storage-req-v1",
      reqId,
      space,
      key: normalizedKey,
      actorId: this.userId,
      timestamp: Date.now(),
      ...this.peerId ? { origin: this.peerId } : {}
    };
    const fullTimeoutMs = Math.max(100, Math.floor(Number(options.timeoutMs ?? 2e3)));
    if (existing) {
      void this.broadcastSyncPayload(request).catch(() => {
      });
      return existing;
    }
    const timeoutMs = Math.min(fullTimeoutMs, this.expectedAnswerMs());
    const askedAt = Date.now();
    return await new Promise(async (resolve) => {
      const timeout = setTimeout(async () => {
        this.pendingRetrieveRequests.delete(reqId);
        const latest = await this.get(space, normalizedKey);
        done(latest);
      }, timeoutMs);
      let retry = null;
      const done = (value) => {
        if (retry) clearInterval(retry);
        resolve(value);
      };
      this.pendingRetrieveRequests.set(reqId, {
        resolve: (value) => {
          if (value) this.noteAnswerTime(Date.now() - askedAt);
          done(value);
        },
        timeout
      });
      await this.broadcastSyncPayload(request);
      retry = setInterval(() => {
        if (!this.pendingRetrieveRequests.has(reqId)) {
          if (retry) clearInterval(retry);
          return;
        }
        void this.broadcastSyncPayload({ ...request, timestamp: Date.now(), retry: true }).catch(() => {
        });
      }, Math.min(RETRIEVE_RETRY_MS, Math.max(300, Math.floor(timeoutMs / 2))));
      retry.unref?.();
    });
  }
  /** How long to wait for a Get's answer: twice the slowest recent answer, within bounds. */
  expectedAnswerMs() {
    if (this.retrieveAnswerTimes.length < 3) return RETRIEVE_FIRST_WAIT_MS;
    return Math.max(RETRIEVE_MIN_WAIT_MS, 2 * Math.max(...this.retrieveAnswerTimes));
  }
  noteAnswerTime(ms) {
    this.retrieveAnswerTimes.push(ms);
    if (this.retrieveAnswerTimes.length > 8) this.retrieveAnswerTimes.shift();
  }
  async delete(space, key) {
    if (this.owner && this.signingKeys?.pub !== this.owner) throw new Error("Only its owner writes to this room");
    const mutation = await this.applyLocalDelete(space, key, false);
    if (!mutation) return false;
    await this.listFirst(mutation);
    if (space !== "private") {
      await this.broadcastMutation(mutation);
      void this.pushToServers(mutation);
    }
    return true;
  }
  async deleteSystem(space, key) {
    if (space !== "epublic") {
      throw new Error("deleteSystem is only allowed for epublic space");
    }
    const mutation = await this.applyLocalDelete(space, key, true);
    if (!mutation) return false;
    await this.listFirst(mutation);
    await this.broadcastMutation(mutation);
    void this.pushToServers(mutation);
    return true;
  }
  async list(space) {
    const driver = this.requireDriver();
    const linked = space !== "private" && await this.serversLinked();
    const persisted = await driver.listBySpace(space);
    if (linked) {
      const here = new Set(persisted.map((r) => r.key));
      for (const record of await this.listFromServers(space)) if (!here.has(record.key)) persisted.push(record);
    }
    const out = [];
    for (const record of persisted) {
      let value;
      try {
        value = await this.decodeValueForRead(record, this.userId);
      } catch {
        if (record.space === "private") continue;
        throw new Error("Failed to decode storage value");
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
        version: this.normalizeStorageVersion(record.version, this.versionSourceToken(record.ownerId ?? this.userId))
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
  async listPage(space, options = {}) {
    const limit = Math.max(1, Math.min(1e3, Math.floor(Number(options.limit) || 50)));
    const after = typeof options.after === "string" ? options.after : null;
    const pages = PAGES_SPACES.includes(space) && space !== "private" && await this.serversLinked() ? await this.roomPages().catch(() => null) : null;
    if (!pages) {
      const all = (await this.list(space)).filter((r) => after === null || r.key > after);
      return { records: all.slice(0, limit), next: all.length > limit ? all[limit - 1].key : null };
    }
    const recent = await this.recentOf(space);
    const persisted = /* @__PURE__ */ new Map();
    let more = false;
    try {
      const prefix = `${space} `;
      let n = 0;
      for await (const [, m] of pages.range({ prefix, ...after !== null ? { gt: prefix + after } : {}, limit: limit + recent.size + 1 })) {
        if (++n > limit + recent.size) {
          more = true;
          break;
        }
        if (this.isStorageMutation(m) && m.space === space && !recent.has(m.key) && await this.pagesEntryOk(m)) persisted.set(m.key, m.op === "upsert" && m.record ? { ...m.record, pk: this.makePk(space, m.key), updatedAt: m.timestamp } : null);
      }
    } catch {
      const all = (await this.list(space)).filter((r) => after === null || r.key > after);
      return { records: all.slice(0, limit), next: all.length > limit ? all[limit - 1].key : null };
    }
    for (const [key, m] of recent) if (after === null || key > after) persisted.set(key, m.op === "upsert" && m.record ? { ...m.record, pk: this.makePk(space, key), updatedAt: m.timestamp } : null);
    const driver = this.requireDriver();
    const keys = [...persisted.keys()].sort();
    const records = [];
    for (const key of keys) {
      if (records.length === limit) {
        more = true;
        break;
      }
      const here = await driver.get(this.makePk(space, key));
      const p = here && (!persisted.get(key) || here.updatedAt >= persisted.get(key).updatedAt) ? here : persisted.get(key);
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
  async search(space, query, options = {}) {
    const limit = Math.max(1, Math.min(1e3, Math.floor(Number(options.limit) || 20)));
    const pages = PAGES_SPACES.includes(space) && await this.serversLinked() ? await this.roomPages().catch(() => null) : null;
    const indexed = pages ? (await pages.stats().catch(() => null))?.search ?? false : false;
    const hits = [];
    const taken = /* @__PURE__ */ new Set();
    let rest;
    if (pages && indexed) {
      const recent = await this.recentOf(space);
      try {
        const found = await pages.search(query, { limit: limit + recent.size, values: true });
        for (const h of found.hits) {
          const m = h.value;
          if (!m || !this.isStorageMutation(m) || m.space !== space || recent.has(m.key) || m.op !== "upsert" || !m.record || !await this.pagesEntryOk(m)) continue;
          const r = await this.recordOf({ ...m.record, pk: this.makePk(space, m.key), updatedAt: m.timestamp }).catch(() => null);
          if (r) {
            hits.push({ ...r, score: h.score });
            taken.add(r.key);
          }
        }
        rest = [];
        for (const m of recent.values()) {
          if (m.op !== "upsert" || !m.record) continue;
          const r = await this.recordOf({ ...m.record, pk: this.makePk(space, m.key), updatedAt: m.timestamp }).catch(() => null);
          if (r) rest.push(r);
        }
      } catch {
        rest = await this.list(space);
        hits.length = 0;
        taken.clear();
      }
    } else {
      rest = await this.list(space);
    }
    if (rest.length) {
      const blobs = /* @__PURE__ */ new Map();
      const roots = /* @__PURE__ */ new Map();
      const memory = new PeerPigeonPages(
        { put: async (_s, k, v) => {
          roots.set(k, v);
        }, get: async (_s, k) => roots.has(k) ? { value: roots.get(k) } : null },
        { putBlob: async (b) => {
          blobs.set([...new Uint8Array(await subtle().digest("SHA-256", b))].map((x) => x.toString(16).padStart(2, "0")).join(""), b);
          return 1;
        }, getBlob: async (h) => blobs.get(h) ?? null },
        { name: "search", search: true }
      );
      await memory.setMany(rest.filter((r) => !taken.has(r.key)).map((r) => [r.key, r.value]));
      const found = await memory.search(query, { limit });
      const byKey = new Map(rest.map((r) => [r.key, r]));
      for (const h of found.hits) {
        const r = byKey.get(h.key);
        if (r) hits.push({ ...r, score: h.score });
      }
    }
    return hits.sort((a, b) => b.score - a.score).slice(0, limit);
  }
  /** The newest change to each of a space's keys that the servers took after the room's pages store. */
  async recentOf(space) {
    const out = /* @__PURE__ */ new Map();
    if (!this.servers || !this.serverIds) return out;
    const { tag: tag2 } = await this.slotOf(space, "");
    const { recs } = await this.servers.listSince(this.serverIds.room, tag2, this.pagesSeen);
    for (const rec of recs) {
      const m = await this.decryptSyncEnvelope(rec.blob);
      if (!this.isStorageMutation(m) || m.space !== space) continue;
      const had = out.get(m.key);
      if (!had || had.timestamp < m.timestamp) out.set(m.key, m);
    }
    return out;
  }
  /** A record as list() gives it. */
  async recordOf(record) {
    return {
      space: record.space,
      key: record.key,
      value: await this.decodeValueForRead(record, this.userId),
      ownerId: record.ownerId,
      modifiedBy: record.modifiedBy ?? null,
      signer: record.signer ?? null,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      version: this.normalizeStorageVersion(record.version, this.versionSourceToken(record.ownerId ?? this.userId))
    };
  }
  async close() {
    if (this.closed) return;
    this.closed = true;
    if (this.foldTimer) {
      clearTimeout(this.foldTimer);
      this.foldTimer = null;
    }
    if (this.coverTimer) {
      clearTimeout(this.coverTimer);
      this.coverTimer = null;
    }
    this.servers = null;
    this.serversReady = false;
    this.serversWaitDone?.();
    if (this.gossip) {
      this.gossip.off("messageReceived", this.onGossipMessageBound);
      this.gossip.off("directMessageReceived", this.onDirectMessageBound);
      this.gossip.off("peerConnected", this.onPeerConnectedBound);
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
  actorFor(space) {
    return this.signingKeys && space !== "private" ? this.signingKeys.pub : this.userId;
  }
  /** The id records this node owns carry: its signing key when it signs, else its user id. */
  ownerIdentity() {
    return this.signingKeys?.pub ?? this.userId;
  }
  /** What a signature covers: everything a record says, but where it is kept. */
  signedText(op, r) {
    return JSON.stringify(["pp-storage-signed-v1", op, r.space, r.key, r.ownerId ?? null, r.value ?? null, r.version, r.updatedAt]);
  }
  /** The key that signed a change, if its signature holds (and an upsert's time is its record's); else null. */
  async verifiedSigner(mutation, from = []) {
    try {
      if (mutation.op === "delete") {
        if (typeof mutation.signer !== "string" || typeof mutation.sig !== "string") return null;
        const existing = await this.requireDriver().get(this.makePk(mutation.space, mutation.key));
        const text2 = this.signedText("delete", { space: mutation.space, key: mutation.key, ownerId: existing?.ownerId ?? mutation.ownerId ?? null, value: null, version: 0, updatedAt: mutation.timestamp });
        return await (0, import_unsea4.verifyMessage)(text2, mutation.sig, mutation.signer) && await this.provenEnough(mutation, text2, from) ? mutation.signer : null;
      }
      const r = mutation.record;
      if (!r || typeof r.signer !== "string" || typeof r.sig !== "string") return null;
      if (r.updatedAt !== mutation.timestamp || r.space !== mutation.space || r.key !== mutation.key) return null;
      const text = this.signedText("upsert", r);
      return await (0, import_unsea4.verifyMessage)(text, r.sig, r.signer) && await this.provenEnough(mutation, text, from) ? r.signer : null;
    } catch {
      return null;
    }
  }
  // ---------------------------------------------------------------- what a person wrote (§20)
  /** A change's entry in its writer's list (§20.1). */
  async entryOf(space, key, text, at) {
    const { room, seed } = this.serverIds ?? await this.idsOf();
    const k = space === "user" || this.owner ? await wroteSlotKey(room, (await this.slotOf(space, key)).slot) : await wroteHash(`${seed}:wrote:${space}:${key}`);
    return { k, v: await wroteHash(`${seed}
${text}`), at };
  }
  /** The lists read and written here: over the servers' link, or by the mesh alone. */
  book() {
    if (this.servers) return WroteBook.of(this.servers);
    const on = this.gossip ?? this;
    let link = meshOnly.get(on);
    if (!link) meshOnly.set(on, link = noServers(new MemoryBlobCache()));
    return WroteBook.of(link);
  }
  /** The peers a message came by: the neighbour that passed it on, then the peer it is from. */
  cameBy(data) {
    return [.../* @__PURE__ */ new Set([data.fromPeer, data.message.sender])].filter((p) => typeof p === "string" && !!p && p !== this.peerId);
  }
  isWroteAsk(v) {
    const a = v;
    return a?.__ppType === "pp-storage-wrote-req-v1" && typeof a.req === "string" && a.req.length <= 128 && typeof a.origin === "string" && !!a.origin && typeof a.list === "string" && LIST_ID.test(a.list);
  }
  isWroteAnswer(v) {
    const a = v;
    return a?.__ppType === "pp-storage-wrote-res-v1" && typeof a.req === "string";
  }
  askWrote(send, q, enough = () => true) {
    const req = `${this.makeMutationId(this.userId)}-wrote`;
    return new Promise((resolve) => {
      const done = (a) => {
        clearTimeout(timer);
        this.wroteAsks.delete(req);
        resolve(a);
      };
      let timer = setTimeout(() => done(null), WROTE_ASK_MS), first = true;
      this.wroteAsks.set(req, (a) => {
        if (enough(a)) return done(a);
        if (first) {
          first = false;
          clearTimeout(timer);
          timer = setTimeout(() => done(a), WHO_GRACE_MS);
        }
      });
      this.syncEnvelope({ __ppType: "pp-storage-wrote-req-v1", req, actorId: this.userId, origin: this.peerId, ...q }).then((e) => {
        if (!send(e)) done(null);
      }).catch(() => done(null));
    });
  }
  meshOf(peers) {
    if (!peers.length || !this.gossip?.sendDirect || !this.peerId) return null;
    return {
      peers,
      ask: async (peer, list, q) => {
        if ((this.silent.get(peer) ?? 0) > Date.now()) return null;
        let sent = false;
        const a = await this.askWrote((e) => sent = this.gossip.sendDirect(peer, e) !== null, { list, ...q });
        if (!a) {
          if (sent) {
            this.silent.set(peer, Date.now() + WROTE_SILENT_MS);
            if (this.silent.size > 500) this.silent.delete(this.silent.keys().next().value);
          }
          return null;
        }
        const blobs = {};
        for (const [address, d] of Object.entries(a.blobs ?? {}).slice(0, 4)) if (typeof d === "string") {
          try {
            blobs[address] = fromB64(d);
          } catch {
          }
        }
        return { roots: Array.isArray(a.roots) ? a.roots : [], blobs };
      }
    };
  }
  async answerWrote(ask) {
    if (ask.origin === this.peerId || !this.gossip?.sendDirect) return;
    void this.ownList();
    if (isWroteKeys(this.signingKeys) && ask.list === await wroteRoomOf(this.signingKeys.pub, this.signingKeys.qpub)) await this.listUnlisted(false);
    const list = this.book().list(ask.list);
    const answer = { __ppType: "pp-storage-wrote-res-v1", req: ask.req, actorId: this.userId, from: this.peerId };
    if (ask.who) {
      if (!list?.held) return;
      answer.holds = true;
    } else if (Array.isArray(ask.addrs)) {
      answer.blobs = {};
      for (const address of ask.addrs.slice(0, 4)) {
        const sealed = typeof address === "string" && LIST_ID.test(address) ? await this.book().page(address) : null;
        if (sealed) answer.blobs[address] = toB64(sealed);
      }
    } else answer.roots = await list?.give(ask.have && typeof ask.have === "object" ? ask.have : {}) ?? [];
    this.gossip.sendDirect(ask.origin, await this.syncEnvelope(answer));
  }
  /** Peers on the mesh that have this list, a few at most. */
  async whoHas(list) {
    if (!this.gossip || !this.peerId) return [];
    const peers = /* @__PURE__ */ new Set();
    await this.askWrote((e) => {
      this.gossip.broadcast(e);
      return true;
    }, { list, who: 1 }, (a) => {
      if (a.holds && typeof a.from === "string" && a.from) peers.add(a.from);
      return peers.size >= WHO_PEERS;
    });
    return [...peers];
  }
  /** This person's own list, when they have post-quantum keys. */
  ownList() {
    return isWroteKeys(this.signingKeys) ? this.book().writer(this.signingKeys) : null;
  }
  unlistedPk(pub, k) {
    return `__unlisted:${pub}:${k}`;
  }
  /**
   * Puts a change this node just signed in its person's list (§20.3). Resolves once this device has it kept, and
   * can give it to a peer that asks (§20.10); the list on the servers follows.
   */
  async listWritten(mutation) {
    const keys = this.signingKeys;
    if (!isWroteKeys(keys) || mutation.space === "private") return;
    const text = mutation.op === "delete" ? this.signedText("delete", { space: mutation.space, key: mutation.key, ownerId: mutation.ownerId ?? null, value: null, version: 0, updatedAt: mutation.timestamp }) : this.signedText("upsert", mutation.record);
    const item = await this.entryOf(mutation.space, mutation.key, text, mutation.timestamp);
    const row = { pk: this.unlistedPk(keys.pub, item.k), space: UNLISTED_SPACE, key: item.k, v: item.v, at: item.at, pub: keys.pub, qpub: keys.qpub };
    await this.requireDriver().put(row);
    void this.ownList()?.add([this.asItem(row)]).catch(() => {
    });
  }
  asItem(row) {
    return { k: row.key, v: row.v, at: row.at, done: () => {
      void (async () => {
        const kept = await this.driver?.get(row.pk);
        if (kept && kept.at === row.at && kept.v === row.v) await this.driver?.delete(row.pk);
      })().catch(() => {
      });
    } };
  }
  /** The change kept for its list before it goes out in `required` (§20.7), beside it otherwise. */
  async listFirst(mutation) {
    const listed = this.listWritten(mutation).catch(() => {
    });
    this.listing = this.listing.then(() => listed);
    if (this.required) await listed;
  }
  /** Once all this node signed so far is in its person's list on the servers (false: no server took that). */
  async listed() {
    await this.listing;
    return await this.ownList()?.settled() ?? false;
  }
  /** What was written while no server could be reached, or in a visit that ended first, goes in the list now. */
  async listUnlisted(wait = true) {
    const list = this.ownList();
    if (!list) return;
    const rows = await this.requireDriver().listBySpace(UNLISTED_SPACE);
    const mine = rows.filter((r) => r.pub === list.pub && r.qpub === list.qpub);
    if (!mine.length) return;
    const added = list.add(mine.map((r) => this.asItem(r)));
    if (wait) await added;
    else void added.catch(() => {
    });
  }
  /**
   * §20.13: what this person wrote in this room before they had a list, put in it as the servers hold it now: in
   * their own room all of it, in any other what this device keeps or noted that it wrote. Done once for each list on
   * a device; by itself, `coverAfterMs` after the room's servers link, so an app calls it only for a room it opens
   * briefly. Resolves with how many it listed, or null when it can't be done now (no keys, no server, `required`).
   */
  async coverWritten() {
    return this.covering ?? (this.covering = this.coverNow().catch(() => null).finally(() => {
      this.covering = null;
    }));
  }
  scheduleCover() {
    if (this.coverTimer || this.required || this.coverAfterMs < 0 || !isWroteKeys(this.signingKeys)) return;
    this.coverTimer = setTimeout(() => {
      this.coverTimer = null;
      if (!this.closed) void this.coverWritten();
    }, this.coverAfterMs);
    this.coverTimer.unref?.();
  }
  async coverNow() {
    const list = this.ownList(), me = this.signingKeys?.pub;
    if (!list || !me || this.required || !this.servers || !this.serverIds || !this.serversUp()) return null;
    const pk = `__covered:${await wroteRoomOf(list.pub, list.qpub)}`;
    if (await this.requireDriver().get(pk)) return 0;
    const now3 = this.owner ? this.owner === me ? await this.ownedNow() : [] : await this.writtenNow(me);
    if (!now3 || this.closed || this.signingKeys?.pub !== me) return null;
    const items = [];
    for (const m of now3) {
      const text = m.op === "delete" ? this.signedText("delete", { space: m.space, key: m.key, ownerId: m.ownerId ?? null, value: null, version: 0, updatedAt: m.timestamp }) : this.signedText("upsert", m.record);
      items.push(await this.entryOf(m.space, m.key, text, m.timestamp));
    }
    if (items.length && !await list.add(items)) return null;
    if (this.closed) return items.length;
    await this.requireDriver().put({ pk, space: COVERED_SPACE, key: pk, at: Date.now() });
    return items.length;
  }
  /** The newest change the servers hold of each record of this person's own room; null when they could not all be read. */
  async ownedNow() {
    const newest = /* @__PURE__ */ new Map();
    const take = async (m) => {
      if (!this.isStorageMutation(m) || m.space === "private" || !await this.entryOk(m)) return;
      const k = `${m.space} ${m.key}`, had = newest.get(k);
      if (!had || had.timestamp < m.timestamp) newest.set(k, m);
    };
    const pages = await this.roomPages();
    let since = {};
    if (pages) {
      for await (const [, m] of pages.range()) {
        if (this.closed) return null;
        await take(m);
      }
      since = { ...this.pagesSeen };
    }
    for (const space of ["public", "user", "frozen", "epublic"]) {
      const { tag: tag2 } = await this.slotOf(space, "");
      const got = await this.servers.listSince(this.serverIds.room, tag2, PAGES_SPACES.includes(space) ? since : {});
      if (!Object.keys(got.now).length) return null;
      for (const rec of got.recs) if (this.closed) return null;
      else await take(await this.decryptSyncEnvelope(rec.blob));
    }
    const out = [];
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
  async writtenNow(me) {
    const driver = this.requireDriver(), keys = /* @__PURE__ */ new Map();
    for (const space of ["public", "user", "frozen", "epublic"]) {
      for (const r of await driver.listBySpace(space)) if (r.signer === me) keys.set(`${space} ${r.key}`, [space, r.key]);
    }
    for (const row of await driver.listBySpace(WRITTEN_SPACE)) keys.set(`${row.wrote} ${row.key}`, [row.wrote, row.key]);
    const out = [], all = [...keys.values()];
    for (let i = 0; i < all.length && !this.closed; i += COVER_LANES) {
      for (const m of await Promise.all(all.slice(i, i + COVER_LANES).map(([space, key]) => this.heldNow(space, key)))) {
        if (m && (m.op === "delete" ? m.signer : m.record?.signer) === me) out.push(m);
      }
    }
    return out;
  }
  /** The newest change the servers hold of one record, when its signature holds; else null. */
  async heldNow(space, key) {
    if (!this.servers || !this.serverIds) return null;
    const rec = await this.servers.get(this.serverIds.room, (await this.slotOf(space, key)).slot).catch(() => null);
    const m = rec ? await this.decryptSyncEnvelope(rec.blob).catch(() => null) : null;
    return this.isStorageMutation(m) && m.space === space && m.key === key && await this.entryOk(m) ? m : null;
  }
  /** Whether what this node signed here before it kept a list is put in it: its own records, as this device keeps them. */
  async listOwn() {
    const list = this.ownList();
    if (!list) return 0;
    const items = [];
    for (const space of ["public", "user", "frozen", "epublic"]) {
      for (const r of await this.requireDriver().listBySpace(space)) {
        if (r.signer === list.pub) items.push(await this.entryOf(space, r.key, this.signedText("upsert", r), r.updatedAt));
      }
    }
    return items.length && await list.add(items) ? items.length : 0;
  }
  /** A key's post-quantum half, from this node's own pair or from whoever the app trusts (qpubOf); null when not known. */
  async qpubFor(pub) {
    const own = this.signingKeys?.pub === pub ? this.signingKeys.qpub : void 0;
    const qpub = own ?? await Promise.resolve(this.qpubOption?.(pub)).catch(() => null);
    return typeof qpub === "string" && qpub ? qpub : null;
  }
  async prove(signer, space, key, text, at, from = [], ask = false) {
    const qpub = await this.qpubFor(signer);
    if (!qpub) return "unknown";
    const { k, v } = await this.entryOf(space, key, text, at);
    const list = this.book().reader(signer, qpub);
    const by = (peers) => {
      const via = this.meshOf(peers);
      return via ? { via, first: true } : void 0;
    };
    if (from.length) return list.holds(k, v, at, by(from));
    const up = this.serversUp();
    const said = up ? await list.holds(k, v, at) : "unknown";
    if (said === "proven" || !ask) return up ? said : list.holds(k, v, at);
    const mesh = by(await this.whoHas(await wroteRoomOf(signer, qpub)));
    if (!mesh) return up ? said : list.holds(k, v, at);
    const near = await list.holds(k, v, at, mesh);
    return near === "proven" || !up ? near : said;
  }
  /** §20.7: in `required`, a change its writer's list does not prove counts as one with a bad signature. */
  async provenEnough(m, text, from) {
    if (!this.required) return true;
    return await this.prove(m.op === "delete" ? m.signer : m.record?.signer, m.space, m.key, text, m.timestamp, from) === "proven";
  }
  /**
   * Whether the record here (or on the room's servers) is proven by its writer's list, with a post-quantum
   * signature (§20.6). 'unknown' when there is no way to tell; only 'proven' proves anything.
   */
  async proof(space, key) {
    const k = this.normalizeKey(key);
    if (space === "private" || !await this.get(space, k)) return "unknown";
    const r = await this.requireDriver().get(this.makePk(space, k));
    if (!r?.signer || !r.sig) return "unknown";
    const text = this.signedText("upsert", r);
    if (!await (0, import_unsea4.verifyMessage)(text, r.sig, r.signer).catch(() => false)) return "unproven";
    return this.prove(r.signer, space, k, text, r.updatedAt, [], true);
  }
  // ---------------------------------------------------------------- servers
  /**
   * Uses storage servers (a link from storage-servers.ts) for this room: its
   * records go to the room's closest servers, the ones already here are moved
   * to them once they are there, and changes others make arrive from them.
   */
  async attachServers(link) {
    this.expectServers();
    const { room, seed } = await this.idsOf();
    this.servers = link;
    this.serverIds = { room, seed };
    link.on((event) => {
      if (this.closed || this.servers !== link) return;
      if (event.type === "servers" && event.room === room) {
        const ready = event.servers.length > 0;
        const cameUp = ready && !this.serversReady;
        this.serversReady = ready;
        if (ready) this.serversWaitDone?.();
        if (cameUp) {
          void this.listUnlisted().catch(() => {
          });
          void this.migrateToServers().catch(() => {
          });
          void this.pullFromServers().catch(() => {
          });
          this.scheduleFold();
          this.scheduleCover();
        }
      } else if (event.type === "changed" && event.rec.room === room) {
        void this.applyServerRecord(event.rec, false).catch(() => {
        });
      } else if (event.type === "cleared" && event.room === room) {
        void this.applyServerClear(event).catch(() => {
        });
      }
    });
    link.keep(room, await visitorOf(room, this.ownerIdentity()));
    if (link.serversFor(room).length > 0 && !this.serversReady) {
      this.serversReady = true;
      this.serversWaitDone?.();
      void this.listUnlisted().catch(() => {
      });
      void this.migrateToServers().catch(() => {
      });
      void this.pullFromServers().catch(() => {
      });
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
  async pullFromServers() {
    if (!this.servers || !this.serverIds) return;
    const pages = await this.roomPages().catch(() => null);
    for (const space of ["public", "user"]) {
      if (this.closed) return;
      const watched = [...this.subscribedKeys].filter((pk) => pk.startsWith(`${space}:`)).map((pk) => pk.slice(space.length + 1));
      if (!this.replicate.length && !watched.length) continue;
      const newest = /* @__PURE__ */ new Map();
      const take = async (m) => {
        if (!this.isStorageMutation(m) || m.space !== space || !this.usesLocally(space, m.key)) return;
        const had = newest.get(m.key);
        if (!had || had.timestamp < m.timestamp) newest.set(m.key, m);
      };
      let since = {};
      if (pages) {
        try {
          for (const prefix of this.replicate) {
            for await (const [, m] of pages.range({ prefix: `${space} ${prefix}` })) {
              if (this.isStorageMutation(m) && await this.pagesEntryOk(m)) await take(m);
            }
          }
          const got = await pages.getMany(watched.map((key) => `${space} ${key}`));
          for (const m of got) if (m && this.isStorageMutation(m) && await this.pagesEntryOk(m)) await take(m);
          since = this.pagesSeen;
        } catch {
          newest.clear();
          since = {};
        }
      }
      const { tag: tag2 } = await this.slotOf(space, "");
      const { recs } = await this.servers.listSince(this.serverIds.room, tag2, since);
      for (const rec of recs) await take(await this.decryptSyncEnvelope(rec.blob).catch(() => null));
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
  async eraseFromServers(waitMs = 6e3) {
    if (!this.owner || !this.servers || !this.serverIds || this.signingKeys?.pub !== this.owner) return null;
    const keys = this.signingKeys, priv = keys.priv;
    const hybrid = isWroteKeys(keys) ? { qpub: keys.qpub, sign: (text) => (0, import_unsea4.signMessage)(text, keys) } : void 0;
    const room = this.serverIds.room;
    const tags = /* @__PURE__ */ new Set();
    for (const space of ["public", "user", "frozen", "epublic"]) tags.add((await this.slotOf(space, "")).tag);
    tags.add((await this.pagesSlot()).tag);
    let erased = 0, took = false;
    for (const id of this.servers.serversFor(room)) {
      const recs = await this.servers.listAt(id, room, waitMs).catch(() => null);
      if (!recs) continue;
      const slots = recs.filter((r) => tags.has(r.tag)).map((r) => r.slot);
      if (!slots.length) {
        took = true;
        continue;
      }
      const n = await this.servers.clearAt(id, room, slots, (text) => (0, import_unsea4.signMessage)(text, priv), waitMs, { erase: true, by: this.owner, ...hybrid ? { hybrid } : {} }).catch(() => null);
      if (n !== null) {
        took = true;
        erased += n;
      }
    }
    return took ? erased : null;
  }
  /**
   * Sign this peer's changes as an account from now on: its keys (after the
   * person signs in), so what they write is theirs on every device they sign
   * in from. null goes back to the keys this storage started with (signing out).
   */
  signAs(keys) {
    this.signingKeys = signerOf(keys) ?? this.ownSigningKeys;
    if (this.serversReady) {
      void this.listUnlisted().catch(() => {
      });
      this.scheduleCover();
    }
  }
  /** Who signs this peer's changes now (an account's key after signAs), or null when unsigned. */
  signer() {
    return this.signingKeys?.pub ?? null;
  }
  /**
   * Storage servers are on their way (the node is linking to them): until they
   * are linked, or serverWaitMs has passed, a read of a record not kept here
   * waits for them rather than finding nothing. A peer that comes back to a
   * room where no other peer is online reads what it left on the servers.
   */
  expectServers() {
    if (this.serversWait || this.serversUp()) return;
    this.serversWait = new Promise((resolve) => {
      const timer = setTimeout(() => done(), this.serverWaitMs);
      const poll = setInterval(() => {
        if (this.serversUp() || this.closed) done();
      }, 200);
      const done = () => {
        clearTimeout(timer);
        clearInterval(poll);
        this.serversWaitDone = null;
        resolve();
      };
      this.serversWaitDone = done;
    });
  }
  /** Whether the room's servers are linked, after waiting for them right after joining. */
  async serversLinked() {
    if (!this.serversUp() && this.serversWait && !this.closed) await this.serversWait;
    return this.serversUp();
  }
  /**
   * Whether the room's servers are linked, as the link has it now. Asked each time rather than
   * kept from the link's events, so a storage never goes on believing there are none.
   */
  serversUp() {
    return !this.closed && this.serverCount() > 0;
  }
  /** Whether the room's servers are linked now, and how many. */
  serverCount() {
    return this.servers && this.serverIds ? this.servers.serversFor(this.serverIds.room).length : 0;
  }
  /** The room's seed, and its room on the servers (§7.1). */
  async idsOf() {
    const seed = `peerpigeon:storage-servers:v1:${this.sessionId}:${this.syncSecret}`;
    return { room: this.owner ? await ownedRoomOf(this.owner) : await sha256Hex(`${seed}:room`), seed };
  }
  async slotOf(space, key) {
    const { seed } = this.serverIds ?? await this.idsOf();
    const slot = await sha256Hex(`${seed}:slot:${space}:${key}`);
    return { slot, tag: (await sha256Hex(`${seed}:space:${space}`)).slice(0, 16), write: await sha256Hex(`${seed}:write:${slot}`) };
  }
  /** Sends one change to the room's servers; resolves with how many took it. */
  async pushToServers(mutation) {
    if (!this.servers || !this.serverIds || !this.serversUp() || mutation.space === "private") return 0;
    try {
      const { slot, tag: tag2, write } = await this.slotOf(mutation.space, mutation.key);
      const blob = await this.encryptSyncPayload(mutation);
      const rec = { room: this.serverIds.room, slot, tag: tag2, at: mutation.timestamp, blob, ...mutation.space === "frozen" ? { once: true } : {} };
      if (this.owner) {
        const signer = mutation.op === "delete" ? mutation.signer : mutation.record?.signer;
        if (!this.signingKeys || this.signingKeys.pub !== this.owner || signer !== this.owner) return 0;
        rec.owner = this.owner;
        rec.osig = await (0, import_unsea4.signMessage)(await ownerText(rec), this.signingKeys.priv);
      } else if (mutation.space === "user" && this.signingKeys) {
        const signer = mutation.op === "delete" ? mutation.signer : mutation.record?.signer;
        if (signer !== this.signingKeys.pub) return 0;
        rec.owner = this.signingKeys.pub;
        rec.osig = await (0, import_unsea4.signMessage)(await ownerText(rec), this.signingKeys.priv);
      }
      if (this.required && isWroteKeys(this.signingKeys) && !await this.ownList().settled()) return 0;
      if (rec.owner && isWroteKeys(this.signingKeys)) rec.wl = await wroteRoomOf(this.signingKeys.pub, this.signingKeys.qpub);
      const said = await this.servers.putAnswers(rec, write);
      if (!said.unlisted || !rec.owner || !isWroteKeys(this.signingKeys) || !await this.listed()) return said.took;
      return (await this.servers?.putAnswers(rec, write))?.took ?? said.took;
    } catch {
      return 0;
    }
  }
  /**
   * Records cleared off a server by a key this node trusts to clear (clearers): its copies of them as old
   * or older go, each with a tombstone so a peer that still has one does not bring it back.
   */
  async applyServerClear(c) {
    if (!(this.clearers.has(c.by) || !!this.owner && c.by === this.owner) || !this.serverIds) return 0;
    if (!await (0, import_unsea4.verifyMessage)(clearText(c.server, c.room, c.slots, c.at, !!c.erase), c.sig, c.by).catch(() => false)) return 0;
    if (this.required || c.qsig !== void 0) {
      const qpub = await this.qpubFor(c.by);
      if (!qpub && this.required) return 0;
      if (qpub && !(c.qsig && await (0, import_unsea4.verifyMessage)(clearText(c.server, c.room, c.slots, c.at, !!c.erase), c.qsig, { pub: c.by, qpub }).catch(() => false))) return 0;
    }
    const slots = new Set(c.slots);
    const driver = this.requireDriver();
    let dropped = 0;
    for (const space of ["public", "user", "frozen", "epublic"]) {
      for (const record of await driver.listBySpace(space)) {
        if (this.closed) return dropped;
        if (record.updatedAt > c.at || !slots.has((await this.slotOf(space, record.key)).slot)) continue;
        const mutation = {
          __ppType: "pp-storage-op-v1",
          opId: this.makeMutationId(this.userId),
          op: "delete",
          space,
          key: record.key,
          actorId: c.by,
          timestamp: c.at,
          record: null,
          ownerId: null
        };
        await driver.delete(record.pk);
        await this.keepTombstone(mutation, null);
        dropped++;
        this.emitChange({ origin: "remote", op: "delete", record: null, space, key: record.key, actorId: c.by });
        this.publishCrossTabNotice({
          __ppType: "pp-storage-cross-tab-v1",
          id: mutation.opId,
          source: this.instanceId,
          op: "delete",
          space,
          key: record.key,
          actorId: c.by,
          timestamp: c.at
        });
      }
    }
    return dropped;
  }
  /** A record from a server: decrypted, checked like any change from the mesh, and kept here. */
  async applyServerRecord(rec, asked) {
    const mutation = await this.decryptSyncEnvelope(rec.blob);
    if (!this.isStorageMutation(mutation) || mutation.space === "private") return false;
    if (!asked && !this.shouldAcceptRemoteSync(mutation.space, mutation.key, { kind: "mutation", actorId: mutation.actorId })) return false;
    return await this.applyRemoteMutation(mutation);
  }
  async readFromServers(space, key) {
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
  async listFromServers(space) {
    if (!this.servers || !this.serverIds) return [];
    try {
      const { tag: tag2 } = await this.slotOf(space, "");
      const newest = /* @__PURE__ */ new Map();
      const pages = space === "frozen" ? null : await this.roomPages().catch(() => null);
      let since = {};
      if (pages) {
        try {
          for await (const [, m] of pages.range({ prefix: `${space} ` })) {
            if (this.isStorageMutation(m) && m.space === space && await this.pagesEntryOk(m)) newest.set(m.key, m);
          }
          since = this.pagesSeen;
        } catch {
          newest.clear();
          since = {};
        }
      }
      const { recs } = await this.servers.listSince(this.serverIds.room, tag2, since);
      for (const rec of recs) {
        const mutation = await this.decryptSyncEnvelope(rec.blob);
        if (!this.isStorageMutation(mutation) || mutation.space !== space || !await this.entryOk(mutation)) continue;
        const had = newest.get(mutation.key);
        if (!had || had.timestamp < mutation.timestamp) newest.set(mutation.key, mutation);
      }
      const out = [];
      for (const mutation of newest.values()) {
        if (mutation.op === "upsert" && mutation.record) out.push({ ...mutation.record, pk: this.makePk(space, mutation.key), updatedAt: mutation.timestamp });
      }
      return out;
    } catch {
      return [];
    }
  }
  // ---------------------------------------------------------------- the room's pages store (pages-storage.md)
  /** Where the room's pages store's root is kept on the servers: a slot and space of its own, apart from records. */
  async pagesSlot() {
    const seed = this.serverIds.seed;
    const slot = await sha256Hex(`${seed}:pages-root`);
    return { slot, tag: (await sha256Hex(`${seed}:pages`)).slice(0, 16), write: await sha256Hex(`${seed}:write:${slot}`) };
  }
  /** The pages store's root as a record on the servers, sealed for the room like records are. */
  pagesRoom() {
    const read = async () => {
      if (!this.servers || !this.serverIds) return null;
      const rec = await this.servers.get(this.serverIds.room, (await this.pagesSlot()).slot);
      if (!rec) {
        this.pagesSeen = {};
        return null;
      }
      const payload = await this.decryptSyncEnvelope(rec.blob);
      if (!payload || payload.__ppType !== "pp-storage-pages-v1") {
        this.pagesSeen = {};
        return null;
      }
      this.pagesSeen = payload.seen && typeof payload.seen === "object" ? payload.seen : {};
      return { value: payload.root };
    };
    return {
      get: read,
      fetch: read,
      put: async (_space, _key, value) => {
        if (!this.servers || !this.serverIds) throw new Error("No storage servers");
        const { slot, tag: tag2, write } = await this.pagesSlot();
        const blob = await this.encryptSyncPayload({ __ppType: "pp-storage-pages-v1", root: value, seen: this.foldSeen });
        const rec = { room: this.serverIds.room, slot, tag: tag2, at: Date.now(), blob };
        if (this.owner) {
          if (!this.signingKeys || this.signingKeys.pub !== this.owner) throw new Error("Only the owner writes an owned room");
          rec.owner = this.owner;
          rec.osig = await (0, import_unsea4.signMessage)(await ownerText(rec), this.signingKeys.priv);
          const list = this.ownList();
          if (list) {
            const item = { k: await wroteSlotKey(rec.room, slot), v: await wroteHash(`${this.serverIds.seed}
${await ownerText(rec)}`), at: rec.at };
            const listed = list.add([item]).catch(() => false);
            if (this.required) await listed;
            if (isWroteKeys(this.signingKeys)) rec.wl = await wroteRoomOf(this.signingKeys.pub, this.signingKeys.qpub);
            const said = await this.servers.putAnswers(rec, write);
            if (!said.took && !(said.unlisted && await listed && await this.servers?.put(rec, write))) throw new Error("No storage server took the pages store");
            this.pagesSeen = this.foldSeen;
            return;
          }
        }
        if (!await this.servers.put(rec, write)) throw new Error("No storage server took the pages store");
        this.pagesSeen = this.foldSeen;
      }
    };
  }
  /** The room's pages store as the servers have it now (read again at most every two seconds), or null. */
  async roomPages() {
    if (!this.servers || !this.serverIds || !this.serversUp()) return null;
    if (this.pages && Date.now() - this.pagesReadAt < 2e3) return this.pages;
    this.pagesReading ?? (this.pagesReading = (async () => {
      const pages = this.pages ?? new PeerPigeonPages(this.pagesRoom(), this.servers, {
        name: `peerpigeon-room:${this.serverIds.room}`,
        secret: this.serverIds.seed,
        search: this.searchOption,
        // Its pages expire unless used: the records are kept on the servers apart from it.
        lease: true,
        // Only a record's value is searched (not who signed it, or when).
        text: (_key, m) => this.isStorageMutation(m) && m.op === "upsert" && m.record ? m.record.value : null
      });
      await pages.load();
      this.pages = pages;
      this.pagesReadAt = Date.now();
      void this.renewPages(pages);
      return pages;
    })().finally(() => {
      this.pagesReading = null;
    }));
    return await this.pagesReading;
  }
  /**
   * Once a day from here: the pages store's pages renewed on the servers (they drop pages nobody renews). A pages store
   * whose pages are gone starts again: read from the records until the next fold, which makes it anew.
   */
  async renewPages(pages, force = false) {
    if (!force && Date.now() - this.lastRenew < 24 * 60 * 60 * 1e3) return;
    this.lastRenew = Date.now();
    const { whole } = await pages.renew().catch(() => ({ whole: true }));
    if (!whole && this.pages === pages) {
      pages.startOver();
      this.pagesSeen = {};
    }
  }
  /** Folds now and then while the room's servers are linked (a random wait first, so peers don't all at once). */
  scheduleFold() {
    if (this.foldOption === false || this.foldTimer || this.closed) return;
    const next = (ms) => {
      this.foldTimer = setTimeout(() => {
        this.foldTimer = null;
        if (this.closed) return;
        void this.fold().catch(() => null).finally(() => {
          if (!this.closed && this.foldOption) next(this.foldOption.everyMs * (0.75 + Math.random() / 2));
        });
      }, ms);
      this.foldTimer.unref?.();
    };
    next(15e3 + Math.random() * 45e3);
  }
  /**
   * Folds the records the room's servers took since the pages store was last folded into it: the newest
   * change to each key, each kept as it is (with its signature), so the fold can't change anybody's.
   * Done when there are `records` of them, or `everyMs` after the last fold (force: now). Removes nothing
   * from the servers. Resolves with how many were folded, or null when there was nothing to do.
   */
  fold(force = false) {
    this.folding ?? (this.folding = this.foldNow(force).finally(() => {
      this.folding = null;
    }));
    return this.folding;
  }
  /**
   * Whether a pages store entry may be read as a record: signed by whoever may write it (its owner for a user
   * record, the room's owner in an owned room), as a change from a peer must be. A signed room takes no
   * unsigned entry. Checked once for each signature.
   */
  async pagesEntryOk(m) {
    return PAGES_SPACES.includes(m.space) && await this.entryOk(m);
  }
  /** Whether a change read in a listing passes what a change from a peer does (§3.5). */
  async entryOk(m) {
    const sig = m.op === "delete" ? m.sig : m.record?.sig;
    const signerOf2 = m.op === "delete" ? m.signer : m.record?.signer;
    if (typeof sig !== "string" || typeof signerOf2 !== "string") return !this.signingKeys && !this.owner && !this.required;
    const id = JSON.stringify([m.op, m.space, m.key, m.timestamp, m.ownerId ?? null, m.signer ?? null, sig, m.record ?? null]);
    const known = this.checkedEntries.get(id);
    if (known !== void 0) return known;
    let ok = false;
    const signer = await this.verifiedSigner(m);
    if (signer && (!this.owner || signer === this.owner)) {
      const ownerId = m.op === "delete" ? m.ownerId ?? null : m.record?.ownerId ?? null;
      ok = m.space !== "user" || ownerId === signer;
    }
    if (this.checkedEntries.size > 5e4) this.checkedEntries.clear();
    if (ok || !this.required) this.checkedEntries.set(id, ok);
    return ok;
  }
  /**
   * A fold by someone else may have left out a record this node wrote, or put an older one in its place:
   * readers would then not see it (they ask the servers only for what came after the pages store). Once an hour
   * (and on the first fold here), every record of the room's servers that this node signed, and that the
   * pages store doesn't have as it is, is written again, so the servers take it as new and every reader lists it.
   */
  writtenPk(space, key) {
    return `${WRITTEN_SPACE}:${space}:${key}`;
  }
  /** pages.md §6.8: notes that this node wrote a record (not its value), for §6.4. */
  async noteWritten(space, key, at) {
    const row = { pk: this.writtenPk(space, key), space: WRITTEN_SPACE, key, wrote: space, at };
    await this.requireDriver().put(row);
  }
  async healOwn(pages, force = false) {
    const me = this.signingKeys?.pub;
    if (!me || !this.servers || !this.serverIds) return 0;
    if (!force && Date.now() - this.lastHeal < this.healEveryMs) return 0;
    this.lastHeal = Date.now();
    const driver = this.requireDriver();
    if (!this.healSeeded) {
      this.healSeeded = true;
      for (const space of PAGES_SPACES) {
        for (const rec of await driver.listBySpace(space)) {
          if (rec.signer !== me || await driver.get(this.writtenPk(space, rec.key))) continue;
          await this.noteWritten(space, rec.key, rec.updatedAt);
        }
      }
    }
    const rows = await driver.listBySpace(WRITTEN_SPACE);
    let healed = 0;
    for (const row of rows) {
      if (this.closed) break;
      if (!PAGES_SPACES.includes(row.wrote)) continue;
      const k = `${row.wrote} ${row.key}`;
      const inPages = await pages.get(k).catch(() => void 0);
      if (inPages && this.isStorageMutation(inPages) && inPages.timestamp >= row.at && await this.pagesEntryOk(inPages)) continue;
      if (!await this.pagesHasPassed(row.at)) continue;
      const { slot } = await this.slotOf(row.wrote, row.key);
      const rec = await this.servers.get(this.serverIds.room, slot).catch(() => null);
      const m = rec ? await this.decryptSyncEnvelope(rec.blob).catch(() => null) : null;
      const mine = this.isStorageMutation(m) && m.space === row.wrote && m.key === row.key && m.op === "upsert" && m.record?.signer === me && m.timestamp >= row.at && await this.pagesEntryOk(m);
      if (!mine) {
        if (rec) await driver.delete(row.pk);
        continue;
      }
      const value = await this.decodeValueForRead(m.record, this.userId).catch(() => void 0);
      if (value === void 0) continue;
      await this.put(m.space, m.key, value, { waitForServers: true }).catch(() => {
      });
      healed++;
    }
    return healed;
  }
  /** Whether the pages store was folded after this time (a record written before it should be in it). */
  async pagesHasPassed(at) {
    const seen = Object.values(this.pagesSeen);
    return seen.length > 0 && Math.min(...seen) > at + this.healMarginMs;
  }
  async foldNow(force) {
    if (this.closed || !this.servers || !this.serverIds || !this.serversUp()) return null;
    if (this.owner && this.signingKeys?.pub !== this.owner) return null;
    const pages = await this.roomPages();
    if (!pages) return null;
    await this.renewPages(pages).catch(() => {
    });
    await this.healOwn(pages).catch(() => {
    });
    const since = { ...this.pagesSeen };
    const recent = [];
    let now3 = null;
    for (const space of PAGES_SPACES) {
      const { tag: tag2 } = await this.slotOf(space, "");
      const got = await this.servers.listSince(this.serverIds.room, tag2, since);
      now3 ?? (now3 = got.now);
      for (const rec of got.recs) {
        const mutation = await this.decryptSyncEnvelope(rec.blob);
        if (this.isStorageMutation(mutation) && mutation.space === space && await this.pagesEntryOk(mutation)) recent.push(mutation);
      }
    }
    const due = force || recent.length >= (this.foldOption ? this.foldOption.records : 200) || recent.length > 0 && Date.now() - this.lastFold >= (this.foldOption ? this.foldOption.everyMs : 3e5);
    if (!due) return null;
    const changes = [];
    const newest = /* @__PURE__ */ new Map();
    for (const m of recent) {
      const k = `${m.space} ${m.key}`;
      const had = newest.get(k);
      if (!had || had.timestamp < m.timestamp) newest.set(k, m);
    }
    for (const [k, m] of newest) {
      const had = await pages.get(k).catch(() => void 0);
      if (had && had.timestamp >= m.timestamp) continue;
      if (JSON.stringify(m).length > 1e5) continue;
      changes.push([k, m]);
    }
    this.foldSeen = { ...since, ...now3 ?? {} };
    if (changes.length || Object.keys(now3 ?? {}).some((id) => since[id] !== now3[id])) await pages.setMany(changes);
    this.lastFold = Date.now();
    this.pagesReadAt = Date.now();
    return changes.length;
  }
  /**
   * The room's servers came up: everything kept here (but private) goes to
   * them, and, once they hold it, what this node does not use is dropped here.
   */
  migrateToServers() {
    return this.migrating ?? (this.migrating = (async () => {
      const driver = this.requireDriver();
      for (const space of ["public", "user", "frozen", "epublic"]) {
        for (const record of await driver.listBySpace(space)) {
          if (this.closed || !this.serversUp()) return;
          const mutation = {
            __ppType: "pp-storage-op-v1",
            opId: this.makeMutationId(this.userId),
            op: "upsert",
            space,
            key: record.key,
            // A user record is created by its owner: whoever receives it checks that.
            actorId: space === "user" ? record.ownerId ?? this.userId : this.actorFor(space),
            timestamp: record.updatedAt,
            record
          };
          const took = await this.pushToServers(mutation);
          if (took > 0 && this.moveToServers && !this.usesLocally(space, record.key) && !this.isOwnRecord(record)) {
            await driver.delete(record.pk);
          }
        }
      }
    })().finally(() => {
      this.migrating = null;
    }));
  }
  /**
   * §16.1: a record this node signed, or any record of an owned room whose owner is this node's signing key
   * (an account it is signed in to). Kept here even when the servers hold it.
   */
  isOwnRecord(record) {
    const me = this.signingKeys?.pub;
    if (!me) return false;
    return record.signer === me || this.owner === me;
  }
  /** Whether this node keeps a record here even when servers hold it: one it subscribes to or replicates. */
  usesLocally(space, key) {
    return this.isSubscribed(space, key) || (space === "public" || space === "user") && this.replicates(key);
  }
  async applyLocalUpsert(space, key, value, options, allowSystemWrite = false) {
    const normalizedKey = this.normalizeKey(key);
    const actorId = this.actorFor(space);
    const driver = this.requireDriver();
    const pk = this.makePk(space, normalizedKey);
    const existing = await driver.get(pk);
    const now3 = Date.now();
    this.assertCanWrite(space, existing, actorId, this.signingKeys ? void 0 : options.ownerId, allowSystemWrite);
    const ownerId = this.resolveOwnerId(space, existing, actorId, options.ownerId);
    const modifiedBy = this.peerId || null;
    const nextVersion = this.nextStorageVersion(existing?.version, modifiedBy || ownerId || actorId);
    const encoded = await this.encodeValueForStore(space, value);
    const persisted = {
      pk,
      space,
      key: normalizedKey,
      ownerId,
      modifiedBy,
      value: encoded.value,
      valueCipher: encoded.valueCipher,
      createdAt: existing?.createdAt ?? now3,
      updatedAt: now3,
      version: nextVersion
    };
    if (this.signingKeys && space !== "private") {
      persisted.signer = this.signingKeys.pub;
      persisted.sig = await (0, import_unsea4.signMessage)(this.signedText("upsert", persisted), this.signingKeys.priv);
    }
    await driver.put(persisted);
    if (space !== "private") await driver.delete(this.tombstonePk(space, normalizedKey));
    if (persisted.signer && PAGES_SPACES.includes(space)) await this.noteWritten(space, normalizedKey, now3);
    const opId = this.makeMutationId(actorId);
    const mutation = {
      __ppType: "pp-storage-op-v1",
      opId,
      op: "upsert",
      space,
      key: normalizedKey,
      actorId,
      timestamp: now3,
      record: persisted
    };
    this.emitChange({
      origin: "local",
      op: "upsert",
      record: {
        space,
        key: normalizedKey,
        value,
        ownerId,
        modifiedBy,
        createdAt: persisted.createdAt,
        updatedAt: persisted.updatedAt,
        version: persisted.version
      },
      space,
      key: normalizedKey,
      actorId
    });
    this.publishCrossTabNotice({
      __ppType: "pp-storage-cross-tab-v1",
      id: this.makeMutationId(actorId),
      source: this.instanceId,
      op: "upsert",
      space,
      key: normalizedKey,
      actorId,
      timestamp: now3
    });
    return mutation;
  }
  async applyLocalDelete(space, key, allowSystemWrite = false) {
    const normalizedKey = this.normalizeKey(key);
    const actorId = this.actorFor(space);
    const driver = this.requireDriver();
    const pk = this.makePk(space, normalizedKey);
    const existing = await driver.get(pk);
    if (!existing) return null;
    this.assertCanDelete(space, existing, actorId, allowSystemWrite);
    await driver.delete(pk);
    const opId = this.makeMutationId(actorId);
    const mutation = {
      __ppType: "pp-storage-op-v1",
      opId,
      op: "delete",
      space,
      key: normalizedKey,
      actorId,
      timestamp: Date.now(),
      record: null,
      ownerId: existing.ownerId ?? null
    };
    if (this.signingKeys && space !== "private") {
      mutation.signer = this.signingKeys.pub;
      mutation.sig = await (0, import_unsea4.signMessage)(this.signedText("delete", { space, key: normalizedKey, ownerId: existing.ownerId, value: null, version: 0, updatedAt: mutation.timestamp }), this.signingKeys.priv);
    }
    if (space !== "private") await this.keepTombstone(mutation, existing.ownerId ?? null);
    this.emitChange({
      origin: "local",
      op: "delete",
      record: null,
      space,
      key: normalizedKey,
      actorId
    });
    this.publishCrossTabNotice({
      __ppType: "pp-storage-cross-tab-v1",
      id: this.makeMutationId(actorId),
      source: this.instanceId,
      op: "delete",
      space,
      key: normalizedKey,
      actorId,
      timestamp: Date.now()
    });
    return mutation;
  }
  async handleGossipMessage(data) {
    if (data.local) return;
    const payload = data.message?.data;
    if (!this.isSyncEnvelope(payload)) return;
    const decrypted = await this.decryptSyncEnvelope(payload.cipher);
    if (!decrypted) return;
    if (this.isStorageMutation(decrypted)) {
      if (decrypted.space === "private") return;
      if (!this.shouldAcceptRemoteSync(decrypted.space, decrypted.key, {
        kind: "mutation",
        actorId: decrypted.actorId
      })) {
        return;
      }
      await this.applyRemoteMutation(decrypted, this.cameBy(data));
      return;
    }
    if (this.isWroteAsk(decrypted)) {
      await this.answerWrote(decrypted);
      return;
    }
    if (this.isWroteAnswer(decrypted)) {
      this.wroteAsks.get(decrypted.req)?.(decrypted);
      return;
    }
    if (this.isStorageDigest(decrypted)) {
      await this.handleDigest(decrypted, data.fromPeer);
      return;
    }
    if (this.isStorageRetrieveRequest(decrypted)) {
      if (!this.shouldAcceptRemoteSync(decrypted.space, decrypted.key, {
        kind: "retrieve-request",
        actorId: decrypted.actorId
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
  async applyRemoteMutation(mutation, from = []) {
    const driver = this.requireDriver();
    const pk = this.makePk(mutation.space, mutation.key);
    if (this.signingKeys || this.required) {
      const signer = await this.verifiedSigner(mutation, from);
      if (!signer) return false;
      mutation = { ...mutation, actorId: signer };
    }
    if (this.owner) {
      const signer = this.signingKeys || this.required ? mutation.actorId : await this.verifiedSigner(mutation);
      if (signer !== this.owner) return false;
    }
    const existing = await driver.get(pk);
    if (mutation.op === "delete") {
      if (!existing) {
        const owner = typeof mutation.ownerId === "string" ? mutation.ownerId : null;
        if (mutation.space === "user" && owner !== mutation.actorId) return false;
        if (mutation.space !== "user" && mutation.space !== "public") return false;
        await this.keepTombstone(mutation, owner);
        return false;
      }
      if (mutation.timestamp <= existing.updatedAt) return false;
      if (!this.canDelete(mutation.space, existing, mutation.actorId, mutation.space === "epublic")) return false;
      await driver.delete(pk);
      await this.keepTombstone(mutation, existing.ownerId ?? null);
      this.emitChange({
        origin: "remote",
        op: "delete",
        record: null,
        space: mutation.space,
        key: mutation.key,
        actorId: mutation.actorId
      });
      this.publishCrossTabNotice({
        __ppType: "pp-storage-cross-tab-v1",
        id: mutation.opId,
        source: this.instanceId,
        op: "delete",
        space: mutation.space,
        key: mutation.key,
        actorId: mutation.actorId,
        timestamp: mutation.timestamp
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
      if (versionCmp < 0) return false;
      if (versionCmp === 0 && incomingUpdatedAt <= existingUpdatedAt) return false;
    }
    if (!this.canWrite(mutation.space, existing, mutation.actorId, void 0, mutation.space === "epublic")) return false;
    if (mutation.space === "user" && !existing) {
      const incomingOwner = String(mutation.record.ownerId ?? "").trim();
      if (incomingOwner && incomingOwner !== mutation.actorId) {
        return false;
      }
    }
    const incoming = {
      ...mutation.record,
      pk,
      ownerId: mutation.space === "user" ? existing?.ownerId ?? mutation.record.ownerId ?? mutation.actorId : mutation.record.ownerId,
      modifiedBy: mutation.record.modifiedBy ?? null,
      updatedAt: mutation.timestamp,
      createdAt: existing?.createdAt ?? mutation.record.createdAt,
      version: this.normalizeStorageVersion(
        mutation.record.version,
        this.versionSourceToken(mutation.record.ownerId ?? mutation.actorId)
      )
    };
    await driver.put(incoming);
    const value = await this.decodeValueForRead(incoming, this.userId);
    this.emitChange({
      origin: "remote",
      op: "upsert",
      record: {
        space: incoming.space,
        key: incoming.key,
        value,
        ownerId: incoming.ownerId,
        modifiedBy: incoming.modifiedBy,
        createdAt: incoming.createdAt,
        updatedAt: incoming.updatedAt,
        version: incoming.version
      },
      space: incoming.space,
      key: incoming.key,
      actorId: mutation.actorId
    });
    this.publishCrossTabNotice({
      __ppType: "pp-storage-cross-tab-v1",
      id: mutation.opId,
      source: this.instanceId,
      op: "upsert",
      space: incoming.space,
      key: incoming.key,
      actorId: mutation.actorId,
      timestamp: mutation.timestamp
    });
    return true;
  }
  setupCrossTabSync() {
    if (typeof window === "undefined") return;
    if (typeof BroadcastChannel !== "undefined") {
      try {
        this.crossTabChannel = new BroadcastChannel(this.crossTabChannelName());
        this.crossTabChannel.addEventListener("message", this.crossTabChannelMessageBound);
      } catch {
        this.crossTabChannel = null;
      }
    }
    window.addEventListener("storage", this.crossTabStorageEventBound);
  }
  teardownCrossTabSync() {
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", this.crossTabStorageEventBound);
    }
    if (this.crossTabChannel) {
      try {
        this.crossTabChannel.removeEventListener("message", this.crossTabChannelMessageBound);
        this.crossTabChannel.close();
      } catch {
      }
      this.crossTabChannel = null;
    }
    this.crossTabSeenNoticeIds.clear();
  }
  crossTabChannelName() {
    return `peerpigeon-storage-ct:${this.dbName}:${this.sessionId}`;
  }
  crossTabStorageKey() {
    return `peerpigeon-storage-ct:${this.dbName}:${this.sessionId}:notice`;
  }
  publishCrossTabNotice(notice) {
    this.crossTabSeenNoticeIds.add(notice.id);
    this.trimSeenNoticeIds();
    if (this.crossTabChannel) {
      try {
        this.crossTabChannel.postMessage(notice);
      } catch {
      }
    }
    if (!this.crossTabChannel && typeof localStorage !== "undefined") {
      try {
        const key = this.crossTabStorageKey();
        localStorage.setItem(key, JSON.stringify(notice));
        localStorage.removeItem(key);
      } catch {
      }
    }
  }
  handleCrossTabChannelMessage(event) {
    const notice = event?.data;
    if (!this.isCrossTabNotice(notice)) return;
    this.consumeCrossTabNotice(notice);
  }
  handleCrossTabStorageEvent(event) {
    if (!event || event.key !== this.crossTabStorageKey()) return;
    if (!event.newValue) return;
    try {
      const parsed = JSON.parse(event.newValue);
      if (!this.isCrossTabNotice(parsed)) return;
      this.consumeCrossTabNotice(parsed);
    } catch {
    }
  }
  consumeCrossTabNotice(notice) {
    if (notice.source === this.instanceId) return;
    if (this.crossTabSeenNoticeIds.has(notice.id)) return;
    this.crossTabSeenNoticeIds.add(notice.id);
    this.trimSeenNoticeIds();
    this.applyCrossTabNotice(notice).catch(() => {
    });
  }
  async applyCrossTabNotice(notice) {
    if (this.closed) return;
    const driver = this.requireDriver();
    const pk = this.makePk(notice.space, notice.key);
    if (notice.op === "delete") {
      this.emitChange({
        origin: "remote",
        op: "delete",
        record: null,
        space: notice.space,
        key: notice.key,
        actorId: notice.actorId
      });
      return;
    }
    const persisted = await driver.get(pk);
    if (!persisted) return;
    const value = await this.decodeValueForRead(persisted, this.userId);
    this.emitChange({
      origin: "remote",
      op: "upsert",
      record: {
        space: persisted.space,
        key: persisted.key,
        value,
        ownerId: persisted.ownerId,
        modifiedBy: persisted.modifiedBy ?? null,
        signer: persisted.signer ?? null,
        createdAt: persisted.createdAt,
        updatedAt: persisted.updatedAt,
        version: persisted.version
      },
      space: persisted.space,
      key: persisted.key,
      actorId: notice.actorId
    });
  }
  trimSeenNoticeIds() {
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
  async broadcastMutation(mutation) {
    await this.broadcastSyncPayload(mutation);
  }
  async syncEnvelope(payload) {
    const cipher = await this.encryptSyncPayload(payload);
    return {
      __ppType: "pp-storage-sync-v1",
      from: this.userId,
      timestamp: Date.now(),
      cipher
    };
  }
  async broadcastSyncPayload(payload) {
    if (!this.gossip) return;
    this.gossip.broadcast(await this.syncEnvelope(payload));
  }
  async handleRetrieveRequest(request) {
    if (this.fromSelf(request)) return;
    if (request.space === "private") return;
    const driver = this.requireDriver();
    const pk = this.makePk(request.space, request.key);
    const existing = await driver.get(pk);
    if (!existing) return;
    const response = {
      __ppType: "pp-storage-res-v1",
      reqId: request.reqId,
      space: request.space,
      key: request.key,
      actorId: this.userId,
      timestamp: Date.now(),
      record: existing
    };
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
    if (typeof request.origin === "string" && request.origin && this.gossip?.sendDirect) {
      const envelope = await this.syncEnvelope(response);
      if (this.gossip.sendDirect(request.origin, envelope)) return;
    }
    await this.broadcastSyncPayload(response);
  }
  async handleRetrieveResponse(response, from = []) {
    const pending = this.pendingRetrieveRequests.get(response.reqId) ?? null;
    if (pending) {
      this.pendingRetrieveRequests.delete(response.reqId);
      clearTimeout(pending.timeout);
    }
    if (response.record && response.space !== "private") {
      if (!this.shouldAcceptRemoteSync(response.space, response.key, {
        kind: "retrieve-response",
        actorId: response.actorId
      })) {
        if (pending) {
          const latest = await this.get(response.space, response.key);
          pending.resolve(latest);
        }
        return;
      }
      const mutation = {
        __ppType: "pp-storage-op-v1",
        opId: `retrieve-${response.reqId}-${response.actorId}`,
        op: "upsert",
        space: response.space,
        key: response.key,
        actorId: response.actorId,
        // The record's own time: a signed record is checked against it (the answer's time would fail that).
        timestamp: typeof response.record.updatedAt === "number" ? response.record.updatedAt : response.timestamp,
        record: response.record
      };
      await this.applyRemoteMutation(mutation, from);
    }
    if (pending) {
      const latest = await this.get(response.space, response.key);
      pending.resolve(latest);
    }
  }
  /** The configured filter's verdict, or null when there is no filter. */
  syncFilterAccepts(space, key, context) {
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
  shouldAcceptRemoteSync(space, key, context) {
    if (space === "private") return false;
    const filtered = this.syncFilterAccepts(space, key, context);
    if (filtered === false) return false;
    if (context.kind === "retrieve-request") return true;
    if ((space === "public" || space === "user") && this.replicates(key)) return true;
    return filtered === true || this.isSubscribed(space, key);
  }
  async createDriver() {
    if (typeof indexedDB === "undefined") {
      return new MemoryStorageDriver();
    }
    try {
      return await IndexedDbStorageDriver.create(this.dbName, this.storeName);
    } catch {
      return new MemoryStorageDriver();
    }
  }
  emitChange(event) {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
      }
    }
  }
  requireDriver() {
    if (!this.driver) {
      throw new Error("PeerPigeonStorage.init() must be called before use");
    }
    return this.driver;
  }
  normalizeKey(key) {
    const normalized = String(key ?? "").trim();
    if (!normalized) throw new Error("Storage key must be a non-empty string");
    return normalized;
  }
  makePk(space, key) {
    if (space === "private") {
      return `${space}:${this.userId}:${key}`;
    }
    return `${space}:${key}`;
  }
  /**
   * Whether a request or digest is this node's own. By mesh peer id when both
   * sides have one: two tabs (or devices) of the same person share an identity,
   * and each must still answer the other.
   */
  fromSelf(message) {
    if (message.origin && this.peerId) return message.origin === this.peerId;
    return message.actorId === this.userId;
  }
  makeMutationId(actorId) {
    return `${actorId}-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
  }
  parseStorageVersion(version) {
    const raw = String(version ?? "").trim();
    if (!raw) {
      return { parts: [0, 0, 0, 0], source: "0" };
    }
    if (/^\d+$/.test(raw)) {
      const major = Math.max(0, Math.floor(Number(raw)));
      return { parts: [major, 0, 0, 0], source: "0" };
    }
    const split = raw.split(".");
    const numeric = split.slice(0, 4);
    while (numeric.length < 4) numeric.push("0");
    const parts = numeric.map((part) => {
      const n = Number(part);
      if (!Number.isFinite(n) || n < 0) return 0;
      return Math.floor(n);
    });
    const source = this.versionSourceToken(split[4] || "0");
    return { parts, source };
  }
  versionSourceToken(value) {
    const raw = String(value ?? "").trim();
    if (!raw) return "0";
    const digitsOnly = raw.replace(/\D/g, "");
    if (digitsOnly) {
      const trimmed = digitsOnly.slice(0, 10);
      return String(Number(trimmed));
    }
    const cleaned = raw.replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
    if (!cleaned) return "0";
    const hexPrefix = cleaned.replace(/[^0-9a-f]/g, "").slice(0, 8);
    if (hexPrefix.length >= 4) {
      return String(parseInt(hexPrefix, 16));
    }
    let hash = 2166136261;
    for (let i = 0; i < cleaned.length; i += 1) {
      hash ^= cleaned.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return String(hash >>> 0);
  }
  normalizeStorageVersion(version, fallbackSource = "0") {
    const parsed = this.parseStorageVersion(version);
    const source = parsed.source === "0" ? this.versionSourceToken(fallbackSource) : parsed.source;
    const [major, minor, patch, build] = parsed.parts;
    return `${major}.${minor}.${patch}.${build}.${source}`;
  }
  compareStorageVersions(a, b) {
    const left = this.parseStorageVersion(a).parts;
    const right = this.parseStorageVersion(b).parts;
    for (let i = 0; i < 4; i += 1) {
      if (left[i] > right[i]) return 1;
      if (left[i] < right[i]) return -1;
    }
    return 0;
  }
  nextStorageVersion(previous, actorId) {
    const parsed = this.parseStorageVersion(previous);
    const nextMajor = parsed.parts[0] + 1;
    return `${nextMajor}.0.0.0.${this.versionSourceToken(actorId)}`;
  }
  resolveOwnerId(space, existing, actorId, ownerOverride) {
    if (space === "user") {
      if (existing?.ownerId) {
        if (!this.signingKeys && this.isPeerIdFormat(existing.ownerId) && !this.isPeerIdFormat(actorId)) {
          return actorId;
        }
        return existing.ownerId;
      }
      const requested = String(ownerOverride ?? "").trim();
      return requested || actorId;
    }
    if (space === "public" || space === "frozen" || space === "epublic") return null;
    return existing?.ownerId ?? null;
  }
  assertCanWrite(space, existing, actorId, ownerOverride, allowSystemWrite = false) {
    if (!this.canWrite(space, existing, actorId, ownerOverride, allowSystemWrite)) {
      throw new Error(`Write denied for ${space} space key`);
    }
  }
  canWrite(space, existing, actorId, ownerOverride, allowSystemWrite = false) {
    if (space === "public") return true;
    if (space === "epublic") return allowSystemWrite === true;
    if (space === "private") return actorId === this.userId;
    if (space === "user") {
      if (!existing) return true;
      if (existing.ownerId === actorId) return true;
      if (ownerOverride && String(ownerOverride).trim()) return true;
      if (!this.signingKeys && this.isPeerIdFormat(existing.ownerId) && !this.isPeerIdFormat(actorId)) {
        return true;
      }
      return false;
    }
    if (space === "frozen") {
      return !existing;
    }
    return false;
  }
  isPeerIdFormat(id) {
    if (!id) return false;
    const str = String(id).trim();
    return /^[0-9a-f]{64}$/i.test(str);
  }
  assertCanDelete(space, existing, actorId, allowSystemWrite = false) {
    if (!this.canDelete(space, existing, actorId, allowSystemWrite)) {
      throw new Error(`Delete denied for ${space} space key`);
    }
  }
  tombstonePk(space, key) {
    return `${TOMBSTONE_SPACE}:${this.makePk(space, key)}`;
  }
  async tombstoneOf(space, key) {
    const held = await this.requireDriver().get(this.tombstonePk(space, key));
    const t = held?.value;
    if (!t || typeof t.at !== "number") return null;
    if (Date.now() - t.at > TOMBSTONE_KEEP_MS) {
      await this.requireDriver().delete(held.pk);
      return null;
    }
    return t;
  }
  /** Keeps a delete (newer than any kept for the key) as the key's tombstone. */
  async keepTombstone(mutation, ownerId) {
    if (mutation.space === "private") return;
    const had = await this.tombstoneOf(mutation.space, mutation.key);
    if (had && had.at >= mutation.timestamp) return;
    const t = { space: mutation.space, key: mutation.key, ownerId, actorId: mutation.actorId, at: mutation.timestamp, signer: mutation.signer ?? null, sig: mutation.sig ?? null };
    await this.requireDriver().put({
      pk: this.tombstonePk(mutation.space, mutation.key),
      space: TOMBSTONE_SPACE,
      key: mutation.key,
      ownerId,
      modifiedBy: null,
      value: t,
      valueCipher: null,
      createdAt: t.at,
      updatedAt: t.at,
      version: 0
    });
  }
  /** The delete a tombstone keeps, as it was sent (signed), to pass on. */
  tombstoneMutation(t) {
    return {
      __ppType: "pp-storage-op-v1",
      opId: `tomb-${this.makeMutationId(this.userId)}`,
      op: "delete",
      space: t.space,
      key: t.key,
      actorId: t.actorId,
      timestamp: t.at,
      record: null,
      ownerId: t.ownerId,
      ...t.signer ? { signer: t.signer, sig: t.sig } : {}
    };
  }
  /**
   * Whether an arriving record was deleted after it was written: its key has a tombstone newer than
   * it, by someone who may delete it (its owner, for a user record).
   */
  async deletedSince(mutation) {
    const t = await this.tombstoneOf(mutation.space, mutation.key);
    if (!t) return false;
    const at = Number(mutation.timestamp ?? mutation.record?.updatedAt ?? 0);
    if (at > t.at) return false;
    if (mutation.space === "user") {
      const owner = mutation.record?.ownerId ?? mutation.actorId;
      return !t.ownerId || t.ownerId === owner;
    }
    return mutation.space === "public";
  }
  canDelete(space, existing, actorId, allowSystemWrite = false) {
    if (space === "public") return true;
    if (space === "epublic") return allowSystemWrite === true;
    if (space === "private") return actorId === this.userId;
    if (space === "user") return existing.ownerId === actorId;
    if (space === "frozen") return false;
    return false;
  }
  async encodeValueForStore(space, value) {
    if (space !== "private") {
      return { value, valueCipher: null };
    }
    const cipher = await this.encryptPrivateValue(value);
    return { value: null, valueCipher: cipher };
  }
  async decodeValueForRead(record, readerId) {
    if (record.space !== "private") {
      return record.value;
    }
    if (readerId !== this.userId) {
      throw new Error("Read denied for private space key");
    }
    if (!record.valueCipher) {
      throw new Error("Missing cipher for private value");
    }
    return await this.decryptPrivateValue(record.valueCipher);
  }
  isSyncEnvelope(value) {
    const maybe = value;
    return !!maybe && maybe.__ppType === "pp-storage-sync-v1" && typeof maybe.from === "string" && typeof maybe.timestamp === "number" && this.isCipherPayload(maybe.cipher);
  }
  isStorageMutation(value) {
    const maybe = value;
    return !!maybe && maybe.__ppType === "pp-storage-op-v1" && typeof maybe.opId === "string" && (maybe.op === "upsert" || maybe.op === "delete") && (maybe.space === "public" || maybe.space === "user" || maybe.space === "frozen" || maybe.space === "private" || maybe.space === "epublic") && typeof maybe.key === "string" && typeof maybe.actorId === "string" && typeof maybe.timestamp === "number";
  }
  isStorageRetrieveRequest(value) {
    const maybe = value;
    return !!maybe && maybe.__ppType === "pp-storage-req-v1" && typeof maybe.reqId === "string" && (maybe.space === "public" || maybe.space === "user" || maybe.space === "frozen" || maybe.space === "private" || maybe.space === "epublic") && typeof maybe.key === "string" && typeof maybe.actorId === "string" && typeof maybe.timestamp === "number";
  }
  isStorageRetrieveResponse(value) {
    const maybe = value;
    return !!maybe && maybe.__ppType === "pp-storage-res-v1" && typeof maybe.reqId === "string" && (maybe.space === "public" || maybe.space === "user" || maybe.space === "frozen" || maybe.space === "private" || maybe.space === "epublic") && typeof maybe.key === "string" && typeof maybe.actorId === "string" && typeof maybe.timestamp === "number" && (maybe.record === null || typeof maybe.record === "object");
  }
  isStorageDigest(value) {
    const maybe = value;
    return !!maybe && maybe.__ppType === "pp-storage-digest-v1" && typeof maybe.actorId === "string" && typeof maybe.timestamp === "number" && Array.isArray(maybe.entries);
  }
  /**
   * Tell a neighbour that just linked up which mutable records this node
   * subscribes to and which version of each it holds. Frozen records are
   * content-addressed and fetched on demand, so they stay out of it.
   */
  async sendDigest(targetPeerId) {
    if (this.closed || !this.driver || !this.gossip?.sendDirect) return;
    const target = String(targetPeerId ?? "").trim();
    if (!target) return;
    const entries = [];
    const listed = /* @__PURE__ */ new Set();
    for (const [pk, { space, key }] of this.subscribedEntries) {
      if (space === "private" || space === "frozen") continue;
      const existing = await this.driver.get(pk);
      entries.push([space, key, existing?.version ?? null]);
      listed.add(pk);
      if (entries.length >= DIGEST_MAX_ENTRIES) break;
    }
    for (const space of REPLICATED_SPACES) {
      if (!this.replicate.length || entries.length >= DIGEST_MAX_ENTRIES) break;
      for (const record of await this.driver.listBySpace(space)) {
        if (!this.replicates(record.key) || listed.has(record.pk)) continue;
        entries.push([space, record.key, record.version]);
        listed.add(record.pk);
        if (entries.length >= DIGEST_MAX_ENTRIES) break;
      }
    }
    if (entries.length === 0 && !this.replicate.length || this.closed) return;
    const digest2 = {
      __ppType: "pp-storage-digest-v1",
      actorId: this.userId,
      timestamp: Date.now(),
      ...this.peerId ? { origin: this.peerId } : {},
      entries,
      ...this.replicate.length ? { prefixes: this.replicate } : {}
    };
    const envelope = await this.syncEnvelope(digest2);
    for (let attempt = 0; attempt < DIGEST_SEND_ATTEMPTS && !this.closed; attempt++) {
      try {
        if (this.gossip.sendDirect(target, envelope)) return;
      } catch {
      }
      await new Promise((resolve) => setTimeout(resolve, DIGEST_RETRY_MS));
    }
  }
  /**
   * Answer a neighbour's digest: push every record this node holds newer
   * than the version listed, and ask directly for every subscribed record
   * the neighbour holds newer than ours.
   */
  async handleDigest(digest2, fromPeerId) {
    if (this.fromSelf(digest2)) return;
    const target = typeof digest2.origin === "string" && digest2.origin.trim() || String(fromPeerId ?? "").trim();
    if (!target || !this.gossip?.sendDirect) return;
    const driver = this.requireDriver();
    let pushed = 0;
    for (const entry of digest2.entries.slice(0, DIGEST_MAX_ENTRIES)) {
      if (this.closed) return;
      if (!Array.isArray(entry) || entry.length < 3) continue;
      const [space, rawKey, rawVersion] = entry;
      if (space !== "public" && space !== "user" && space !== "epublic") continue;
      if (typeof rawKey !== "string") continue;
      const key = rawKey.trim();
      if (!key || key.length > 2048) continue;
      const theirVersion = typeof rawVersion === "string" || typeof rawVersion === "number" ? rawVersion : null;
      const existing = await driver.get(this.makePk(space, key));
      if (!existing && theirVersion != null && pushed < DIGEST_MAX_PUSHES) {
        const t = await this.tombstoneOf(space, key);
        if (t) {
          pushed += 1;
          try {
            this.gossip.sendDirect(target, await this.syncEnvelope(this.tombstoneMutation(t)));
          } catch {
          }
          continue;
        }
      }
      if (existing) {
        const cmp = theirVersion == null ? 1 : this.compareStorageVersions(existing.version, theirVersion);
        if (cmp > 0 && pushed < DIGEST_MAX_PUSHES) {
          pushed += 1;
          const mutation = {
            __ppType: "pp-storage-op-v1",
            opId: `digest-${this.makeMutationId(this.userId)}`,
            op: "upsert",
            space,
            key,
            actorId: this.userId,
            timestamp: existing.updatedAt,
            record: existing
          };
          try {
            this.gossip.sendDirect(target, await this.syncEnvelope(mutation));
          } catch {
          }
        }
        if (cmp >= 0) continue;
      }
      if (theirVersion == null || !this.isSubscribed(space, key)) continue;
      const request = {
        __ppType: "pp-storage-req-v1",
        reqId: `${this.makeMutationId(this.userId)}-req`,
        space,
        key,
        actorId: this.userId,
        timestamp: Date.now(),
        ...this.peerId ? { origin: this.peerId } : {}
      };
      try {
        this.gossip.sendDirect(target, await this.syncEnvelope(request));
      } catch {
      }
    }
    const prefixes = Array.isArray(digest2.prefixes) ? digest2.prefixes.filter((p) => typeof p === "string" && p.length > 0).slice(0, 32) : [];
    if (!prefixes.length) return;
    const theirs = /* @__PURE__ */ new Set();
    for (const entry of digest2.entries.slice(0, DIGEST_MAX_ENTRIES)) {
      if (Array.isArray(entry) && typeof entry[1] === "string") theirs.add(this.makePk(entry[0], entry[1].trim()));
    }
    for (const space of REPLICATED_SPACES) {
      for (const record of await driver.listBySpace(space)) {
        if (this.closed || pushed >= DIGEST_MAX_PUSHES) return;
        if (theirs.has(record.pk) || !prefixes.some((p) => record.key.startsWith(p))) continue;
        pushed += 1;
        const mutation = {
          __ppType: "pp-storage-op-v1",
          opId: `digest-${this.makeMutationId(this.userId)}`,
          op: "upsert",
          space,
          key: record.key,
          actorId: this.userId,
          timestamp: record.updatedAt,
          record
        };
        try {
          this.gossip.sendDirect(target, await this.syncEnvelope(mutation));
        } catch {
        }
      }
    }
    for (const held of await driver.listBySpace(TOMBSTONE_SPACE)) {
      if (this.closed || pushed >= DIGEST_MAX_PUSHES) return;
      const t = held.value;
      if (!t || typeof t.at !== "number" || Date.now() - t.at > TOMBSTONE_KEEP_MS) continue;
      if (!prefixes.some((p) => t.key.startsWith(p))) continue;
      pushed += 1;
      try {
        this.gossip.sendDirect(target, await this.syncEnvelope(this.tombstoneMutation(t)));
      } catch {
      }
    }
  }
  /** Whether this node replicates a key in full (a `replicate` prefix). */
  replicates(key) {
    return this.replicate.some((p) => key.startsWith(p));
  }
  isCrossTabNotice(value) {
    const maybe = value;
    return !!(maybe && maybe.__ppType === "pp-storage-cross-tab-v1" && typeof maybe.id === "string" && typeof maybe.source === "string" && (maybe.op === "upsert" || maybe.op === "delete") && typeof maybe.space === "string" && typeof maybe.key === "string" && typeof maybe.actorId === "string" && typeof maybe.timestamp === "number");
  }
  isCipherPayload(value) {
    const maybe = value;
    return !!maybe && maybe.alg === "A256GCM" && typeof maybe.iv === "string" && typeof maybe.ct === "string";
  }
  async encryptSyncPayload(payload) {
    const key = await this.deriveAesKey(`peerpigeon:storage-sync:v1:${this.sessionId}:${this.syncSecret}`);
    return await this.encryptJson(payload, key);
  }
  async decryptSyncEnvelope(cipher) {
    try {
      const key = await this.deriveAesKey(`peerpigeon:storage-sync:v1:${this.sessionId}:${this.syncSecret}`);
      return await this.decryptJson(cipher, key);
    } catch {
      return null;
    }
  }
  async encryptPrivateValue(value) {
    const key = await this.deriveAesKey(`peerpigeon:storage-private:v1:${this.userId}:${this.sessionId}:${this.syncSecret}`);
    return await this.encryptJson(value, key);
  }
  async decryptPrivateValue(cipher) {
    const key = await this.deriveAesKey(`peerpigeon:storage-private:v1:${this.userId}:${this.sessionId}:${this.syncSecret}`);
    return await this.decryptJson(cipher, key);
  }
  async deriveAesKey(seed) {
    const seedBytes = new TextEncoder().encode(seed);
    const digest2 = await subtle().digest("SHA-256", seedBytes);
    return await subtle().importKey(
      "raw",
      digest2,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
  }
  async encryptJson(value, key) {
    const ivBuffer = new ArrayBuffer(12);
    const ivView = new Uint8Array(ivBuffer);
    globalThis.crypto.getRandomValues(ivView);
    const plainBytes = new TextEncoder().encode(JSON.stringify(value));
    const cipherBuffer = await subtle().encrypt(
      { name: "AES-GCM", iv: ivBuffer },
      key,
      plainBytes
    );
    return {
      alg: "A256GCM",
      iv: this.toBase64Url(ivView),
      ct: this.toBase64Url(new Uint8Array(cipherBuffer))
    };
  }
  async decryptJson(cipher, key) {
    const iv = this.fromBase64Url(cipher.iv);
    const ivCopy = new Uint8Array(new ArrayBuffer(iv.byteLength));
    ivCopy.set(iv);
    const data = this.fromBase64Url(cipher.ct);
    const cipherCopy = new Uint8Array(new ArrayBuffer(data.byteLength));
    cipherCopy.set(data);
    const plainBuffer = await subtle().decrypt(
      { name: "AES-GCM", iv: ivCopy },
      key,
      cipherCopy
    );
    const text = new TextDecoder().decode(plainBuffer);
    try {
      return JSON.parse(text);
    } catch {
      throw new Error("storage decrypt produced non-JSON payload");
    }
  }
  toBase64Url(buffer) {
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    let binary = "";
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }
  fromBase64Url(text) {
    const raw = String(text ?? "");
    const normalized = raw.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
    const binary = atob(padded);
    const out = new Uint8Array(new ArrayBuffer(binary.length));
    for (let i = 0; i < binary.length; i++) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  }
};

// src/node-webrtc.ts
var WEBRTC_GLOBALS = [
  "RTCCertificate",
  "RTCDataChannel",
  "RTCDataChannelEvent",
  "RTCDtlsTransport",
  "RTCError",
  "RTCIceCandidate",
  "RTCIceTransport",
  "RTCPeerConnection",
  "RTCPeerConnectionIceEvent",
  "RTCSctpTransport",
  "RTCSessionDescription"
];
var isNode = () => {
  const p = globalThis.process;
  return typeof p?.versions?.node === "string" && typeof globalThis.window === "undefined";
};
var importByName = (name) => import(
  /* @vite-ignore */
  /* webpackIgnore: true */
  name
);
var installing = null;
var installedWerift = false;
function webRtcSource() {
  if (typeof globalThis.RTCPeerConnection !== "function") return "none";
  if (installedWerift) return "werift";
  return isNode() ? "app" : "browser";
}
function ensureNodeWebRtc(options = {}) {
  if (!options.force && installing) return installing;
  const run = install(options.importModule ?? importByName, options.force === true);
  if (!options.force) installing = run.catch((error) => {
    installing = null;
    throw error;
  });
  return options.force ? run : installing;
}
async function install(importModule, forced) {
  if (!forced && !isNode()) return;
  const g = globalThis;
  if (typeof g.WebSocket !== "function") {
    try {
      g.WebSocket = (await importModule("ws")).WebSocket;
    } catch {
      throw new Error("PeerPigeon needs WebSocket. This Node has none (it comes with Node 22 and later): use Node 22+, or run `npm install ws`.");
    }
  }
  if (typeof g.RTCPeerConnection === "function") return;
  let werift;
  try {
    werift = await importModule("werift");
  } catch {
    throw new Error(
      "PeerPigeon needs WebRTC, and this Node has none. Install werift next to peerpigeon: `npm install werift` (or set globalThis.RTCPeerConnection to another WebRTC implementation before starting)."
    );
  }
  if (typeof werift.RTCPeerConnection !== "function") throw new Error("PeerPigeon: werift loaded without RTCPeerConnection");
  for (const name of WEBRTC_GLOBALS) if (g[name] === void 0 && werift[name] !== void 0) g[name] = werift[name];
  const Base = werift.RTCPeerConnection;
  installedWerift = true;
  g.RTCPeerConnection = class PeerPigeonNodePeerConnection extends Base {
    constructor(config = {}) {
      super({ ...config, iceCandidatePoolSize: 0 });
    }
  };
}

// src/diagnose.ts
var DEFAULT_STUN = [{ urls: "stun:stun.l.google.com:19302" }, { urls: "stun:stun1.l.google.com:19302" }];
var IPV4 = /\b\d{1,3}(?:\.\d{1,3}){3}\b/g;
var IPV6_HOST = /\[[0-9a-f:.]+\]/gi;
function withoutAddresses(text) {
  return String(text || "").replace(IPV6_HOST, "[address]").replace(IPV4, "<address>");
}
function runtime() {
  const p = globalThis.process;
  if (typeof globalThis.window !== "undefined") {
    return { environment: "browser", version: globalThis.navigator?.userAgent ?? null };
  }
  if (typeof p?.versions?.node === "string") return { environment: "node", version: p.versions.node };
  return { environment: "other", version: null };
}
async function checkIce(iceServers, timeoutMs = 5e3) {
  const candidates = { host: 0, srflx: 0, prflx: 0, relay: 0 };
  const started = Date.now();
  const Pc = globalThis.RTCPeerConnection;
  if (typeof Pc !== "function") return { checked: false, candidates, ms: 0, timedOut: false, error: "no WebRTC" };
  let pc = null;
  let timedOut = false;
  try {
    pc = new Pc({ iceServers: iceServers ?? DEFAULT_STUN });
    const done = new Promise((resolve) => {
      const timer = setTimeout(() => {
        timedOut = true;
        resolve();
      }, timeoutMs);
      timer.unref?.();
      pc.addEventListener("icecandidate", (event) => {
        const line = event.candidate?.candidate ?? "";
        if (!event.candidate || !line) {
          clearTimeout(timer);
          resolve();
          return;
        }
        const kind = / typ (host|srflx|prflx|relay)\b/.exec(line)?.[1];
        if (kind) candidates[kind] += 1;
      });
      pc.addEventListener("icegatheringstatechange", () => {
        if (pc.iceGatheringState === "complete") {
          clearTimeout(timer);
          resolve();
        }
      });
    });
    pc.createDataChannel("peerpigeon-diagnose");
    const gather = (async () => {
      await pc.setLocalDescription(await pc.createOffer());
      await done;
    })();
    gather.catch(() => {
    });
    await Promise.race([gather, done]);
    return { checked: true, candidates, ms: Date.now() - started, timedOut, error: null };
  } catch (error) {
    return { checked: true, candidates, ms: Date.now() - started, timedOut, error: withoutAddresses(String(error?.message ?? error)) };
  } finally {
    try {
      pc?.close();
    } catch {
    }
  }
}
async function buildDiagnosis(input, options = {}) {
  const g = globalThis;
  const webrtcAvailable = typeof g.RTCPeerConnection === "function";
  const ice = options.ice === false || !webrtcAvailable ? { checked: false, candidates: { host: 0, srflx: 0, prflx: 0, relay: 0 }, ms: 0, timedOut: false, error: null } : await checkIce(input.iceServers, options.iceTimeoutMs ?? 5e3);
  const problems = [];
  if (!input.started) problems.push("The node has not been started: call start() first.");
  if (!webrtcAvailable) problems.push("No WebRTC here. In Node, install werift (npm install werift); in a browser, use one with WebRTC.");
  if (typeof g.WebSocket !== "function") problems.push("No WebSocket here: use Node 22 or later, or install ws.");
  if (input.started && !input.relayUrl) problems.push("No relay: check signalingServer, or that a relay answers.");
  else if (input.started && !input.relayConnected && !input.relayPaused) problems.push(`Not connected to the relay ${withoutAddresses(input.relayName || input.relayUrl)}: it may be down or unreachable from here.`);
  if (ice.checked && ice.error) problems.push(`WebRTC could not gather connection candidates: ${ice.error}.`);
  else if (ice.checked && ice.candidates.host + ice.candidates.srflx + ice.candidates.prflx + ice.candidates.relay === 0) problems.push("WebRTC gathered no connection candidates: this network may block it.");
  else if (ice.checked && ice.candidates.srflx === 0 && ice.candidates.relay === 0 && options.ice !== false) problems.push("No public address was found (no STUN answer): peers on other networks may not be able to connect. Peers on this network still can.");
  if (input.cryptoEnabled && !input.cryptoReady) problems.push("Encryption is on but its keys are not ready yet.");
  if (input.started && input.relayConnected && input.discovered.length > 0 && input.connected.length === 0) problems.push(`${input.discovered.length} peer(s) found through the relay, none connected: WebRTC between them is failing (firewall or network).`);
  return {
    ok: problems.length === 0,
    at: (/* @__PURE__ */ new Date()).toISOString(),
    runtime: runtime(),
    webrtc: { available: webrtcAvailable, source: webRtcSource() },
    websocket: { available: typeof g.WebSocket === "function" },
    relay: { url: withoutAddresses(input.relayUrl), name: withoutAddresses(input.relayName), connected: input.relayConnected, paused: input.relayPaused },
    ice,
    encryption: { enabled: input.cryptoEnabled, ready: input.cryptoReady },
    storage: { enabled: input.storageEnabled },
    peers: { id: input.peerId, discovered: input.discovered.length, connected: input.connected.length, connectedIds: input.connected.slice() },
    problems
  };
}

// src/crypto.ts
var import_unsea5 = require("unsea");
var import_client2 = require("freertc/client");
var CRYPTO_PUBLIC_INFO_TYPE = "pp-crypto-public-info-v1";
var CRYPTO_PUBLIC_REQUEST_TYPE = "pp-crypto-public-request-v1";
var KEY_REQUEST_MIN_INTERVAL_MS = 5e3;
var KEY_EXCHANGE_RETRY_DELAYS_MS = [250, 500, 1e3, 2e3, 4e3];
var ENCRYPTED_BROADCAST_TYPE = "pp-encrypted-broadcast-v1";
var ENCRYPTED_DIRECT_TYPE = "pp-encrypted-direct-v1";
var ML_KEM_768_PUBLIC_KEY_CHARS = 1579;
var publicInfoText = (p) => JSON.stringify(["peerpigeon-keys", 1, p.from, p.pub, p.epub, p.kpub ?? null, p.timestamp]);
var PeerPigeonCryptoProtocol = class {
  constructor(mesh, gossip, options) {
    this.keyPair = null;
    this.publicKeys = /* @__PURE__ */ new Map();
    this.callbacks = {};
    this.announceTimer = null;
    this.initialized = false;
    /** Broadcasts seen for other rooms, counted rather than reported as errors. */
    this.foreignBroadcasts = 0;
    this.onGossipMessageBound = (data) => {
      this.handleGossipMessage(data).catch((error) => this.emitError(error));
    };
    this.onDirectMessageBound = (data) => {
      this.handleDirectMessage(data.message).catch((error) => this.emitError(error));
    };
    this.keyExchangeTimers = /* @__PURE__ */ new Set();
    this.onPeerConnectedBound = (peerId) => {
      this.exchangeKeysWithNeighbour(peerId, 0);
    };
    this.onSignalingConnectedBound = () => {
      this.registerLocalKey();
      this.signLocalInfo().then(() => this.announcePublicKey()).catch((error) => this.emitError(error));
    };
    /** This peer's keys, signed by its identity, for the peer ID they were signed for. */
    this.signedLocalInfo = null;
    /** Peers whose keys came signed: from then on unsigned keys "from" them are not taken. */
    this.signedKeyPeers = /* @__PURE__ */ new Set();
    this.keyRequestedAt = /* @__PURE__ */ new Map();
    const roomId = String(options.roomId ?? "").trim();
    if (!roomId) throw new Error("PeerPigeonCryptoProtocol requires a non-empty roomId");
    this.mesh = mesh;
    this.gossip = gossip;
    this.options = {
      roomId,
      roomSecret: String(options.roomSecret ?? ""),
      keyPair: options.keyPair,
      persistKeyPair: options.persistKeyPair === void 0 || options.persistKeyPair === true ? "local" : options.persistKeyPair,
      storageKey: String(options.storageKey ?? "peerpigeon:crypto-keys:v1"),
      announceIntervalMs: options.announceIntervalMs ?? 1e4,
      keyDiscoveryTimeoutMs: options.keyDiscoveryTimeoutMs ?? 8e3
    };
  }
  async signLocalInfo() {
    const peerId = String(this.mesh.getClientId() ?? "").trim();
    const identity = this.mesh.getPeerIdentity?.() ?? null;
    if (!peerId || !this.keyPair || !identity || identity.peerId !== peerId) return;
    if (this.signedLocalInfo?.from === peerId) return;
    const info = {
      __ppType: CRYPTO_PUBLIC_INFO_TYPE,
      from: peerId,
      pub: this.keyPair.pub,
      epub: this.keyPair.epub,
      ...this.keyPair.kpub ? { kpub: this.keyPair.kpub } : {},
      timestamp: Date.now()
    };
    this.signedLocalInfo = { ...info, idKey: identity.publicKey, idSig: await (0, import_unsea5.signMessage)(publicInfoText(info), identity.privateKey) };
  }
  /**
   * Keys another peer hands out count only when that peer's identity signed them. In transition an older
   * peer's unsigned keys are still taken, unless keys signed by that peer have come before.
   */
  async acceptPublicInfo(payload) {
    if (payload.from === this.mesh.getClientId()) return;
    if (payload.idKey === void 0 && payload.idSig === void 0) {
      const transition = !this.mesh.getPeerIdentity?.() || this.mesh.getIdentityMode?.() !== "required";
      if (transition && !this.signedKeyPeers.has(payload.from)) this.upsertPublicKey(payload.from, payload);
      return;
    }
    if (typeof payload.idKey !== "string" || typeof payload.idSig !== "string" || !Number.isFinite(payload.timestamp)) return;
    try {
      if (await (0, import_client2.peerIdOf)(payload.idKey) !== payload.from) return;
      if (!await (0, import_unsea5.verifyMessage)(publicInfoText(payload), payload.idSig, payload.idKey)) return;
    } catch {
      return;
    }
    this.signedKeyPeers.add(payload.from);
    this.upsertPublicKey(payload.from, payload);
  }
  async init() {
    if (this.initialized) return;
    const pair = this.options.keyPair ?? this.loadStoredKeyPair() ?? await (0, import_unsea5.generateRandomPair)();
    this.validateKeyPair(pair);
    this.keyPair = (0, import_unsea5.hasPostQuantumKeys)(pair) && pair.kpriv ? pair : (0, import_unsea5.upgradePair)(pair);
    this.persistKeyPair(this.keyPair);
    this.initialized = true;
    this.gossip.on("messageReceived", this.onGossipMessageBound);
    this.gossip.on("directMessageReceived", this.onDirectMessageBound);
    this.mesh.on("peer:connected", this.onPeerConnectedBound);
    this.mesh.on("signaling:connected", this.onSignalingConnectedBound);
    this.registerLocalKey();
    await this.signLocalInfo().catch(() => {
    });
    this.announcePublicKey();
    if (this.options.announceIntervalMs > 0) {
      this.announceTimer = setInterval(() => this.announcePublicKey(), this.options.announceIntervalMs);
    }
  }
  getKeyPair() {
    if (!this.keyPair) throw new Error("Crypto protocol has not been initialized");
    return { ...this.keyPair };
  }
  getPublicKey(peerId) {
    const value = this.publicKeys.get(String(peerId ?? "").trim());
    return value ? { ...value } : null;
  }
  /** How many broadcasts this node has seen for rooms it is not in. */
  getForeignBroadcastCount() {
    return this.foreignBroadcasts;
  }
  getKnownPeerKeys() {
    return Array.from(this.publicKeys.values()).map((value) => ({ ...value })).sort((a, b) => a.peerId.localeCompare(b.peerId));
  }
  announcePublicKey() {
    const payload = this.localPublicInfoPayload();
    if (!payload) return;
    this.gossip.broadcast(payload, { sender: payload.from, timestamp: payload.timestamp, internal: true });
    for (const peerId of this.mesh.getConnectedPeers()) this.sendPublicInfoDirect(peerId, payload);
  }
  requestPeerKey(peerId) {
    const self = String(this.mesh.getClientId() ?? "").trim();
    const target = String(peerId ?? "").trim();
    if (!self || !target || target === self) return;
    const now3 = Date.now();
    if (now3 - (this.keyRequestedAt.get(target) ?? 0) < KEY_REQUEST_MIN_INTERVAL_MS) return;
    this.keyRequestedAt.set(target, now3);
    if (this.keyRequestedAt.size > 512) this.keyRequestedAt.delete(this.keyRequestedAt.keys().next().value);
    const payload = {
      __ppType: CRYPTO_PUBLIC_REQUEST_TYPE,
      from: self,
      to: target,
      timestamp: Date.now()
    };
    this.gossip.sendDirect(target, payload, { connectedOnly: true });
    this.gossip.broadcast(payload, { sender: self, timestamp: payload.timestamp, internal: true });
  }
  async waitForPeerKey(peerId, timeoutMs = this.options.keyDiscoveryTimeoutMs) {
    const target = String(peerId ?? "").trim();
    const existing = this.getPublicKey(target);
    if (existing) return existing;
    this.requestPeerKey(target);
    return await new Promise((resolve, reject) => {
      const handler = (key) => {
        if (key.peerId !== target) return;
        clearTimeout(timer);
        this.off("keyDiscovered", handler);
        resolve({ ...key });
      };
      const timer = setTimeout(() => {
        this.off("keyDiscovered", handler);
        reject(new Error(`Timed out discovering encryption key for peer ${target}`));
      }, Math.max(0, timeoutMs));
      this.on("keyDiscovered", handler);
    });
  }
  async encryptRoom(plaintext) {
    const cryptoApi = this.cryptoApi();
    const key = await this.deriveRoomKey();
    const iv = cryptoApi.getRandomValues(new Uint8Array(12));
    const cipher = await subtle().encrypt(
      { name: "AES-GCM", iv },
      key,
      new TextEncoder().encode(String(plaintext))
    );
    return { alg: "A256GCM", iv: this.toBase64Url(iv), ct: this.toBase64Url(new Uint8Array(cipher)) };
  }
  async decryptRoom(cipher) {
    if (!cipher || cipher.alg !== "A256GCM") throw new Error("Unsupported room cipher");
    const plaintext = await subtle().decrypt(
      { name: "AES-GCM", iv: this.fromBase64Url(cipher.iv) },
      await this.deriveRoomKey(),
      this.fromBase64Url(cipher.ct)
    );
    return new TextDecoder().decode(plaintext);
  }
  async createEncryptedBroadcast(plaintext) {
    return {
      __ppType: ENCRYPTED_BROADCAST_TYPE,
      from: String(this.mesh.getClientId() ?? "").trim(),
      roomCipher: await this.encryptRoom(plaintext),
      timestamp: Date.now()
    };
  }
  async createEncryptedDirect(peerId, plaintext, timeoutMs) {
    if (!this.keyPair) throw new Error("Crypto protocol has not been initialized");
    const target = String(peerId ?? "").trim();
    const recipient = this.getPublicKey(target) ?? await this.waitForPeerKey(target, timeoutMs);
    return {
      __ppType: ENCRYPTED_DIRECT_TYPE,
      from: String(this.mesh.getClientId() ?? "").trim(),
      to: target,
      cipher: await (0, import_unsea5.encryptMessageWithMeta)(
        String(plaintext),
        recipient.kpub ? { epub: recipient.epub, kpub: recipient.kpub } : { epub: recipient.epub }
      ),
      timestamp: Date.now()
    };
  }
  async broadcastEncrypted(plaintext, metadata = {}, options = {}) {
    const payload = await this.createEncryptedBroadcast(plaintext);
    const messageMetadata = { ...metadata, encrypted: true, sender: payload.from, timestamp: payload.timestamp };
    return options.trackDelivery ? this.gossip.broadcastReliable(payload, messageMetadata, options) : this.gossip.broadcast(payload, messageMetadata, options);
  }
  async sendEncryptedDirect(peerId, plaintext, timeoutMs) {
    const payload = await this.createEncryptedDirect(peerId, plaintext, timeoutMs);
    const messageId = this.gossip.sendDirect(payload.to, payload);
    if (!messageId) throw new Error(`No route to peer ${payload.to}`);
    return messageId;
  }
  async decryptEncryptedBroadcast(payload) {
    return await this.decryptRoom(payload.roomCipher);
  }
  async decryptEncryptedDirect(payload) {
    if (!this.keyPair) throw new Error("Crypto protocol has not been initialized");
    return await (0, import_unsea5.decryptMessageWithMeta)(payload.cipher, this.keyPair);
  }
  on(event, callback) {
    const callbacks = this.callbacks[event];
    if (callbacks) callbacks.add(callback);
    else this.callbacks[event] = /* @__PURE__ */ new Set([callback]);
  }
  off(event, callback) {
    this.callbacks[event]?.delete(callback);
  }
  destroy() {
    if (this.announceTimer) clearInterval(this.announceTimer);
    this.announceTimer = null;
    for (const timer of this.keyExchangeTimers) clearTimeout(timer);
    this.keyExchangeTimers.clear();
    if (this.initialized) {
      this.gossip.off("messageReceived", this.onGossipMessageBound);
      this.gossip.off("directMessageReceived", this.onDirectMessageBound);
      this.mesh.off("peer:connected", this.onPeerConnectedBound);
      this.mesh.off("signaling:connected", this.onSignalingConnectedBound);
    }
    this.initialized = false;
    this.publicKeys.clear();
    for (const callbacks of Object.values(this.callbacks)) callbacks?.clear();
  }
  static isProtocolPayload(value) {
    if (!value || typeof value !== "object") return false;
    const type = value.__ppType;
    return type === CRYPTO_PUBLIC_INFO_TYPE || type === CRYPTO_PUBLIC_REQUEST_TYPE || type === ENCRYPTED_BROADCAST_TYPE || type === ENCRYPTED_DIRECT_TYPE;
  }
  validateKeyPair(value) {
    if (!value || ["pub", "priv", "epub", "epriv"].some((key) => typeof value[key] !== "string")) {
      throw new Error("Invalid PeerPigeon key pair");
    }
  }
  keyStores() {
    const mode = this.options.persistKeyPair;
    if (!mode) return [];
    const pick = (name) => {
      try {
        return globalThis[name] ?? null;
      } catch {
        return null;
      }
    };
    const local = pick("localStorage"), session = pick("sessionStorage");
    return (mode === "local" ? [local, session] : [session]).filter((s) => !!s);
  }
  loadStoredKeyPair() {
    for (const store of this.keyStores()) {
      try {
        const raw = store.getItem(`${this.options.storageKey}:${this.options.roomId}`);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        this.validateKeyPair(parsed);
        return parsed;
      } catch {
      }
    }
    return null;
  }
  persistKeyPair(value) {
    const store = this.keyStores()[0];
    if (!store) return;
    try {
      store.setItem(`${this.options.storageKey}:${this.options.roomId}`, JSON.stringify(value));
    } catch {
    }
  }
  registerLocalKey() {
    const payload = this.ownPublicInfo();
    if (payload) this.upsertPublicKey(payload.from, payload);
  }
  /** What this peer hands out: its keys signed by its identity (null until signed for its current ID). */
  localPublicInfoPayload() {
    const peerId = String(this.mesh.getClientId() ?? "").trim();
    if (!peerId || this.signedLocalInfo?.from !== peerId) {
      if (peerId) this.signLocalInfo().catch(() => {
      });
      return null;
    }
    return this.signedLocalInfo;
  }
  /** This peer's own keys, as it keeps them for itself. */
  ownPublicInfo() {
    const peerId = String(this.mesh.getClientId() ?? "").trim();
    if (!peerId || !this.keyPair) return null;
    return {
      __ppType: CRYPTO_PUBLIC_INFO_TYPE,
      from: peerId,
      pub: this.keyPair.pub,
      epub: this.keyPair.epub,
      ...this.keyPair.kpub ? { kpub: this.keyPair.kpub } : {},
      timestamp: Date.now()
    };
  }
  /** True when the neighbour took the frame. A neighbour is addressed whatever the membership view says. */
  sendPublicInfoDirect(peerId, payload = this.localPublicInfoPayload()) {
    if (!payload || !peerId || peerId === payload.from) return true;
    return this.gossip.sendDirect(peerId, payload, { connectedOnly: true }) !== null;
  }
  /**
   * Swap keys with a peer that has just connected, and keep trying while it is still connected and
   * either the frame was refused or its key has not arrived. The periodic announce stays as the backstop.
   */
  exchangeKeysWithNeighbour(peerId, attempt) {
    if (!this.initialized) return;
    const sent = this.sendPublicInfoDirect(peerId);
    if (!this.publicKeys.has(peerId)) this.requestPeerKey(peerId);
    const delay = KEY_EXCHANGE_RETRY_DELAYS_MS[attempt];
    if (delay === void 0 || sent && this.publicKeys.has(peerId)) return;
    const timer = setTimeout(() => {
      this.keyExchangeTimers.delete(timer);
      if (this.mesh.getConnectedPeers().includes(peerId)) this.exchangeKeysWithNeighbour(peerId, attempt + 1);
    }, delay);
    this.keyExchangeTimers.add(timer);
  }
  upsertPublicKey(peerId, payload) {
    const id = String(peerId ?? "").trim();
    if (!id || typeof payload.pub !== "string" || typeof payload.epub !== "string") return;
    const existing = this.publicKeys.get(id);
    if (existing && existing.updatedAt > payload.timestamp) return;
    const kpub = typeof payload.kpub === "string" && payload.kpub.length === ML_KEM_768_PUBLIC_KEY_CHARS && /^[A-Za-z0-9_-]+$/.test(payload.kpub) ? payload.kpub : void 0;
    const value = {
      peerId: id,
      pub: payload.pub,
      epub: payload.epub,
      ...kpub ? { kpub } : {},
      updatedAt: Number.isFinite(payload.timestamp) ? payload.timestamp : Date.now(),
      local: id === this.mesh.getClientId()
    };
    this.publicKeys.set(id, value);
    this.emit("keyDiscovered", { ...value });
  }
  isPublicInfo(value) {
    const payload = value;
    return !!payload && payload.__ppType === CRYPTO_PUBLIC_INFO_TYPE && typeof payload.from === "string" && typeof payload.pub === "string" && typeof payload.epub === "string";
  }
  isPublicRequest(value) {
    const payload = value;
    return !!payload && payload.__ppType === CRYPTO_PUBLIC_REQUEST_TYPE && typeof payload.from === "string" && typeof payload.to === "string";
  }
  isEncryptedBroadcast(value) {
    const payload = value;
    return !!payload && payload.__ppType === ENCRYPTED_BROADCAST_TYPE && !!payload.roomCipher;
  }
  isEncryptedDirect(value) {
    const payload = value;
    return !!payload && payload.__ppType === ENCRYPTED_DIRECT_TYPE && typeof payload.from === "string" && typeof payload.to === "string" && payload.cipher != null;
  }
  async handleGossipMessage(data) {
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
    let plaintext;
    try {
      plaintext = await this.decryptEncryptedBroadcast(payload);
    } catch {
      this.foreignBroadcasts += 1;
      return;
    }
    const receivedAt = Number.isFinite(data.receivedAt) && Number(data.receivedAt) > 0 ? Number(data.receivedAt) : Date.now();
    this.emit("encryptedBroadcastReceived", { plaintext, payload, ...data, receivedAt });
  }
  async handleDirectMessage(message) {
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
    this.emit("encryptedDirectReceived", { plaintext, payload, message });
  }
  async deriveRoomKey() {
    const roomScope = this.options.roomSecret ? `${this.options.roomId}:${this.options.roomSecret}` : this.options.roomId;
    const seed = new TextEncoder().encode(
      `peerpigeon:room-broadcast:v1:${roomScope}`
    );
    const hash = await subtle().digest("SHA-256", seed);
    return await subtle().importKey("raw", hash, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }
  cryptoApi() {
    if (!globalThis.crypto?.getRandomValues) throw new Error("WebCrypto is unavailable");
    return globalThis.crypto;
  }
  toBase64Url(bytes) {
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }
  fromBase64Url(value) {
    const normalized = String(value ?? "").replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
    const binary = atob(padded);
    return Uint8Array.from(binary, (character) => character.charCodeAt(0));
  }
  emitError(error) {
    this.emit("error", error instanceof Error ? error : new Error(String(error)));
  }
  emit(event, data) {
    for (const callback of this.callbacks[event] ?? []) {
      try {
        callback(data);
      } catch {
      }
    }
  }
};

// src/media.ts
var MEDIA_PAYLOAD_PREFIX = "pp-media-";
var ANNOUNCE = "pp-media-announce";
var END = "pp-media-end";
var JOIN = "pp-media-join";
var ATTACH = "pp-media-attach";
var REPORT = "pp-media-report";
var PING = "pp-media-ping";
var PONG = "pp-media-pong";
var ANNOUNCE_MS = 4e3;
var ANNOUNCE_STALE_MS = 13e3;
var REPORT_MS = 2500;
var MEMBER_STALE_MS = 8e3;
var PARENT_SILENT_MS = 3e3;
var LINK_WAIT_MS = 8e3;
var CHANNEL_OPEN_MS = 6e3;
var KEY_REQUEST_MIN_MS = 500;
var KEY_INTERVAL_MS = 2e3;
var FRAGMENT_LIFETIME_MS = 250;
var PING_MS = 5e3;
var CHILD_BACKLOG_BYTES = 1e6;
var AUDIO_RATE = 48e3;
var AUDIO_FRAME = 960;
var HEADER = 30;
var FRAGMENT = 15e3;
var KEY_REQUEST = 75;
var LEVELS_WANTED = 76;
var FLAG_KEY = 1;
var FLAG_AUDIO = 2;
var QUALITY_LEVEL = { low: 0, medium: 1, high: 2 };
var LEVEL_NAMES = ["low", "medium", "high"];
var Counter = class {
  constructor() {
    this.frames = 0;
    this.bytes = 0;
    this.windowAt = Date.now();
    this.fps = 0;
    this.kbps = 0;
    this.delaySum = 0;
    this.delayCount = 0;
    this.delayMs = null;
    this.forwardSum = 0;
    this.forwardCount = 0;
    this.forwardMs = null;
    this.dropped = 0;
    this.keyRequests = 0;
    this.lastRecoveryMs = null;
    this.recoveries = 0;
    this.totalFrames = 0;
  }
  roll(now3) {
    const span = (now3 - this.windowAt) / 1e3;
    if (span < 1) return;
    this.fps = Math.round(this.frames / span);
    this.kbps = Math.round(this.bytes * 8 / 1e3 / span);
    this.delayMs = this.delayCount ? Math.round(this.delaySum / this.delayCount) : this.delayMs;
    this.forwardMs = this.forwardCount ? Math.round(this.forwardSum / this.forwardCount * 100) / 100 : this.forwardMs;
    this.frames = 0;
    this.bytes = 0;
    this.delaySum = 0;
    this.delayCount = 0;
    this.forwardSum = 0;
    this.forwardCount = 0;
    this.windowAt = now3;
  }
};
var now = () => Date.now();
var randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, "0")).join("");
var channelName = (id) => `m:${id}`;
var even = (n) => Math.max(2, Math.round(n / 2) * 2);
var WORKLETS = `
class PPCapture extends AudioWorkletProcessor {
  process(inputs) { const i = inputs[0]; if (i && i.length && i[0].length) this.port.postMessage(i.map((c) => c.slice(0))); return true; }
}
registerProcessor('pp-capture', PPCapture);
class PPPlay extends AudioWorkletProcessor {
  constructor() {
    super(); this.q = []; this.off = 0; this.started = false;
    this.port.onmessage = (e) => {
      this.q.push(e.data);
      let total = -this.off; for (const b of this.q) total += b[0].length;
      while (total > sampleRate * 0.25 && this.q.length > 1) { total -= this.q[0][0].length - this.off; this.q.shift(); this.off = 0; }
    };
  }
  process(_, outputs) {
    const out = outputs[0]; const n = out[0].length;
    let total = -this.off; for (const b of this.q) total += b[0].length;
    if (!this.started && total < sampleRate * 0.06) { for (const c of out) c.fill(0); return true; }
    this.started = total > 0;
    let w = 0;
    while (w < n && this.q.length) {
      const b = this.q[0]; const take = Math.min(n - w, b[0].length - this.off);
      for (let c = 0; c < out.length; c++) out[c].set(b[Math.min(c, b.length - 1)].subarray(this.off, this.off + take), w);
      w += take; this.off += take;
      if (this.off >= b[0].length) { this.q.shift(); this.off = 0; }
    }
    for (const c of out) c.fill(0, w);
    if (w < n) this.started = false;
    return true;
  }
}
registerProcessor('pp-play', PPPlay);
`;
var workletsLoaded = /* @__PURE__ */ new WeakMap();
function loadWorklets(context) {
  let ready = workletsLoaded.get(context);
  if (!ready) {
    const url = URL.createObjectURL(new Blob([WORKLETS], { type: "application/javascript" }));
    ready = context.audioWorklet.addModule(url).finally(() => URL.revokeObjectURL(url));
    workletsLoaded.set(context, ready);
  }
  return ready;
}
var SP_SIZE = 1024;
async function captureNode(context, channels, take) {
  try {
    await loadWorklets(context);
    const node = new AudioWorkletNode(context, "pp-capture", { numberOfInputs: 1, numberOfOutputs: 1, channelCount: channels, channelCountMode: "explicit" });
    node.port.onmessage = (event) => take(event.data);
    return node;
  } catch {
    const node = context.createScriptProcessor(SP_SIZE, channels, channels);
    node.onaudioprocess = (e) => {
      const planes = [];
      for (let c = 0; c < e.inputBuffer.numberOfChannels; c++) planes.push(e.inputBuffer.getChannelData(c).slice());
      for (let c = 0; c < e.outputBuffer.numberOfChannels; c++) e.outputBuffer.getChannelData(c).fill(0);
      take(planes);
    };
    return node;
  }
}
async function playNode(context) {
  try {
    await loadWorklets(context);
    const node = new AudioWorkletNode(context, "pp-play", { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
    return { node, play: (planes) => node.port.postMessage(planes, planes.map((pl) => pl.buffer)) };
  } catch {
    const rate = context.sampleRate;
    const q = [];
    let off = 0;
    let started = false;
    const queued = () => {
      let t = -off;
      for (const b of q) t += b[0].length;
      return t;
    };
    const node = context.createScriptProcessor(SP_SIZE, 1, 2);
    node.onaudioprocess = (e) => {
      const out = [];
      for (let c = 0; c < e.outputBuffer.numberOfChannels; c++) out.push(e.outputBuffer.getChannelData(c));
      const n = out[0].length;
      if (!started && queued() < rate * 0.06) {
        for (const c of out) c.fill(0);
        return;
      }
      started = queued() > 0;
      let w = 0;
      while (w < n && q.length) {
        const b = q[0];
        const take = Math.min(n - w, b[0].length - off);
        for (let c = 0; c < out.length; c++) out[c].set(b[Math.min(c, b.length - 1)].subarray(off, off + take), w);
        w += take;
        off += take;
        if (off >= b[0].length) {
          q.shift();
          off = 0;
        }
      }
      for (const c of out) c.fill(0, w);
      if (w < n) started = false;
    };
    const play = (planes) => {
      q.push(planes);
      let total = queued();
      while (total > rate * 0.25 && q.length > 1) {
        total -= q[0][0].length - off;
        q.shift();
        off = 0;
      }
    };
    return { node, play };
  }
}
var MediaStreams = class _MediaStreams {
  constructor(host) {
    this.host = host;
    this.published = /* @__PURE__ */ new Map();
    this.watching = /* @__PURE__ */ new Map();
    this.streams = /* @__PURE__ */ new Map();
    /** Clock offsets to sources: their clock minus ours, ms, from the quickest recent exchange. */
    this.offsets = /* @__PURE__ */ new Map();
    this.offsetSamples = /* @__PURE__ */ new Map();
    this.listeners = /* @__PURE__ */ new Map();
    this.timers = [];
    this.pendingAttach = /* @__PURE__ */ new Map();
    host.gossip.on("messageReceived", ({ message, local }) => {
      if (!local) this.onControl(message?.sender, message?.data);
    });
    host.gossip.on("directMessageReceived", ({ message }) => this.onControl(message?.from, message?.data));
    host.mesh.on("peer:sidechannel", ({ peerId, name, channel }) => this.onSideChannel(peerId, name, channel));
    host.mesh.on("peer:disconnected", (peerId) => this.onPeerGone(peerId));
    this.timers.push(setInterval(() => this.tick(), 1e3));
    this.timers.push(setInterval(() => this.pingSources(), PING_MS));
  }
  /** Whether this browser can send or receive video (WebCodecs). */
  static supported() {
    return typeof globalThis.VideoEncoder === "function" && typeof globalThis.VideoDecoder === "function";
  }
  /** Whether this browser can send or receive audio (WebCodecs' AudioEncoder and AudioDecoder, and AudioWorklet). */
  static audioSupported() {
    return typeof globalThis.AudioEncoder === "function" && typeof globalThis.AudioDecoder === "function" && typeof globalThis.AudioWorkletNode === "function";
  }
  on(event, handler) {
    const set = this.listeners.get(event) ?? /* @__PURE__ */ new Set();
    set.add(handler);
    this.listeners.set(event, set);
  }
  off(event, handler) {
    this.listeners.get(event)?.delete(handler);
  }
  /** The streams announced in the room (this peer's own too). */
  list() {
    const t = now();
    return [...this.streams.values()].map(({ seen, ...info }) => ({ ...info, live: t - seen < ANNOUNCE_STALE_MS }));
  }
  stats() {
    const out = [];
    for (const p of this.published.values()) {
      out.push({
        id: p.id,
        role: "source",
        parent: null,
        children: [...p.children.keys()],
        depth: 0,
        fps: p.stats.fps,
        kbps: p.stats.kbps,
        level: null,
        levels: p.levels.filter((l) => l.encoder).map((l) => LEVEL_NAMES[l.level]),
        quality: null,
        audio: !!p.audio,
        audioKbps: p.audioStats.kbps,
        delayMs: null,
        forwardMs: null,
        framesDropped: p.stats.dropped,
        keyRequests: p.stats.keyRequests,
        lastRecoveryMs: null,
        recoveries: 0
      });
    }
    for (const w of this.watching.values()) {
      out.push({
        id: w.id,
        role: "viewer",
        parent: w.parent,
        children: [...w.children.keys()],
        depth: w.depth,
        fps: w.stats.fps,
        kbps: w.stats.kbps,
        level: w.info.video ? LEVEL_NAMES[w.level] : null,
        levels: levelsIn(this.neededMask(w)),
        quality: w.info.video ? w.quality : null,
        audio: w.info.audio,
        audioKbps: w.audioStats.kbps,
        delayMs: w.info.video ? w.stats.delayMs : w.audioStats.delayMs,
        forwardMs: w.children.size ? w.stats.forwardMs : null,
        framesDropped: w.stats.dropped,
        keyRequests: w.stats.keyRequests,
        lastRecoveryMs: w.stats.lastRecoveryMs,
        recoveries: w.stats.recoveries
      });
    }
    return out;
  }
  /** The source's tree, as it knows it: who feeds whom. */
  tree(id) {
    const p = this.published.get(id);
    if (!p) return [];
    return [...p.members.values()].map(({ peerId, parent, depth }) => ({ peerId, parent, depth }));
  }
  // ---------------------------------------------------------------- source
  /**
   * Send video, audio or both: a camera or microphone track, or a <video>/<audio> playing a file (the
   * stream follows it: pause, seek). A track given alone is taken as video or audio by its kind.
   */
  async publish(input, options = {}) {
    const given = isTrack(input) ? input.kind === "audio" ? { audio: input } : { video: input } : input;
    if (!given.video && !given.audio) throw new Error("Nothing to send: give a video or an audio source");
    if (given.video && !_MediaStreams.supported()) throw new Error("This browser has no WebCodecs: it cannot send video");
    if (given.audio && !_MediaStreams.audioSupported()) throw new Error("This browser cannot encode audio here");
    const id = randomId();
    const opts = { fps: options.fps ?? 30, bitrate: options.bitrate ?? 15e5, maxChildren: options.maxChildren ?? 3 };
    let video = null;
    let ownVideo = false;
    const levels = [];
    if (given.video) {
      if (isTrack(given.video)) {
        video = document.createElement("video");
        video.muted = true;
        video.playsInline = true;
        video.autoplay = true;
        video.srcObject = new MediaStream([given.video]);
        await video.play().catch(() => {
        });
        ownVideo = true;
        const s = given.video.getSettings?.() ?? {};
        opts.fps = options.fps ?? Math.min(30, Math.round(s.frameRate ?? 30));
      } else {
        video = given.video;
        if (video.readyState < 1) {
          const el = video;
          const loaded = await new Promise((r) => {
            const t = setTimeout(() => r(false), 1e4);
            el.addEventListener("loadedmetadata", () => {
              clearTimeout(t);
              r(true);
            }, { once: true });
            el.addEventListener("error", () => {
              clearTimeout(t);
              r(false);
            }, { once: true });
          });
          if (!loaded) throw new Error("This browser can\u2019t play that video");
        }
      }
      const srcW = options.width ?? (video.videoWidth || 1280);
      const srcH = options.height ?? (video.videoHeight || 720);
      const scale = Math.min(1, (options.maxWidth ?? 1280) / srcW, (options.maxHeight ?? 720) / srcH);
      const highW = even(srcW * scale);
      const highH = even(srcH * scale);
      const plan = options.levels === false ? [{ level: 2, div: 1, rate: 1, fps: opts.fps }] : [{ level: 0, div: 4, rate: 0.1, fps: Math.min(15, opts.fps) }, { level: 1, div: 2, rate: 0.3, fps: opts.fps }, { level: 2, div: 1, rate: 1, fps: opts.fps }];
      for (const l of plan) {
        if (l.div > 1 && highW / l.div < 120) continue;
        levels.push({ level: l.level, width: even(highW / l.div), height: even(highH / l.div), fps: l.fps, bitrate: Math.round(opts.bitrate * l.rate), encoder: null, canvas: null, frame: 0, forceKey: true, lastKeyAt: 0, keyTimer: null, tick: 0 });
      }
    }
    const info = {
      id,
      source: this.host.mesh.getClientId() ?? "",
      name: options.name ?? (given.video ? "Camera" : "Audio"),
      video: levels.length > 0,
      audio: !!given.audio,
      levels: levels.map((l) => ({ level: l.level, width: l.width, height: l.height, fps: l.fps, kbps: Math.round(l.bitrate / 1e3) })),
      width: levels[levels.length - 1]?.width ?? 0,
      height: levels[levels.length - 1]?.height ?? 0,
      fps: levels[levels.length - 1]?.fps ?? 0,
      live: true
    };
    const p = {
      id,
      name: info.name,
      opts,
      video,
      ownVideo,
      levels,
      timer: null,
      audio: null,
      children: /* @__PURE__ */ new Map(),
      members: /* @__PURE__ */ new Map(),
      stats: new Counter(),
      audioStats: new Counter(),
      announceTimer: null,
      info
    };
    this.published.set(id, p);
    if (levels.length) {
      const started = performance.now();
      p.timer = workerInterval(() => this.encodeTick(p, started), Math.round(1e3 / opts.fps));
    }
    if (given.audio) p.audio = await this.startAudioSend(p, given.audio);
    this.streams.set(id, { ...info, seen: now() });
    const announce = () => this.host.gossip.broadcast({ __ppType: ANNOUNCE, ...announced(p.info) });
    announce();
    p.announceTimer = setInterval(announce, ANNOUNCE_MS);
    this.emit("streams", this.list());
    return id;
  }
  unpublish(id) {
    const p = this.published.get(id);
    if (!p) return;
    this.published.delete(id);
    p.timer?.();
    p.timer = null;
    if (p.announceTimer) clearInterval(p.announceTimer);
    for (const l of p.levels) {
      if (l.keyTimer) clearTimeout(l.keyTimer);
      try {
        l.encoder?.close();
      } catch {
      }
    }
    if (p.ownVideo && p.video) p.video.srcObject = null;
    if (p.audio) {
      try {
        p.audio.node.disconnect();
        p.audio.sourceNode.disconnect();
      } catch {
      }
      try {
        p.audio.encoder.close();
      } catch {
      }
      if (p.audio.ownElement) void p.audio.context.close().catch(() => {
      });
    }
    for (const c of p.children.values()) {
      try {
        c.channel.close();
      } catch {
      }
    }
    this.streams.delete(id);
    this.host.gossip.broadcast({ __ppType: END, id });
    this.emit("streams", this.list());
  }
  /** The levels the source's children need, and so the ones it encodes. */
  wantedLevels(p) {
    let mask = 0;
    for (const c of p.children.values()) mask |= c.mask;
    return mask;
  }
  encodeTick(p, started) {
    const video = p.video;
    if (!video || video.readyState < 2) return;
    const wanted = this.wantedLevels(p);
    const VF = globalThis.VideoFrame;
    const timestamp = Math.round((performance.now() - started) * 1e3);
    for (const l of p.levels) {
      if (!(wanted & 1 << l.level)) {
        if (l.encoder) {
          try {
            l.encoder.close();
          } catch {
          }
          l.encoder = null;
        }
        continue;
      }
      if (!l.encoder) {
        this.openEncoder(p, l);
        l.forceKey = true;
      }
      if (l.encoder.state !== "configured") continue;
      l.tick++;
      if (l.fps < p.opts.fps && l.tick % Math.round(p.opts.fps / l.fps) !== 0) continue;
      if (l.encoder.encodeQueueSize > 2) {
        p.stats.dropped++;
        continue;
      }
      let frame;
      try {
        if (video.videoWidth === l.width && video.videoHeight === l.height) frame = new VF(video, { timestamp });
        else {
          if (!l.canvas) {
            const C = globalThis.OffscreenCanvas;
            l.canvas = C ? new C(l.width, l.height) : Object.assign(document.createElement("canvas"), { width: l.width, height: l.height });
          }
          l.canvas.getContext("2d").drawImage(video, 0, 0, l.width, l.height);
          frame = new VF(l.canvas, { timestamp });
        }
      } catch {
        continue;
      }
      const key = l.forceKey || now() - l.lastKeyAt >= KEY_INTERVAL_MS;
      if (key) {
        l.forceKey = false;
        l.lastKeyAt = now();
      }
      try {
        l.encoder.encode(frame, { keyFrame: key });
      } catch {
        l.forceKey = true;
      } finally {
        frame.close();
      }
    }
  }
  openEncoder(p, l) {
    const Encoder = globalThis.VideoEncoder;
    l.encoder = new Encoder({
      output: (chunk) => {
        const bytes = new Uint8Array(chunk.byteLength);
        chunk.copyTo(bytes);
        const key = chunk.type === "key";
        const fragments = makeFragments(key ? FLAG_KEY : 0, l.level, l.frame++, Date.now(), chunk.timestamp, bytes);
        if (l.level === highestLevel(this.wantedLevels(p))) {
          p.stats.frames++;
        }
        p.stats.bytes += bytes.length;
        for (const child of p.children.values()) sendVideo(child, fragments, l.level, key, p.stats, true);
      },
      error: () => {
        l.forceKey = true;
        try {
          l.encoder?.close();
        } catch {
        }
        l.encoder = null;
      }
    });
    l.encoder.configure({ codec: "vp8", width: l.width, height: l.height, bitrate: l.bitrate, framerate: l.fps, latencyMode: "realtime" });
  }
  async startAudioSend(p, source) {
    const context = new AudioContext({ sampleRate: AUDIO_RATE, latencyHint: "interactive" });
    if (context.state === "suspended") await context.resume().catch(() => {
    });
    let sourceNode;
    let ownElement = true;
    let channels = 1;
    if (isTrack(source)) {
      sourceNode = context.createMediaStreamSource(new MediaStream([source]));
      channels = Math.min(2, source.getSettings?.().channelCount ?? 1) || 1;
    } else {
      sourceNode = context.createMediaElementSource(source);
      sourceNode.connect(context.destination);
      channels = 2;
    }
    let onPlanes = () => {
    };
    const node = await captureNode(context, channels, (planes) => onPlanes(planes));
    sourceNode.connect(node);
    const sink = context.createGain();
    sink.gain.value = 0;
    node.connect(sink).connect(context.destination);
    const Encoder = globalThis.AudioEncoder;
    const send = { context, node, sourceNode, channels, encoder: null, samples: 0, frame: 0, ownElement };
    send.encoder = new Encoder({
      output: (chunk) => {
        const bytes = new Uint8Array(chunk.byteLength);
        chunk.copyTo(bytes);
        const fragments = makeFragments(FLAG_AUDIO | FLAG_KEY, 0, send.frame++, Date.now(), chunk.timestamp, bytes);
        p.audioStats.frames++;
        p.audioStats.bytes += bytes.length;
        for (const child of p.children.values()) sendAudio(child, fragments);
      },
      error: () => {
      }
    });
    send.encoder.configure({ codec: "opus", sampleRate: AUDIO_RATE, numberOfChannels: channels, bitrate: channels > 1 ? 96e3 : 48e3 });
    const AD = globalThis.AudioData;
    const frame = new Float32Array(AUDIO_FRAME * channels);
    let fill = 0;
    onPlanes = (planes) => {
      if (!p.children.size) {
        fill = 0;
        return;
      }
      const n = planes[0]?.length ?? 0;
      let read = 0;
      while (read < n) {
        const take = Math.min(n - read, AUDIO_FRAME - fill);
        for (let c = 0; c < channels; c++) frame.set(planes[Math.min(c, planes.length - 1)].subarray(read, read + take), c * AUDIO_FRAME + fill);
        fill += take;
        read += take;
        if (fill < AUDIO_FRAME) break;
        fill = 0;
        const timestamp = Math.round(send.samples / AUDIO_RATE * 1e6);
        send.samples += AUDIO_FRAME;
        let audioData;
        try {
          audioData = new AD({ format: "f32-planar", sampleRate: AUDIO_RATE, numberOfFrames: AUDIO_FRAME, numberOfChannels: channels, timestamp, data: frame.slice() });
        } catch {
          continue;
        }
        try {
          if (send.encoder.state === "configured") send.encoder.encode(audioData);
        } finally {
          audioData.close();
        }
      }
    };
    return send;
  }
  /** The source picks a parent for a joining viewer. */
  pickParent(p, viewer, links, avoid) {
    const me = this.host.mesh.getClientId() ?? "";
    const t = now();
    for (const [peerId, m] of p.members) if (t - m.seen > MEMBER_STALE_MS) p.members.delete(peerId);
    const below = /* @__PURE__ */ new Set();
    const subtree = (root) => {
      for (const m of p.members.values()) if (m.parent === root && !below.has(m.peerId)) {
        below.add(m.peerId);
        subtree(m.peerId);
      }
    };
    subtree(viewer);
    const candidates = [{ peerId: me, depth: 0, children: p.children.size }];
    for (const m of p.members.values()) {
      if (m.peerId === viewer || below.has(m.peerId)) continue;
      candidates.push({ peerId: m.peerId, depth: m.depth, children: m.children });
    }
    const free = candidates.filter((c) => c.children < p.opts.maxChildren && !avoid.includes(c.peerId));
    const pool = free.length ? free : candidates.filter((c) => !avoid.includes(c.peerId));
    pool.sort((a, b) => {
      const la = links.includes(a.peerId) ? 0 : 1;
      const lb = links.includes(b.peerId) ? 0 : 1;
      return a.depth - b.depth || la - lb || a.children - b.children;
    });
    const chosen = pool[0] ?? candidates[0];
    if (chosen.peerId !== me) {
      const m = p.members.get(chosen.peerId);
      if (m) m.children++;
    }
    p.members.set(viewer, { peerId: viewer, parent: chosen.peerId, depth: chosen.depth + 1, children: p.members.get(viewer)?.children ?? 0, links, seen: t });
    return { parent: chosen.peerId, depth: chosen.depth + 1 };
  }
  // ---------------------------------------------------------------- viewer
  /**
   * Watch a stream. Video frames go to onFrame (draw them, then frame.close()); audio plays here. Call
   * it from a click or a key press: browsers start sound only then.
   */
  watch(id, onFrame, options = {}) {
    if (this.watching.has(id)) return;
    const known = this.streams.get(id);
    if (!known) throw new Error("No such stream in this room");
    const { seen: _seen, ...info } = known;
    if (info.video && !_MediaStreams.supported()) throw new Error("This browser has no WebCodecs: it cannot show video");
    const quality = options.quality ?? "auto";
    const level = info.video ? this.levelFor(info, quality === "auto" ? "high" : quality) : 0;
    const w = {
      id,
      source: info.source,
      info,
      parent: null,
      depth: 0,
      upstream: null,
      children: /* @__PURE__ */ new Map(),
      decoder: null,
      onFrame,
      rx: /* @__PURE__ */ new Map(),
      level,
      target: level,
      quality,
      sentMask: -1,
      lastKeyRequest: 0,
      lastData: now(),
      joining: false,
      lostAt: null,
      avoid: /* @__PURE__ */ new Set(),
      stats: new Counter(),
      audioStats: new Counter(),
      audio: null,
      muted: !!options.muted,
      badWindows: 0,
      goodWindows: 0,
      lastDownAt: 0,
      lastWindow: { frames: 0, dropped: 0 },
      watchdog: null,
      reportTimer: null,
      stopped: false
    };
    if (info.video) {
      const Decoder = globalThis.VideoDecoder;
      w.decoder = new Decoder({
        output: (frame) => {
          if (w.lostAt != null) {
            w.stats.lastRecoveryMs = now() - w.lostAt;
            w.stats.recoveries++;
            w.lostAt = null;
          }
          if (!w.onFrame) {
            frame.close();
            return;
          }
          try {
            w.onFrame(frame);
          } catch {
            try {
              frame.close();
            } catch {
            }
          }
        },
        error: () => {
          this.levelRx(w, w.level).needKey = true;
          this.resetDecoder(w);
        }
      });
      w.decoder.configure({ codec: "vp8", optimizeForLatency: true });
    }
    if (info.audio && _MediaStreams.audioSupported()) w.audio = this.startAudioReceive(w);
    this.watching.set(id, w);
    w.watchdog = setInterval(() => {
      if (w.stopped || w.joining) return;
      if (now() - w.lastData > PARENT_SILENT_MS) this.lostParent(w, "silent");
    }, 1e3);
    w.reportTimer = setInterval(() => this.report(w), REPORT_MS);
    void this.join(w);
  }
  unwatch(id) {
    const w = this.watching.get(id);
    if (!w) return;
    w.stopped = true;
    this.watching.delete(id);
    if (w.watchdog) clearInterval(w.watchdog);
    if (w.reportTimer) clearInterval(w.reportTimer);
    try {
      w.upstream?.close();
    } catch {
    }
    for (const c of w.children.values()) {
      try {
        c.channel.close();
      } catch {
      }
    }
    try {
      w.decoder?.close();
    } catch {
    }
    if (w.audio) {
      try {
        w.audio.decoder?.close();
      } catch {
      }
      void w.audio.context.close().catch(() => {
      });
    }
  }
  /** Auto, or one level: high, medium or low (the nearest the stream has). */
  setQuality(id, quality) {
    const w = this.watching.get(id);
    if (!w || !w.info.video) return;
    w.quality = quality;
    w.badWindows = 0;
    w.goodWindows = 0;
    this.switchTo(w, this.levelFor(w.info, quality === "auto" ? LEVEL_NAMES[w.level] : quality));
  }
  setMuted(id, muted) {
    const w = this.watching.get(id);
    if (!w) return;
    w.muted = muted;
    if (w.audio) w.audio.gain.gain.value = muted ? 0 : 1;
    if (!muted) void w.audio?.context.resume().catch(() => {
    });
  }
  /** The level nearest a quality that the stream has: the highest at or below it, else its lowest. */
  levelFor(info, quality) {
    const have = info.levels.map((l) => l.level).sort((a, b) => a - b);
    if (!have.length) return 0;
    const want = QUALITY_LEVEL[quality];
    const below = have.filter((l) => l <= want);
    return below.length ? below[below.length - 1] : have[0];
  }
  /** The stream's next level down or up from this one, or null at the end. */
  stepLevel(info, level, by) {
    const have = info.levels.map((l) => l.level).sort((a, b) => a - b);
    const i = have.indexOf(level) + by;
    return i >= 0 && i < have.length && have.indexOf(level) >= 0 ? have[i] : null;
  }
  /** The levels this peer needs from its parent: the one it shows, one it is switching to, its children's. */
  neededMask(w) {
    if (!w.info.video) return 0;
    let mask = 1 << w.level | 1 << w.target;
    for (const c of w.children.values()) mask |= c.mask;
    return mask;
  }
  sendWanted(w, force = false) {
    const mask = this.neededMask(w);
    if (!force && mask === w.sentMask) return;
    if (!w.upstream || w.upstream.readyState !== "open") return;
    try {
      w.upstream.send(new Uint8Array([LEVELS_WANTED, mask]));
      w.sentMask = mask;
    } catch {
    }
  }
  switchTo(w, level) {
    if (level === w.target) return;
    w.target = level;
    const rx = this.levelRx(w, level);
    rx.needKey = true;
    rx.frames.clear();
    this.sendWanted(w);
    this.requestKey(w, level, true);
  }
  levelRx(w, level) {
    let rx = w.rx.get(level);
    if (!rx) {
      rx = { frames: /* @__PURE__ */ new Map(), lastFrame: -1, needKey: true };
      w.rx.set(level, rx);
    }
    return rx;
  }
  resetDecoder(w) {
    try {
      w.decoder.reset();
      w.decoder.configure({ codec: "vp8", optimizeForLatency: true });
    } catch {
    }
  }
  startAudioReceive(w) {
    const context = new AudioContext({ sampleRate: AUDIO_RATE, latencyHint: "interactive" });
    const gain = context.createGain();
    gain.gain.value = w.muted ? 0 : 1;
    gain.connect(context.destination);
    const audio = { context, node: null, play: null, gain, decoder: null, lastFrame: -1, ready: Promise.resolve() };
    audio.ready = playNode(context).then(({ node, play }) => {
      audio.node = node;
      audio.play = play;
      node.connect(gain);
    }).catch(() => {
    });
    void context.resume().catch(() => {
    });
    const Decoder = globalThis.AudioDecoder;
    audio.decoder = new Decoder({
      output: (data) => {
        if (w.lostAt != null && !w.info.video) {
          w.stats.lastRecoveryMs = now() - w.lostAt;
          w.stats.recoveries++;
          w.lostAt = null;
        }
        try {
          if (!audio.play) return;
          const planes = [];
          for (let c = 0; c < data.numberOfChannels; c++) {
            const plane = new Float32Array(data.numberOfFrames);
            data.copyTo(plane, { planeIndex: c, format: "f32-planar" });
            planes.push(plane);
          }
          audio.play(planes);
        } finally {
          data.close();
        }
      },
      error: () => {
      }
    });
    audio.decoder.configure({ codec: "opus", sampleRate: AUDIO_RATE, numberOfChannels: 2 });
    return audio;
  }
  async join(w) {
    if (w.stopped || w.joining) return;
    w.joining = true;
    try {
      const attach = await this.ask(w);
      if (w.stopped) return;
      if (!attach) {
        w.lastData = now();
        return;
      }
      const parent = attach.parent;
      const me = this.host.mesh.getClientId() ?? "";
      if (parent === me) return;
      if (!this.host.mesh.getConnectedPeers().includes(parent)) {
        this.host.connectToPeer(parent);
        const until = now() + LINK_WAIT_MS;
        while (!this.host.mesh.getConnectedPeers().includes(parent) && now() < until && !w.stopped) await sleep(150);
      }
      const channel = this.host.mesh.openSideChannel(parent, channelName(w.id), { ordered: false, maxPacketLifeTime: FRAGMENT_LIFETIME_MS });
      if (!channel) {
        w.avoid.add(parent);
        w.lastData = now() - PARENT_SILENT_MS;
        return;
      }
      const opened = await waitOpen(channel, CHANNEL_OPEN_MS);
      if (!opened || w.stopped) {
        try {
          channel.close();
        } catch {
        }
        w.avoid.add(parent);
        w.lastData = now() - PARENT_SILENT_MS;
        return;
      }
      try {
        w.upstream?.close();
      } catch {
      }
      w.upstream = channel;
      w.parent = parent;
      w.depth = attach.depth;
      for (const rx of w.rx.values()) {
        rx.needKey = true;
        rx.frames.clear();
      }
      w.lastData = now();
      w.avoid.clear();
      channel.onmessage = (event) => this.onFragment(w, event.data);
      channel.onclose = () => {
        if (w.upstream === channel) this.lostParent(w, "closed");
      };
      this.sendWanted(w, true);
      if (w.info.video) this.requestKey(w, w.target, true);
      this.report(w);
    } finally {
      w.joining = false;
    }
  }
  /** Ask the source where to attach; null when it does not answer. */
  ask(w) {
    return new Promise((resolve) => {
      const nonce = randomId();
      const done = (value) => {
        clearTimeout(timer);
        this.pendingAttach.delete(nonce);
        resolve(value);
      };
      const timer = setTimeout(() => done(null), 5e3);
      this.pendingAttach.set(nonce, done);
      this.host.gossip.sendDirect(w.source, { __ppType: JOIN, id: w.id, nonce, links: this.host.mesh.getConnectedPeers(), avoid: [...w.avoid] });
    });
  }
  lostParent(w, _why) {
    if (w.stopped || w.joining) return;
    if (w.lostAt == null) w.lostAt = now();
    if (w.parent) w.avoid.add(w.parent);
    const old = w.upstream;
    w.upstream = null;
    w.parent = null;
    w.sentMask = -1;
    if (old) {
      old.onclose = null;
      try {
        old.close();
      } catch {
      }
    }
    void this.join(w);
  }
  onFragment(w, data) {
    if (!(data instanceof ArrayBuffer) || data.byteLength < HEADER) return;
    const arrived = performance.now();
    w.lastData = now();
    const view = new DataView(data);
    if (view.getUint8(0) !== 80 || view.getUint8(1) !== 77 || view.getUint8(2) !== 2) return;
    const flags = view.getUint8(3);
    const level = view.getUint8(4);
    const frameNo = view.getUint32(6);
    const index = view.getUint16(10);
    const count = view.getUint16(12);
    const capturedAt = view.getFloat64(14);
    const ts = view.getFloat64(22);
    const audio = (flags & FLAG_AUDIO) !== 0;
    const key = (flags & FLAG_KEY) !== 0;
    if (w.children.size) {
      const frag = new Uint8Array(data);
      for (const child of w.children.values()) {
        if (audio) sendAudio(child, [frag]);
        else sendVideo(child, [frag], level, key, w.stats, index === 0);
      }
      w.stats.forwardSum += performance.now() - arrived;
      w.stats.forwardCount++;
    }
    if (audio) {
      this.onAudioFragment(w, count, ts, capturedAt, new Uint8Array(data, HEADER), data.byteLength, frameNo);
      return;
    }
    if (level !== w.level && level !== w.target) return;
    const counted = level === w.level;
    if (counted) w.stats.bytes += data.byteLength;
    const rx = this.levelRx(w, level);
    let entry = rx.frames.get(frameNo);
    if (!entry) {
      entry = { got: 0, count, parts: new Array(count), key, capturedAt, ts };
      rx.frames.set(frameNo, entry);
    }
    if (!entry.parts[index]) {
      entry.parts[index] = new Uint8Array(data, HEADER);
      entry.got++;
    }
    if (entry.got < entry.count) {
      for (const n of rx.frames.keys()) if (n < frameNo - 3) {
        rx.frames.delete(n);
        if (counted) w.stats.dropped++;
        if (!rx.needKey) {
          rx.needKey = true;
          this.requestKey(w, level);
        }
      }
      return;
    }
    rx.frames.delete(frameNo);
    for (const n of rx.frames.keys()) if (n < frameNo) {
      rx.frames.delete(n);
      if (counted) w.stats.dropped++;
      rx.needKey = true;
    }
    if (frameNo <= rx.lastFrame) return;
    if (frameNo !== rx.lastFrame + 1 && !entry.key) rx.needKey = true;
    if (rx.needKey && !entry.key) {
      this.requestKey(w, level);
      if (counted) w.stats.dropped++;
      return;
    }
    rx.needKey = false;
    rx.lastFrame = frameNo;
    if (level === w.target && level !== w.level) {
      w.level = level;
      for (const [l, other] of w.rx) if (l !== level) {
        other.frames.clear();
        other.needKey = true;
      }
      this.resetDecoder(w);
      this.sendWanted(w);
    }
    if (level !== w.level) return;
    const bytes = joinParts(entry.parts);
    const Chunk = globalThis.EncodedVideoChunk;
    try {
      w.decoder.decode(new Chunk({ type: entry.key ? "key" : "delta", timestamp: ts, data: bytes }));
    } catch {
      rx.needKey = true;
      this.resetDecoder(w);
      return;
    }
    w.stats.frames++;
    w.stats.totalFrames++;
    const offset = this.offsets.get(w.source);
    if (offset != null) {
      w.stats.delaySum += Date.now() + offset - entry.capturedAt;
      w.stats.delayCount++;
    }
  }
  onAudioFragment(w, count, ts, capturedAt, part, size, frameNo) {
    w.audioStats.bytes += size;
    const audio = w.audio;
    if (!audio || count !== 1 || !audio.play) return;
    if (frameNo <= audio.lastFrame && audio.lastFrame - frameNo < 1e3) return;
    audio.lastFrame = frameNo;
    w.audioStats.frames++;
    const offset = this.offsets.get(w.source);
    if (offset != null) {
      w.audioStats.delaySum += Date.now() + offset - capturedAt;
      w.audioStats.delayCount++;
    }
    const Chunk = globalThis.EncodedAudioChunk;
    try {
      if (audio.decoder.state === "configured") audio.decoder.decode(new Chunk({ type: "key", timestamp: ts, data: part.slice() }));
    } catch {
    }
  }
  requestKey(w, level, force = false) {
    if (!w.upstream || w.upstream.readyState !== "open") return;
    if (!force && now() - w.lastKeyRequest < KEY_REQUEST_MIN_MS) return;
    w.lastKeyRequest = now();
    w.stats.keyRequests++;
    try {
      w.upstream.send(new Uint8Array([KEY_REQUEST, level]));
    } catch {
    }
  }
  report(w) {
    if (!w.parent || w.stopped) return;
    this.host.gossip.sendDirect(w.source, { __ppType: REPORT, id: w.id, parent: w.parent, depth: w.depth, children: w.children.size, links: this.host.mesh.getConnectedPeers() });
  }
  /** Auto quality, once a second: down after losses, up after a clean stretch. */
  adapt(w) {
    if (!w.info.video || w.quality !== "auto" || !w.parent || w.target !== w.level) return;
    const frames = w.stats.totalFrames - w.lastWindow.frames;
    const dropped = w.stats.dropped - w.lastWindow.dropped;
    w.lastWindow = { frames: w.stats.totalFrames, dropped: w.stats.dropped };
    const expected = w.info.levels.find((l) => l.level === w.level)?.fps ?? w.info.fps;
    const lossy = dropped / Math.max(1, frames + dropped) > 0.08 || expected > 0 && frames < expected * 0.5;
    if (lossy) {
      w.badWindows++;
      w.goodWindows = 0;
    } else {
      w.goodWindows++;
      w.badWindows = 0;
    }
    const down = this.stepLevel(w.info, w.level, -1);
    const up = this.stepLevel(w.info, w.level, 1);
    if (w.badWindows >= 2 && down != null) {
      w.badWindows = 0;
      w.lastDownAt = now();
      this.switchTo(w, down);
    } else if (w.goodWindows >= 8 && up != null && now() - w.lastDownAt > 15e3) {
      w.goodWindows = 0;
      this.switchTo(w, up);
    }
  }
  // ---------------------------------------------------------------- both
  /** A child opened a side channel to this peer: feed it, if this peer has the stream. */
  onSideChannel(peerId, name, channel) {
    if (!name.startsWith("m:")) return;
    const id = name.slice(2);
    const p = this.published.get(id);
    const w = this.watching.get(id);
    const children = p?.children ?? w?.children;
    if (!children || w && w.parent === peerId) {
      try {
        channel.close();
      } catch {
      }
      return;
    }
    const child = { peerId, channel, mask: 0, waiting: /* @__PURE__ */ new Set() };
    const drop = () => {
      if (children.get(peerId)?.channel === channel) {
        children.delete(peerId);
        if (w) this.sendWanted(w);
      }
    };
    channel.onclose = drop;
    channel.onerror = drop;
    channel.onmessage = (event) => {
      const data = event.data;
      if (!(data instanceof ArrayBuffer) || data.byteLength !== 2) return;
      const [type, value] = new Uint8Array(data);
      if (type === KEY_REQUEST) {
        child.waiting.add(value);
        this.upstreamKey(id, value);
      } else if (type === LEVELS_WANTED) {
        const added = value & ~child.mask;
        child.mask = value;
        for (let l = 0; l < 3; l++) if (added & 1 << l) {
          child.waiting.add(l);
          this.upstreamKey(id, l);
        }
        if (w) this.sendWanted(w);
      }
    };
    const old = children.get(peerId);
    if (old && old.channel !== channel) {
      old.channel.onclose = null;
      try {
        old.channel.close();
      } catch {
      }
    }
    children.set(peerId, child);
  }
  /** A key frame of a level for a child: the source makes one, a viewer asks its own parent. */
  upstreamKey(id, level) {
    const p = this.published.get(id);
    if (p) {
      p.stats.keyRequests++;
      const l = p.levels.find((x) => x.level === level);
      if (!l) return;
      const wait = KEY_REQUEST_MIN_MS - (now() - l.lastKeyAt);
      if (wait <= 0) l.forceKey = true;
      else if (!l.keyTimer) l.keyTimer = setTimeout(() => {
        l.keyTimer = null;
        l.forceKey = true;
      }, wait);
      return;
    }
    const w = this.watching.get(id);
    if (w) this.requestKey(w, level);
  }
  onPeerGone(peerId) {
    for (const p of this.published.values()) {
      p.children.delete(peerId);
      p.members.delete(peerId);
    }
    for (const w of this.watching.values()) {
      if (w.children.delete(peerId)) this.sendWanted(w);
      if (w.parent === peerId) this.lostParent(w, "disconnected");
    }
  }
  onControl(from, data) {
    if (!from || !data || typeof data !== "object" || typeof data.__ppType !== "string" || !data.__ppType.startsWith(MEDIA_PAYLOAD_PREFIX)) return;
    const t = now();
    switch (data.__ppType) {
      case ANNOUNCE: {
        if (typeof data.id !== "string") return;
        const known = this.streams.has(data.id);
        const levels = Array.isArray(data.levels) ? data.levels.slice(0, 3).map((l) => ({ level: Math.max(0, Math.min(2, Number(l?.level) || 0)), width: Number(l?.width) || 0, height: Number(l?.height) || 0, fps: Number(l?.fps) || 0, kbps: Number(l?.kbps) || 0 })) : [];
        const top = levels[levels.length - 1];
        this.streams.set(data.id, {
          id: data.id,
          source: from,
          name: String(data.name ?? "Camera").slice(0, 80),
          video: data.video !== false && levels.length > 0,
          audio: data.audio === true,
          levels,
          width: top?.width ?? 0,
          height: top?.height ?? 0,
          fps: top?.fps ?? 0,
          live: true,
          seen: t
        });
        if (!known) this.emit("streams", this.list());
        return;
      }
      case END: {
        if (this.streams.get(data.id)?.source !== from) return;
        this.streams.delete(data.id);
        this.unwatch(data.id);
        this.emit("streams", this.list());
        return;
      }
      case JOIN: {
        const p = this.published.get(data.id);
        if (!p || typeof data.nonce !== "string") return;
        const links = Array.isArray(data.links) ? data.links.map(String) : [];
        const avoid = Array.isArray(data.avoid) ? data.avoid.map(String) : [];
        const { parent, depth } = this.pickParent(p, from, links, avoid);
        this.host.gossip.sendDirect(from, { __ppType: ATTACH, id: p.id, nonce: data.nonce, parent, depth });
        return;
      }
      case ATTACH: {
        const done = this.pendingAttach.get(data.nonce);
        if (done && typeof data.parent === "string") done({ parent: data.parent, depth: Number(data.depth) || 1 });
        return;
      }
      case REPORT: {
        const p = this.published.get(data.id);
        if (!p || typeof data.parent !== "string") return;
        p.members.set(from, { peerId: from, parent: data.parent, depth: Number(data.depth) || 1, children: Number(data.children) || 0, links: Array.isArray(data.links) ? data.links.map(String) : [], seen: t });
        return;
      }
      case PING: {
        this.host.gossip.sendDirect(from, { __ppType: PONG, t0: data.t0, t1: Date.now() });
        return;
      }
      case PONG: {
        const t0 = Number(data.t0);
        const t1 = Number(data.t1);
        const t3 = Date.now();
        if (!Number.isFinite(t0) || !Number.isFinite(t1) || t3 - t0 > 2e3) return;
        const offset = t1 - (t0 + t3) / 2;
        const rtt = t3 - t0;
        const best = this.offsetSamples.get(from);
        if (!best || rtt <= best.rtt * 1.2 || t3 - best.at > 6e4) {
          this.offsetSamples.set(from, { rtt, offset, at: t3 });
          this.offsets.set(from, offset);
        }
        return;
      }
    }
  }
  pingSources() {
    const sources = new Set([...this.watching.values()].map((w) => w.source));
    for (const s of sources) this.host.gossip.sendDirect(s, { __ppType: PING, t0: Date.now() });
  }
  tick() {
    const t = now();
    for (const p of this.published.values()) {
      p.stats.roll(t);
      p.audioStats.roll(t);
    }
    for (const w of this.watching.values()) {
      w.stats.roll(t);
      w.audioStats.roll(t);
      this.adapt(w);
    }
    let changed = false;
    for (const [id, s] of this.streams) {
      if (this.published.has(id)) {
        s.seen = t;
        continue;
      }
      if (t - s.seen > ANNOUNCE_STALE_MS * 2) {
        this.streams.delete(id);
        this.unwatch(id);
        changed = true;
      }
    }
    if (changed) this.emit("streams", this.list());
    if (this.published.size || this.watching.size) this.emit("stats", this.stats());
  }
  destroy() {
    for (const id of [...this.published.keys()]) this.unpublish(id);
    for (const id of [...this.watching.keys()]) this.unwatch(id);
    for (const timer of this.timers) clearInterval(timer);
    this.listeners.clear();
  }
  emit(event, ...args) {
    for (const handler of this.listeners.get(event) ?? []) {
      try {
        handler(...args);
      } catch {
      }
    }
  }
};
function isTrack(value) {
  return typeof MediaStreamTrack !== "undefined" && value instanceof MediaStreamTrack;
}
function announced(info) {
  return { id: info.id, name: info.name, video: info.video, audio: info.audio, levels: info.levels };
}
function levelsIn(mask) {
  return LEVEL_NAMES.filter((_, i) => mask & 1 << i);
}
function highestLevel(mask) {
  for (let l = 2; l >= 0; l--) if (mask & 1 << l) return l;
  return -1;
}
function joinParts(parts) {
  const size = parts.reduce((n, p) => n + p.length, 0);
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    bytes.set(p, at);
    at += p.length;
  }
  return bytes;
}
function makeFragments(flags, level, frameNo, capturedAt, ts, bytes) {
  const count = Math.max(1, Math.ceil(bytes.length / FRAGMENT));
  const out = [];
  for (let i = 0; i < count; i++) {
    const slice = bytes.subarray(i * FRAGMENT, Math.min(bytes.length, (i + 1) * FRAGMENT));
    const frag = new Uint8Array(HEADER + slice.length);
    const view = new DataView(frag.buffer);
    view.setUint8(0, 80);
    view.setUint8(1, 77);
    view.setUint8(2, 2);
    view.setUint8(3, flags);
    view.setUint8(4, level);
    view.setUint8(5, 0);
    view.setUint32(6, frameNo >>> 0);
    view.setUint16(10, i);
    view.setUint16(12, count);
    view.setFloat64(14, capturedAt);
    view.setFloat64(22, ts);
    frag.set(slice, HEADER);
    out.push(frag);
  }
  return out;
}
function sendVideo(child, fragments, level, key, stats, frameStart) {
  if (!(child.mask & 1 << level)) return;
  const ch = child.channel;
  if (ch.readyState !== "open") return;
  if (frameStart) {
    if (ch.bufferedAmount > CHILD_BACKLOG_BYTES) {
      child.waiting.add(level);
      stats.dropped++;
      return;
    }
    if (child.waiting.has(level) && !key) return;
    if (key) child.waiting.delete(level);
  } else if (child.waiting.has(level)) return;
  for (const f of fragments) {
    try {
      ch.send(f);
    } catch {
      return;
    }
  }
}
function sendAudio(child, fragments) {
  const ch = child.channel;
  if (ch.readyState !== "open" || ch.bufferedAmount > CHILD_BACKLOG_BYTES * 2) return;
  for (const f of fragments) {
    try {
      ch.send(f);
    } catch {
      return;
    }
  }
}
function waitOpen(channel, ms) {
  if (channel.readyState === "open") return Promise.resolve(true);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), ms);
    channel.addEventListener("open", () => {
      clearTimeout(timer);
      resolve(true);
    }, { once: true });
    channel.addEventListener("close", () => {
      clearTimeout(timer);
      resolve(false);
    }, { once: true });
  });
}
var sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function workerInterval(fn, ms) {
  try {
    const url = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${Math.max(1, ms)})`], { type: "text/javascript" }));
    const worker = new Worker(url);
    worker.onmessage = () => fn();
    return () => {
      worker.terminate();
      URL.revokeObjectURL(url);
    };
  } catch {
    const t = setInterval(fn, ms);
    return () => clearInterval(t);
  }
}

// src/files.ts
var FILES_PAYLOAD_PREFIX = "pp-files-";
var ANNOUNCE2 = "pp-files-have";
var GONE = "pp-files-gone";
var PIECE = 256 * 1024;
var FRAME = 48 * 1024;
var ANNOUNCE_MS2 = 5e3;
var HOLDER_STALE_MS = 16e3;
var LINK_WAIT_MS2 = 8e3;
var CHANNEL_OPEN_MS2 = 6e3;
var PER_HOLDER = 4;
var MAX_SOURCES = 4;
var PIECE_TIMEOUT_MS = 2e4;
var SOURCE_SILENT_MS = 4e3;
var SEND_HIGH = 2 * 1024 * 1024;
var MAX_NAME = 200;
var FRAME_HEADER = 14;
var now2 = () => Date.now();
async function sha256Hex2(bytes) {
  const digest2 = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest2), (b) => b.toString(16).padStart(2, "0")).join("");
}
function manifestBytes(m) {
  return new TextEncoder().encode(JSON.stringify({ v: 1, name: m.name, size: m.size, type: m.type, piece: m.piece, hashes: m.hashes }));
}
var FileShares = class {
  constructor(host) {
    this.host = host;
    this.held = /* @__PURE__ */ new Map();
    this.known = /* @__PURE__ */ new Map();
    this.active = /* @__PURE__ */ new Map();
    this.listeners = /* @__PURE__ */ new Map();
    this.openingSources = /* @__PURE__ */ new Map();
    host.gossip.on("messageReceived", ({ message, local }) => {
      if (!local) this.onControl(message?.sender, message?.data);
    });
    host.mesh.on("peer:sidechannel", ({ peerId, name, channel }) => this.onSideChannel(peerId, name, channel));
    host.mesh.on("peer:disconnected", (peerId) => this.onPeerGone(peerId));
    this.timer = setInterval(() => this.tick(), 1e3);
  }
  on(event, handler) {
    const set = this.listeners.get(event) ?? /* @__PURE__ */ new Set();
    set.add(handler);
    this.listeners.set(event, set);
  }
  off(event, handler) {
    this.listeners.get(event)?.delete(handler);
  }
  /** The files in the room: announced by someone in the last few seconds, or this peer's own. */
  list() {
    const t = now2();
    const out = [];
    const seen = /* @__PURE__ */ new Set();
    for (const h of this.held.values()) {
      const holders = this.liveHolders(h.id, t);
      out.push({ id: h.id, name: h.manifest.name, size: h.manifest.size, type: h.manifest.type, holders, mine: true });
      seen.add(h.id);
    }
    for (const [id, k] of this.known) {
      if (seen.has(id)) continue;
      const holders = this.liveHolders(id, t);
      if (!holders.length) continue;
      out.push({ id, name: k.name, size: k.size, type: k.type, holders, mine: false });
    }
    return out;
  }
  downloads() {
    return [...this.active.values()].map((a) => ({ ...a.info, sources: [...a.sources.keys()] }));
  }
  /** Share a file with the room. Resolves to its ID once it is hashed (a few seconds for a large one). */
  async share(file, name) {
    const fileName = String(name ?? file.name ?? "file").slice(0, MAX_NAME);
    const hashes = [];
    for (let at = 0; at < file.size || file.size === 0 && hashes.length === 0; at += PIECE) {
      hashes.push(await sha256Hex2(await file.slice(at, at + PIECE).arrayBuffer()));
      if (file.size === 0) break;
    }
    const manifest = { v: 1, name: fileName, size: file.size, type: file.type || "application/octet-stream", piece: PIECE, hashes };
    const id = await sha256Hex2(manifestBytes(manifest));
    this.hold(id, manifest, file);
    return id;
  }
  /** Stop sharing a file (this peer no longer announces or serves it). */
  unshare(id) {
    const h = this.held.get(id);
    if (!h) return;
    this.held.delete(id);
    if (h.announced) clearInterval(h.announced);
    this.host.gossip.broadcast({ __ppType: GONE, id });
    this.emit("files", this.list());
  }
  /** The file, from this peer if it has it, else downloaded from the room's holders. */
  download(id) {
    const h = this.held.get(id);
    if (h) return Promise.resolve(h.blob);
    const existing = this.active.get(id);
    if (existing) return new Promise((resolve, reject) => {
      const done = existing.done;
      const fail = existing.fail;
      existing.done = (b) => {
        done(b);
        resolve(b);
      };
      existing.fail = (e) => {
        fail(e);
        reject(e);
      };
    });
    const k = this.known.get(id);
    return new Promise((resolve, reject) => {
      const a = {
        id,
        manifest: null,
        pieces: [],
        partial: /* @__PURE__ */ new Map(),
        asked: /* @__PURE__ */ new Map(),
        sources: /* @__PURE__ */ new Map(),
        tried: /* @__PURE__ */ new Set(),
        info: { id, name: k?.name ?? "file", size: k?.size ?? 0, received: 0, sources: [], state: "starting", rate: 0 },
        done: resolve,
        fail: reject,
        timer: null,
        rateWindow: [],
        manifestFrom: null,
        idle: 0
      };
      this.active.set(id, a);
      a.timer = setInterval(() => this.pump(a), 500);
      this.pump(a);
      this.progress();
    });
  }
  /** Give up a download. */
  cancel(id) {
    const a = this.active.get(id);
    if (!a) return;
    this.finish(a, new Error("Cancelled"));
  }
  hold(id, manifest, blob) {
    if (this.held.has(id)) return;
    const h = { id, manifest, blob, announced: null };
    const announce = () => this.host.gossip.broadcast({ __ppType: ANNOUNCE2, id, name: manifest.name, size: manifest.size, type: manifest.type });
    announce();
    h.announced = setInterval(announce, ANNOUNCE_MS2);
    this.held.set(id, h);
    this.emit("files", this.list());
  }
  liveHolders(id, t) {
    const me = this.host.mesh.getClientId() ?? "";
    const holders = [...(this.known.get(id)?.holders ?? /* @__PURE__ */ new Map()).entries()].filter(([, seen]) => t - seen < HOLDER_STALE_MS).map(([p]) => p);
    if (this.held.has(id) && me && !holders.includes(me)) holders.unshift(me);
    return holders;
  }
  // ---------------------------------------------------------------- downloading
  /** Keep a download moving: sources up to MAX_SOURCES, the manifest, then pieces, a few per source. */
  pump(a) {
    if (!this.active.has(a.id)) return;
    const t = now2();
    const me = this.host.mesh.getClientId() ?? "";
    const holders = this.liveHolders(a.id, t).filter((p) => p !== me);
    const linked = new Set(this.host.mesh.getConnectedPeers());
    const fresh = holders.filter((p) => !a.sources.has(p) && !a.tried.has(p)).sort((x, y) => (linked.has(x) ? 0 : 1) - (linked.has(y) ? 0 : 1));
    for (const p of fresh) {
      if (a.sources.size + this.opening(a) >= MAX_SOURCES) break;
      void this.addSource(a, p);
    }
    if (!a.sources.size && !this.opening(a) && fresh.length === 0 && holders.every((p) => a.tried.has(p))) a.tried.clear();
    if (!a.manifest) {
      const s = [...a.sources.values()].find((x) => !x.failed && x.channel.readyState === "open");
      if (s && (!a.manifestFrom || !a.sources.has(a.manifestFrom))) {
        a.manifestFrom = s.peerId;
        try {
          s.channel.send(JSON.stringify({ t: "manifest" }));
        } catch {
        }
      }
      return;
    }
    for (const src of [...a.sources.values()]) if (src.inFlight.size && t - src.lastByte > SOURCE_SILENT_MS) this.dropSource(a, src);
    for (const [i, ask] of a.asked) if (t - ask.at > PIECE_TIMEOUT_MS) {
      a.asked.delete(i);
      a.sources.get(ask.peerId)?.inFlight.delete(i);
      a.partial.delete(i);
    }
    const missing = [];
    for (let i = 0; i < a.pieces.length; i++) if (!a.pieces[i] && !a.asked.has(i)) missing.push(i);
    for (const s of a.sources.values()) {
      if (s.failed || s.channel.readyState !== "open") continue;
      if (!s.inFlight.size) s.lastByte = t;
      while (s.inFlight.size < PER_HOLDER && missing.length) {
        const i = missing.shift();
        s.inFlight.add(i);
        a.asked.set(i, { peerId: s.peerId, at: t });
        try {
          s.channel.send(JSON.stringify({ t: "piece", i }));
        } catch {
          s.inFlight.delete(i);
          a.asked.delete(i);
          break;
        }
      }
    }
  }
  opening(a) {
    return this.openingSources.get(a.id)?.size ?? 0;
  }
  async addSource(a, peerId) {
    let set = this.openingSources.get(a.id);
    if (!set) {
      set = /* @__PURE__ */ new Set();
      this.openingSources.set(a.id, set);
    }
    if (set.has(peerId)) return;
    set.add(peerId);
    a.tried.add(peerId);
    try {
      if (!this.host.mesh.getConnectedPeers().includes(peerId)) {
        this.host.connectToPeer(peerId);
        const until = now2() + LINK_WAIT_MS2;
        while (!this.host.mesh.getConnectedPeers().includes(peerId) && now2() < until && this.active.has(a.id)) await sleep2(150);
      }
      const channel = this.host.mesh.openSideChannel(peerId, `f:${a.id}`, { reliable: true });
      if (!channel) return;
      channel.binaryType = "arraybuffer";
      if (!await waitOpen2(channel, CHANNEL_OPEN_MS2) || !this.active.has(a.id)) {
        try {
          channel.close();
        } catch {
        }
        return;
      }
      const s = { peerId, channel, inFlight: /* @__PURE__ */ new Set(), failed: false, lastByte: now2() };
      a.sources.set(peerId, s);
      channel.onmessage = (event) => void this.onReply(a, s, event.data);
      channel.onclose = () => this.dropSource(a, s);
      if (a.info.state === "starting") a.info.state = "downloading";
      this.pump(a);
    } finally {
      set.delete(peerId);
    }
  }
  dropSource(a, s) {
    if (a.sources.get(s.peerId) !== s) return;
    a.sources.delete(s.peerId);
    for (const i of s.inFlight) {
      a.asked.delete(i);
      a.partial.delete(i);
    }
    s.inFlight.clear();
    if (a.manifestFrom === s.peerId) a.manifestFrom = null;
    try {
      s.channel.close();
    } catch {
    }
    this.pump(a);
  }
  async onReply(a, s, data) {
    if (!this.active.has(a.id)) return;
    if (typeof data === "string") {
      let msg;
      try {
        msg = JSON.parse(data);
      } catch {
        return;
      }
      if (msg?.t === "manifest" && !a.manifest) {
        const m = msg.m;
        if (!m || m.v !== 1 || !Array.isArray(m.hashes) || typeof m.size !== "number" || m.piece !== PIECE) {
          s.failed = true;
          this.dropSource(a, s);
          return;
        }
        const id = await sha256Hex2(manifestBytes(m));
        if (id !== a.id) {
          s.failed = true;
          this.dropSource(a, s);
          return;
        }
        if (a.manifest) return;
        a.manifest = m;
        a.pieces = new Array(m.hashes.length).fill(null);
        a.info.name = m.name;
        a.info.size = m.size;
        this.pump(a);
      } else if (msg?.t === "none" && Number.isInteger(msg.i)) {
        s.inFlight.delete(msg.i);
        a.asked.delete(msg.i);
        s.failed = true;
        this.dropSource(a, s);
      }
      return;
    }
    if (!(data instanceof ArrayBuffer) || data.byteLength < FRAME_HEADER || !a.manifest) return;
    s.lastByte = now2();
    const view = new DataView(data);
    if (view.getUint8(0) !== 80 || view.getUint8(1) !== 70) return;
    const i = view.getUint32(2);
    const offset = view.getUint32(6);
    const length = view.getUint32(10);
    if (i >= a.pieces.length || a.pieces[i] || length > PIECE || offset + data.byteLength - FRAME_HEADER > length) return;
    let part = a.partial.get(i);
    if (!part) {
      part = { bytes: new Uint8Array(length), got: 0 };
      a.partial.set(i, part);
    }
    part.bytes.set(new Uint8Array(data, FRAME_HEADER), offset);
    part.got += data.byteLength - FRAME_HEADER;
    this.counted(a, data.byteLength - FRAME_HEADER);
    if (part.got < length) return;
    a.partial.delete(i);
    s.inFlight.delete(i);
    a.asked.delete(i);
    const hash = await sha256Hex2(part.bytes);
    if (hash !== a.manifest.hashes[i]) {
      a.info.received -= length;
      s.failed = true;
      this.dropSource(a, s);
      return;
    }
    a.pieces[i] = part.bytes;
    if (a.pieces.every((p) => p)) {
      const blob = new Blob(a.pieces, { type: a.manifest.type });
      this.finish(a, null, blob);
      return;
    }
    this.pump(a);
  }
  counted(a, bytes) {
    a.info.received += bytes;
    a.rateWindow.push({ at: now2(), bytes });
  }
  finish(a, error, blob) {
    if (!this.active.has(a.id)) return;
    this.active.delete(a.id);
    if (a.timer) clearInterval(a.timer);
    for (const s of a.sources.values()) {
      s.channel.onclose = null;
      try {
        s.channel.close();
      } catch {
      }
    }
    if (blob && a.manifest) {
      a.info.state = "done";
      a.info.received = a.manifest.size;
      a.info.file = blob;
      this.hold(a.id, a.manifest, blob);
      this.emit("progress", [...this.downloads(), a.info]);
      a.done(blob);
    } else {
      a.info.state = "failed";
      a.info.error = error?.message ?? "Failed";
      this.emit("progress", [...this.downloads(), a.info]);
      a.fail(error ?? new Error("Failed"));
    }
  }
  // ---------------------------------------------------------------- serving
  onSideChannel(peerId, name, channel) {
    if (!name.startsWith("f:")) return;
    const id = name.slice(2);
    channel.binaryType = "arraybuffer";
    const queue = [];
    let sending = false;
    const sendNext = async () => {
      if (sending) return;
      sending = true;
      try {
        while (queue.length && channel.readyState === "open") {
          const h = this.held.get(id);
          const i = queue.shift();
          if (!h || i >= h.manifest.hashes.length) {
            channel.send(JSON.stringify({ t: "none", i }));
            continue;
          }
          const bytes = new Uint8Array(await h.blob.slice(i * PIECE, Math.min(h.manifest.size, (i + 1) * PIECE)).arrayBuffer());
          for (let off = 0; off < bytes.length || bytes.length === 0 && off === 0; off += FRAME) {
            if (channel.bufferedAmount > SEND_HIGH) await drained(channel);
            if (channel.readyState !== "open") return;
            const slice = bytes.subarray(off, Math.min(bytes.length, off + FRAME));
            const frame = new Uint8Array(FRAME_HEADER + slice.length);
            const v = new DataView(frame.buffer);
            v.setUint8(0, 80);
            v.setUint8(1, 70);
            v.setUint32(2, i);
            v.setUint32(6, off);
            v.setUint32(10, bytes.length);
            frame.set(slice, FRAME_HEADER);
            channel.send(frame);
            if (bytes.length === 0) break;
          }
        }
      } catch {
      } finally {
        sending = false;
      }
    };
    channel.onmessage = (event) => {
      if (typeof event.data !== "string") return;
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }
      const h = this.held.get(id);
      if (msg?.t === "manifest") {
        if (!h) {
          try {
            channel.close();
          } catch {
          }
          return;
        }
        try {
          channel.send(JSON.stringify({ t: "manifest", m: h.manifest }));
        } catch {
        }
      } else if (msg?.t === "piece" && Number.isInteger(msg.i) && msg.i >= 0) {
        if (queue.length < 64) queue.push(msg.i);
        void sendNext();
      }
    };
    void peerId;
  }
  // ---------------------------------------------------------------- room
  onControl(from, data) {
    if (!from || !data || typeof data !== "object" || typeof data.__ppType !== "string" || !data.__ppType.startsWith(FILES_PAYLOAD_PREFIX)) return;
    if (typeof data.id !== "string" || !/^[0-9a-f]{64}$/.test(data.id)) return;
    if (data.__ppType === ANNOUNCE2) {
      let k = this.known.get(data.id);
      const isNew = !k || !this.liveHolders(data.id, now2()).length;
      if (!k) {
        k = { name: String(data.name ?? "file").slice(0, MAX_NAME), size: Math.max(0, Number(data.size) || 0), type: String(data.type ?? "").slice(0, 100), holders: /* @__PURE__ */ new Map() };
        this.known.set(data.id, k);
      }
      const had = k.holders.has(from);
      k.holders.set(from, now2());
      if (isNew || !had) this.emit("files", this.list());
      for (const a of this.active.values()) if (a.id === data.id) this.pump(a);
    } else if (data.__ppType === GONE) {
      if (this.known.get(data.id)?.holders.delete(from)) this.emit("files", this.list());
    }
  }
  onPeerGone(peerId) {
    let changed = false;
    for (const k of this.known.values()) if (k.holders.delete(peerId)) changed = true;
    for (const a of this.active.values()) {
      const s = a.sources.get(peerId);
      if (s) this.dropSource(a, s);
    }
    if (changed) this.emit("files", this.list());
  }
  progress() {
    if (this.active.size) this.emit("progress", this.downloads());
  }
  tick() {
    const t = now2();
    const me = this.host.mesh.getClientId();
    for (const a of [...this.active.values()]) {
      a.rateWindow = a.rateWindow.filter((r) => t - r.at < 3e3);
      a.info.rate = Math.round(a.rateWindow.reduce((n, r) => n + r.bytes, 0) / 3);
      const anyone = a.sources.size > 0 || this.liveHolders(a.id, t).some((p) => p !== me);
      a.idle = anyone ? 0 : a.idle + 1;
      if (a.idle > 15) this.finish(a, new Error("Nobody who has this file is online"));
    }
    let expired = false;
    for (const [id, k] of this.known) {
      for (const [p, seen] of k.holders) if (t - seen > HOLDER_STALE_MS) {
        k.holders.delete(p);
        expired = true;
      }
      if (!k.holders.size && !this.held.has(id) && !this.active.has(id)) this.known.delete(id);
    }
    if (expired) this.emit("files", this.list());
    this.progress();
  }
  destroy() {
    for (const id of [...this.held.keys()]) this.unshare(id);
    for (const a of [...this.active.values()]) this.finish(a, new Error("Stopped"));
    clearInterval(this.timer);
    this.listeners.clear();
  }
  emit(event, ...args) {
    for (const handler of this.listeners.get(event) ?? []) {
      try {
        handler(...args);
      } catch {
      }
    }
  }
};
function waitOpen2(channel, ms) {
  if (channel.readyState === "open") return Promise.resolve(true);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), ms);
    channel.addEventListener("open", () => {
      clearTimeout(timer);
      resolve(true);
    }, { once: true });
    channel.addEventListener("close", () => {
      clearTimeout(timer);
      resolve(false);
    }, { once: true });
  });
}
function drained(channel) {
  return new Promise((resolve) => {
    channel.bufferedAmountLowThreshold = SEND_HIGH / 4;
    const done = () => {
      channel.removeEventListener("bufferedamountlow", done);
      channel.removeEventListener("close", done);
      resolve();
    };
    channel.addEventListener("bufferedamountlow", done);
    channel.addEventListener("close", done);
  });
}
var sleep2 = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// src/index.ts
var MESH_SIGNAL_PAYLOAD_TYPE = "pp-signal-v1";
function isMeshSignalPayload(value) {
  if (!value || typeof value !== "object") return false;
  const candidate = value;
  return candidate.__ppType === MESH_SIGNAL_PAYLOAD_TYPE && !!candidate.envelope && typeof candidate.envelope === "object";
}
var LOCAL_RELAY_CHECK_MS = 6e4;
var PEER_GONE_BACKOFF_MS = 6e4;
var FILL_REFUSED_WINDOW_MS = 6e4;
var FILL_BACKOFF_MIN_MS = 15e3;
var FILL_BACKOFF_MAX_MS = 12e4;
var REBALANCE_EDGE_MIN_AGE_MS = 6e4;
var REBALANCE_COOLDOWN_MS = 3e4;
var REBALANCE_COOLDOWN_MAX_MS = 6e5;
var RENEWAL_FORWARD_MS = 300;
var LEAVE_FLUSH_MS = 250;
var BRIDGE_GRACE_MS = 8e3;
var BRIDGE_DIAL_INTERVAL_MS = 5e3;
var DEFAULT_SIGNALING_SERVERS = Object.freeze([
  "wss://peer.ooo/ws",
  // No local relay is named here (Dan, Dec 25: hard-coding one is wrong): local relays are found, from the
  // DNS directory and from the relay lists, and asked first (relays spec §2.4).
  "wss://decentralize.ooo/ws",
  "wss://freertc-worker-dev.draeder.workers.dev/ws",
  "wss://oooooooooooooooooooooooooooo.ooo/ws"
]);
var DEFAULT_CLOSE_SIGNALING_RELAY_COUNT = 4;
var PREFERRED_INITIATOR_GRACE_MS = 5e3;
var STABLE_PEER_CONNECTION_MS = 1e4;
var DIAL_FAILURE_MEMORY_MS = 6e4;
var CHRONIC_DIAL_FAILURES = 5;
var CHRONIC_DIAL_QUARANTINE_MS = 5 * 6e4;
var NEGOTIATION_TOTAL_BUDGET_MS = 3e4;
var NEGOTIATION_DEAD_TRANSPORT_DEADLINE_MS = 4e3;
var NEGOTIATION_ACTIVE_ICE_DEADLINE_MS = 6e3;
var NEGOTIATION_OFFER_DEADLINE_MS = 2e4;
var MEMBERSHIP_BROADCAST_MIN_INTERVAL_MS = 1e3;
var DISCOVERY_REFRESH_MIN_MS = 2e3;
var DISCOVERY_REFRESH_MAX_MS = 5 * 6e4;
var LINK_LOG_MAX = 200;
var NEEDY_UNREPORTED_MS = 15e3;
function directRelaySupported() {
  if (typeof navigator === "undefined" || typeof navigator.userAgent !== "string") return true;
  return !/Firefox\//.test(navigator.userAgent);
}
function canonicalDirectRelayUrl(value) {
  const [base, query = ""] = value.split("?");
  if (!(0, import_client3.isDirectRelayUrl)(base)) return null;
  const params = new URLSearchParams(query);
  const out = new URLSearchParams();
  const lan = (params.get("lan") || "").split(",").filter((part) => /^\d{1,3}(\.\d{1,3}){3}:\d{1,5}$/.test(part));
  if (lan.length) out.set("lan", lan.slice(0, 4).join(","));
  const tunnel = params.get("tunnel");
  const canonicalTunnel = tunnel ? canonicalSignalingUrl(tunnel) : null;
  if (canonicalTunnel) out.set("tunnel", canonicalTunnel);
  const text = out.toString();
  return text ? `${base}?${text}` : base;
}
function canonicalSignalingUrl(value) {
  const text = String(value || "").trim();
  if (text.startsWith("webrtc-direct://")) return canonicalDirectRelayUrl(text);
  try {
    const url = new URL(text);
    if (url.protocol === "https:") url.protocol = "wss:";
    if (url.protocol === "http:") url.protocol = "ws:";
    if (url.protocol !== "wss:" && url.protocol !== "ws:") return null;
    if (!url.pathname || url.pathname === "/") url.pathname = "/ws";
    url.search = "";
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}
function hexIdBytes(peerId) {
  const normalized = String(peerId || "").trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(normalized)) {
    throw new TypeError("Automatic relay selection requires a 256-bit hexadecimal peer ID");
  }
  return Uint8Array.from(
    { length: 32 },
    (_, index) => Number.parseInt(normalized.slice(index * 2, index * 2 + 2), 16)
  );
}
function compareXorDistance(left, right, target) {
  for (let index = 0; index < target.length; index += 1) {
    const leftDistanceByte = left[index] ^ target[index];
    const rightDistanceByte = right[index] ^ target[index];
    if (leftDistanceByte !== rightDistanceByte) return leftDistanceByte - rightDistanceByte;
  }
  return 0;
}
var NODE_ID_RE2 = /^[0-9a-f]{64}$/;
var TUNNEL_NODE_ID_RE = /^\/t\/([0-9a-f]{64})\/ws$/;
async function relayRankingId(url, nodeId) {
  const known = String(nodeId ?? "").trim().toLowerCase();
  const fromPath = TUNNEL_NODE_ID_RE.exec(new URL(url).pathname)?.[1] ?? null;
  const id = NODE_ID_RE2.test(known) ? known : fromPath;
  if (id) return hexIdBytes(id);
  const hostname = new URL(url).hostname.toLowerCase();
  const digest2 = await subtle().digest("SHA-256", new TextEncoder().encode(hostname));
  return new Uint8Array(digest2);
}
async function rankSignalingServersByDistance(peerId, relays) {
  const nodeIds = /* @__PURE__ */ new Map();
  for (const relay of relays) {
    const url = canonicalSignalingUrl(typeof relay === "string" ? relay : relay?.url);
    if (!url) continue;
    const nodeId = typeof relay === "string" ? null : relay.nodeId ?? relay.node_id ?? null;
    if (!nodeIds.has(url) || nodeId && !nodeIds.get(url)) nodeIds.set(url, nodeId);
  }
  if (nodeIds.size === 0) return [];
  const target = hexIdBytes(peerId);
  const scored = await Promise.all(Array.from(nodeIds, async ([url, nodeId]) => ({ url, nodeId: await relayRankingId(url, nodeId) })));
  scored.sort((left, right) => compareXorDistance(left.nodeId, right.nodeId, target) || left.url.localeCompare(right.url));
  return scored.map(({ url }) => url);
}
async function selectClosestSignalingServer(peerId, relayUrls) {
  const ranked = await rankSignalingServersByDistance(peerId, relayUrls);
  if (ranked.length === 0) throw new Error("No valid FreeRTC relays are available");
  return ranked[0];
}
var directRelayNames = /* @__PURE__ */ new Map();
function isAddress(host) {
  const h = String(host || "").replace(/^\[|\]$/g, "").toLowerCase();
  return !h || h === "localhost" || h.endsWith(".local") || h.endsWith(".localhost") || h.includes(":") || /^\d{1,3}(\.\d{1,3}){3}$/.test(h);
}
function namedHost(name) {
  if (typeof name !== "string" || !name) return null;
  try {
    const host = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(name) ? name : `wss://${name}`).hostname;
    return host.includes(".") && !isAddress(host) && !/\d{1,3}(\.\d{1,3}){3}/.test(host) ? host : null;
  } catch {
    return null;
  }
}
function relayNameOf(record) {
  const host = namedHost(record?.name);
  if (host) return host;
  return typeof record?.node_id === "string" && /^[0-9a-f]{16}/i.test(record.node_id) ? `relay ${record.node_id.slice(0, 16).toLowerCase()}` : null;
}
function noteRelayName(url, record) {
  const name = url ? relayNameOf(record) : null;
  if (name) directRelayNames.set(url, name);
  return url;
}
function relayDisplayName(url) {
  if (!url) return "";
  const named = directRelayNames.get(canonicalSignalingUrl(url) ?? url) ?? directRelayNames.get(url);
  if (named) return named;
  try {
    const u = new URL(url.replace(/^webrtc-direct:/, "https:"));
    if (isAddress(u.hostname)) {
      const h = u.hostname.replace(/^\[|\]$/g, "");
      const local = h === "localhost" || h === "::1" || /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h) || /^f[cde]/i.test(h) || h.endsWith(".local") || h.endsWith(".localhost");
      return local ? "local relay" : "direct relay";
    }
    const usual = !u.port || u.port === "443" || u.port === "80";
    return usual ? u.hostname : `${u.hostname}:${u.port}`;
  } catch {
    return "relay";
  }
}
async function discoverSignalingRelays(options) {
  const directLookup = options.directory === false || !directRelaySupported() ? Promise.resolve([]) : (0, import_client3.lookupDirectRelays)({ name: options.directory || import_client3.DEFAULT_DIRECTORY_NAME, fetchImpl: options.fetchImpl }).then((records) => records.map((record) => ({
    url: noteRelayName(canonicalSignalingUrl((0, import_client3.directoryRecordUrl)(record)), record),
    nodeId: record.node_id,
    kind: "local",
    connections: 0,
    capacity: Number(record.capacity || 0),
    tunnelOnly: false
  })).filter((relay) => Boolean(relay.url))).catch(() => []);
  const onThisMachine = typeof globalThis.location !== "undefined" && !directRelaySupported() ? findRelayOnThisMachine(options.fetchImpl) : Promise.resolve(null);
  const localNames = options.directory === false ? [] : await (0, import_client3.lookupDirectRelays)({ name: options.directory || import_client3.DEFAULT_DIRECTORY_NAME, fetchImpl: options.fetchImpl }).then((records) => records.map((record) => canonicalSignalingUrl(String(record.name || "")) || "").filter((url) => url.startsWith("wss://"))).catch(() => []);
  const configured = [options.bootstrapServer, ...options.fallbackServers ?? []];
  const nearest2 = options.peerId && /^[0-9a-f]{40,64}$/i.test(options.peerId) ? await rankSignalingServersByDistance(options.peerId, configured) : configured;
  const remembered = rememberedLocalRelays();
  const locals = [.../* @__PURE__ */ new Set([...localNames, ...remembered])];
  const localFirst = options.peerId && /^[0-9a-f]{40,64}$/i.test(options.peerId) && locals.length > 1 ? await rankSignalingServersByDistance(options.peerId, locals) : locals;
  const registry = await discoverRegistryRelays({ ...options, askOrder: [...localFirst, ...nearest2] });
  rememberLocalRelays(registry.filter((relay) => relay.kind === "local" && !TUNNEL_NODE_ID_RE.test(new URL(relay.url).pathname)).map((relay) => relay.url));
  const fromRegistry = registry.filter((relay) => reachableFromThisPage(relay.url));
  const mine = await onThisMachine;
  if (mine) fromRegistry.unshift(mine);
  const named = (options.directory === false ? [] : await (0, import_client3.lookupDirectRelays)({ name: options.directory || import_client3.DEFAULT_DIRECTORY_NAME, fetchImpl: options.fetchImpl }).catch(() => [])).map((record) => ({ url: canonicalSignalingUrl(String(record.name || "")) || "", record })).filter(({ url }) => url.startsWith("wss://") && !fromRegistry.some((relay) => relay.url === url)).map(({ url, record }) => ({ url, nodeId: record.node_id, kind: "local", connections: 0, capacity: Number(record.capacity || 0), tunnelOnly: false }));
  const direct = await directLookup;
  if (direct.length === 0) return [...fromRegistry, ...named];
  const directIds = new Set(direct.map((relay) => relay.nodeId));
  return [...direct, ...named, ...fromRegistry.filter((relay) => !directIds.has(relay.nodeId) || !TUNNEL_NODE_ID_RE.test(new URL(relay.url).pathname))];
}
var LOCAL_RELAYS_KEY = "peerpigeon:local-relays";
var localRelaysInMemory = [];
function rememberedLocalRelays() {
  let list = localRelaysInMemory;
  try {
    const stored = globalThis.localStorage?.getItem(LOCAL_RELAYS_KEY);
    if (stored) list = JSON.parse(stored);
  } catch {
  }
  return new Set((Array.isArray(list) ? list : []).map((url) => canonicalSignalingUrl(String(url)) || "").filter((url) => url.startsWith("wss://")));
}
function clearRememberedLocalRelays() {
  localRelaysInMemory = [];
  try {
    globalThis.localStorage?.removeItem(LOCAL_RELAYS_KEY);
  } catch {
  }
}
function rememberLocalRelays(urls) {
  if (urls.length === 0) return;
  const merged = [.../* @__PURE__ */ new Set([...urls.map((url) => canonicalSignalingUrl(url) || "").filter((url) => url.startsWith("wss://")), ...rememberedLocalRelays()])].slice(0, 32);
  localRelaysInMemory = merged;
  try {
    globalThis.localStorage?.setItem(LOCAL_RELAYS_KEY, JSON.stringify(merged));
  } catch {
  }
}
async function findRelayOnThisMachine(_fetchImpl) {
  const url = "ws://127.0.0.1:8788/ws";
  const WS = globalThis.WebSocket;
  if (typeof WS !== "function") return null;
  const open = await new Promise((resolve) => {
    let socket = null;
    const timer = setTimeout(() => {
      try {
        socket?.close();
      } catch {
      }
      resolve(false);
    }, 1500);
    try {
      socket = new WS(`${url}?probe=1`);
      socket.onopen = () => {
        clearTimeout(timer);
        try {
          socket?.close(1e3, "probe");
        } catch {
        }
        resolve(true);
      };
      socket.onerror = () => {
        clearTimeout(timer);
        resolve(false);
      };
    } catch {
      clearTimeout(timer);
      resolve(false);
    }
  });
  if (!open) return null;
  const ranking = await relayRankingId(url, null);
  const nodeId = Array.from(ranking, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return { url, nodeId, kind: "local", connections: 0, capacity: 0, tunnelOnly: false };
}
function reachableFromThisPage(url) {
  const page = globalThis.location;
  if (page?.protocol !== "https:" || !String(url).startsWith("ws://")) return true;
  try {
    const host = new URL(url).hostname.replace(/^\[|\]$/g, "").toLowerCase();
    return host === "localhost" || host.endsWith(".localhost") || host === "::1" || /^127\./.test(host);
  } catch {
    return false;
  }
}
async function discoverRegistryRelays(options) {
  const bootstrap = canonicalSignalingUrl(options.bootstrapServer);
  if (!bootstrap) throw new Error(`Invalid FreeRTC bootstrap URL: ${options.bootstrapServer}`);
  const records = /* @__PURE__ */ new Map([[bootstrap, {}]]);
  for (const fallback of options.fallbackServers ?? []) {
    const normalized = canonicalSignalingUrl(fallback);
    if (normalized && !records.has(normalized)) records.set(normalized, {});
  }
  const timeoutMs = Math.max(250, options.timeoutMs ?? 4e3);
  const askOrder = [...new Set([...options.askOrder ?? [], ...records.keys()].map((url) => canonicalSignalingUrl(url)).filter((url) => Boolean(url)))];
  for (const relay of askOrder) {
    const registryUrl = new URL(relay);
    if (registryUrl.protocol !== "wss:" && registryUrl.protocol !== "ws:") continue;
    if (TUNNEL_NODE_ID_RE.test(registryUrl.pathname)) continue;
    registryUrl.protocol = registryUrl.protocol === "wss:" ? "https:" : "http:";
    registryUrl.pathname = "/api/v1/relays";
    registryUrl.search = "";
    registryUrl.hash = "";
    try {
      const response = await Promise.race([
        (options.fetchImpl ?? globalThis.fetch)(registryUrl.toString(), { headers: { Accept: "application/json" } }),
        new Promise((resolve) => {
          setTimeout(() => resolve(null), timeoutMs);
        })
      ]);
      if (!response?.ok) continue;
      const body = await response.json();
      for (const record of Array.isArray(body?.relays) ? body.relays : []) {
        const normalized = canonicalSignalingUrl(typeof record === "string" ? record : String(record?.url || ""));
        if (!normalized) continue;
        const next = typeof record === "string" ? {} : record;
        const known = records.get(normalized);
        records.set(normalized, known ? { ...known, ...next, node_id: next.node_id || known.node_id } : next);
      }
      break;
    } catch {
    }
  }
  return Promise.all(Array.from(records, async ([url, record]) => {
    const pathId = TUNNEL_NODE_ID_RE.exec(new URL(url).pathname)?.[1] ?? null;
    const nodeId = NODE_ID_RE2.test(String(record.node_id ?? "")) ? String(record.node_id) : null;
    const ranking = await relayRankingId(url, nodeId);
    const id = Array.from(ranking, (byte) => byte.toString(16).padStart(2, "0")).join("");
    const reach = Array.isArray(record.reach) ? record.reach : [];
    const kind = record.relay_kind === "local" || !record.relay_kind && pathId ? "local" : "cloud";
    return {
      url,
      nodeId: id,
      kind,
      connections: Number(record.connections || 0),
      capacity: Number(record.capacity || 0),
      tunnelOnly: Boolean(pathId) && !reach.some((entry) => entry?.via === "punch")
    };
  }));
}
async function discoverClosestSignalingServers(options) {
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
      previousUrl: options.previousUrl ? canonicalSignalingUrl(options.previousUrl) : null
    });
    const chosen = ordered.slice(0, limit);
    for (const url of ordered) {
      if ((url.startsWith("webrtc-direct://") || url.startsWith("ws://127.0.0.1:")) && !chosen.includes(url)) chosen.push(url);
    }
    return chosen;
  }
  const bootstrap = canonicalSignalingUrl(options.bootstrapServer);
  if (!bootstrap) throw new Error(`Invalid FreeRTC bootstrap URL: ${options.bootstrapServer}`);
  const candidates = /* @__PURE__ */ new Map([[bootstrap, null]]);
  for (const fallback of options.fallbackServers ?? []) {
    const normalized = canonicalSignalingUrl(fallback);
    if (normalized && !candidates.has(normalized)) candidates.set(normalized, null);
  }
  const registryUrl = new URL(bootstrap);
  registryUrl.protocol = registryUrl.protocol === "wss:" ? "https:" : "http:";
  registryUrl.pathname = "/api/v1/relays";
  registryUrl.search = "";
  registryUrl.hash = "";
  const timeoutMs = Math.max(250, options.timeoutMs ?? 4e3);
  try {
    const response = await Promise.race([
      (options.fetchImpl ?? globalThis.fetch)(registryUrl.toString(), {
        headers: { Accept: "application/json" }
      }),
      new Promise((resolve) => {
        setTimeout(() => resolve(null), timeoutMs);
      })
    ]);
    if (response?.ok) {
      const body = await response.json();
      for (const record of Array.isArray(body?.relays) ? body.relays : []) {
        const normalized = canonicalSignalingUrl(typeof record === "string" ? record : String(record?.url || ""));
        if (!normalized || !reachableFromThisPage(normalized)) continue;
        const nodeId = typeof record === "string" ? null : record?.node_id ?? null;
        if (!candidates.has(normalized) || nodeId && !candidates.get(normalized)) candidates.set(normalized, nodeId);
      }
    }
  } catch {
  }
  const ranked = await rankSignalingServersByDistance(
    options.peerId,
    Array.from(candidates, ([url, nodeId]) => ({ url, nodeId }))
  );
  return ranked.slice(0, limit);
}
async function discoverClosestSignalingServer(options) {
  const ranked = await discoverClosestSignalingServers({ ...options, limit: 1 });
  if (ranked.length === 0) throw new Error("No valid FreeRTC relays are available");
  return ranked[0];
}
var memberText = (r) => JSON.stringify(["pp-member", 1, r.peerId, r.incarnation, r.sequence, r.state, r.issuedAt, r.validUntil]);
var capacityText = (peerId, c) => JSON.stringify(["pp-capacity", 1, peerId, c.maxPeers, c.connectedPeers, c.updatedAt]);
var topologyText = (peerId, t) => JSON.stringify(["pp-topology", 1, peerId, t.connectedPeerIds, t.updatedAt]);
var BYTES_MAGIC = [80, 80, 66, 49];
function encodeBytesFrame(meta, bytes) {
  const m = new TextEncoder().encode(JSON.stringify(meta));
  const out = new Uint8Array(8 + m.length + bytes.length);
  out.set(BYTES_MAGIC, 0);
  new DataView(out.buffer).setUint32(4, m.length);
  out.set(m, 8);
  out.set(bytes, 8 + m.length);
  return out;
}
function decodeBytesFrame(frame) {
  if (frame.length < 8 || BYTES_MAGIC.some((b, i) => frame[i] !== b)) return null;
  const n = new DataView(frame.buffer, frame.byteOffset, frame.byteLength).getUint32(4);
  if (8 + n > frame.length) return null;
  try {
    const meta = JSON.parse(new TextDecoder().decode(frame.subarray(8, 8 + n)));
    if (!meta || typeof meta !== "object" || Array.isArray(meta)) return null;
    return { meta, bytes: frame.subarray(8 + n) };
  } catch {
    return null;
  }
}
var PartialMesh = class {
  constructor(config = {}) {
    this.peers = /* @__PURE__ */ new Map();
    this.signalingClient = null;
    this.discoveredPeers = /* @__PURE__ */ new Set();
    this.clientId = null;
    /** This peer's identity (freertc): its peer ID is a hash of its key. Set in init(). */
    this.peerIdentity = null;
    this.selfAliases = /* @__PURE__ */ new Set();
    this.retiredPeerIds = /* @__PURE__ */ new Set();
    // Relay choice (relay-choice.ts): measured joins per relay node ID, and the
    // node ID behind each relay URL this peer was offered.
    this.relayScores = new RelayScoreBook();
    this.relayNodeIds = /* @__PURE__ */ new Map();
    this.relayAttemptStartedAt = 0;
    this.eventHandlers = /* @__PURE__ */ new Map();
    this.connecting = /* @__PURE__ */ new Set();
    this.connectionStartedAtMs = /* @__PURE__ */ new Map();
    this.negotiationPhaseByPeerId = /* @__PURE__ */ new Map();
    /** First local observation of FreeRTC negotiations not tracked by PartialMesh. */
    this.orphanRtcFirstSeenAtMs = /* @__PURE__ */ new Map();
    this.peerConnectedAtMs = /* @__PURE__ */ new Map();
    // Every link that opened or closed, with why it closed: the last
    // LINK_LOG_MAX, newest last. See getLinkLog().
    this.linkLog = [];
    this.discoveredAtMs = /* @__PURE__ */ new Map();
    /** Peers present in the relay's latest un-graced discovery snapshot. */
    this.activeSignalingPeers = /* @__PURE__ */ new Set();
    this.meshSignaling = null;
    /** Whether the relay has supplied an authoritative active snapshot yet. */
    this.hasActiveSignalingSnapshot = false;
    this.maintenanceTimer = null;
    this.membershipTimer = null;
    this.underConnectedSinceMs = null;
    this.lastHardResetAtMs = 0;
    this.lastUnderConnectedRecoveryAtMs = 0;
    this.lastDiscoveryRefreshAtMs = 0;
    this.discoveryRefreshWaitMs = DISCOVERY_REFRESH_MIN_MS;
    this.lastSignalingReconnectAtMs = 0;
    this.dialFailureCount = /* @__PURE__ */ new Map();
    this.lastDialFailureAtMs = /* @__PURE__ */ new Map();
    this.dialBackoffUntilMs = /* @__PURE__ */ new Map();
    this.rebalanceCooldownUntilMs = 0;
    this.rebalanceCooldownMs = REBALANCE_COOLDOWN_MS;
    this.rebalanceAttemptAtMs = /* @__PURE__ */ new Map();
    // Links to peers outside our membership when they formed: a bridge to a
    // separate part of the mesh, kept past maxPeers until membership merges.
    this.bridgeGraceUntilMs = /* @__PURE__ */ new Map();
    this.lastBridgeDialAtMs = 0;
    this.bridgeTrimTimer = null;
    this.pendingRebalanceDropByTarget = /* @__PURE__ */ new Map();
    /** Converged global peer membership — populated via in-band membership gossip. */
    this.globalPeers = /* @__PURE__ */ new Set();
    /** Versioned, expiring CECR membership records keyed by subject peer. */
    this.membershipRecordsById = /* @__PURE__ */ new Map();
    this.membershipEquivocationAtById = /* @__PURE__ */ new Map();
    this.membershipIncarnation = Date.now();
    this.membershipSequence = 0;
    /** Relayed per-peer capacity used to give scarce, underfilled peers priority. */
    this.peerCapacityById = /* @__PURE__ */ new Map();
    this.fillBackoffMs = 0;
    this.localRelayTimer = null;
    this.localRelayCheckRunning = false;
    this.fillBackoffUntilMs = 0;
    /** Relayed adjacency snapshots used to reconstruct the known network graph. */
    this.peerTopologyById = /* @__PURE__ */ new Map();
    this.localCapacityUpdatedAtMs = Date.now();
    this.localTopologyUpdatedAtMs = Date.now();
    /** The key each peer's verified record named (the one it signs its capacity and links with). */
    this.memberKeyById = /* @__PURE__ */ new Map();
    // Membership goes to every neighbour often; the same statement is signed once.
    this.lastSigned = /* @__PURE__ */ new Map();
    // Membership is re-broadcast whenever a received one changes the view,
    // and every record carries a fresh timestamp, so two peers could answer
    // each other at wire speed: a probe measured eighty membership frames a
    // second on one link, each chunked because the payload runs past the
    // frame limit, and both watchers spent a core on nothing else. At most
    // one broadcast per interval; a change inside the window is sent when
    // the window closes, so nothing is lost, only coalesced.
    this.membershipBroadcastAtMs = 0;
    this.membershipBroadcastTimer = null;
    // Lease renewals must cross the whole mesh well inside a lease. Riding
    // each peer's own five-second round, one hop per round, they did not: on
    // a ring of forty a renewal took longer to reach the far side than the
    // lease lasted, live peers dropped out of membership there, and each
    // dropout was answered with a bridge dial and a shed link, all day. Each
    // newer record we merge is forwarded to our neighbours as a small update
    // within RENEWAL_FORWARD_MS. A record is forwarded only when it is newer
    // than ours, so each version crosses each link at most once.
    this.renewalForwardIds = /* @__PURE__ */ new Set();
    this.renewalForwardTimer = null;
    const automaticSignalingServer = config.automaticSignalingServer ?? !config.signalingServer;
    const bootstrapServer = String(config.signalingServer || DEFAULT_SIGNALING_SERVERS[0]).trim();
    const configuredSignalingServers = Array.from(new Set((config.signalingServers != null ? [bootstrapServer, ...config.signalingServers] : automaticSignalingServer ? DEFAULT_SIGNALING_SERVERS : [bootstrapServer]).map((url) => String(url || "").trim()).filter(Boolean)));
    const signalingServers = configuredSignalingServers.length > 0 ? configuredSignalingServers : [...DEFAULT_SIGNALING_SERVERS];
    this.role = typeof config.role === "string" && /^[a-z0-9][a-z0-9-]{0,31}$/.test(config.role) ? config.role : null;
    this.dialRoles = Array.isArray(config.dialRoles) ? new Set(config.dialRoles.map(String)) : null;
    this.identityMode = config.identityMode === "required" ? "required" : "transition";
    this.config = {
      minPeers: config.minPeers ?? 2,
      maxPeers: config.maxPeers ?? 10,
      tolerantPeers: config.tolerantPeers ?? Math.max(1, Math.min(2, Math.floor((config.maxPeers ?? 10) * 0.25))),
      signalingServer: bootstrapServer,
      signalingServers,
      automaticSignalingServer,
      relayDirectory: config.relayDirectory ?? import_client3.DEFAULT_DIRECTORY_NAME,
      debug: config.debug === true,
      networkId: config.networkId ?? config.sessionId ?? "peerpigeon",
      sessionId: config.sessionId ?? "default-session",
      autoDiscover: config.autoDiscover ?? true,
      autoConnect: config.autoConnect ?? true,
      // Prefer FreeRTC's richer built-in ICE profile by default.
      iceServers: config.iceServers ?? null,
      // Used by the state-aware stalled-negotiation watchdog. FreeRTC owns the
      // unanswered-offer deadline and browser ICE remains authoritative while
      // it is actively checking candidates.
      connectionTimeoutMs: config.connectionTimeoutMs ?? 4e3,
      maintenanceIntervalMs: config.maintenanceIntervalMs ?? 1e3,
      underConnectedResetMs: config.underConnectedResetMs ?? 0,
      nonInitiatorFallbackDialMs: 0,
      peerStateMaxAgeMs: config.peerStateMaxAgeMs ?? 6e4,
      trickleIce: config.trickleIce ?? true,
      membershipLeaseMs: config.membershipLeaseMs ?? 3e4,
      membershipGossipIntervalMs: config.membershipGossipIntervalMs ?? 5e3,
      membershipTombstoneRetentionMs: config.membershipTombstoneRetentionMs ?? 12e4,
      membershipClockSkewMs: config.membershipClockSkewMs ?? 5e3
    };
    this.validatePeerLimits(this.config.minPeers, this.config.maxPeers, this.config.tolerantPeers);
    if (!Number.isSafeInteger(this.config.membershipLeaseMs) || this.config.membershipLeaseMs < 3e3) {
      throw new RangeError("membershipLeaseMs must be a safe integer of at least 3000");
    }
    if (!Number.isSafeInteger(this.config.membershipGossipIntervalMs) || this.config.membershipGossipIntervalMs < 500 || this.config.membershipGossipIntervalMs > Math.floor(this.config.membershipLeaseMs / 3)) {
      throw new RangeError("membershipGossipIntervalMs must be at least 500 and no more than one third of membershipLeaseMs");
    }
    if (!Number.isSafeInteger(this.config.membershipClockSkewMs) || this.config.membershipClockSkewMs < 0) {
      throw new RangeError("membershipClockSkewMs must be a non-negative safe integer");
    }
    if (!Number.isSafeInteger(this.config.membershipTombstoneRetentionMs) || this.config.membershipTombstoneRetentionMs < this.config.membershipLeaseMs + 2 * this.config.membershipClockSkewMs + this.config.membershipGossipIntervalMs) {
      throw new RangeError("membershipTombstoneRetentionMs must be at least lease + 2*clockSkew + gossipInterval");
    }
    const events = [
      "identity:ready",
      "signaling:connected",
      "signaling:disconnected",
      "signaling:error",
      "signaling:log",
      "peer:connected",
      "peer:disconnected",
      "peer:data",
      "peer:bytes",
      "peer:sidechannel",
      "peer:error",
      "peer:discovered",
      "mesh:ready",
      "mesh:membership",
      "mesh:capacity",
      "mesh:graph"
    ];
    events.forEach((event) => this.eventHandlers.set(event, /* @__PURE__ */ new Set()));
  }
  /** 'transition' or 'required' (PartialMeshConfig.identityMode). */
  getIdentityMode() {
    return this.identityMode;
  }
  /** This peer's identity, to sign as it (the crypto layer binds its keys to the peer ID with it). */
  getPeerIdentity() {
    return this.peerIdentity;
  }
  validatePeerLimits(minPeers, maxPeers, tolerantPeers) {
    if (!Number.isSafeInteger(minPeers) || minPeers < 0) {
      throw new RangeError("minPeers must be a non-negative safe integer");
    }
    if (!Number.isSafeInteger(maxPeers) || maxPeers < 1) {
      throw new RangeError("maxPeers must be a positive safe integer");
    }
    if (minPeers > maxPeers) {
      throw new RangeError("minPeers cannot exceed maxPeers");
    }
    if (!Number.isSafeInteger(tolerantPeers) || tolerantPeers < 0) {
      throw new RangeError("tolerantPeers must be a non-negative safe integer");
    }
  }
  normalizePeerId(peerId) {
    return (peerId ?? "").trim();
  }
  normalizeSignalingUrl(rawUrl) {
    if (String(rawUrl).trim().startsWith("webrtc-direct://")) {
      const direct = canonicalSignalingUrl(rawUrl);
      if (!direct) throw new Error(`Invalid direct relay URL: ${rawUrl}`);
      return direct;
    }
    const url = new URL(rawUrl);
    const hostname = url.hostname.toLowerCase();
    const isLocalDevelopmentHost = hostname === "localhost" || hostname === "::1" || hostname.endsWith(".local") || /^127\./.test(hostname) || /^10\./.test(hostname) || /^192\.168\./.test(hostname) || /^169\.254\./.test(hostname) || /^172\.(1[6-9]|2\d|3[01])\./.test(hostname);
    const isIpAddress = /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname) || hostname.startsWith("[");
    const keepsPlainWs = isLocalDevelopmentHost || isIpAddress;
    if (url.protocol === "https:") url.protocol = "wss:";
    if (url.protocol === "http:") url.protocol = keepsPlainWs ? "ws:" : "wss:";
    if (url.protocol === "ws:" && !keepsPlainWs) url.protocol = "wss:";
    if (url.protocol !== "ws:" && url.protocol !== "wss:") {
      throw new Error(`Unsupported signaling protocol: ${url.protocol}`);
    }
    return url.toString();
  }
  addSelfAlias(peerId) {
    const id = this.normalizePeerId(peerId);
    if (!id) return;
    this.selfAliases.add(id);
    this.discoveredPeers.delete(id);
    this.activeSignalingPeers.delete(id);
    this.globalPeers.delete(id);
    this.membershipRecordsById.delete(id);
    this.membershipEquivocationAtById.delete(id);
  }
  isSelfAlias(peerId) {
    const id = this.normalizePeerId(peerId);
    if (!id) return false;
    return this.selfAliases.has(id);
  }
  /** Real news arrived, so ask again at full speed. */
  noteDiscoveryNews() {
    this.discoveryRefreshWaitMs = DISCOVERY_REFRESH_MIN_MS;
    this.lastDiscoveryRefreshAtMs = 0;
  }
  /**
   * A peer that said it was leaving (its own 'left' membership record, which
   * only a newer 'alive' record from it overrides). Relay lists and gossip
   * can still name it for a while; it is not rediscovered or dialled.
   */
  hasLeft(peerId) {
    return this.membershipRecordsById.get(peerId)?.state === "left";
  }
  /** Drop every trace of a peer that left, so nothing dials it again. */
  forgetDepartedPeer(peerId) {
    this.discoveredPeers.delete(peerId);
    this.discoveredAtMs.delete(peerId);
    this.activeSignalingPeers.delete(peerId);
    if (this.connecting.has(peerId) && !this.peers.get(peerId)?.connected) {
      this.connecting.delete(peerId);
      this.peers.delete(peerId);
      try {
        this.signalingClient?.closeConnection?.(peerId);
      } catch {
      }
    }
  }
  addDiscoveredPeer(peerId) {
    const id = this.normalizePeerId(peerId);
    if (!id || this.isSelfAlias(id) || this.retiredPeerIds.has(id) || this.hasLeft(id)) return;
    if (this.discoveredPeers.has(id)) return;
    this.discoveredPeers.add(id);
    this.discoveredAtMs.set(id, Date.now());
    this.noteDiscoveryNews();
    this.emit("peer:discovered", id);
    this.emit("mesh:graph", this.getGraphSnapshot());
  }
  async loadOrCreateBrowserPeerId(signalingUrls) {
    const identity = await (0, import_client3.createPeerIdentity)();
    const requestedPeerId = identity.peerId;
    let previousPeerId = null;
    let previousIdentity = null;
    let previousPeerSignalUrls = [];
    let retiredPeerIds = [];
    try {
      const storage = globalThis.window?.sessionStorage;
      if (storage) {
        const key = `peerpigeon:previous-peer-id:federated:${this.config.networkId}:${this.config.sessionId}`;
        const retiredKey = `${key}:retired`;
        const storedPeerId = this.normalizePeerId(storage.getItem(key)) || null;
        const navigationEntry = globalThis.window?.performance?.getEntriesByType?.("navigation")?.[0];
        const navigationType = navigationEntry?.type;
        const isSameTabReturn = navigationType === "reload" || navigationType === "back_forward";
        if (storedPeerId && isSameTabReturn) {
          previousPeerId = storedPeerId;
          try {
            const stored = JSON.parse(storage.getItem(`${key}:identity`) || "null");
            if (stored && stored.peerId === storedPeerId && await (0, import_client3.isPeerIdentity)(stored)) previousIdentity = stored;
          } catch {
            previousIdentity = null;
          }
          try {
            const storedSignalUrls = JSON.parse(storage.getItem(`${key}:relays`) || "[]");
            if (Array.isArray(storedSignalUrls)) {
              previousPeerSignalUrls = Array.from(new Set(
                storedSignalUrls.map((url) => canonicalSignalingUrl(String(url || ""))).filter((url) => Boolean(url))
              ));
            }
          } catch {
            previousPeerSignalUrls = [];
          }
          if (previousPeerSignalUrls.length === 0) {
            previousPeerSignalUrls = Array.from(new Set(
              signalingUrls.map((url) => canonicalSignalingUrl(url)).filter((url) => Boolean(url))
            ));
          }
        }
        try {
          const storedRetired = JSON.parse(storage.getItem(retiredKey) || "[]");
          if (Array.isArray(storedRetired)) {
            retiredPeerIds = storedRetired.map((peerId) => this.normalizePeerId(peerId)).filter(Boolean);
          }
        } catch {
          retiredPeerIds = [];
        }
        for (const signalingUrl of signalingUrls) {
          const relayScope = new URL(signalingUrl).origin;
          const legacyKey = `peerpigeon:previous-peer-id:${relayScope}:${this.config.networkId}:${this.config.sessionId}`;
          const legacyPeerId = this.normalizePeerId(storage.getItem(legacyKey));
          if (legacyPeerId) retiredPeerIds.push(legacyPeerId);
          try {
            const legacyRetired = JSON.parse(storage.getItem(`${legacyKey}:retired`) || "[]");
            if (Array.isArray(legacyRetired)) retiredPeerIds.push(...legacyRetired);
          } catch {
          }
        }
        if (previousPeerId) retiredPeerIds.push(previousPeerId);
        retiredPeerIds = Array.from(new Set(retiredPeerIds)).filter((peerId) => peerId !== requestedPeerId).slice(-64);
        storage.setItem(key, requestedPeerId);
        storage.setItem(`${key}:identity`, JSON.stringify(identity));
        storage.setItem(retiredKey, JSON.stringify(retiredPeerIds));
      }
    } catch {
    }
    return { identity, requestedPeerId, previousPeerId, previousIdentity, previousPeerSignalUrls, retiredPeerIds };
  }
  rememberBrowserPeerSignalUrls(signalingUrls) {
    try {
      const storage = globalThis.window?.sessionStorage;
      if (!storage) return;
      const key = `peerpigeon:previous-peer-id:federated:${this.config.networkId}:${this.config.sessionId}:relays`;
      const normalized = Array.from(new Set(
        signalingUrls.map((url) => canonicalSignalingUrl(url)).filter((url) => Boolean(url))
      ));
      storage.setItem(key, JSON.stringify(normalized));
    } catch {
    }
  }
  retirePeerId(peerId) {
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
      try {
        this.signalingClient?.closeConnection?.(id);
      } catch {
      }
    }
    return changed;
  }
  /**
   * Give the mesh a way to carry signaling frames itself. Once set, a peer
   * the mesh can route to is dialed through connected neighbours, a relay
   * snapshot that omits it cannot cancel that dial, and it counts as a dial
   * candidate whether or not this relay ever lists it.
   */
  setMeshSignaling(provider) {
    this.meshSignaling = provider;
  }
  meshCanSignal(peerId) {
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
  receiveMeshSignal(fromPeerId, envelope) {
    const from = this.normalizePeerId(fromPeerId);
    if (!from || !envelope || typeof envelope !== "object") return false;
    if (this.normalizePeerId(String(envelope.from ?? "")) !== from) return false;
    if (this.isSelfAlias(from) || this.retiredPeerIds.has(from)) return false;
    const accepted = this.signalingClient?.injectSignal?.(envelope) === true;
    if (accepted && (envelope.type === "offer" || envelope.type === "answer")) {
      this.emit("signaling:log", { message: `[signal] ${String(envelope.type)} from ${from.slice(0, 12)} arrived over the mesh` });
    }
    return accepted;
  }
  reconcileSignalingPeers(rawPeerIds, rawActivePeerIds) {
    const previousActiveSignalingPeers = new Set(this.activeSignalingPeers);
    const nextPeers = new Set(
      rawPeerIds.map((peerId) => this.normalizePeerId(peerId)).filter((peerId) => peerId && !this.isSelfAlias(peerId) && !this.retiredPeerIds.has(peerId))
    );
    if (Array.isArray(rawActivePeerIds)) {
      const nextActiveSignalingPeers = new Set(
        rawActivePeerIds.map((peerId) => this.normalizePeerId(peerId)).filter((peerId) => nextPeers.has(peerId))
      );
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
    const activeViewChanged = previousActiveSignalingPeers.size !== this.activeSignalingPeers.size || Array.from(this.activeSignalingPeers).some((peerId) => !previousActiveSignalingPeers.has(peerId));
    if (activeViewChanged) {
      this.emit("mesh:membership", Array.from(this.globalPeers));
      this.emit("mesh:graph", this.getGraphSnapshot());
    }
    if (this.activeSignalingPeers.size > 0) {
      const transportInProgress = (peerId) => {
        const entry = this.signalingClient?.client?.mesh?.connections?.get?.(peerId);
        if (!entry) return false;
        const channelState = entry.channel?.readyState;
        if (channelState === "open" || channelState === "connecting") return true;
        const connectionState = entry.connection?.connectionState;
        if (connectionState === "connected" || connectionState === "connecting") return true;
        const signalingState = entry.connection?.signalingState;
        return signalingState === "have-local-offer" || signalingState === "have-remote-offer";
      };
      const inactivePendingPeers = Array.from(this.peers.values()).filter((peer) => !peer.connected && !this.activeSignalingPeers.has(peer.id) && !transportInProgress(peer.id) && !this.meshCanSignal(peer.id) && Array.from(this.activeSignalingPeers).some((peerId) => peerId !== peer.id));
      for (const peer of inactivePendingPeers) {
        this.emit("signaling:log", {
          message: `[webrtc] replacing pending dial to ${peer.id}; peer is absent from the current relay snapshot`
        });
        this.noteDialFailure(peer.id);
        this.removePeer(peer.id);
      }
    }
  }
  handleSignalingPeerLeft(rawPeerId) {
    const peerId = this.normalizePeerId(rawPeerId);
    if (!peerId) return;
    const discoveryChanged = this.discoveredPeers.delete(peerId);
    const activeChanged = this.activeSignalingPeers.delete(peerId);
    this.discoveredAtMs.delete(peerId);
    if (discoveryChanged || activeChanged) {
      this.emit("mesh:graph", this.getGraphSnapshot());
    }
  }
  trackRtcNegotiation(rawPeerId) {
    const peerId = this.normalizePeerId(rawPeerId);
    if (!peerId || this.isSelfAlias(peerId) || this.retiredPeerIds.has(peerId)) {
      if (peerId) {
        try {
          this.signalingClient?.closeConnection?.(peerId);
        } catch {
        }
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
  getConnectedPeerCount() {
    let count = 0;
    for (const peer of this.peers.values()) {
      if (peer.connected) count++;
    }
    return count;
  }
  getPendingPeerCount() {
    const pending = new Set(this.connecting);
    for (const peer of this.peers.values()) {
      if (!peer.connected) {
        pending.add(peer.id);
      }
    }
    return pending.size;
  }
  noteLocalCapacityChanged() {
    const updatedAt = Date.now();
    this.localCapacityUpdatedAtMs = Math.max(updatedAt, this.localCapacityUpdatedAtMs + 1);
    this.localTopologyUpdatedAtMs = Math.max(updatedAt, this.localTopologyUpdatedAtMs + 1);
    this.emit("mesh:capacity", this.getPeerCapacities());
    this.emit("mesh:graph", this.getGraphSnapshot());
  }
  freshPeerCapacity(peerId) {
    const state = this.peerCapacityById.get(peerId);
    if (!state || Date.now() - state.updatedAt > this.config.peerStateMaxAgeMs) return null;
    return state;
  }
  /**
   * Known underfilled peers sort first, with lower-capacity peers ahead of
   * high-capacity peers. Unknown peers remain eligible; known-full peers sort last.
   */
  compareCapacityPriority(a, b) {
    const capacityA = this.freshPeerCapacity(a);
    const capacityB = this.freshPeerCapacity(b);
    const bucket = (capacity) => {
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
  compareDialCandidates(a, b) {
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
  localBridgeConnectedPeerIds() {
    const graph = this.getGraphSnapshot();
    const self = this.normalizePeerId(graph.localPeerId);
    const bridgePeerIds = /* @__PURE__ */ new Set();
    if (!self) return bridgePeerIds;
    const adjacency = /* @__PURE__ */ new Map();
    for (const node of graph.nodes) adjacency.set(node.peerId, /* @__PURE__ */ new Set());
    for (const edge of graph.edges) {
      adjacency.get(edge.source)?.add(edge.target);
      adjacency.get(edge.target)?.add(edge.source);
    }
    const reachable = (excludedNeighbor) => {
      const visited = /* @__PURE__ */ new Set([self]);
      const queue = [self];
      for (let index = 0; index < queue.length; index += 1) {
        const current = queue[index];
        for (const next of adjacency.get(current) ?? []) {
          if (excludedNeighbor && (current === self && next === excludedNeighbor || current === excludedNeighbor && next === self)) continue;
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
  startLocalRelayReturn() {
    if (!this.config.automaticSignalingServer || this.config.relayDirectory === false || !directRelaySupported()) return;
    if (typeof globalThis.RTCPeerConnection !== "function") return;
    if (this.localRelayTimer) clearInterval(this.localRelayTimer);
    this.localRelayTimer = setInterval(() => {
      void this.returnToLocalRelay();
    }, LOCAL_RELAY_CHECK_MS);
    this.localRelayTimer.unref?.();
  }
  async returnToLocalRelay() {
    const adapter = this.signalingClient;
    if (!adapter || this.localRelayCheckRunning) return;
    const current = adapter.currentSignalUrl;
    if ((0, import_client3.isDirectRelayUrl)(String(current).split("?")[0])) return;
    this.localRelayCheckRunning = true;
    try {
      const records = await (0, import_client3.lookupDirectRelays)({
        name: this.config.relayDirectory || import_client3.DEFAULT_DIRECTORY_NAME,
        network: this.config.networkId,
        room: this.config.sessionId
      });
      for (const record of records.slice(0, 2)) {
        const url = canonicalSignalingUrl((0, import_client3.directoryRecordUrl)(record));
        if (url) noteRelayName(url, record);
        if (!url) continue;
        try {
          const { pc } = await (0, import_client3.directRelayChannel)(url, { timeoutMs: 5e3 });
          try {
            pc.close();
          } catch {
          }
        } catch {
          continue;
        }
        if (record.node_id) this.relayNodeIds.set(url, record.node_id);
        adapter.switchSignalUrl(url, "local relay is reachable");
        return;
      }
    } catch {
    } finally {
      this.localRelayCheckRunning = false;
    }
  }
  trimExcessPeers() {
    const connectedPeers = this.getConnectedPeers();
    const overflow = connectedPeers.length - this.config.maxPeers;
    if (overflow <= 0) return;
    const now3 = Date.now();
    for (const [peerId, until] of this.bridgeGraceUntilMs) {
      if (until <= now3 || !connectedPeers.includes(peerId)) this.bridgeGraceUntilMs.delete(peerId);
    }
    if (this.bridgeGraceUntilMs.size > 0 && overflow <= this.config.tolerantPeers) {
      if (!this.bridgeTrimTimer) {
        const wait = Math.max(...this.bridgeGraceUntilMs.values()) - now3 + 50;
        this.bridgeTrimTimer = setTimeout(() => {
          this.bridgeTrimTimer = null;
          this.trimExcessPeers();
        }, wait);
      }
      return;
    }
    this.rebalanceCooldownUntilMs = Math.max(this.rebalanceCooldownUntilMs, Date.now() + 2e3);
    const protectedPeerIds = this.cecrProtectedConnectedPeerIds();
    const coordinatePeerIds = this.cecrCoordinateNeighbors();
    const bridgePeerIds = this.localBridgeConnectedPeerIds();
    const dropOrder = connectedPeers.map((peerId) => ({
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
        return now3 - (this.peerConnectedAtMs.get(peerId) ?? 0) < NEEDY_UNREPORTED_MS;
      })()
    })).sort((a, b) => {
      if (a.needy !== b.needy) return a.needy ? 1 : -1;
      if (a.coordinate !== b.coordinate) return a.coordinate ? 1 : -1;
      if (a.graphBridge !== b.graphBridge) return a.graphBridge ? 1 : -1;
      if (a.cecrProtected !== b.cecrProtected) return a.cecrProtected ? 1 : -1;
      if (a.spare !== b.spare) return b.spare - a.spare;
      if (a.connectedAt !== b.connectedAt) return a.connectedAt - b.connectedAt;
      return a.peerId.localeCompare(b.peerId);
    });
    for (let i = 0; i < overflow; i++) {
      const target = dropOrder[i];
      if (!target) break;
      this.noteIntentionalShed(target.peerId);
      this.disconnectFromPeer(target.peerId, "capacity_shed");
    }
  }
  getOldestPendingAgeMs() {
    const now3 = Date.now();
    let oldest = 0;
    for (const peerId of this.connecting) {
      const startedAt = this.connectionStartedAtMs.get(peerId) ?? now3;
      const age = Math.max(0, now3 - startedAt);
      if (age > oldest) oldest = age;
    }
    for (const peer of this.peers.values()) {
      if (peer.connected) continue;
      const startedAt = this.connectionStartedAtMs.get(peer.id) ?? now3;
      const age = Math.max(0, now3 - startedAt);
      if (age > oldest) oldest = age;
    }
    return oldest;
  }
  isHexId(value) {
    return /^[0-9a-f]+$/i.test(value);
  }
  fastIdHash(value) {
    let hash = 2166136261;
    for (let i = 0; i < value.length; i++) {
      hash ^= value.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }
  peerDistance(a, b) {
    const left = this.normalizePeerId(a).toLowerCase();
    const right = this.normalizePeerId(b).toLowerCase();
    if (left && right && this.isHexId(left) && this.isHexId(right)) {
      try {
        return BigInt(`0x${left}`) ^ BigInt(`0x${right}`);
      } catch {
      }
    }
    const leftHash = this.fastIdHash(left);
    const rightHash = this.fastIdHash(right);
    return BigInt((leftHash ^ rightHash) >>> 0);
  }
  cecrNumericPeerId(peerId) {
    const hex2 = this.normalizePeerId(peerId).replace(/-/g, "").toLowerCase();
    if (hex2.length !== 64 || !this.isHexId(hex2)) return null;
    try {
      return BigInt(`0x${hex2}`);
    } catch {
      return null;
    }
  }
  cecrBucketRank(distance) {
    return distance === 0n ? -1 : distance.toString(2).length - 1;
  }
  cecrCoordinateNeighbors() {
    const selfId = this.normalizePeerId(this.clientId);
    const relayListed = this.hasActiveSignalingSnapshot ? Array.from(this.activeSignalingPeers).filter((peerId) => this.discoveredPeers.has(peerId)) : [];
    const liveIds = Array.from(/* @__PURE__ */ new Set([selfId, ...this.globalPeers, ...relayListed])).filter((peerId) => peerId && !this.retiredPeerIds.has(peerId) && (peerId === selfId || !this.isSelfAlias(peerId)));
    const numeric = liveIds.map((peerId) => ({ peerId, value: this.cecrNumericPeerId(peerId) })).filter((peer) => peer.value != null).sort((left, right) => left.value < right.value ? -1 : left.value > right.value ? 1 : left.peerId.localeCompare(right.peerId));
    const selfIndex = numeric.findIndex((peer) => peer.peerId === selfId);
    const required = /* @__PURE__ */ new Set();
    if (selfIndex < 0 || numeric.length < 2) return required;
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
  missingCoordinateNeighbour() {
    const connected = new Set(this.getConnectedPeers());
    for (const peerId of this.cecrCoordinateNeighbors()) {
      if (!connected.has(peerId)) return true;
    }
    return false;
  }
  cecrOverlayDialPriority(peerId) {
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
  cecrProtectedConnectedPeerIds() {
    const protectedIds = this.cecrCoordinateNeighbors();
    const self = this.cecrNumericPeerId(this.clientId ?? "");
    if (self == null) return protectedIds;
    if (this.config.maxPeers <= protectedIds.size) return protectedIds;
    const representativeByBucket = /* @__PURE__ */ new Map();
    for (const peerId of this.getConnectedPeers().slice().sort()) {
      const peer = this.cecrNumericPeerId(peerId);
      if (peer == null) continue;
      const rank = this.cecrBucketRank(self ^ peer);
      if (!representativeByBucket.has(rank)) representativeByBucket.set(rank, peerId);
    }
    for (const peerId of representativeByBucket.values()) protectedIds.add(peerId);
    return protectedIds;
  }
  maybeRebalanceForCloserPeer(candidates) {
    const selfId = this.normalizePeerId(this.clientId);
    if (!selfId || this.config.tolerantPeers <= 0) return false;
    const now3 = Date.now();
    if (now3 < this.rebalanceCooldownUntilMs) {
      return false;
    }
    const connectedPeers = this.getConnectedPeers();
    if (connectedPeers.length < this.config.maxPeers || connectedPeers.length === 0 || candidates.length === 0) {
      return false;
    }
    if (connectedPeers.length <= this.config.minPeers) {
      return false;
    }
    const reservedDropPeerIds = new Set(this.pendingRebalanceDropByTarget.values());
    const cecrProtectedPeerIds = this.cecrProtectedConnectedPeerIds();
    const connectedByDistance = connectedPeers.filter((peerId) => !reservedDropPeerIds.has(peerId)).map((peerId) => ({
      peerId,
      distance: this.peerDistance(selfId, peerId),
      connectedAt: this.peerConnectedAtMs.get(peerId) ?? 0,
      cecrProtected: cecrProtectedPeerIds.has(peerId)
    })).sort((a, b) => {
      if (a.cecrProtected !== b.cecrProtected) return a.cecrProtected ? -1 : 1;
      return a.distance < b.distance ? -1 : a.distance > b.distance ? 1 : a.peerId.localeCompare(b.peerId);
    });
    const candidateByDistance = candidates.map((peerId) => ({
      peerId,
      distance: this.peerDistance(selfId, peerId),
      discoveredAt: this.discoveredAtMs.get(peerId) ?? 0,
      lastAttemptAt: this.rebalanceAttemptAtMs.get(peerId) ?? 0
    })).sort((a, b) => {
      const cecrOrder = this.cecrOverlayDialPriority(a.peerId) - this.cecrOverlayDialPriority(b.peerId);
      if (cecrOrder !== 0) return cecrOrder;
      const capacityOrder = this.compareCapacityPriority(a.peerId, b.peerId);
      if (capacityOrder !== 0) return capacityOrder;
      return a.distance < b.distance ? -1 : a.distance > b.distance ? 1 : a.peerId.localeCompare(b.peerId);
    });
    const farthestConnected = connectedByDistance[connectedByDistance.length - 1];
    const closestCandidate = candidateByDistance.find((candidate) => {
      const discoveredAgeMs = now3 - candidate.discoveredAt;
      const sinceAttemptMs = now3 - candidate.lastAttemptAt;
      return discoveredAgeMs >= 1e3 && sinceAttemptMs >= 5e3;
    });
    if (!closestCandidate || !farthestConnected) {
      return false;
    }
    if (farthestConnected.cecrProtected) {
      return false;
    }
    const connectedAgeMs = now3 - (farthestConnected.connectedAt || 0);
    if (connectedAgeMs < REBALANCE_EDGE_MIN_AGE_MS) {
      return false;
    }
    const candidatePriority = this.cecrOverlayDialPriority(closestCandidate.peerId);
    const repairsCecrOverlay = candidatePriority === 0 || candidatePriority === 1 && this.config.maxPeers > this.cecrCoordinateNeighbors().size;
    const materiallyCloser = repairsCecrOverlay || closestCandidate.distance * 2n < farthestConnected.distance;
    if (!materiallyCloser) {
      return false;
    }
    const otherDiscoveredPeers = Array.from(this.discoveredPeers).filter((p) => {
      const id = this.normalizePeerId(p);
      return id && id !== selfId && id !== farthestConnected.peerId && id !== closestCandidate.peerId;
    }).length;
    if (otherDiscoveredPeers < 1) {
      return false;
    }
    this.rebalanceCooldownUntilMs = now3 + this.rebalanceCooldownMs;
    this.rebalanceCooldownMs = Math.min(REBALANCE_COOLDOWN_MAX_MS, this.rebalanceCooldownMs * 2);
    this.rebalanceAttemptAtMs.set(closestCandidate.peerId, now3);
    this.rebalanceAttemptAtMs.set(farthestConnected.peerId, now3);
    this.pendingRebalanceDropByTarget.set(closestCandidate.peerId, farthestConnected.peerId);
    this.emit("signaling:log", {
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
  async init() {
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
      retiredPeerIds
    } = await this.loadOrCreateBrowserPeerId(signalingCandidates);
    this.peerIdentity = identity;
    this.clientId = requestedPeerId;
    this.addSelfAlias(requestedPeerId);
    this.emit("identity:ready", { clientId: requestedPeerId });
    const relayNodeIds = /* @__PURE__ */ new Map();
    const signalingUrls = this.config.automaticSignalingServer ? await discoverClosestSignalingServers({
      bootstrapServer: this.config.signalingServer,
      peerId: requestedPeerId,
      fallbackServers: signalingCandidates,
      limit: DEFAULT_CLOSE_SIGNALING_RELAY_COUNT,
      network: this.config.networkId,
      room: this.config.sessionId,
      measurements: (nodeId) => this.relayScores.measurement(nodeId),
      previousUrl: previousPeerSignalUrls[0] ?? null,
      onRelays: (relays) => {
        for (const relay of relays) relayNodeIds.set(relay.url, relay.nodeId);
      },
      directory: this.config.relayDirectory
    }) : [this.normalizeSignalingUrl(this.config.signalingServer)];
    this.relayNodeIds = relayNodeIds;
    this.rememberBrowserPeerSignalUrls(signalingUrls.slice(0, 1));
    this.emit("signaling:log", {
      message: `[signal] close federated relays ${signalingUrls.join(" -> ")}`
    });
    for (const peerId of retiredPeerIds) {
      this.retiredPeerIds.add(peerId);
      this.addSelfAlias(peerId);
    }
    this.signalingClient = new freertc_client_adapter_default(signalingUrls, {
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
        canRoute: (peerId) => this.meshCanSignal(peerId),
        send: (envelope) => {
          try {
            return this.meshSignaling?.send(envelope) === true;
          } catch {
            return false;
          }
        }
      }
    });
    this.startLocalRelayReturn();
    this.relayAttemptStartedAt = Date.now();
    this.signalingClient.on("relay:failed", (data) => {
      const nodeId = this.relayNodeIds.get(String(data?.signalUrl || ""));
      if (nodeId) this.relayScores.recordJoin(nodeId, { ok: false });
      this.relayAttemptStartedAt = Date.now();
    });
    this.signalingClient.on("connected", (data) => {
      const joinedNodeId = this.relayNodeIds.get(String(data?.signalUrl || signalingUrls[0] || ""));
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
      this.emit("signaling:connected", {
        clientId: this.clientId,
        rawClientId,
        signalingServer: data?.signalUrl || signalingUrls[0]
      });
      if (this.config.autoDiscover) {
        this.signalingClient.joinSession(this.config.sessionId);
      }
      if (this.config.autoConnect) {
        this.startMaintenanceLoop();
      }
    });
    this.signalingClient.on("disconnected", () => {
      this.emit("signaling:disconnected");
    });
    this.signalingClient.on("sidechannel", (data) => {
      this.emit("peer:sidechannel", data);
    });
    this.signalingClient.on("lifecycle:resume", (data) => {
      this.recoverMeshAfterInactivity(String(data?.reason || "resume"));
    });
    this.signalingClient.on("joined", (data) => {
      data.clients.forEach((rawPeerId) => {
        const peerId = this.normalizePeerId(rawPeerId);
        this.addDiscoveredPeer(peerId);
      });
      if (this.config.autoConnect) {
        this.maintainPeerConnections();
      }
    });
    this.signalingClient.on("peer-joined", (data) => {
      const peerId = this.normalizePeerId(data.peerId);
      if (peerId) {
        this.addDiscoveredPeer(peerId);
        if (this.config.autoConnect) {
          this.maintainPeerConnections();
        }
      }
    });
    this.signalingClient.on("peer-left", (data) => {
      this.handleSignalingPeerLeft(data.peerId);
    });
    this.signalingClient.on("peers-updated", (data) => {
      this.reconcileSignalingPeers(
        Array.isArray(data?.peers) ? data.peers : [],
        Array.isArray(data?.activePeers) ? data.activePeers : void 0
      );
      if (this.config.autoConnect) {
        this.maintainPeerConnections();
      }
    });
    this.signalingClient.on("rtc:connecting", (data) => {
      this.trackRtcNegotiation(data?.peerId);
    });
    this.signalingClient.on("rtc:connected", (data) => {
      const peerId = this.normalizePeerId(data.peerId);
      if (!peerId || this.isSelfAlias(peerId) || this.retiredPeerIds.has(peerId)) {
        try {
          this.signalingClient?.closeConnection?.(peerId);
        } catch {
        }
        return;
      }
      this.orphanRtcFirstSeenAtMs.delete(peerId);
      let peerConnection = this.peers.get(peerId);
      if (!peerConnection) {
        peerConnection = { id: peerId, connected: false, initiator: false };
        this.peers.set(peerId, peerConnection);
      }
      if (peerConnection.connected) return;
      this.connectionStartedAtMs.delete(peerId);
      this.negotiationPhaseByPeerId.delete(peerId);
      peerConnection.connected = true;
      this.peerConnectedAtMs.set(peerId, Date.now());
      this.connecting.delete(peerId);
      if (!this.globalPeers.has(peerId)) {
        this.bridgeGraceUntilMs.set(peerId, Date.now() + BRIDGE_GRACE_MS);
      }
      this.noteLocalCapacityChanged();
      this.noteLink(peerId, "up", "local", "connected");
      this.emit("peer:connected", peerId);
      const rebalanceDropPeerId = this.pendingRebalanceDropByTarget.get(peerId);
      if (rebalanceDropPeerId) {
        this.pendingRebalanceDropByTarget.delete(peerId);
        if (rebalanceDropPeerId !== peerId && this.peers.get(rebalanceDropPeerId)?.connected) {
          if (this.getConnectedPeerCount() > this.config.maxPeers) {
            this.disconnectFromPeer(rebalanceDropPeerId, "capacity_shed");
          }
        }
      }
      this.trimExcessPeers();
      if (this.config.autoConnect) {
        this.maintainPeerConnections();
      }
      if (this.getConnectedPeers().length >= this.config.minPeers) {
        this.emit("mesh:ready");
      }
      this.broadcastMembership();
    });
    this.signalingClient.on("rtc:disconnected", (data) => {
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
      const peerConnection = this.peers.get(peerId);
      if (peerConnection) {
        this.connectionStartedAtMs.delete(peerId);
        this.negotiationPhaseByPeerId.delete(peerId);
        const wasConnected = peerConnection.connected;
        const connectedAt = this.peerConnectedAtMs.get(peerId) ?? 0;
        this.peers.delete(peerId);
        this.peerConnectedAtMs.delete(peerId);
        this.connecting.delete(peerId);
        if (data.reason === "capacity_shed" && peerConnection.initiator && connectedAt > 0 && Date.now() - connectedAt < FILL_REFUSED_WINDOW_MS) {
          this.fillBackoffMs = Math.min(FILL_BACKOFF_MAX_MS, Math.max(FILL_BACKOFF_MIN_MS, this.fillBackoffMs * 2));
          this.fillBackoffUntilMs = Date.now() + this.fillBackoffMs;
        }
        if (wasConnected) {
          this.noteLink(peerId, "down", "remote", data.reason || "unknown");
          this.noteTransportDisconnect(peerId, connectedAt, data.reason);
          this.noteLocalCapacityChanged();
          this.emit("peer:disconnected", peerId);
          this.broadcastMembership();
        }
        if (this.config.autoConnect) {
          this.maintainPeerConnections();
        }
      }
    });
    this.signalingClient.on("rtc:negotiation-failed", (data) => {
      const peerId = this.normalizePeerId(data?.peerId);
      if (!peerId || this.isSelfAlias(peerId)) return;
      this.noteDialFailure(peerId);
      this.activeSignalingPeers.delete(peerId);
    });
    this.signalingClient.on("peer:gone", (data) => {
      const peerId = this.normalizePeerId(data?.peerId);
      if (!peerId || this.isSelfAlias(peerId) || this.peers.get(peerId)?.connected) return;
      this.activeSignalingPeers.delete(peerId);
      this.discoveredPeers.delete(peerId);
      this.connecting.delete(peerId);
      if (this.peers.has(peerId)) this.peers.delete(peerId);
      this.dialBackoffUntilMs.set(peerId, Date.now() + PEER_GONE_BACKOFF_MS);
      this.emit("signaling:log", { message: `[signal] ${peerId.slice(0, 12)} is on no relay: no longer dialling it` });
    });
    this.signalingClient.on("rtc:data", (data) => {
      if (data.data instanceof Uint8Array) {
        const decoded = decodeBytesFrame(data.data);
        if (decoded) this.emit("peer:bytes", { peerId: data.peerId, meta: decoded.meta, bytes: decoded.bytes });
        return;
      }
      const msg = this.tryParseMembership(data.data);
      if (msg) {
        this.mergeMembership(msg.peers, msg.retiredPeers, msg.capacities, msg.topology, data.peerId, msg.records);
      } else {
        this.emit("peer:data", data);
      }
    });
    this.signalingClient.on("error", (error) => {
      this.emit("signaling:error", error);
    });
    this.signalingClient.on("signaling:log", (data) => {
      this.emit("signaling:log", data);
    });
    this.signalingClient.connect();
  }
  startMaintenanceLoop() {
    if (this.maintenanceTimer) return;
    if (!this.config.maintenanceIntervalMs || this.config.maintenanceIntervalMs <= 0) return;
    this.maintenanceTimer = setInterval(() => {
      try {
        this.maybeRefreshDiscovery();
        this.recoverStaleConnectedPeers("maintenance");
        this.maybeRecoverStalledNegotiations();
        this.maintainPeerConnections();
        this.maybeHardResetUnderConnected();
      } catch {
      }
    }, this.config.maintenanceIntervalMs);
  }
  startMembershipLoop() {
    if (this.membershipTimer) return;
    this.membershipTimer = setInterval(() => {
      try {
        this.renewLocalMembership(true);
        this.pruneMembershipRecords();
        this.broadcastMembership();
      } catch {
      }
    }, this.config.membershipGossipIntervalMs);
  }
  maybeRefreshDiscovery() {
    if (!this.config.autoDiscover) return;
    const connected = this.getConnectedPeers().length;
    const pending = this.getPendingPeerCount();
    const now3 = Date.now();
    const underConnected = connected < this.config.minPeers;
    const hasFewCandidates = this.discoveredPeers.size < this.config.minPeers;
    const saturatedWithoutSpareCandidates = connected >= this.config.maxPeers && this.discoveredPeers.size <= connected;
    const negotiationNeedsFreshSnapshot = pending > 0;
    if (!underConnected && !hasFewCandidates && !saturatedWithoutSpareCandidates && !negotiationNeedsFreshSnapshot) return;
    if (now3 - this.lastDiscoveryRefreshAtMs < this.discoveryRefreshWaitMs) return;
    this.lastDiscoveryRefreshAtMs = now3;
    this.discoveryRefreshWaitMs = Math.min(this.discoveryRefreshWaitMs * 2, DISCOVERY_REFRESH_MAX_MS);
    try {
      this.signalingClient?.joinSession(this.config.sessionId);
    } catch {
    }
  }
  /**
   * Revalidate transports after browser suspension, network changes, or focus
   * restoration. Browsers do not always deliver every lifecycle event, so the
   * maintenance loop also calls the same stale-channel check.
   */
  recoverAfterInactivity(reason = "resume") {
    let adapterTriggeredMeshRecovery = false;
    try {
      adapterTriggeredMeshRecovery = this.signalingClient?.recoverAfterInactivity?.(reason) === true;
    } catch {
    }
    if (!adapterTriggeredMeshRecovery) {
      this.recoverMeshAfterInactivity(reason);
    }
  }
  recoverMeshAfterInactivity(reason) {
    const now3 = Date.now();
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
      this.emit("signaling:log", {
        message: `[webrtc] ${reason} recovery: revalidating transports immediately`
      });
      this.recoverOrphanedRtcNegotiations(now3);
      this.maybeRecoverStalledNegotiations();
      this.maintainPeerConnections();
    } catch {
    }
  }
  recoverStaleConnectedPeers(_reason) {
  }
  /**
   * FreeRTC can retain a half-open connection that never became a PartialMesh
   * peer. Without local peer/pending state, the normal negotiation watchdog
   * cannot see it, while connectToPeerInternal treats it as active forever.
   */
  recoverOrphanedRtcNegotiations(now3 = Date.now()) {
    const connections = this.signalingClient?.client?.mesh?.connections;
    if (!connections || typeof connections.entries !== "function") return;
    for (const [rawPeerId, entry] of Array.from(connections.entries())) {
      const peerId = this.normalizePeerId(rawPeerId);
      if (!peerId) continue;
      if (this.peers.has(peerId) || this.connecting.has(peerId)) {
        this.orphanRtcFirstSeenAtMs.delete(peerId);
        continue;
      }
      const connectionState = String(entry?.connection?.connectionState ?? entry?.state ?? "").toLowerCase();
      const channelState = String(entry?.channel?.readyState ?? "").toLowerCase();
      if (channelState === "open") {
        this.orphanRtcFirstSeenAtMs.delete(peerId);
        continue;
      }
      const lastSeen = Number(entry?.lastSeen);
      const initialObservation = Number.isFinite(lastSeen) && lastSeen > 0 ? Math.min(now3, lastSeen) : now3;
      const firstSeenAt = this.orphanRtcFirstSeenAtMs.get(peerId) ?? initialObservation;
      this.orphanRtcFirstSeenAtMs.set(peerId, firstSeenAt);
      const orphanAgeMs = Math.max(0, now3 - firstSeenAt);
      const terminalTransport = connectionState === "failed" || connectionState === "closed" || String(entry?.state ?? "").toLowerCase() === "dead";
      const staleAfterMs = terminalTransport ? 0 : Math.max(6e3, this.config.connectionTimeoutMs);
      if (orphanAgeMs < staleAfterMs) continue;
      this.orphanRtcFirstSeenAtMs.delete(peerId);
      this.noteDialFailure(peerId);
      this.emit("peer:error", {
        peerId,
        error: new Error(`Untracked negotiation stalled (${connectionState || "unknown"}/${channelState || "closed"}) with ${String(peerId).slice(0, 12)}`)
      });
      this.emit("signaling:log", {
        message: `[webrtc] purging stale untracked negotiation to ${peerId}; retrying`
      });
      try {
        this.signalingClient?.closeConnection?.(peerId);
      } catch {
        try {
          connections.delete?.(peerId);
        } catch {
        }
      }
    }
    for (const peerId of Array.from(this.orphanRtcFirstSeenAtMs.keys())) {
      if (!connections.has?.(peerId)) this.orphanRtcFirstSeenAtMs.delete(peerId);
    }
  }
  maybeRecoverStalledNegotiations() {
    const now3 = Date.now();
    const connectedCount = this.getConnectedPeerCount();
    const isolated = connectedCount === 0 && this.dialCandidatePeerIds(true).length > 0;
    const ownerTimeoutMs = Math.max(NEGOTIATION_DEAD_TRANSPORT_DEADLINE_MS, this.config.connectionTimeoutMs);
    const activeIceTimeoutMs = Math.max(NEGOTIATION_ACTIVE_ICE_DEADLINE_MS, this.config.connectionTimeoutMs);
    const offerTimeoutMs = Math.max(NEGOTIATION_OFFER_DEADLINE_MS, this.config.connectionTimeoutMs);
    for (const peer of this.peers.values()) {
      if (peer.connected) {
        this.negotiationPhaseByPeerId.delete(peer.id);
        continue;
      }
      const rtcEntry = this.signalingClient?.client?.mesh?.connections?.get?.(peer.id);
      if (rtcEntry?.channel?.readyState === "open") {
        this.negotiationPhaseByPeerId.delete(peer.id);
        continue;
      }
      const pc = rtcEntry?.connection;
      const signalingState = pc?.signalingState ?? "unknown";
      const connectionState = pc?.connectionState ?? rtcEntry?.state ?? "unknown";
      const dataState = rtcEntry?.channel?.readyState ?? "closed";
      const stalledOffer = signalingState === "have-local-offer" && dataState !== "open";
      const deadTransport = connectionState === "failed" || connectionState === "closed" || rtcEntry?.state === "dead";
      const noRtcProgress = !rtcEntry && this.connecting.has(peer.id);
      const connectedWithoutChannel = signalingState === "stable" && dataState !== "open" && connectionState === "connected";
      const activeIce = signalingState === "stable" && dataState !== "open" && (connectionState === "new" || connectionState === "connecting");
      const repeatedlyFailing = (this.dialFailureCount.get(peer.id) ?? 0) >= 2;
      const timeoutMs = activeIce || connectedWithoutChannel ? activeIceTimeoutMs : deadTransport ? ownerTimeoutMs : offerTimeoutMs;
      const phase = deadTransport ? "dead" : connectedWithoutChannel ? "sctp" : activeIce ? "ice" : stalledOffer ? "offer" : noRtcProgress ? "pending" : "idle";
      const startedAt = this.connectionStartedAtMs.get(peer.id) ?? now3;
      const tracked = this.negotiationPhaseByPeerId.get(peer.id);
      const firstSeenAt = tracked?.firstSeenAt ?? startedAt;
      if (!tracked || tracked.phase !== phase) {
        this.negotiationPhaseByPeerId.set(peer.id, { phase, firstSeenAt });
        if (tracked) this.connectionStartedAtMs.set(peer.id, now3);
      }
      const ageMs = Math.max(0, now3 - (this.connectionStartedAtMs.get(peer.id) ?? now3));
      const totalAgeMs = Math.max(0, now3 - firstSeenAt);
      if (ageMs < timeoutMs && totalAgeMs < NEGOTIATION_TOTAL_BUDGET_MS) continue;
      if (!stalledOffer && !deadTransport && !noRtcProgress && !connectedWithoutChannel && !activeIce) {
        continue;
      }
      this.negotiationPhaseByPeerId.delete(peer.id);
      this.noteDialFailure(peer.id);
      this.emit("peer:error", {
        peerId: peer.id,
        error: new Error(`Negotiation stalled (signaling=${signalingState} connection=${connectionState} dataChannel=${dataState}) with ${peer.id.slice(0, 12)}`)
      });
      this.removePeer(peer.id);
      if (isolated) {
        if (connectedWithoutChannel || activeIce || repeatedlyFailing) this.maybeHardResetUnderConnected();
      }
      return;
    }
  }
  maybeHardResetUnderConnected() {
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
    const isolatedThresholdMs = Math.max(3500, Math.min(thresholdMs, 8e3));
    const hasStalePending = pending > 0 && oldestPendingAge >= isolatedThresholdMs;
    const hasRepeatedFailures = candidatePeerIds.some((peerId) => (this.dialFailureCount.get(peerId) ?? 0) >= 3);
    const now3 = Date.now();
    if (!underConnected && !isolated) {
      this.underConnectedSinceMs = null;
      return;
    }
    if (isolated && (hasStalePending || hasRepeatedFailures)) {
      if (now3 - this.lastUnderConnectedRecoveryAtMs < isolatedThresholdMs) {
        return;
      }
      this.lastUnderConnectedRecoveryAtMs = now3;
      this.emit("signaling:log", {
        message: "[webrtc] isolated recovery: preserving FreeRTC negotiation and refreshing discovery"
      });
      this.signalingClient?.nudgeSignaling?.();
      try {
        this.signalingClient?.joinSession?.(this.config.sessionId);
      } catch {
      }
      this.maintainPeerConnections();
      return;
    }
    if (pending > 0) {
      if (oldestPendingAge < thresholdMs) {
        this.underConnectedSinceMs = null;
        return;
      }
    }
    if (this.underConnectedSinceMs == null) {
      this.underConnectedSinceMs = now3;
      return;
    }
    if (now3 - this.underConnectedSinceMs < thresholdMs) return;
    if (now3 - this.lastUnderConnectedRecoveryAtMs < thresholdMs) return;
    this.lastUnderConnectedRecoveryAtMs = now3;
    this.underConnectedSinceMs = now3;
    this.emit("signaling:log", {
      message: "[webrtc] under-connected recovery: refreshing discovery without resetting FreeRTC"
    });
    this.signalingClient?.nudgeSignaling?.();
    try {
      this.signalingClient?.joinSession?.(this.config.sessionId);
    } catch {
    }
    this.maintainPeerConnections();
  }
  isPeerBackedOff(peerId) {
    const until = this.dialBackoffUntilMs.get(peerId) ?? 0;
    return until > Date.now();
  }
  noteDialFailure(peerId) {
    const failures = (this.dialFailureCount.get(peerId) ?? 0) + 1;
    this.dialFailureCount.set(peerId, failures);
    this.lastDialFailureAtMs.set(peerId, Date.now());
    const backoffMs = failures >= CHRONIC_DIAL_FAILURES ? CHRONIC_DIAL_QUARANTINE_MS : Math.min(3e4, 1e3 * Math.pow(2, Math.min(failures - 1, 5)));
    this.dialBackoffUntilMs.set(peerId, Date.now() + backoffMs);
  }
  noteDialSuccess(peerId) {
    this.dialFailureCount.delete(peerId);
    this.lastDialFailureAtMs.delete(peerId);
    this.dialBackoffUntilMs.delete(peerId);
  }
  forgetStaleDialFailures(now3) {
    for (const [peerId, failedAt] of this.lastDialFailureAtMs) {
      if (now3 - failedAt < DIAL_FAILURE_MEMORY_MS) continue;
      this.lastDialFailureAtMs.delete(peerId);
      this.dialFailureCount.delete(peerId);
    }
  }
  noteLink(peerId, event, by, reason) {
    this.linkLog.push({ at: Date.now(), peer: peerId, event, by, reason, links: this.getConnectedPeers().length });
    if (this.linkLog.length > LINK_LOG_MAX) this.linkLog.splice(0, this.linkLog.length - LINK_LOG_MAX);
  }
  /** The last links that opened or closed, newest last: when, which peer, and why it closed. */
  getLinkLog() {
    return this.linkLog.map((entry) => ({ ...entry }));
  }
  noteTransportDisconnect(peerId, connectedAt, reason) {
    if (reason === "local_close" || reason === "capacity_shed") return;
    this.rebalanceCooldownMs = REBALANCE_COOLDOWN_MS;
    const connectedForMs = connectedAt > 0 ? Date.now() - connectedAt : 0;
    if (connectedForMs < STABLE_PEER_CONNECTION_MS) {
      this.noteDialFailure(peerId);
      return;
    }
    this.noteDialSuccess(peerId);
  }
  noteStablePeerConnections(now3) {
    for (const [peerId, connectedAt] of this.peerConnectedAtMs) {
      if (!this.peers.get(peerId)?.connected) continue;
      if (now3 - connectedAt >= STABLE_PEER_CONNECTION_MS) {
        this.noteDialSuccess(peerId);
      }
    }
  }
  noteIntentionalShed(peerId) {
    this.dialBackoffUntilMs.set(peerId, Date.now() + 5e3);
  }
  /**
   * Hard reset peer connections (keeps signaling + discovered peers).
   * Useful for recovering from rare stuck negotiation/ICE states.
   */
  hardReset(reason = "manual") {
    this.lastHardResetAtMs = Date.now();
    this.underConnectedSinceMs = null;
    this.connectionStartedAtMs.clear();
    this.negotiationPhaseByPeerId.clear();
    this.peerConnectedAtMs.clear();
    this.pendingRebalanceDropByTarget.clear();
    const rtcConnections = this.signalingClient?.client?.mesh?.connections;
    const resetPeerIds = new Set(this.peers.keys());
    if (rtcConnections && typeof rtcConnections.keys === "function") {
      for (const rawPeerId of Array.from(rtcConnections.keys())) {
        const peerId = this.normalizePeerId(rawPeerId);
        if (peerId) resetPeerIds.add(peerId);
      }
    }
    for (const peerId of resetPeerIds) {
      try {
        this.signalingClient?.closeConnection(peerId);
      } catch {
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
    try {
      if (this.signalingClient && this.config.sessionId) {
        this.signalingClient.joinSession(this.config.sessionId);
      }
    } catch {
    }
    if (this.config.autoConnect) {
      try {
        this.maintainPeerConnections();
      } catch {
      }
    }
    try {
      if (this.config.debug) console.warn(`[PartialMesh] hardReset(${reason}) clientId=${this.clientId ?? ""} discovered=${this.discoveredPeers.size}`);
    } catch {
    }
  }
  /**
   * Create a new peer connection
   */
  createPeerConnection(peerId, initiator) {
    const peerConnection = {
      id: peerId,
      connected: false,
      initiator
    };
    this.connectionStartedAtMs.set(peerId, Date.now());
    this.peers.set(peerId, peerConnection);
    if (initiator) {
      this.signalingClient?.nudgeSignaling?.();
      this.signalingClient.initiateConnection(peerId, this.config.iceServers, this.config.trickleIce).catch((err) => {
        this.connecting.delete(peerId);
        this.noteDialFailure(peerId);
        this.connectionStartedAtMs.delete(peerId);
        this.negotiationPhaseByPeerId.delete(peerId);
        this.emit("peer:error", { peerId, error: err });
        this.removePeer(peerId);
      });
    }
    return peerConnection;
  }
  /**
   * Maintain the target number of peer connections
   */
  dialCandidatePeerIds(includeLiveMembership) {
    const activeDiscoveredPeers = Array.from(this.discoveredPeers).filter((peerId) => this.activeSignalingPeers.has(peerId));
    const candidates = new Set(
      this.hasActiveSignalingSnapshot ? activeDiscoveredPeers : this.discoveredPeers
    );
    if (includeLiveMembership && activeDiscoveredPeers.length === 0) {
      for (const peerId of this.getGlobalPeers()) {
        if (this.hasActiveSignalingSnapshot && this.discoveredPeers.has(peerId) && !this.activeSignalingPeers.has(peerId)) continue;
        candidates.add(peerId);
      }
    }
    return Array.from(candidates).filter(
      (peerId) => !this.isSelfAlias(peerId) && !this.retiredPeerIds.has(peerId) && !this.hasLeft(peerId) && this.dialsRole(peerId)
    );
  }
  /** The role a relay listed this peer with (its announce's capabilities.role), or null. */
  getPeerRole(peerId) {
    return this.signalingClient?.getPeerRole?.(this.normalizePeerId(peerId)) ?? null;
  }
  /** Whether this peer dials that one on its own (dialRoles). */
  dialsRole(peerId) {
    if (!this.dialRoles) return true;
    const role = this.getPeerRole(peerId);
    return role !== null && this.dialRoles.has(role);
  }
  maintainPeerConnections() {
    const now3 = Date.now();
    this.noteStablePeerConnections(now3);
    this.forgetStaleDialFailures(now3);
    this.recoverOrphanedRtcNegotiations(now3);
    const connectedCount = this.getConnectedPeerCount();
    const pendingCount = this.getPendingPeerCount();
    const candidatePeerIds = this.dialCandidatePeerIds(connectedCount === 0);
    const emergencyIsolated = connectedCount === 0 && candidatePeerIds.length > 0;
    const totalInProgress = connectedCount + pendingCount;
    const allCandidates = candidatePeerIds.filter(
      (peerId) => !this.isSelfAlias(peerId) && !this.peers.has(peerId) && !this.connecting.has(peerId)
    );
    const available = allCandidates.filter((peerId) => !this.isPeerBackedOff(peerId));
    const pickCandidates = (count) => {
      if (available.length === 0 || count <= 0) return [];
      const sorted = available.slice().sort((a, b) => this.compareDialCandidates(a, b));
      return sorted.slice(0, Math.min(count, sorted.length));
    };
    const livePendingCount = Array.from(this.peers.values()).filter((peer) => !peer.connected && (this.activeSignalingPeers.has(peer.id) || this.meshCanSignal(peer.id))).length;
    const fillCeiling = Math.max(this.config.minPeers + 1, this.config.maxPeers - 1);
    if (connectedCount < this.config.minPeers && connectedCount + livePendingCount < this.config.minPeers && available.length > 0) {
      for (const peerId of pickCandidates(Math.max(1, this.config.minPeers - connectedCount))) {
        this.connectToPeerInternal(peerId, true);
      }
      return;
    }
    if (totalInProgress < this.config.minPeers) {
      const needed = this.config.minPeers - totalInProgress;
      const emergencyBurst = emergencyIsolated ? Math.min(3, Math.max(2, available.length)) : 0;
      const dialCount = emergencyIsolated ? Math.max(needed, emergencyBurst) : needed;
      const tryCount = available.length <= this.config.maxPeers * 2 ? available.length : Math.max(dialCount, this.config.minPeers + 1);
      for (const peerId of pickCandidates(tryCount)) {
        this.connectToPeer(peerId);
      }
    } else if (totalInProgress < fillCeiling && available.length > 0) {
      if (now3 < this.rebalanceCooldownUntilMs || now3 < this.fillBackoffUntilMs) {
        return;
      }
      if (this.fillBackoffMs > 0 && now3 - this.fillBackoffUntilMs > FILL_BACKOFF_MAX_MS) this.fillBackoffMs = 0;
      const healthy = connectedCount > this.config.minPeers;
      const withRoom = (peerId) => {
        const capacity = this.freshPeerCapacity(peerId);
        if (!healthy && this.cecrOverlayDialPriority(peerId) === 0) return true;
        if (healthy) return Boolean(capacity) && capacity.connectedPeers < capacity.maxPeers;
        if (!capacity) return !this.globalPeers.has(peerId);
        return capacity.connectedPeers < capacity.maxPeers;
      };
      const fill = pickCandidates(available.length).filter(withRoom).slice(0, 1);
      for (const peerId of fill) {
        this.connectToPeer(peerId);
      }
    } else if (connectedCount > this.config.maxPeers) {
      this.trimExcessPeers();
    } else if (connectedCount >= this.config.maxPeers && pendingCount < this.config.tolerantPeers && available.length > 0) {
      const selfId = this.normalizePeerId(this.clientId);
      const ourListed = [selfId, ...Array.from(this.globalPeers).filter((peerId) => this.activeSignalingPeers.has(peerId))];
      const weAreNearest = (peerId) => {
        const mine = this.peerDistance(selfId, peerId);
        return ourListed.every((member) => member === selfId || this.peerDistance(member, peerId) > mine);
      };
      const foreign = available.filter((peerId) => !this.globalPeers.has(peerId) && this.activeSignalingPeers.has(peerId) && weAreNearest(peerId));
      if (foreign.length > 0 && now3 - this.lastBridgeDialAtMs >= BRIDGE_DIAL_INTERVAL_MS) {
        this.lastBridgeDialAtMs = now3;
        const target = foreign.slice().sort((a, b) => this.compareDialCandidates(a, b))[0];
        this.emit("signaling:log", { message: `[bridge] dial ${target.slice(0, 8)}: listed by the relay, not in our membership` });
        this.connectToPeerInternal(target, true);
        return;
      }
      if (this.maybeRebalanceForCloserPeer(available)) {
        return;
      }
    }
  }
  /**
   * Connect to a specific peer
   */
  connectToPeer(peerId) {
    this.connectToPeerInternal(peerId, false, true);
  }
  connectToPeerInternal(peerId, allowTemporaryOverflow, asked = false) {
    const selfId = this.normalizePeerId(this.clientId);
    const normalizedPeerId = this.normalizePeerId(peerId);
    if (!asked && normalizedPeerId && !this.dialsRole(normalizedPeerId)) return;
    const signalingConnected = this.signalingClient?.isConnected?.() ?? true;
    const emergencyIsolated = this.getConnectedPeerCount() === 0 && this.dialCandidatePeerIds(true).length > 0;
    if (!signalingConnected && !this.meshCanSignal(peerId)) {
      try {
        this.signalingClient?.connect?.();
      } catch {
      }
      return;
    }
    if (!selfId) {
      return;
    }
    if (!normalizedPeerId || this.peers.has(normalizedPeerId) || this.connecting.has(normalizedPeerId) || this.isSelfAlias(normalizedPeerId) || this.retiredPeerIds.has(normalizedPeerId) || normalizedPeerId === selfId) {
      return;
    }
    const existingRtcEntry = this.signalingClient?.client?.mesh?.connections?.get?.(normalizedPeerId);
    if (existingRtcEntry) {
      const existingState = String(existingRtcEntry.state ?? existingRtcEntry.connection?.connectionState ?? "").toLowerCase();
      const isDefinitelyDead = existingState === "failed" || existingState === "closed";
      if (!isDefinitelyDead) {
        return;
      }
      try {
        this.signalingClient?.closeConnection?.(normalizedPeerId);
      } catch {
      }
    }
    if (this.isPeerBackedOff(normalizedPeerId)) {
      return;
    }
    const totalInProgress = this.getConnectedPeerCount() + this.getPendingPeerCount();
    const useToleranceBudget = allowTemporaryOverflow || emergencyIsolated;
    const maxAllowed = this.config.maxPeers + (useToleranceBudget ? this.config.tolerantPeers : 0);
    if (totalInProgress >= maxAllowed) {
      return;
    }
    const discoveredAt = this.discoveredAtMs.get(normalizedPeerId) ?? Date.now();
    const preferredInitiator = selfId.localeCompare(normalizedPeerId) < 0;
    if (!asked && !preferredInitiator && Date.now() - discoveredAt < PREFERRED_INITIATOR_GRACE_MS) {
      return;
    }
    this.connecting.add(normalizedPeerId);
    this.createPeerConnection(normalizedPeerId, true);
  }
  /**
   * Disconnect from a specific peer
   */
  disconnectFromPeer(peerId, reason = "local_close") {
    const normalizedPeerId = this.normalizePeerId(peerId);
    if (!normalizedPeerId) return;
    this.removePeer(normalizedPeerId, false, reason);
  }
  /**
   * Remove a peer connection
   */
  removePeer(peerId, forgetDiscovered = false, reason = "local_close") {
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
      try {
        this.signalingClient?.closeConnection(peerId, reason);
      } catch {
      }
      if (forgetDiscovered) {
        this.discoveredPeers.delete(peerId);
      }
      if (wasConnected) {
        this.noteLink(peerId, "down", "local", reason);
        this.noteLocalCapacityChanged();
        this.emit("peer:disconnected", peerId);
        this.broadcastMembership();
      }
      if (this.config.autoConnect) {
        this.maintainPeerConnections();
      }
    }
  }
  /**
   * Send data to a specific peer
   */
  send(peerId, data) {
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
  sendBytes(peerId, meta, bytes) {
    const peerConnection = this.peers.get(peerId);
    if (!peerConnection?.connected) return false;
    try {
      this.signalingClient.send(peerId, encodeBytesFrame(meta, bytes));
      return true;
    } catch {
      return false;
    }
  }
  /**
   * Bytes waiting in the data channel to a linked neighbour, not yet sent (its send buffer); null when the
   * peer is not linked over a data channel this node can see.
   */
  sendBuffered(peerId) {
    if (!this.peers.get(peerId)?.connected) return null;
    return this.signalingClient?.bufferedAmount?.(peerId) ?? null;
  }
  /**
   * Another data channel on the WebRTC link to a linked neighbour, for traffic with its own delivery
   * rules (media: unordered, no retransmits, the default). Null when the peer is not linked over WebRTC.
   * The neighbour receives it as 'peer:sidechannel'. Relays never carry these.
   */
  openSideChannel(peerId, name, init) {
    const peerConnection = this.peers.get(peerId);
    if (!peerConnection?.connected) return null;
    return this.signalingClient?.openSideChannel(peerId, name, init) ?? null;
  }
  /**
   * Broadcast data to all connected peers
   */
  broadcast(data) {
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
  async relayRequest(body, options = {}) {
    const client = this.signalingClient?.client;
    if (typeof client?.relayRequest !== "function") throw new Error("not on a relay");
    return client.relayRequest(body, options);
  }
  /** Smoothed round trip of the link to a neighbour, ms, measured by its keepalive; null when unknown. */
  getLinkRttMs(peerId) {
    const entry = this.signalingClient?.client?.mesh?.connections?.get?.(peerId);
    const rtt = Number(entry?.rttMs);
    return Number.isFinite(rtt) && rtt > 0 ? rtt : null;
  }
  getConnectedPeers() {
    return Array.from(this.peers.values()).filter((pc) => pc.connected).map((pc) => pc.id);
  }
  /**
   * Get list of discovered peer IDs
   */
  getDiscoveredPeers() {
    return Array.from(this.discoveredPeers).filter((peerId) => !this.isSelfAlias(peerId) && !this.retiredPeerIds.has(peerId));
  }
  /** Return peers in the relay's latest non-graced discovery snapshot. */
  getActiveSignalingPeers() {
    return Array.from(this.activeSignalingPeers).filter((peerId) => !this.isSelfAlias(peerId) && !this.retiredPeerIds.has(peerId));
  }
  /**
   * Get the converged global peer set (all peers known via membership gossip).
   */
  getGlobalPeers() {
    this.pruneMembershipRecords(Date.now(), false);
    return Array.from(this.globalPeers).filter((peerId) => !this.isSelfAlias(peerId) && !this.retiredPeerIds.has(peerId) && !this.hasLeft(peerId));
  }
  getCecrMembershipRecords() {
    this.pruneMembershipRecords();
    return Array.from(this.membershipRecordsById.values()).map((record) => ({ ...record })).sort((left, right) => left.peerId.localeCompare(right.peerId));
  }
  getCecrMembershipEquivocations() {
    this.pruneMembershipRecords();
    return Array.from(this.membershipEquivocationAtById.keys()).sort();
  }
  getCecrMembershipConfig() {
    return Object.freeze({
      leaseMs: this.config.membershipLeaseMs,
      gossipIntervalMs: this.config.membershipGossipIntervalMs,
      tombstoneRetentionMs: this.config.membershipTombstoneRetentionMs,
      clockSkewMs: this.config.membershipClockSkewMs
    });
  }
  /** Return the effective configuration, including constructor defaults. */
  /** This peer's relay measurements (own and shared), used to choose relays. */
  getRelayScores() {
    return this.relayScores;
  }
  getConfig() {
    return {
      ...this.config,
      signalingServers: [...this.config.signalingServers],
      iceServers: this.config.iceServers ? this.config.iceServers.map((server) => ({ ...server })) : null,
      role: this.role,
      dialRoles: this.dialRoles ? [...this.dialRoles] : null,
      identityMode: this.identityMode
    };
  }
  /**
   * Update connection-policy knobs without rebuilding the node. Signaling,
   * network/session identity, ICE, and trickle settings remain constructor-time
   * values because changing them requires reconnecting the transport.
   */
  updateConfig(patch) {
    const next = { ...this.config };
    for (const key of Object.keys(patch)) {
      const value = patch[key];
      if (value !== void 0) next[key] = value;
    }
    this.validatePeerLimits(next.minPeers, next.maxPeers, next.tolerantPeers);
    for (const [name, value] of [
      ["connectionTimeoutMs", next.connectionTimeoutMs],
      ["maintenanceIntervalMs", next.maintenanceIntervalMs],
      ["underConnectedResetMs", next.underConnectedResetMs],
      ["nonInitiatorFallbackDialMs", next.nonInitiatorFallbackDialMs]
    ]) {
      if (!Number.isSafeInteger(value) || value < 0) {
        throw new RangeError(`${name} must be a non-negative safe integer`);
      }
    }
    if (!Number.isSafeInteger(next.peerStateMaxAgeMs) || next.peerStateMaxAgeMs < 1e3) {
      throw new RangeError("peerStateMaxAgeMs must be a safe integer of at least 1000");
    }
    const maintenanceChanged = next.maintenanceIntervalMs !== this.config.maintenanceIntervalMs || next.autoConnect !== this.config.autoConnect;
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
  getPeerCapacity(peerId) {
    const id = this.normalizePeerId(peerId);
    if (!id) return null;
    const local = !!this.clientId && id === this.clientId;
    const state = local ? { maxPeers: this.config.maxPeers, connectedPeers: this.getConnectedPeerCount(), updatedAt: this.localCapacityUpdatedAtMs } : this.peerCapacityById.get(id);
    if (!state) return null;
    return {
      peerId: id,
      ...state,
      availableSlots: Math.max(0, state.maxPeers - state.connectedPeers),
      fresh: local || Date.now() - state.updatedAt <= this.config.peerStateMaxAgeMs,
      local
    };
  }
  /** Return advertised capacity for every known peer, including this node. */
  getPeerCapacities() {
    const ids = new Set(this.peerCapacityById.keys());
    if (this.clientId) ids.add(this.clientId);
    return Array.from(ids).map((peerId) => this.getPeerCapacity(peerId)).filter((value) => value != null).sort((a, b) => a.peerId.localeCompare(b.peerId));
  }
  /** Return the exact XOR-space distance used by partial-mesh rebalancing. */
  getXorDistance(peerId, fromPeerId = this.clientId) {
    const from = this.normalizePeerId(fromPeerId);
    const target = this.normalizePeerId(peerId);
    if (!from || !target) return null;
    return `0x${this.peerDistance(from, target).toString(16)}`;
  }
  /** Return the shortest currently-known topology path from this peer. */
  getHopDistance(peerId) {
    const target = this.normalizePeerId(peerId);
    if (!target) return null;
    return this.getGraphSnapshot().nodes.find((node) => node.peerId === target)?.hopDistance ?? null;
  }
  /** Reconstruct the complete currently-known node and undirected edge snapshot. */
  getGraphSnapshot() {
    const now3 = Date.now();
    this.pruneMembershipRecords(now3, false);
    const self = this.normalizePeerId(this.clientId) || null;
    const connected = new Set(this.getConnectedPeers());
    const knownIds = /* @__PURE__ */ new Set();
    if (self) knownIds.add(self);
    for (const peerId of this.globalPeers) knownIds.add(peerId);
    for (const peerId of connected) knownIds.add(peerId);
    for (const peerId of Array.from(knownIds)) {
      if (!peerId || this.isSelfAlias(peerId) && peerId !== self || this.retiredPeerIds.has(peerId)) knownIds.delete(peerId);
    }
    const freshTopologyEntries = Array.from(this.peerTopologyById.entries()).filter(([peerId]) => knownIds.has(peerId));
    const edgeMap = /* @__PURE__ */ new Map();
    const addEdge = (observer, left, right, updatedAt) => {
      if (!knownIds.has(left) || !knownIds.has(right) || left === right) return;
      const [source, target] = left < right ? [left, right] : [right, left];
      const key = `${source}\0${target}`;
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
        if (self && (peerId === self || connectedPeerId === self)) continue;
        addEdge(peerId, peerId, connectedPeerId, state.updatedAt);
      }
    }
    const distanceByPeerId = /* @__PURE__ */ new Map();
    if (self) {
      for (const peerId of knownIds) {
        if (peerId !== self) distanceByPeerId.set(peerId, this.peerDistance(self, peerId));
      }
    }
    const rankedDistances = Array.from(distanceByPeerId.entries()).sort((a, b) => a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : a[0].localeCompare(b[0]));
    const rankByPeerId = new Map(rankedDistances.map(([peerId], rank) => [peerId, rank]));
    const minimumDistance = rankedDistances[0]?.[1] ?? 0n;
    const maximumDistance = rankedDistances[rankedDistances.length - 1]?.[1] ?? minimumDistance;
    const distanceSpan = maximumDistance - minimumDistance;
    const relativeDistance = (peerId) => {
      if (peerId === self) return 0;
      const distance = distanceByPeerId.get(peerId);
      if (distance == null) return null;
      if (distanceSpan <= 0n) return 0;
      const precision = 1000000n;
      return Number((distance - minimumDistance) * precision / distanceSpan) / Number(precision);
    };
    const edges = Array.from(edgeMap.values()).map((edge) => ({ ...edge, observedBy: edge.observedBy.sort() })).sort((a, b) => a.source.localeCompare(b.source) || a.target.localeCompare(b.target));
    const hopDistanceByPeerId = /* @__PURE__ */ new Map();
    if (self) {
      const adjacentByPeerId = /* @__PURE__ */ new Map();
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
    const missingTopologyPeerIds = Array.from(knownIds).filter((peerId) => peerId !== self && !freshTopologyPeerIds.has(peerId)).sort();
    const nodes = Array.from(knownIds).sort().map((peerId) => ({
      peerId,
      local: peerId === self,
      directlyConnected: connected.has(peerId),
      discovered: this.discoveredPeers.has(peerId),
      capacity: this.getPeerCapacity(peerId),
      hopDistance: hopDistanceByPeerId.get(peerId) ?? null,
      xorDistance: peerId === self ? "0x0" : distanceByPeerId.has(peerId) ? `0x${distanceByPeerId.get(peerId).toString(16)}` : null,
      xorDistanceRank: peerId === self ? null : rankByPeerId.get(peerId) ?? null,
      xorDistanceRatio: relativeDistance(peerId)
    }));
    return {
      localPeerId: self,
      nodes,
      edges,
      complete: missingTopologyPeerIds.length === 0,
      missingTopologyPeerIds,
      generatedAt: now3
    };
  }
  /**
   * Get current peer count
   */
  getPeerCount() {
    return this.peers.size;
  }
  /**
   * Get this client's ID
   */
  getClientId() {
    return this.clientId;
  }
  /**
   * Register an event handler
   */
  on(event, handler) {
    const handlers = this.eventHandlers.get(event);
    if (handlers) {
      handlers.add(handler);
    }
  }
  /**
   * Unregister an event handler
   */
  off(event, handler) {
    const handlers = this.eventHandlers.get(event);
    if (handlers) {
      handlers.delete(handler);
    }
  }
  /**
   * Emit an event
   */
  emit(event, ...args) {
    const handlers = this.eventHandlers.get(event);
    if (handlers) {
      handlers.forEach((handler) => {
        try {
          handler(...args);
        } catch (err) {
          if (this.config.debug) console.error(`Error in event handler for ${event}:`, err);
        }
      });
    }
  }
  // ─── Membership gossip ────────────────────────────────────────────────────
  renewLocalMembership(force = false) {
    const self = this.normalizePeerId(this.clientId);
    if (!self) return false;
    const now3 = Date.now();
    const existing = this.membershipRecordsById.get(self);
    if (!force && existing?.state === "alive" && existing.validUntil != null && existing.validUntil - now3 > this.config.membershipGossipIntervalMs * 2) return false;
    this.membershipSequence += 1;
    this.membershipRecordsById.set(self, this.signedOwnRecord({
      peerId: self,
      incarnation: this.membershipIncarnation,
      sequence: this.membershipSequence,
      state: "alive",
      issuedAt: now3,
      validUntil: now3 + this.config.membershipLeaseMs
    }));
    return true;
  }
  /** This peer's own record, signed by its identity (when it has one). */
  signedOwnRecord(record) {
    const identity = this.peerIdentity;
    if (!identity || identity.peerId !== record.peerId) return record;
    return { ...record, key: identity.publicKey, sig: signAsPeer(memberText(record), identity.privateKey) };
  }
  /**
   * Whether a peer's statement about itself is its own: always, for a peer that has no identity (a test).
   * In transition an unsigned one (an older peer's) is taken unless that peer has signed before.
   */
  signedBy(peerId, text, sig, key) {
    if (!this.peerIdentity) return true;
    if (sig === void 0 && key == null && this.identityMode !== "required") return !this.memberKeyById.has(peerId);
    return signedByPeer(peerId, text, sig, key ?? this.memberKeyById.get(peerId));
  }
  isMembershipRecordNewer(incoming, existing) {
    if (!existing) return true;
    if (incoming.incarnation !== existing.incarnation) return incoming.incarnation > existing.incarnation;
    return incoming.sequence > existing.sequence;
  }
  mergeMembershipRecord(record, now3 = Date.now()) {
    const peerId = this.normalizePeerId(record.peerId);
    if (!peerId || this.isSelfAlias(peerId) || this.retiredPeerIds.has(peerId)) return false;
    const canonicalId = peerId.replace(/-/g, "").toLowerCase();
    if (canonicalId.length !== 64 || !this.isHexId(canonicalId)) return false;
    if (!Number.isSafeInteger(record.incarnation) || record.incarnation < 0) return false;
    if (!Number.isSafeInteger(record.sequence) || record.sequence < 0) return false;
    if (!Number.isSafeInteger(record.issuedAt) || record.issuedAt <= 0) return false;
    if (record.issuedAt > now3 + this.config.membershipClockSkewMs) return false;
    if (record.state !== "alive" && record.state !== "left") return false;
    if (record.state === "alive") {
      if (!Number.isSafeInteger(record.validUntil)) return false;
      if ((record.validUntil ?? 0) <= record.issuedAt) return false;
      if ((record.validUntil ?? 0) - record.issuedAt > this.config.membershipLeaseMs) return false;
      if ((record.validUntil ?? 0) + this.config.membershipTombstoneRetentionMs <= now3) return false;
    } else if (record.validUntil !== null) {
      return false;
    }
    const normalized = { ...record, peerId };
    const existing = this.membershipRecordsById.get(peerId);
    if (existing && existing.incarnation === normalized.incarnation && existing.sequence === normalized.sequence) {
      const identical = existing.state === normalized.state && existing.issuedAt === normalized.issuedAt && existing.validUntil === normalized.validUntil;
      if (!identical) {
        this.membershipEquivocationAtById.set(peerId, now3);
        return true;
      }
      return false;
    }
    if (!this.isMembershipRecordNewer(normalized, existing)) return false;
    this.membershipRecordsById.set(peerId, normalized);
    return true;
  }
  rebuildGlobalMembership(emitChanges = true) {
    const now3 = Date.now();
    const next = /* @__PURE__ */ new Set();
    for (const record of this.membershipRecordsById.values()) {
      if (record.state === "alive" && record.validUntil != null && record.validUntil > now3 && !this.isSelfAlias(record.peerId) && !this.retiredPeerIds.has(record.peerId) && !this.membershipEquivocationAtById.has(record.peerId)) next.add(record.peerId);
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
      this.emit("mesh:membership", Array.from(this.globalPeers));
      this.emit("mesh:capacity", this.getPeerCapacities());
      this.emit("mesh:graph", this.getGraphSnapshot());
    }
    return true;
  }
  pruneMembershipRecords(now3 = Date.now(), emitChanges = true) {
    let pruned = false;
    for (const [peerId, record] of this.membershipRecordsById.entries()) {
      const expiredAlive = record.state === "alive" && (record.validUntil == null || record.validUntil + this.config.membershipTombstoneRetentionMs <= now3);
      const expiredTombstone = record.state === "left" && now3 - record.issuedAt > this.config.membershipTombstoneRetentionMs;
      if (!expiredAlive && !expiredTombstone) continue;
      this.membershipRecordsById.delete(peerId);
      pruned = true;
    }
    for (const [peerId, quarantinedAt] of this.membershipEquivocationAtById.entries()) {
      if (now3 - quarantinedAt <= this.config.membershipTombstoneRetentionMs) continue;
      this.membershipEquivocationAtById.delete(peerId);
      pruned = true;
    }
    return this.rebuildGlobalMembership(emitChanges) || pruned;
  }
  membershipRecordsForWire() {
    const records = {};
    const now3 = Date.now();
    for (const record of this.membershipRecordsById.values()) {
      if (record.state === "alive" && (record.validUntil == null || record.validUntil <= now3)) continue;
      if (record.state === "left" && now3 - record.issuedAt > this.config.membershipTombstoneRetentionMs) continue;
      records[record.peerId] = [
        record.incarnation,
        record.sequence,
        record.state,
        record.issuedAt,
        record.validUntil,
        ...record.key && record.sig ? [record.key, record.sig] : []
      ];
    }
    return records;
  }
  signedOnce(text, privateKey) {
    let sig = this.lastSigned.get(text);
    if (!sig) {
      sig = signAsPeer(text, privateKey);
      if (this.lastSigned.size > 8) this.lastSigned.clear();
      this.lastSigned.set(text, sig);
    }
    return sig;
  }
  sendMembership(toPeerId) {
    const self = this.normalizePeerId(this.clientId);
    this.renewLocalMembership(false);
    this.pruneMembershipRecords();
    const all = new Set(this.globalPeers);
    if (self) all.add(self);
    for (const retiredPeerId of this.retiredPeerIds) all.delete(retiredPeerId);
    const capacities = {};
    const topology = {};
    for (const [peerId, state] of this.peerCapacityById.entries()) {
      if (!all.has(peerId)) continue;
      if (this.peerIdentity && !state.sig && this.identityMode === "required") continue;
      capacities[peerId] = [state.maxPeers, state.connectedPeers, state.updatedAt, ...state.sig ? [state.sig] : []];
    }
    for (const [peerId, state] of this.peerTopologyById.entries()) {
      if (!all.has(peerId)) continue;
      if (this.peerIdentity && !state.sig && this.identityMode === "required") continue;
      topology[peerId] = [state.signedIds ?? state.connectedPeerIds, state.updatedAt, ...state.sig ? [state.sig] : []];
    }
    if (self) {
      const capacity = { maxPeers: this.config.maxPeers, connectedPeers: this.getConnectedPeerCount(), updatedAt: this.localCapacityUpdatedAtMs };
      const links = { connectedPeerIds: this.getConnectedPeers().slice().sort(), updatedAt: this.localTopologyUpdatedAtMs };
      const identity = this.peerIdentity?.peerId === self ? this.peerIdentity : null;
      capacities[self] = [
        capacity.maxPeers,
        capacity.connectedPeers,
        capacity.updatedAt,
        ...identity ? [this.signedOnce(capacityText(self, capacity), identity.privateKey)] : []
      ];
      topology[self] = [
        links.connectedPeerIds,
        links.updatedAt,
        ...identity ? [this.signedOnce(topologyText(self, links), identity.privateKey)] : []
      ];
    }
    const payload = JSON.stringify({
      __membership: true,
      peers: Array.from(all),
      retiredPeers: Array.from(this.retiredPeerIds),
      records: this.membershipRecordsForWire(),
      capacities,
      topology
    });
    try {
      this.signalingClient?.send(toPeerId, payload);
    } catch {
    }
  }
  forwardMembershipRecords(peerIds) {
    for (const peerId of peerIds) this.renewalForwardIds.add(peerId);
    if (this.renewalForwardTimer) return;
    this.renewalForwardTimer = setTimeout(() => {
      this.renewalForwardTimer = null;
      const ids = Array.from(this.renewalForwardIds);
      this.renewalForwardIds.clear();
      const all = this.membershipRecordsForWire();
      const records = {};
      for (const peerId of ids) if (all[peerId]) records[peerId] = all[peerId];
      if (Object.keys(records).length === 0) return;
      const payload = JSON.stringify({
        __membership: true,
        peers: [],
        retiredPeers: [],
        records,
        capacities: {},
        topology: {}
      });
      for (const peerId of this.getConnectedPeers()) {
        try {
          this.signalingClient?.send(peerId, payload);
        } catch {
        }
      }
    }, RENEWAL_FORWARD_MS);
    this.renewalForwardTimer.unref?.();
  }
  broadcastMembership(exceptPeerId) {
    const now3 = Date.now();
    const elapsed = now3 - this.membershipBroadcastAtMs;
    if (elapsed < MEMBERSHIP_BROADCAST_MIN_INTERVAL_MS) {
      if (!this.membershipBroadcastTimer) {
        this.membershipBroadcastTimer = setTimeout(() => {
          this.membershipBroadcastTimer = null;
          this.broadcastMembership();
        }, MEMBERSHIP_BROADCAST_MIN_INTERVAL_MS - elapsed);
        this.membershipBroadcastTimer.unref?.();
      }
      return;
    }
    this.membershipBroadcastAtMs = now3;
    for (const peerId of this.getConnectedPeers()) {
      if (peerId !== exceptPeerId) this.sendMembership(peerId);
    }
  }
  tryParseMembership(raw) {
    try {
      const obj = typeof raw === "string" ? JSON.parse(raw) : raw;
      if (obj?.__membership === true && Array.isArray(obj.peers)) {
        return {
          peers: obj.peers,
          retiredPeers: Array.isArray(obj.retiredPeers) ? obj.retiredPeers : [],
          capacities: obj.capacities && typeof obj.capacities === "object" && !Array.isArray(obj.capacities) ? obj.capacities : {},
          topology: obj.topology && typeof obj.topology === "object" && !Array.isArray(obj.topology) ? obj.topology : {},
          records: obj.records && typeof obj.records === "object" && !Array.isArray(obj.records) ? obj.records : {}
        };
      }
    } catch {
    }
    return null;
  }
  mergeMembership(incoming, retired, capacities, topologyInput = {}, fromPeerId = "", records = {}) {
    const topology = typeof topologyInput === "string" ? {} : topologyInput;
    if (typeof topologyInput === "string") fromPeerId = topologyInput;
    let membershipChanged = false;
    let capacityChanged = false;
    let topologyChanged = false;
    let departureMerged = false;
    const now3 = Date.now();
    const renewed = [];
    const returning = [];
    for (const [rawPeerId, rawRecord] of Object.entries(records || {})) {
      const peerId = this.normalizePeerId(rawPeerId);
      if (!peerId || !Array.isArray(rawRecord) || rawRecord.length < 5) continue;
      const wasMember = this.globalPeers.has(peerId);
      const record = {
        peerId,
        incarnation: Math.floor(Number(rawRecord[0])),
        sequence: Math.floor(Number(rawRecord[1])),
        state: rawRecord[2] === "left" ? "left" : "alive",
        issuedAt: Math.floor(Number(rawRecord[3])),
        validUntil: rawRecord[4] === null ? null : Math.floor(Number(rawRecord[4])),
        ...typeof rawRecord[5] === "string" && typeof rawRecord[6] === "string" ? { key: rawRecord[5], sig: rawRecord[6] } : {}
      };
      if (!this.signedBy(peerId, memberText(record), record.sig, record.key ?? null)) continue;
      if (record.key) this.memberKeyById.set(peerId, record.key);
      if (this.mergeMembershipRecord(record, now3)) {
        membershipChanged = true;
        if (record.state === "left") {
          departureMerged = true;
          this.forgetDepartedPeer(peerId);
          renewed.push(peerId);
        } else {
          renewed.push(peerId);
          if (!wasMember) returning.push(peerId);
        }
      }
    }
    const normalizedFromPeerId = this.normalizePeerId(fromPeerId);
    if (retired.some((raw) => this.normalizePeerId(raw) === normalizedFromPeerId) && normalizedFromPeerId) {
      const existing = this.membershipRecordsById.get(normalizedFromPeerId);
      const left = {
        peerId: normalizedFromPeerId,
        incarnation: existing?.incarnation ?? 0,
        sequence: (existing?.sequence ?? 0) + 1,
        state: "left",
        issuedAt: now3,
        validUntil: null
      };
      if (this.mergeMembershipRecord(left, now3)) {
        membershipChanged = true;
        this.forgetDepartedPeer(normalizedFromPeerId);
        departureMerged = true;
      }
    }
    for (const raw of this.peerIdentity && this.identityMode === "required" ? [] : incoming) {
      const id = this.normalizePeerId(raw);
      if (!id || this.isSelfAlias(id) || this.retiredPeerIds.has(id)) continue;
      const existing = this.membershipRecordsById.get(id);
      if (existing && (existing.incarnation > 0 || existing.state === "left")) continue;
      if (this.mergeMembershipRecord({
        peerId: id,
        incarnation: 0,
        sequence: now3,
        state: "alive",
        issuedAt: now3,
        validUntil: now3 + this.config.membershipLeaseMs
      }, now3)) membershipChanged = true;
    }
    const viewChanged = this.rebuildGlobalMembership(false);
    if (viewChanged) membershipChanged = true;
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
      if (!Number.isSafeInteger(maxPeers) || maxPeers < 1 || !Number.isSafeInteger(connectedPeers) || connectedPeers < 0 || !Number.isSafeInteger(updatedAt) || updatedAt <= 0) continue;
      const existing = this.peerCapacityById.get(peerId);
      if (existing && existing.updatedAt >= updatedAt) continue;
      const sig = typeof rawState[3] === "string" ? rawState[3] : void 0;
      if (!this.signedBy(peerId, capacityText(peerId, { maxPeers, connectedPeers, updatedAt }), sig)) continue;
      this.peerCapacityById.set(peerId, { maxPeers, connectedPeers, updatedAt, ...sig ? { sig } : {} });
      capacityChanged = true;
    }
    for (const [rawPeerId, rawState] of Object.entries(topology || {})) {
      const peerId = this.normalizePeerId(rawPeerId);
      if (!peerId || this.isSelfAlias(peerId) || this.retiredPeerIds.has(peerId)) continue;
      if (!Array.isArray(rawState) || rawState.length < 2 || !Array.isArray(rawState[0])) continue;
      const updatedAt = Math.floor(Number(rawState[1]));
      if (!Number.isSafeInteger(updatedAt) || updatedAt <= 0 || updatedAt > now3 + this.config.membershipClockSkewMs) continue;
      const connectedPeerIds = Array.from(new Set(
        rawState[0].map((value) => this.normalizePeerId(typeof value === "string" ? value : "")).filter((id) => id && id !== peerId && !this.retiredPeerIds.has(id))
      )).sort();
      const existing = this.peerTopologyById.get(peerId);
      if (existing && existing.updatedAt >= updatedAt) continue;
      const sig = typeof rawState[2] === "string" ? rawState[2] : void 0;
      const signedIds = rawState[0].filter((value) => typeof value === "string");
      if (!this.signedBy(peerId, topologyText(peerId, { connectedPeerIds: signedIds, updatedAt }), sig)) continue;
      this.peerTopologyById.set(peerId, { connectedPeerIds, updatedAt, ...sig ? { sig, signedIds } : {} });
      topologyChanged = true;
    }
    if (membershipChanged || capacityChanged || topologyChanged) {
      this.emit("mesh:membership", Array.from(this.globalPeers));
      if (capacityChanged) this.emit("mesh:capacity", this.getPeerCapacities());
      if (membershipChanged || topologyChanged) this.emit("mesh:graph", this.getGraphSnapshot());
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
  announceLeave() {
    const self = this.normalizePeerId(this.clientId);
    const neighbours = this.getConnectedPeers();
    if (!self || neighbours.length === 0 || !this.signalingClient) return false;
    this.membershipSequence += 1;
    const now3 = Date.now();
    const record = this.signedOwnRecord({
      peerId: self,
      incarnation: this.membershipIncarnation,
      sequence: this.membershipSequence,
      state: "left",
      issuedAt: now3,
      validUntil: null
    });
    this.membershipRecordsById.set(self, record);
    const left = [
      record.incarnation,
      record.sequence,
      "left",
      now3,
      null,
      ...record.key && record.sig ? [record.key, record.sig] : []
    ];
    const payload = JSON.stringify({
      __membership: true,
      peers: [],
      retiredPeers: [],
      records: { [self]: left },
      capacities: {},
      topology: {}
    });
    let told = false;
    for (const peerId of neighbours) {
      try {
        this.signalingClient.send(peerId, payload);
        told = true;
      } catch {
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
  destroy() {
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
    const announced2 = this.announceLeave();
    const closingClient = this.signalingClient;
    const closingPeerIds = Array.from(this.peers.keys());
    const closeLinks = () => {
      for (const peerId of closingPeerIds) {
        try {
          closingClient?.closeConnection(peerId);
        } catch {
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
    this.signalingClient = null;
    if (announced2) {
      const timer = setTimeout(closeLinks, LEAVE_FLUSH_MS);
      timer.unref?.();
    } else {
      closeLinks();
    }
    for (const handlers of this.eventHandlers.values()) {
      handlers.clear();
    }
    return announced2 ? LEAVE_FLUSH_MS : 0;
  }
};
var APPS_ROOM = "pigeon-apps";
function appListing(listApp, page, network, now3 = Date.now()) {
  if (!listApp || !page.storage) return null;
  const where = page.where;
  if (!where || where.protocol !== "https:" || !where.host || !where.origin) return null;
  const host = String(where.hostname ?? "").toLowerCase();
  if (!host || host === "localhost" || /\.(localhost|test|local|internal)$/.test(host) || /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.0\.0\.0$|\[)/.test(host)) return null;
  if (!network) return null;
  const asked = listApp === true ? {} : listApp;
  const name = String(asked.name ?? page.title ?? network).trim().slice(0, 80) || network;
  const month = new Date(now3).toISOString().slice(0, 7);
  return { key: `app/${network}/${where.host}/${month}`, value: { v: 1, network, url: where.origin, name, at: now3 } };
}
var RELAY_SCORES_PAYLOAD_TYPE = "pp-relay-scores";
var RELAY_SCORE_SHARE_MS = 10 * 6e4;
var PeerPigeonNode = class _PeerPigeonNode {
  constructor(options = {}) {
    this.storage = null;
    this.serverLink = null;
    this.linking = null;
    this.storageUserId = "";
    this.openedStorages = /* @__PURE__ */ new Set();
    this.callbacks = {};
    this.started = false;
    this.relayScoreTimer = null;
    this.useServers = false;
    /** Swarm messages (BLOB_SWARM_TYPE) go here, not to the app's 'message' listeners. */
    this.swarmHandler = null;
    this.mediaStreams = null;
    this.fileShares = null;
    this.relayPausedNow = false;
    this.relayPauseListeners = /* @__PURE__ */ new Set();
    const { gossip = {}, crypto: crypto2 = {}, storage = false, listApp = false, ...meshOptions } = options;
    this.listAppOption = listApp;
    this.mesh = new PartialMesh(meshOptions);
    this.gossip = new GossipProtocol(this.mesh, gossip);
    this.storageOptions = storage;
    const { signalingServer, signalingServers, automaticSignalingServer, relayDirectory, iceServers } = meshOptions;
    this.signalingOptions = { signalingServer, signalingServers, automaticSignalingServer, relayDirectory, iceServers };
    const meshReaches = (peerId) => {
      if (!this.gossip.canRouteDirect(peerId)) return false;
      if (this.mesh.getConnectedPeers().includes(peerId)) return true;
      const hops = this.mesh.getHopDistance(peerId);
      return hops != null && hops > 0;
    };
    this.mesh.setMeshSignaling({
      canRoute: (peerId) => meshReaches(peerId),
      send: (envelope) => {
        const to = String(envelope?.to ?? "").trim();
        if (!to || !meshReaches(to)) return false;
        return this.gossip.sendDirect(to, { __ppType: MESH_SIGNAL_PAYLOAD_TYPE, envelope }) !== null;
      }
    });
    if (crypto2 === false) {
      this.crypto = null;
    } else {
      const networkId = String(meshOptions.networkId ?? meshOptions.sessionId ?? "peerpigeon").trim();
      const sessionId = String(meshOptions.sessionId ?? "default-session").trim();
      this.crypto = new PeerPigeonCryptoProtocol(this.mesh, this.gossip, {
        ...crypto2,
        roomId: String(crypto2.roomId ?? `${networkId}:${sessionId}`).trim()
      });
    }
    this.bindComponentEvents();
  }
  async init() {
    return await this.start();
  }
  async start() {
    if (this.started) return;
    this.started = true;
    try {
      if (this.crypto) await this.crypto.init();
      if (this.storageOptions !== false) {
        const userId = String(
          this.storageOptions.userId ?? (this.crypto ? this.crypto.getKeyPair().epub : "")
        ).trim();
        if (!userId) throw new Error("storage.userId is required when crypto is disabled");
        const { userId: _ignoredUserId, servers: useServers = true, ...storageOptions } = this.storageOptions;
        this.storageUserId = userId;
        const config = this.mesh.getConfig();
        this.storage = new PeerPigeonStorage({
          ...storageOptions,
          userId,
          peerId: this.mesh.getClientId() ?? "",
          sessionId: storageOptions.sessionId ?? `${config.networkId}:${config.sessionId}`,
          // Every change this node makes is signed with its key pair, and only signed changes are taken.
          signingKeys: storageOptions.signingKeys !== void 0 ? storageOptions.signingKeys : this.crypto ? { pub: this.crypto.getKeyPair().pub, priv: this.crypto.getKeyPair().priv } : null,
          gossip: this.gossip
        });
        await this.storage.init();
        this.useServers = useServers;
        if (useServers) this.storage.expectServers();
      }
      await this.mesh.init();
      if (this.storage && this.useServers) {
        this.linking = this.linkServers().catch(() => {
        });
        void this.linking.then(() => this.listInDirectory()).catch(() => {
        });
      }
    } catch (error) {
      this.started = false;
      throw error;
    }
  }
  /** The relay this node is signalling through now ('' until it has one). */
  currentRelay() {
    const client = this.mesh.signalingClient;
    return String(client?.currentSignalUrl ?? "");
  }
  /** The relay this node uses, as a person reads it (a direct relay by its name). */
  currentRelayName() {
    return relayDisplayName(this.currentRelay());
  }
  /**
   * One report of what this node has and where it is stuck: runtime, WebRTC, the relay, an ICE check,
   * encryption, storage and peers, with `problems` in plain sentences (spec/mesh.md §10). Never rejects.
   * Safe to paste anywhere: it holds no IP address and no key.
   */
  async diagnose(options = {}) {
    const client = this.mesh.signalingClient;
    let cryptoReady = false;
    try {
      cryptoReady = !!this.crypto && !!this.crypto.getKeyPair()?.pub;
    } catch {
      cryptoReady = false;
    }
    const safe = (fn, fallback) => {
      try {
        return fn();
      } catch {
        return fallback;
      }
    };
    return buildDiagnosis({
      relayUrl: safe(() => this.currentRelay(), ""),
      relayName: safe(() => this.currentRelayName(), ""),
      relayConnected: safe(() => !!client?.isConnected?.(), false),
      relayPaused: this.relayPausedNow,
      cryptoEnabled: !!this.crypto,
      cryptoReady,
      storageEnabled: !!this.storage,
      peerId: safe(() => this.getClientId(), null),
      discovered: safe(() => this.getDiscoveredPeers(), []),
      connected: safe(() => this.getConnectedPeers(), []),
      iceServers: safe(() => this.mesh.getConfig().iceServers ?? null, null),
      started: this.started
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
  async openStorage(sessionId, options = {}) {
    if (this.storageOptions === false || !this.storage) throw new Error("Storage is off, or the node has not started");
    const name = String(sessionId ?? "").trim();
    if (!name) throw new Error("openStorage needs a room name");
    const { userId: _u, servers: _s, gossip: _g, sessionId: _n, dbName, signingKeys: _k, ...base } = this.storageOptions;
    const own = this.crypto ? { pub: this.crypto.getKeyPair().pub, priv: this.crypto.getKeyPair().priv } : null;
    const storage = new PeerPigeonStorage({
      ...base,
      userId: this.storageUserId,
      peerId: this.mesh.getClientId() ?? "",
      sessionId: name,
      dbName: `${String(dbName ?? "peerpigeon-storage-v1")}:${name}`,
      signingKeys: options.signingKeys !== void 0 ? options.signingKeys : own,
      ...options.owner ? { owner: options.owner } : {},
      ...options.search !== void 0 ? { search: options.search } : {},
      ...options.proofs !== void 0 ? { proofs: options.proofs } : {},
      ...options.qpubOf !== void 0 ? { qpubOf: options.qpubOf } : {},
      gossip: this.gossip
    });
    await storage.init();
    this.openedStorages.add(storage);
    if (this.useServers) {
      storage.expectServers();
      void (this.linking ?? Promise.resolve()).then(() => {
        if (this.serverLink) return storage.attachServers(this.serverLink);
      }).catch(() => {
      });
    }
    return storage;
  }
  /**
   * List this app in the mesh's directory (APPS_ROOM), only if the app asked (spec/storage.md §13): one record
   * a month per network and site, written by the first visitor who finds none (a record belongs to whoever
   * wrote it first). Browsers on https sites only: not a local or test address, not Node.
   */
  async listInDirectory() {
    if (!this.listAppOption || !this.storage || !this.serverLink) return;
    const g = globalThis;
    const listing = appListing(this.listAppOption, { where: g.location, title: g.document?.title, storage: true }, String(this.mesh.getConfig().networkId ?? ""));
    if (!listing) return;
    const mark = `peerpigeon:listed:${listing.key}`;
    const store = g.localStorage;
    try {
      if (store?.getItem(mark)) return;
    } catch {
    }
    const until = Date.now() + 3e4;
    while (!await this.serverLink.hasServers().catch(() => false) && Date.now() < until) await new Promise((r) => setTimeout(r, 1e3));
    const room = await this.openStorage(APPS_ROOM);
    try {
      const there = await room.retrieve("public", listing.key, { timeoutMs: 5e3 }).catch(() => null);
      if (!there) await room.put("public", listing.key, listing.value, { waitForServers: true });
      try {
        store?.setItem(mark, String(Date.now()));
      } catch {
      }
    } finally {
      await room.close().catch(() => {
      });
      this.openedStorages.delete(room);
    }
  }
  /** This node as the storage link's swarm uses it: reserved direct messages to linked neighbours only. */
  swarmHost() {
    return {
      getConnectedPeers: () => this.mesh.getConnectedPeers(),
      sendDirect: (peerId, data) => {
        try {
          return this.gossip.sendDirect(peerId, data, { connectedOnly: true }) !== null;
        } catch {
          return false;
        }
      },
      sendBytes: (peerId, meta, bytes) => this.mesh.sendBytes(peerId, meta, bytes),
      onMessage: (handler) => {
        this.swarmHandler = handler;
      },
      onPeerGone: (handler) => {
        this.mesh.on("peer:disconnected", handler);
      }
    };
  }
  /** Whether this node's relay answers now (not only being tried). */
  relayAnswers() {
    const client = this.mesh.signalingClient;
    return !!this.currentRelay() && (client?.isConnected?.() ?? true);
  }
  async linkServers() {
    const until = Date.now() + 3e4;
    while (!this.relayAnswers() && Date.now() < until && this.storage) await new Promise((r) => setTimeout(r, 200));
    if (!this.storage || this.serverLink) return;
    const relay = this.currentRelay();
    const signaling = relay ? { ...this.signalingOptions, signalingServer: relay, signalingServers: [relay], automaticSignalingServer: false } : this.signalingOptions;
    this.serverLink = new StorageServerLink(_PeerPigeonNode.serverScopeNode(signaling, { dialRoles: [] }));
    const role = this.getConfig().role;
    this.serverLink.role = typeof role === "string" && role ? role : null;
    this.serverLink.swarm(this.swarmHost());
    await this.storage.attachServers(this.serverLink);
    await this.serverLink.start();
    if (this.relayPausedNow) this.serverLink.pauseRelay();
  }
  getConfig() {
    return this.mesh.getConfig();
  }
  updateConfig(patch) {
    return this.mesh.updateConfig(patch);
  }
  getGraphSnapshot() {
    return this.mesh.getGraphSnapshot();
  }
  getPeerCapacity(peerId) {
    return this.mesh.getPeerCapacity(peerId);
  }
  getPeerCapacities() {
    return this.mesh.getPeerCapacities();
  }
  getXorDistance(peerId, fromPeerId) {
    return this.mesh.getXorDistance(peerId, fromPeerId ?? this.mesh.getClientId());
  }
  getHopDistance(peerId) {
    return this.mesh.getHopDistance(peerId);
  }
  getCecrConfig() {
    return this.gossip.getCecrConfig();
  }
  getCecrState() {
    return this.gossip.getCecrState();
  }
  getClientId() {
    return this.mesh.getClientId();
  }
  getConnectedPeers() {
    return this.mesh.getConnectedPeers();
  }
  /**
   * A direct message with bytes to a linked neighbour, in one binary frame: it arrives as a 'message'
   * (kind 'direct') whose data is `meta` with `bytes` added. Only to a peer that reads them (one that
   * asked for bytes); false when it can't go (not linked: send without bytes instead).
   */
  sendBytes(peerId, meta, bytes) {
    return this.mesh.sendBytes(peerId, meta, bytes);
  }
  /** Bytes waiting in the data channel to a linked neighbour (its send buffer); null when not visible. */
  sendBuffered(peerId) {
    return this.mesh.sendBuffered(peerId);
  }
  getLinkLog() {
    return this.mesh.getLinkLog();
  }
  getDiscoveredPeers() {
    return this.mesh.getDiscoveredPeers();
  }
  /**
   * Files shared in the room, peer to peer: share a file, list the room's, download one from the peers
   * that have it (checked piece by piece against its ID). Relays never carry them. Made on first use.
   */
  get files() {
    if (!this.fileShares) this.fileShares = new FileShares(this);
    return this.fileShares;
  }
  /**
   * Media streams in the room, with peers as forwarders (a virtual SFU): publish a camera track, watch a
   * stream. Video goes over side channels on the peers' own links; relays never carry it. Made on first use.
   */
  get media() {
    if (!this.mediaStreams) this.mediaStreams = new MediaStreams(this);
    return this.mediaStreams;
  }
  /** Another data channel on the WebRTC link to a neighbour (see PartialMesh.openSideChannel). */
  openSideChannel(peerId, name, init) {
    return this.mesh.openSideChannel(peerId, name, init);
  }
  /** The role a relay listed this peer with, or null. */
  getPeerRole(peerId) {
    return this.mesh.getPeerRole(peerId);
  }
  /** Dial this peer now, whatever its role. */
  connectToPeer(peerId) {
    this.mesh.connectToPeer(peerId);
  }
  getActiveSignalingPeers() {
    return this.mesh.getActiveSignalingPeers();
  }
  /**
   * Leave the relays without leaving the mesh: this node's relay socket is closed, and its storage
   * link's, and none is opened again until resumeRelay(). Open peer links (and the storage servers
   * already linked) stay; peers this one reaches through the mesh can still be dialed, but nobody new
   * finds the room. For showing what a room does when its relays are gone.
   */
  pauseRelay() {
    this.relayPausedNow = true;
    const adapter = this.mesh.signalingClient;
    const paused = adapter?.pauseSignaling?.() === true;
    this.serverLink?.pauseRelay();
    this.emitRelayPaused();
    return paused;
  }
  /** Back to the relays after pauseRelay(). */
  resumeRelay() {
    if (!this.relayPausedNow) return false;
    this.relayPausedNow = false;
    const adapter = this.mesh.signalingClient;
    const resumed = adapter?.resumeSignaling?.() === true;
    this.serverLink?.resumeRelay();
    this.emitRelayPaused();
    return resumed;
  }
  /** Whether pauseRelay() is in force. */
  relayPaused() {
    return this.relayPausedNow;
  }
  emitRelayPaused() {
    for (const l of this.relayPauseListeners) {
      try {
        l(this.relayPausedNow);
      } catch {
      }
    }
  }
  /** Told when pauseRelay() or resumeRelay() takes effect. Returns a function that stops it. */
  onRelayPaused(listener) {
    this.relayPauseListeners.add(listener);
    return () => {
      this.relayPauseListeners.delete(listener);
    };
  }
  getGlobalPeers() {
    return this.mesh.getGlobalPeers();
  }
  broadcast(data, metadata = {}, options = {}) {
    return this.gossip.broadcast(data, metadata, options);
  }
  broadcastReliable(data, metadata = {}, options = {}) {
    return this.gossip.broadcastReliable(data, metadata, options);
  }
  sendDirect(peerId, data) {
    return this.gossip.sendDirect(peerId, data);
  }
  getDeliveryStatus(messageId) {
    return this.gossip.getDeliveryStatus(messageId);
  }
  getAggregateDeliveryStatus(messageId) {
    return this.gossip.getAggregateDeliveryStatus(messageId);
  }
  async broadcastEncrypted(plaintext, metadata = {}, options = {}) {
    if (!this.crypto) throw new Error("Crypto is disabled for this node");
    return await this.crypto.broadcastEncrypted(plaintext, metadata, options);
  }
  async broadcastEncryptedReliable(plaintext, metadata = {}, options = {}) {
    return await this.broadcastEncrypted(plaintext, metadata, { ...options, trackDelivery: true });
  }
  async sendEncryptedDirect(peerId, plaintext, timeoutMs) {
    if (!this.crypto) throw new Error("Crypto is disabled for this node");
    return await this.crypto.sendEncryptedDirect(peerId, plaintext, timeoutMs);
  }
  /**
   * This peer's identity, secret keys included: what makes it the owner of its
   * records. Kept in this browser between visits; give it as crypto.keyPair on
   * another device (or after clearing the browser) to be the same person there.
   */
  getKeyPair() {
    if (!this.crypto) throw new Error("Crypto is disabled for this node");
    return this.crypto.getKeyPair();
  }
  getPublicKey(peerId) {
    return this.crypto?.getPublicKey(peerId) ?? null;
  }
  getKnownPeerKeys() {
    return this.crypto?.getKnownPeerKeys() ?? [];
  }
  requestPeerKey(peerId) {
    if (!this.crypto) throw new Error("Crypto is disabled for this node");
    this.crypto.requestPeerKey(peerId);
  }
  waitForPeerKey(peerId, timeoutMs) {
    if (!this.crypto) return Promise.reject(new Error("Crypto is disabled for this node"));
    return timeoutMs === void 0 ? this.crypto.waitForPeerKey(peerId) : this.crypto.waitForPeerKey(peerId, timeoutMs);
  }
  recoverAfterInactivity(reason) {
    this.mesh.recoverAfterInactivity(reason);
  }
  on(event, callback) {
    const callbacks = this.callbacks[event];
    if (callbacks) callbacks.add(callback);
    else this.callbacks[event] = /* @__PURE__ */ new Set([callback]);
  }
  off(event, callback) {
    this.callbacks[event]?.delete(callback);
  }
  /** This node's link to the storage servers (null with storage off, or storage.servers false). */
  get storageServers() {
    return this.serverLink;
  }
  /**
   * A pages store (src/pages.ts): a sorted key/value store of any size with full text search, its pages kept on
   * the storage servers. name: which pages store (every device that opens the name opens the same one);
   * passphrase: encrypt it on this device (readers need the same one). Needs storage servers.
   */
  async openPages(name, options = {}) {
    const room = await this.openStorage(`pages:${String(name ?? "").trim()}`);
    const until = Date.now() + 2e4;
    while (!this.serverLink && Date.now() < until) await new Promise((r) => setTimeout(r, 200));
    if (!this.serverLink) throw new Error("A pages store needs storage servers, and none are linked");
    return new PeerPigeonPages(room, this.serverLink, { ...options, name }).load();
  }
  /**
   * A node in the storage servers' scope, on the same relays as this one: for
   * a server (role 'storage', dialing other servers) or a peer's link to them.
   */
  static serverScopeNode(signaling, options = {}) {
    const defined = Object.fromEntries(Object.entries(signaling).filter(([, v]) => v !== void 0));
    return new _PeerPigeonNode({
      ...defined,
      networkId: STORAGE_SERVER_NETWORK,
      sessionId: STORAGE_SERVER_ROOM,
      minPeers: options.minPeers ?? 0,
      maxPeers: options.maxPeers ?? 8,
      role: options.role ?? null,
      dialRoles: options.dialRoles ?? [],
      crypto: false,
      storage: false
    });
  }
  /** A storage server on the same relays as this node's settings (see storage-servers.ts). */
  static storageServer(signaling = {}, store, options) {
    return new StorageServer(
      _PeerPigeonNode.serverScopeNode(signaling, { role: STORAGE_SERVER_ROLE, dialRoles: [STORAGE_SERVER_ROLE], maxPeers: 32, minPeers: 0 }),
      store,
      options
    );
  }
  async destroy() {
    if (this.relayScoreTimer) {
      clearInterval(this.relayScoreTimer);
      this.relayScoreTimer = null;
    }
    for (const opened of this.openedStorages) await opened.close().catch(() => {
    });
    this.openedStorages.clear();
    if (this.serverLink) {
      await this.serverLink.close();
      this.serverLink = null;
    }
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
    if (flushMs > 0) await new Promise((resolve) => setTimeout(resolve, flushMs));
    for (const callbacks of Object.values(this.callbacks)) callbacks?.clear();
  }
  bindComponentEvents() {
    this.mesh.on("mesh:ready", () => this.emit("ready", void 0));
    this.mesh.on("peer:connected", (peerId) => this.emit("peerConnected", peerId));
    this.mesh.on("peer:disconnected", (peerId) => this.emit("peerDisconnected", peerId));
    this.mesh.on("mesh:graph", (snapshot) => this.emit("graphChanged", snapshot));
    this.mesh.on("mesh:capacity", (capacities) => this.emit("capacityChanged", capacities));
    this.mesh.on("signaling:connected", ({ clientId }) => this.storage?.setPeerId(clientId));
    this.mesh.on("signaling:error", (error) => this.emitError(error));
    this.mesh.on("peer:error", ({ error }) => this.emitError(error));
    this.gossip.on("messageReceived", ({ message, local, fromPeer }) => {
      if (this.isReservedPayload(message.data)) return;
      this.emit("message", {
        kind: "broadcast",
        data: message.data,
        encrypted: false,
        local,
        fromPeerId: fromPeer ?? message.sender,
        messageId: message.id,
        hops: message.hops,
        message
      });
    });
    const shareRelayScores = (peerId) => {
      const scores = this.mesh.getRelayScores().ownScores();
      if (scores.length === 0) return;
      try {
        this.gossip.sendDirect(peerId, { __ppType: RELAY_SCORES_PAYLOAD_TYPE, scores }, { connectedOnly: true });
      } catch {
      }
    };
    this.mesh.on("peer:connected", (peerId) => shareRelayScores(peerId));
    this.relayScoreTimer = setInterval(() => {
      for (const peerId of this.mesh.getConnectedPeers()) shareRelayScores(peerId);
    }, RELAY_SCORE_SHARE_MS);
    this.relayScoreTimer.unref?.();
    this.gossip.on("directMessageReceived", ({ message }) => {
      if (isMeshSignalPayload(message.data)) {
        this.mesh.receiveMeshSignal(message.from, message.data.envelope);
        return;
      }
      const relayScores = message.data;
      if (relayScores && typeof relayScores === "object" && relayScores.__ppType === RELAY_SCORES_PAYLOAD_TYPE) {
        if (Array.isArray(relayScores.scores)) this.mesh.getRelayScores().mergeShared(message.from, relayScores.scores);
        return;
      }
      if (message.data?.__ppType === BLOB_SWARM_TYPE) {
        this.swarmHandler?.(message.from, message.data);
        return;
      }
      if (this.isReservedPayload(message.data)) return;
      this.emit("message", {
        kind: "direct",
        data: message.data,
        encrypted: false,
        local: false,
        fromPeerId: message.from,
        messageId: message.id,
        hops: message.hops,
        message
      });
    });
    this.mesh.on("peer:bytes", ({ peerId, meta, bytes }) => {
      if (meta?.__ppType === BLOB_SWARM_TYPE) {
        this.swarmHandler?.(peerId, { ...meta, bytes });
        return;
      }
      this.emit("message", { kind: "direct", data: { ...meta, bytes }, encrypted: false, local: false, fromPeerId: peerId, messageId: "", hops: 0, message: null });
    });
    this.gossip.on("deliveryProgress", (status) => this.emit("deliveryProgress", status));
    this.gossip.on("deliveryComplete", (status) => this.emit("deliveryComplete", status));
    this.gossip.on("deliveryTimeout", (status) => this.emit("deliveryTimeout", status));
    this.gossip.on("aggregateProgress", (status) => this.emit("aggregateProgress", status));
    this.gossip.on("aggregateSettled", (status) => this.emit("aggregateSettled", status));
    this.gossip.on("cecrStateChanged", (state) => this.emit("cecrStateChanged", state));
    this.crypto?.on("keyDiscovered", (key) => this.emit("keyDiscovered", key));
    this.crypto?.on("encryptedBroadcastReceived", ({ plaintext, message, local, fromPeer }) => {
      this.emit("message", {
        kind: "broadcast",
        data: plaintext,
        encrypted: true,
        local,
        fromPeerId: fromPeer ?? message.sender,
        messageId: message.id,
        hops: message.hops,
        message
      });
    });
    this.crypto?.on("encryptedDirectReceived", ({ plaintext, message }) => {
      this.emit("message", {
        kind: "direct",
        data: plaintext,
        encrypted: true,
        local: false,
        fromPeerId: message.from,
        messageId: message.id,
        hops: message.hops,
        message
      });
    });
    this.crypto?.on("error", (error) => this.emitError(error));
  }
  isReservedPayload(data) {
    if (PeerPigeonCryptoProtocol.isProtocolPayload(data)) return true;
    if (!data || typeof data !== "object") return false;
    const type = data.__ppType;
    return typeof type === "string" && (type.startsWith("pp-storage-") || type.startsWith("pp-signal-") || type.startsWith("pp-relay-") || type.startsWith("pp-media-") || type.startsWith("pp-files-") || type.startsWith("pp-blob-"));
  }
  emitError(error) {
    this.emit("error", error instanceof Error ? error : new Error(String(error)));
  }
  emit(event, data) {
    for (const callback of this.callbacks[event] ?? []) {
      try {
        callback(data);
      } catch {
      }
    }
  }
};
var index_default = PartialMesh;
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  APPS_ROOM,
  BLOB_SWARM_TYPE,
  DEFAULT_CLOSE_SIGNALING_RELAY_COUNT,
  DEFAULT_SIGNALING_SERVERS,
  FileShares,
  GossipProtocol,
  IndexedDbBlobCache,
  MAX_BLOB_BYTES,
  MESH_SIGNAL_PAYLOAD_TYPE,
  MediaStreams,
  MemoryBlobCache,
  MemoryRoomStatsStore,
  MemoryServerRecordStore,
  NEGOTIATION_ACTIVE_ICE_DEADLINE_MS,
  NEGOTIATION_DEAD_TRANSPORT_DEADLINE_MS,
  NEGOTIATION_OFFER_DEADLINE_MS,
  PartialMesh,
  PeerPigeonCryptoProtocol,
  PeerPigeonNode,
  PeerPigeonPages,
  PeerPigeonStorage,
  RELAY_CANDIDATES,
  RELAY_SCORE_STORAGE_KEY,
  RELAY_SWITCH_MARGIN,
  RELAY_VIRTUAL_IDS,
  RelayScoreBook,
  RoomStats,
  STORAGE_REPLICAS,
  STORAGE_SERVER_NETWORK,
  STORAGE_SERVER_ROLE,
  STORAGE_SERVER_ROOM,
  StorageServer,
  StorageServerLink,
  WroteBook,
  WroteList,
  appListing,
  blobAddress,
  checkIce,
  chooseRelays,
  clearRememberedLocalRelays,
  directRelaySupported,
  discoverClosestSignalingServer,
  discoverClosestSignalingServers,
  discoverSignalingRelays,
  ensureNodeWebRtc,
  grantText,
  isHealthy,
  isMeshSignalPayload,
  openBlob,
  ownedRoomOf,
  packPoints,
  pagesTerm,
  pagesWords,
  rankSignalingServersByDistance,
  reachableFromThisPage,
  relayDisplayName,
  relayNameOf,
  relayScore,
  revokeText,
  roomRoutingKey,
  sealBlob,
  selectClosestSignalingServer,
  sha1Hex,
  statsText,
  unpackPoints,
  validRoom,
  visitorOf,
  webRtcSource,
  withoutAddresses,
  wroteHash,
  wroteRoomOf,
  wroteRootOf,
  wroteSlotKey,
  wroteSlotOf,
  wroteTag
});
