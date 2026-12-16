import type {
  EmotionalMemory,
  FamiliarityMap,
  LifeStage,
  MemoryTriggerType,
  PerceivedNode,
  SomaticFieldSample,
  Vec2,
  WorldNode,
} from "./types";

export const MAX_EMOTIONAL_MEMORIES = 14;
export const MEMORY_MERGE_RADIUS = 64;
export const MEMORY_PRUNE_INTENSITY = 0.04;
/** Memories below this intensity are accelerated toward pruning during Rest Consolidation */
export const CONSOLIDATION_LOW_INTENSITY_THRESHOLD = 0.38;
/** Memories below this threshold are pruned cleanly during Rest Consolidation */
export const CONSOLIDATION_PRUNE_THRESHOLD = 0.22;
/** High-intensity memories above this threshold crystallize into heuristics & beliefs while dreaming */
export const CONSOLIDATION_HIGH_INTENSITY_THRESHOLD = 0.6;

/** Familiarity threshold [0..1] below which a node is perceived purely as 'unknown_stimulus' */
export const FAMILIARITY_RECOGNITION_THRESHOLD = 0.32;
/** Max familiarity gained purely from distant gaze scanning during orienting */
export const ORIENT_SCAN_FAMILIARITY_CAP = 0.16;
/** Max familiarity gained purely from passive proximity observation (direct interaction reaches 1.0) */
export const PROXIMITY_OBSERVE_FAMILIARITY_CAP = 0.68;
/** Spatial sector grid dimensions for tracking environmental exploration coverage */
export const FAMILIARITY_SECTOR_COLS = 6;
export const FAMILIARITY_SECTOR_ROWS = 4;
/** Base proximity observation range (px) for learning node familiarity without direct contact */
export const PROXIMITY_OBSERVATION_RADIUS = 135;

interface MemoryProfile {
  defaultValence: number;
  defaultRadius: number;
  defaultDecay: number;
  label: string;
}

export const MEMORY_TRIGGER_PROFILES: Record<MemoryTriggerType, MemoryProfile> = {
  crash: {
    defaultValence: -0.82,
    defaultRadius: 88,
    defaultDecay: 0.013,
    label: "Crash Scar",
  },
  masked_trap: {
    defaultValence: -0.94,
    defaultRadius: 102,
    defaultDecay: 0.0095,
    label: "Masked Trap",
  },
  energy_crash: {
    defaultValence: -0.78,
    defaultRadius: 84,
    defaultDecay: 0.014,
    label: "Burnout Crash",
  },
  withdrawal_crash: {
    defaultValence: -0.85,
    defaultRadius: 86,
    defaultDecay: 0.013,
    label: "Withdrawal Crash",
  },
  regret: {
    defaultValence: -0.88,
    defaultRadius: 88,
    defaultDecay: 0.012,
    label: "Regret Imprint",
  },
  flow: {
    defaultValence: 0.9,
    defaultRadius: 98,
    defaultDecay: 0.01,
    label: "Flow Anchor",
  },
  core_passion: {
    defaultValence: 1.0,
    defaultRadius: 112,
    defaultDecay: 0.0065,
    label: "Passion Anchor",
  },
};

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export interface CreateMemoryParams {
  id: string;
  x: number;
  y: number;
  triggerType: MemoryTriggerType;
  valence?: number;
  intensity?: number;
  timestamp: number;
  radius?: number;
  decay?: number;
  label?: string;
}

/**
 * Constructs a normalized episodic & spatial emotional memory entry.
 */
export function createEmotionalMemory(
  params: CreateMemoryParams
): EmotionalMemory {
  const profile = MEMORY_TRIGGER_PROFILES[params.triggerType];
  return {
    id: params.id,
    x: params.x,
    y: params.y,
    triggerType: params.triggerType,
    valence: clamp(params.valence ?? profile.defaultValence, -1, 1),
    intensity: clamp(params.intensity ?? 0.82, 0.1, 1),
    timestamp: params.timestamp,
    radius: params.radius ?? profile.defaultRadius,
    decay: params.decay ?? profile.defaultDecay,
    label: params.label ?? profile.label,
  };
}

