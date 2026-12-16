import {
  CORE_BELIEF_TEMPLATES,
  getFlowDomainBeliefTemplate,
  reinforceCoreBelief,
} from "./beliefs";
import type {
  CoreSelfBelief,
  Drives,
  EmotionalMemory,
  HeuristicPattern,
  LearnedHeuristic,
  MemoryTriggerType,
  MindAction,
  PassionDomain,
  SkillSet,
  Vec2,
  VicariousObservation,
} from "./types";

/** Minimum self-awareness required to extract or strengthen metacognitive heuristics */
export const METACOGNITIVE_AWARENESS_THRESHOLD = 32;
/** Maximum stored learned heuristics per entity */
export const MAX_LEARNED_HEURISTICS = 6;
/** Maximum active vicarious social observations retained per entity */
export const MAX_VICARIOUS_OBSERVATIONS = 8;
/** Perception radius (px) within which an entity observes a peer entering Flow or crashing */
export const OBSERVATION_PERCEPTION_RADIUS = 240;
/** Spatial caution radius (px) around an observed peer crash source */
export const VICARIOUS_CAUTION_RADIUS = 140;

const MIN_OBSERVATION_STRENGTH = 0.05;

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export interface HeuristicTemplate {
  id: string;
  pattern: HeuristicPattern;
  lesson: string;
}

export const HEURISTIC_TEMPLATES: Record<HeuristicPattern, HeuristicTemplate> = {
  masked_trap_recognition: {
    id: "heur-masked-trap",
    pattern: "masked_trap_recognition",
    lesson: "Recognize masked traps before contact",
  },
  resist_dopamine_low_energy: {
    id: "heur-resist-da-low-energy",
    pattern: "resist_dopamine_low_energy",
    lesson: "Resist dopamine cues when energy < 40%",
  },
  resist_dopamine_withdrawal: {
    id: "heur-resist-da-withdrawal",
    pattern: "resist_dopamine_withdrawal",
    lesson: "Ride out withdrawal instead of chasing cheap DA",
  },
  resist_frustration_relapse: {
    id: "heur-resist-frustration",
    pattern: "resist_frustration_relapse",
    lesson: "Push through early skill friction without relapsing",
  },
  flow_stabilizes_withdrawal: {
    id: "heur-flow-stabilizes-withdrawal",
    pattern: "flow_stabilizes_withdrawal",
    lesson: "Creative flow stabilizes withdrawal",
  },
  peer_stress_boundary: {
    id: "heur-peer-stress-boundary",
    pattern: "peer_stress_boundary",
    lesson: "Keep boundaries near agitated peers",
  },
  caution_observed_hazard: {
    id: "heur-observed-hazard",
    pattern: "caution_observed_hazard",
    lesson: "Steer clear of hazards that crashed peers",
  },
};

export interface UpsertHeuristicResult {
  heuristics: LearnedHeuristic[];
  heuristic: LearnedHeuristic | null;
  isNew: boolean;
  learned: boolean;
}

/**
 * Purely extracts or strengthens a metacognitive LearnedHeuristic when selfAwareness
 * passes `METACOGNITIVE_AWARENESS_THRESHOLD`.
 */
