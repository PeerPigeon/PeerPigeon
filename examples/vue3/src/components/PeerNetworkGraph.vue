<template>
  <div class="peer-network-scene">
    <canvas
      ref="canvas"
      class="peer-network-canvas"
      aria-label="Live PeerPigeon peer network. Brighter edges are direct, fainter edges are relayed, node size indicates hop distance, white points are distant peers, and green edges are carrying messages."
      @pointermove="handlePointerMove"
      @pointerleave="handlePointerLeave"
    ></canvas>
    <label class="peer-network-steer" title="Moving the pointer across the graph pushes its spin">
      <input
        type="checkbox"
        :checked="steerWithPointer"
        :disabled="rotationPaused"
        @change="setSteerWithPointer($event.target.checked)"
      />
      <span>Steer with pointer</span>
    </label>
    <button
      type="button"
      class="peer-network-rotation-toggle"
      :aria-label="rotationPaused ? 'Resume graph rotation' : 'Pause graph rotation'"
      :title="rotationPaused ? 'Resume rotation' : 'Pause rotation'"
      :aria-pressed="rotationPaused"
      @click="toggleRotation"
    >
      <span
        class="peer-network-rotation-icon"
        :class="rotationPaused ? 'is-play' : 'is-pause'"
        aria-hidden="true"
      ></span>
    </button>
    <div
      v-if="showNetworkStatus"
      class="peer-network-status"
      :title="`Direct peers: ${networkPeerSummary.direct}; indirect peers: ${networkPeerSummary.indirect}; total peers: ${networkPeerSummary.total}`"
      :aria-label="`Network: ${networkPeerSummary.direct} direct peers, ${networkPeerSummary.indirect} indirect peers, ${networkPeerSummary.total} total peers`"
    >
      <FontAwesomeIcon :icon="networkGraphIcon" class="peer-network-status-icon" />
      <span class="peer-network-status-copy">
        NETWORK
        <span class="peer-network-metric peer-network-metric-direct">{{ networkPeerSummary.direct }}</span><span class="peer-network-metric-separator">:</span><span class="peer-network-metric peer-network-metric-indirect">{{ networkPeerSummary.indirect }}</span><span class="peer-network-metric-separator">:</span><span class="peer-network-metric peer-network-metric-total">{{ networkPeerSummary.total }}</span>
      </span>
    </div>
    <div
      v-if="tooltip.visible"
      class="peer-network-tooltip"
      :style="{ left: `${tooltip.x}px`, top: `${tooltip.y}px` }"
    >
      <strong>{{ tooltip.label }}</strong>
      <span>{{ tooltip.peerId }}</span>
      <small>{{ tooltip.detail }}</small>
    </div>
  </div>
</template>

<script>
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import { faDiagramProject } from '@fortawesome/free-solid-svg-icons';
import {
  assignPeerColor,
  MIN_PEER_NODE_IDLE_ALPHA,
  PEER_COLOR_ALGORITHM_VERSION,
  PEER_NODE_IDLE_ALPHA,
  SELF_NODE_IDLE_ALPHA,
} from '../peer-color.js';
import { canonicalPeerId, formatPeerId } from '../peer-id.js';
import { graphPeerSummary } from '../graph-coverage.js';

import pigeonLogoSvg from '../../public/pigeonlogo.svg?raw';

const DISTANT_STAR_RADIUS_THRESHOLD = 5;

// The PeerPigeon mark, drawn in a peer's own colour when the graph shows peers as pigeons. Sized for the
// canvas (the file's own width is 100%), and kept per colour once it has been tinted.
const LOGO_SIZE = 128;
const LOGO_SCALE = 1.25; // the mark a little larger than the circle it stands in for
let logoImage = null;
const logoTints = new Map();
function logoIn(color) {
  if (typeof document === 'undefined') return null;
  if (!logoImage) {
    logoImage = new Image();
    const svg = pigeonLogoSvg.replace('width="100%"', `width="${LOGO_SIZE}" height="${LOGO_SIZE}"`);
    logoImage.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }
  if (!logoImage.complete || !logoImage.naturalWidth) return null;
  let tinted = logoTints.get(color);
  if (!tinted) {
    tinted = document.createElement('canvas');
    tinted.width = tinted.height = LOGO_SIZE * 2;
    const c = tinted.getContext('2d');
    c.drawImage(logoImage, 0, 0, tinted.width, tinted.height);
    c.globalCompositeOperation = 'source-in';
    c.fillStyle = color;
    c.fillRect(0, 0, tinted.width, tinted.height);
    logoTints.set(color, tinted);
  }
  return tinted;
}
const DISTANT_STAR_POINT_RADIUS = 1.65;
const GRAPH_ROTATION_RADIANS_PER_MS = 0.000108; // raeder.io's resting spin (0.0018 rad a frame at 60 fps)
const RIGID_ROTATION = true;
// Peers 5 or more hops away are a far background layer: tiny dots on a wider
// shell that turn slower than the graph (parallax), resting or steered.
const BACKGROUND_HOPS = 5;
const BACKGROUND_PARALLAX = 0.35;
const BACKGROUND_SPREAD = 1.3;
// Dead peers (gone quiet, or gone) stop where they are as still stars and fade
// away: over 30 s while quiet on their lease, 6 s once they have left.
const DEAD_STAR_RADIUS = 1.05;
const DEAD_FADE_MS = 30_000;
const DEAD_EXIT_FADE_MS = 6_000;
// Its peer ID goes first: over 4 s while quiet, or the first 40% of a gone fade.
const DEAD_LABEL_FADE_MS = 4_000;
// Steering with the pointer (the "Steer with pointer" box): moving across the
// graph pushes the spin against the motion, and it drifts back to rest.
const STEER_MAX_RADIANS_PER_MS = 0.0018;
const STEER_RELAX_PER_MS = 0.00024;
const STEER_STORAGE_KEY = 'peerpigeon:graph-steer';
const STAR_TO_CIRCLE_GROWTH_MS = 1800;
const LINK_STYLE_TRANSITION_MS = 900;
const LINK_VISIBILITY_TRANSITION_MS = 700;
const LINK_GLOW_RESPONSE_MS = 280;
const LABEL_OPACITY_RESPONSE_MS = 280;
const NODE_VISIBILITY_RESPONSE_MS = 120;
const NODE_EXIT_VISIBILITY_EPSILON = 0.01;
const MAX_NODE_TRAVEL_PX_PER_MS = 0.045;
const MAX_NODE_TRAVEL_PX_PER_FRAME = 1.25;
const MAX_NODE_RADIUS_CHANGE_PX_PER_MS = 0.012;

function transitionValue(from, to, startedAt, duration, now) {
  const progress = Math.min(1, Math.max(0, (now - startedAt) / duration));
  const eased = progress * progress * (3 - 2 * progress);
  return from + (to - from) * eased;
}

// Caps a node's on-screen jump per frame, so a change of layout never pops.
// rotationTravel is how far the graph's own turning carries the node this
// frame: that much is always allowed. Without it, a faster spin (steering
// with the pointer, or a large graph) hit the cap and nodes cut across their
// orbits, which drew the whole graph smaller.
function limitScreenTravel(previousX, previousY, targetX, targetY, elapsedMs, rotationTravel = 0) {
  if (![previousX, previousY, targetX, targetY].every(Number.isFinite)) {
    return { x: targetX, y: targetY };
  }
  const deltaX = targetX - previousX;
  const deltaY = targetY - previousY;
  const distance = Math.hypot(deltaX, deltaY);
  const maximumTravel = Math.max(
    0.25,
    Math.min(MAX_NODE_TRAVEL_PX_PER_FRAME, elapsedMs * MAX_NODE_TRAVEL_PX_PER_MS),
    rotationTravel,
  );
  if (distance <= maximumTravel || distance === 0) return { x: targetX, y: targetY };
  const ratio = maximumTravel / distance;
  return {
    x: previousX + deltaX * ratio,
    y: previousY + deltaY * ratio,
  };
}

function limitRadiusChange(previousRadius, targetRadius, elapsedMs) {
  if (!Number.isFinite(previousRadius) || !Number.isFinite(targetRadius)) return targetRadius;
  const maximumChange = Math.max(0.08, elapsedMs * MAX_NODE_RADIUS_CHANGE_PX_PER_MS);
  return previousRadius + Math.max(
    -maximumChange,
    Math.min(maximumChange, targetRadius - previousRadius),
  );
}