/**
 * Records a new emotional memory into the entity's episodic spatial store.
 * Same-valence markers within `MEMORY_MERGE_RADIUS` reinforce each other to keep
 * spatial memory compact while preserving the sharpest somatic signal.
 */
export function recordEmotionalMemory(
  memories: EmotionalMemory[],
  incoming: EmotionalMemory,
  maxEntries = MAX_EMOTIONAL_MEMORIES
): EmotionalMemory[] {
  const next = memories.map((m) => ({ ...m }));
  const sameSign = (a: number, b: number) =>
    (a < 0 && b < 0) || (a > 0 && b > 0);

  let mergedIdx = -1;
  let closestDist = MEMORY_MERGE_RADIUS;

  for (let i = 0; i < next.length; i++) {
    const existing = next[i];
    if (!sameSign(existing.valence, incoming.valence)) continue;
    const d = Math.hypot(existing.x - incoming.x, existing.y - incoming.y);
    if (d < closestDist) {
      closestDist = d;
      mergedIdx = i;
    }
  }

  if (mergedIdx >= 0) {
    const existing = next[mergedIdx];
    const shouldUpgradeTrigger =
      incoming.triggerType === "masked_trap" ||
      incoming.triggerType === "core_passion" ||
      incoming.intensity >= existing.intensity;

    next[mergedIdx] = {
      ...existing,
      x: existing.x * 0.65 + incoming.x * 0.35,
      y: existing.y * 0.65 + incoming.y * 0.35,
      triggerType: shouldUpgradeTrigger
        ? incoming.triggerType
        : existing.triggerType,
      valence:
        incoming.valence < 0
          ? Math.min(existing.valence, incoming.valence)
          : Math.max(existing.valence, incoming.valence),
      intensity: clamp(
        Math.max(existing.intensity, incoming.intensity) + 0.18,
        0,
        1
      ),
      timestamp: Math.max(existing.timestamp, incoming.timestamp),
      radius: Math.max(existing.radius, incoming.radius),
      decay: Math.min(existing.decay, incoming.decay),
      label: shouldUpgradeTrigger ? (incoming.label ?? existing.label) : existing.label,
      consolidated: incoming.intensity >= 0.7 ? false : existing.consolidated,
    };
    return next;
  }

  next.push({ ...incoming });

  if (next.length > maxEntries) {
    let weakestIdx = 0;
    let weakestScore = Infinity;
    for (let i = 0; i < next.length; i++) {
      // Combine intensity and recency so old weak markers prune first
      const score = next[i].intensity + next[i].timestamp * 0.0005;
      if (score < weakestScore) {
        weakestScore = score;
        weakestIdx = i;
      }
    }
    next.splice(weakestIdx, 1);
  }

  return next;
}

/**
 * Decays stored emotional memories over `dt` seconds and prunes faded traces.
 */
export function decayEmotionalMemories(
  memories: EmotionalMemory[],
  dt: number
): EmotionalMemory[] {
  if (memories.length === 0) return memories;
  const surviving: EmotionalMemory[] = [];
  for (const mem of memories) {
    // High-intensity trauma/passion anchors fade slightly more slowly
    const persistenceScale = mem.intensity > 0.72 ? 0.85 : 1.0;
    const nextIntensity = mem.intensity - mem.decay * persistenceScale * dt;
    if (nextIntensity > MEMORY_PRUNE_INTENSITY) {
      surviving.push({
        ...mem,
        intensity: nextIntensity,
      });
    }
  }
  return surviving;
}

export interface MemoryConsolidationResult {
  memories: EmotionalMemory[];
  prunedCount: number;
  crystallized: EmotionalMemory[];
  remainingHighIntensity: number;
}

/**
 * Rest Consolidation / Dreaming pass over episodic emotional memories:
 * - Accelerates fading & prunes low-intensity noisy traces (< CONSOLIDATION_PRUNE_THRESHOLD).
 * - When `crystallizeTick` fires, selects the strongest unconsolidated high-intensity memory,
 *   marks it consolidated, and gently softens its acute charge (emotional depotentiation)
 *   so its wisdom can crystallize into learnedHeuristics and coreBeliefs.
 */