export function upsertLearnedHeuristic(
  heuristics: LearnedHeuristic[],
  pattern: HeuristicPattern,
  params: {
    selfAwareness: number;
    severity?: number;
    gainScale?: number;
    timestamp: number;
    bypassThreshold?: boolean;
  }
): UpsertHeuristicResult {
  const {
    selfAwareness,
    severity = 0.65,
    gainScale = 1.0,
    timestamp,
    bypassThreshold = false,
  } = params;

  if (!bypassThreshold && selfAwareness < METACOGNITIVE_AWARENESS_THRESHOLD) {
    return { heuristics, heuristic: null, isNew: false, learned: false };
  }

  const tpl = HEURISTIC_TEMPLATES[pattern];
  const awarenessRatio = clamp(
    (selfAwareness - METACOGNITIVE_AWARENESS_THRESHOLD) /
      (100 - METACOGNITIVE_AWARENESS_THRESHOLD),
    0,
    1
  );
  const clampedSeverity = clamp(severity, 0.2, 1);

  const next = heuristics.map((h) => ({ ...h }));
  const existingIdx = next.findIndex((h) => h.pattern === pattern);

  if (existingIdx >= 0) {
    const existing = next[existingIdx];
    const reinforceRate = clamp(
      (0.2 + awarenessRatio * 0.14 + clampedSeverity * 0.1) * gainScale,
      0.08,
      0.42
    );
    const updated: LearnedHeuristic = {
      ...existing,
      confidence: clamp(
        existing.confidence + (1 - existing.confidence) * reinforceRate,
        0.1,
        0.98
      ),
      reinforcedCount: existing.reinforcedCount + 1,
      updatedAt: timestamp,
    };
    next[existingIdx] = updated;
    next.sort(
      (a, b) =>
        b.confidence - a.confidence ||
        b.reinforcedCount - a.reinforcedCount ||
        (b.updatedAt ?? 0) - (a.updatedAt ?? 0)
    );
    return {
      heuristics: next.slice(0, MAX_LEARNED_HEURISTICS),
      heuristic: updated,
      isNew: false,
      learned: true,
    };
  }

  const initialConfidence = clamp(
    (0.26 + awarenessRatio * 0.2 + clampedSeverity * 0.12) *
      clamp(gainScale, 0.55, 1.15),
    0.2,
    0.62
  );
  const created: LearnedHeuristic = {
    id: tpl.id,
    pattern: tpl.pattern,
    lesson: tpl.lesson,
    confidence: initialConfidence,
    reinforcedCount: 1,
    updatedAt: timestamp,
  };

  next.push(created);
  next.sort(
    (a, b) =>
      b.confidence - a.confidence ||
      b.reinforcedCount - a.reinforcedCount ||
      (b.updatedAt ?? 0) - (a.updatedAt ?? 0)
  );
  const capped = next.slice(0, MAX_LEARNED_HEURISTICS);
  const kept = capped.some((h) => h.id === created.id);

  return {
    heuristics: capped,
    heuristic: kept ? created : null,
    isNew: kept,
    learned: kept,
  };
}

export interface LearningBatchResult {
  heuristics: LearnedHeuristic[];
  learned: LearnedHeuristic[];
  newlyExtracted: LearnedHeuristic[];
}

/**
 * Metacognitive extraction when a delayed regret spike lands after a high-risk override.
 */
export function learnFromRegretSpike(params: {
  heuristics: LearnedHeuristic[];
  selfAwareness: number;
  sourceAction: MindAction;
  rationalization: string;
  crashRisk: number;
  baselineEnergy: number;
  drives: Drives;
  skills: SkillSet;
  timestamp: number;
  /** Optional predictive-coding surprise accelerator [0..1] */
  surpriseBoost?: number;
}): LearningBatchResult {
  const {
    selfAwareness,
    sourceAction,
    rationalization,
    crashRisk,
    baselineEnergy,
    drives,
    skills,
    timestamp,
    surpriseBoost = 0,
  } = params;

  if (selfAwareness < METACOGNITIVE_AWARENESS_THRESHOLD) {
    return {
      heuristics: params.heuristics,
      learned: [],
      newlyExtracted: [],
    };
  }

  let current = params.heuristics;
  const learned: LearnedHeuristic[] = [];
  const newlyExtracted: LearnedHeuristic[] = [];
  const surpriseScale = 1 + clamp(surpriseBoost, 0, 1) * 0.65;

  const apply = (pattern: HeuristicPattern, severity: number, gainScale = 1.0) => {
    const res = upsertLearnedHeuristic(current, pattern, {
      selfAwareness,
      severity,
      gainScale: gainScale * surpriseScale,
      timestamp,
    });
    current = res.heuristics;
    if (res.learned && res.heuristic) {
      learned.push(res.heuristic);
      if (res.isNew) newlyExtracted.push(res.heuristic);
    }
  };

  const severity = clamp(0.45 + crashRisk * 0.55, 0.45, 1);

  if (sourceAction === "seek_chaotic" || sourceAction === "engage_chaotic") {
    apply("masked_trap_recognition", severity, 1.05);
  } else if (sourceAction === "seek_reward" || sourceAction === "consume_reward") {
    const lowEnergy = baselineEnergy < 40 || drives.energy < 40;
    const ratLower = rationalization.toLowerCase();
    const frustrationQuit =
      ratLower.includes("quitting") || ratLower.includes("practice");

    if (lowEnergy) {
      apply("resist_dopamine_low_energy", severity, 1.05);
    } else if (frustrationQuit) {
      apply("resist_frustration_relapse", severity, 1.0);
    } else {
      apply("resist_dopamine_withdrawal", severity, 1.0);
    }

    // If tolerance is elevated and entity already knows a Flow-ready craft, connect Flow to withdrawal relief
    const hasFlowSkill =
      skills.art >= 35 || skills.science >= 35 || skills.rhythm >= 35;
    if (
      drives.tolerance >= 20 &&
      hasFlowSkill &&
      selfAwareness >= METACOGNITIVE_AWARENESS_THRESHOLD + 12
    ) {
      apply("flow_stabilizes_withdrawal", 0.6, 0.72);
    }
  } else if (sourceAction === "social_seek") {
    apply("peer_stress_boundary", severity, 1.0);
  } else if (baselineEnergy < 40 || drives.energy < 40) {
    apply("resist_dopamine_low_energy", severity * 0.9, 0.9);
  } else {
    apply("resist_dopamine_withdrawal", severity * 0.85, 0.85);
  }

  return { heuristics: current, learned, newlyExtracted };
}

