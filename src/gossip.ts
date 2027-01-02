import { sha1Hex } from './sha1.js';
import { signAsPeer, signedByPeer, type SigningIdentity } from './peer-sign.js';

export type GossipProtocolOptions = {
  /** Maximum number of re-propagation hops for a message. */
  maxHops?: number;
  /** Maximum hops for a direct/routed message before it is dropped. Default 256. */
  maxDirectHops?: number;
  /** Relative weight of coordinate-space distance in CECR hybrid routing (0..1). */
  cecrCoordinateWeight?: number;
  /** Maximum age of extrema snapshot before coordinate weight is reduced. */
  cecrExtremaMaxAgeMs?: number;
  /** @deprecated CECR v1 uses readiness gating instead of a claimed drift threshold. */
  cecrMaxAcceptedDrift?: number;
  /** Require canonical global-set/extrema agreement across connected peers before coordinate routing. */
  cecrRequireConsensus?: boolean;
  /** Consecutive state rounds required before coordinate routing. Default 3. */
  cecrConvergenceRounds?: number;
  /** Default deadline for opt-in tracked gossip delivery. Default 30 seconds. */
  deliveryTimeoutMs?: number;
  /** @deprecated Initial targeted repair is immediate; retained for API compatibility. */
  deliveryRepairDelayMs?: number;
  /** Minimum delay between repeated repair attempts for the same target. Default 5 seconds. */
  deliveryRepairIntervalMs?: number;
  /** Maximum recent broadcast IDs advertised per epidemic anti-entropy summary. Default 256. */
  antiEntropySummarySize?: number;
  /** Maximum missing broadcasts requested or served per anti-entropy exchange. Default 64. */
  antiEntropyRequestSize?: number;
  /**
   * Learn routes from broadcasts (CECR v1.2, Section 8.5): a broadcast that
   * arrives proves the link it came over leads back to its sender, and a
   * small route ack sent back up the broadcast's path proves the forward
   * links. Direct messages try a fresh learned route before the greedy
   * order. Default true.
   */
  learnRoutes?: boolean;
  /** How long a learned route stays usable. Default 30 seconds. */
  learnedRouteMaxAgeMs?: number;
};

export type CecrConfigSnapshot = {
  protocol: 'cecr/1';
  configId: string;
  idWidthBits: 256;
  hashProfile: 'fnv1a64-compat';
  signatureProfile: 'unsigned-partial';
  coordinateWeightNumerator: number;
  coordinateWeightDenominator: number;
  extremaMaxAgeMs: number;
  requireConsensus: boolean;
  maxDirectHops: number;
  membershipLeaseMs: number;
  membershipGossipIntervalMs: number;
  membershipTombstoneRetentionMs: number;
  membershipClockSkewMs: number;
  convergenceRounds: number;
  xorBucketRedundancy: 1;
};

export type CecrOverlaySnapshot = {
  xorBucketCoverage: boolean;
  coordinateAdjacency: boolean;
  missingXorBuckets: number[];
  missingCoordinatePeerIds: string[];
  degraded: boolean;
};

export type CecrStateSnapshot = {
  protocol: 'cecr/1';
  conformance: 'partial';
  configId: string;
  peerId: string | null;
  livePeerIds: string[];
  viewId: string;
  viewStableForMs: number;
  requiredStableForMs: number;
  size: number;
  /** Largest fresh CECR/aggregate observation of total live network size. */
  networkSizeEstimate: number;
  minHex: string | null;
  maxHex: string | null;
  coordinateReady: boolean;
  connectedDegree: number;
  fanout: number;
  membershipRecords: Array<{
    peerId: string;
    incarnation: number;
    sequence: number;
    state: 'alive' | 'left';
    issuedAt: number;
    validUntil: number | null;
  }>;
  membershipEquivocations: string[];
  overlay: CecrOverlaySnapshot;
  limitations: string[];
};

export type GossipBroadcastOptions = {
  /** Track delivery to the canonical known-peer snapshot captured at send time. */
  trackDelivery?: boolean;
  /**
   * Confirm reach with a reverse convergecast. Each peer reports one aggregate
   * subtree count to its first-arrival parent; no peer list or per-peer bitset
   * is attached to the message or collected by the sender.
   */
  aggregateDelivery?: boolean;
  /** Override the deadline for this message's initial dissemination and delivery inference. */
  deliveryTimeoutMs?: number;
};

export type GossipDeliveryStatus = {
  messageId: string;
  sender: string;
  membershipHash: string;
  audiencePeerIds: string[];
  deliveredPeerIds: string[];
  pendingPeerIds: string[];
  audienceCount: number;
  deliveredCount: number;
  complete: boolean;
  timedOut: boolean;
  createdAt: number;
  updatedAt: number;
  deadlineAt: number;
};

export type GossipAggregateDeliveryStatus = {
  messageId: string;
  sender: string;
  /** Confirmed remote holders, excluding the sender. */
  confirmedPeerCount: number;
  /** Larger of current CECR membership and confirmed holders. */
  inferredAudienceCount: number;
  /** Deepest first-arrival hop represented by the aggregate. */
  maxConfirmedHops: number;
  /** True when the current dissemination tree has returned every branch. */
  settled: boolean;
  createdAt: number;
  updatedAt: number;
  deadlineAt: number;
};

type GossipDeliveryEnvelope = {
  setHash: string;
  size: number;
  bits: string;
  deadlineAt: number;
};

type GossipDeliveryReceipt = GossipDeliveryEnvelope & {
  messageId: string;
  sender: string;
};

type GossipAggregateEnvelope = {
  protocol: 'gossip-echo/1';
  deadlineAt: number;
};

export type GossipSpreadEnvelope = {
  protocol: 'gossip-spread/1';
  /** Initial CECR membership view. Payload repair is invalid after this view changes. */
  setHash: string;
  size: number;
  /** Hard cutoff after which this payload must never be replayed. */
  deadlineAt: number;
};

export type GossipMessage = {
  id: string;
  timestamp: number;
  hops: number;
  maxHops: number;
  sender: string | null;
  data: unknown;
  metadata: Record<string, unknown>;
  type: 'gossip';
  /** Bounded first-arrival route trace for diagnostics. */
  path?: string[];
  /** When each peer on the path sent it on (ms since epoch, its own clock), bounded like path. */
  sentAt?: number[];
  /**
   * How long the message has been on its way, in ms, from local measurements
   * only: at each hop the time it waited in that peer plus half the round
   * trip of the link it then crossed. Unlike receivedAt - timestamp it does
   * not depend on the sender's and receiver's clocks agreeing.
   */
  transitMs?: number;
  spread?: GossipSpreadEnvelope;
  delivery?: GossipDeliveryEnvelope;
  aggregate?: GossipAggregateEnvelope;
  /** The sender's public key (its peer ID is a hash of it) and its signature over what does not change on the way. */
  senderKey?: string;
  sig?: string;
};

/** CECR v1.2 route ack: peers that received broadcast `id`, with their hop distance from the receiver of this frame. */
export type RouteAckMessage = {
  type: 'route-ack';
  id: string;
  reached: Array<[string, number]>;
};

export type DirectMessage = {
  id: string;
  type: 'direct';
  from: string;
  to: string;
  data: unknown;
  hops: number;
  maxHops: number;
  timestamp: number;
  /** Bounded routed path, including source and current destination. */
  path?: string[];
  originConfigId?: string;
  originViewId?: string;
  /** The sender's public key (its peer ID is a hash of it) and its signature over what does not change on the way. */
  fromKey?: string;
  sig?: string;
};

type CecrStateMessage = {
  id: string;
  type: 'cecr-state';
  from: string;
  timestamp: number;
  setHash: string;
  minHex: string;
  maxHex: string;
  size: number;
  networkSizeEstimate?: number;
  networkSizeObservedAt?: number;
  protocol?: 'cecr/1';
  configId?: string;
  viewId?: string;
};

type CecrDeliveryStateMessage = {
  id: string;
  type: 'cecr-dr';
  from: string;
  timestamp: number;
  protocol: 'cecr-dr/1';
  receipts: GossipDeliveryReceipt[];
};

type GossipAggregateMessage = {
  id: string;
  type: 'gossip-echo';
  protocol: 'gossip-echo/1';
  messageId: string;
  sender: string;
  from: string;
  timestamp: number;
  /** Cumulative unique first-arrival subtree size, including the child. */
  confirmedTotal: number;
  maxHops: number;
  settled: boolean;
};

type GossipAntiEntropyMessage = {
  id: string;
  type: 'gossip-ae';
  protocol: 'gossip-ae/1';
  from: string;
  timestamp: number;
  mode: 'summary' | 'request';
  messageIds: string[];
};

export type GossipStats = {
  totalMessagesTracked: number;
  recentMessages: Array<{
    id: string;
    timestamp: number;
    sender: string | null;
    hops: number;
    age: number;
  }>;
  connectedPeers: number;
  discoveredPeers: number;
};

interface MeshLike {
  on(event: 'peer:data', handler: (data: { peerId: string; data: any }) => void): void;
  on(event: 'peer:connected' | 'peer:disconnected', handler: (peerId: string) => void): void;
  getClientId(): string | null;
  /** This peer's identity (its peer ID is a hash of its key): it signs what this peer originates. */
  getPeerIdentity?(): SigningIdentity | null;
  /** 'transition' (default): unsigned messages from peers that have never signed are still taken. */
  getIdentityMode?(): 'transition' | 'required';
  getConnectedPeers(): string[];
  /** Smoothed round trip of the link to a neighbour, ms; null when not measured yet. */
  getLinkRttMs?(peerId: string): number | null;
  getDiscoveredPeers(): string[];
  getGlobalPeers(): string[];
  getCecrMembershipConfig?(): {
    leaseMs: number;
    gossipIntervalMs: number;
    tombstoneRetentionMs: number;
    clockSkewMs: number;
  };
  getCecrMembershipRecords?(): Array<{
    peerId: string;
    incarnation: number;
    sequence: number;
    state: 'alive' | 'left';
    issuedAt: number;
    validUntil: number | null;
  }>;
  getCecrMembershipEquivocations?(): string[];
  send(peerId: string, data: string | ArrayBuffer | ArrayBufferView): void;
}

type GossipEvents = {
  messageReceived: (data: { message: GossipMessage; local: boolean; fromPeer?: string; receivedAt: number }) => void;
  peerConnected: (data: { peerId: string }) => void;
  peerDisconnected: (data: { peerId: string }) => void;
  directMessageReceived: (data: { message: DirectMessage }) => void;
  deliveryProgress: (status: GossipDeliveryStatus) => void;
  deliveryComplete: (status: GossipDeliveryStatus) => void;
  deliveryTimeout: (status: GossipDeliveryStatus) => void;
  aggregateProgress: (status: GossipAggregateDeliveryStatus) => void;
  aggregateSettled: (status: GossipAggregateDeliveryStatus) => void;
  cecrStateChanged: (state: CecrStateSnapshot) => void;
};

type CecrExtrema = {
  min: bigint;
  max: bigint;
  updatedAtMs: number;
  size: number;
  setHash: string;
};

type CecrRemoteState = {
  configId: string;
  viewId: string;
  setHash: string;
  min: bigint;
  max: bigint;
  size: number;
  networkSizeEstimate: number;
  networkSizeObservedAt: number;
  updatedAtMs: number;
  matchingRounds: number;
};

type GossipDeliveryState = {
  messageId: string;
  sender: string;
  setHash: string;
  size: number;
  bits: Uint8Array;
  peerIds: string[] | null;
  message: GossipMessage | null;
  createdAt: number;
  updatedAt: number;
  deadlineAt: number;
  completedAt: number | null;
  timedOut: boolean;
  lastStatusSignature: string;
  repairAttemptsByPeer: Map<string, { attempts: number; lastAttemptAt: number }>;
};

type GossipAggregateChildState = {
  confirmedTotal: number;
  maxHops: number;
  settled: boolean;
};

type GossipAggregateState = {
  messageId: string;
  sender: string;
  parentPeerId: string | null;
  localHops: number;
  children: Map<string, GossipAggregateChildState>;
  confirmedTotal: number;
  maxHops: number;
  settled: boolean;
  createdAt: number;
  updatedAt: number;
  deadlineAt: number;
  lastSentSignature: string;
  lastStatusSignature: string;
  settledEmitted: boolean;
};