export function consolidateEmotionalMemories(
  memories: EmotionalMemory[],
  dt: number,
  crystallizeTick: boolean
): MemoryConsolidationResult {
  if (memories.length === 0) {
    return {
      memories,
      prunedCount: 0,
      crystallized: [],
      remainingHighIntensity: 0,
    };
  }

  let prunedCount = 0;
  const working: EmotionalMemory[] = [];

  for (const mem of memories) {
    const isLow = mem.intensity < CONSOLIDATION_LOW_INTENSITY_THRESHOLD;
    const extraFade = isLow ? 0.16 * dt : 0.012 * dt;
    const nextIntensity = mem.intensity - extraFade;
    if (nextIntensity <= CONSOLIDATION_PRUNE_THRESHOLD && isLow) {
      prunedCount += 1;
      continue;
    }
    working.push({
      ...mem,
      intensity: clamp(nextIntensity, MEMORY_PRUNE_INTENSITY, 1),
    });
  }

  const crystallized: EmotionalMemory[] = [];
  if (crystallizeTick) {
    let bestIdx = -1;
    let bestScore = -1;
    for (let i = 0; i < working.length; i++) {
      const m = working[i];
      if (m.consolidated || m.intensity < CONSOLIDATION_HIGH_INTENSITY_THRESHOLD) {
        continue;
      }
      const score = m.intensity * Math.abs(m.valence);
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }

    if (bestIdx >= 0) {
      const target = working[bestIdx];
      crystallized.push({ ...target });
      // REM-style emotional depotentiation: retain anchor/caution while softening acute sting
      working[bestIdx] = {
        ...target,
        consolidated: true,
        intensity: clamp(target.intensity * 0.8, 0.44, 0.78),
      };
    }
  }

  let remainingHighIntensity = 0;
  for (const m of working) {
    if (!m.consolidated && m.intensity >= CONSOLIDATION_HIGH_INTENSITY_THRESHOLD) {
      remainingHighIntensity += 1;
    }
  }

  return {
    memories: working,
    prunedCount,
    crystallized,
    remainingHighIntensity,
  };
}

/**
 * Samples the somatic field generated by an entity's episodic & spatial memories
 * at world coordinate `pos`.
 * - Crashes & masked-trigger traps raise somatic unease when nearby.
 * - Flow states & crystallized passions emit warm creative anchor pull.
 */
export function sampleSomaticField(
  pos: Vec2,
  memories: EmotionalMemory[],
  currentTime?: number
): SomaticFieldSample {
  if (memories.length === 0) {
    return {
      valence: 0,
      unease: 0,
      warmth: 0,
      dominantMemory: null,
      nearestNegative: null,
      nearestPositive: null,
      activeCount: 0,
    };
  }

  let unease = 0;
  let warmth = 0;
  let activeCount = 0;
  let dominantMemory: EmotionalMemory | null = null;
  let dominantStrength = 0;
  let nearestNegative: EmotionalMemory | null = null;
  let strongestNegStrength = 0;
  let nearestPositive: EmotionalMemory | null = null;
  let strongestPosStrength = 0;

  for (const mem of memories) {
    if (mem.intensity <= 0.02) continue;
    const d = Math.hypot(pos.x - mem.x, pos.y - mem.y);
    if (d >= mem.radius) continue;

    activeCount += 1;
    const falloff = Math.pow(1 - d / mem.radius, 1.35);

    // Subtle recency boost for fresh episodic traces (< 15s old)
    const age =
      currentTime !== undefined ? Math.max(0, currentTime - mem.timestamp) : 15;
    const recencyBoost = age < 15 ? 1 + (1 - age / 15) * 0.18 : 1.0;

    // Masked-trigger traps carry extra somatic dread when revisited
    const triggerMultiplier = mem.triggerType === "masked_trap" ? 1.15 : 1.0;

    const strength =
      falloff *
      mem.intensity *
      Math.abs(mem.valence) *
      recencyBoost *
      triggerMultiplier;

    if (strength > dominantStrength) {
      dominantStrength = strength;
      dominantMemory = mem;
    }

    if (mem.valence < 0) {
      unease += strength;
      if (strength > strongestNegStrength) {
        strongestNegStrength = strength;
        nearestNegative = mem;
      }
    } else if (mem.valence > 0) {
      warmth += strength;
      if (strength > strongestPosStrength) {
        strongestPosStrength = strength;
        nearestPositive = mem;
      }
    }
  }

  const clampedUnease = clamp(unease, 0, 1);
  const clampedWarmth = clamp(warmth, 0, 1);

  return {
    valence: clamp(clampedWarmth - clampedUnease, -1, 1),
    unease: clampedUnease,
    warmth: clampedWarmth,
    dominantMemory,
    nearestNegative,
    nearestPositive,
    activeCount,
  };
}