/**
 * Metacognitive extraction when a masked-trigger trap betrays the entity with delayed fallout.
 */
export function learnFromMaskedTrapBetrayal(params: {
  heuristics: LearnedHeuristic[];
  selfAwareness: number;
  severity: number;
  isFlaggedTrap: boolean;
  timestamp: number;
  /** Optional predictive-coding surprise accelerator [0..1] */
  surpriseBoost?: number;
}): UpsertHeuristicResult {
  const surpriseScale = 1 + clamp(params.surpriseBoost ?? 0, 0, 1) * 0.65;
  return upsertLearnedHeuristic(params.heuristics, "masked_trap_recognition", {
    selfAwareness: params.selfAwareness,
    severity: clamp(params.severity + (params.isFlaggedTrap ? 0.2 : 0), 0.4, 1),
    gainScale: (params.isFlaggedTrap ? 1.15 : 0.95) * surpriseScale,
    timestamp: params.timestamp,
  });
}

/**
 * Predictive Coding Surprise-Accelerated Learning:
 * High prediction error sharply accelerates extraction or reinforcement of the matching
 * heuristic so surprising outcomes immediately update the entity's internal rules.
 */
export function learnFromPredictionError(params: {
  heuristics: LearnedHeuristic[];
  selfAwareness: number;
  action: MindAction;
  predictionError: number;
  surpriseValence: number;
  drives: Drives;
  skills: SkillSet;
  timestamp: number;
}): UpsertHeuristicResult {
  const {
    heuristics,
    selfAwareness,
    action,
    predictionError,
    surpriseValence,
    drives,
    timestamp,
  } = params;

  if (predictionError < 30) {
    return { heuristics, heuristic: null, isNew: false, learned: false };
  }

  const errorNorm = clamp(predictionError / 100, 0.3, 1);
  // High prediction error accelerates learning rate up to ~1.8x
  const gainScale = clamp(1.0 + errorNorm * 0.8, 1.0, 1.8);
  const severity = clamp(0.5 + errorNorm * 0.5, 0.5, 1);

  let pattern: HeuristicPattern | null = null;
  if (action === "seek_chaotic" || action === "engage_chaotic") {
    pattern = "masked_trap_recognition";
  } else if (action === "seek_reward" || action === "consume_reward") {
    pattern =
      drives.energy < 40
        ? "resist_dopamine_low_energy"
        : "resist_dopamine_withdrawal";
  } else if (action === "seek_domain" || action === "practice_domain") {
    pattern =
      surpriseValence > 0.2
        ? "flow_stabilizes_withdrawal"
        : "resist_frustration_relapse";
  } else if (action === "social_seek" && surpriseValence <= 0.2) {
    pattern = "peer_stress_boundary";
  }

  if (!pattern) {
    return { heuristics, heuristic: null, isNew: false, learned: false };
  }

  // Extreme surprise (> 55) can spark insight even slightly below waking awareness floor
  const bypassThreshold =
    predictionError >= 55 && selfAwareness >= METACOGNITIVE_AWARENESS_THRESHOLD - 6;

  return upsertLearnedHeuristic(heuristics, pattern, {
    selfAwareness,
    severity,
    gainScale,
    timestamp,
    bypassThreshold,
  });
}

