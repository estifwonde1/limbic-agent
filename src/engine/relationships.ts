import type {
  DefenseMechanismType,
  Drives,
  RelationshipMemory,
  UpbringingArchetype,
  Vec2,
} from "./types";

export const TRUST_APPROACH_THRESHOLD = 0.22;
export const TRUST_AVOID_THRESHOLD = -0.2;
export const RELATIONAL_APPROACH_RANGE = 420;
export const RELATIONAL_AVOID_RANGE = 165;

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function normalize(v: Vec2): Vec2 {
  const mag = Math.hypot(v.x, v.y);
  if (mag < 1e-6) return { x: 0, y: 0 };
  return { x: v.x / mag, y: v.y / mag };
}

export function createRelationshipMemory(
  peerId: string,
  peerName?: string,
  timestamp = 0
): RelationshipMemory {
  return {
    peerId,
    peerName,
    trust: 0,
    familiarity: 0,
    stressCaused: 0,
    comfortGiven: 0,
    lastInteractionAt: timestamp,
  };
}

export interface UpdateRelationshipParams {
  peerId: string;
  peerName?: string;
  /** Proximity strength [0..1] within social interaction radius */
  proximity: number;
  /** Stress added by this peer during this tick (>= 0) */
  stressCausedDelta: number;
  /** Comfort/co-regulation stress relief provided by this peer during this tick (>= 0) */
  comfortGivenDelta: number;
  /** True when peer is calmly in Flow nearby (gentle warm presence) */
  peerInFlow: boolean;
  upbringing: UpbringingArchetype;
  dt: number;
  timestamp: number;
}

/**
 * Updates a per-peer RelationshipMemory entry based on co-regulation comfort vs. stress triggered.
 * Pure function returning the updated memory record.
 */
export function updateRelationshipMemory(
  existing: RelationshipMemory | undefined,
  params: UpdateRelationshipParams
): RelationshipMemory {
  const base =
    existing ??
    createRelationshipMemory(params.peerId, params.peerName, params.timestamp);

  const stressGain = Math.max(0, params.stressCausedDelta);
  const comfortGain = Math.max(0, params.comfortGivenDelta);

  // Upbringing shapes how quickly trust forms vs. erodes
  const trustGainScale =
    params.upbringing === "secure"
      ? 1.15
      : params.upbringing === "avoidant"
        ? 0.72
        : params.upbringing === "strict"
          ? 0.85
          : 0.95;

  const trustLossScale =
    params.upbringing === "avoidant"
      ? 1.28
      : params.upbringing === "strict"
        ? 1.15
        : params.upbringing === "secure"
          ? 0.82
          : 0.9;

  // Familiarity builds smoothly with shared proximity
  const famRate = params.upbringing === "chaotic" ? 0.11 : 0.085;
  const familiarity = clamp(
    base.familiarity + params.proximity * famRate * params.dt,
    0,
    1
  );

  // Calm coexistence (no stress caused) gently builds baseline trust over time
  const calmCoexistence =
    stressGain <= 0.001
      ? (params.peerInFlow ? 0.022 : 0.01) * params.proximity * params.dt
      : 0;

  const trustDelta =
    comfortGain * 0.036 * trustGainScale +
    calmCoexistence * trustGainScale -
    stressGain * 0.04 * trustLossScale;

  return {
    peerId: base.peerId,
    peerName: params.peerName ?? base.peerName,
    trust: clamp(base.trust + trustDelta, -1, 1),
    familiarity,
    stressCaused: base.stressCaused + stressGain,
    comfortGiven: base.comfortGiven + comfortGain,
    lastInteractionAt: params.timestamp,
  };
}

/**
 * Slowly decays familiarity when peers are far apart while preserving learned trust
 * (with only minimal drift toward neutral) and pruning removed peer IDs.
 */