/** A direct message longer than this (as sent, in characters) is large (mesh spec §4.4). */
const LARGE_DIRECT_CHARS = 16 * 1024;
/** Most paths its sender gives it: with a known way to the target, and with none. */
const LARGE_DIRECT_PATHS = { known: 2, unknown: 5 };

const RELIABLE_REPAIR_TYPE = 'pp-gossip-repair-v1';
const GOSSIP_AGGREGATE_PROTOCOL = 'gossip-echo/1';
const CECR_ID_WIDTH_BITS = 256;
const CECR_ID_HEX_LENGTH = CECR_ID_WIDTH_BITS / 4;
const CECR_ID_MAX = (1n << BigInt(CECR_ID_WIDTH_BITS)) - 1n;
const CECR_WEIGHT_DENOMINATOR = 1_000_000;
const MAX_RECEIPT_DELTAS_PER_SYNC = 32;
const MAX_DELIVERY_PEERS = 4096;
const MAX_REPAIR_ATTEMPTS_PER_TARGET = 3;
const DEFAULT_ANTI_ENTROPY_SUMMARY_SIZE = 256;
const DEFAULT_ANTI_ENTROPY_REQUEST_SIZE = 64;
const MAX_ROUTE_TRACE_PEERS = 32;
// Route acks (CECR v1.2): how long a peer gathers acks for one broadcast
// before sending them up in one frame, and the most peers in one frame.
const ROUTE_ACK_BATCH_MS = 150;
const ROUTE_ACK_MAX_PEERS = 128;
/**
 * GossipProtocol
 *
 * A small, application-level gossip/epidemic message propagation helper.
 *
 * - De-duplicates messages by `id`
 * - Re-broadcasts unseen messages to connected peers until `maxHops`
 * - Repairs missed broadcasts only during their bounded initial CECR spread
 */
export class GossipProtocol {
  private mesh: MeshLike;
  private messageLog: Map<string, { timestamp: number; sender: string | null; hops: number }> = new Map();
  private readonly maxTrackedMessages = 12_000;
  private readonly maxTrackedDirectIds = 12_000;
  // Retained copies exist so a late peer can be repaired. A count bound alone
  // let a node that publishes large records every few seconds hold hundreds
  // of megabytes of payload copies inside the retention window. Retention is
  // bounded in bytes, and a payload past the per-message bound is not
  // retained at all: the storage layer repairs records itself.
  private readonly maxRetainedBytes = 24 * 1024 * 1024;
  private readonly maxRetainedMessageBytes = 256 * 1024;
  private retainedBytes = 0;
  private readonly trackingRetentionMs = 10 * 60_000;
  private antiEntropySummarySize: number;
  private antiEntropyRequestSize: number;
  private maxHops: number;
  private maxDirectHops: number;
  private cecrCoordinateWeight: number;
  private cecrExtremaMaxAgeMs: number;
  private cecrRequireConsensus: boolean;
  private cecrConvergenceRounds: number;
  private cecrViewChangedAtMs: number = Date.now();
  private deliveryTimeoutMs: number;
  private deliveryRepairIntervalMs: number;
  private cecrCurrentExtrema: CecrExtrema | null = null;
  private cecrRemoteStates: Map<string, CecrRemoteState> = new Map();
  private cecrSyncTimer: ReturnType<typeof setInterval> | null = null;
  private trackingCleanupTimer: ReturnType<typeof setInterval> | null = null;
  private seenDirectIds: Map<string, number> = new Map();
  // CECR v1.2 learned routes: compact target id -> the neighbour a recent
  // frame from that target arrived through, and how many hops it took.
  private learnRoutes: boolean;
  private learnedRouteMaxAgeMs: number;
  private learnedRoutes: Map<string, { via: string; hops: number; at: number }> = new Map();
  // Per broadcast: the neighbour it first arrived from (where route acks go)
  // and the acks waiting to be sent there in one frame.
  private routeAckParents: Map<string, { parent: string; at: number; forwarded: Set<string> }> = new Map();
  private pendingRouteAcks: Map<string, { parent: string; reached: Map<string, number>; timer: ReturnType<typeof setTimeout> | null }> = new Map();
  private deliveryStates: Map<string, GossipDeliveryState> = new Map();
  private aggregateStates: Map<string, GossipAggregateState> = new Map();
  private retainedMessages: Map<string, {
    message: GossipMessage;
    retainedAt: number;
    viewId: string;
    viewSize: number;
    replayedTo?: Map<string, number>;
    bytes?: number;
  }> = new Map();
  private dirtyDeliveryReceiptIds: Set<string> = new Set();
  private gossipFanoutCursor = 0;
  private cecrFanoutCursor = 0;
  private antiEntropyFanoutCursor = 0;
  private initialSpreadRepairQueued = false;
  private destroyed = false;
  private callbacks: Partial<Record<keyof GossipEvents, Set<Function>>> = {};
  private peers: Map<string, { connected: boolean; timestamp: number }> = new Map();

  constructor(mesh: MeshLike, options: GossipProtocolOptions = {}) {
    this.mesh = mesh;
    this.maxHops = options.maxHops ?? 5;
    this.maxDirectHops = options.maxDirectHops ?? CECR_ID_WIDTH_BITS;
    this.cecrCoordinateWeight = Math.max(0, Math.min(1, options.cecrCoordinateWeight ?? 0.35));
    this.cecrExtremaMaxAgeMs = Math.max(1_000, options.cecrExtremaMaxAgeMs ?? 20_000);
    this.cecrRequireConsensus = options.cecrRequireConsensus ?? true;
    this.cecrConvergenceRounds = Math.max(1, Math.floor(options.cecrConvergenceRounds ?? 3));
    this.deliveryTimeoutMs = Math.max(2_000, options.deliveryTimeoutMs ?? 30_000);
    this.deliveryRepairIntervalMs = Math.max(1_000, options.deliveryRepairIntervalMs ?? 5_000);
    this.learnRoutes = options.learnRoutes ?? true;
    this.learnedRouteMaxAgeMs = Math.max(1_000, options.learnedRouteMaxAgeMs ?? 30_000);
    this.antiEntropySummarySize = Math.max(
      1,
      Math.min(this.maxTrackedMessages, Math.floor(options.antiEntropySummarySize ?? DEFAULT_ANTI_ENTROPY_SUMMARY_SIZE)),
    );
    this.antiEntropyRequestSize = Math.max(
      1,
      Math.min(this.antiEntropySummarySize, Math.floor(options.antiEntropyRequestSize ?? DEFAULT_ANTI_ENTROPY_REQUEST_SIZE)),
    );
    this.setupMeshListeners();
    this.startCecrSyncLoop();
    this.startTrackingCleanupLoop();
  }

  private setupMeshListeners(): void {
    this.mesh.on('peer:data', ({ peerId, data }) => {
      const parsed = this.tryParseGossipMessage(data);
      if (!parsed) return;
      if (parsed.type === 'direct') {
        this.handleIncomingDirect(parsed as unknown as DirectMessage, peerId);
      } else if (parsed.type === 'cecr-state') {
        this.handleIncomingCecrState(parsed as unknown as CecrStateMessage, peerId);
      } else if (parsed.type === 'cecr-dr') {
        this.handleIncomingCecrDeliveryState(parsed as unknown as CecrDeliveryStateMessage, peerId);
      } else if (parsed.type === 'gossip-echo') {
        this.handleIncomingAggregate(parsed as unknown as GossipAggregateMessage, peerId);
      } else if (parsed.type === 'gossip-ae') {
        this.handleGossipAntiEntropy(parsed as unknown as GossipAntiEntropyMessage, peerId);
      } else if ((parsed as { type: string }).type === 'route-ack') {
        this.handleIncomingRouteAck(parsed as unknown as RouteAckMessage, peerId);
      } else {
        this.handleIncomingMessage(parsed, peerId);
      }
    });

    this.mesh.on('peer:connected', (peerId) => {
      this.peers.set(peerId, { connected: true, timestamp: Date.now() });
      for (const messageId of this.deliveryStates.keys()) {
        this.dirtyDeliveryReceiptIds.add(messageId);
      }
      this.publishCecrState(peerId);
      this.publishGossipAntiEntropy(peerId);
      this.emit('peerConnected', { peerId });
    });

    this.mesh.on('peer:disconnected', (peerId) => {
      this.peers.delete(peerId);
      this.cecrRemoteStates.delete(peerId);
      this.lastSummaryByPeer.delete(peerId);
      this.forgetRoutesVia(peerId);
      this.publishCecrState();
      this.emit('peerDisconnected', { peerId });
    });
  }

  private startCecrSyncLoop(): void {
    if (this.cecrSyncTimer) return;
    this.cecrSyncTimer = setInterval(() => {
      this.maintainTrackedDeliveries();
      this.maintainAggregateDeliveries();
      this.publishCecrState();
      this.publishGossipAntiEntropy();
    }, 2_000);
  }

  private startTrackingCleanupLoop(): void {
    if (this.trackingCleanupTimer) return;
    this.trackingCleanupTimer = setInterval(() => {
      this.maintainTrackedDeliveries();
      this.maintainAggregateDeliveries();
      this.pruneTracking();
    }, 30_000);
  }

  /**
   * Broadcast an application payload using gossip-style re-propagation.
   */
  // ─── Who sent it ──────────────────────────────────────────────────
  // A message names its sender (gossip) or origin (direct); a peer that has an identity signs what it
  // originates and takes such a message only when the peer it names signed it. Hops, paths and delivery
  // bits change on the way and are not signed; everything the sender wrote is.
  private ownIdentity(): SigningIdentity | null {
    const identity = this.mesh.getPeerIdentity?.() ?? null;
    return identity && identity.peerId === this.mesh.getClientId() ? identity : null;
  }

  private static gossipText(m: GossipMessage): string {
    return JSON.stringify(['pp-gossip', 1, m.id, m.timestamp, m.sender, m.maxHops, m.data ?? null, m.metadata ?? {}]);
  }

  private static directText(m: DirectMessage): string {
    return JSON.stringify(['pp-direct', 1, m.id, m.from, m.to, m.timestamp, m.maxHops, m.originConfigId ?? null, m.originViewId ?? null, m.data ?? null]);
  }

  /** Messages refused because the peer they name did not sign them. */
  private forgedMessages = 0;
  getForgedMessageCount(): number {
    return this.forgedMessages;
  }

  /** Peers that have signed: from then on nothing unsigned is taken "from" them. */
  private readonly signers = new Set<string>();

  /**
   * Whether this peer should take a message said to be from `sender`, signed as given. In transition an
   * unsigned one (an older peer's) is taken unless its sender has signed before; a bad signature never is.
   */
  private signatureHolds(sender: string | null | undefined, text: string, sig: unknown, key: unknown): boolean {
    // A peer without an identity of its own (a test harness) neither signs nor asks.
    if (!this.ownIdentity()) return true;
    if (sig === undefined && key === undefined && sender && this.mesh.getIdentityMode?.() !== 'required' && !this.signers.has(sender)) return true;
    if (sender && signedByPeer(sender, text, sig, key)) {
      if (this.signers.size > 10_000) this.signers.clear();
      this.signers.add(sender);
      return true;
    }
    this.forgedMessages += 1;
    return false;
  }