function inferDomainFromMemory(
  memory: EmotionalMemory,
  skills: SkillSet
): PassionDomain {
  const lower = (memory.label ?? "").toLowerCase();
  if (lower.includes("art")) return "art";
  if (lower.includes("science")) return "science";
  if (lower.includes("rhythm")) return "rhythm";
  const ordered: PassionDomain[] = ["art", "science", "rhythm"];
  ordered.sort((a, b) => skills[b] - skills[a]);
  return ordered[0];
}

export interface DreamConsolidationResult {
  heuristics: LearnedHeuristic[];
  coreBeliefs: CoreSelfBelief[];
  learnedHeuristic: LearnedHeuristic | null;
  isNewHeuristic: boolean;
  newlyFormedBelief: CoreSelfBelief | null;
  reinforcedBeliefStatement: string | null;
}

/**
 * Rest Consolidation / Dreaming:
 * Crystallizes a high-intensity episodic memory into a durable `LearnedHeuristic`
 * and reinforces/forms a matching `CoreSelfBelief` during quiet rest at a Recharge Node.
 */
export function consolidateMemoryIntoWisdom(params: {
  memory: EmotionalMemory;
  heuristics: LearnedHeuristic[];
  coreBeliefs: CoreSelfBelief[];
  selfAwareness: number;
  drives: Drives;
  skills: SkillSet;
  timestamp: number;
}): DreamConsolidationResult {
  const { memory, selfAwareness, drives, skills, timestamp } = params;
  let heuristics = params.heuristics;
  let coreBeliefs = params.coreBeliefs;
  let learnedHeuristic: LearnedHeuristic | null = null;
  let isNewHeuristic = false;
  let newlyFormedBelief: CoreSelfBelief | null = null;
  let reinforcedBeliefStatement: string | null = null;

  const severity = clamp(memory.intensity, 0.55, 1);
  // Offline rest consolidation gently lowers the metacognitive floor so vivid experiences integrate
  const canExtractDreamRule =
    selfAwareness >= METACOGNITIVE_AWARENESS_THRESHOLD - 8;

  let pattern: HeuristicPattern = "resist_dopamine_withdrawal";
  switch (memory.triggerType) {
    case "masked_trap": {
      pattern = "masked_trap_recognition";
      const bRes = reinforceCoreBelief(
        coreBeliefs,
        CORE_BELIEF_TEMPLATES.trap_skepticism,
        0.16,
        timestamp
      );
      coreBeliefs = bRes.beliefs;
      newlyFormedBelief = bRes.newlyFormed;
      reinforcedBeliefStatement = CORE_BELIEF_TEMPLATES.trap_skepticism.statement;
      break;
    }
    case "energy_crash": {
      pattern = "resist_dopamine_low_energy";
      const bRes = reinforceCoreBelief(
        coreBeliefs,
        CORE_BELIEF_TEMPLATES.exhaustion_loss,
        0.16,
        timestamp
      );
      coreBeliefs = bRes.beliefs;
      newlyFormedBelief = bRes.newlyFormed;
      reinforcedBeliefStatement = CORE_BELIEF_TEMPLATES.exhaustion_loss.statement;
      break;
    }
    case "withdrawal_crash": {
      pattern = "resist_dopamine_withdrawal";
      const bRes = reinforceCoreBelief(
        coreBeliefs,
        CORE_BELIEF_TEMPLATES.shortcut_hollow,
        0.16,
        timestamp
      );
      coreBeliefs = bRes.beliefs;
      newlyFormedBelief = bRes.newlyFormed;
      reinforcedBeliefStatement = CORE_BELIEF_TEMPLATES.shortcut_hollow.statement;
      break;
    }
    case "regret": {
      pattern =
        drives.energy < 45
          ? "resist_dopamine_low_energy"
          : "resist_dopamine_withdrawal";
      const bRes = reinforceCoreBelief(
        coreBeliefs,
        CORE_BELIEF_TEMPLATES.shortcut_hollow,
        0.15,
        timestamp
      );
      coreBeliefs = bRes.beliefs;
      newlyFormedBelief = bRes.newlyFormed;
      reinforcedBeliefStatement = CORE_BELIEF_TEMPLATES.shortcut_hollow.statement;
      break;
    }
    case "flow":
    case "core_passion": {
      pattern = "flow_stabilizes_withdrawal";
      const domain = inferDomainFromMemory(memory, skills);
      const flowTpl = getFlowDomainBeliefTemplate(domain);
      const bRes = reinforceCoreBelief(coreBeliefs, flowTpl, 0.16, timestamp);
      coreBeliefs = bRes.beliefs;
      newlyFormedBelief = bRes.newlyFormed;
      reinforcedBeliefStatement = flowTpl.statement;
      const calmRes = reinforceCoreBelief(
        coreBeliefs,
        CORE_BELIEF_TEMPLATES.resilient_calm,
        0.09,
        timestamp
      );
      coreBeliefs = calmRes.beliefs;
      if (calmRes.newlyFormed && !newlyFormedBelief) {
        newlyFormedBelief = calmRes.newlyFormed;
      }
      break;
    }
    case "crash":
    default: {
      pattern = "caution_observed_hazard";
      const bRes = reinforceCoreBelief(
        coreBeliefs,
        CORE_BELIEF_TEMPLATES.calm_fragility,
        0.14,
        timestamp
      );
      coreBeliefs = bRes.beliefs;
      newlyFormedBelief = bRes.newlyFormed;
      reinforcedBeliefStatement = CORE_BELIEF_TEMPLATES.calm_fragility.statement;
      break;
    }
  }

  if (canExtractDreamRule) {
    const hRes = upsertLearnedHeuristic(heuristics, pattern, {
      selfAwareness,
      severity,
      gainScale: 1.05,
      timestamp,
      bypassThreshold: true,
    });
    heuristics = hRes.heuristics;
    if (hRes.learned && hRes.heuristic) {
      learnedHeuristic = hRes.heuristic;
      isNewHeuristic = hRes.isNew;
    }
  }

  return {
    heuristics,
    coreBeliefs,
    learnedHeuristic,
    isNewHeuristic,
    newlyFormedBelief,
    reinforcedBeliefStatement,
  };
}