export function decayRelationshipMemories(
  relationships: Record<string, RelationshipMemory>,
  existingPeerIds: Set<string>,
  nearbyPeerIds: Set<string>,
  dt: number
): Record<string, RelationshipMemory> {
  const next: Record<string, RelationshipMemory> = {};
  for (const [peerId, mem] of Object.entries(relationships)) {
    if (!existingPeerIds.has(peerId)) continue;
    if (nearbyPeerIds.has(peerId)) {
      next[peerId] = mem;
      continue;
    }
    next[peerId] = {
      ...mem,
      familiarity: Math.max(0, mem.familiarity - 0.004 * dt),
      trust: mem.trust * Math.max(0, 1 - 0.0015 * dt),
    };
  }
  return next;
}

export interface RelationalPeerView {
  id: string;
  name: string;
  position: Vec2;
  stress: number;
  upbringing: UpbringingArchetype;
  inFlowState: boolean;
}

export interface TrustedPeerCandidate {
  peer: RelationalPeerView;
  memory: RelationshipMemory;
  approachScore: number;
}

export interface DistrustedPeerCandidate {
  peer: RelationalPeerView;
  memory: RelationshipMemory;
  avoidScore: number;
  escapeTarget: Vec2;
}

export interface RelationalBiasEvaluation {
  bestTrustedPeer: TrustedPeerCandidate | null;
  mostDistrustedPeer: DistrustedPeerCandidate | null;
  /** Net trust valence [-1..1] of peers currently within social proximity */
  nearbyTrustBalance: number;
  trustedCount: number;
  distrustedCount: number;
}

/**
 * Translates stored RelationshipMemory into actionable social approach (toward co-regulating
 * trusted peers) or avoidance (away from stress-triggering distrusted peers).
 */