export function formatMemoryTriggerLabel(triggerType: MemoryTriggerType): string {
  return MEMORY_TRIGGER_PROFILES[triggerType].label;
}

export function summarizeEmotionalMemories(memories: EmotionalMemory[]): {
  total: number;
  negativeCount: number;
  positiveCount: number;
  trapMarkerCount: number;
  flowAnchorCount: number;
} {
  let negativeCount = 0;
  let positiveCount = 0;
  let trapMarkerCount = 0;
  let flowAnchorCount = 0;

  for (const mem of memories) {
    if (mem.valence < 0) {
      negativeCount += 1;
      if (mem.triggerType === "masked_trap") {
        trapMarkerCount += 1;
      }
    } else if (mem.valence > 0) {
      positiveCount += 1;
      if (mem.triggerType === "flow" || mem.triggerType === "core_passion") {
        flowAnchorCount += 1;
      }
    }
  }

  return {
    total: memories.length,
    negativeCount,
    positiveCount,
    trapMarkerCount,
    flowAnchorCount,
  };
}

// ============================================================================
// Earned Familiarity & Unknown Stimulus Perception
// ============================================================================

export function createEmptyFamiliarityMap(): FamiliarityMap {
  return {
    nodes: {},
    sectors: {},
  };
}

export function cloneFamiliarityMap(map: FamiliarityMap): FamiliarityMap {
  return {
    nodes: { ...map.nodes },
    sectors: { ...map.sectors },
  };
}

export function getSectorKey(
  pos: Vec2,
  worldWidth: number,
  worldHeight: number
): string {
  const safeW = Math.max(1, worldWidth);
  const safeH = Math.max(1, worldHeight);
  const col = clamp(
    Math.floor((pos.x / safeW) * FAMILIARITY_SECTOR_COLS),
    0,
    FAMILIARITY_SECTOR_COLS - 1
  );
  const row = clamp(
    Math.floor((pos.y / safeH) * FAMILIARITY_SECTOR_ROWS),
    0,
    FAMILIARITY_SECTOR_ROWS - 1
  );
  return `${col}:${row}`;
}

export function getNodeFamiliarity(
  familiarityMap: FamiliarityMap | undefined,
  nodeId: string
): number {
  if (!familiarityMap) return 1;
  return clamp(familiarityMap.nodes[nodeId] ?? 0, 0, 1);
}

export function isNodeRecognized(
  familiarityMap: FamiliarityMap | undefined,
  nodeId: string
): boolean {
  return getNodeFamiliarity(familiarityMap, nodeId) >= FAMILIARITY_RECOGNITION_THRESHOLD;
}

function normalizeAngleDiff(a: number, b: number): number {
  let diff = a - b;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return Math.abs(diff);
}

/**
 * Projects a world node through the entity's earned familiarity filter.
 * Below `FAMILIARITY_RECOGNITION_THRESHOLD`, the node is perceived purely as
 * `'unknown_stimulus'` (raw intensity/proximity only — no functional identity).
 */