/**
 * Metacognitive extraction when entering or sustaining Creative Flow stabilizes
 * withdrawal, elevated tolerance, or post-override regret.
 */
export function learnFromFlowStabilization(params: {
  heuristics: LearnedHeuristic[];
  selfAwareness: number;
  drives: Drives;
  regret: number;
  timestamp: number;
}): UpsertHeuristicResult {
  const { heuristics, selfAwareness, drives, regret, timestamp } = params;
  const underTension =
    drives.tolerance >= 16 || regret >= 14 || drives.stress >= 36;
  if (!underTension) {
    return { heuristics, heuristic: null, isNew: false, learned: false };
  }
  const severity = clamp(
    Math.max(drives.tolerance / 55, regret / 45, drives.stress / 70),
    0.4,
    1
  );
  return upsertLearnedHeuristic(heuristics, "flow_stabilizes_withdrawal", {
    selfAwareness,
    severity,
    gainScale: 1.0,
    timestamp,
  });
}

/**
 * Social / Observational Learning:
 * Records a vicarious observation when a nearby peer enters `in_flow` on a skill domain,
 * nudging the observer's curiosity and domain affinity toward that Flow domain.
 */
export function recordVicariousFlowObservation(params: {
  observations: VicariousObservation[];
  heuristics: LearnedHeuristic[];
  selfAwareness: number;
  drives: Drives;
  peerId: string;
  peerName: string;
  domain: PassionDomain;
  sourcePosition: Vec2;
  sourceLabel?: string;
  proximity: number;
  timestamp: number;
  id: string;
}): {
  observations: VicariousObservation[];
  heuristics: LearnedHeuristic[];
  observation: VicariousObservation;
  learnedHeuristic: LearnedHeuristic | null;
  isNewHeuristic: boolean;
  curiosityDelta: number;
  affinityDelta: number;
} {
  const {
    peerId,
    peerName,
    domain,
    sourcePosition,
    sourceLabel,
    proximity,
    timestamp,
    id,
  } = params;

  const prox = clamp(proximity, 0.15, 1);
  const strength = clamp(0.48 + prox * 0.48, 0.48, 0.96);

  const nextObs = params.observations.map((o) => ({ ...o }));
  const existingIdx = nextObs.findIndex(
    (o) => o.kind === "peer_flow" && o.peerId === peerId && o.domain === domain
  );

  let observation: VicariousObservation;
  if (existingIdx >= 0) {
    observation = {
      ...nextObs[existingIdx],
      peerName,
      sourcePosition: { ...sourcePosition },
      sourceLabel: sourceLabel ?? nextObs[existingIdx].sourceLabel,
      strength: clamp(Math.max(nextObs[existingIdx].strength, strength) + 0.12, 0, 1),
      timestamp,
    };
    nextObs[existingIdx] = observation;
  } else {
    observation = {
      id,
      kind: "peer_flow",
      peerId,
      peerName,
      domain,
      sourcePosition: { ...sourcePosition },
      sourceLabel,
      strength,
      timestamp,
    };
    nextObs.push(observation);
  }

  nextObs.sort((a, b) => b.strength - a.strength || b.timestamp - a.timestamp);
  const cappedObs = nextObs.slice(0, MAX_VICARIOUS_OBSERVATIONS);

  // Nudge observer's curiosity & subtle affinity resonance toward the observed Flow domain
  const curiosityDelta = 6 + prox * 6.5;
  const affinityDelta = 0.025 + prox * 0.025;

  // If the observer is currently stressed or in withdrawal, seeing Flow calm a peer reinforces the lesson
  let nextHeuristics = params.heuristics;
  let learnedHeuristic: LearnedHeuristic | null = null;
  let isNewHeuristic = false;
  if (
    (params.drives.tolerance >= 16 || params.drives.stress >= 42) &&
    params.selfAwareness >= METACOGNITIVE_AWARENESS_THRESHOLD
  ) {
    const res = upsertLearnedHeuristic(
      nextHeuristics,
      "flow_stabilizes_withdrawal",
      {
        selfAwareness: params.selfAwareness,
        severity: 0.55,
        gainScale: 0.65,
        timestamp,
      }
    );
    nextHeuristics = res.heuristics;
    learnedHeuristic = res.heuristic;
    isNewHeuristic = res.isNew;
  }

  return {
    observations: cappedObs,
    heuristics: nextHeuristics,
    observation,
    learnedHeuristic,
    isNewHeuristic,
    curiosityDelta,
    affinityDelta,
  };
}