export function evaluateRelationalBias(params: {
  entityPos: Vec2;
  peers: RelationalPeerView[];
  relationships: Record<string, RelationshipMemory>;
  drives: Drives;
  regret: number;
  upbringing: UpbringingArchetype;
  defenseMechanism: DefenseMechanismType;
  socialTrustBeliefBias?: number;
  worldWidth: number;
  worldHeight: number;
}): RelationalBiasEvaluation {
  const {
    entityPos,
    peers,
    relationships,
    drives,
    regret,
    upbringing,
    defenseMechanism,
    socialTrustBeliefBias = 0,
    worldWidth,
    worldHeight,
  } = params;

  let bestTrustedPeer: TrustedPeerCandidate | null = null;
  let mostDistrustedPeer: DistrustedPeerCandidate | null = null;
  let nearbyTrustSum = 0;
  let nearbyCount = 0;
  let trustedCount = 0;
  let distrustedCount = 0;

  let repelX = 0;
  let repelY = 0;

  for (const peer of peers) {
    const mem = relationships[peer.id];
    if (!mem) continue;

    if (mem.trust >= TRUST_APPROACH_THRESHOLD) trustedCount += 1;
    if (mem.trust <= TRUST_AVOID_THRESHOLD) distrustedCount += 1;

    const d = Math.hypot(peer.position.x - entityPos.x, peer.position.y - entityPos.y);
    if (d <= 156) {
      nearbyTrustSum += mem.trust;
      nearbyCount += 1;
    }

    // 1. Approach trusted co-regulating peer when stressed, regretful, or depleted
    // Blocked when 'withdrawal' defense is active
    if (
      defenseMechanism !== "withdrawal" &&
      mem.trust >= TRUST_APPROACH_THRESHOLD &&
      d <= RELATIONAL_APPROACH_RANGE &&
      d > 38 &&
      peer.stress < 58
    ) {
      const needForSupport =
        (drives.stress > 32 ? (drives.stress - 28) * 0.72 : 0) +
        (regret > 24 ? (regret - 20) * 0.45 : 0) +
        (drives.willpower < 48 ? (48 - drives.willpower) * 0.35 : 0);

      if (needForSupport > 8) {
        const proximityFactor = clamp(1 - d / RELATIONAL_APPROACH_RANGE, 0.25, 1);
        const comfortProof = clamp(mem.comfortGiven / 18, 0.25, 1.2);
        const upbringingFactor =
          upbringing === "avoidant" ? 0.68 : upbringing === "secure" ? 1.12 : 1.0;

        const approachScore = clamp(
          (20 +
            needForSupport * 0.75 +
            mem.trust * 28 +
            mem.familiarity * 8 +
            socialTrustBeliefBias * 12) *
            proximityFactor *
            clamp(comfortProof, 0.45, 1.15) *
            upbringingFactor,
          0,
          82
        );

        if (!bestTrustedPeer || approachScore > bestTrustedPeer.approachScore) {
          bestTrustedPeer = {
            peer,
            memory: mem,
            approachScore,
          };
        }
      }
    }

    // 2. Avoid distrusted peer who previously caused stress
    if (mem.trust <= TRUST_AVOID_THRESHOLD && d <= RELATIONAL_AVOID_RANGE) {
      const prox = clamp(1 - d / RELATIONAL_AVOID_RANGE, 0.15, 1);
      const dir = normalize({
        x: entityPos.x - peer.position.x,
        y: entityPos.y - peer.position.y,
      });
      const fx = dir.x === 0 && dir.y === 0 ? 1 : dir.x;
      const fy = dir.x === 0 && dir.y === 0 ? 0 : dir.y;
      repelX += fx * prox * Math.abs(mem.trust);
      repelY += fy * prox * Math.abs(mem.trust);

      const avoidScore = clamp(
        (36 +
          Math.abs(mem.trust) * 38 +
          prox * 22 +
          drives.stress * 0.24 +
          (defenseMechanism === "withdrawal" ? 16 : 0)) *
          (upbringing === "chaotic" ? 0.62 : 1.0),
        0,
        90
      );

      const pad = 46;
      const escapeDir = normalize({ x: repelX || fx, y: repelY || fy });
      const escapeTarget: Vec2 = {
        x: clamp(entityPos.x + escapeDir.x * 168, pad, worldWidth - pad),
        y: clamp(entityPos.y + escapeDir.y * 168, pad, worldHeight - pad),
      };

      if (!mostDistrustedPeer || avoidScore > mostDistrustedPeer.avoidScore) {
        mostDistrustedPeer = {
          peer,
          memory: mem,
          avoidScore,
          escapeTarget,
        };
      }
    }
  }

  return {
    bestTrustedPeer,
    mostDistrustedPeer,
    nearbyTrustBalance:
      nearbyCount > 0 ? clamp(nearbyTrustSum / nearbyCount, -1, 1) : 0,
    trustedCount,
    distrustedCount,
  };
}

export interface PeerTrustSummary {
  entries: RelationshipMemory[];
  topTrusted: RelationshipMemory | null;
  mostDistrusted: RelationshipMemory | null;
  averageTrust: number;
}

export function summarizePeerTrust(
  relationships: Record<string, RelationshipMemory>
): PeerTrustSummary {
  const entries = Object.values(relationships).sort(
    (a, b) =>
      Math.abs(b.trust) - Math.abs(a.trust) || b.familiarity - a.familiarity
  );

  let topTrusted: RelationshipMemory | null = null;
  let mostDistrusted: RelationshipMemory | null = null;
  let sum = 0;

  for (const m of entries) {
    sum += m.trust;
    if (m.trust > 0.05 && (!topTrusted || m.trust > topTrusted.trust)) {
      topTrusted = m;
    }
    if (m.trust < -0.05 && (!mostDistrusted || m.trust < mostDistrusted.trust)) {
      mostDistrusted = m;
    }
  }

  return {
    entries,
    topTrusted,
    mostDistrusted,
    averageTrust: entries.length > 0 ? sum / entries.length : 0,
  };
}