  broadcast(
    data: unknown,
    metadata: Record<string, unknown> = {},
    options: GossipBroadcastOptions = {}
  ): string {
    const sender = this.mesh.getClientId();
    const connected = this.mesh.getConnectedPeers();
    const global = this.mesh.getGlobalPeers?.() ?? connected;
    const networkSize = Math.max(connected.length, global.length, 1);
    const canonicalPeers = this.canonicalPeerSet();
    const timestamp = Date.now();
    const spreadDeadlineAt = timestamp + Math.max(2_000, options.deliveryTimeoutMs ?? this.deliveryTimeoutMs);

    const messageId = this.generateMessageId(sender);
    let delivery: GossipDeliveryEnvelope | undefined;
    let deliveryPeers: string[] | null = null;
    if (options.trackDelivery && sender) {
      deliveryPeers = canonicalPeers;
      const senderIndex = deliveryPeers.indexOf(sender);
      const bits = this.createDeliveryBits(deliveryPeers.length);
      if (senderIndex >= 0) this.setDeliveryBit(bits, senderIndex);
      delivery = {
        setHash: this.canonicalSetHash(deliveryPeers),
        size: deliveryPeers.length,
        bits: this.deliveryBitsToHex(bits),
        deadlineAt: spreadDeadlineAt,
      };
    }
    const aggregate = options.aggregateDelivery && sender
      ? {
          protocol: GOSSIP_AGGREGATE_PROTOCOL as 'gossip-echo/1',
          deadlineAt: spreadDeadlineAt,
        }
      : undefined;

    const message: GossipMessage = {
      id: messageId,
      timestamp,
      hops: 0,
      // Ensure messages can cross long sparse paths (e.g. saturation/rebalance chains).
      maxHops: Math.max(this.maxHops, networkSize * 2),
      sender,
      data,
      metadata,
      type: 'gossip',
      ...(sender ? { path: [this.compactRoutePeerId(sender)] } : {}),
      spread: {
        protocol: 'gossip-spread/1',
        setHash: this.canonicalSetHash(canonicalPeers),
        size: canonicalPeers.length,
        deadlineAt: spreadDeadlineAt,
      },
      ...(delivery ? { delivery } : {}),
      ...(aggregate ? { aggregate } : {}),
    };
    const identity = this.ownIdentity();
    if (identity && sender) {
      message.senderKey = identity.publicKey;
      message.sig = signAsPeer(GossipProtocol.gossipText(message), identity.privateKey);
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
    this.emit('messageReceived', { message, local: true, receivedAt: message.timestamp });

    return message.id;
  }

  /**
   * Broadcast with delivery tracking enabled for the known-peer snapshot.
   */
  broadcastReliable(
    data: unknown,
    metadata: Record<string, unknown> = {},
    options: Omit<GossipBroadcastOptions, 'trackDelivery'> = {}
  ): string {
    return this.broadcast(data, metadata, { ...options, trackDelivery: true });
  }

  /**
   * Return the sender-visible delivery state for a tracked gossip message.
   */
  getDeliveryStatus(messageId: string): GossipDeliveryStatus | null {
    const state = this.deliveryStates.get(messageId);
    if (!state) return null;
    return this.deliveryStatusForState(state);
  }

  /**
   * Propagate to the CECR v1 fan-out budget. Selection rotates over the
   * sorted neighbor set so every eligible connection is chosen fairly.
   */
  propagate(message: GossipMessage, exceptPeerId?: string): string[] {
    if (Date.now() > this.initialSpreadDeadlineAt(message)) return [];
    const excluded = new Set<string>();
    if (message.sender) excluded.add(message.sender);
    if (exceptPeerId) excluded.add(exceptPeerId);
    const connectedPeers = this.selectFanoutPeers(excluded, 'gossip');
    const deliveryState = this.deliveryStates.get(message.id);
    const aggregateState = message.aggregate ? this.aggregateStates.get(message.id) : null;
    if (aggregateState) {
      for (const peerId of connectedPeers) {
        if (!aggregateState.children.has(peerId)) {
          aggregateState.children.set(peerId, {
            confirmedTotal: 0,
            maxHops: message.hops,
            settled: false,
          });
        }
      }
      this.refreshAggregateState(aggregateState);
    }

    const sentPeers: string[] = [];
    const now = Date.now();
    const heldMs = Math.max(0, now - (this.messageLog.get(message.id)?.timestamp ?? now));
    const transitSoFar = Number.isFinite(message.transitMs) ? Number(message.transitMs) : 0;

    for (const peerId of connectedPeers) {
      const rtt = this.mesh.getLinkRttMs?.(peerId) ?? null;
      const forwarded: GossipMessage = {
        ...message,
        transitMs: Math.round(transitSoFar + heldMs + (rtt && rtt > 0 ? rtt / 2 : 0)),
        hops: message.hops + 1,
        path: this.extendRoutePath(message.path, peerId),
        sentAt: [...(Array.isArray(message.sentAt) ? message.sentAt.filter((t) => typeof t === 'number').slice(-(MAX_ROUTE_TRACE_PEERS - 1)) : []), Date.now()],
        ...(deliveryState ? { delivery: this.deliveryEnvelopeForState(deliveryState) } : {})
      };

      try {
        this.mesh.send(peerId, JSON.stringify(forwarded));
        sentPeers.push(peerId);
      } catch {
        if (aggregateState) {
          aggregateState.children.set(peerId, {
            confirmedTotal: 0,
            maxHops: message.hops,
            settled: true,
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
  handleIncomingMessage(message: GossipMessage, fromPeerId: string): void {
    const receivedAt = Date.now();
    if (receivedAt > this.initialSpreadDeadlineAt(message)) {
      // Past its spread deadline by THIS clock. Dropping it without a trace
      // meant the next anti-entropy summary listed it as missing again, the
      // peer replayed it again, and — with the peer's clock a little behind
      // ours — a half-megabyte record crossed the link thirty times a second
      // for as long as the peer retained it. Remember the id as seen.
      if (!this.messageLog.has(message.id)) {
        this.messageLog.set(message.id, { timestamp: receivedAt, sender: message.sender, hops: message.hops });
        if (this.messageLog.size > this.maxTrackedMessages) this.pruneTracking();
      }
      return;
    }
    const alreadySeen = this.messageLog.has(message.id);
    // A new message counts only when its sender signed it (a copy of one already taken is the same message).
    if (!alreadySeen && !this.signatureHolds(message.sender, GossipProtocol.gossipText(message), message.sig, message.senderKey)) return;

    // Store before the duplicate check. A repeated envelope may restore a
    // payload that was evicted independently of its de-duplication marker.
    this.retainGossipMessage(message);

    if (message.delivery) {
      // A duplicate still proves that this peer holds the message. Re-asserting
      // the local bit also repairs receipt loss without re-emitting the payload.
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

    // Any copy that arrives, first or duplicate, proves fromPeerId leads
    // back to the sender in message.hops hops.
    if (message.sender) this.learnRoute(message.sender, fromPeerId, message.hops, receivedAt);

    if (alreadySeen) return;

    this.messageLog.set(message.id, {
      timestamp: receivedAt,
      sender: message.sender,
      hops: message.hops
    });
    const self = this.mesh.getClientId();
    if (this.learnRoutes && self && message.sender && message.sender !== self) {
      this.routeAckParents.set(message.id, { parent: fromPeerId, at: receivedAt, forwarded: new Set() });
      this.queueRouteAck(message.id, fromPeerId, this.compactRoutePeerId(self), 1);
    }
    if (this.messageLog.size > this.maxTrackedMessages) {
      this.pruneTracking();
    }

    // Pass it on before handing it to this peer's own listeners: whatever
    // they do (decrypt, render, store) must not hold up the rest of the
    // mesh. In a busy browser tab that was the slowest part of a hop.
    if (message.hops < message.maxHops) {
      this.propagate(message, fromPeerId);
    }

    this.emit('messageReceived', { message, local: false, fromPeer: fromPeerId, receivedAt });
  }

  // ─── Epidemic anti-entropy ────────────────────────────────────────

  private retainGossipMessage(message: GossipMessage, retainedAt: number = Date.now()): void {
    if (this.retainedMessages.has(message.id)) return;
    try {
      const serialized = JSON.stringify(message);
      if (serialized.length > this.maxRetainedMessageBytes) return;
      const snapshot = JSON.parse(serialized) as GossipMessage;
      const peers = this.canonicalPeerSet();
      this.retainedMessages.set(message.id, {
        message: snapshot,
        retainedAt,
        viewId: this.canonicalSetHash(peers),
        viewSize: peers.length,
        bytes: serialized.length,
      });
      this.retainedBytes += serialized.length;
      this.scheduleInitialSpreadRepair(retainedAt);
    } catch {
      // A payload that cannot cross the JSON mesh boundary cannot be repaired.
      return;
    }

    while (this.retainedMessages.size > this.maxTrackedMessages || this.retainedBytes > this.maxRetainedBytes) {
      const oldest = this.retainedMessages.keys().next().value;
      if (!oldest) break;
      this.dropRetained(oldest);
    }
  }

  private dropRetained(messageId: string): void {
    const retained = this.retainedMessages.get(messageId);
    if (!retained) return;
    this.retainedMessages.delete(messageId);
    this.retainedBytes = Math.max(0, this.retainedBytes - (retained.bytes ?? 0));
  }

  /** Bytes of message copies currently held for repair. */
  getRetainedBytes(): number {
    return this.retainedBytes;
  }

  private extendRoutePath(path: unknown, ...peerIds: string[]): string[] {
    const normalized = Array.isArray(path)
      ? path
          .filter((peerId): peerId is string => typeof peerId === 'string' && peerId.length > 0 && peerId.length <= 512)
          .map((peerId) => this.compactRoutePeerId(peerId))
          .slice(-MAX_ROUTE_TRACE_PEERS)
      : [];
    for (const peerId of peerIds) {
      const compactPeerId = this.compactRoutePeerId(peerId);
      if (!compactPeerId || normalized[normalized.length - 1] === compactPeerId) continue;
      normalized.push(compactPeerId);
    }
    if (normalized.length <= MAX_ROUTE_TRACE_PEERS) return normalized;
    return [normalized[0], ...normalized.slice(-(MAX_ROUTE_TRACE_PEERS - 1))];
  }

  private compactRoutePeerId(peerId: string): string {
    const value = String(peerId ?? '').trim();
    return /^[0-9a-f]{40}$/i.test(value) ? value.toLowerCase() : sha1Hex(value);
  }

  // A repair round per retained message was a summary to every fan-out peer
  // for every message that arrived: twenty-five a second on a busy link. One
  // round per half second carries the same information; the two-second sync
  // loop still runs behind it.
  private static readonly INITIAL_SPREAD_REPAIR_MIN_INTERVAL_MS = 500;
  private static readonly MAX_REPLAYS_PER_PEER = 3;
  // A summary lists only the retained ids a peer has not been told about
  // since its last full summary; the full list goes at most once per resend
  // interval. Re-listing every id in flight on every change — a hundred and
  // eighty ids, twenty kilobytes, three frames, a few times a second per
  // link on a busy fleet — was the largest flow on every link.
  private static readonly ANTI_ENTROPY_RESEND_MS = 30_000;
  private readonly lastSummaryByPeer = new Map<string, { told: Set<string>; fullAt: number }>();
  private initialSpreadRepairAtMs = 0;

  private scheduleInitialSpreadRepair(_startedAt: number = Date.now()): void {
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
    if (elapsed >= GossipProtocol.INITIAL_SPREAD_REPAIR_MIN_INTERVAL_MS) {
      queueMicrotask(run);
    } else {
      const timer = setTimeout(run, GossipProtocol.INITIAL_SPREAD_REPAIR_MIN_INTERVAL_MS - elapsed);
      (timer as { unref?: () => void }).unref?.();
    }
  }

  private validSpreadEnvelope(message: GossipMessage): GossipSpreadEnvelope | null {
    const spread = message.spread;
    if (
      !spread
      || spread.protocol !== 'gossip-spread/1'
      || typeof spread.setHash !== 'string'
      || !/^[0-9a-f]{16}$/i.test(spread.setHash)
      || !Number.isInteger(spread.size)
      || spread.size < 1
      || spread.size > MAX_DELIVERY_PEERS
      || !Number.isFinite(spread.deadlineAt)
      || spread.deadlineAt <= message.timestamp
    ) return null;
    return spread;
  }

  private initialSpreadDeadlineAt(message: GossipMessage): number {
    const spread = this.validSpreadEnvelope(message);
    if (spread) return spread.deadlineAt;
    const envelopeDeadlines = [message.delivery?.deadlineAt, message.aggregate?.deadlineAt]
      .map((value) => Number(value))
      .filter((value) => Number.isFinite(value) && value > message.timestamp);
    if (envelopeDeadlines.length > 0) return Math.min(...envelopeDeadlines);
    return Number(message.timestamp) + this.deliveryTimeoutMs;
  }

  private canContinueInitialSpread(
    message: GossipMessage,
    targetPeerId?: string,
    now: number = Date.now(),
    view?: { peers: string[]; hash: string },
  ): boolean {
    if (now > this.initialSpreadDeadlineAt(message)) return false;
    const spread = this.validSpreadEnvelope(message);
    // Legacy envelopes may finish their already-active fan-out, but are never
    // eligible for later anti-entropy replay because they have no view proof.
    if (!spread) return targetPeerId == null;
    if (!targetPeerId) return true;
    const retained = this.retainedMessages.get(message.id);
    if (!retained) return false;
    // The view is the same for every message in a round: the caller computes
    // it once. Recomputing the sorted peer set and its BigInt hash per
    // retained message, per target, per round put a watcher holding a few
    // thousand retained messages at a full CPU core doing nothing else.
    const peers = view?.peers ?? this.canonicalPeerSet();
    if (peers.length !== retained.viewSize) return false;
    const hash = view?.hash ?? this.canonicalSetHash(peers);
    if (hash !== retained.viewId) return false;
    return peers.includes(targetPeerId);
  }

  private initialSpreadComplete(message: GossipMessage): boolean {
    const spread = this.validSpreadEnvelope(message);
    if (!spread) return false;
    const deliveryState = this.deliveryStates.get(message.id);
    if (deliveryState && this.deliveryStatusForState(deliveryState).complete) return true;
    const aggregateState = this.aggregateStates.get(message.id);
    const retained = this.retainedMessages.get(message.id);
    const expectedSize = Math.max(
      spread.size,
      retained?.viewSize ?? 0,
      this.cecrNetworkSizeEstimate().size,
    );
    return !!aggregateState
      && aggregateState.settled
      && aggregateState.confirmedTotal >= expectedSize;
  }

  private recentRetainedMessageIds(targetPeerId: string, now: number = Date.now()): string[] {
    const minRetainedAt = now - this.trackingRetentionMs;
    const peers = this.canonicalPeerSet();
    const view = { peers, hash: this.canonicalSetHash(peers) };
    const messageIds: string[] = [];
    for (const [messageId, retained] of this.retainedMessages) {
      if (retained.retainedAt < minRetainedAt) continue;
      // A message whose recorded view is a different size than the current
      // one can never be replayed to this target; skip it before any of the
      // expensive checks.
      if (retained.viewSize !== peers.length) continue;
      if (now > this.initialSpreadDeadlineAt(retained.message)) continue;
      if (this.initialSpreadComplete(retained.message)) continue;
      if (!this.canContinueInitialSpread(retained.message, targetPeerId, now, view)) continue;
      messageIds.push(messageId);
    }
    return messageIds.slice(-this.antiEntropySummarySize);
  }

  private publishGossipAntiEntropy(targetPeerId?: string): void {
    const self = this.mesh.getClientId();
    if (!self) return;
    const connected = new Set(this.mesh.getConnectedPeers());
    const targets = targetPeerId && connected.has(targetPeerId)
      ? [targetPeerId]
      : this.selectFanoutPeers(new Set(), 'anti-entropy');
    if (targets.length === 0) return;

    const now = Date.now();
    for (const peerId of targets) {
      const retainedIds = this.recentRetainedMessageIds(peerId, now);
      if (retainedIds.length === 0) {
        this.lastSummaryByPeer.delete(peerId);
        continue;
      }
      const last = this.lastSummaryByPeer.get(peerId);
      const full = !last || targetPeerId != null || now - last.fullAt >= GossipProtocol.ANTI_ENTROPY_RESEND_MS;
      const messageIds = full ? retainedIds : retainedIds.filter((messageId) => !last.told.has(messageId));
      if (messageIds.length === 0) continue;
      if (full) {
        this.lastSummaryByPeer.set(peerId, { told: new Set(retainedIds), fullAt: now });
      } else {
        for (const messageId of messageIds) last.told.add(messageId);
      }
      const message: GossipAntiEntropyMessage = {
        id: this.generateMessageId(self),
        type: 'gossip-ae',
        protocol: 'gossip-ae/1',
        from: self,
        timestamp: Date.now(),
        mode: 'summary',
        messageIds,
      };
      try {
        this.mesh.send(peerId, JSON.stringify(message));
      } catch {
        // best-effort; a later round retries through the rotating fan-out
      }
    }
  }

  private handleGossipAntiEntropy(message: GossipAntiEntropyMessage, fromPeerId: string): void {
    if (
      message.from !== fromPeerId ||
      message.protocol !== 'gossip-ae/1' ||
      (message.mode !== 'summary' && message.mode !== 'request') ||
      !Array.isArray(message.messageIds)
    ) return;

    const limit = message.mode === 'summary'
      ? this.antiEntropySummarySize
      : this.antiEntropyRequestSize;
    const messageIds = Array.from(new Set(
      message.messageIds
        .filter((messageId): messageId is string => typeof messageId === 'string' && messageId.length <= 512)
        .slice(0, limit),
    ));

    if (message.mode === 'summary') {
      // A message this node has seen — retained, or logged and declined —
      // is not missing, whatever happened to its payload since.
      const missing = messageIds
        .filter((messageId) => !this.retainedMessages.has(messageId) && !this.messageLog.has(messageId))
        .slice(0, this.antiEntropyRequestSize);
      if (missing.length === 0) return;
      const request: GossipAntiEntropyMessage = {
        id: this.generateMessageId(this.mesh.getClientId()),
        type: 'gossip-ae',
        protocol: 'gossip-ae/1',
        from: this.mesh.getClientId() ?? '',
        timestamp: Date.now(),
        mode: 'request',
        messageIds: missing,
      };
      if (!request.from) return;
      try {
        this.mesh.send(fromPeerId, JSON.stringify(request));
      } catch {
        // best-effort; the next summary round can request it again
      }
      return;
    }

    for (const messageId of messageIds) {
      const retained = this.retainedMessages.get(messageId);
      if (!retained) continue;
      if (
        this.initialSpreadComplete(retained.message)
        || !this.canContinueInitialSpread(retained.message, fromPeerId)
      ) continue;
      // A peer that keeps asking for the same message is not receiving it
      // for a reason repetition will not fix (a clock ahead of ours, a
      // payload it rejects). A few replays per peer are plenty.
      const replays = retained.replayedTo ??= new Map<string, number>();
      const replayed = replays.get(fromPeerId) ?? 0;
      if (replayed >= GossipProtocol.MAX_REPLAYS_PER_PEER) continue;
      replays.set(fromPeerId, replayed + 1);
      const deliveryState = this.deliveryStates.get(messageId);
      const repaired: GossipMessage = {
        ...retained.message,
        hops: Math.max(0, Math.floor(Number(retained.message.hops) || 0)) + 1,
        path: this.extendRoutePath(retained.message.path, fromPeerId),
        ...(deliveryState ? { delivery: this.deliveryEnvelopeForState(deliveryState) } : {}),
      };
      const aggregateState = repaired.aggregate ? this.aggregateStates.get(messageId) : null;
      if (aggregateState && !aggregateState.children.has(fromPeerId)) {
        aggregateState.children.set(fromPeerId, {
          confirmedTotal: 0,
          maxHops: repaired.hops,
          settled: false,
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
            settled: true,
          });
          this.refreshAggregateState(aggregateState);
          this.publishAggregateState(aggregateState);
        }
      }
    }
  }

  // ─── Reverse aggregate delivery inference ──────────────────────────────

  private registerAggregateDelivery(
    message: GossipMessage,
    parentPeerId: string | null,
  ): GossipAggregateState | null {
    if (!message.aggregate || !message.sender) return null;
    const existing = this.aggregateStates.get(message.id);
    if (existing) return existing;
    if (
      message.aggregate.protocol !== GOSSIP_AGGREGATE_PROTOCOL
      || !Number.isFinite(message.aggregate.deadlineAt)
      || message.aggregate.deadlineAt <= 0
    ) return null;

    const now = Date.now();
    const state: GossipAggregateState = {
      messageId: message.id,
      sender: message.sender,
      parentPeerId,
      localHops: Math.max(0, Math.floor(Number(message.hops) || 0)),
      children: new Map(),
      confirmedTotal: 1,
      maxHops: Math.max(0, Math.floor(Number(message.hops) || 0)),
      settled: false,
      createdAt: message.timestamp,
      updatedAt: now,
      deadlineAt: message.aggregate.deadlineAt,
      lastSentSignature: '',
      lastStatusSignature: '',
      settledEmitted: false,
    };
    this.aggregateStates.set(message.id, state);
    return state;
  }

  private refreshAggregateState(state: GossipAggregateState): boolean {
    let confirmedTotal = 1;
    let maxHops = state.localHops;
    let settled = true;
    for (const child of state.children.values()) {
      confirmedTotal += Math.max(0, Math.floor(child.confirmedTotal));
      maxHops = Math.max(maxHops, Math.max(0, Math.floor(child.maxHops)));
      if (!child.settled) settled = false;
    }
    const changed = confirmedTotal !== state.confirmedTotal
      || maxHops !== state.maxHops
      || settled !== state.settled;
    if (!changed) return false;
    state.confirmedTotal = confirmedTotal;
    state.maxHops = maxHops;
    state.settled = settled;
    state.updatedAt = Date.now();
    if (!settled) state.settledEmitted = false;
    return true;
  }

  private aggregateStatusForState(state: GossipAggregateState): GossipAggregateDeliveryStatus {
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
      deadlineAt: state.deadlineAt,
    };
  }

  /** Return the sender's constant-size reverse aggregate for a broadcast. */
  getAggregateDeliveryStatus(messageId: string): GossipAggregateDeliveryStatus | null {
    const state = this.aggregateStates.get(messageId);
    if (!state || state.sender !== this.mesh.getClientId()) return null;
    return this.aggregateStatusForState(state);
  }

  private emitAggregateStatus(state: GossipAggregateState): void {
    if (state.sender !== this.mesh.getClientId()) return;
    const status = this.aggregateStatusForState(state);
    const signature = [
      status.confirmedPeerCount,
      status.inferredAudienceCount,
      status.maxConfirmedHops,
      status.settled,
    ].join(':');
    if (signature === state.lastStatusSignature) return;
    state.lastStatusSignature = signature;
    this.emit('aggregateProgress', status);
    if (status.settled && !state.settledEmitted) {
      state.settledEmitted = true;
      this.emit('aggregateSettled', status);
    }
  }

  private sendAggregateResponse(
    source: Pick<GossipMessage, 'id' | 'sender'>,
    toPeerId: string,
    confirmedTotal: number,
    maxHops: number,
    settled: boolean,
  ): boolean {
    const self = this.mesh.getClientId();
    if (!self || !source.sender || !toPeerId) return false;
    const response: GossipAggregateMessage = {
      id: this.generateMessageId(self),
      type: 'gossip-echo',
      protocol: GOSSIP_AGGREGATE_PROTOCOL,
      messageId: source.id,
      sender: source.sender,
      from: self,
      timestamp: Date.now(),
      confirmedTotal: Math.max(0, Math.floor(confirmedTotal)),
      maxHops: Math.max(0, Math.floor(maxHops)),
      settled,
    };
    try {
      this.mesh.send(toPeerId, JSON.stringify(response));
      return true;
    } catch {
      return false;
    }
  }

  private publishAggregateState(state: GossipAggregateState, force: boolean = false): void {
    if (!state.parentPeerId) {
      this.emitAggregateStatus(state);
      return;
    }
    // Classic echo/convergecast: wait for every selected child branch, merge
    // them locally, then send one cumulative result to the parent. This keeps
    // a million-peer tree from turning into a million replies at the root or
    // cascading one update per descendant through every hop tier.
    if (!state.settled) return;
    const signature = `${state.confirmedTotal}:${state.maxHops}:${state.settled}`;
    if (!force && signature === state.lastSentSignature) return;
    if (this.sendAggregateResponse(
      { id: state.messageId, sender: state.sender },
      state.parentPeerId,
      state.confirmedTotal,
      state.maxHops,
      state.settled,
    )) {
      state.lastSentSignature = signature;
    }
  }

  private handleIncomingAggregate(message: GossipAggregateMessage, fromPeerId: string): void {
    if (
      message.protocol !== GOSSIP_AGGREGATE_PROTOCOL
      || message.from !== fromPeerId
      || !Number.isSafeInteger(message.confirmedTotal)
      || message.confirmedTotal < 0
      || !Number.isSafeInteger(message.maxHops)
      || message.maxHops < 0
    ) return;
    const state = this.aggregateStates.get(message.messageId);
    if (!state || state.sender !== message.sender) return;
    const child = state.children.get(fromPeerId);
    if (!child) return;
    const next: GossipAggregateChildState = {
      confirmedTotal: Math.max(child.confirmedTotal, message.confirmedTotal),
      maxHops: Math.max(child.maxHops, message.maxHops),
      settled: message.settled,
    };
    if (
      next.confirmedTotal === child.confirmedTotal
      && next.maxHops === child.maxHops
      && next.settled === child.settled
    ) return;
    state.children.set(fromPeerId, next);
    this.refreshAggregateState(state);
    this.publishAggregateState(state);
  }

  private maintainAggregateDeliveries(now: number = Date.now()): void {
    for (const state of this.aggregateStates.values()) {
      if (now >= state.deadlineAt && !state.settled) {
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

  private createDeliveryBits(size: number): Uint8Array {
    return new Uint8Array(Math.ceil(Math.max(0, size) / 8));
  }

  private setDeliveryBit(bits: Uint8Array, index: number): boolean {
    if (index < 0 || index >= bits.length * 8) return false;
    const byteIndex = Math.floor(index / 8);
    const mask = 1 << (index % 8);
    const before = bits[byteIndex];
    bits[byteIndex] |= mask;
    return bits[byteIndex] !== before;
  }

  private hasDeliveryBit(bits: Uint8Array, index: number): boolean {
    if (index < 0 || index >= bits.length * 8) return false;
    return (bits[Math.floor(index / 8)] & (1 << (index % 8))) !== 0;
  }

  private deliveryBitsToHex(bits: Uint8Array): string {
    return Array.from(bits, (value) => value.toString(16).padStart(2, '0')).join('');
  }

  private deliveryBitsFromHex(hex: string, size: number): Uint8Array | null {
    const normalized = String(hex || '').trim().toLowerCase();
    const byteLength = Math.ceil(size / 8);
    if (!/^[0-9a-f]*$/.test(normalized) || normalized.length !== byteLength * 2) return null;
    const bits = new Uint8Array(byteLength);
    for (let index = 0; index < byteLength; index += 1) {
      bits[index] = Number.parseInt(normalized.slice(index * 2, index * 2 + 2), 16);
    }
    return bits;
  }

  private mergeDeliveryBits(target: Uint8Array, incoming: Uint8Array): boolean {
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

  private deliveryEnvelopeForState(state: GossipDeliveryState): GossipDeliveryEnvelope {
    return {
      setHash: state.setHash,
      size: state.size,
      bits: this.deliveryBitsToHex(state.bits),
      deadlineAt: state.deadlineAt,
    };
  }

  private deliveryReceiptForState(state: GossipDeliveryState): GossipDeliveryReceipt {
    return {
      messageId: state.messageId,
      sender: state.sender,
      ...this.deliveryEnvelopeForState(state),
    };
  }

  private validateDeliveryEnvelope(envelope: GossipDeliveryEnvelope): Uint8Array | null {
    if (!envelope || typeof envelope !== 'object') return null;
    if (typeof envelope.setHash !== 'string' || !/^[0-9a-f]{16}$/i.test(envelope.setHash)) return null;
    if (!Number.isInteger(envelope.size) || envelope.size < 1 || envelope.size > MAX_DELIVERY_PEERS) return null;
    if (!Number.isFinite(envelope.deadlineAt) || envelope.deadlineAt <= 0) return null;
    return this.deliveryBitsFromHex(envelope.bits, envelope.size);
  }

  private reconstructDeliveryPeers(state: GossipDeliveryState): string[] | null {
    const peers = this.canonicalPeerSet();
    if (peers.length !== state.size || this.canonicalSetHash(peers) !== state.setHash) return null;
    state.peerIds = peers;
    return peers;
  }

  private registerTrackedDelivery(
    message: GossipMessage,
    knownPeerIds: string[] | null,
    receivedLocally: boolean
  ): GossipDeliveryState | null {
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
        message: message,
        createdAt: message.timestamp,
        updatedAt: Date.now(),
        deadlineAt: message.delivery.deadlineAt,
        completedAt: null,
        timedOut: false,
        lastStatusSignature: '',
        repairAttemptsByPeer: new Map(),
      };
      this.deliveryStates.set(message.id, state);
      changed = true;
    } else {
      if (
        state.sender !== message.sender ||
        state.setHash !== message.delivery.setHash ||
        state.size !== message.delivery.size ||
        state.deadlineAt !== message.delivery.deadlineAt
      ) {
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

  private mergeDeliveryReceipt(receipt: GossipDeliveryReceipt): void {
    if (!receipt || typeof receipt.messageId !== 'string' || typeof receipt.sender !== 'string') return;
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
        lastStatusSignature: '',
        repairAttemptsByPeer: new Map(),
      };
      this.deliveryStates.set(receipt.messageId, state);
      changed = true;
    } else {
      if (
        state.sender !== receipt.sender ||
        state.setHash !== receipt.setHash ||
        state.size !== receipt.size ||
        state.deadlineAt !== receipt.deadlineAt
      ) return;
      changed = this.mergeDeliveryBits(state.bits, incomingBits);
    }

    if (!state.peerIds) this.reconstructDeliveryPeers(state);
    if (changed) {
      state.updatedAt = Date.now();
      this.dirtyDeliveryReceiptIds.add(state.messageId);
      this.emitDeliveryStatus(state);
    }
  }

  private deliveryStatusForState(state: GossipDeliveryState): GossipDeliveryStatus {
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
      deadlineAt: state.deadlineAt,
    };
  }

  private emitDeliveryStatus(state: GossipDeliveryState): void {
    if (state.sender !== this.mesh.getClientId()) return;
    const status = this.deliveryStatusForState(state);
    const signature = `${status.deliveredPeerIds.join('|')}::${status.pendingPeerIds.join('|')}::${status.timedOut}`;
    if (signature !== state.lastStatusSignature) {
      state.lastStatusSignature = signature;
      this.emit('deliveryProgress', status);
    }
    if (status.complete && state.completedAt == null) {
      state.completedAt = Date.now();
      this.emit('deliveryComplete', status);
    }
  }

  private selectRepairOwner(state: GossipDeliveryState, targetPeerId: string): string | null {
    const peers = state.peerIds ?? this.reconstructDeliveryPeers(state);
    if (!peers) return null;
    const delivered = peers.filter((_, index) => this.hasDeliveryBit(state.bits, index));
    let owner: string | null = null;
    let ownerScore: string | null = null;
    for (const candidate of delivered) {
      const score = this.canonicalSetHash([state.messageId, targetPeerId, candidate]);
      if (ownerScore == null || score < ownerScore) {
        owner = candidate;
        ownerScore = score;
      }
    }
    return owner;
  }

  private maintainTrackedDeliveries(now: number = Date.now()): void {
    const self = this.mesh.getClientId();
    if (!self) return;

    for (const state of this.deliveryStates.values()) {
      const peers = state.peerIds ?? this.reconstructDeliveryPeers(state);
      if (state.message && peers) {
        const selfIndex = peers.indexOf(self);
        if (selfIndex >= 0 && this.setDeliveryBit(state.bits, selfIndex)) {
          state.updatedAt = now;
          this.dirtyDeliveryReceiptIds.add(state.messageId);
          this.emitDeliveryStatus(state);
        }
      }

      const status = this.deliveryStatusForState(state);
      if (status.complete) continue;
      if (now >= state.deadlineAt) {
        if (!state.timedOut) {
          state.timedOut = true;
          state.updatedAt = now;
          this.emitDeliveryStatus(state);
          if (state.sender === self) this.emit('deliveryTimeout', this.deliveryStatusForState(state));
        }
        continue;
      }
      if (!state.message || !peers) continue;

      for (const targetPeerId of status.pendingPeerIds) {
        if (!this.canContinueInitialSpread(state.message, targetPeerId, now)) continue;
        if (this.selectRepairOwner(state, targetPeerId) !== self) continue;
        const attempt = state.repairAttemptsByPeer.get(targetPeerId) ?? { attempts: 0, lastAttemptAt: 0 };
        if (attempt.attempts >= MAX_REPAIR_ATTEMPTS_PER_TARGET) continue;
        if (now - attempt.lastAttemptAt < this.deliveryRepairIntervalMs) continue;

        const repairMessage: GossipMessage = {
          ...state.message,
          delivery: this.deliveryEnvelopeForState(state),
        };
        const repairId = this.sendDirect(targetPeerId, {
          __peerPigeonType: RELIABLE_REPAIR_TYPE,
          message: repairMessage,
        });
        if (repairId) {
          state.repairAttemptsByPeer.set(targetPeerId, {
            attempts: attempt.attempts + 1,
            lastAttemptAt: now,
          });
        }
      }
    }
  }

  private reliableRepairMessage(data: unknown): GossipMessage | null {
    let candidate = data;
    if (typeof candidate === 'string') {
      try {
        candidate = JSON.parse(candidate);
      } catch {
        return null;
      }
    }
    if (!candidate || typeof candidate !== 'object') return null;
    const value = candidate as Record<string, unknown>;
    if (value.__peerPigeonType !== RELIABLE_REPAIR_TYPE || !value.message || typeof value.message !== 'object') {
      return null;
    }
    const message = value.message as GossipMessage;
    if (message.type !== 'gossip' || typeof message.id !== 'string' || !message.delivery) return null;
    return message;
  }

  // ─── Direct / XOR-routed messaging ───────────────────────────────────────

  private peerIdToNumeric(peerId: string): bigint | null {
    try {
      const hex = peerId.replace(/-/g, '').toLowerCase();
      if (hex.length !== CECR_ID_HEX_LENGTH || !/^[0-9a-f]+$/.test(hex)) return null;
      return BigInt('0x' + hex);
    } catch {
      return null;
    }
  }

  private canonicalPeerSet(): string[] {
    const universe = new Set<string>();
    const self = this.mesh.getClientId();
    if (self) universe.add(self);
    for (const peerId of this.mesh.getGlobalPeers?.() ?? []) universe.add(peerId);
    return Array.from(universe).sort();
  }

  private canonicalSetHash(peerIds: string[]): string {
    const input = peerIds.join('\n');
    let hash = 0xcbf29ce484222325n;
    const prime = 0x100000001b3n;
    const mod = 0xFFFFFFFFFFFFFFFFn;
    for (let i = 0; i < input.length; i++) {
      hash ^= BigInt(input.charCodeAt(i));
      hash = (hash * prime) & mod;
    }
    return hash.toString(16).padStart(16, '0');
  }

  private cecrConfigId(): string {
    const membership = this.mesh.getCecrMembershipConfig?.() ?? {
      leaseMs: 0,
      gossipIntervalMs: 0,
      tombstoneRetentionMs: 0,
      clockSkewMs: 0,
    };
    return this.canonicalSetHash([JSON.stringify({
      protocol: 'cecr/1',
      idWidthBits: CECR_ID_WIDTH_BITS,
      hashProfile: 'fnv1a64-compat',
      signatureProfile: 'unsigned-partial',
      coordinateWeightNumerator: Math.round(this.cecrCoordinateWeight * CECR_WEIGHT_DENOMINATOR),
      coordinateWeightDenominator: CECR_WEIGHT_DENOMINATOR,
      maxDirectHops: this.maxDirectHops,
      convergenceRounds: this.cecrConvergenceRounds,
      xorBucketRedundancy: 1,
      membership,
    })]);
  }

  private cecrFanout(connectedDegree: number = this.mesh.getConnectedPeers().length): number {
    // A peer this node is connected to is live by definition, whatever the membership view has
    // converged to yet. Counting only the converged view made a node that had just connected see a
    // network of one, log2(1) = 0, and a fan-out budget of zero: for the first several seconds after
    // two peers met, neither gossiped to the other and every broadcast was silently lost.
    const liveN = Math.max(1, this.canonicalPeerSet().length, Math.max(0, connectedDegree) + 1);
    return Math.min(Math.max(0, connectedDegree), Math.ceil(Math.log2(liveN)));
  }

  private selectFanoutPeers(excluded: Set<string>, channel: 'gossip' | 'cecr' | 'anti-entropy'): string[] {
    const connected = Array.from(new Set(this.mesh.getConnectedPeers())).sort();
    const budget = this.cecrFanout(connected.length);
    const eligible = connected.filter((peerId) => !excluded.has(peerId));
    const count = Math.min(budget, eligible.length);
    if (count <= 0) return [];

    const cursor = channel === 'gossip'
      ? this.gossipFanoutCursor
      : channel === 'cecr'
        ? this.cecrFanoutCursor
        : this.antiEntropyFanoutCursor;
    const start = cursor % eligible.length;
    const selected: string[] = [];
    for (let offset = 0; offset < count; offset += 1) {
      selected.push(eligible[(start + offset) % eligible.length]);
    }
    if (channel === 'gossip') {
      this.gossipFanoutCursor = (start + count) % eligible.length;
    } else if (channel === 'cecr') {
      this.cecrFanoutCursor = (start + count) % eligible.length;
    } else {
      this.antiEntropyFanoutCursor = (start + count) % eligible.length;
    }
    return selected;
  }

  private updateCecrExtremaSnapshot(): CecrExtrema | null {
    const canonicalPeers = this.canonicalPeerSet();
    const setHash = this.canonicalSetHash(canonicalPeers);

    let min: bigint | null = null;
    let max: bigint | null = null;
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

    const next: CecrExtrema = {
      min,
      max,
      updatedAtMs: Date.now(),
      size: count,
      setHash,
    };

    if (
      !this.cecrCurrentExtrema ||
      this.cecrCurrentExtrema.min !== next.min ||
      this.cecrCurrentExtrema.max !== next.max ||
      this.cecrCurrentExtrema.size !== next.size ||
      this.cecrCurrentExtrema.setHash !== next.setHash
    ) {
      this.cecrCurrentExtrema = next;
      this.cecrViewChangedAtMs = next.updatedAtMs;
    } else {
      this.cecrCurrentExtrema.updatedAtMs = next.updatedAtMs;
    }

    return this.cecrCurrentExtrema;
  }

  private effectiveCecrCoordinateWeight(): number {
    const current = this.updateCecrExtremaSnapshot();
    if (!current) return 0;
    if (!this.hasCecrConsensus(current)) return 0;
    if (this.getCecrOverlaySnapshot().degraded) return 0;
    return this.cecrCoordinateWeight;
  }

  private hasCecrConsensus(local: CecrExtrema): boolean {
    if (!this.cecrRequireConsensus) return true;
    const now = Date.now();
    if (now - local.updatedAtMs > this.cecrExtremaMaxAgeMs) return false;
    const gossipIntervalMs = this.mesh.getCecrMembershipConfig?.().gossipIntervalMs ?? 2_000;
    if (now - this.cecrViewChangedAtMs < this.cecrConvergenceRounds * gossipIntervalMs) return false;
    if ((this.mesh.getCecrMembershipEquivocations?.().length ?? 0) > 0) return false;
    const configId = this.cecrConfigId();

    const connectedPeers = this.mesh.getConnectedPeers();
    for (const peerId of connectedPeers) {
      const remote = this.cecrRemoteStates.get(peerId);
      if (!remote) return false;
      if (now - remote.updatedAtMs > this.cecrExtremaMaxAgeMs) return false;
      if (remote.configId !== configId || remote.viewId !== local.setHash) return false;
      if (remote.matchingRounds < this.cecrConvergenceRounds) return false;
      if (remote.setHash !== local.setHash) return false;
      if (remote.size !== local.size) return false;
      if (remote.min !== local.min || remote.max !== local.max) return false;
    }
    return true;
  }

  private cecrNetworkSizeEstimate(now: number = Date.now()): { size: number; observedAt: number } {
    let best = {
      size: Math.max(1, this.canonicalPeerSet().length),
      observedAt: now,
    };
    const maxAgeMs = this.cecrExtremaMaxAgeMs;

    // A reverse broadcast aggregate is direct evidence that this many unique
    // first-arrival tree nodes held a message, even if local membership has
    // not converged to all of them yet.
    for (const state of this.aggregateStates.values()) {
      if (now - state.updatedAt > maxAgeMs) continue;
      if (
        state.confirmedTotal > best.size
        || state.confirmedTotal === best.size && state.updatedAt > best.observedAt
      ) {
        best = { size: state.confirmedTotal, observedAt: state.updatedAt };
      }
    }

    // Relay the largest fresh scalar observation through CECR. Preserve the
    // origin observation time so an old high-water mark cannot circulate and
    // keep a departed network size alive forever.
    for (const remote of this.cecrRemoteStates.values()) {
      if (now - remote.networkSizeObservedAt > maxAgeMs) continue;
      if (
        remote.networkSizeEstimate > best.size
        || remote.networkSizeEstimate === best.size && remote.networkSizeObservedAt > best.observedAt
      ) {
        best = {
          size: remote.networkSizeEstimate,
          observedAt: remote.networkSizeObservedAt,
        };
      }
    }
    return best;
  }

  private publishCecrState(targetPeerId?: string): void {
    const self = this.mesh.getClientId();
    if (!self) return;
    const connected = new Set(this.mesh.getConnectedPeers());
    const targets = targetPeerId && connected.has(targetPeerId)
      ? [targetPeerId]
      : this.selectFanoutPeers(new Set(), 'cecr');
    const extrema = this.updateCecrExtremaSnapshot();
    const canonicalPeers = this.canonicalPeerSet();
    const numericPeers = canonicalPeers
      .map((peerId) => this.peerIdToNumeric(peerId))
      .filter((value): value is bigint => value != null);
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

    const message: CecrStateMessage = {
      id: this.generateMessageId(self),
      type: 'cecr-state',
      protocol: 'cecr/1',
      configId: this.cecrConfigId(),
      viewId: extrema?.setHash ?? this.canonicalSetHash(canonicalPeers),
      from: self,
      timestamp: Date.now(),
      setHash: extrema?.setHash ?? this.canonicalSetHash(canonicalPeers),
      minHex: (extrema?.min ?? min).toString(16).padStart(CECR_ID_HEX_LENGTH, '0'),
      maxHex: (extrema?.max ?? max).toString(16).padStart(CECR_ID_HEX_LENGTH, '0'),
      size: extrema?.size ?? canonicalPeers.length,
      networkSizeEstimate: networkSize.size,
      networkSizeObservedAt: networkSize.observedAt,
    };

    let sent = false;
    for (const peerId of targets) {
      try {
        this.mesh.send(peerId, JSON.stringify(message));
        sent = true;
      } catch {
        // best-effort
      }
    }
    if (sent || targets.length > 0) this.publishCecrDeliveryState(targets, self);
  }

  private publishCecrDeliveryState(targets: string[], self: string): void {
    const receiptIds = Array.from(this.dirtyDeliveryReceiptIds).slice(0, MAX_RECEIPT_DELTAS_PER_SYNC);
    if (receiptIds.length === 0 || targets.length === 0) return;
    const message: CecrDeliveryStateMessage = {
      id: this.generateMessageId(self),
      type: 'cecr-dr',
      protocol: 'cecr-dr/1',
      from: self,
      timestamp: Date.now(),
      receipts: receiptIds
        .map((messageId) => this.deliveryStates.get(messageId))
        .filter((state): state is GossipDeliveryState => !!state)
        .map((state) => this.deliveryReceiptForState(state)),
    };
    let sent = false;
    for (const peerId of targets) {
      try {
        this.mesh.send(peerId, JSON.stringify(message));
        sent = true;
      } catch {
        // best-effort
      }
    }
    if (sent) {
      for (const messageId of receiptIds) this.dirtyDeliveryReceiptIds.delete(messageId);
    }
  }

  private handleIncomingCecrState(message: CecrStateMessage, fromPeerId: string): void {
    if (message.from !== fromPeerId) return;
    if (!message.setHash || typeof message.setHash !== 'string') return;
    if (!Number.isFinite(message.size) || message.size < 1) return;

    try {
      const now = Date.now();
      const min = BigInt('0x' + message.minHex);
      const max = BigInt('0x' + message.maxHex);
      if (min > max) return;
      const configId = message.configId ?? '';
      const viewId = message.viewId ?? message.setHash;
      const previous = this.cecrRemoteStates.get(fromPeerId);
      const matchingRounds = previous && previous.configId === configId && previous.viewId === viewId
        ? previous.matchingRounds + 1
        : 1;
      const networkSizeEstimate = Number.isSafeInteger(message.networkSizeEstimate)
        ? Math.max(Math.floor(message.size), Math.floor(message.networkSizeEstimate ?? message.size))
        : Math.floor(message.size);
      const requestedObservedAt = Number.isSafeInteger(message.networkSizeObservedAt)
        ? Math.floor(message.networkSizeObservedAt ?? message.timestamp)
        : Math.floor(message.timestamp);
      const clockSkewMs = this.mesh.getCecrMembershipConfig?.().clockSkewMs ?? 5_000;
      const networkSizeObservedAt = requestedObservedAt > 0 && requestedObservedAt <= now + clockSkewMs
        ? requestedObservedAt
        : now;
      this.cecrRemoteStates.set(fromPeerId, {
        configId,
        viewId,
        setHash: message.setHash,
        min,
        max,
        size: Math.floor(message.size),
        networkSizeEstimate,
        networkSizeObservedAt,
        updatedAtMs: now,
        matchingRounds,
      });
      this.emit('cecrStateChanged', this.getCecrState());
    } catch {
      // ignore malformed state
    }
  }

  private handleIncomingCecrDeliveryState(message: CecrDeliveryStateMessage, fromPeerId: string): void {
    if (message.from !== fromPeerId || message.protocol !== 'cecr-dr/1' || !Array.isArray(message.receipts)) return;
    for (const receipt of message.receipts.slice(0, MAX_RECEIPT_DELTAS_PER_SYNC)) {
      this.mergeDeliveryReceipt(receipt);
    }
  }

  private bucketRank(distance: bigint): number {
    return distance === 0n ? -1 : distance.toString(2).length - 1;
  }

  private hybridScore(peerId: string, target: bigint, extrema: CecrExtrema): bigint | null {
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

  private orderedRouteCandidates(targetPeerId: string, exclude?: string, originConfigId?: string): string[] {
    const selfId = this.mesh.getClientId();
    if (!selfId) return [];
    const self = this.peerIdToNumeric(selfId);
    const target = this.peerIdToNumeric(targetPeerId);
    if (self == null || target == null) return [];

    const candidates = Array.from(new Set(this.mesh.getConnectedPeers()))
      .filter((peerId) => peerId !== exclude)
      .map((peerId) => ({ peerId, numeric: this.peerIdToNumeric(peerId) }))
      .filter((candidate): candidate is { peerId: string; numeric: bigint } => candidate.numeric != null);
    const selfXor = self ^ target;
    const selfRank = this.bucketRank(selfXor);
    const progress = candidates.filter(({ numeric }) => this.bucketRank(numeric ^ target) < selfRank);
    const coordinateReady = originConfigId === this.cecrConfigId() && this.effectiveCecrCoordinateWeight() > 0;
    const extrema = coordinateReady
      ? (this.cecrCurrentExtrema ?? this.updateCecrExtremaSnapshot())
      : null;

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

    // Local-minimum fallback is still monotonic: only a strict raw-XOR
    // improvement is eligible. A non-improving hop is never forwarded.
    return candidates
      .filter(({ numeric }) => (numeric ^ target) < selfXor)
      .sort((left, right) => {
        const leftXor = left.numeric ^ target;
        const rightXor = right.numeric ^ target;
        if (leftXor !== rightXor) return leftXor < rightXor ? -1 : 1;
        if (left.numeric !== right.numeric) return left.numeric < right.numeric ? -1 : 1;
        return left.peerId.localeCompare(right.peerId);
      })
      .map(({ peerId }) => peerId);
  }

  private getCecrOverlaySnapshot(): CecrOverlaySnapshot {
    const selfId = this.mesh.getClientId();
    const livePeerIds = this.canonicalPeerSet();
    const self = selfId ? this.peerIdToNumeric(selfId) : null;
    const live = livePeerIds
      .map((peerId) => ({ peerId, numeric: this.peerIdToNumeric(peerId) }))
      .filter((peer): peer is { peerId: string; numeric: bigint } => peer.numeric != null);
    const connected = new Set(this.mesh.getConnectedPeers());

    if (!selfId || self == null || live.length !== livePeerIds.length) {
      return {
        xorBucketCoverage: false,
        coordinateAdjacency: false,
        missingXorBuckets: [],
        missingCoordinatePeerIds: [],
        degraded: true,
      };
    }

    const requiredBuckets = new Set<number>();
    const connectedBuckets = new Set<number>();
    for (const peer of live) {
      if (peer.peerId === selfId) continue;
      requiredBuckets.add(this.bucketRank(self ^ peer.numeric));
      if (connected.has(peer.peerId)) connectedBuckets.add(this.bucketRank(self ^ peer.numeric));
    }
    const missingXorBuckets = Array.from(requiredBuckets)
      .filter((rank) => !connectedBuckets.has(rank))
      .sort((left, right) => left - right);

    const sorted = live.slice().sort((left, right) => {
      if (left.numeric !== right.numeric) return left.numeric < right.numeric ? -1 : 1;
      return left.peerId.localeCompare(right.peerId);
    });
    const selfIndex = sorted.findIndex((peer) => peer.peerId === selfId);
    const requiredCoordinatePeers = new Set<string>();
    if (selfIndex > 0) requiredCoordinatePeers.add(sorted[selfIndex - 1].peerId);
    if (selfIndex >= 0 && selfIndex + 1 < sorted.length) requiredCoordinatePeers.add(sorted[selfIndex + 1].peerId);
    const missingCoordinatePeerIds = Array.from(requiredCoordinatePeers)
      .filter((peerId) => !connected.has(peerId))
      .sort();
    const xorBucketCoverage = missingXorBuckets.length === 0;
    const coordinateAdjacency = selfIndex >= 0 && missingCoordinatePeerIds.length === 0;

    return {
      xorBucketCoverage,
      coordinateAdjacency,
      missingXorBuckets,
      missingCoordinatePeerIds,
      degraded: !xorBucketCoverage || !coordinateAdjacency,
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
  canRouteDirect(targetPeerId: string): boolean {
    const self = this.mesh.getClientId();
    const target = String(targetPeerId ?? '').trim();
    if (!self || !target || target === self) return false;
    const connected = this.mesh.getConnectedPeers();
    if (connected.includes(target)) return true;
    if (connected.length === 0) return false;
    if (!this.canonicalPeerSet().includes(target)) return false;
    return this.orderedRouteCandidates(target, undefined, this.cecrConfigId()).length > 0;
  }

  /**
   * `connectedOnly` addresses a peer this node is connected to right now, whatever the converged
   * membership view says. The key exchange that runs the moment two peers connect needs it: the
   * view takes a few membership rounds to include a new neighbour, and refusing the frame
   * meant encrypted direct messages waited for the next ten-second announce.
   */
  sendDirect(targetPeerId: string, data: unknown, options: { connectedOnly?: boolean } = {}): string | null {
    const from = this.mesh.getClientId();
    if (!from) return null;

    const message: DirectMessage = {
      id: this.generateMessageId(from),
      type: 'direct',
      from,
      to: targetPeerId,
      data,
      hops: 0,
      maxHops: this.maxDirectHops,
      timestamp: Date.now(),
      path: [this.compactRoutePeerId(from)],
      originConfigId: this.cecrConfigId(),
      originViewId: this.canonicalSetHash(this.canonicalPeerSet()),
    };
    const identity = this.ownIdentity();
    if (identity) {
      message.fromKey = identity.publicKey;
      message.sig = signAsPeer(GossipProtocol.directText(message), identity.privateKey);
    }

    this.markDirectSeen(message.id, message.timestamp);
    // A frame nobody took is not sent. Signaling relies on this: a mesh
    // send that reports success without a neighbour holding the frame would
    // suppress the relay copy and lose the offer.
    return this.routeDirect(message, null, options.connectedOnly === true) ? message.id : null;
  }

  private routeDirect(message: DirectMessage, fromPeerId: string | null, viaNeighbour = false): boolean {
    const self = this.mesh.getClientId();

    // We are the destination
    if (message.to === self) {
      // Only what its origin signed is taken (and it goes no further either way).
      if (!this.signatureHolds(message.from, GossipProtocol.directText(message), message.sig, message.fromKey)) return true;
      const repairedMessage = this.reliableRepairMessage(message.data);
      if (repairedMessage) {
        const repairPath = this.extendRoutePath(
          repairedMessage.path,
          ...(Array.isArray(message.path) ? message.path.slice(1) : [self].filter(Boolean) as string[]),
        );
        this.handleIncomingMessage({
          ...repairedMessage,
          hops: Math.max(0, Math.floor(Number(repairedMessage.hops) || 0))
            + Math.max(1, Math.floor(Number(message.hops) || 0)),
          path: repairPath,
        }, fromPeerId ?? message.from);
        return true;
      }
      this.emit('directMessageReceived', { message });
      return true;
    }

    const connected = this.mesh.getConnectedPeers();
    if (message.hops >= message.maxHops) return false;

    // Greedy CECR routing needs the target in this peer's live view (or, for
    // a frame the sender addressed to a neighbour on purpose, sendDirect's
    // `connectedOnly`). A target outside it is still reachable through
    // peers that know it, so the message is not refused: it takes the
    // other-paths fallback below.
    const routable = (viaNeighbour && connected.includes(message.to)) || this.canonicalPeerSet().includes(message.to);

    // A target that is a direct neighbour takes one path: straight to it.
    if (connected.includes(message.to)) {
      try {
        this.mesh.send(message.to, JSON.stringify({
          ...message,
          hops: message.hops + 1,
          path: this.extendRoutePath(message.path, message.to),
        }));
        return true;
      } catch {
        // The direct edge refused it; a neighbour may still make progress.
      }
    }

    const onPathIds = new Set(Array.isArray(message.path) ? message.path : []);
    const learned = this.learnedRouteFor(message.to);

    // A large one is never spread (mesh spec §4.4): one copy goes on, to a target this peer knows a way to or has in
    // its live view, and none otherwise.
    const isLarge = JSON.stringify(message).length > LARGE_DIRECT_CHARS;
    if (isLarge && !routable && !learned) return false;

    // CECR v1.3 multipath (Section 8.6): the sender of a message for
    // a target that is not its neighbour sends it over k different first
    // hops, k = directPathCount(), in the usual order (learned route, then the
    // greedy candidates, then the other neighbours nearest the target). Each
    // copy then travels one path; the target keeps the first to arrive. One
    // path is a single point of failure: a link that is up at one end and
    // gone at the other swallows the frame without an error.
    if (fromPeerId === null) {
      const firstHops: string[] = [];
      const add = (peerId: string | null | undefined) => {
        if (peerId && peerId !== self && connected.includes(peerId) && !firstHops.includes(peerId)
          && !onPathIds.has(this.compactRoutePeerId(peerId))) firstHops.push(peerId);
      };
      add(learned);
      if (routable) for (const next of this.orderedRouteCandidates(message.to, undefined, message.originConfigId)) add(next);
      for (const next of this.neighboursNearest(message.to, connected)) add(next);
      const paths = isLarge ? Math.min(learned ? LARGE_DIRECT_PATHS.known : LARGE_DIRECT_PATHS.unknown, firstHops.length) : this.directPathCount(message.to, firstHops.length);
      let sent = 0;
      for (const next of firstHops) {
        if (sent >= paths) break;
        try {
          this.mesh.send(next, JSON.stringify({
            ...message,
            hops: message.hops + 1,
            path: this.extendRoutePath(message.path, next),
          }));
          sent += 1;
        } catch {
          if (next === learned) this.forgetRoutesVia(next);
        }
      }
      if (sent > 0) return true;
    }

    // A learned route (Section 8.5): a recent frame from the target came in
    // over this link, so it is a proven path, tried before the greedy order.
    if (learned && learned !== fromPeerId && connected.includes(learned) && !onPathIds.has(this.compactRoutePeerId(learned))) {
      try {
        this.mesh.send(learned, JSON.stringify({
          ...message,
          hops: message.hops + 1,
          path: this.extendRoutePath(message.path, learned),
        }));
        return true;
      } catch {
        this.forgetRoutesVia(learned);
      }
    }

    // Try the deterministic CECR ordering. Every candidate is a measurable
    // prefix or raw-XOR improvement; failed sends fall through to the next.
    if (routable) {
      for (const next of this.orderedRouteCandidates(
        message.to,
        fromPeerId ?? undefined,
        message.originConfigId,
      )) {
        try {
          this.mesh.send(next, JSON.stringify({
            ...message,
            hops: message.hops + 1,
            path: this.extendRoutePath(message.path, next),
          }));
          return true;
        } catch {
          // try the next eligible progress candidate
        }
      }
    }

    // No neighbour makes progress (a local minimum of the greedy order), or
    // the target is not in this peer's live view. A direct message must
    // always leave, so instead of refusing it, this peer tries the other
    // paths it has: every neighbour except the one it came from and those
    // already on its path. Each peer forwards a given direct message at most
    // once (seenDirectIds), so this cannot loop and costs at most one frame
    // per link; the next hop tries the greedy order again first. On a 50-peer
    // partial mesh, greedy routing alone delivered 35/50 direct messages.
    // A large one goes to one of them, the nearest to the target (mesh spec §4.4).
    let forwarded = false;
    for (const next of isLarge ? this.neighboursNearest(message.to, connected) : connected) {
      if (next === fromPeerId || onPathIds.has(this.compactRoutePeerId(next))) continue;
      try {
        this.mesh.send(next, JSON.stringify({
          ...message,
          hops: message.hops + 1,
          path: this.extendRoutePath(message.path, next),
        }));
        forwarded = true;
        if (isLarge) break;
      } catch {
        // a neighbour that refuses this frame is skipped
      }
    }
    return forwarded;
  }

  // ─── CECR v1.2 learned routes and route acks ──────────────────────

  private learnRoute(target: string, via: string, hops: number, at: number = Date.now()): void {
    if (!this.learnRoutes || !target || !via) return;
    const self = this.mesh.getClientId();
    if (target === self || via === self) return;
    this.learnCompactRoute(this.compactRoutePeerId(target), via, hops, at);
  }

  private learnCompactRoute(compactTarget: string, via: string, hops: number, at: number = Date.now()): void {
    if (!this.learnRoutes || !compactTarget || !via) return;
    const self = this.mesh.getClientId();
    if (self && compactTarget === this.compactRoutePeerId(self)) return;
    const h = Math.max(1, Math.floor(Number(hops) || 1));
    const current = this.learnedRoutes.get(compactTarget);
    const usable = current
      && at - current.at < this.learnedRouteMaxAgeMs
      && this.mesh.getConnectedPeers().includes(current.via);
    // Keep the shorter of two fresh routes; a refresh over the same link,
    // or any route replacing a stale or disconnected one, always wins.
    if (!usable || current.via === via || h <= current.hops) {
      this.learnedRoutes.set(compactTarget, { via, hops: h, at });
      if (this.learnedRoutes.size > this.maxTrackedDirectIds) {
        const oldest = this.learnedRoutes.keys().next().value;
        if (oldest) this.learnedRoutes.delete(oldest);
      }
    }
  }

  private learnedRouteFor(target: string): string | null {
    if (!this.learnRoutes) return null;
    const route = this.learnedRoutes.get(this.compactRoutePeerId(target));
    if (!route) return null;
    if (Date.now() - route.at >= this.learnedRouteMaxAgeMs) return null;
    return route.via;
  }

  private forgetRoutesVia(peerId: string): void {
    for (const [target, route] of this.learnedRoutes) {
      if (route.via === peerId) this.learnedRoutes.delete(target);
    }
  }

  /** Learned routes, for diagnostics: compact target id -> { via, hops, ageMs }. */
  getLearnedRoutes(): Array<{ target: string; via: string; hops: number; ageMs: number }> {
    const now = Date.now();
    return Array.from(this.learnedRoutes.entries()).map(([target, route]) => ({
      target, via: route.via, hops: route.hops, ageMs: now - route.at,
    }));
  }

  // A route ack goes one hop back up a broadcast's path, toward the
  // neighbour the broadcast came from. Acks for one broadcast are batched
  // for ROUTE_ACK_BATCH_MS, so each link carries about one ack frame per
  // broadcast whatever the number of peers below it.
  private queueRouteAck(messageId: string, parent: string, compactPeer: string, hops: number): void {
    let pending = this.pendingRouteAcks.get(messageId);
    if (!pending) {
      pending = { parent, reached: new Map(), timer: null };
      this.pendingRouteAcks.set(messageId, pending);
    }
    const known = pending.reached.get(compactPeer);
    if (known === undefined || hops < known) pending.reached.set(compactPeer, hops);
    if (!pending.timer && !this.destroyed) {
      pending.timer = setTimeout(() => this.flushRouteAck(messageId), ROUTE_ACK_BATCH_MS);
    }
  }

  private flushRouteAck(messageId: string): void {
    const pending = this.pendingRouteAcks.get(messageId);
    this.pendingRouteAcks.delete(messageId);
    if (!pending || this.destroyed || pending.reached.size === 0) return;
    const entries = Array.from(pending.reached.entries());
    for (let i = 0; i < entries.length; i += ROUTE_ACK_MAX_PEERS) {
      const ack: RouteAckMessage = {
        type: 'route-ack',
        id: messageId,
        reached: entries.slice(i, i + ROUTE_ACK_MAX_PEERS).map(([peer, hops]) => [peer, hops]),
      };
      try {
        this.mesh.send(pending.parent, JSON.stringify(ack));
      } catch {
        // The parent link is gone; its own routes are forgotten on disconnect.
        return;
      }
    }
  }

  private handleIncomingRouteAck(message: RouteAckMessage, fromPeerId: string): void {
    if (!this.learnRoutes || !Array.isArray(message.reached)) return;
    const now = Date.now();
    const parent = this.routeAckParents.get(message.id);
    for (const item of message.reached.slice(0, ROUTE_ACK_MAX_PEERS)) {
      if (!Array.isArray(item) || typeof item[0] !== 'string' || !/^[0-9a-f]{40}$/.test(item[0])) continue;
      const hops = Math.max(1, Math.floor(Number(item[1]) || 1));
      // The acked peer received the broadcast below fromPeerId: that link
      // leads to it in `hops` hops.
      this.learnCompactRoute(item[0], fromPeerId, hops, now);
      // Not the broadcast's sender: pass the ack on toward it, one hop more.
      // At most once per acked peer per broadcast, so acks cannot loop or repeat.
      if (parent && parent.parent !== fromPeerId && now - parent.at < this.learnedRouteMaxAgeMs
        && !parent.forwarded.has(item[0])) {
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
  directPathCount(targetPeerId: string, available: number): number {
    if (available <= 0) return 0;
    const size = Math.max(2, this.cecrNetworkSizeEstimate().size);
    const self = this.peerIdToNumeric(this.mesh.getClientId() ?? '');
    const target = this.peerIdToNumeric(targetPeerId);
    const sharedBits = self != null && target != null
      ? CECR_ID_WIDTH_BITS - 1 - this.bucketRank(self ^ target)
      : 0;
    const estimatedHops = Math.max(1, Math.ceil(Math.log2(size)) - Math.max(0, sharedBits));
    const paths = 1 + Math.ceil(Math.log2(1 + estimatedHops));
    return Math.min(available, Math.max(2, paths));
  }

  /** Neighbours ordered by raw XOR distance to the target (unknown IDs last). */
  private neighboursNearest(targetPeerId: string, neighbours: string[]): string[] {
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

  private handleIncomingDirect(message: DirectMessage, fromPeerId: string): void {
    if (typeof message.from === 'string') this.learnRoute(message.from, fromPeerId, Math.max(1, Number(message.hops) || 1));
    if (this.seenDirectIds.has(message.id)) return;
    this.markDirectSeen(message.id, message.timestamp);
    this.routeDirect(message, fromPeerId);
  }

  getCecrConfig(): Readonly<CecrConfigSnapshot> {
    const membership = this.mesh.getCecrMembershipConfig?.() ?? {
      leaseMs: 0,
      gossipIntervalMs: 0,
      tombstoneRetentionMs: 0,
      clockSkewMs: 0,
    };
    return Object.freeze({
      protocol: 'cecr/1',
      configId: this.cecrConfigId(),
      idWidthBits: CECR_ID_WIDTH_BITS,
      hashProfile: 'fnv1a64-compat',
      signatureProfile: 'unsigned-partial',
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
      xorBucketRedundancy: 1,
    });
  }

  getCecrState(): CecrStateSnapshot {
    const livePeerIds = this.canonicalPeerSet();
    const extrema = this.updateCecrExtremaSnapshot();
    const overlay = this.getCecrOverlaySnapshot();
    const connectedDegree = this.mesh.getConnectedPeers().length;
    const gossipIntervalMs = this.mesh.getCecrMembershipConfig?.().gossipIntervalMs ?? 2_000;
    return {
      protocol: 'cecr/1',
      conformance: 'partial',
      configId: this.cecrConfigId(),
      peerId: this.mesh.getClientId(),
      livePeerIds,
      viewId: this.canonicalSetHash(livePeerIds),
      viewStableForMs: Math.max(0, Date.now() - this.cecrViewChangedAtMs),
      requiredStableForMs: this.cecrConvergenceRounds * gossipIntervalMs,
      size: livePeerIds.length,
      networkSizeEstimate: this.cecrNetworkSizeEstimate().size,
      minHex: extrema?.min.toString(16).padStart(CECR_ID_HEX_LENGTH, '0') ?? null,
      maxHex: extrema?.max.toString(16).padStart(CECR_ID_HEX_LENGTH, '0') ?? null,
      coordinateReady: !!extrema && this.hasCecrConsensus(extrema) && !overlay.degraded,
      connectedDegree,
      fanout: this.cecrFanout(connectedDegree),
      membershipRecords: this.mesh.getCecrMembershipRecords?.() ?? [],
      membershipEquivocations: this.mesh.getCecrMembershipEquivocations?.() ?? [],
      overlay,
      limitations: [
        'gossip, routed direct frames and membership records are signed by the peer they name (peer-sign.ts); link-local frames (CECR state, delivery receipts, echoes, anti-entropy) are taken only from the neighbour on that link, unsigned',
        'viewId uses the legacy 64-bit membership digest',
        'incarnation persistence is not available for applications that reuse a peer identity across processes',
      ],
    };
  }

  /** The peers linked to this one now (storage rooms opened later send them a digest, storage spec §16.2). */
  connectedPeers(): string[] {
    try { return this.mesh.getConnectedPeers(); } catch { return []; }
  }

  getStats(): GossipStats {
    const now = Date.now();
    const messages = Array.from(this.messageLog.entries()).map(([id, info]) => ({
      id,
      timestamp: info.timestamp,
      sender: info.sender,
      hops: info.hops,
      age: now - info.timestamp
    }));

    return {
      totalMessagesTracked: this.messageLog.size,
      recentMessages: messages.filter((m) => m.age < 60_000),
      connectedPeers: this.mesh.getConnectedPeers().length,
      discoveredPeers: this.mesh.getDiscoveredPeers().length
    };
  }

  cleanup(maxAgeMs: number = 10 * 60_000): void {
    const now = Date.now();
    for (const [id, info] of this.messageLog.entries()) {
      if (now - info.timestamp > maxAgeMs) {
        this.messageLog.delete(id);
        this.dropRetained(id);
      }
    }
    for (const [id, timestamp] of this.seenDirectIds.entries()) {
      if (now - timestamp > maxAgeMs) {
        this.seenDirectIds.delete(id);
      }
    }
    this.pruneRouteLearning(now);
  }

  private pruneRouteLearning(now: number = Date.now()): void {
    for (const [id, parent] of this.routeAckParents) {
      if (now - parent.at > this.learnedRouteMaxAgeMs) this.routeAckParents.delete(id);
    }
    for (const [target, route] of this.learnedRoutes) {
      if (now - route.at > this.learnedRouteMaxAgeMs) this.learnedRoutes.delete(target);
    }
  }

  private markDirectSeen(id: string, timestamp: number): void {
    this.seenDirectIds.set(id, timestamp || Date.now());
    if (this.seenDirectIds.size > this.maxTrackedDirectIds) {
      this.pruneTracking();
    }
  }

  private pruneTracking(now: number = Date.now()): void {
    const minTimestamp = now - this.trackingRetentionMs;
    this.pruneRouteLearning(now);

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
      if (
        retained.retainedAt < minTimestamp
        || now > this.initialSpreadDeadlineAt(retained.message)
      ) this.dropRetained(id);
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
      const expired = terminalAt != null
        ? now - terminalAt > this.trackingRetentionMs
        : now - state.createdAt > this.trackingRetentionMs;
      if (!expired) continue;
      this.deliveryStates.delete(id);
      this.dirtyDeliveryReceiptIds.delete(id);
    }
    for (const [id, state] of this.aggregateStates.entries()) {
      if (now - Math.max(state.updatedAt, state.deadlineAt) <= this.trackingRetentionMs) continue;
      this.aggregateStates.delete(id);
    }
  }

  on<K extends keyof GossipEvents>(event: K, callback: GossipEvents[K]): void {
    const existing = this.callbacks[event];
    if (existing) {
      existing.add(callback);
      return;
    }
    this.callbacks[event] = new Set([callback]);
  }

  off<K extends keyof GossipEvents>(event: K, callback: GossipEvents[K]): void {
    const existing = this.callbacks[event];
    if (!existing) return;
    existing.delete(callback);
  }

  destroy(): void {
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

  private emit<K extends keyof GossipEvents>(event: K, data: Parameters<GossipEvents[K]>[0]): void {
    const cbs = this.callbacks[event];
    if (!cbs) return;
    for (const cb of cbs) {
      try {
        (cb as any)(data);
      } catch {
        // ignore
      }
    }
  }

  private tryParseGossipMessage(
    raw: any
  ): GossipMessage | DirectMessage | CecrStateMessage | CecrDeliveryStateMessage | GossipAggregateMessage | GossipAntiEntropyMessage | null {
    const toEnvelope = (value: any): any | null => {
      if (!value) return null;
      if (typeof value === 'object' && typeof value.id === 'string' && typeof value.type === 'string') {
        return value;
      }

      let text: string;
      if (typeof value === 'string') {
        text = value;
      } else if (value instanceof ArrayBuffer) {
        text = new TextDecoder().decode(new Uint8Array(value));
      } else if (ArrayBuffer.isView(value)) {
        text = new TextDecoder().decode(value as Uint8Array);
      } else if (typeof value?.toString === 'function') {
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
    if (!parsed || typeof parsed !== 'object' || typeof parsed.id !== 'string') return null;

    if (parsed.type === 'gossip') {
      return parsed as GossipMessage;
    }

    if (parsed.type === 'route-ack' && Array.isArray(parsed.reached)) {
      return parsed as any;
    }

    if (parsed.type === 'direct' && typeof parsed.from === 'string' && typeof parsed.to === 'string') {
      return parsed as DirectMessage;
    }

    if (
      parsed.type === 'cecr-state' &&
      typeof parsed.from === 'string' &&
      typeof parsed.setHash === 'string' &&
      typeof parsed.minHex === 'string' &&
      typeof parsed.maxHex === 'string' &&
      typeof parsed.size === 'number'
    ) {
      return parsed as CecrStateMessage;
    }

    if (
      parsed.type === 'cecr-dr' &&
      parsed.protocol === 'cecr-dr/1' &&
      typeof parsed.from === 'string' &&
      Array.isArray(parsed.receipts)
    ) {
      return parsed as CecrDeliveryStateMessage;
    }

    if (
      parsed.type === 'gossip-echo' &&
      parsed.protocol === GOSSIP_AGGREGATE_PROTOCOL &&
      typeof parsed.messageId === 'string' &&
      typeof parsed.sender === 'string' &&
      typeof parsed.from === 'string' &&
      typeof parsed.confirmedTotal === 'number' &&
      typeof parsed.maxHops === 'number' &&
      typeof parsed.settled === 'boolean'
    ) {
      return parsed as GossipAggregateMessage;
    }

    if (
      parsed.type === 'gossip-ae' &&
      parsed.protocol === 'gossip-ae/1' &&
      typeof parsed.from === 'string' &&
      (parsed.mode === 'summary' || parsed.mode === 'request') &&
      Array.isArray(parsed.messageIds)
    ) {
      return parsed as GossipAntiEntropyMessage;
    }

    return null;
  }

  private generateMessageId(sender: string | null): string {
    const safeSender = (sender ?? 'unknown').toString();
    const senderId = sha1Hex(safeSender);
    try {
      const bytes = new Uint8Array(16);
      globalThis.crypto.getRandomValues(bytes);
      const nonce = Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('');
      return `${senderId}-${nonce}`;
    } catch {
      return `${senderId}-${Date.now()}-${Math.random().toString(36).slice(2, 15)}`;
    }
  }
}