/**
 * Social / Observational Learning:
 * Records a vicarious observation when a nearby peer suffers a crash or trap fallout,
 * increasing spatial caution near the crash source and optionally strengthening hazard heuristics.
 */
export function recordVicariousCrashObservation(params: {
  observations: VicariousObservation[];
  heuristics: LearnedHeuristic[];
  selfAwareness: number;
  peerId: string;
  peerName: string;
  sourcePosition: Vec2;
  sourceLabel: string;
  triggerType: MemoryTriggerType;
  severity: number;
  proximity: number;
  timestamp: number;
  id: string;
}): {
  observations: VicariousObservation[];
  heuristics: LearnedHeuristic[];
  observation: VicariousObservation;
  learnedHeuristics: LearnedHeuristic[];
  newlyExtracted: LearnedHeuristic[];
  somaticIntensity: number;
} {
  const {
    peerId,
    peerName,
    sourcePosition,
    sourceLabel,
    triggerType,
    severity,
    proximity,
    timestamp,
    id,
  } = params;

  const prox = clamp(proximity, 0.15, 1);
  const clampedSeverity = clamp(severity, 0.3, 1);
  const strength = clamp(0.5 + clampedSeverity * 0.35 + prox * 0.15, 0.5, 0.98);

  const nextObs = params.observations.map((o) => ({ ...o }));
  const existingIdx = nextObs.findIndex(
    (o) =>
      o.kind === "peer_crash" &&
      o.sourcePosition &&
      Math.hypot(
        o.sourcePosition.x - sourcePosition.x,
        o.sourcePosition.y - sourcePosition.y
      ) < 72
  );

  let observation: VicariousObservation;
  if (existingIdx >= 0) {
    const existing = nextObs[existingIdx];
    observation = {
      ...existing,
      peerId,
      peerName,
      sourcePosition: {
        x: (existing.sourcePosition?.x ?? sourcePosition.x) * 0.5 + sourcePosition.x * 0.5,
        y: (existing.sourcePosition?.y ?? sourcePosition.y) * 0.5 + sourcePosition.y * 0.5,
      },
      sourceLabel,
      strength: clamp(Math.max(existing.strength, strength) + 0.14, 0, 1),
      timestamp,
    };
    nextObs[existingIdx] = observation;
  } else {
    observation = {
      id,
      kind: "peer_crash",
      peerId,
      peerName,
      sourcePosition: { ...sourcePosition },
      sourceLabel,
      strength,
      timestamp,
    };
    nextObs.push(observation);
  }

  nextObs.sort((a, b) => b.strength - a.strength || b.timestamp - a.timestamp);
  const cappedObs = nextObs.slice(0, MAX_VICARIOUS_OBSERVATIONS);

  let nextHeuristics = params.heuristics;
  const learnedHeuristics: LearnedHeuristic[] = [];
  const newlyExtracted: LearnedHeuristic[] = [];

  if (params.selfAwareness >= METACOGNITIVE_AWARENESS_THRESHOLD) {
    const hazardRes = upsertLearnedHeuristic(
      nextHeuristics,
      "caution_observed_hazard",
      {
        selfAwareness: params.selfAwareness,
        severity: clampedSeverity,
        gainScale: 0.78,
        timestamp,
      }
    );
    nextHeuristics = hazardRes.heuristics;
    if (hazardRes.learned && hazardRes.heuristic) {
      learnedHeuristics.push(hazardRes.heuristic);
      if (hazardRes.isNew) newlyExtracted.push(hazardRes.heuristic);
    }

    if (triggerType === "masked_trap") {
      const trapRes = upsertLearnedHeuristic(
        nextHeuristics,
        "masked_trap_recognition",
        {
          selfAwareness: params.selfAwareness,
          severity: clampedSeverity,
          gainScale: 0.62,
          timestamp,
        }
      );
      nextHeuristics = trapRes.heuristics;
      if (trapRes.learned && trapRes.heuristic) {
        learnedHeuristics.push(trapRes.heuristic);
        if (trapRes.isNew) newlyExtracted.push(trapRes.heuristic);
      }
    }
  }

  const somaticIntensity = clamp(0.45 + clampedSeverity * 0.25 + prox * 0.15, 0.45, 0.78);

  return {
    observations: cappedObs,
    heuristics: nextHeuristics,
    observation,
    learnedHeuristics,
    newlyExtracted,
    somaticIntensity,
  };
}