function hashPeerId(value) {
  const text = String(value || 'peer');
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function normalizedPeerPosition(peerId, isSelf) {
  if (isSelf) return { x: 0, y: 0, z: 0 };

  const first = hashPeerId(peerId);
  const second = hashPeerId(`${peerId}:depth`);
  const third = hashPeerId(`${peerId}:radius`);
  const theta = (first / 0xffffffff) * Math.PI * 2;
  const z = (second / 0xffffffff) * 2 - 1;
  const ring = Math.sqrt(Math.max(0, 1 - z * z));
  const radius = 0.78 + (third / 0xffffffff) * 0.38;

  return {
    x: Math.cos(theta) * ring * radius,
    y: Math.sin(theta) * ring * radius,
    z: z * radius,
  };
}

function peerRotationSpeedFactor(peerId, hopDistance, isSelf) {
  if (isSelf) return 0;
  // The graph turns as one body, as raeder.io's mesh does: every peer at the
  // same speed, so links keep their shape. (The per-band parallax below is
  // kept for reference; RIGID_ROTATION switches it off.)
  if (RIGID_ROTATION) return 1;

  // Peers in the same hop band must not move in lockstep. The peer-ID hash
  // gives each peer a stable speed within its band, while non-overlapping
  // bands preserve parallax: every nearer circle is faster than every farther
  // circle. Peers rendered as stars remain fixed by projectNodes.
  const variation = hashPeerId(`${peerId}:orbit-speed`) / 0xffffffff;
  const hops = Number(hopDistance);
  if (hops === 1) return 0.92 + variation * 0.20;
  if (hops === 2) return 0.72 + variation * 0.16;
  if (hops === 3) return 0.48 + variation * 0.12;
  return 0.30 + variation * 0.10;
}

function peerSizeProfile(peerId, hopDistance, isSelf) {
  const variation = hashPeerId(`${peerId}:node-size`) / 0xffffffff;
  if (isSelf) {
    return { circleRadius: 11.5 + variation, starPointRadius: 0 };
  }

  const hops = Number(hopDistance);
  if (hops === 1) {
    return { circleRadius: 7.4 + variation * 1.8, starPointRadius: 0 };
  }
  if (hops === 2) {
    return { circleRadius: 5.25 + variation * 1.5, starPointRadius: 0 };
  }

  // Distant tiers remain stars, but each hop tier and each peer within it has
  // a deterministic size range. Clamp the farthest tiers above a visible
  // floor so no live identity disappears into a sub-pixel point.
  const distantTier = Number.isInteger(hops) && hops >= 3
    ? Math.min(24, hops - 3)
    : 8;
  const starDistanceDecay = 0.75 ** distantTier;
  return {
    circleRadius: Math.max(3.05, 4.35 - distantTier * 0.2 + variation * 0.4),
    // Every farther star tier is strictly smaller than the tier before it,
    // while the additive floor and glow keep even very distant peers visible.
    starPointRadius: 0.65 + (1.15 + variation * 0.3) * starDistanceDecay,
  };
}

// Links and legend: bone on night, with one accent for traffic.
const LINK_BONE = [217, 223, 227];
const LINK_SHEEN = [86, 176, 156];
const LINK_IDLE_ALPHA = 0.3;
const LINK_ACTIVE_ALPHA = 0.7;
/** How bright a relayed link is next to a direct one. */
const RELAYED_LINK_DIM = 0.3;

/** A link's colour at a given activity (0 idle, 1 sending): bone toward the accent. */
function linkStroke(glow) {
  const g = Math.max(0, Math.min(1, Number(glow) || 0));
  const mix = (i) => Math.round(LINK_BONE[i] + (LINK_SHEEN[i] - LINK_BONE[i]) * g);
  const alpha = LINK_IDLE_ALPHA + (LINK_ACTIVE_ALPHA - LINK_IDLE_ALPHA) * g;
  return `rgba(${mix(0)}, ${mix(1)}, ${mix(2)}, ${alpha.toFixed(3)})`;
}

function nodeCoreAppearance(node) {
  const growthProgress = node?.distantPoint
    ? 0
    : Math.max(0, Math.min(1, Number(node?.circleGrowthProgress) || 0));
  const easedGrowth = growthProgress * growthProgress * (3 - 2 * growthProgress);
  const shrinkProgress = node?.distantPoint
    ? Math.max(0, Math.min(1, Number(node?.starShrinkProgress) || 0))
    : 0;
  const easedShrink = shrinkProgress * shrinkProgress * (3 - 2 * shrinkProgress);
  const activity = Math.max(0, Math.min(1, Number(node?.activity) || 0));
  const distanceScale = Math.max(0.35, Math.min(1, Number(node?.distanceScale) || 0.35));
  const minimumCircleScale = DISTANT_STAR_RADIUS_THRESHOLD / 8;
  const distanceOpacityProgress = Math.max(0, Math.min(
    1,
    (distanceScale - minimumCircleScale) / (1 - minimumCircleScale),
  ));
  const remoteIdleAlpha = MIN_PEER_NODE_IDLE_ALPHA
    + (PEER_NODE_IDLE_ALPHA - MIN_PEER_NODE_IDLE_ALPHA) * distanceOpacityProgress;
  const idleAlpha = node?.isSelf ? SELF_NODE_IDLE_ALPHA : remoteIdleAlpha;
  // Activity adds the same opacity increment at every distance, preserving the
  // distance fade instead of making all active circles equally opaque.
  const circleAlpha = Math.min(0.96, idleAlpha + activity * 0.2);
  return {
    growthProgress,
    easedGrowth,
    easedShrink,
    // Identity color must never be washed toward white by activity or by a
    // star/circle transition. Activity is already conveyed by opacity, size,
    // and the outer glow; changing the core color made distinct peers merge.
    color: node?.color || '#7df9ff',
    // A silent peer (still on its membership lease, no live links) fades out.
    alpha: (node?.distantPoint
      ? circleAlpha + (0.96 - circleAlpha) * easedShrink
      : 0.96 + (circleAlpha - 0.96) * easedGrowth)
      // Dead peers fade away; the background layer is dimmer.
      * (node?.dead ? 0.7 * (Number.isFinite(node?.deadFade) ? node.deadFade : 1) : 1)
      * (node?.background ? 0.55 : 1),
  };
}

export default {
  name: 'PeerNetworkGraph',
  components: {
    FontAwesomeIcon,
  },
  props: {
    nodes: {
      type: Array,
      default: () => [],
    },
    links: {
      type: Array,
      default: () => [],
    },
    activityByPeer: {
      type: Object,
      default: () => ({}),
    },
    // What a peer is, where it says (peer id -> role): an AI helper is drawn in a ring, as the Console does.
    roleByPeer: {
      type: Object,
      default: () => ({}),
    },
    // A peer's name where it has one (peer id -> name): PigeonAI, or a PigeonIdP account the peer proved.
    nameByPeer: {
      type: Object,
      default: () => ({}),
    },
    showNetworkStatus: {
      type: Boolean,
      default: true,
    },
    // Peers drawn as the PeerPigeon mark (in their own colours) instead of circles. Far peers stay stars.
    logoNodes: {
      type: Boolean,
      default: false,
    },
  },
  data() {
    return {
      networkGraphIcon: faDiagramProject,
      rotationPaused: false,
      steerWithPointer: (() => {
        try { return localStorage.getItem(STEER_STORAGE_KEY) === 'on'; } catch { return false; }
      })(),
      tooltip: {
        visible: false,
        x: 0,
        y: 0,
        label: '',
        peerId: '',
        detail: '',
      },
    };
  },
  computed: {
    networkPeerSummary() {
      return graphPeerSummary({ nodes: this.nodes });
    },
  },
  watch: {
    nodes: {
      deep: true,
      handler() {
        this.rebuildScene();
      },
    },
    links: {
      deep: true,
      handler() {
        this.rebuildScene();
      },
    },
    nameByPeer: {
      deep: true,
      handler() {
        this.rebuildScene();
      },
    },
    activityByPeer: {
      deep: true,
      handler(nextActivity) {
        this.applyActivity(nextActivity);
      },
    },
  },
  mounted() {
    this._activity = new Map();
    this._peerColorById = new Map();
    this._peerColorAlgorithmVersion = PEER_COLOR_ALGORITHM_VERSION;
    this._linkVisualStateByKey = new Map();
    this._visualStateByPeerId = new Map();
    this._pointerPosition = null;
    this.rotationPaused = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    this._scene = {
      animationFrame: null,
      canvas: this.$refs.canvas,
      ctx: this.$refs.canvas?.getContext('2d') || null,
      dpr: 1,
      height: 1,
      lastFrameAt: 0,
      links: [],
      nodeIds: new Set(),
      nodes: [],
      projectedNodes: [],
      rotationDirection: Math.random() < 0.5 ? -1 : 1,
      rotationY: 0,
      rotationX: 0,
      spinY: 0,
      spinX: 0,
      width: 1,
    };
    this._scene.spinY = GRAPH_ROTATION_RADIANS_PER_MS * this._scene.rotationDirection;
    // For tests and the console: the canvas leads back to its scene.
    if (this.$refs.canvas) this.$refs.canvas.__peerGraphScene = this._scene;
    this._steerLast = null;
    this._scene.paint = (timestamp) => this.paintFrame(timestamp);
    this._resumeAnimationHandler = () => this.restartAnimationLoop();
    this._visibilityAnimationHandler = () => {
      if (!document.hidden) this.restartAnimationLoop();
    };
    this._resizeObserver = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => this.resizeCanvas())
      : null;
    this._resizeObserver?.observe(this.$el);
    document.addEventListener('resume', this._resumeAnimationHandler);
    document.addEventListener('visibilitychange', this._visibilityAnimationHandler);
    window.addEventListener('pageshow', this._resumeAnimationHandler);
    window.addEventListener('focus', this._resumeAnimationHandler);
    this.applyActivity(this.activityByPeer);
    this.rebuildScene();
    this.resizeCanvas();
    this._scene.animationFrame = requestAnimationFrame(this._scene.paint);
  },
  updated() {
    // Vue preserves component instances across HMR. Rebuild immediately when
    // the color algorithm changes so cached self colors cannot survive it.
    if (this._peerColorAlgorithmVersion !== PEER_COLOR_ALGORITHM_VERSION) {
      this.rebuildScene();
    }
  },
  beforeUnmount() {
    if (this._scene?.animationFrame != null) cancelAnimationFrame(this._scene.animationFrame);
    document.removeEventListener('resume', this._resumeAnimationHandler);
    document.removeEventListener('visibilitychange', this._visibilityAnimationHandler);
    window.removeEventListener('pageshow', this._resumeAnimationHandler);
    window.removeEventListener('focus', this._resumeAnimationHandler);
    this._resumeAnimationHandler = null;
    this._visibilityAnimationHandler = null;
    this._resizeObserver?.disconnect();
    this._resizeObserver = null;
    this._scene = null;
    this._activity?.clear();
    this._peerColorById?.clear();
    this._linkVisualStateByKey?.clear();
    this._visualStateByPeerId?.clear();
    this._pointerPosition = null;
  },
  methods: {
    restartAnimationLoop() {
      const scene = this._scene;
      if (!scene?.ctx || !scene.canvas?.isConnected) return;

      // A suspended browser may never invoke the previously queued frame. Drop
      // that stale handle, redraw synchronously, and establish a fresh loop.
      // Pointer handlers deliberately do not participate in this recovery.
      if (scene.animationFrame != null) cancelAnimationFrame(scene.animationFrame);
      scene.animationFrame = null;
      scene.lastFrameAt = 0;
      this.resizeCanvas();
      this.rebuildScene();
      this.paintFrame(performance.now());
    },

    applyActivity(activity) {
      if (!this._activity) return;
      for (const [peerId, timestamp] of Object.entries(activity || {})) {
        const normalizedTimestamp = Number(timestamp);
        if (!peerId || !Number.isFinite(normalizedTimestamp)) continue;
        const previous = this._activity.get(peerId) || 0;
        if (normalizedTimestamp > previous) this._activity.set(peerId, normalizedTimestamp);
      }
    },

    rebuildScene() {
      const scene = this._scene;
      if (!scene) return;
      if (this._peerColorAlgorithmVersion !== PEER_COLOR_ALGORITHM_VERSION) {
        this._peerColorById.clear();
        this._peerColorAlgorithmVersion = PEER_COLOR_ALGORITHM_VERSION;
      }

      const previousById = new Map(scene.nodes.map((node) => [node.id, node]));
      const previousIds = scene.nodeIds;
      const nextNodes = (this.nodes || [])
        .map((input) => {
          const id = canonicalPeerId(input?.id);
          if (!id) return null;
          const previous = previousById.get(id);
          const position = previous || normalizedPeerPosition(id, Boolean(input.isSelf));
          const requestedScale = Number(input.distanceScale);
          if (!this._peerColorById.has(id)) {
            this._peerColorById.set(id, assignPeerColor(id));
          }
          return {
            ...input,
            id,
            // Self is a role in this local view, not a second identity. Remote
            // nodes show the canonical compact ID; the center node says (You)
            // while its full canonical ID remains available in the tooltip.
            label: input.isSelf ? '(You)' : (this.nameByPeer?.[id] || formatPeerId(id)),
            color: this._peerColorById.get(id),
            distanceScale: Number.isFinite(requestedScale)
              ? Math.max(0.35, Math.min(1, requestedScale))
              : 1,
            bornAt: previous?.bornAt || Date.now(),
            // A peer's world position is assigned once from its ID and is
            // retained across every discovery/connection state change.
            x: position.x,
            y: position.y,
            z: position.z,
          };
        })
        .filter(Boolean);

      if (previousIds.size > 0) {
        const now = Date.now();
        for (const node of nextNodes) {
          if (!previousIds.has(node.id)) this._activity.set(node.id, now);
        }
      }

      const nextIds = new Set(nextNodes.map((node) => node.id));
      if (this._visualStateByPeerId) {
        for (const node of nextNodes) {
          const visualState = this._visualStateByPeerId.get(node.id);
          if (!visualState) continue;
          visualState.reappearing = visualState.present === false;
          visualState.present = true;
        }
        for (const [peerId, visualState] of this._visualStateByPeerId) {
          if (!nextIds.has(peerId)) visualState.present = false;
        }
      }
      const renderNodes = nextNodes.slice();
      for (const previousNode of scene.nodes) {
        if (nextIds.has(previousNode.id)) continue;
        const visualState = this._visualStateByPeerId?.get(previousNode.id);
        if (!visualState) continue;
        visualState.present = false;
        if (
          !Number.isFinite(visualState.visibilityOpacity)
          || visualState.visibilityOpacity > NODE_EXIT_VISIBILITY_EPSILON
        ) {
          renderNodes.push({ ...previousNode, exiting: true });
        }
      }
      const links = (this.links || [])
        .map((link) => {
          const source = String(typeof link.source === 'object' ? link.source?.id : link.source || '').trim();
          const target = String(typeof link.target === 'object' ? link.target?.id : link.target || '').trim();
          if (!source || !target || !nextIds.has(source) || !nextIds.has(target)) return null;
          const [canonicalSource, canonicalTarget] = source < target ? [source, target] : [target, source];
          return {
            key: `${canonicalSource}\u0000${canonicalTarget}`,
            source: canonicalSource,
            target: canonicalTarget,
            direct: Boolean(link.direct),
            exiting: false,
          };
        })
        .filter(Boolean);
      const activeLinkKeys = new Set(links.map((link) => link.key));
      for (const linkKey of this._linkVisualStateByKey?.keys() || []) {
        if (!activeLinkKeys.has(linkKey)) this._linkVisualStateByKey.delete(linkKey);
      }

      scene.nodes = renderNodes;
      scene.nodeIds = nextIds;
      scene.links = links;
      this.resizeCanvas();
    },

    resizeCanvas() {
      const scene = this._scene;
      if (!scene?.canvas || !scene.ctx) return;
      const rect = scene.canvas.getBoundingClientRect();
      const width = Math.max(1, Math.floor(rect.width));
      const height = Math.max(1, Math.floor(rect.height));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const pixelWidth = Math.round(width * dpr);
      const pixelHeight = Math.round(height * dpr);

      if (scene.canvas.width !== pixelWidth || scene.canvas.height !== pixelHeight) {
        scene.canvas.width = pixelWidth;
        scene.canvas.height = pixelHeight;
      }
      scene.width = width;
      scene.height = height;
      scene.dpr = dpr;
    },

    activityStrength(peerId, now) {
      const startedAt = this._activity?.get(peerId);
      if (!startedAt) return 0;
      const age = now - startedAt;
      // The banner uses a 1.2–1.8 second activity window per node.
      const duration = 1200 + (hashPeerId(`${peerId}:activity-duration`) % 601);
      if (age < 0 || age >= duration) {
        if (age >= duration) this._activity.delete(peerId);
        return 0;
      }

      const phase = age / duration;
      if (phase < 0.2) return phase / 0.2;
      if (phase < 0.8) return 1;
      return 1 - (phase - 0.8) / 0.2;
    },

    projectNodes(scene, now) {
      const scale = Math.min(scene.width, scene.height) * 0.34;
      const centerX = scene.width / 2;
      const centerY = scene.height / 2;

      return scene.nodes.map((node) => {
        // Size reflects shortest-path distance from this peer, independent of
        // camera perspective. Direct peers retain the full remote radius.
        const sizeProfile = peerSizeProfile(node.id, node.hopDistance, node.isSelf);
        const baseRadius = sizeProfile.circleRadius;
        const hops = Number(node.hopDistance);
        const dead = !node.isSelf && Boolean(node.isFading || node.exiting);
        const background = !node.isSelf && !dead && Number.isFinite(hops) && hops >= BACKGROUND_HOPS;
        const backgroundVariation = hashPeerId(`${node.id}:background`) / 0xffffffff;
        const starPointRadius = dead
          ? DEAD_STAR_RADIUS
          : background
            ? 0.42 + backgroundVariation * 0.22
            : sizeProfile.starPointRadius || DISTANT_STAR_POINT_RADIUS;
        const distantPoint = !node.isSelf && (baseRadius < DISTANT_STAR_RADIUS_THRESHOLD || dead || background);
        const rotationSpeedFactor = peerRotationSpeedFactor(
          node.id,
          node.hopDistance,
          node.isSelf,
        );
        let visualState = this._visualStateByPeerId.get(node.id);
        if (!visualState) {
          visualState = {
            distantPoint,
            present: true,
            reappearing: false,
            renderAnchorX: Number.NaN,
            renderAnchorY: Number.NaN,
            renderScreenX: Number.NaN,
            renderScreenY: Number.NaN,
            lastProjectedAt: now,
            rotationSpeedFactor,
            rotationOffset: 0,
            starAnchorX: null,
            starAnchorY: null,
            starRotationY: scene.rotationY * rotationSpeedFactor,
            displayRadius: distantPoint ? starPointRadius : null,
            starPointRadius,
            starShrinkFromRadius: starPointRadius,
            starShrinkStartedAt: null,
            positionTransitionDurationMs: null,
            positionTransitionFromX: null,
            positionTransitionFromY: null,
            positionTransitionStartedAt: null,
            circleGrowthDurationMs: STAR_TO_CIRCLE_GROWTH_MS,
            circleGrowthStartedAt: null,
            beginCirclePositionTransition: false,
            labelOpacity: 0,
            visibilityOpacity: 0,
          };
          this._visualStateByPeerId.set(node.id, visualState);
        } else if (visualState.rotationSpeedFactor !== rotationSpeedFactor) {
          // Preserve the exact current orbital phase when a topology update
          // moves a peer into a different speed band or HMR changes the bands.
          const previousSpeedFactor = Number.isFinite(visualState.rotationSpeedFactor)
            ? visualState.rotationSpeedFactor
            : 1;
          const currentRotationY = scene.rotationY * previousSpeedFactor
            + (Number.isFinite(visualState.rotationOffset) ? visualState.rotationOffset : 0);
          visualState.rotationSpeedFactor = rotationSpeedFactor;
          visualState.rotationOffset = currentRotationY
            - scene.rotationY * rotationSpeedFactor;
        }
        if (visualState.distantPoint !== distantPoint) {
          if (distantPoint) {
            // Stop at the exact current orbital phase and screen position.
            visualState.starRotationY = scene.rotationY * visualState.rotationSpeedFactor
              + visualState.rotationOffset;
            visualState.starAnchorX = Number.isFinite(visualState.renderScreenX)
              ? (visualState.renderScreenX - centerX) / scale
              : null;
            visualState.starAnchorY = Number.isFinite(visualState.renderScreenY)
              ? (visualState.renderScreenY - centerY) / scale
              : null;
            visualState.starShrinkFromRadius = Number.isFinite(visualState.displayRadius)
              ? visualState.displayRadius
              : Math.max(3.25, baseRadius);
            visualState.starShrinkStartedAt = now;
            visualState.positionTransitionStartedAt = null;
            visualState.circleGrowthStartedAt = null;
          } else {
            // Resume from the star's frozen orbital phase. The shared graph
            // clock supplies movement at this peer's distance-adjusted speed.
            visualState.rotationOffset = visualState.starRotationY
              - scene.rotationY * visualState.rotationSpeedFactor;
            visualState.circleGrowthFromRadius = Number.isFinite(visualState.displayRadius)
              ? visualState.displayRadius
              : starPointRadius;
            visualState.starShrinkStartedAt = null;
            visualState.circleGrowthDurationMs = STAR_TO_CIRCLE_GROWTH_MS;
            visualState.circleGrowthStartedAt = now;
            visualState.beginCirclePositionTransition = true;
          }
          visualState.distantPoint = distantPoint;
        }
        const previousStarPointRadius = Number.isFinite(visualState.starPointRadius)
          ? visualState.starPointRadius
          : starPointRadius;
        if (
          distantPoint
          && Math.abs(previousStarPointRadius - starPointRadius) > 0.001
        ) {
          // A peer that moves between distant hop tiers must resize from its
          // currently rendered point instead of popping to the new tier size.
          visualState.starShrinkFromRadius = Number.isFinite(visualState.displayRadius)
            ? visualState.displayRadius
            : previousStarPointRadius;
          visualState.starShrinkStartedAt = now;
        }
        visualState.starPointRadius = starPointRadius;

        // Dead: remember where it died (it stays there) and when.
        if (dead && !visualState.dead) {
          visualState.dead = true;
          visualState.deadSince = now;
          visualState.deadAnchorX = Number.isFinite(visualState.renderScreenX) ? (visualState.renderScreenX - centerX) / scale : null;
          visualState.deadAnchorY = Number.isFinite(visualState.renderScreenY) ? (visualState.renderScreenY - centerY) / scale : null;
        } else if (!dead && visualState.dead) {
          // Back to life: it rejoins the turning graph from where it stood.
          visualState.dead = false;
          visualState.deadSince = null;
          visualState.exitSince = null;
          visualState.beginCirclePositionTransition = true;
        }
        if (node.exiting && !Number.isFinite(visualState.exitSince)) visualState.exitSince = now;
        const deadFade = dead
          ? Math.max(0, 1 - (now - visualState.deadSince) / DEAD_FADE_MS)
            * (node.exiting ? Math.max(0, 1 - (now - visualState.exitSince) / DEAD_EXIT_FADE_MS) : 1)
          : 1;
        const labelFade = dead
          ? Math.max(0, 1 - (now - visualState.deadSince) / DEAD_LABEL_FADE_MS)
            * (node.exiting ? Math.max(0, 1 - (now - visualState.exitSince) / (DEAD_EXIT_FADE_MS * 0.4)) : 1)
          : 1;

        const layerTurn = background ? BACKGROUND_PARALLAX : 1;
        const effectiveRotationY = RIGID_ROTATION
          ? scene.rotationY * layerTurn
          : distantPoint
            ? visualState.starRotationY
            : scene.rotationY * visualState.rotationSpeedFactor + visualState.rotationOffset;
        const cosY = Math.cos(effectiveRotationY);
        const sinY = Math.sin(effectiveRotationY);
        // A gentle nod as it turns, plus any tilt the pointer gave it (raeder.io);
        // the background layer nods and tilts less, as it turns less.
        const tiltX = Math.sin(effectiveRotationY * 0.3) * 0.1 + (scene.rotationX || 0) * layerTurn;
        const cosX = Math.cos(tiltX);
        const sinX = Math.sin(tiltX);
        const spread = background ? BACKGROUND_SPREAD : 1;
        const worldX = node.x * spread;
        const worldY = node.y * spread;
        const worldZ = node.z * spread;
        const autoX = worldX * cosY + worldZ * sinY;
        const autoZ = -worldX * sinY + worldZ * cosY;
        const rotatedY = worldY * cosX - autoZ * sinX;
        const rotatedZ = worldY * sinX + autoZ * cosX;
        const perspective = 3.2 / (3.2 + rotatedZ);
        const activity = this.activityStrength(node.id, now);
        const intro = Math.min(1, Math.max(0.18, (now - node.bornAt) / 520));
        // HMR can preserve visual-state objects created before this timestamp
        // field existed. Treat those as one normal frame old so the continuity
        // limiter is active immediately instead of receiving NaN.
        const previousProjectionAt = Number.isFinite(visualState.lastProjectedAt)
          ? visualState.lastProjectedAt
          : now - 16;
        const frameElapsedMs = Math.min(50, Math.max(1, now - previousProjectionAt));
        const visibilityTarget = visualState.present === false || node.exiting ? 0 : 1;
        if (node.exiting && !node.isSelf) {
          // A peer that left fades as a still star rather than blinking out.
          visualState.visibilityOpacity = Math.min(
            Number.isFinite(visualState.visibilityOpacity) ? visualState.visibilityOpacity : 1,
            deadFade,
          );
        } else if (!Number.isFinite(visualState.visibilityOpacity)) {
          // HMR may add this field to already-rendered peers. Preserve their
          // current visibility; only actual additions begin at zero.
          visualState.visibilityOpacity = 1;
        } else {
          const visibilityBlend = 1 - Math.exp(-frameElapsedMs / NODE_VISIBILITY_RESPONSE_MS);
          visualState.visibilityOpacity += (
            visibilityTarget - visualState.visibilityOpacity
          ) * visibilityBlend;
        }
        const labelTargetOpacity = distantPoint ? 0.84 : 1;
        if (!Number.isFinite(visualState.labelOpacity)) {
          // Preserve labels when HMR upgrades an existing visual-state object.
          visualState.labelOpacity = labelTargetOpacity;
        } else {
          const labelBlend = 1 - Math.exp(-frameElapsedMs / LABEL_OPACITY_RESPONSE_MS);
          visualState.labelOpacity += (labelTargetOpacity - visualState.labelOpacity) * labelBlend;
        }
        const targetRadius = baseRadius * (0.72 + intro * 0.28);
        const radius = !distantPoint && !Number.isFinite(visualState.circleGrowthStartedAt)
          ? limitRadiusChange(visualState.displayRadius, targetRadius, frameElapsedMs)
          : targetRadius;
        const orbitScreenX = centerX + autoX * scale * perspective;
        const orbitScreenY = centerY + rotatedY * scale * perspective;
        if (!distantPoint && visualState.beginCirclePositionTransition) {
          const previousScreenX = Number.isFinite(visualState.renderScreenX)
            ? visualState.renderScreenX
            : orbitScreenX;
          const previousScreenY = Number.isFinite(visualState.renderScreenY)
            ? visualState.renderScreenY
            : orbitScreenY;
          const travelDistance = Math.hypot(
            orbitScreenX - previousScreenX,
            orbitScreenY - previousScreenY,
          );
          const orbitRadius = Math.max(24, Math.hypot(orbitScreenX - centerX, orbitScreenY - centerY));
          const rotationSpeed = Math.max(
            0.004,
            orbitRadius * GRAPH_ROTATION_RADIANS_PER_MS * Math.max(0.25, visualState.rotationSpeedFactor),
          );
          const transitionDuration = Math.max(
            STAR_TO_CIRCLE_GROWTH_MS,
            Math.min(12_000, travelDistance / rotationSpeed),
          );
          visualState.positionTransitionFromX = previousScreenX;
          visualState.positionTransitionFromY = previousScreenY;
          visualState.positionTransitionStartedAt = now;
          visualState.positionTransitionDurationMs = transitionDuration;
          visualState.circleGrowthDurationMs = transitionDuration;
          visualState.beginCirclePositionTransition = false;
        }
        if (distantPoint && visualState.starAnchorX == null) {
          visualState.starAnchorX = (orbitScreenX - centerX) / scale;
          visualState.starAnchorY = (orbitScreenY - centerY) / scale;
        }

        // Distant peers turn with the rest when the graph turns as one body;
        // a dead peer stays where it died.
        const frozen = dead && visualState.deadAnchorX != null;
        let screenX = frozen
          ? centerX + visualState.deadAnchorX * scale
          : distantPoint && !RIGID_ROTATION
            ? centerX + visualState.starAnchorX * scale
            : orbitScreenX;
        let screenY = frozen
          ? centerY + visualState.deadAnchorY * scale
          : distantPoint && !RIGID_ROTATION
            ? centerY + visualState.starAnchorY * scale
            : orbitScreenY;
        if (visualState.reappearing) {
          const previousScreenX = Number.isFinite(visualState.renderAnchorX)
            ? centerX + visualState.renderAnchorX * scale
            : screenX;
          const previousScreenY = Number.isFinite(visualState.renderAnchorY)
            ? centerY + visualState.renderAnchorY * scale
            : screenY;
          const travelDistance = Math.hypot(screenX - previousScreenX, screenY - previousScreenY);
          const orbitRadius = Math.max(24, Math.hypot(screenX - centerX, screenY - centerY));
          const rotationSpeed = Math.max(0.006, orbitRadius * GRAPH_ROTATION_RADIANS_PER_MS);
          const transitionDuration = Math.max(
            STAR_TO_CIRCLE_GROWTH_MS,
            Math.min(12_000, travelDistance / rotationSpeed),
          );
          if (!distantPoint) {
            visualState.positionTransitionFromX = previousScreenX;
            visualState.positionTransitionFromY = previousScreenY;
            visualState.positionTransitionStartedAt = now;
            visualState.positionTransitionDurationMs = transitionDuration;
            visualState.circleGrowthFromRadius = starPointRadius;
            visualState.circleGrowthStartedAt = now;
            visualState.circleGrowthDurationMs = transitionDuration;
          } else {
            visualState.positionTransitionStartedAt = null;
          }
          visualState.reappearing = false;
        }
        if (!distantPoint && Number.isFinite(visualState.positionTransitionStartedAt)) {
          const transitionProgress = Math.min(1, Math.max(
            0,
            (now - visualState.positionTransitionStartedAt) / visualState.positionTransitionDurationMs,
          ));
          screenX = visualState.positionTransitionFromX
            + (screenX - visualState.positionTransitionFromX) * transitionProgress;
          screenY = visualState.positionTransitionFromY
            + (screenY - visualState.positionTransitionFromY) * transitionProgress;
          if (transitionProgress >= 1) visualState.positionTransitionStartedAt = null;
        }
        const circleGrowthProgress = !distantPoint && Number.isFinite(visualState.circleGrowthStartedAt)
          ? Math.min(1, Math.max(
            0,
            (now - visualState.circleGrowthStartedAt) / visualState.circleGrowthDurationMs,
          ))
          : 1;
        if (circleGrowthProgress >= 1) visualState.circleGrowthStartedAt = null;
        const starShrinkProgress = distantPoint && Number.isFinite(visualState.starShrinkStartedAt)
          ? Math.min(1, Math.max(
            0,
            (now - visualState.starShrinkStartedAt) / STAR_TO_CIRCLE_GROWTH_MS,
          ))
          : (distantPoint ? 1 : 0);
        if (starShrinkProgress >= 1) visualState.starShrinkStartedAt = null;
        // How far the turning itself moves this node this frame (radius x
        // angle, with room to spare); the travel limit never holds that back.
        const turnRate = this.rotationPaused || dead ? 0 : (Math.abs(scene.spinY || 0) + Math.abs(scene.spinX || 0)) * layerTurn;
        const rotationTravel = Math.hypot(orbitScreenX - centerX, orbitScreenY - centerY)
          * turnRate * frameElapsedMs * 1.5 + 0.5;
        const continuousPosition = limitScreenTravel(
          visualState.renderScreenX,
          visualState.renderScreenY,
          screenX,
          screenY,
          frameElapsedMs,
          rotationTravel,
        );
        screenX = continuousPosition.x;
        screenY = continuousPosition.y;
        visualState.renderScreenX = screenX;
        visualState.renderScreenY = screenY;
        visualState.lastProjectedAt = now;
        visualState.renderAnchorX = (screenX - centerX) / scale;
        visualState.renderAnchorY = (screenY - centerY) / scale;

        return {
          ...node,
          activity,
          // Background dots are drawn first (furthest), then dead stars, then the graph.
          depth: background ? 100 + rotatedZ : dead ? 50 : distantPoint && !RIGID_ROTATION ? node.z : rotatedZ,
          background,
          dead,
          deadFade,
          distantPoint,
          circleGrowthProgress,
          circleGrowthFromRadius: visualState.circleGrowthFromRadius ?? starPointRadius,
          starShrinkProgress,
          starShrinkFromRadius: visualState.starShrinkFromRadius,
          starPointRadius: visualState.starPointRadius,
          labelOpacity: visualState.labelOpacity * labelFade * (background ? 0.55 : 1),
          visibilityOpacity: visualState.visibilityOpacity,
          radius,
          screenX,
          screenY,
        };
      });
    },

    drawBackground(ctx, width, height) {
      const vignette = ctx.createRadialGradient(width * 0.5, height * 0.48, 0, width * 0.5, height * 0.5, Math.max(width, height) * 0.72);
      vignette.addColorStop(0, 'rgba(255, 255, 255, 0.025)');
      vignette.addColorStop(0.58, 'rgba(0, 0, 0, 0.08)');
      vignette.addColorStop(1, 'rgba(0, 0, 0, 0.42)');
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, width, height);
    },

    drawLegend(ctx, width, height, projectedNodes = []) {
      const left = 16;
      const corner = 10;
      const iconX = left + 19;
      const labelX = left + 40;
      const legendFont = '500 11px Archivo, system-ui, sans-serif';
      const rowGap = 24;
      const selfNode = projectedNodes.find((node) => node.isSelf);
      const selfAppearance = selfNode ? nodeCoreAppearance(selfNode) : null;
      const items = [
        {
          label: selfNode?.id ? `You (${this.nameByPeer?.[selfNode.id] || formatPeerId(selfNode.id)})` : 'You',
          type: 'node',
          radius: 12,
          color: selfAppearance?.color || 'rgba(217, 223, 227, 0.82)',
          alpha: selfAppearance?.alpha ?? 1,
        },
        // Peers keep their own colours; the legend shows size, so it is drawn in bone.
        { label: '1 hop', type: 'node', radius: 8, color: 'rgba(217, 223, 227, 0.6)' },
        { label: '2 hops', type: 'node', radius: 8 / Math.sqrt(2), color: 'rgba(217, 223, 227, 0.5)' },
        { label: '3 or 4 hops', type: 'star', radius: DISTANT_STAR_POINT_RADIUS, color: 'rgba(217, 223, 227, 0.9)' },
        { label: '5 or more (far away)', type: 'star', radius: 0.6, color: 'rgba(217, 223, 227, 0.55)', faint: true },
        { label: 'Gone (fading)', type: 'star', radius: DEAD_STAR_RADIUS, color: 'rgba(217, 223, 227, 0.4)', faint: true },
        // As the graph and the Console show one: a dot in a ring.
        { label: 'AI helper', type: 'helper', radius: 4, color: 'rgba(217, 223, 227, 0.7)' },
        { label: 'Direct', type: 'line' },
        { label: 'Relayed', type: 'line', relayed: true },
        // As the graph shows it: the peer's own colour, in a green halo.
        { label: 'Sending now', type: 'active', radius: 4, color: 'rgba(217, 223, 227, 0.85)' },
      ];

      const panelHeight = items.length * rowGap + 20;
      const top = height - panelHeight - 14;
      const rowStartY = top + 22;

      ctx.save();
      ctx.font = legendFont;
      const widestLabel = Math.max(...items.map((item) => ctx.measureText(item.label).width));
      const desiredPanelWidth = Math.ceil(labelX - left + widestLabel + 12);
      const panelWidth = Math.max(
        corner * 2,
        Math.min(desiredPanelWidth, Math.max(corner * 2, width - left - 16)),
      );
      ctx.beginPath();
      ctx.moveTo(left + corner, top);
      ctx.lineTo(left + panelWidth - corner, top);
      ctx.quadraticCurveTo(left + panelWidth, top, left + panelWidth, top + corner);
      ctx.lineTo(left + panelWidth, top + panelHeight - corner);
      ctx.quadraticCurveTo(left + panelWidth, top + panelHeight, left + panelWidth - corner, top + panelHeight);
      ctx.lineTo(left + corner, top + panelHeight);
      ctx.quadraticCurveTo(left, top + panelHeight, left, top + panelHeight - corner);
      ctx.lineTo(left, top + corner);
      ctx.quadraticCurveTo(left, top, left + corner, top);
      ctx.closePath();
      ctx.fillStyle = 'rgba(17, 21, 24, 0.62)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(217, 223, 227, 0.1)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.font = legendFont;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(217, 223, 227, 0.72)';

      items.forEach((item, index) => {
        const rowY = rowStartY + index * rowGap;
        if (item.type === 'line') {
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(iconX - 10, rowY);
          ctx.lineTo(iconX + 10, rowY);
          // Brighter than on the graph so a short sample reads, in the same colours.
          // Direct links are bright and solid; relayed ones the same line, faint.
          ctx.strokeStyle = `rgba(217, 223, 227, ${item.relayed ? 0.75 * RELAYED_LINK_DIM : 0.75})`;
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.restore();
        } else {
          ctx.save();
          if (item.type === 'active') {
            // A link carrying the message (as linkStroke draws it at full
            // activity), and the peer sending it in its halo.
            ctx.beginPath();
            ctx.moveTo(iconX - 13, rowY);
            ctx.lineTo(iconX + 13, rowY);
            ctx.strokeStyle = linkStroke(1);
            ctx.lineWidth = 1;
            ctx.stroke();
            // The same halo drawNode gives a sending peer: 1.8x, green, 0.32.
            ctx.globalAlpha = 0.32;
            ctx.fillStyle = 'rgb(86, 176, 156)';
            ctx.beginPath();
            ctx.arc(iconX, rowY, item.radius * 1.8, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.beginPath();
          ctx.arc(iconX, rowY, item.radius || 2, 0, Math.PI * 2);
          ctx.globalAlpha = item.alpha ?? 1;
          ctx.fillStyle = item.color || 'rgba(217, 223, 227, 0.6)';
          if (item.type === 'star') {
            ctx.shadowColor = 'rgba(217, 223, 227, 0.7)';
            ctx.shadowBlur = item.faint ? 2 : 5;
          }
          ctx.fill();
          if (item.type === 'helper') {
            ctx.beginPath();
            ctx.arc(iconX, rowY, item.radius + 4, 0, Math.PI * 2);
            ctx.strokeStyle = item.color;
            ctx.lineWidth = 1.4;
            ctx.stroke();
          }
          ctx.restore();
        }
        ctx.fillText(item.label, labelX, rowY);
      });
      ctx.restore();
    },

    drawLink(ctx, link, byId, now) {
      const liveSource = byId.get(link.source);
      const liveTarget = byId.get(link.target);
      const directTarget = link.direct ? 1 : 0;
      // A gone peer has no lines: they go out as it turns into a still star.
      const touchesGone = Boolean(liveSource?.dead || liveTarget?.dead);
      const visibilityTarget = link.exiting || touchesGone ? 0 : 1;
      let state = this._linkVisualStateByKey.get(link.key);
      if (!state) {
        if (!liveSource || !liveTarget) return false;
        state = {
          directFrom: directTarget,
          directMix: directTarget,
          directTarget,
          directStartedAt: now,
          glow: 0,
          lastFrameAt: now,
          // Topology lines appear and disappear atomically with the CECR
          // snapshot so the canvas can never contradict the Gossip count.
          visibility: visibilityTarget,
          visibilityFrom: visibilityTarget,
          visibilityTarget,
          visibilityStartedAt: now,
          sourceScreenX: liveSource.screenX,
          sourceScreenY: liveSource.screenY,
          targetScreenX: liveTarget.screenX,
          targetScreenY: liveTarget.screenY,
        };
        this._linkVisualStateByKey.set(link.key, state);
      }

      if (liveSource) {
        state.sourceScreenX = liveSource.screenX;
        state.sourceScreenY = liveSource.screenY;
      }
      if (liveTarget) {
        state.targetScreenX = liveTarget.screenX;
        state.targetScreenY = liveTarget.screenY;
      }
      if (
        !Number.isFinite(state.sourceScreenX)
        || !Number.isFinite(state.sourceScreenY)
        || !Number.isFinite(state.targetScreenX)
        || !Number.isFinite(state.targetScreenY)
      ) return false;

      const activity = Math.max(liveSource?.activity || 0, liveTarget?.activity || 0);

      state.directMix = transitionValue(
        state.directFrom,
        state.directTarget,
        state.directStartedAt,
        LINK_STYLE_TRANSITION_MS,
        now,
      );
      if (state.directTarget !== directTarget) {
        state.directFrom = state.directMix;
        state.directTarget = directTarget;
        state.directStartedAt = now;
      }
      state.visibility = transitionValue(
        state.visibilityFrom,
        state.visibilityTarget,
        state.visibilityStartedAt,
        LINK_VISIBILITY_TRANSITION_MS,
        now,
      );
      if (state.visibilityTarget !== visibilityTarget) {
        state.visibilityFrom = state.visibility;
        state.visibilityTarget = visibilityTarget;
        state.visibilityStartedAt = now;
      }
      const elapsed = Math.min(100, Math.max(0, now - state.lastFrameAt));
      const glowBlend = 1 - Math.exp(-elapsed / LINK_GLOW_RESPONSE_MS);
      state.glow += (activity - state.glow) * glowBlend;
      state.lastFrameAt = now;

      // Relayed links are solid like direct ones, only fainter.
      const strokeVariant = (weight, relayed) => {
        const opacity = state.visibility * weight;
        if (opacity <= 0.002) return;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(state.sourceScreenX, state.sourceScreenY);
        ctx.lineTo(state.targetScreenX, state.targetScreenY);

        // A quiet bone line; while a message crosses it, it turns the
        // accent green and brightens, with no blur (as on raeder.io).
        ctx.globalAlpha = opacity * (relayed ? RELAYED_LINK_DIM : 1);
        ctx.lineWidth = 1;
        ctx.strokeStyle = linkStroke(state.glow);
        ctx.stroke();
        ctx.restore();
      };

      strokeVariant(1 - state.directMix, true);
      strokeVariant(state.directMix, false);
      if (link.exiting && state.visibility <= 0.002) {
        this._linkVisualStateByKey.delete(link.key);
        return false;
      }
      return true;
    },

    drawNode(ctx, node) {
      const visibilityOpacity = Math.max(
        0,
        Math.min(1, Number(node.visibilityOpacity) || 0),
      );
      if (visibilityOpacity <= 0.001) return;
      const {
        growthProgress,
        easedGrowth,
        easedShrink,
        color: activityColor,
        alpha: coreAlpha,
      } = nodeCoreAppearance(node);
      const starPointRadius = Number.isFinite(node.starPointRadius)
        ? node.starPointRadius
        : DISTANT_STAR_POINT_RADIUS;
      const fullCircleRadius = Math.max(3.25, node.radius);
      const shrinkFromRadius = Number.isFinite(node.starShrinkFromRadius)
        ? node.starShrinkFromRadius
        : fullCircleRadius;
      const growthFromRadius = Number.isFinite(node.circleGrowthFromRadius)
        ? node.circleGrowthFromRadius
        : starPointRadius;
      const radius = node.distantPoint
        ? shrinkFromRadius + (starPointRadius - shrinkFromRadius) * easedShrink
        : growthFromRadius + (fullCircleRadius - growthFromRadius) * easedGrowth;
      const visualState = this._visualStateByPeerId.get(node.id);
      if (visualState) visualState.displayRadius = radius;
      node.renderRadius = radius;
      // Match the banner's two-mesh treatment: a flat core plus a 1.5x
      // translucent outer circle that exists only during real peer activity.
      // The halo is the accent green, as on raeder.io (a halo 1.8x the node);
      // the core keeps the peer's own colour so peers stay told apart.
      const glowRadius = node.distantPoint
        ? Math.max(4.5, radius * 1.8)
        : Math.max(4.5 * (1 - easedGrowth), radius * 1.8);
      ctx.save();
      if (node.distantPoint || growthProgress < 0.2) {
        // Far and dead stars glimmer less than the graph's own.
        ctx.shadowColor = 'rgba(255, 255, 255, 0.78)';
        ctx.shadowBlur = (node.background || node.dead ? 2 : 6) + node.activity * 5;
      }
      if (node.activity > 0) {
        ctx.globalAlpha = node.activity * 0.32 * visibilityOpacity;
        ctx.fillStyle = 'rgb(86, 176, 156)';
        ctx.beginPath();
        ctx.arc(node.screenX, node.screenY, glowRadius, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.globalAlpha = coreAlpha * visibilityOpacity;
      const logo = this.logoNodes && !node.distantPoint && radius > DISTANT_STAR_RADIUS_THRESHOLD
        ? logoIn(activityColor)
        : null;
      if (logo) {
        const size = radius * 2 * LOGO_SCALE;
        ctx.drawImage(logo, node.screenX - size / 2, node.screenY - size / 2, size, size);
      } else {
        ctx.fillStyle = activityColor;
        ctx.beginPath();
        ctx.arc(node.screenX, node.screenY, radius, 0, Math.PI * 2);
        ctx.fill();
      }
      // An AI helper: a ring round it (the Console's mark for one).
      if (this.roleByPeer?.[node.id] === 'ai-helper' && !node.distantPoint && radius > DISTANT_STAR_RADIUS_THRESHOLD) {
        ctx.save();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = activityColor;
        ctx.globalAlpha = coreAlpha * visibilityOpacity * 0.8;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(node.screenX, node.screenY, radius * (logo ? LOGO_SCALE : 1) + 4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // A distant peer is still a real peer. Keep its exact ID prefix visible
      // after the circle contracts into a star so every live identity can be
      // located on every graph where it is known.
      // Label opacity has its own persistent transition state. Never derive it
      // directly from a connection-state branch: star/circle changes would
      // otherwise replace 0.84 with 0 for one frame and visibly flash the ID.
      const labelOpacity = Math.max(0, Math.min(1, Number(node.labelOpacity) || 0));
      if (labelOpacity > 0) {
        ctx.globalAlpha = labelOpacity * visibilityOpacity;
        ctx.shadowColor = 'rgba(0, 0, 0, 0.78)';
        ctx.shadowBlur = 4;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
        ctx.font = '700 10px Monaco, "Courier New", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(node.label, node.screenX, node.screenY + radius + 6);
      }
      ctx.restore();
    },

    paintFrame(timestamp) {
      const scene = this._scene;
      if (!scene?.ctx || !scene.canvas?.isConnected) return;
      scene.animationFrame = null;

      const elapsed = scene.lastFrameAt ? Math.min(50, timestamp - scene.lastFrameAt) : 16;
      scene.lastFrameAt = timestamp;
      if (!this.rotationPaused) {
        // Spin relaxes toward its resting speed after a push from the pointer.
        const rest = GRAPH_ROTATION_RADIANS_PER_MS * scene.rotationDirection;
        const relax = Math.min(1, elapsed * STEER_RELAX_PER_MS);
        scene.spinY += (rest - scene.spinY) * relax;
        scene.spinX += (0 - scene.spinX) * relax;
        scene.rotationY += elapsed * scene.spinY;
        scene.rotationX += elapsed * scene.spinX;
      }

      const ctx = scene.ctx;
      ctx.setTransform(scene.dpr, 0, 0, scene.dpr, 0, 0);
      ctx.clearRect(0, 0, scene.width, scene.height);
      this.drawBackground(ctx, scene.width, scene.height);

      const now = Date.now();
      const projected = this.projectNodes(scene, now);
      scene.projectedNodes = projected;
      const byId = new Map(projected.map((node) => [node.id, node]));
      scene.links = scene.links.filter((link) => this.drawLink(ctx, link, byId, now));
      projected.slice().sort((a, b) => b.depth - a.depth).forEach((node) => this.drawNode(ctx, node));
      this.drawLegend(ctx, scene.width, scene.height, projected);

      const completedExitIds = new Set(
        projected
          .filter((node) => node.exiting && node.visibilityOpacity <= NODE_EXIT_VISIBILITY_EPSILON)
          .map((node) => node.id),
      );
      if (completedExitIds.size > 0) {
        scene.nodes = scene.nodes.filter((node) => !completedExitIds.has(node.id));
        for (const peerId of completedExitIds) {
          if (scene.nodeIds.has(peerId)) continue;
          this._visualStateByPeerId.delete(peerId);
          this._activity.delete(peerId);
        }
      }

      scene.projectedNodes = projected.filter((node) => node.visibilityOpacity > 0.05);
      if (this._pointerPosition) {
        this.updateTooltipAt(this._pointerPosition.x, this._pointerPosition.y);
      }
      scene.animationFrame = requestAnimationFrame(scene.paint);
    },

    findHoveredNode(scene, x, y) {
      if (!scene?.ctx) return null;
      scene.ctx.save();
      scene.ctx.font = '700 10px Monaco, "Courier New", monospace';
      const candidates = scene.projectedNodes
        .filter((node) => node.visibilityOpacity > 0.1)
        .map((node) => {
          const radius = Number.isFinite(node.renderRadius) ? node.renderRadius : node.radius;
          const distance = Math.hypot(node.screenX - x, node.screenY - y);
          const labelWidth = scene.ctx.measureText(node.label).width;
          const labelTop = node.screenY + radius + 4;
          const labelHit = x >= node.screenX - labelWidth / 2 - 4
            && x <= node.screenX + labelWidth / 2 + 4
            && y >= labelTop - 2
            && y <= labelTop + 15;
          const circleHit = distance <= Math.max(8, radius + 5);
          return { node, labelHit, circleHit, distance };
        })
        .filter((candidate) => candidate.labelHit || candidate.circleHit)
        .sort((a, b) => (
          Number(b.labelHit) - Number(a.labelHit)
          || a.distance - b.distance
          || a.node.depth - b.node.depth
        ));
      scene.ctx.restore();
      return candidates[0]?.node || null;
    },

    updateTooltipAt(x, y, rect = null) {
      const scene = this._scene;
      if (!scene?.canvas) return;
      const hovered = this.findHoveredNode(scene, x, y);

      if (!hovered) {
        if (this.tooltip.visible) this.tooltip.visible = false;
        scene.canvas.style.cursor = 'default';
        return;
      }

      scene.canvas.style.cursor = 'pointer';
      const canvasRect = rect || scene.canvas.getBoundingClientRect();
      const hopDistance = hovered.hopDistance == null ? Number.NaN : Number(hovered.hopDistance);
      const hopDetail = Number.isInteger(hopDistance) && hopDistance >= 0
        ? `${hopDistance} ${hopDistance === 1 ? 'hop' : 'hops'} away`
        : 'Temporarily awaiting a topology route';
      const nextTooltip = {
        visible: true,
        x: Math.max(12, Math.min(canvasRect.width - 210, x + 14)),
        y: Math.max(12, Math.min(canvasRect.height - 72, y + 14)),
        label: hovered.label,
        peerId: hovered.id,
        detail: hovered.isSelf
          ? 'This peer · 0 hops away'
          : hovered.isFading
            ? 'Gone quiet: no live links, so it is left out of gossip health. It disappears when its lease runs out.'
          : `${hovered.isDirect
            ? (hovered.isTolerant ? 'Tolerant direct connection' : 'Direct connection')
            : (hovered.isDiscovered ? 'Discovered peer' : 'Indirect peer')} · ${hopDetail}`,
      };
      if (
        !this.tooltip.visible
        || this.tooltip.peerId !== nextTooltip.peerId
        || this.tooltip.x !== nextTooltip.x
        || this.tooltip.y !== nextTooltip.y
        || this.tooltip.detail !== nextTooltip.detail
      ) {
        this.tooltip = nextTooltip;
      }
    },

    handlePointerMove(event) {
      const scene = this._scene;
      if (!scene?.canvas) return;
      const rect = scene.canvas.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      this._pointerPosition = { x, y };
      this.updateTooltipAt(x, y, rect);
      this.steerAt(event, rect);
    },

    // Moving across the graph pushes its spin against the motion (raeder.io's
    // feel), when the box is ticked.
    steerAt(event, rect) {
      const scene = this._scene;
      if (!this.steerWithPointer || this.rotationPaused || !scene) { this._steerLast = null; return; }
      const x = ((event.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      const y = -(((event.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1);
      const last = this._steerLast;
      this._steerLast = { x, y };
      if (!last) return;
      const clamp = (v) => Math.max(-STEER_MAX_RADIANS_PER_MS, Math.min(STEER_MAX_RADIANS_PER_MS, v));
      scene.spinY = clamp(scene.spinY - (x - last.x) * 0.0012);
      scene.spinX = clamp(scene.spinX + (y - last.y) * 0.0006);
    },

    setSteerWithPointer(on) {
      this.steerWithPointer = Boolean(on);
      this._steerLast = null;
      try { localStorage.setItem(STEER_STORAGE_KEY, this.steerWithPointer ? 'on' : 'off'); } catch { /* private mode */ }
    },

    handlePointerLeave() {
      if (this._scene) {
        if (this._scene.canvas) this._scene.canvas.style.cursor = 'default';
      }
      this._pointerPosition = null;
      this._steerLast = null;
      this.tooltip.visible = false;
    },

    toggleRotation() {
      this.rotationPaused = !this.rotationPaused;
    },
  },
};
</script>

<style scoped>
.peer-network-scene {
  position: absolute;
  inset: 0;
  overflow: hidden;
}

.peer-network-canvas {
  display: block;
  width: 100%;
  height: 100%;
  touch-action: none;
}

.peer-network-steer {
  position: absolute;
  z-index: 2;
  bottom: 19px;
  right: 58px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: rgba(217, 223, 227, 0.72);
  font: 500 11px/1 Archivo, system-ui, sans-serif;
  cursor: pointer;
  user-select: none;
}

.peer-network-steer input {
  margin: 0;
  accent-color: #7fd8a6;
  cursor: pointer;
}

.peer-network-steer:has(input:disabled) {
  opacity: 0.45;
  cursor: default;
}

.peer-network-rotation-toggle {
  position: absolute;
  z-index: 2;
  bottom: 14px;
  right: 16px;
  display: grid;
  width: 30px;
  height: 30px;
  padding: 0;
  place-items: center;
  border: 1px solid rgba(255, 255, 255, 0.2);
  border-radius: 50%;
  background: rgba(15, 23, 42, 0.55);
  color: rgba(255, 255, 255, 0.82);
  cursor: pointer;
  backdrop-filter: blur(8px);
}

.peer-network-rotation-toggle:hover,
.peer-network-rotation-toggle:focus-visible {
  border-color: rgba(86, 176, 156, 0.72);
  background: rgba(30, 41, 59, 0.82);
  color: #7fd8a6;
  outline: none;
}

.peer-network-rotation-icon {
  display: block;
  width: 10px;
  height: 12px;
}

.peer-network-rotation-icon.is-pause {
  background: linear-gradient(
    to right,
    currentColor 0 3px,
    transparent 3px 7px,
    currentColor 7px 10px
  );
}

.peer-network-rotation-icon.is-play {
  width: 0;
  height: 0;
  margin-left: 2px;
  border-top: 6px solid transparent;
  border-bottom: 6px solid transparent;
  border-left: 10px solid currentColor;
}

.peer-network-status {
  position: absolute;
  top: 14px;
  left: 16px;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 6px 10px;
  border: 1px solid rgba(255, 255, 255, 0.2);
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.55);
  color: rgba(255, 255, 255, 0.8);
  font: 700 10px/1 Monaco, "Courier New", monospace;
  letter-spacing: 0.08em;
  backdrop-filter: blur(8px);
  pointer-events: none;
}

.peer-network-status-icon {
  width: 1em;
  color: #7fd8a6;
  flex: 0 0 auto;
}

.peer-network-status-copy {
  white-space: nowrap;
}

.peer-network-metric-direct,
.peer-network-metric-total {
  color: rgba(255, 255, 255, 0.92);
  opacity: 1;
  -webkit-text-fill-color: rgba(255, 255, 255, 0.92);
}

.peer-network-metric-indirect {
  display: inline-block;
  color: #fff;
  opacity: 0.42;
  -webkit-text-fill-color: #fff;
}

.peer-network-metric-separator {
  color: rgba(255, 255, 255, 0.66);
}

.peer-network-tooltip {
  position: absolute;
  z-index: 3;
  display: grid;
  gap: 2px;
  width: 196px;
  padding: 8px 10px;
  border: 1px solid rgba(255, 255, 255, 0.24);
  border-radius: 8px;
  background: rgba(15, 23, 42, 0.94);
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.42);
  color: #ffffff;
  text-align: left;
  pointer-events: none;
  backdrop-filter: blur(12px);
}

.peer-network-tooltip strong {
  font: 800 12px/1.2 Monaco, "Courier New", monospace;
}

.peer-network-tooltip span {
  overflow: hidden;
  color: rgba(255, 255, 255, 0.68);
  font: 500 9px/1.25 Monaco, "Courier New", monospace;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.peer-network-tooltip small {
  color: #7fd8a6;
  font-size: 10px;
}

</style>