export function perceiveNode(
  node: WorldNode,
  entityPos: Vec2,
  entityHeading: number,
  familiarityMap: FamiliarityMap
): PerceivedNode {
  const dx = node.position.x - entityPos.x;
  const dy = node.position.y - entityPos.y;
  const dist = Math.hypot(dx, dy);
  const familiarity = getNodeFamiliarity(familiarityMap, node.id);

  const angleToNode = Math.atan2(dy, dx);
  const angleDiff = normalizeAngleDiff(angleToNode, entityHeading);
  const gazeAlign = clamp(1 - angleDiff / Math.PI, 0, 1);
  const prox = clamp(1 - dist / 460, 0.05, 1);
  const rawIntensity = clamp(
    (prox * 0.72 + gazeAlign * 0.28) * (0.55 + 0.45 * node.intensity),
    0,
    1
  );

  const recognized = familiarity >= FAMILIARITY_RECOGNITION_THRESHOLD;
  return {
    node,
    perceivedKind: recognized ? node.type : "unknown_stimulus",
    familiarity,
    rawIntensity,
    distance: dist,
    perceivedLabel: recognized ? node.label : "Unknown Stimulus",
  };
}

export interface ProximityFamiliarityResult {
  familiarityMap: FamiliarityMap;
  newlyRecognizedNodeIds: string[];
  scannedUnknownNode: WorldNode | null;
}

/**
 * Updates per-node and per-sector earned familiarity through gaze scanning and proximity observation.
 * - During 'awakening': internal self-sensing only (zero external familiarity gain).
 * - During 'orienting': slow gaze sweep detects distant unknown stimuli up to ORIENT_SCAN_FAMILIARITY_CAP.
 * - During 'tentative' & 'autonomous': proximity observation builds familiarity toward functional recognition.
 */
export function updateProximityFamiliarity(params: {
  familiarityMap: FamiliarityMap;
  entityPos: Vec2;
  entityHeading: number;
  nodes: WorldNode[];
  worldWidth: number;
  worldHeight: number;
  lifeStage: LifeStage;
  dt: number;
}): ProximityFamiliarityResult {
  const {
    familiarityMap,
    entityPos,
    entityHeading,
    nodes,
    worldWidth,
    worldHeight,
    lifeStage,
    dt,
  } = params;

  if (lifeStage === "awakening") {
    return {
      familiarityMap,
      newlyRecognizedNodeIds: [],
      scannedUnknownNode: null,
    };
  }

  const newlyRecognizedNodeIds: string[] = [];
  let scannedUnknownNode: WorldNode | null = null;
  let bestScanAlignment = 0;

  // 1. Update spatial sector familiarity
  const currentSector = getSectorKey(entityPos, worldWidth, worldHeight);
  const prevSectorFam = familiarityMap.sectors[currentSector] ?? 0;

  if (lifeStage === "orienting") {
    const nextSectorFam = Math.max(
      prevSectorFam,
      Math.min(0.15, prevSectorFam + 0.025 * dt)
    );
    familiarityMap.sectors[currentSector] = nextSectorFam;
  } else {
    familiarityMap.sectors[currentSector] = clamp(
      prevSectorFam + 0.11 * dt,
      0,
      1
    );
    // Also gently familiarize the sector directly ahead in the entity's gaze
    const aheadPos: Vec2 = {
      x: clamp(entityPos.x + Math.cos(entityHeading) * 110, 0, worldWidth - 1),
      y: clamp(entityPos.y + Math.sin(entityHeading) * 110, 0, worldHeight - 1),
    };
    const aheadSector = getSectorKey(aheadPos, worldWidth, worldHeight);
    if (aheadSector !== currentSector) {
      const prevAhead = familiarityMap.sectors[aheadSector] ?? 0;
      if (prevAhead < 0.55) {
        familiarityMap.sectors[aheadSector] = Math.min(
          0.55,
          prevAhead + 0.03 * dt
        );
      }
    }
  }

  // 2. Update node familiarity via gaze scan (distant) & proximity observation (close)
  for (const node of nodes) {
    const dx = node.position.x - entityPos.x;
    const dy = node.position.y - entityPos.y;
    const dist = Math.hypot(dx, dy);
    const angleToNode = Math.atan2(dy, dx);
    const angleDiff = normalizeAngleDiff(angleToNode, entityHeading);
    const inGazeCone = angleDiff <= 0.55;
    const gazeAlign = inGazeCone ? clamp(1 - angleDiff / 0.55, 0.15, 1) : 0;

    const prevFam = familiarityMap.nodes[node.id] ?? 0;
    let nextFam = prevFam;

    if (lifeStage === "orienting") {
      // Stationary gaze scan: registers presence of distant unknown stimuli without revealing function
      if (dist <= 470 && inGazeCone) {
        const distScale = clamp(1 - dist / 520, 0.2, 1);
        const scanScore = gazeAlign * distScale;
        if (scanScore > bestScanAlignment) {
          bestScanAlignment = scanScore;
          scannedUnknownNode = node;
        }
        if (prevFam < ORIENT_SCAN_FAMILIARITY_CAP) {
          nextFam = Math.min(
            ORIENT_SCAN_FAMILIARITY_CAP,
            prevFam + 0.06 * gazeAlign * distScale * dt
          );
        }
      }
    } else {
      const obsRange = Math.max(
        node.influenceRadius * 1.18,
        PROXIMITY_OBSERVATION_RADIUS
      );
      if (dist <= obsRange) {
        const prox = clamp(1 - dist / obsRange, 0.18, 1);
        const gazeBoost = 1 + gazeAlign * 0.45;
        const gain = 0.135 * prox * gazeBoost * dt;
        if (prevFam < PROXIMITY_OBSERVE_FAMILIARITY_CAP) {
          nextFam = Math.min(PROXIMITY_OBSERVE_FAMILIARITY_CAP, prevFam + gain);
        }
      } else if (dist <= 380 && inGazeCone && prevFam < ORIENT_SCAN_FAMILIARITY_CAP) {
        const distScale = clamp(1 - dist / 420, 0.15, 1);
        nextFam = Math.min(
          ORIENT_SCAN_FAMILIARITY_CAP,
          prevFam + 0.045 * gazeAlign * distScale * dt
        );
      }
    }

    if (nextFam !== prevFam) {
      familiarityMap.nodes[node.id] = clamp(nextFam, 0, 1);
      if (
        prevFam < FAMILIARITY_RECOGNITION_THRESHOLD &&
        nextFam >= FAMILIARITY_RECOGNITION_THRESHOLD
      ) {
        newlyRecognizedNodeIds.push(node.id);
      }
    }
  }

  return {
    familiarityMap,
    newlyRecognizedNodeIds,
    scannedUnknownNode,
  };
}