/**
 * Decays active vicarious observations gradually over `dt` seconds and prunes faded ones.
 */
export function decayVicariousObservations(
  observations: VicariousObservation[],
  dt: number
): VicariousObservation[] {
  if (observations.length === 0) return observations;
  const surviving: VicariousObservation[] = [];
  for (const obs of observations) {
    const decayRate = obs.kind === "peer_crash" ? 0.011 : 0.015;
    const nextStrength = obs.strength - decayRate * dt;
    if (nextStrength > MIN_OBSERVATION_STRENGTH) {
      surviving.push({
        ...obs,
        strength: nextStrength,
      });
    }
  }
  return surviving;
}

export function getHeuristicConfidence(
  heuristics: LearnedHeuristic[],
  pattern: HeuristicPattern
): number {
  const found = heuristics.find((h) => h.pattern === pattern);
  return found ? clamp(found.confidence, 0, 1) : 0;
}

export interface HeuristicModifiers {
  /** Confidence [0..1] for spotting masked traps before contact */
  trapRecognition: number;
  /** Confidence [0..1] for resisting dopamine cues when energy < 40% */
  resistDopamineLowEnergy: number;
  /** Effective [0..1] active low-energy cue resistance (non-zero only when energy < 40%) */
  activeLowEnergyResist: number;
  /** Confidence [0..1] for riding out withdrawal instead of chasing cheap DA */
  resistWithdrawal: number;
  /** Confidence [0..1] for pushing through early skill frustration */
  resistFrustrationRelapse: number;
  /** Confidence [0..1] that Creative Flow stabilizes withdrawal / tolerance tension */
  flowStabilizesWithdrawal: number;
  /** Confidence [0..1] for keeping boundaries near agitated peers */
  peerStressBoundary: number;
  /** Confidence [0..1] for staying cautious around peer crash hazards */
  observedHazardCaution: number;
  /** Per-domain observational curiosity boost [0..1] from seeing peers enter Flow */
  domainObservationBoost: Record<PassionDomain, number>;
  /** Peer name of strongest active Flow observation per domain, for crisp explanations */
  domainObservationPeer: Partial<Record<PassionDomain, string>>;
}

