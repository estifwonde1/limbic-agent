import type {
  EmotionalMemory,
  MemoryTriggerType,
  SomaticFieldSample,
  Vec2,
} from "./types";

export const MAX_EMOTIONAL_MEMORIES = 14;
export const MEMORY_MERGE_RADIUS = 64;
export const MEMORY_PRUNE_INTENSITY = 0.04;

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