/**
 * Increases familiarity for a node through direct physical interaction,
 * unlocking true functional appraisal and foresight.
 */
export function recordDirectInteractionFamiliarity(
  familiarityMap: FamiliarityMap,
  nodeId: string,
  amount: number
): {
  familiarity: number;
  newlyRecognized: boolean;
} {
  const prev = familiarityMap.nodes[nodeId] ?? 0;
  const next = clamp(prev + Math.max(0, amount), 0, 1);
  familiarityMap.nodes[nodeId] = next;
  return {
    familiarity: next,
    newlyRecognized:
      prev < FAMILIARITY_RECOGNITION_THRESHOLD &&
      next >= FAMILIARITY_RECOGNITION_THRESHOLD,
  };
}

/**
 * Computes average environmental familiarity [0..1] combining per-node familiarity
 * and spatial sector coverage.
 */
export function computeAverageFamiliarity(
  familiarityMap: FamiliarityMap,
  nodes: WorldNode[]
): number {
  const totalSectors = FAMILIARITY_SECTOR_COLS * FAMILIARITY_SECTOR_ROWS;
  let sectorSum = 0;
  for (const val of Object.values(familiarityMap.sectors)) {
    sectorSum += clamp(val, 0, 1);
  }
  const avgSector = totalSectors > 0 ? sectorSum / totalSectors : 0;

  if (nodes.length === 0) {
    return clamp(avgSector, 0, 1);
  }

  let nodeSum = 0;
  for (const node of nodes) {
    nodeSum += clamp(familiarityMap.nodes[node.id] ?? 0, 0, 1);
  }
  const avgNode = nodeSum / nodes.length;

  return clamp(avgNode * 0.65 + avgSector * 0.35, 0, 1);
}