/**
 * Translates an entity's learned heuristics and active vicarious observations into
 * concrete numerical modifiers applied inside `foresight.ts` and `brain.ts`.
 */
export function computeHeuristicModifiers(
  heuristics: LearnedHeuristic[],
  drives: Drives,
  observations: VicariousObservation[] = []
): HeuristicModifiers {
  const trapRecognition = getHeuristicConfidence(
    heuristics,
    "masked_trap_recognition"
  );
  const resistDopamineLowEnergy = getHeuristicConfidence(
    heuristics,
    "resist_dopamine_low_energy"
  );
  const activeLowEnergyResist =
    drives.energy < 40
      ? resistDopamineLowEnergy * clamp((44 - drives.energy) / 24, 0.55, 1)
      : 0;
  const resistWithdrawal = getHeuristicConfidence(
    heuristics,
    "resist_dopamine_withdrawal"
  );
  const resistFrustrationRelapse = getHeuristicConfidence(
    heuristics,
    "resist_frustration_relapse"
  );
  const flowStabilizesWithdrawal = getHeuristicConfidence(
    heuristics,
    "flow_stabilizes_withdrawal"
  );
  const peerStressBoundary = getHeuristicConfidence(
    heuristics,
    "peer_stress_boundary"
  );
  const observedHazardCaution = getHeuristicConfidence(
    heuristics,
    "caution_observed_hazard"
  );

  const domainObservationBoost: Record<PassionDomain, number> = {
    art: 0,
    science: 0,
    rhythm: 0,
  };
  const domainObservationPeer: Partial<Record<PassionDomain, string>> = {};

  for (const obs of observations) {
    if (obs.kind !== "peer_flow" || !obs.domain) continue;
    const prev = domainObservationBoost[obs.domain];
    const nextVal = clamp(prev + obs.strength * 0.85, 0, 1);
    if (obs.strength > prev) {
      domainObservationPeer[obs.domain] = obs.peerName;
    }
    domainObservationBoost[obs.domain] = nextVal;
  }

  return {
    trapRecognition,
    resistDopamineLowEnergy,
    activeLowEnergyResist,
    resistWithdrawal,
    resistFrustrationRelapse,
    flowStabilizesWithdrawal,
    peerStressBoundary,
    observedHazardCaution,
    domainObservationBoost,
    domainObservationPeer,
  };
}

/**
 * Samples spatial caution [0..1] near any peer crash source recorded via vicarious observation.
 */
export function sampleVicariousCaution(
  pos: Vec2,
  observations: VicariousObservation[],
  observedHazardConfidence = 0
): { caution: number; nearestObservation: VicariousObservation | null } {
  if (observations.length === 0) {
    return { caution: 0, nearestObservation: null };
  }

  let total = 0;
  let nearest: VicariousObservation | null = null;
  let strongest = 0;
  const radius = VICARIOUS_CAUTION_RADIUS * (1 + observedHazardConfidence * 0.22);

  for (const obs of observations) {
    if (obs.kind !== "peer_crash" || !obs.sourcePosition) continue;
    const d = Math.hypot(
      pos.x - obs.sourcePosition.x,
      pos.y - obs.sourcePosition.y
    );
    if (d >= radius) continue;

    const falloff = Math.pow(1 - d / radius, 1.25);
    const weight = falloff * obs.strength * (1 + observedHazardConfidence * 0.45);
    total += weight;
    if (weight > strongest) {
      strongest = weight;
      nearest = obs;
    }
  }

  return {
    caution: clamp(total, 0, 1),
    nearestObservation: nearest,
  };
}
