import { computeBeliefModifiers } from "./beliefs";
import {
  HIGH_CRASH_RISK_THRESHOLD,
  HIGH_SURPRISE_THRESHOLD,
  simulateActionForesight,
  type ForesightSimulationInput,
} from "./foresight";
import {
  computeHeuristicModifiers,
  HEURISTIC_TEMPLATES,
  sampleVicariousCaution,
  type HeuristicModifiers,
} from "./learning";
import {
  FAMILIARITY_RECOGNITION_THRESHOLD,
  formatMemoryTriggerLabel,
  getNodeFamiliarity,
  perceiveNode,
  sampleSomaticField,
} from "./memory";
import type { NeuralIntentReadout } from "./neural/types";
import { evaluateRelationalBias } from "./relationships";
import type {
  ActionForesight,
  ActiveMind,
  ArbitrationResult,
  CognitiveState,
  CoreSelfBelief,
  DefenseMechanismState,
  DefenseMechanismType,
  DelayedTriggerEffect,
  Drives,
  EmotionalMemory,
  FamiliarityMap,
  HesitationState,
  LearnedHeuristic,
  LifeStage,
  MindAction,
  MindDecision,
  MoodPerceptionBias,
  NodeMemoryEntry,
  NodeType,
  PassionDomain,
  PrimaryEmotion,
  RelationshipMemory,
  ScheduledRegretSpike,
  SkillSet,
  SocialState,
  SomaticFieldSample,
  TuningParams,
  UpbringingArchetype,
  Vec2,
  VicariousObservation,
  WorldNode,
} from "./types";

export {
  HIGH_CRASH_RISK_THRESHOLD,
  HIGH_SURPRISE_THRESHOLD,
  sampleSomaticField,
  simulateActionForesight,
};
export type { ForesightSimulationInput };

/**
 * Mood-Congruent Perception Bias:
 * Filters how the entity perceives creative domain effort/risk, comfort/rest pull,
 * and escapist dopamine cues through its current `emotion.primary`.
 */
export function computeMoodPerceptionBias(
  emotion: PrimaryEmotion = "happy"
): MoodPerceptionBias {
  switch (emotion) {
    case "sad":
      return {
        emotion,
        domainFrictionScale: 1.32,
        domainRiskBias: 0.1,
        comfortPullScale: 1.28,
        escapismBias: 1.14,
        label: "Heavy friction · comfort pull",
      };
    case "anxious":
      return {
        emotion,
        domainFrictionScale: 1.38,
        domainRiskBias: 0.14,
        comfortPullScale: 1.32,
        escapismBias: 1.18,
        label: "Inflated risk · safety pull",
      };
    case "in_flow":
      return {
        emotion,
        domainFrictionScale: 0.68,
        domainRiskBias: -0.08,
        comfortPullScale: 0.82,
        escapismBias: 0.78,
        label: "Low friction · focused flow",
      };
    case "happy":
      return {
        emotion,
        domainFrictionScale: 0.78,
        domainRiskBias: -0.06,
        comfortPullScale: 0.9,
        escapismBias: 0.9,
        label: "Low friction · open curiosity",
      };
    case "confused":
      return {
        emotion,
        domainFrictionScale: 1.18,
        domainRiskBias: 0.08,
        comfortPullScale: 1.12,
        escapismBias: 1.04,
        label: "Uncertain · cautious filter",
      };
    case "torn":
      return {
        emotion,
        domainFrictionScale: 1.12,
        domainRiskBias: 0.05,
        comfortPullScale: 1.1,
        escapismBias: 1.08,
        label: "Conflicted · heightened friction",
      };
    case "numb":
    default:
      return {
        emotion,
        domainFrictionScale: 1.26,
        domainRiskBias: 0.05,
        comfortPullScale: 1.24,
        escapismBias: 0.92,
        label: "Blunted value · retreat pull",
      };
  }
}

/**
 * Allostatic Load Willpower Cap:
 * High slow-accumulating allostatic load caps the entity's maximum executable willpower
 * until rest consolidation clears the physiological wear-and-tear.
 */
export function computeAllostaticWillpowerCap(allostaticLoad: number): number {
  const load = clamp(allostaticLoad, 0, 100);
  if (load <= 28) return 100;
  return clamp(Math.round(100 - ((load - 28) / 72) * 68), 32, 100);
}

export const DEFAULT_TUNING: TuningParams = {
  impulsivity: 1.0,
  comfortBias: 1.0,
  boredomSensitivity: 1.0,
};

export const DEFAULT_UPBRINGING: UpbringingArchetype = "chaotic";

export const PASSION_DOMAINS: PassionDomain[] = ["art", "science", "rhythm"];

export const SKILL_FRUSTRATION_THRESHOLD = 20;
export const SKILL_FLOW_THRESHOLD = 35;
export const SKILL_CORE_PASSION_THRESHOLD = 60;

export const SOCIAL_PROXIMITY_RADIUS = 148;
export const AVOIDANT_CROWD_RADIUS = 132;
export const CHAOTIC_STRESS_PEER_THRESHOLD = 42;

/** Rational vs. Impulse score gap within which state enters 'hesitating' */
export const HESITATION_SCORE_GAP = 12;
/** Movement speed multiplier applied while entity is deliberating in 'hesitating' state */
export const HESITATION_SPEED_MULTIPLIER = 0.28;
/** Movement speed multiplier applied during tentative exploration */
export const TENTATIVE_SPEED_MULTIPLIER = 0.35;
/** Exact internal thought during the initial stationary awakening stage */
export const AWAKENING_THOUGHT =
  "Registering internal state... everything is unfamiliar.";

export const LIFE_STAGE_LABELS: Record<LifeStage, string> = {
  awakening: "Awakening",
  orienting: "Orienting",
  tentative: "Tentative",
  autonomous: "Autonomous",
};

/**
 * Temperature-weighted probabilistic (Boltzmann/softmax) action sampling.
 * Higher temperature flattens probabilities for diverse exploration;
 * lower temperature sharpens focus onto the highest-scoring actions.
 */
export function sampleSoftmaxChoice<T extends { score: number }>(
  candidates: T[],
  temperature: number,
  random: () => number = Math.random
): T {
  if (candidates.length === 1) return candidates[0];
  const safeTemp = Math.max(0.5, temperature);
  let maxScore = -Infinity;
  for (const c of candidates) {
    if (c.score > maxScore) maxScore = c.score;
  }
  const weights: number[] = new Array(candidates.length);
  let total = 0;
  for (let i = 0; i < candidates.length; i++) {
    const w = Math.exp((candidates[i].score - maxScore) / safeTemp);
    weights[i] = w;
    total += w;
  }
  if (!Number.isFinite(total) || total <= 0) {
    return candidates[0];
  }
  let roll = random() * total;
  for (let i = 0; i < candidates.length; i++) {
    roll -= weights[i];
    if (roll <= 0) {
      return candidates[i];
    }
  }
  return candidates[candidates.length - 1];
}

/**
 * Computes stochastic decision temperature from lifeStage, drives, awareness, and Flow.
 */
export function computeDecisionTemperature(params: {
  lifeStage: LifeStage;
  drives: Drives;
  selfAwareness: number;
  flowActive: boolean;
  averageFamiliarity: number;
}): number {
  const { lifeStage, drives, selfAwareness, flowActive, averageFamiliarity } =
    params;
  if (lifeStage === "awakening" || lifeStage === "orienting") {
    return 1.0;
  }
  const baseTemp = lifeStage === "tentative" ? 12.5 : 8.5;
  const noveltyBoost = (1 - averageFamiliarity) * 3.0;
  const curiosityBoost = (drives.curiosity / 100) * 2.4 + (drives.boredom / 100) * 1.4;
  const awarenessFocus = (selfAwareness / 100) * 2.4;
  const flowFocus = flowActive ? 3.2 : 0;
  const crisisFocus = drives.energy < 24 || drives.stress > 78 ? 3.5 : 0;

  return clamp(
    baseTemp + noveltyBoost + curiosityBoost - awarenessFocus - flowFocus - crisisFocus,
    3.0,
    18.0
  );
}

export const DEFENSE_LABELS: Record<DefenseMechanismType, string> = {
  none: "None",
  denial: "Denial",
  hyperfixation: "Hyperfixation",
  withdrawal: "Withdrawal",
  rebellion: "Rebellion",
};

export function createIdleDefenseState(): DefenseMechanismState {
  return {
    active: "none",
    intensity: 0,
    reason: "Defenses quiet — processing drives and feedback openly.",
    persistence: 0,
  };
}

/**
 * Evaluates active psychological defense mechanisms triggered by upbringing and
 * elevated stress, regret, crowding, or cognitive dissonance.
 */
export function evaluateDefenseMechanism(params: {
  upbringing: UpbringingArchetype;
  drives: Drives;
  regret: number;
  skills: SkillSet;
  somaticSample: SomaticFieldSample;
  socialState?: SocialState;
  previousDefense?: DefenseMechanismState;
  currentEmotion?: PrimaryEmotion;
  allostaticLoad?: number;
  allostaticBurnout?: boolean;
  predictionError?: number;
  surpriseActive?: boolean;
  consolidating?: boolean;
  neuralReadout?: NeuralIntentReadout;
  dt?: number;
}): DefenseMechanismState {
  const {
    upbringing,
    drives,
    regret,
    skills,
    somaticSample,
    socialState,
    previousDefense,
    dt = 0,
  } = params;

  const maxSkill = Math.max(skills.art, skills.science, skills.rhythm);
  const isCrowded = socialState?.activeReaction === "crowded";
  const nearbyPeers = socialState?.nearbyPeerCount ?? 0;

  let candidate: DefenseMechanismType = "none";
  let intensity = 0;
  let reason = "Defenses quiet — processing drives and feedback openly.";

  // 1. STRICT -> Rebellion (high pressure / boredom / regret triggers autonomy rebellion)
  //    or Hyperfixation (pouring stress into practiced craft)
  if (upbringing === "strict") {
    const rebellionPressure =
      drives.stress >= 46 ||
      (drives.stress >= 36 && drives.boredom >= 46) ||
      (regret >= 30 && drives.stress >= 38);

    if (
      rebellionPressure &&
      (drives.boredom >= 40 || maxSkill < 24 || drives.stress >= 56)
    ) {
      candidate = "rebellion";
      intensity = clamp(
        (drives.stress - 32) / 52 + (drives.boredom > 40 ? 0.2 : 0) + regret / 160,
        0.35,
        1
      );
      reason =
        "Strict pressure overload — rebelling against rational restraint to assert autonomy.";
    } else if (maxSkill >= 20 && (drives.stress >= 44 || regret >= 24)) {
      candidate = "hyperfixation";
      intensity = clamp((drives.stress - 30) / 55 + regret / 130, 0.35, 1);
      reason =
        "Strict perfectionism channeling tension into obsessive craft focus.";
    }
  } else if (upbringing === "avoidant") {
    // 2. AVOIDANT -> Withdrawal (under stress, crowding, regret, or somatic unease)
    //    or Hyperfixation (solitary craft escape when uncrowded & skilled)
    const withdrawalTrigger =
      isCrowded ||
      drives.stress >= 40 ||
      regret >= 26 ||
      somaticSample.unease >= 0.34;
    if (withdrawalTrigger) {
      if (
        !isCrowded &&
        nearbyPeers === 0 &&
        maxSkill >= 26 &&
        drives.stress >= 44 &&
        drives.stress < 66 &&
        regret < 35
      ) {
        candidate = "hyperfixation";
        intensity = clamp((drives.stress - 32) / 52, 0.35, 0.9);
        reason =
          "Avoidant solo immersion — burying stress inside independent mastery.";
      } else {
        candidate = "withdrawal";
        intensity = clamp(
          (drives.stress - 28) / 54 +
            (isCrowded ? 0.35 : 0) +
            somaticSample.unease * 0.4 +
            regret / 140,
          0.38,
          1
        );
        reason = isCrowded
          ? "Avoidant withdrawal — crowding triggered protective social shutdown."
          : "Avoidant withdrawal — detaching from peers and external pull under pressure.";
      }
    }
  } else if (upbringing === "chaotic") {
    // 3. CHAOTIC -> Denial (minimizing crash risk/regret under fallout & withdrawal)
    //    or Rebellion if severely stressed & bored
    const denialTrigger =
      regret >= 24 ||
      (drives.stress >= 46 && drives.tolerance >= 20) ||
      (drives.stress >= 54 && somaticSample.unease >= 0.24);
    if (denialTrigger) {
      candidate = "denial";
      intensity = clamp(
        regret / 72 + (drives.stress - 34) / 64 + drives.tolerance / 140,
        0.38,
        1
      );
      reason =
        "Chaotic denial — discounting crash warnings and regret to seek familiar relief.";
    } else if (drives.stress >= 58 && drives.boredom >= 52) {
      candidate = "rebellion";
      intensity = clamp((drives.stress - 40) / 50, 0.35, 0.9);
      reason =
        "Turbulent restlessness — pushing back against calm restraint.";
    }
  } else {
    // 4. SECURE -> Resilient, only activates defenses under sharp sustained overload
    if (maxSkill >= 22 && (drives.stress >= 50 || regret >= 28)) {
      candidate = "hyperfixation";
      intensity = clamp((drives.stress - 36) / 52 + regret / 120, 0.35, 0.95);
      reason =
        "Channeling acute stress into intense craft focus to regain control.";
    } else if (regret >= 44 && drives.tolerance >= 28) {
      candidate = "denial";
      intensity = clamp(regret / 85, 0.35, 0.85);
      reason = "Temporary denial blunting heavy post-override regret.";
    } else if (drives.stress >= 68 && nearbyPeers >= 2) {
      candidate = "withdrawal";
      intensity = clamp((drives.stress - 52) / 42, 0.35, 0.85);
      reason = "Overwhelmed by stress — stepping back from peers to decompress.";
    }
  }

  // Smooth persistence hysteresis so defenses hold for a few seconds instead of flickering
  if (previousDefense && previousDefense.active !== "none") {
    const nextPersistence = Math.max(0, previousDefense.persistence - dt);
    const stressStillElevated = drives.stress >= 34 || regret >= 20 || isCrowded;
    if (candidate === "none" && nextPersistence > 0 && stressStillElevated) {
      return {
        ...previousDefense,
        intensity: clamp(previousDefense.intensity * (1 - 0.12 * dt), 0.25, 1),
        persistence: nextPersistence,
      };
    }
    if (candidate === previousDefense.active) {
      return {
        active: candidate,
        intensity,
        reason,
        persistence: Math.max(nextPersistence, 3.2),
      };
    }
  }

  if (candidate !== "none") {
    return {
      active: candidate,
      intensity,
      reason,
      persistence: 3.6,
    };
  }

  return createIdleDefenseState();
}

export interface DomainSpec {
  id: PassionDomain;
  label: string;
  shortLabel: string;
  flowLabel: string;
  color: string;
}

export const DOMAIN_SPECS: Record<PassionDomain, DomainSpec> = {
  art: {
    id: "art",
    label: "Art",
    shortLabel: "Art",
    flowLabel: "Creative Flow",
    color: "#fb923c",
  },
  science: {
    id: "science",
    label: "Science",
    shortLabel: "Sci",
    flowLabel: "Analytical Flow",
    color: "#38bdf8",
  },
  rhythm: {
    id: "rhythm",
    label: "Rhythm",
    shortLabel: "Rhy",
    flowLabel: "Harmonic Flow",
    color: "#a78bfa",
  },
};

export interface UpbringingSpec {
  id: UpbringingArchetype;
  label: string;
  shortLabel: string;
  tagline: string;
  description: string;
  socialTrait: string;
  /** Baseline willpower reserve [0..100] */
  baselineWillpower: number;
  /** Multiplier applied to incoming stress gains */
  stressSensitivity: number;
  /** Baseline entity comfort/rest preference multiplier */
  comfortBias: number;
  /** Base hidden initial affinities before individual spark variance */
  baseAffinities: SkillSet;
  /** Weight applied to a chaotic node's perceivedComfort aura */
  chaoticComfortWeight: number;
  /** Weight applied to a chaotic node's curiosityPull aura */
  chaoticCuriosityWeight: number;
  /** How much elevated stress amplifies magnetic pull toward chaotic familiarity */
  stressFamiliarityAmplifier: number;
  /** Remaining allure multiplier after Rational flags a chaotic node as a known trap */
  trapMemoryDiscount: number;
  /** Scaling applied to Cheap Dopamine Reward craving & cue salience */
  rewardCravingScale: number;
  /** Baseline executive willpower stability modifier */
  willpowerStability: number;
  /** Scaling applied to boredom/restlessness buildup in comfort zones */
  comfortRestlessnessScale: number;
  /** Persistence through low-skill (<20) frustration before quitting */
  frustrationPersistence: number;
  /** Starting metacognitive self-awareness [0..100] */
  baselineSelfAwareness: number;
}

export const UPBRINGING_PROFILES: Record<UpbringingArchetype, UpbringingSpec> = {
  secure: {
    id: "secure",
    label: "Secure",
    shortLabel: "Secure",
    tagline: "Grounded regulation & co-regulating presence",
    description:
      "High willpower stability, low stress sensitivity, and steady patience through early learning curves. Lowers nearby peers' stress.",
    socialTrait: "Co-regulates nearby peers (-stress)",
    baselineWillpower: 78,
    stressSensitivity: 0.72,
    comfortBias: 1.05,
    baseAffinities: { art: 1.02, science: 1.02, rhythm: 1.06 },
    chaoticComfortWeight: 0.34,
    chaoticCuriosityWeight: 0.78,
    stressFamiliarityAmplifier: 0.05,
    trapMemoryDiscount: 0.18,
    rewardCravingScale: 0.64,
    willpowerStability: 14,
    comfortRestlessnessScale: 0.85,
    frustrationPersistence: 1.18,
    baselineSelfAwareness: 54,
  },
  chaotic: {
    id: "chaotic",
    label: "Chaotic",
    shortLabel: "Chaotic",
    tagline: "Turbulence feels familiar; low frustration buffer",
    description:
      "Lower baseline willpower and heightened stress sensitivity. Drawn to familiar traps and high-stress peers; easily tempted to relapse during early skill frustration.",
    socialTrait: "Drawn toward high-stress peers",
    baselineWillpower: 52,
    stressSensitivity: 1.38,
    comfortBias: 0.78,
    baseAffinities: { art: 1.18, science: 0.86, rhythm: 1.14 },
    chaoticComfortWeight: 1.5,
    chaoticCuriosityWeight: 1.0,
    stressFamiliarityAmplifier: 1.25,
    trapMemoryDiscount: 0.84,
    rewardCravingScale: 1.14,
    willpowerStability: -6,
    comfortRestlessnessScale: 1.24,
    frustrationPersistence: 0.65,
    baselineSelfAwareness: 28,
  },
  avoidant: {
    id: "avoidant",
    label: "Avoidant",
    shortLabel: "Avoidant",
    tagline: "Self-reliant; gains stress when crowded",
    description:
      "Low comfort bias and fast trap recoil. Gains stress in crowds and drifts away to pursue solitary exploration or independent mastery.",
    socialTrait: "Gains stress when crowded & drifts away",
    baselineWillpower: 68,
    stressSensitivity: 1.12,
    comfortBias: 0.68,
    baseAffinities: { art: 1.06, science: 1.18, rhythm: 0.88 },
    chaoticComfortWeight: 0.5,
    chaoticCuriosityWeight: 0.96,
    stressFamiliarityAmplifier: 0.1,
    trapMemoryDiscount: 0.24,
    rewardCravingScale: 0.9,
    willpowerStability: 5,
    comfortRestlessnessScale: 1.45,
    frustrationPersistence: 0.9,
    baselineSelfAwareness: 44,
  },
  strict: {
    id: "strict",
    label: "Strict",
    shortLabel: "Strict",
    tagline: "High discipline & pressure-driven mastery",
    description:
      "Very high willpower and grit through early skill frustration, paired with elevated perfectionism stress sensitivity and reluctance to rest.",
    socialTrait: "Composed structure; tense near chaos",
    baselineWillpower: 84,
    stressSensitivity: 1.28,
    comfortBias: 0.74,
    baseAffinities: { art: 0.88, science: 1.2, rhythm: 1.14 },
    chaoticComfortWeight: 0.44,
    chaoticCuriosityWeight: 0.84,
    stressFamiliarityAmplifier: 0.16,
    trapMemoryDiscount: 0.3,
    rewardCravingScale: 0.86,
    willpowerStability: 12,
    comfortRestlessnessScale: 1.16,
    frustrationPersistence: 1.38,
    baselineSelfAwareness: 48,
  },
};

export const UPBRINGING_ORDER: UpbringingArchetype[] = [
  "secure",
  "chaotic",
  "avoidant",
  "strict",
];

export interface PeerSnapshot {
  id: string;
  name: string;
  position: Vec2;
  stress: number;
  upbringing: UpbringingArchetype;
  inFlowState: boolean;
}

export function isPassionDomain(type: NodeType): type is PassionDomain {
  return type === "art" || type === "science" || type === "rhythm";
}

export function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function distance(a: Vec2, b: Vec2): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

export function normalize(v: Vec2): Vec2 {
  const mag = Math.hypot(v.x, v.y);
  if (mag < 1e-6) return { x: 0, y: 0 };
  return { x: v.x / mag, y: v.y / mag };
}

export type SomaticSample = SomaticFieldSample;
export type ProjectForesightInput = ForesightSimulationInput;
export const projectActionForesight = simulateActionForesight;

export interface HesitationStepResult {
  hesitation: HesitationState;
  started: boolean;
  resolved: boolean;
}

/**
 * Deliberation & Hesitation State Machine:
 * When Rational and Impulse disagree and their scores fall within `HESITATION_SCORE_GAP` (12 pts),
 * transitions the entity into 'hesitating' so it slows down and deliberates before committing.
 */
export function stepHesitationState(params: {
  current: HesitationState;
  rational: MindDecision;
  impulse: MindDecision;
  scoreGap: number;
  drives: Drives;
  selfAwareness: number;
  inFlowState: boolean;
  dt: number;
}): HesitationStepResult {
  const {
    current,
    rational,
    impulse,
    scoreGap,
    drives,
    selfAwareness,
    inFlowState,
    dt,
  } = params;

  const mindsConflict =
    rational.action !== impulse.action ||
    rational.targetNodeId !== impulse.targetNodeId;
  const nextCooldown = Math.max(0, current.cooldown - dt);

  if (current.active) {
    const remaining = current.remaining - dt;
    const phase = current.phase + dt * 11.5;

    const shouldCommitNow =
      remaining <= 0 ||
      !mindsConflict ||
      scoreGap > HESITATION_SCORE_GAP + 10 ||
      drives.energy < 14;

    if (shouldCommitNow) {
      return {
        hesitation: {
          active: false,
          remaining: 0,
          duration: current.duration,
          cooldown: 3.4,
          phase,
          scoreGap,
        },
        started: false,
        resolved: true,
      };
    }

    return {
      hesitation: {
        active: true,
        remaining,
        duration: current.duration,
        cooldown: 0,
        phase,
        scoreGap,
      },
      started: false,
      resolved: false,
    };
  }

  if (
    mindsConflict &&
    scoreGap <= HESITATION_SCORE_GAP &&
    nextCooldown <= 0 &&
    Math.max(rational.score, impulse.score) >= 22 &&
    !inFlowState &&
    drives.energy >= 14
  ) {
    const duration = clamp(1.1 + (selfAwareness / 100) * 0.65, 1.05, 1.75);
    return {
      hesitation: {
        active: true,
        remaining: duration,
        duration,
        cooldown: 0,
        phase: 0,
        scoreGap,
      },
      started: true,
      resolved: false,
    };
  }

  return {
    hesitation: {
      ...current,
      active: false,
      remaining: 0,
      cooldown: nextCooldown,
      scoreGap,
    },
    started: false,
    resolved: false,
  };
}

/**
 * Schedules a delayed regret spike when Impulse overrides Rationality despite crashRisk > 0.6.
 * The spike remains armed until the short-term rush fades and energy or dopamine drops.
 */
export function createScheduledRegretSpike(params: {
  id: string;
  action: MindAction;
  sourceLabel: string;
  rationalization: string;
  crashRisk: number;
  drives: Drives;
  selfAwareness: number;
  origin: Vec2;
  timestamp: number;
}): ScheduledRegretSpike {
  const awarenessScale = 0.65 + clamp(params.selfAwareness, 0, 100) / 140;
  const riskExcess = clamp(params.crashRisk - HIGH_CRASH_RISK_THRESHOLD, 0, 0.4);
  const regretAmount = clamp(
    (14 + riskExcess * 45 + params.crashRisk * 10) * awarenessScale,
    10,
    42
  );
  const stressRipple = clamp(4 + params.crashRisk * 8, 4, 14);

  return {
    id: params.id,
    sourceAction: params.action,
    sourceLabel: params.sourceLabel,
    rationalization: params.rationalization,
    crashRisk: clamp(params.crashRisk, 0, 1),
    baselineEnergy: params.drives.energy,
    baselineDopamine: params.drives.dopamine,
    minDelay: 1.8,
    remainingTime: 13.5,
    regretAmount,
    stressRipple,
    originX: params.origin.x,
    originY: params.origin.y,
    createdAt: params.timestamp,
  };
}

export interface RegretSpikeTrigger {
  spike: ScheduledRegretSpike;
  dropReason: string;
}

/**
 * Evaluates armed delayed regret spikes each tick.
 * Once `minDelay` passes, any drop in energy or dopamine (or acute stress crash)
 * detonates the scheduled regret spike.
 */
export function stepScheduledRegretSpikes(
  spikes: ScheduledRegretSpike[],
  drives: Drives,
  dt: number
): {
  remaining: ScheduledRegretSpike[];
  triggered: RegretSpikeTrigger[];
} {
  if (spikes.length === 0) {
    return { remaining: spikes, triggered: [] };
  }

  const remaining: ScheduledRegretSpike[] = [];
  const triggered: RegretSpikeTrigger[] = [];

  for (const spike of spikes) {
    const nextMinDelay = Math.max(0, spike.minDelay - dt);
    const nextRemaining = spike.remainingTime - dt;

    // Track peak dopamine reached right after the override (e.g. cheap DA spike)
    // so the subsequent comedown triggers regret reliably!
    const peakDopamine = Math.max(spike.baselineDopamine, drives.dopamine);
    const updated: ScheduledRegretSpike = {
      ...spike,
      minDelay: nextMinDelay,
      remainingTime: nextRemaining,
      baselineDopamine: nextMinDelay > 0 ? peakDopamine : spike.baselineDopamine,
    };

    if (nextRemaining <= 0) {
      continue;
    }

    if (nextMinDelay <= 0) {
      const dopamineDrop = updated.baselineDopamine - drives.dopamine;
      const energyDrop = updated.baselineEnergy - drives.energy;
      const dopamineDropped = dopamineDrop >= 7.5 || drives.dopamine <= 32;
      const energyDropped = energyDrop >= 6.0 || drives.energy <= 30;
      const stressCrashed = drives.stress >= 72;

      if (dopamineDropped || energyDropped || stressCrashed) {
        let dropReason: string;
        if (dopamineDropped && energyDropped) {
          dropReason = `energy (${Math.round(drives.energy)}%) & dopamine (${Math.round(
            drives.dopamine
          )}%) both dropped`;
        } else if (dopamineDropped) {
          dropReason = `dopamine crashed to ${Math.round(drives.dopamine)}%`;
        } else if (energyDropped) {
          dropReason = `energy dropped to ${Math.round(drives.energy)}%`;
        } else {
          dropReason = `stress spiked to ${Math.round(drives.stress)}%`;
        }
        triggered.push({ spike: updated, dropReason });
        continue;
      }
    }

    remaining.push(updated);
  }

  return { remaining, triggered };
}

/**
 * Generates a concise internal thought summarizing the entity's active deliberation,
 * self-deception rationalization, memory trigger, or focused intention.
 */
export function buildActiveThought(params: {
  cognitiveState: CognitiveState;
  rational: MindDecision;
  impulse: MindDecision;
  rationalization: string | null;
  scoreGap: number;
  impulseCrashRisk: number;
  patternTensionActive: boolean;
  tensionNodeLabel: string | null;
  somaticSample: SomaticFieldSample;
  flowActive: boolean;
  flowDomain: PassionDomain | null;
  defenseMechanism?: DefenseMechanismState;
  appliedHeuristicLesson?: string | null;
  autopilotInterrupted?: boolean;
  predictionError?: number;
  allostaticBurnout?: boolean;
  lifeStage?: LifeStage;
  isTentativePaused?: boolean;
  scannedUnknownNode?: WorldNode | null;
}): string {
  const {
    cognitiveState,
    rational,
    impulse,
    rationalization,
    scoreGap,
    impulseCrashRisk,
    patternTensionActive,
    tensionNodeLabel,
    somaticSample,
    flowActive,
    flowDomain,
    defenseMechanism,
    appliedHeuristicLesson,
    autopilotInterrupted = false,
    predictionError = 0,
    allostaticBurnout = false,
    lifeStage = "autonomous",
    isTentativePaused = false,
    scannedUnknownNode = null,
  } = params;

  if (lifeStage === "awakening") {
    return AWAKENING_THOUGHT;
  }

  if (lifeStage === "orienting") {
    return scannedUnknownNode
      ? "Scanning surroundings... unfamiliar signal detected in the distance."
      : "Orienting in stillness... slowly scanning unfamiliar surroundings.";
  }

  if (lifeStage === "tentative" && isTentativePaused) {
    return "Pausing cautiously... weighing unfamiliar surroundings before moving.";
  }

  if (cognitiveState === "consolidating") {
    return "Consolidating memories in quiet rest — clearing allostatic load and crystallizing lessons.";
  }

  if (autopilotInterrupted && predictionError >= HIGH_SURPRISE_THRESHOLD) {
    return `High surprise (${Math.round(
      predictionError
    )}% error) — autopilot interrupted, re-evaluating next move.`;
  }

  if (allostaticBurnout && cognitiveState === "rational") {
    return "Allostatic burnout (numb) — willpower capped, needing quiet rest consolidation to recover.";
  }

  if (cognitiveState === "hesitating") {
    const ratLabel = formatActionLabel(rational.action, rational.targetDomain);
    const impLabel = formatActionLabel(impulse.action, impulse.targetDomain);
    return `Torn (±${Math.round(scoreGap)}): ${ratLabel} vs. ${impLabel} — pausing to weigh ${Math.round(
      impulseCrashRisk * 100
    )}% crash risk.`;
  }

  if (cognitiveState === "self_deception" && rationalization) {
    return defenseMechanism?.active === "denial"
      ? `[Denial] ${rationalization}`
      : rationalization;
  }

  if (defenseMechanism && defenseMechanism.active !== "none") {
    if (defenseMechanism.active === "rebellion") {
      return `[Rebellion] Pushing back against rational rules — asserting autonomy via ${formatActionLabel(
        impulse.action,
        impulse.targetDomain
      )}.`;
    }
    if (defenseMechanism.active === "withdrawal") {
      return `[Withdrawal] Guard up — pulling back from peers and noise to self-protect.`;
    }
    if (defenseMechanism.active === "hyperfixation") {
      return `[Hyperfixation] Shutting out stress by locking onto ${formatActionLabel(
        rational.action,
        rational.targetDomain
      )}.`;
    }
  }

  if (cognitiveState === "in_flow" && flowActive && flowDomain) {
    const spec = DOMAIN_SPECS[flowDomain];
    return somaticSample.warmth > 0.25
      ? `Anchored in ${spec.flowLabel} — clean focus, noise fading out.`
      : `In ${spec.flowLabel} — steady rhythm, zero urge to chase shortcuts.`;
  }

  if (cognitiveState === "impulse_override") {
    if (patternTensionActive && tensionNodeLabel) {
      return `Knows ${tensionNodeLabel} is a trap, yet familiar pull is taking over.`;
    }
    return `Impulse taking lead: ${impulse.reason}`;
  }

  if (somaticSample.unease >= 0.26 && somaticSample.nearestNegative) {
    const trig = formatMemoryTriggerLabel(
      somaticSample.nearestNegative.triggerType
    );
    return `Somatic unease (${trig}) — steering cautiously toward ${formatActionLabel(
      rational.action,
      rational.targetDomain
    )}.`;
  }

  if (patternTensionActive && tensionNodeLabel) {
    return appliedHeuristicLesson
      ? `Rule "${appliedHeuristicLesson}" holding steady against ${tensionNodeLabel}.`
      : `Resisting pull toward trap ${tensionNodeLabel}; choosing ${formatActionLabel(
          rational.action,
          rational.targetDomain
        )}.`;
  }

  if (appliedHeuristicLesson && cognitiveState === "rational") {
    return `Applying learned rule: "${appliedHeuristicLesson}" → ${formatActionLabel(
      rational.action,
      rational.targetDomain
    )}.`;
  }

  if (somaticSample.warmth >= 0.26) {
    return `Recalling a warm Flow anchor here — continuing ${formatActionLabel(
      rational.action,
      rational.targetDomain
    )}.`;
  }

  return rational.reason;
}

/**
 * Generates a contextual self-deception rationalization when Impulse overrides
 * Rationality despite high predicted crash risk.
 */
export function generateRationalization(params: {
  impulse: MindDecision;
  rational: MindDecision;
  impulseForesight: ActionForesight;
  drives: Drives;
  upbringing: UpbringingArchetype;
  patternTensionActive: boolean;
  frustrationActive: boolean;
  variantSeed: number;
}): string {
  const {
    impulse,
    rational,
    impulseForesight,
    drives,
    upbringing,
    patternTensionActive,
    frustrationActive,
    variantSeed,
  } = params;

  const pick = (options: string[]) =>
    options[Math.abs(variantSeed) % options.length];

  const isReward =
    impulse.action === "seek_reward" || impulse.action === "consume_reward";
  const isChaotic =
    impulse.action === "seek_chaotic" || impulse.action === "engage_chaotic";

  if (isReward) {
    if (frustrationActive) {
      return pick([
        "Rationalization: Just a quick dopamine reset to clear my head, then right back to practice.",
        "Rationalization: One small break will help the skill click — I'm not really quitting.",
      ]);
    }
    if (
      rational.action === "seek_recharge" ||
      rational.action === "rest" ||
      impulseForesight.predictedEnergy < 42
    ) {
      return pick([
        "Rationalization: Just one boost to focus, then I will rest.",
        "Rationalization: One quick hit will give me the spark to recharge right after.",
      ]);
    }
    if (drives.tolerance >= 26) {
      return pick([
        "Rationalization: Just one last spike to steady my nerves, then I'll detox for real.",
        "Rationalization: This time will finally take the edge off — after that I'm done.",
      ]);
    }
    return pick([
      "Rationalization: Just one boost to focus, then I will rest.",
      "Rationalization: A fast reward won't cost much; I can recover in a minute.",
    ]);
  }

  if (isChaotic) {
    if (patternTensionActive) {
      return pick([
        "Rationalization: It hurt before, sure — but this time I know how to pull back in time.",
        "Rationalization: It only feels familiar, not dangerous; I can handle the fallout now.",
      ]);
    }
    if (upbringing === "chaotic" && drives.stress > 42) {
      return pick([
        "Rationalization: At least the turbulence feels known; quiet rest feels too exposed.",
        "Rationalization: Checking in for one second will actually calm the tension.",
      ]);
    }
    return pick([
      "Rationalization: Maybe it's different this time — one brief touch won't hurt.",
      "Rationalization: I just want to see if the pull is still there, then I'll leave.",
    ]);
  }

  if (impulse.action === "social_seek") {
    return pick([
      "Rationalization: They're stressed too — I'll just check in for a second and step back.",
      "Rationalization: Being near that intensity helps me stay alert; I won't absorb it.",
    ]);
  }

  return pick([
    "Rationalization: Just this once — the crash won't hit as hard as I expect.",
    "Rationalization: I'll course-correct right after this; one detour won't derail me.",
  ]);
}

/**
 * Creates hidden initial domain affinities seeded from the upbringing archetype
 * plus subtle individual variance so each entity can develop a distinct passion.
 */
export function generateHiddenAffinities(
  upbringing: UpbringingArchetype,
  random: () => number = Math.random
): SkillSet {
  const base = UPBRINGING_PROFILES[upbringing].baseAffinities;
  const sparkDomain =
    PASSION_DOMAINS[Math.floor(random() * PASSION_DOMAINS.length)];

  const jitter = () => (random() - 0.5) * 0.28;
  return {
    art: clamp(
      base.art + jitter() + (sparkDomain === "art" ? 0.18 : 0),
      0.7,
      1.5
    ),
    science: clamp(
      base.science + jitter() + (sparkDomain === "science" ? 0.18 : 0),
      0.7,
      1.5
    ),
    rhythm: clamp(
      base.rhythm + jitter() + (sparkDomain === "rhythm" ? 0.18 : 0),
      0.7,
      1.5
    ),
  };
}

export function getDominantPassion(
  skills: SkillSet,
  minThreshold = 20
): PassionDomain | null {
  let best: PassionDomain | null = null;
  let bestVal = minThreshold - 0.001;
  for (const domain of PASSION_DOMAINS) {
    if (skills[domain] > bestVal) {
      bestVal = skills[domain];
      best = domain;
    }
  }
  return best;
}

export function getCorePassion(skills: SkillSet): PassionDomain | null {
  return getDominantPassion(skills, SKILL_CORE_PASSION_THRESHOLD);
}

/**
 * Diminishing dopamine return factor as receptor tolerance builds.
 * Returns a multiplier in [0.14..1.0].
 */
export function computeDopamineEfficiency(tolerance: number): number {
  const t = clamp(tolerance, 0, 100);
  return clamp(1 / (1 + Math.pow(t / 28, 1.35)), 0.14, 1);
}

/**
 * Tolerance shifts the expected neurochemical baseline upward.
 * Dropping below this baseline triggers withdrawal stress & craving.
 */
export function computeExpectedDopamine(tolerance: number): number {
  return 36 + clamp(tolerance, 0, 100) * 0.36;
}

/**
 * Steep Rest Curve:
 * - High Comfort/Rest utility (78..98) when energy < 35.
 * - Steep nonlinear drop-off between 35 and 75.
 * - Drops near zero when energy > 75 so a well-rested entity explores instead of camping.
 */
export function computeRestUtility(
  drives: Drives,
  tuning: TuningParams = DEFAULT_TUNING,
  entityComfortBias = 1.0,
  moodBias?: MoodPerceptionBias,
  allostaticLoad = 0,
  allostaticBurnout = false
): number {
  const energy = clamp(drives.energy, 0, 100);
  const comfortMoodScale = moodBias?.comfortPullScale ?? 1.0;
  const effectiveComfortBias = clamp(
    tuning.comfortBias * entityComfortBias * comfortMoodScale,
    0.2,
    2.6
  );

  let energyRestCurve: number;
  if (energy < 35) {
    energyRestCurve = 78 + ((35 - energy) / 35) * 20;
  } else if (energy <= 75) {
    const t = (energy - 35) / 40;
    energyRestCurve = 78 * Math.pow(1 - t, 2.35);
  } else {
    energyRestCurve = clamp((100 - energy) * 0.06, 0, 1.5);
  }

  const wellRestedDamp =
    energy > 75 && !allostaticBurnout && allostaticLoad < 52
      ? clamp(1 - (energy - 75) / 14, 0.05, 1)
      : 1;

  const stressNeed =
    drives.stress > 42 ? (drives.stress - 34) * 0.82 * wellRestedDamp : 0;
  const toleranceNeed =
    drives.tolerance > 36 ? (drives.tolerance - 28) * 0.62 * wellRestedDamp : 0;
  const willpowerNeed =
    drives.willpower < 52 && energy < 70 ? (52 - drives.willpower) * 0.45 : 0;
  const allostaticNeed = allostaticBurnout
    ? clamp(64 + allostaticLoad * 0.3, 64, 92)
    : allostaticLoad > 44
      ? (allostaticLoad - 36) * 0.88
      : 0;

  const baseNeed =
    Math.max(energyRestCurve, stressNeed, toleranceNeed, allostaticNeed) +
    willpowerNeed * 0.25;

  const boredomFactor = energy < 35 || allostaticBurnout ? 0.18 : 1.0;
  const boredomPenalty =
    drives.boredom > 38
      ? (drives.boredom - 38) * 0.48 * tuning.boredomSensitivity * boredomFactor
      : 0;
  const curiosityPenalty =
    energy > 50 && drives.curiosity > 55 && !allostaticBurnout
      ? (drives.curiosity - 55) * 0.28
      : 0;

  const biasedNeed =
    energy > 75 && !allostaticBurnout && allostaticLoad < 52
      ? baseNeed * (0.45 + 0.55 * effectiveComfortBias)
      : baseNeed * effectiveComfortBias;

  return clamp(biasedNeed - boredomPenalty - curiosityPenalty, 0, 98);
}

export interface CueTemptation {
  active: boolean;
  multiplier: number;
  proximity: number;
}

/**
 * Cue-Induced Temptation:
 * When a Cheap Dopamine Reward Node is within close proximity, sharply multiplies
 * the Emotional Impulse score so immediate visibility triggers strong craving.
 */
export function computeCueTemptation(
  entityPos: Vec2,
  rewardNode: WorldNode,
  upbringing: UpbringingArchetype = DEFAULT_UPBRINGING
): CueTemptation {
  const cueRange = Math.max(rewardNode.influenceRadius * 1.45, 175);
  const d = distance(entityPos, rewardNode.position);

  if (d >= cueRange) {
    return { active: false, multiplier: 1, proximity: 0 };
  }

  const proximity = clamp(1 - d / cueRange, 0, 1);
  const chargeFactor = 0.65 + 0.35 * rewardNode.intensity;
  const upbringingCueBoost =
    upbringing === "chaotic"
      ? 1.18
      : upbringing === "secure"
        ? 0.8
        : upbringing === "strict"
          ? 0.9
          : 1.0;
  const multiplier = clamp(
    1 +
      (0.65 * proximity + 1.2 * proximity * proximity) *
        chargeFactor *
        upbringingCueBoost,
    1,
    2.5
  );

  return {
    active: proximity >= 0.16,
    multiplier,
    proximity,
  };
}

export interface ChaoticAllureEvaluation {
  node: WorldNode;
  urgeScore: number;
  allureStrength: number;
  proximity: number;
  isFlaggedTrap: boolean;
  painfulContacts: number;
  insideNode: boolean;
}

export function evaluateChaoticAllure(
  entityPos: Vec2,
  node: WorldNode,
  drives: Drives,
  upbringing: UpbringingArchetype,
  nodeMemory: Record<string, NodeMemoryEntry>,
  habituation: Record<string, number>,
  tuning: TuningParams,
  trapRecognitionConfidence = 0,
  vicariousCaution = 0,
  moodBias?: MoodPerceptionBias
): ChaoticAllureEvaluation {
  const profile = UPBRINGING_PROFILES[upbringing];
  const d = distance(entityPos, node.position);
  const allureRange = Math.max(node.influenceRadius * 2.1, 260);
  const proximity = clamp(1 - d / allureRange, 0, 1);
  const memory = nodeMemory[node.id];
  const isFlaggedTrap = Boolean(memory?.flaggedAsTrap);
  const painfulContacts = memory?.painfulContacts ?? 0;
  const novelty = clamp(1 - (habituation[node.id] ?? 0) * 0.5, 0.45, 1);

  const stressNorm = drives.stress / 100;
  const boredomNorm = drives.boredom / 100;

  // Learned trap recognition & vicarious crash caution pierce deceptive allure before contact
  const heuristicDamp = clamp(1 - trapRecognitionConfidence * 0.44, 0.48, 1);
  const vicariousDamp = clamp(1 - vicariousCaution * 0.36, 0.56, 1);
  // Mood-congruent perception: sad/anxious exaggerate deceptive comfort allure; happy/in_flow soften it
  const moodComfortFilter = moodBias?.comfortPullScale ?? 1.0;

  const comfortComponent =
    node.perceivedComfort *
    moodComfortFilter *
    profile.chaoticComfortWeight *
    (1 + stressNorm * profile.stressFamiliarityAmplifier) *
    heuristicDamp *
    vicariousDamp;

  const curiosityComponent =
    node.curiosityPull *
    profile.chaoticCuriosityWeight *
    (1 + boredomNorm * 0.55 + (drives.curiosity / 100) * 0.25) *
    novelty *
    (isFlaggedTrap ? 0.45 : 1.0) *
    clamp(1 - trapRecognitionConfidence * 0.35, 0.55, 1) *
    vicariousDamp;

  const ambientReach =
    upbringing === "chaotic"
      ? 0.46 + 0.34 * stressNorm
      : upbringing === "strict"
        ? 0.26
        : 0.22;
  const spatialFactor = clamp(ambientReach + proximity * 0.95, 0.18, 1.38);

  const cooldownFactor = node.cooldown > 0 ? 0.2 : 1.0;
  const exhaustionDamp = drives.energy < 22 ? 0.62 : 1.0;

  let memoryFactor = 1.0;
  if (isFlaggedTrap) {
    const learnedDiscount = clamp(1 - trapRecognitionConfidence * 0.38, 0.45, 1);
    memoryFactor =
      upbringing === "chaotic"
        ? clamp(
            (profile.trapMemoryDiscount + stressNorm * 0.18) * learnedDiscount,
            0.38,
            1.06
          )
        : profile.trapMemoryDiscount * learnedDiscount;
  } else if (
    painfulContacts === 1 &&
    (upbringing === "secure" ||
      upbringing === "avoidant" ||
      trapRecognitionConfidence >= 0.35)
  ) {
    memoryFactor = clamp(0.76 - trapRecognitionConfidence * 0.26, 0.42, 0.76);
  }

  const rawPull =
    (comfortComponent * 26 + curiosityComponent * 22) *
    spatialFactor *
    memoryFactor *
    cooldownFactor *
    exhaustionDamp *
    (0.65 + 0.35 * node.intensity);

  const stressDrive =
    node.cooldown > 0
      ? 0
      : upbringing === "chaotic"
        ? drives.stress * 0.3
        : 0;
  const boredomDrive =
    node.cooldown > 0
      ? 0
      : drives.boredom > 32
        ? (drives.boredom - 32) * 0.18 * tuning.boredomSensitivity
        : 0;

  const urgeScore = clamp(
    (rawPull + stressDrive + boredomDrive) * tuning.impulsivity,
    0,
    100
  );

  return {
    node,
    urgeScore,
    allureStrength: clamp(urgeScore / 100, 0, 1),
    proximity,
    isFlaggedTrap,
    painfulContacts,
    insideNode: d <= node.radius + 12,
  };
}

export interface NeuroState {
  dopamineEfficiency: number;
  expectedDopamine: number;
  dopamineDeficit: number;
  withdrawalActive: boolean;
  withdrawalRate: number;
  cravingLevel: number;
  effectiveWillpower: number;
}

export function evaluateNeuroState(
  drives: Drives,
  entityPos: Vec2,
  nodes: WorldNode[],
  timeSinceLastReward: number,
  upbringing: UpbringingArchetype = DEFAULT_UPBRINGING,
  tuning: TuningParams = DEFAULT_TUNING,
  allostaticLoad = 0
): NeuroState {
  const profile = UPBRINGING_PROFILES[upbringing];
  const dopamineEfficiency = computeDopamineEfficiency(drives.tolerance);
  const expectedDopamine = computeExpectedDopamine(drives.tolerance);
  const dopamineDeficit = clamp(expectedDopamine - drives.dopamine, 0, 100);

  const withdrawalActive =
    drives.tolerance >= 16 &&
    (drives.dopamine < expectedDopamine - 5 ||
      (drives.tolerance >= 28 && timeSinceLastReward > 4.5));

  const withdrawalRate = withdrawalActive
    ? ((drives.tolerance - 12) / 88) * (0.55 + dopamineDeficit / 45) * 6.2
    : 0;

  // Ambient cue reactivity from nearby Cheap Dopamine Reward Nodes
  let cueSalience = 0;
  for (const node of nodes) {
    if (node.type !== "reward") continue;
    const d = distance(entityPos, node.position);
    const proximityBoost =
      22 *
      Math.exp(-d / 170) *
      (0.6 + 0.4 * node.intensity) *
      profile.rewardCravingScale;
    if (proximityBoost > cueSalience) {
      cueSalience = proximityBoost;
    }
  }

  const boredomCraving = drives.boredom * 0.34 * tuning.boredomSensitivity;

  const cravingRaw =
    drives.stress * 0.42 +
    dopamineDeficit * 0.68 +
    drives.tolerance * 0.32 +
    boredomCraving +
    cueSalience +
    (withdrawalActive ? 12 : 0);
  const cravingLevel = clamp(cravingRaw, 0, 100);

  // Cognitive load, ego depletion, boredom erosion & upbringing stability
  const energyFactor = 0.42 + 0.58 * (drives.energy / 100);
  const stressPenalty =
    drives.stress * (upbringing === "secure" ? 0.22 : 0.32);
  const withdrawalPenalty = withdrawalActive ? drives.tolerance * 0.12 : 0;
  const boredomPenalty =
    drives.boredom > 45
      ? (drives.boredom - 45) * 0.24 * tuning.boredomSensitivity
      : 0;

  const willpowerCap = computeAllostaticWillpowerCap(allostaticLoad);
  const effectiveWillpower = clamp(
    drives.willpower * energyFactor -
      stressPenalty -
      withdrawalPenalty -
      boredomPenalty +
      10 +
      profile.willpowerStability,
    5,
    Math.min(95, willpowerCap)
  );

  return {
    dopamineEfficiency,
    expectedDopamine,
    dopamineDeficit,
    withdrawalActive,
    withdrawalRate,
    cravingLevel,
    effectiveWillpower,
  };
}

function findBestNode(
  entityPos: Vec2,
  nodes: WorldNode[],
  type: WorldNode["type"],
  knownTraps: WorldNode[],
  avoidTrapWeight: number
): WorldNode | null {
  let best: WorldNode | null = null;
  let bestUtility = -Infinity;

  for (const node of nodes) {
    if (node.type !== type) continue;
    const d = distance(entityPos, node.position);
    let trapHazard = 0;

    if (avoidTrapWeight > 0) {
      for (const trap of knownTraps) {
        const ds = distance(node.position, trap.position);
        if (ds < trap.influenceRadius * 1.45) {
          trapHazard += (1 - ds / (trap.influenceRadius * 1.45)) * 220;
        }
      }
    }

    const utility = -d - trapHazard * avoidTrapWeight + node.intensity * 60;
    if (utility > bestUtility) {
      bestUtility = utility;
      best = node;
    }
  }

  return best;
}

function computeTrapEscapeTarget(
  entityPos: Vec2,
  knownTraps: WorldNode[],
  worldWidth: number,
  worldHeight: number
): { target: Vec2; nearestDist: number; activeTrap: WorldNode | null } {
  let repelX = 0;
  let repelY = 0;
  let nearestDist = Infinity;
  let activeTrap: WorldNode | null = null;

  for (const trap of knownTraps) {
    const d = distance(entityPos, trap.position);
    if (d < nearestDist) {
      nearestDist = d;
      activeTrap = trap;
    }
    if (d < trap.influenceRadius * 1.35) {
      const dir = normalize({
        x: entityPos.x - trap.position.x,
        y: entityPos.y - trap.position.y,
      });
      const weight = 1 - d / (trap.influenceRadius * 1.35);
      const fx = dir.x === 0 && dir.y === 0 ? 1 : dir.x;
      const fy = dir.x === 0 && dir.y === 0 ? 0 : dir.y;
      repelX += fx * weight;
      repelY += fy * weight;
    }
  }

  const escapeDir = normalize({ x: repelX, y: repelY });
  const padding = 44;
  const target: Vec2 = {
    x: clamp(entityPos.x + escapeDir.x * 165, padding, worldWidth - padding),
    y: clamp(entityPos.y + escapeDir.y * 165, padding, worldHeight - padding),
  };

  return { target, nearestDist, activeTrap };
}

function computeCrowdDriftTarget(
  entityPos: Vec2,
  peers: PeerSnapshot[],
  worldWidth: number,
  worldHeight: number
): { target: Vec2; crowdCount: number; nearestDist: number } {
  let repelX = 0;
  let repelY = 0;
  let crowdCount = 0;
  let nearestDist = Infinity;

  for (const peer of peers) {
    const d = distance(entityPos, peer.position);
    if (d < AVOIDANT_CROWD_RADIUS) {
      crowdCount += 1;
      if (d < nearestDist) nearestDist = d;
      const dir = normalize({
        x: entityPos.x - peer.position.x,
        y: entityPos.y - peer.position.y,
      });
      const weight = 1 - d / AVOIDANT_CROWD_RADIUS;
      repelX += (dir.x === 0 && dir.y === 0 ? 1 : dir.x) * (0.4 + weight);
      repelY += (dir.x === 0 && dir.y === 0 ? 0 : dir.y) * (0.4 + weight);
    }
  }

  const driftDir = normalize({ x: repelX, y: repelY });
  const pad = 48;
  return {
    target: {
      x: clamp(entityPos.x + driftDir.x * 170, pad, worldWidth - pad),
      y: clamp(entityPos.y + driftDir.y * 170, pad, worldHeight - pad),
    },
    crowdCount,
    nearestDist,
  };
}

interface DomainEvaluation {
  node: WorldNode;
  domain: PassionDomain;
  score: number;
  inside: boolean;
  skill: number;
  novelty: number;
  isFlow: boolean;
  isFrustration: boolean;
  isCorePassion: boolean;
  vicariousPeerName?: string;
}

function evaluateDomainNodes(
  entityPos: Vec2,
  drives: Drives,
  nodes: WorldNode[],
  knownTraps: WorldNode[],
  skills: SkillSet,
  affinities: SkillSet,
  habituation: Record<string, number>,
  upbringing: UpbringingArchetype,
  previousRationalAction: MindAction,
  previousTargetNodeId: string | null,
  emotionalMemory: EmotionalMemory[],
  selfAwareness: number,
  coreBeliefs: CoreSelfBelief[] = [],
  defenseMechanism: DefenseMechanismState = createIdleDefenseState(),
  heuristicMods?: HeuristicModifiers,
  vicariousObservations: VicariousObservation[] = [],
  moodBias?: MoodPerceptionBias,
  autopilotInterrupted = false,
  neuralReadout?: NeuralIntentReadout,
  familiarityMap?: FamiliarityMap
): DomainEvaluation[] {
  const profile = UPBRINGING_PROFILES[upbringing];
  const beliefMods = computeBeliefModifiers(coreBeliefs, drives);
  const frictionScale = moodBias?.domainFrictionScale ?? 1.0;
  const moodEffortOffset = (1.0 - frictionScale) * 14;
  const evaluations: DomainEvaluation[] = [];

  for (const node of nodes) {
    if (!isPassionDomain(node.type)) continue;
    const familiarity = getNodeFamiliarity(familiarityMap, node.id);
    if (familiarity < FAMILIARITY_RECOGNITION_THRESHOLD) continue;

    const domain = node.type;
    const skill = skills[domain];
    const affinity = affinities[domain];
    const hab = clamp(habituation[node.id] ?? 0, 0, 1);
    const d = distance(entityPos, node.position);
    const inside = d <= node.radius + 14;

    const isFlow = skill >= SKILL_FLOW_THRESHOLD;
    const isCorePassion = skill >= SKILL_CORE_PASSION_THRESHOLD;
    const isFrustration = skill < SKILL_FRUSTRATION_THRESHOLD;

    // Habituation dampens novelty at low skill, but Flow & Core Passion sustain intrinsic pull
    const noveltyFloor = isCorePassion ? 0.9 : isFlow ? 0.78 : 0.2;
    const novelty = clamp(1 - hab * (1 - noveltyFloor), noveltyFloor, 1);

    // Distance factor
    const distFactor = clamp(1 - d / 920, 0.45, 1.08);

    // Trap hazard check so Rational avoids domain nodes sitting inside a known trap aura
    let trapPenalty = 0;
    for (const trap of knownTraps) {
      const ds = distance(node.position, trap.position);
      if (ds < trap.influenceRadius * 1.25) {
        trapPenalty += (1 - ds / (trap.influenceRadius * 1.25)) * 26;
      }
    }

    // Spatial Emotional Memory & Vicarious Peer Crash Caution
    const somatic = sampleSomaticField(node.position, emotionalMemory);
    const somaticBonus = somatic.warmth * 11.5;
    const somaticUneasePenalty =
      somatic.unease * (10 + (selfAwareness / 100) * 12);
    const vicariousHazard = sampleVicariousCaution(
      node.position,
      vicariousObservations,
      heuristicMods?.observedHazardCaution ?? 0
    );
    const vicariousCautionPenalty = vicariousHazard.caution * 10;

    // Curiosity + affinity + vicarious peer Flow inspiration spark exploration of Domain Nodes
    const vicariousFlowBoost =
      (heuristicMods?.domainObservationBoost[domain] ?? 0) * 14.5;
    const vicariousPeerName =
      vicariousFlowBoost >= 3
        ? heuristicMods?.domainObservationPeer[domain]
        : undefined;
    const curiosityPull =
      (drives.curiosity * 0.58 + drives.boredom * 0.16) *
        novelty *
        affinity +
      vicariousFlowBoost;

    // Mastery progression curve:
    // - < 20: frustration stress can deter low-persistence minds when stressed
    // - 20..34: emerging competence pulls them back
    // - >= 35: Flow State provides clean dopamine & stress relief (strong rational priority!)
    // - >= 60: Core Passion crystallizes into a deep intrinsic anchor
    let masteryPull = 0;
    if (isCorePassion) {
      masteryPull = 34 + (skill - 60) * 0.25 + (drives.stress > 30 ? 12 : 0);
    } else if (isFlow) {
      masteryPull = 24 + (skill - 35) * 0.36 + (drives.stress > 35 ? 10 : 0);
    } else if (!isFrustration) {
      masteryPull = 12 + (skill - 20) * 0.55;
    } else {
      // Low-skill frustration zone (< 20): stress, low willpower, and mood-congruent friction modulate Rational grit
      const frustrationResistance =
        ((drives.stress * 0.26 + Math.max(0, 50 - drives.willpower) * 0.22) *
          frictionScale) /
        profile.frustrationPersistence;
      const gritBonus =
        (upbringing === "strict" ? 10 : 4) +
        (heuristicMods?.resistFrustrationRelapse ?? 0) * 10;
      masteryPull = gritBonus - frustrationResistance;
    }

    // Learned heuristic: "Creative flow stabilizes withdrawal" strongly favors Flow domains under tension
    const flowWithdrawalBonus =
      (drives.tolerance >= 16 || drives.stress >= 42) &&
      (isFlow || skill >= 20)
        ? (heuristicMods?.flowStabilizesWithdrawal ?? 0) * (isFlow ? 16 : 9)
        : 0;

    // Engagement hysteresis when already practicing this node and not exhausted (broken on high surprise)
    const practiceHysteresis =
      !autopilotInterrupted &&
      previousRationalAction === "practice_domain" &&
      previousTargetNodeId === node.id &&
      inside &&
      drives.energy > 30
        ? isFlow
          ? 14
          : 7
        : 0;

    // Severe fatigue damps domain practice so Recharge wins (softened during Hyperfixation!)
    const energyScale =
      defenseMechanism.active === "hyperfixation"
        ? drives.energy < 18
          ? 0.45
          : 1.0
        : drives.energy < 24
          ? 0.25
          : drives.energy < 38
            ? 0.65
            : 1.0;

    // Core belief ("Effort in X quiets the noise") & Hyperfixation defense boost domain focus
    const beliefDomainBonus = beliefMods.domainAffinityBonus[domain] * 11.5;
    const hyperfixationBonus =
      defenseMechanism.active === "hyperfixation" && skill >= 16
        ? 18 * defenseMechanism.intensity
        : 0;
    const neuralFlowBias = neuralReadout?.creativeFlowDrive ?? 0;

    // Functional appraisal confidence ramps smoothly as familiarity grows from 0.32 -> 1.0
    const familiarityConfidence = clamp(0.68 + familiarity * 0.32, 0.68, 1.0);

    const rawScore =
      (curiosityPull +
        masteryPull +
        flowWithdrawalBonus +
        practiceHysteresis +
        somaticBonus +
        beliefDomainBonus +
        hyperfixationBonus +
        moodEffortOffset +
        neuralFlowBias -
        trapPenalty -
        somaticUneasePenalty -
        vicariousCautionPenalty) *
      distFactor *
      energyScale *
      familiarityConfidence;

    const score = clamp(rawScore, 0, 92);

    evaluations.push({
      node,
      domain,
      score,
      inside,
      skill,
      novelty,
      isFlow,
      isFrustration,
      isCorePassion,
      vicariousPeerName,
    });
  }

  evaluations.sort((a, b) => b.score - a.score);
  return evaluations;
}

/**
 * Layer 1: Rational Mind
 * Evaluates Hindsight Trap Avoidance, Steep Rest Curve, 2-Step Mental Foresight,
 * Spatial Emotional Memory, Curiosity & Domain Mastery (including Flow State & Core Passions).
 */
export function evaluateRationalMind(
  entityPos: Vec2,
  drives: Drives,
  nodes: WorldNode[],
  nodeMemory: Record<string, NodeMemoryEntry>,
  skills: SkillSet,
  affinities: SkillSet,
  habituation: Record<string, number>,
  upbringing: UpbringingArchetype,
  entityComfortBias: number,
  wanderTarget: Vec2,
  worldWidth: number,
  worldHeight: number,
  previousRationalAction: MindAction,
  previousTargetNodeId: string | null,
  tuning: TuningParams = DEFAULT_TUNING,
  emotionalMemory: EmotionalMemory[] = [],
  selfAwareness = 45,
  stressSensitivity = UPBRINGING_PROFILES[upbringing].stressSensitivity,
  dopamineEfficiency = computeDopamineEfficiency(drives.tolerance),
  delayedEffects: DelayedTriggerEffect[] = [],
  currentTime?: number,
  peers: PeerSnapshot[] = [],
  relationships: Record<string, RelationshipMemory> = {},
  coreBeliefs: CoreSelfBelief[] = [],
  defenseMechanism: DefenseMechanismState = createIdleDefenseState(),
  regret = 0,
  learnedHeuristics: LearnedHeuristic[] = [],
  vicariousObservations: VicariousObservation[] = [],
  moodBias?: MoodPerceptionBias,
  allostaticLoad = 0,
  allostaticBurnout = false,
  autopilotInterrupted = false,
  neuralReadout?: NeuralIntentReadout,
  familiarityMap?: FamiliarityMap,
  lifeStage: LifeStage = "autonomous",
  stageAge = 0,
  entityHeading = 0,
  random: () => number = Math.random,
  allowStochasticResample = false,
  decisionTemperature = 8.0
): {
  decision: MindDecision;
  restUtility: number;
  flowActive: boolean;
  flowDomain: PassionDomain | null;
  frustrationActive: boolean;
} {
  const heuristicMods = computeHeuristicModifiers(
    learnedHeuristics,
    drives,
    vicariousObservations
  );

  // Earned familiarity gating: only nodes above recognition threshold expose functional identity
  const recognizedNodes = familiarityMap
    ? nodes.filter(
        (n) => getNodeFamiliarity(familiarityMap, n.id) >= FAMILIARITY_RECOGNITION_THRESHOLD
      )
    : nodes;
  const unknownNodes = familiarityMap
    ? nodes.filter(
        (n) => getNodeFamiliarity(familiarityMap, n.id) < FAMILIARITY_RECOGNITION_THRESHOLD
      )
    : [];

  // Learned trap recognition lets Rational recognize masked traps earlier (only among recognized/experienced nodes)
  const knownTraps = recognizedNodes.filter((n) => {
    const mem = nodeMemory[n.id];
    if (mem?.flaggedAsTrap) return true;
    if (n.type !== "chaotic") return false;
    if (heuristicMods.trapRecognition >= 0.65) return true;
    if (heuristicMods.trapRecognition >= 0.4 && (mem?.painfulContacts ?? 0) >= 1) {
      return true;
    }
    const vic = sampleVicariousCaution(
      n.position,
      vicariousObservations,
      heuristicMods.observedHazardCaution
    );
    return vic.caution >= 0.45;
  });
  const escape = computeTrapEscapeTarget(
    entityPos,
    knownTraps,
    worldWidth,
    worldHeight
  );

  // Higher self-awareness makes Rational Mind weight 2-step foresight more strongly
  // Denial defense slightly discounts foresight vigilance
  const denialDiscount =
    defenseMechanism.active === "denial" ? 1 - defenseMechanism.intensity * 0.28 : 1.0;
  const foresightWeight =
    (0.55 + clamp(selfAwareness, 0, 100) * 0.0075) * denialDiscount;

  const beliefMods = computeBeliefModifiers(coreBeliefs, drives);

  const projectFor = (
    action: MindAction,
    targetPosition: Vec2 | null,
    targetNode: WorldNode | null,
    targetDomain?: PassionDomain | null,
    targetPeerTrust = 0
  ): ActionForesight =>
    simulateActionForesight({
      action,
      entityPos,
      targetPosition,
      targetNode,
      targetDomain,
      drives,
      nodeMemory,
      skills,
      emotionalMemory,
      stressSensitivity,
      dopamineEfficiency,
      delayedEffects,
      currentTime,
      coreBeliefs,
      learnedHeuristics,
      vicariousObservations,
      targetPeerTrust,
      moodDomainRiskBias: moodBias?.domainRiskBias ?? 0,
      targetFamiliarity:
        targetNode && familiarityMap
          ? getNodeFamiliarity(familiarityMap, targetNode.id)
          : 1,
    });

  // 1. Learned Trap Avoidance (widens anticipation radius as masked-trap confidence grows)
  const trapAnticipationScale = 1.12 + heuristicMods.trapRecognition * 0.24;
  const inKnownTrapZone =
    escape.activeTrap !== null &&
    escape.nearestDist < escape.activeTrap.influenceRadius * trapAnticipationScale;

  const trapEscapeScore = inKnownTrapZone
    ? clamp(
        64 +
          drives.stress * 0.36 +
          heuristicMods.trapRecognition * 12 +
          (neuralReadout?.hazardAvoidance ?? 0),
        0,
        100
      )
    : 0;

  // 2. Steep Comfort/Rest utility (modulated by Mood-Congruent Perception & Allostatic Load)
  const restUtility = computeRestUtility(
    drives,
    tuning,
    entityComfortBias,
    moodBias,
    allostaticLoad,
    allostaticBurnout
  );
  const bestRecharge = findBestNode(
    entityPos,
    recognizedNodes,
    "recharge",
    knownTraps,
    0.95
  );
  let rechargeDecision: MindDecision | null = null;

  if (bestRecharge) {
    const distToRecharge = distance(entityPos, bestRecharge.position);
    const insideRecharge = distToRecharge <= bestRecharge.radius + 10;

    const restHysteresis =
      !autopilotInterrupted &&
      previousRationalAction === "rest" &&
      insideRecharge &&
      (drives.energy < 70 || allostaticLoad > 24 || allostaticBurnout)
        ? allostaticBurnout
          ? 16
          : 8
        : 0;

    const action: MindAction = insideRecharge ? "rest" : "seek_recharge";
    const foresight = projectFor(action, bestRecharge.position, bestRecharge);
    const somaticHere = sampleSomaticField(entityPos, emotionalMemory);
    const somaticRecoveryBoost =
      somaticHere.unease > 0.25 && drives.energy < 68
        ? somaticHere.unease * 8 * foresightWeight
        : 0;

    const effectiveRestScore = clamp(
      restUtility +
        restHysteresis +
        somaticRecoveryBoost +
        heuristicMods.activeLowEnergyResist * 10 +
        (neuralReadout?.restDrive ?? 0) +
        (defenseMechanism.active === "withdrawal"
          ? 9 * defenseMechanism.intensity
          : 0) -
        (defenseMechanism.active === "hyperfixation" && drives.energy > 24
          ? 12 * defenseMechanism.intensity
          : 0),
      0,
      98
    );

    if (effectiveRestScore >= 18) {
      let reason: string;
      if (allostaticBurnout) {
        reason = `Allostatic burnout (load ${Math.round(allostaticLoad)}%) — resting at ${bestRecharge.label} to consolidate & clear load.`;
      } else if (allostaticLoad >= 52) {
        reason = `Allostatic load elevated (${Math.round(allostaticLoad)}%) — seeking rest consolidation at ${bestRecharge.label}.`;
      } else if (drives.energy < 35) {
        reason = `Energy critical (${Math.round(drives.energy)}%). Steep rest priority at ${bestRecharge.label}.`;
      } else if (drives.tolerance > 42) {
        reason = `Tolerance high (${Math.round(drives.tolerance)}%). Detoxing at ${bestRecharge.label}.`;
      } else if (drives.stress > 52) {
        reason = `Stress elevated (${Math.round(drives.stress)}%). Decompressing at ${bestRecharge.label}.`;
      } else if (insideRecharge) {
        reason = `Recharging stamina (${Math.round(drives.energy)}%) before resuming exploration.`;
      } else {
        reason = `Recovering stamina (${Math.round(drives.energy)}%) at ${bestRecharge.label}.`;
      }

      rechargeDecision = {
        action,
        targetNodeId: bestRecharge.id,
        targetPosition: bestRecharge.position,
        score: effectiveRestScore,
        reason,
        foresight,
      };
    }
  }

  // 3. Curiosity, Domain Practice, Flow State & Emergent Passion (recognized domain nodes only)
  const domainEvaluations = evaluateDomainNodes(
    entityPos,
    drives,
    recognizedNodes,
    knownTraps,
    skills,
    affinities,
    habituation,
    upbringing,
    previousRationalAction,
    previousTargetNodeId,
    emotionalMemory,
    selfAwareness,
    coreBeliefs,
    defenseMechanism,
    heuristicMods,
    vicariousObservations,
    moodBias,
    autopilotInterrupted,
    neuralReadout,
    familiarityMap
  );

  const domainDecisions: MindDecision[] = [];
  for (const domainEval of domainEvaluations) {
    if (domainEval.score < 22) continue;
    const action: MindAction = domainEval.inside
      ? "practice_domain"
      : "seek_domain";
    const foresight = projectFor(
      action,
      domainEval.node.position,
      domainEval.node,
      domainEval.domain
    );

    // 2-step 3-second foresight check: soften domain priority if crashRisk (0..1) is elevated
    const crashRiskPenalty =
      foresight.crashRisk > 0.38
        ? (foresight.crashRisk - 0.38) * 32 * foresightWeight
        : 0;
    const adjustedDomainScore = clamp(
      domainEval.score - crashRiskPenalty,
      0,
      92
    );

    if (adjustedDomainScore >= 20) {
      const spec = DOMAIN_SPECS[domainEval.domain];
      const targetSomatic = sampleSomaticField(
        domainEval.node.position,
        emotionalMemory
      );
      let reason: string;
      if (domainEval.inside && domainEval.isCorePassion) {
        reason = `Core Passion (${spec.label} ${Math.round(domainEval.skill)}%) — deep ${spec.flowLabel} with clean dopamine.`;
      } else if (domainEval.inside && domainEval.isFlow) {
        reason = `${spec.flowLabel} at ${domainEval.node.label} (skill ${Math.round(domainEval.skill)}%) — clean dopamine, lowering stress.`;
      } else if (domainEval.inside && domainEval.isFrustration) {
        reason = `Practicing ${spec.label} (${Math.round(domainEval.skill)}% < 20%) — early frustration testing willpower.`;
      } else if (domainEval.inside) {
        reason = `Building ${spec.label} mastery (${Math.round(domainEval.skill)}%) toward Flow State (35%).`;
      } else if (domainEval.isCorePassion) {
        reason = `Drawn to Core Passion: ${spec.label} (${Math.round(domainEval.skill)}%) at ${domainEval.node.label}.`;
      } else if (domainEval.isFlow && drives.tolerance >= 16 && heuristicMods.flowStabilizesWithdrawal >= 0.3) {
        reason = `Learned rule: seeking ${spec.flowLabel} at ${domainEval.node.label} to stabilize withdrawal.`;
      } else if (domainEval.isFlow && targetSomatic.warmth > 0.25) {
        reason = `Warm Flow anchor at ${domainEval.node.label} — seeking ${spec.flowLabel} (${Math.round(domainEval.skill)}%).`;
      } else if (domainEval.isFlow) {
        reason = `Seeking ${spec.flowLabel} at ${domainEval.node.label} (skill ${Math.round(domainEval.skill)}%).`;
      } else if (domainEval.vicariousPeerName) {
        reason = `Observed ${domainEval.vicariousPeerName} in ${spec.label} Flow — curiosity drawn to ${domainEval.node.label}.`;
      } else {
        reason = `Curiosity (${Math.round(drives.curiosity)}%) exploring ${domainEval.node.label} (${Math.round(domainEval.novelty * 100)}% novel).`;
      }

      domainDecisions.push({
        action,
        targetNodeId: domainEval.node.id,
        targetPosition: domainEval.node.position,
        targetDomain: domainEval.domain,
        score: adjustedDomainScore,
        reason,
        foresight,
      });
    }
  }

  // 3b. Unknown Stimuli: nodes with familiarity < threshold are perceived purely as 'unknown_stimulus'
  // (raw intensity & proximity only — curiosity slowly overcomes initial strangeness)
  const unknownStimulusDecisions: MindDecision[] = [];
  if (familiarityMap && unknownNodes.length > 0) {
    // In early tentative stage, initial strangeness slightly tempers urge to rush in; fades over time/curiosity
    const strangenessBrake =
      lifeStage === "tentative" ? clamp(14 - stageAge * 1.15, 0, 14) : 0;
    const energyFactor = drives.energy < 24 ? 0.45 : drives.energy < 40 ? 0.78 : 1.0;

    for (const node of unknownNodes) {
      const perceived = perceiveNode(node, entityPos, entityHeading, familiarityMap);
      const proximityPull = clamp(1 - perceived.distance / 540, 0.12, 1.0);
      const curiosityDrive =
        drives.curiosity * 0.46 +
        drives.boredom * 0.18 +
        perceived.rawIntensity * 22 +
        proximityPull * 14 +
        (perceived.familiarity > 0.04 ? 5 : 0);
      const rawUnknownScore = clamp(
        (curiosityDrive - strangenessBrake) * energyFactor,
        14,
        66
      );
      const foresight = projectFor(
        "investigate_unknown",
        node.position,
        node
      );
      const intensityPct = Math.round(perceived.rawIntensity * 100);
      unknownStimulusDecisions.push({
        action: "investigate_unknown",
        targetNodeId: node.id,
        targetPosition: node.position,
        score: rawUnknownScore,
        reason:
          lifeStage === "tentative"
            ? `Cautiously approaching unknown stimulus (raw intensity ${intensityPct}%) — curiosity overcoming strangeness.`
            : `Unfamiliar stimulus detected (intensity ${intensityPct}%) — moving closer to observe.`,
        foresight,
      });
    }
  }

  // 4. Controlled, sustainable reward only when recognized & no domain is preferred & 2-step crash risk is low
  const bestReward = findBestNode(
    entityPos,
    recognizedNodes,
    "reward",
    knownTraps,
    0.85
  );
  let healthyRewardDecision: MindDecision | null = null;
  if (
    bestReward &&
    drives.energy >= 64 &&
    drives.stress <= 32 &&
    drives.tolerance < 20 &&
    drives.boredom > 60
  ) {
    const insideReward =
      distance(entityPos, bestReward.position) <= bestReward.radius + 8;
    const action: MindAction = insideReward ? "consume_reward" : "seek_reward";
    const foresight = projectFor(action, bestReward.position, bestReward);
    const crashRiskPenalty =
      foresight.crashRisk > 0.32
        ? (foresight.crashRisk - 0.32) * 35 * foresightWeight
        : 0;
    const rewardScore = clamp(
      28 + (drives.boredom - 55) * 0.35 - crashRiskPenalty,
      16,
      44
    );
    if (foresight.crashRisk <= HIGH_CRASH_RISK_THRESHOLD) {
      healthyRewardDecision = {
        action,
        targetNodeId: bestReward.id,
        targetPosition: bestReward.position,
        score: rewardScore,
        reason: `Well-rested & bored (${Math.round(drives.boredom)}%); controlled stimulation at ${bestReward.label}.`,
        foresight,
      };
    }
  }

  // 4b. Relational Memory & Trust: seek trusted co-regulating peer OR avoid distrusted stress-triggering peer
  const relBias = evaluateRelationalBias({
    entityPos,
    peers,
    relationships,
    drives,
    regret,
    upbringing,
    defenseMechanism: defenseMechanism.active,
    socialTrustBeliefBias: beliefMods.socialTrustBias,
    worldWidth,
    worldHeight,
  });

  let trustedPeerDecision: MindDecision | null = null;
  if (relBias.bestTrustedPeer && relBias.bestTrustedPeer.approachScore >= 24) {
    const { peer, memory, approachScore } = relBias.bestTrustedPeer;
    const foresight = projectFor(
      "social_seek",
      peer.position,
      null,
      null,
      memory.trust
    );
    trustedPeerDecision = {
      action: "social_seek",
      targetNodeId: null,
      targetPeerId: peer.id,
      targetPosition: peer.position,
      score: approachScore,
      reason: `Seeking trusted peer ${peer.name} (+${memory.trust.toFixed(
        2
      )} trust) for co-regulation.`,
      foresight,
    };
  }

  let distrustedAvoidDecision: MindDecision | null = null;
  if (relBias.mostDistrustedPeer && relBias.mostDistrustedPeer.avoidScore >= 40) {
    const { peer, memory, avoidScore, escapeTarget } =
      relBias.mostDistrustedPeer;
    distrustedAvoidDecision = {
      action: "social_drift",
      targetNodeId: null,
      targetPeerId: peer.id,
      targetPosition: escapeTarget,
      score: avoidScore,
      reason: `Relational memory: avoiding ${peer.name} (${memory.trust.toFixed(
        2
      )} trust, triggered past stress).`,
      foresight: projectFor("social_drift", escapeTarget, null),
    };
  }

  // Assemble all viable Rational candidates for temperature-weighted probabilistic choice
  const rationalCandidates: MindDecision[] = [];

  if (inKnownTrapZone && escape.activeTrap) {
    const mem = nodeMemory[escape.activeTrap.id];
    const hits = mem?.painfulContacts ?? 0;
    const preContactSpot = !mem?.flaggedAsTrap && heuristicMods.trapRecognition >= 0.4;
    rationalCandidates.push({
      action: "avoid_trap",
      targetNodeId: escape.activeTrap.id,
      targetPosition: escape.target,
      score: trapEscapeScore,
      reason: preContactSpot
        ? `Learned rule: recognized masked trap ${escape.activeTrap.label} before contact — steering clear.`
        : `Learned pattern: high stress cost at ${escape.activeTrap.label} (${hits || 2} painful contacts). Moving away.`,
      foresight: projectFor("avoid_trap", escape.target, escape.activeTrap),
    });
  }
  if (distrustedAvoidDecision) {
    rationalCandidates.push(distrustedAvoidDecision);
  }
  for (const d of domainDecisions) {
    rationalCandidates.push(d);
  }
  if (rechargeDecision) {
    rationalCandidates.push(rechargeDecision);
  }
  if (trustedPeerDecision) {
    rationalCandidates.push(trustedPeerDecision);
  }
  if (healthyRewardDecision) {
    rationalCandidates.push(healthyRewardDecision);
  }
  for (const u of unknownStimulusDecisions) {
    rationalCandidates.push(u);
  }

  // Always include ambient exploration ('wander') candidate so unfamiliar space can be traversed
  let wanderDecision: MindDecision;
  if (drives.energy < 38) {
    wanderDecision = {
      action: "wander",
      targetNodeId: null,
      targetPosition: wanderTarget,
      score: rechargeDecision ? 14 : 46,
      reason: `Energy low (${Math.round(drives.energy)}%), no known Recharge Node. Conserving pace.`,
      foresight: projectFor("wander", wanderTarget, null),
    };
  } else if (drives.curiosity > 55 || drives.energy > 75 || drives.boredom > 45) {
    const exploreScore = clamp(
      24 + Math.max(drives.curiosity - 40, drives.boredom - 30) * 0.36,
      24,
      50
    );
    wanderDecision = {
      action: "wander",
      targetNodeId: null,
      targetPosition: wanderTarget,
      score: exploreScore,
      reason:
        drives.curiosity > 55
          ? `Curiosity rising (${Math.round(drives.curiosity)}%). Seeking unfamiliar space or stimuli.`
          : drives.energy > 75
            ? `Well-rested (${Math.round(drives.energy)}% energy). Restless — exploring outward.`
            : `Boredom rising (${Math.round(drives.boredom)}%). Roaming for stimulation.`,
      foresight: projectFor("wander", wanderTarget, null),
    };
  } else {
    wanderDecision = {
      action: "wander",
      targetNodeId: null,
      targetPosition: wanderTarget,
      score: 22,
      reason: "Homeostasis stable. Exploring calmly.",
      foresight: projectFor("wander", wanderTarget, null),
    };
  }
  rationalCandidates.push(wanderDecision);

  rationalCandidates.sort((a, b) => b.score - a.score);
  const topCandidate = rationalCandidates[0];

  // Smooth commitment continuity between stochastic sampling epochs to prevent frame-by-frame flickering,
  // while using temperature-weighted Boltzmann sampling at each decision epoch so every life unfolds uniquely.
  const committedMatch = !autopilotInterrupted
    ? rationalCandidates.find(
        (c) =>
          c.action === previousRationalAction &&
          c.targetNodeId === previousTargetNodeId
      )
    : undefined;

  let chosenRational: MindDecision;
  const urgentSurvivalOverride =
    (inKnownTrapZone && topCandidate.action === "avoid_trap" && topCandidate.score >= 70) ||
    (drives.energy < 22 &&
      (topCandidate.action === "rest" || topCandidate.action === "seek_recharge"));

  if (urgentSurvivalOverride) {
    chosenRational = topCandidate;
  } else if (
    !allowStochasticResample &&
    committedMatch &&
    topCandidate.score - committedMatch.score < 22
  ) {
    chosenRational = committedMatch;
  } else {
    // Temperature-weighted probabilistic sampling over top viable candidates within temperature band
    const pool = rationalCandidates.filter(
      (c) => topCandidate.score - c.score <= Math.max(24, decisionTemperature * 2.6)
    );
    chosenRational = sampleSoftmaxChoice(
      pool.length > 0 ? pool : rationalCandidates,
      decisionTemperature,
      random
    );
  }

  const isPracticing =
    chosenRational.action === "practice_domain" &&
    Boolean(chosenRational.targetDomain);
  const practiceDomain = isPracticing
    ? (chosenRational.targetDomain ?? null)
    : null;
  const practiceSkill = practiceDomain ? skills[practiceDomain] : 0;

  return {
    decision: chosenRational,
    restUtility,
    flowActive: isPracticing && practiceSkill >= SKILL_FLOW_THRESHOLD,
    flowDomain:
      isPracticing && practiceSkill >= SKILL_FLOW_THRESHOLD
        ? practiceDomain
        : null,
    frustrationActive:
      isPracticing && practiceSkill < SKILL_FRUSTRATION_THRESHOLD,
  };
}

/**
 * Layer 2: Emotional Impulse Mind
 * Shaped by Formative Upbringing, emotional inertia, and post-crash regret:
 * - Reacts to Familiar / Chaotic allure auras
 * - Chases Cheap Dopamine Reward Nodes under craving, skill frustration, withdrawal, or cue lure
 * - Social impulses: Avoidant drifts away from crowds; Chaotic is drawn to high-stress peers
 */
export function evaluateImpulseMind(
  entityPos: Vec2,
  drives: Drives,
  nodes: WorldNode[],
  nodeMemory: Record<string, NodeMemoryEntry>,
  habituation: Record<string, number>,
  peers: PeerSnapshot[],
  neuro: NeuroState,
  upbringing: UpbringingArchetype,
  frustrationActive: boolean,
  flowActive: boolean,
  wanderTarget: Vec2,
  worldWidth: number,
  worldHeight: number,
  tuning: TuningParams = DEFAULT_TUNING,
  skills: SkillSet = { art: 0, science: 0, rhythm: 0 },
  emotionalMemory: EmotionalMemory[] = [],
  regret = 0,
  selfAwareness = 45,
  emotionalInertia = 0,
  stressSensitivity = UPBRINGING_PROFILES[upbringing].stressSensitivity,
  delayedEffects: DelayedTriggerEffect[] = [],
  currentTime?: number,
  coreBeliefs: CoreSelfBelief[] = [],
  defenseMechanism: DefenseMechanismState = createIdleDefenseState(),
  relationships: Record<string, RelationshipMemory> = {},
  learnedHeuristics: LearnedHeuristic[] = [],
  vicariousObservations: VicariousObservation[] = [],
  moodBias?: MoodPerceptionBias,
  allostaticBurnout = false,
  neuralReadout?: NeuralIntentReadout,
  familiarityMap?: FamiliarityMap,
  random: () => number = Math.random,
  allowStochasticResample = false,
  previousImpulseAction?: MindAction,
  previousImpulseTargetId?: string | null,
  decisionTemperature = 8.0
): {
  decision: MindDecision;
  cue: CueTemptation;
  allureActive: boolean;
  allureStrength: number;
} {
  const profile = UPBRINGING_PROFILES[upbringing];
  const heuristicMods = computeHeuristicModifiers(
    learnedHeuristics,
    drives,
    vicariousObservations
  );
  // Functional impulse cues (Cheap DA craving, Chaotic allure, trap recoil) unlock only for experienced nodes
  const recognizedNodes = familiarityMap
    ? nodes.filter(
        (n) => getNodeFamiliarity(familiarityMap, n.id) >= FAMILIARITY_RECOGNITION_THRESHOLD
      )
    : nodes;
  const knownTraps = recognizedNodes.filter(
    (n) => nodeMemory[n.id]?.flaggedAsTrap === true
  );
  const chaoticNodes = recognizedNodes.filter((n) => n.type === "chaotic");

  // Flow State, positive emotional inertia, and hyperfixation calm impulsive cravings
  const flowCalmFactor = flowActive ? 0.56 : 1.0;
  const positiveInertiaCalm =
    emotionalInertia > 0 ? clamp(1 - emotionalInertia * 0.16, 0.82, 1) : 1.0;
  const defenseImpulseScale =
    defenseMechanism.active === "rebellion"
      ? 1 + 0.24 * defenseMechanism.intensity
      : defenseMechanism.active === "withdrawal"
        ? 1 - 0.18 * defenseMechanism.intensity
        : defenseMechanism.active === "hyperfixation"
          ? 1 - 0.25 * defenseMechanism.intensity
          : 1.0;
  const rebellionBoost =
    defenseMechanism.active === "rebellion"
      ? 14 * defenseMechanism.intensity
      : 0;
  // Post-crash regret temporarily softens impulsive reward/chaotic urges — blunted during Denial!
  const denialRegretDiscount =
    defenseMechanism.active === "denial"
      ? 1 - 0.65 * defenseMechanism.intensity
      : 1.0;
  const regretBrake =
    regret *
    0.16 *
    (0.55 + clamp(selfAwareness, 0, 100) / 140) *
    denialRegretDiscount;

  const projectFor = (
    action: MindAction,
    targetPosition: Vec2 | null,
    targetNode: WorldNode | null,
    targetPeerTrust = 0
  ): ActionForesight =>
    simulateActionForesight({
      action,
      entityPos,
      targetPosition,
      targetNode,
      drives,
      nodeMemory,
      skills,
      emotionalMemory,
      stressSensitivity,
      dopamineEfficiency: neuro.dopamineEfficiency,
      delayedEffects,
      currentTime,
      coreBeliefs,
      learnedHeuristics,
      vicariousObservations,
      targetPeerTrust,
      moodDomainRiskBias: moodBias?.domainRiskBias ?? 0,
      targetFamiliarity:
        targetNode && familiarityMap
          ? getNodeFamiliarity(familiarityMap, targetNode.id)
          : 1,
    });

  const candidates: Array<{
    decision: MindDecision;
    cue: CueTemptation;
    allureActive: boolean;
    allureStrength: number;
  }> = [];

  const noCue: CueTemptation = { active: false, multiplier: 1, proximity: 0 };

  // Candidate A: Familiar / Chaotic Node Allure
  let bestChaotic: ChaoticAllureEvaluation | null = null;
  let bestChaoticVicarious = 0;
  for (const node of chaoticNodes) {
    const vic = sampleVicariousCaution(
      node.position,
      vicariousObservations,
      heuristicMods.observedHazardCaution
    );
    const evalResult = evaluateChaoticAllure(
      entityPos,
      node,
      drives,
      upbringing,
      nodeMemory,
      habituation,
      tuning,
      heuristicMods.trapRecognition,
      vic.caution,
      moodBias
    );
    if (!bestChaotic || evalResult.urgeScore > bestChaotic.urgeScore) {
      bestChaotic = evalResult;
      bestChaoticVicarious = vic.caution;
    }
  }

  if (bestChaotic) {
    const { node, allureStrength, isFlaggedTrap, insideNode } = bestChaotic;
    // Negative emotional inertia slightly amplifies chaotic familiarity seeking for chaotic upbringings
    const negativeInertiaBoost =
      emotionalInertia < 0 && upbringing === "chaotic"
        ? -emotionalInertia * 6.5
        : 0;
    // Somatic unease around a scarred crash zone dampens approach slightly for non-chaotic minds
    const nodeSomatic = sampleSomaticField(node.position, emotionalMemory);
    const somaticRecoil =
      (upbringing === "chaotic"
        ? nodeSomatic.unease * 4
        : nodeSomatic.unease * 12) * denialRegretDiscount;
    // Learned trap heuristic & vicarious peer crash caution visibly brake impulsive chaotic pull
    const learnedTrapBrake =
      (heuristicMods.trapRecognition * 16 + bestChaoticVicarious * 14) *
      (defenseMechanism.active === "denial" ? 0.65 : 1.0);

    const burnoutChaoticDamp = allostaticBurnout ? 0.52 : 1.0;
    const neuralChaoticBias = neuralReadout?.chaoticBias ?? 0;
    const urgeScore = clamp(
      (bestChaotic.urgeScore +
        negativeInertiaBoost +
        rebellionBoost +
        neuralChaoticBias -
        regretBrake -
        somaticRecoil -
        learnedTrapBrake) *
        burnoutChaoticDamp *
        flowCalmFactor *
        positiveInertiaCalm *
        defenseImpulseScale,
      0,
      100
    );

    if (urgeScore >= 16) {
      let reason: string;

      if (upbringing === "chaotic") {
        if (isFlaggedTrap) {
          reason = `Chaotic upbringing: ${node.label} feels magnetically familiar under stress (${Math.round(
            drives.stress
          )}%), overriding trap memory.`;
        } else if (drives.stress > 40) {
          reason = `Chaotic pull: familiar turbulence at ${node.label} feels soothing when stressed (${Math.round(
            drives.stress
          )}%).`;
        } else {
          reason = `Chaotic familiarity: warm allure aura pulls impulse toward ${node.label}.`;
        }
      } else if (upbringing === "strict") {
        reason = isFlaggedTrap
          ? `Residual tension toward ${node.label}, mostly checked by strict restraint.`
          : `Brief intrigue toward intense aura of ${node.label}.`;
      } else if (upbringing === "avoidant") {
        reason = isFlaggedTrap
          ? `Residual curiosity toward ${node.label}, tempered by avoidant recoil.`
          : `Fleeting intrigue toward unverified aura of ${node.label}.`;
      } else {
        reason = isFlaggedTrap
          ? `Minimal residual pull toward flagged trap ${node.label}.`
          : `Mild curiosity toward unverified aura at ${node.label}.`;
      }

      const action: MindAction = insideNode ? "engage_chaotic" : "seek_chaotic";
      candidates.push({
        cue: noCue,
        allureActive: urgeScore >= 24,
        allureStrength,
        decision: {
          action,
          targetNodeId: node.id,
          targetPosition: node.position,
          score: urgeScore,
          reason,
          foresight: projectFor(action, node.position, node),
        },
      });
    }
  }

  // Candidate B: Cheap Dopamine Reward Craving (heightened by low-skill frustration; recognized nodes only!)
  const trapAvoidance =
    upbringing === "secure" ? 0.55 : upbringing === "avoidant" ? 0.5 : 0.12;
  const bestReward = findBestNode(
    entityPos,
    recognizedNodes,
    "reward",
    knownTraps,
    trapAvoidance
  );

  if (bestReward) {
    const d = distance(entityPos, bestReward.position);
    const insideReward = d <= bestReward.radius + 10;
    const rawCue = computeCueTemptation(entityPos, bestReward, upbringing);
    // Learned heuristic: "Resist dopamine cues when energy < 40%" directly blunts cue temptation multiplier
    const dampedCueMultiplier = clamp(
      1 +
        (rawCue.multiplier - 1) *
          (1 - heuristicMods.activeLowEnergyResist * 0.58),
      1,
      2.5
    );
    const cue: CueTemptation = {
      ...rawCue,
      multiplier: dampedCueMultiplier,
    };
    const rewardVicarious = sampleVicariousCaution(
      bestReward.position,
      vicariousObservations,
      heuristicMods.observedHazardCaution
    );

    const acuteStressBoost = drives.stress > 42 ? (drives.stress - 42) * 0.32 : 0;
    const boredomBoost =
      drives.boredom > 32
        ? (drives.boredom - 32) * 0.36 * tuning.boredomSensitivity
        : 0;
    // Frustration while learning a low-skill (<20) domain tempts quitting for Cheap Dopamine!
    // Learned grit heuristic dampens the urge to relapse during early skill friction
    const frustrationEscapeBoost = frustrationActive
      ? ((18 + drives.stress * 0.25) / profile.frustrationPersistence) *
        (1 - heuristicMods.resistFrustrationRelapse * 0.55)
      : 0;
    // Lingering negative emotional inertia subtly nudges escapist craving
    const negativeInertiaCrave =
      emotionalInertia < -0.15 ? -emotionalInertia * 5.5 : 0;

    const learnedRewardBrake =
      (heuristicMods.activeLowEnergyResist * 18 +
        (neuro.withdrawalActive || drives.tolerance >= 20
          ? heuristicMods.resistWithdrawal * 15 +
            heuristicMods.flowStabilizesWithdrawal * 10
          : 0) +
        rewardVicarious.caution * 14) *
      (defenseMechanism.active === "denial" ? 0.65 : 1.0);

    const rawBase = Math.max(
      10,
      (neuro.cravingLevel +
        acuteStressBoost +
        boredomBoost +
        frustrationEscapeBoost +
        negativeInertiaCrave) *
        profile.rewardCravingScale -
        regretBrake -
        learnedRewardBrake
    );
    const rewardCooldownFactor = bestReward.cooldown > 0 ? 0.62 : 1.0;
    const rewardExhaustionDamp = drives.energy < 22 ? 0.58 : 1.0;
    const moodEscapismScale = moodBias?.escapismBias ?? 1.0;
    const burnoutFlatnessDamp = allostaticBurnout ? 0.52 : 1.0;
    const neuralRewardBias = neuralReadout?.rewardBias ?? 0;
    const urgeScore = clamp(
      (rawBase + rebellionBoost + neuralRewardBias) *
        tuning.impulsivity *
        cue.multiplier *
        moodEscapismScale *
        burnoutFlatnessDamp *
        rewardCooldownFactor *
        rewardExhaustionDamp *
        flowCalmFactor *
        positiveInertiaCalm *
        defenseImpulseScale,
      8,
      100
    );

    let reason: string;
    if (defenseMechanism.active === "rebellion" && urgeScore >= 44) {
      reason = `Rebellion defense: defying rational discipline by chasing ${bestReward.label} to assert autonomy.`;
    } else if (frustrationActive && urgeScore >= 40) {
      reason = `Learning frustration (<20 skill) — tempted to quit and relapse into Cheap Dopamine at ${bestReward.label}.`;
    } else if (cue.active && cue.multiplier >= 1.45) {
      reason = `Cue temptation (×${cue.multiplier.toFixed(1)}) — proximity to ${bestReward.label} spikes craving.`;
    } else if (neuro.withdrawalActive && drives.energy < 38) {
      reason = `Withdrawal + fatigue ignored — chasing ${bestReward.label} (${Math.round(
        neuro.dopamineEfficiency * 100
      )}% return).`;
    } else if (neuro.withdrawalActive) {
      reason = `Tolerance withdrawal (${Math.round(
        drives.tolerance
      )}%). Compulsive pull to ${bestReward.label}.`;
    } else if (drives.boredom > 58) {
      reason = `Restless boredom (${Math.round(
        drives.boredom
      )}%) — seeking fast hit at ${bestReward.label}.`;
    } else if (drives.stress > 55) {
      reason = `Stressed (${Math.round(
        drives.stress
      )}%). Escaping via Cheap Dopamine at ${bestReward.label}.`;
    } else {
      reason = `Mild pull toward ${bestReward.label}.`;
    }

    const action: MindAction = insideReward ? "consume_reward" : "seek_reward";
    candidates.push({
      cue,
      allureActive: false,
      allureStrength: 0,
      decision: {
        action,
        targetNodeId: bestReward.id,
        targetPosition: bestReward.position,
        score: urgeScore,
        reason,
        foresight: projectFor(action, bestReward.position, bestReward),
      },
    });
  }

  // Candidate C: Social Upbringing, Relational Memory & Withdrawal Defense Impulses
  // 1. Avoidant crowding OR active 'withdrawal' defense: drifts away from nearby peers
  if (
    (upbringing === "avoidant" || defenseMechanism.active === "withdrawal") &&
    peers.length > 0
  ) {
    const crowd = computeCrowdDriftTarget(
      entityPos,
      peers,
      worldWidth,
      worldHeight
    );
    if (crowd.crowdCount > 0) {
      const proximityUrgency = clamp(
        1 - crowd.nearestDist / AVOIDANT_CROWD_RADIUS,
        0,
        1
      );
      const withdrawalExtra =
        defenseMechanism.active === "withdrawal"
          ? 16 * defenseMechanism.intensity
          : 0;
      const driftScore = clamp(
        (42 +
          crowd.crowdCount * 16 +
          proximityUrgency * 22 +
          drives.stress * 0.28 +
          withdrawalExtra) *
          tuning.impulsivity,
        30,
        96
      );
      candidates.push({
        cue: noCue,
        allureActive: false,
        allureStrength: 0,
        decision: {
          action: "social_drift",
          targetNodeId: null,
          targetPosition: crowd.target,
          score: driftScore,
          reason:
            defenseMechanism.active === "withdrawal"
              ? `Withdrawal defense: pulling away from ${crowd.crowdCount} nearby ${
                  crowd.crowdCount === 1 ? "peer" : "peers"
                } to self-protect.`
              : `Avoidant crowding (${crowd.crowdCount} nearby ${
                  crowd.crowdCount === 1 ? "peer" : "peers"
                }) — stress climbing, drifting away for space.`,
          foresight: projectFor("social_drift", crowd.target, null),
        },
      });
    }
  }

  // 2. Chaotic: drawn toward high-stress peers (blocked during withdrawal defense)
  if (
    upbringing === "chaotic" &&
    defenseMechanism.active !== "withdrawal" &&
    peers.length > 0 &&
    !flowActive
  ) {
    let bestPeer: PeerSnapshot | null = null;
    let bestPeerScore = 0;

    for (const peer of peers) {
      if (peer.stress < CHAOTIC_STRESS_PEER_THRESHOLD) continue;
      const d = distance(entityPos, peer.position);
      if (d > 380 || d < 32) continue;
      const hab = habituation[peer.id] ?? 0;
      const rel = relationships[peer.id];
      const trustBrake = rel && rel.trust < -0.35 ? 0.72 : 1.0;
      const boundaryBrake = 1 - heuristicMods.peerStressBoundary * 0.48;
      const proximity = clamp(1 - d / 380, 0.2, 1);
      const peerPull = clamp(
        ((peer.stress - 32) * 0.92 + drives.stress * 0.25) *
          proximity *
          (1 - hab * 0.35) *
          trustBrake *
          boundaryBrake *
          tuning.impulsivity,
        0,
        92
      );
      if (peerPull > bestPeerScore) {
        bestPeerScore = peerPull;
        bestPeer = peer;
      }
    }

    if (bestPeer && bestPeerScore >= 32) {
      const peerTrust = relationships[bestPeer.id]?.trust ?? 0;
      candidates.push({
        cue: noCue,
        allureActive: true,
        allureStrength: clamp(bestPeerScore / 100, 0, 1),
        decision: {
          action: "social_seek",
          targetNodeId: null,
          targetPeerId: bestPeer.id,
          targetPosition: bestPeer.position,
          score: bestPeerScore,
          reason: `Chaotic contagion: drawn toward high-stress peer ${bestPeer.name} (${Math.round(
            bestPeer.stress
          )}% stress).`,
          foresight: projectFor("social_seek", bestPeer.position, null, peerTrust),
        },
      });
    }
  }

  // Candidate D: Avoidant trap recoil & comfort detachment
  if (upbringing === "avoidant") {
    const escape = computeTrapEscapeTarget(
      entityPos,
      knownTraps,
      worldWidth,
      worldHeight
    );
    if (
      escape.activeTrap &&
      escape.nearestDist < escape.activeTrap.influenceRadius * 1.25
    ) {
      candidates.push({
        cue: noCue,
        allureActive: false,
        allureStrength: 0,
        decision: {
          action: "avoid_trap",
          targetNodeId: escape.activeTrap.id,
          targetPosition: escape.target,
          score: clamp((62 + drives.stress * 0.35) * tuning.impulsivity, 0, 100),
          reason: `Avoidant recoil: pulling sharply away from painful trap ${escape.activeTrap.label}.`,
          foresight: projectFor("avoid_trap", escape.target, escape.activeTrap),
        },
      });
    }
  }

  if (candidates.length > 0) {
    candidates.sort((a, b) => b.decision.score - a.decision.score);
    if (candidates.length === 1) {
      return candidates[0];
    }
    const prevMatch =
      !allowStochasticResample && previousImpulseAction
        ? candidates.find(
            (c) =>
              c.decision.action === previousImpulseAction &&
              c.decision.targetNodeId === (previousImpulseTargetId ?? null)
          )
        : undefined;
    if (
      prevMatch &&
      candidates[0].decision.score - prevMatch.decision.score < 18
    ) {
      return prevMatch;
    }
    const scored = candidates.map((c) => ({
      item: c,
      score: c.decision.score,
    }));
    return sampleSoftmaxChoice(scored, Math.max(4.5, decisionTemperature * 0.85), random)
      .item;
  }

  // Fallback agitation
  if (neuro.cravingLevel > 44 || drives.boredom > 60) {
    return {
      cue: noCue,
      allureActive: false,
      allureStrength: 0,
      decision: {
        action: "wander",
        targetNodeId: null,
        targetPosition: wanderTarget,
        score: clamp(
          Math.max(neuro.cravingLevel * 0.78, drives.boredom * 0.72) *
            tuning.impulsivity *
            flowCalmFactor,
          0,
          92
        ),
        reason: neuro.withdrawalActive
          ? "Withdrawal restlessness — no alluring node available."
          : "Boredom agitation — roaming for stimulation.",
        foresight: projectFor("wander", wanderTarget, null),
      },
    };
  }

  return {
    cue: noCue,
    allureActive: false,
    allureStrength: 0,
    decision: {
      action: "wander",
      targetNodeId: null,
      targetPosition: wanderTarget,
      score: clamp(14 * tuning.impulsivity * flowCalmFactor, 6, 36),
      reason: flowActive
        ? "Flow State absorbing attention — emotional impulses quiet."
        : "Emotional drive quiet.",
      foresight: projectFor("wander", wanderTarget, null),
    },
  };
}

export interface ArbitrateInput {
  entityPos: Vec2;
  drives: Drives;
  nodes: WorldNode[];
  nodeMemory: Record<string, NodeMemoryEntry>;
  skills: SkillSet;
  affinities: SkillSet;
  habituation: Record<string, number>;
  peers: PeerSnapshot[];
  upbringing: UpbringingArchetype;
  entityComfortBias: number;
  wanderTarget: Vec2;
  worldWidth: number;
  worldHeight: number;
  timeSinceLastReward: number;
  previousActiveMind: ActiveMind;
  previousRationalAction: MindAction;
  previousTargetNodeId: string | null;
  tuning: TuningParams;
  regret?: number;
  selfAwareness?: number;
  emotionalInertia?: number;
  emotionalMemory?: EmotionalMemory[];
  delayedEffects?: DelayedTriggerEffect[];
  currentTime?: number;
  hesitating?: boolean;
  hesitationOnCooldown?: boolean;
  overrideCount?: number;
  stressSensitivity?: number;
  relationships?: Record<string, RelationshipMemory>;
  coreBeliefs?: CoreSelfBelief[];
  learnedHeuristics?: LearnedHeuristic[];
  vicariousObservations?: VicariousObservation[];
  socialState?: SocialState;
  previousDefense?: DefenseMechanismState;
  currentEmotion?: PrimaryEmotion;
  allostaticLoad?: number;
  allostaticBurnout?: boolean;
  predictionError?: number;
  surpriseActive?: boolean;
  consolidating?: boolean;
  neuralReadout?: NeuralIntentReadout;
  dt?: number;
  /** Developmental awakening stage */
  lifeStage?: LifeStage;
  /** Elapsed time (s) in the current developmental stage */
  stageAge?: number;
  /** Gradual agency unlock factor [0..1] */
  agencyLevel?: number;
  /** True while pausing during tentative exploration */
  isTentativePaused?: boolean;
  /** Distant unknown node currently intersecting gaze during 'orienting' */
  scannedUnknownNode?: WorldNode | null;
  /** Earned familiarity map per node ID and spatial sector */
  familiarityMap?: FamiliarityMap;
  /** Average environmental familiarity [0..1] */
  averageFamiliarity?: number;
  /** Current gaze/heading angle (radians) */
  entityHeading?: number;
  /** PRNG for temperature-weighted probabilistic action sampling */
  random?: () => number;
  /** True on stochastic decision epochs to re-sample softmax action distribution */
  allowStochasticResample?: boolean;
  /** Previously evaluated impulse action for smooth continuity between resample ticks */
  previousImpulseAction?: MindAction;
  /** Previously evaluated impulse target node ID */
  previousImpulseTargetId?: string | null;
}

/**
 * Arbitrates between the Rational Mind (2-step 3s foresight, hindsight, somatic memory, relational trust, Flow)
 * and Emotional Impulse Mind (upbringing conditioning, defense mechanisms, cheap dopamine relapse, social impulses).
 * Supports developmental awakening stages, earned familiarity gating, and temperature-weighted stochastic choice.
 */
export function arbitrateMinds(input: ArbitrateInput): ArbitrationResult {
  const {
    entityPos,
    drives,
    nodes,
    nodeMemory,
    skills,
    affinities,
    habituation,
    peers,
    upbringing,
    entityComfortBias,
    wanderTarget,
    worldWidth,
    worldHeight,
    timeSinceLastReward,
    previousActiveMind,
    previousRationalAction,
    previousTargetNodeId,
    tuning,
    regret = 0,
    selfAwareness = UPBRINGING_PROFILES[upbringing].baselineSelfAwareness,
    emotionalInertia = 0,
    emotionalMemory = [],
    delayedEffects = [],
    currentTime,
    hesitating = false,
    hesitationOnCooldown = false,
    overrideCount = 0,
    stressSensitivity = UPBRINGING_PROFILES[upbringing].stressSensitivity,
    relationships = {},
    coreBeliefs = [],
    learnedHeuristics = [],
    vicariousObservations = [],
    socialState,
    previousDefense,
    currentEmotion = "happy",
    allostaticLoad = 0,
    allostaticBurnout = false,
    predictionError = 0,
    surpriseActive = false,
    consolidating = false,
    neuralReadout,
    dt = 0,
    lifeStage = "autonomous",
    stageAge = 0,
    agencyLevel = 1,
    isTentativePaused = false,
    scannedUnknownNode = null,
    familiarityMap,
    averageFamiliarity = 1,
    entityHeading = 0,
    random = Math.random,
    allowStochasticResample = false,
    previousImpulseAction,
    previousImpulseTargetId = null,
  } = input;

  const moodPerceptionBias = computeMoodPerceptionBias(currentEmotion);
  const allostaticWillpowerCap = computeAllostaticWillpowerCap(allostaticLoad);
  const autopilotInterrupted =
    surpriseActive && predictionError >= HIGH_SURPRISE_THRESHOLD;

  const heuristicMods = computeHeuristicModifiers(
    learnedHeuristics,
    drives,
    vicariousObservations
  );

  // Recognized nodes unlock functional neurochemical cues (e.g. Cheap DA cue salience)
  const recognizedNodes = familiarityMap
    ? nodes.filter(
        (n) => getNodeFamiliarity(familiarityMap, n.id) >= FAMILIARITY_RECOGNITION_THRESHOLD
      )
    : nodes;

  const neuro = evaluateNeuroState(
    drives,
    entityPos,
    recognizedNodes,
    timeSinceLastReward,
    upbringing,
    tuning,
    allostaticLoad
  );

  const somaticSample = sampleSomaticField(
    entityPos,
    emotionalMemory,
    currentTime
  );

  // Developmental stillness stages: 'awakening' (interoception) & 'orienting' (stationary gaze scan)
  if (lifeStage === "awakening" || lifeStage === "orienting") {
    const isAwakening = lifeStage === "awakening";
    const stillAction: MindAction = isAwakening
      ? "sense_self"
      : "scan_surroundings";
    const stillForesight = simulateActionForesight({
      action: stillAction,
      entityPos,
      targetPosition: null,
      targetNode: null,
      drives,
      nodeMemory,
      skills,
      emotionalMemory,
      stressSensitivity,
      dopamineEfficiency: neuro.dopamineEfficiency,
      delayedEffects,
      currentTime,
      coreBeliefs,
      learnedHeuristics,
      vicariousObservations,
      targetFamiliarity: 0,
    });

    const rationalStill: MindDecision = {
      action: stillAction,
      targetNodeId: !isAwakening ? (scannedUnknownNode?.id ?? null) : null,
      targetPosition: null,
      score: isAwakening ? 52 : 48,
      reason: isAwakening
        ? "Interoception active — registering energy, stress, and baseline internal pulse."
        : scannedUnknownNode
          ? "Scanning distant unknown stimulus in stillness without approaching."
          : "Rotating perception angle slowly to scan unfamiliar surroundings.",
      foresight: stillForesight,
    };

    const impulseStill: MindDecision = {
      action: stillAction,
      targetNodeId: null,
      targetPosition: null,
      score: isAwakening ? 10 : 14,
      reason: isAwakening
        ? "External surroundings unparsed — impulses dormant during awakening."
        : "Surroundings unfamiliar — holding still while orienting gaze.",
      foresight: stillForesight,
    };

    const idleDefense = createIdleDefenseState();
    const thought = buildActiveThought({
      cognitiveState: "rational",
      rational: rationalStill,
      impulse: impulseStill,
      rationalization: null,
      scoreGap: rationalStill.score - impulseStill.score,
      impulseCrashRisk: stillForesight.crashRisk,
      patternTensionActive: false,
      tensionNodeLabel: null,
      somaticSample,
      flowActive: false,
      flowDomain: null,
      defenseMechanism: idleDefense,
      lifeStage,
      isTentativePaused: false,
      scannedUnknownNode,
    });

    return {
      rational: rationalStill,
      impulse: impulseStill,
      activeMind: "rational",
      chosen: rationalStill,
      isOverride: false,
      upbringing,
      overrideMargin: impulseStill.score - neuro.effectiveWillpower,
      effectiveWillpower: neuro.effectiveWillpower,
      cravingLevel: neuro.cravingLevel,
      withdrawalActive: neuro.withdrawalActive,
      withdrawalRate: neuro.withdrawalRate,
      dopamineEfficiency: neuro.dopamineEfficiency,
      cueTemptationActive: false,
      cueMultiplier: 1,
      allurePullActive: false,
      allureStrength: 0,
      patternTensionActive: false,
      tensionNodeLabel: null,
      restUtility: 0,
      flowActive: false,
      flowDomain: null,
      frustrationActive: false,
      impulseForesight: stillForesight,
      crashRisk: stillForesight.crashRisk,
      impulseCrashRisk: stillForesight.crashRisk,
      scoreGap: rationalStill.score - impulseStill.score,
      cognitiveState: "rational",
      movementSpeedMultiplier: 0,
      hesitating: false,
      dissonanceActive: false,
      shouldScheduleRegret: false,
      rationalization: null,
      thought,
      defenseMechanism: idleDefense,
      somaticSample,
      somaticValence: somaticSample.valence,
      somaticUnease: somaticSample.unease,
      somaticWarmth: somaticSample.warmth,
      appliedHeuristicLesson: null,
      moodPerceptionBias,
      allostaticWillpowerCap,
      autopilotInterrupted: false,
      neuralReadout,
      lifeStage,
      decisionTemperature: 1.0,
    };
  }

  const defenseMechanism = evaluateDefenseMechanism({
    upbringing,
    drives,
    regret,
    skills,
    somaticSample,
    socialState,
    previousDefense,
    dt,
  });

  const decisionTemperature = computeDecisionTemperature({
    lifeStage,
    drives,
    selfAwareness,
    flowActive: false,
    averageFamiliarity,
  });

  const {
    decision: rawRational,
    restUtility,
    flowActive,
    flowDomain,
    frustrationActive,
  } = evaluateRationalMind(
    entityPos,
    drives,
    nodes,
    nodeMemory,
    skills,
    affinities,
    habituation,
    upbringing,
    entityComfortBias,
    wanderTarget,
    worldWidth,
    worldHeight,
    previousRationalAction,
    previousTargetNodeId,
    tuning,
    emotionalMemory,
    selfAwareness,
    stressSensitivity,
    neuro.dopamineEfficiency,
    delayedEffects,
    currentTime,
    peers,
    relationships,
    coreBeliefs,
    defenseMechanism,
    regret,
    learnedHeuristics,
    vicariousObservations,
    moodPerceptionBias,
    allostaticLoad,
    allostaticBurnout,
    autopilotInterrupted,
    neuralReadout,
    familiarityMap,
    lifeStage,
    stageAge,
    entityHeading,
    random,
    allowStochasticResample,
    decisionTemperature
  );

  const {
    decision: impulse,
    cue,
    allureActive,
    allureStrength,
  } = evaluateImpulseMind(
    entityPos,
    drives,
    nodes,
    nodeMemory,
    habituation,
    peers,
    neuro,
    upbringing,
    frustrationActive,
    flowActive,
    wanderTarget,
    worldWidth,
    worldHeight,
    tuning,
    skills,
    emotionalMemory,
    regret,
    selfAwareness,
    emotionalInertia,
    stressSensitivity,
    delayedEffects,
    currentTime,
    coreBeliefs,
    defenseMechanism,
    relationships,
    learnedHeuristics,
    vicariousObservations,
    moodPerceptionBias,
    allostaticBurnout,
    neuralReadout,
    familiarityMap,
    random,
    allowStochasticResample,
    previousImpulseAction,
    previousImpulseTargetId,
    decisionTemperature
  );

  const isChaoticImpulse =
    impulse.action === "seek_chaotic" || impulse.action === "engage_chaotic";
  const impulseTargetMemory = impulse.targetNodeId
    ? nodeMemory[impulse.targetNodeId]
    : undefined;
  const patternTensionActive = Boolean(
    isChaoticImpulse && impulseTargetMemory?.flaggedAsTrap
  );
  const tensionNodeLabel = patternTensionActive
    ? impulseTargetMemory?.label ?? null
    : null;

  let rational = rawRational;
  if (
    patternTensionActive &&
    tensionNodeLabel &&
    rawRational.action !== "avoid_trap" &&
    !rawRational.reason.includes("Learned pattern")
  ) {
    rational = {
      ...rawRational,
      reason: `Learned pattern: high stress cost at ${tensionNodeLabel} — redirecting to ${formatActionLabel(
        rawRational.action
      )}.`,
    };
  }

  const mindsConflict =
    impulse.action !== rational.action ||
    impulse.targetNodeId !== rational.targetNodeId;

  // High predictive-coding surprise immediately interrupts autopilot hysteresis
  const hysteresis = autopilotInterrupted
    ? 6.0
    : previousActiveMind === "impulse"
      ? -4.5
      : 4.5;
  const survivalFloorBoost =
    (drives.energy < 22 ? (22 - drives.energy) * 1.85 : 0) +
    (allostaticBurnout &&
    (rational.action === "rest" || rational.action === "seek_recharge")
      ? 26
      : 0);
  // Flow State reinforces executive focus so entities stay in flow rather than relapsing
  const flowFocusBoost = flowActive ? 14 : 0;
  // Self-awareness & emotional inertia gently modulate executive control threshold
  const awarenessControlBonus = (selfAwareness - 40) * 0.14;
  const inertiaControlShift = emotionalInertia * 6.5;
  const regretCautionBonus =
    defenseMechanism.active !== "denial" &&
    regret > 30 &&
    (patternTensionActive ||
      impulse.foresight.crashRisk > HIGH_CRASH_RISK_THRESHOLD)
      ? (regret - 30) * 0.1
      : 0;

  // Rebellion defense intentionally lowers executive restraint so strict entities assert autonomy
  const defenseWillpowerShift =
    defenseMechanism.active === "rebellion"
      ? -14 * defenseMechanism.intensity
      : defenseMechanism.active === "denial"
        ? -7 * defenseMechanism.intensity
        : defenseMechanism.active === "hyperfixation"
          ? 8 * defenseMechanism.intensity
          : 0;

  // Learned Heuristics: directly bolster executive willpower against the exact past mistake Impulse is attempting
  const isRewardImpulse =
    impulse.action === "seek_reward" || impulse.action === "consume_reward";
  const isSocialImpulse =
    impulse.action === "social_drift" || impulse.action === "social_seek";

  let heuristicControlBonus = 0;
  let appliedHeuristicLesson: string | null = null;
  const denialHeuristicScale =
    defenseMechanism.active === "denial" ? 0.65 : 1.0;

  if (isChaoticImpulse && heuristicMods.trapRecognition > 0) {
    heuristicControlBonus += 18 * heuristicMods.trapRecognition * denialHeuristicScale;
    appliedHeuristicLesson = HEURISTIC_TEMPLATES.masked_trap_recognition.lesson;
  } else if (
    isRewardImpulse &&
    drives.energy < 40 &&
    heuristicMods.activeLowEnergyResist > 0
  ) {
    heuristicControlBonus +=
      20 * heuristicMods.activeLowEnergyResist * denialHeuristicScale;
    appliedHeuristicLesson = HEURISTIC_TEMPLATES.resist_dopamine_low_energy.lesson;
  } else if (
    isRewardImpulse &&
    (neuro.withdrawalActive || drives.tolerance >= 20) &&
    heuristicMods.flowStabilizesWithdrawal > 0 &&
    (rational.action === "seek_domain" || rational.action === "practice_domain")
  ) {
    heuristicControlBonus +=
      16 * heuristicMods.flowStabilizesWithdrawal * denialHeuristicScale;
    appliedHeuristicLesson = HEURISTIC_TEMPLATES.flow_stabilizes_withdrawal.lesson;
  } else if (
    isRewardImpulse &&
    (neuro.withdrawalActive || drives.tolerance >= 20) &&
    heuristicMods.resistWithdrawal > 0
  ) {
    heuristicControlBonus += 16 * heuristicMods.resistWithdrawal * denialHeuristicScale;
    appliedHeuristicLesson = HEURISTIC_TEMPLATES.resist_dopamine_withdrawal.lesson;
  } else if (
    isRewardImpulse &&
    frustrationActive &&
    heuristicMods.resistFrustrationRelapse > 0
  ) {
    heuristicControlBonus +=
      15 * heuristicMods.resistFrustrationRelapse * denialHeuristicScale;
    appliedHeuristicLesson = HEURISTIC_TEMPLATES.resist_frustration_relapse.lesson;
  } else if (
    impulse.action === "social_seek" &&
    heuristicMods.peerStressBoundary > 0
  ) {
    heuristicControlBonus += 15 * heuristicMods.peerStressBoundary * denialHeuristicScale;
    appliedHeuristicLesson = HEURISTIC_TEMPLATES.peer_stress_boundary.lesson;
  }

  if (impulse.targetPosition && vicariousObservations.length > 0) {
    const vicImpulse = sampleVicariousCaution(
      impulse.targetPosition,
      vicariousObservations,
      heuristicMods.observedHazardCaution
    );
    if (vicImpulse.caution > 0.2) {
      heuristicControlBonus +=
        12 * vicImpulse.caution * (1 + heuristicMods.observedHazardCaution * 0.4);
      if (!appliedHeuristicLesson && heuristicMods.observedHazardCaution > 0) {
        appliedHeuristicLesson = HEURISTIC_TEMPLATES.caution_observed_hazard.lesson;
      }
    }
  }

  const neuralInhibitionBonus = neuralReadout?.inhibitionStrength ?? 0;

  const effectiveWillpower = clamp(
    neuro.effectiveWillpower +
      awarenessControlBonus +
      inertiaControlShift +
      regretCautionBonus +
      defenseWillpowerShift +
      heuristicControlBonus +
      neuralInhibitionBonus,
    5,
    Math.min(98, allostaticWillpowerCap)
  );

  // Developmental agency gating: impulse overrides unlock gradually as familiarity & autonomy grow
  const tentativeCautionMargin =
    lifeStage === "tentative" ? 14 * (1 - agencyLevel) : 0;
  const controlThreshold = clamp(
    effectiveWillpower +
      hysteresis +
      survivalFloorBoost +
      flowFocusBoost +
      tentativeCautionMargin,
    8,
    Math.min(98, allostaticWillpowerCap + survivalFloorBoost + 10)
  );
  const overrideMargin = impulse.score - controlThreshold;

  const isStrongImpulse =
    ((isRewardImpulse || isChaoticImpulse || isSocialImpulse) &&
      impulse.score >= 28) ||
    impulse.score >= 52;

  // Temperature-weighted probabilistic arbitration near the Rational-vs-Impulse boundary
  let stochasticOverride = overrideMargin > 0;
  if (
    allowStochasticResample &&
    mindsConflict &&
    isStrongImpulse &&
    Math.abs(overrideMargin) < 12
  ) {
    const gateTemp = Math.max(3.5, decisionTemperature * 0.5);
    const pOverride = 1 / (1 + Math.exp(-overrideMargin / gateTemp));
    stochasticOverride = random() < pOverride;
  }

  const isOverride = mindsConflict && isStrongImpulse && stochasticOverride;
  const activeMind: ActiveMind = isOverride ? "impulse" : "rational";
  const chosen = isOverride ? impulse : rational;

  const scoreGap = Math.abs(rational.score - impulse.score);
  const impulseForesight = impulse.foresight;
  const impulseCrashRisk = impulseForesight.crashRisk;
  const crashRisk = chosen.foresight.crashRisk;

  // High-risk self-deception: Impulse overrides Rationality despite crashRisk > 0.6
  const dissonanceActive =
    isOverride && impulseCrashRisk > HIGH_CRASH_RISK_THRESHOLD;
  const shouldScheduleRegret = dissonanceActive;
  const rationalization = dissonanceActive
    ? generateRationalization({
        impulse,
        rational,
        impulseForesight,
        drives,
        upbringing,
        patternTensionActive,
        frustrationActive,
        variantSeed: overrideCount,
      })
    : null;

  const effectiveFlowActive = !isOverride && flowActive;
  const effectiveFrustrationActive = !isOverride && frustrationActive;

  // Deliberation: set state to 'hesitating' when Rational & Impulse scores are within 12 pts
  const isHesitating =
    hesitating ||
    (!hesitationOnCooldown &&
      mindsConflict &&
      scoreGap <= HESITATION_SCORE_GAP &&
      Math.max(rational.score, impulse.score) >= 22 &&
      !effectiveFlowActive &&
      drives.energy >= 14);

  const cognitiveState: CognitiveState = isHesitating
    ? "hesitating"
    : consolidating && !isOverride
      ? "consolidating"
      : dissonanceActive
        ? "self_deception"
        : isOverride
          ? "impulse_override"
          : effectiveFlowActive
            ? "in_flow"
            : "rational";

  const baseStageSpeedMultiplier =
    lifeStage === "tentative"
      ? isTentativePaused
        ? 0
        : TENTATIVE_SPEED_MULTIPLIER
      : clamp(0.68 + agencyLevel * 0.32, 0.68, 1.0);

  const cognitiveSpeedScale =
    cognitiveState === "hesitating"
      ? HESITATION_SPEED_MULTIPLIER
      : autopilotInterrupted
        ? 0.55
        : 1.0;

  const movementSpeedMultiplier =
    lifeStage === "tentative" && isTentativePaused
      ? 0
      : Math.min(baseStageSpeedMultiplier, baseStageSpeedMultiplier * cognitiveSpeedScale);

  const thought = buildActiveThought({
    cognitiveState,
    rational,
    impulse,
    rationalization,
    scoreGap,
    impulseCrashRisk,
    patternTensionActive,
    tensionNodeLabel,
    somaticSample,
    flowActive: effectiveFlowActive,
    flowDomain: effectiveFlowActive ? flowDomain : null,
    defenseMechanism,
    appliedHeuristicLesson: !isOverride && mindsConflict ? appliedHeuristicLesson : null,
    autopilotInterrupted,
    predictionError,
    allostaticBurnout,
    lifeStage,
    isTentativePaused,
    scannedUnknownNode,
  });

  return {
    rational,
    impulse,
    activeMind,
    chosen,
    isOverride,
    upbringing,
    overrideMargin,
    effectiveWillpower,
    cravingLevel: neuro.cravingLevel,
    withdrawalActive: neuro.withdrawalActive,
    withdrawalRate: neuro.withdrawalRate,
    dopamineEfficiency: neuro.dopamineEfficiency,
    cueTemptationActive: cue.active,
    cueMultiplier: cue.multiplier,
    allurePullActive: allureActive,
    allureStrength,
    patternTensionActive,
    tensionNodeLabel,
    restUtility,
    flowActive: effectiveFlowActive,
    flowDomain: effectiveFlowActive ? flowDomain : null,
    frustrationActive: effectiveFrustrationActive,
    impulseForesight,
    crashRisk,
    impulseCrashRisk,
    scoreGap,
    cognitiveState,
    movementSpeedMultiplier,
    hesitating: isHesitating,
    dissonanceActive,
    shouldScheduleRegret,
    rationalization,
    thought,
    defenseMechanism,
    somaticSample,
    somaticValence: somaticSample.valence,
    somaticUnease: somaticSample.unease,
    somaticWarmth: somaticSample.warmth,
    appliedHeuristicLesson: !isOverride && mindsConflict ? appliedHeuristicLesson : null,
    moodPerceptionBias,
    allostaticWillpowerCap,
    autopilotInterrupted,
    neuralReadout,
    lifeStage,
    decisionTemperature,
  };
}

export function formatActionLabel(
  action: MindAction,
  domain?: PassionDomain | null
): string {
  switch (action) {
    case "sense_self":
      return "Self-Sensing";
    case "scan_surroundings":
      return "Orienting Gaze";
    case "investigate_unknown":
      return "Approach Unknown";
    case "seek_recharge":
      return "Seek Recharge";
    case "rest":
      return "Rest & Recover";
    case "seek_reward":
      return "Chase Cheap DA";
    case "consume_reward":
      return "Binge Cheap DA";
    case "seek_chaotic":
      return "Drawn to Familiar";
    case "engage_chaotic":
      return "Engage Familiar";
    case "seek_domain":
      return domain ? `Explore ${DOMAIN_SPECS[domain].label}` : "Explore Domain";
    case "practice_domain":
      return domain ? `Practice ${DOMAIN_SPECS[domain].label}` : "Practice Craft";
    case "avoid_trap":
      return "Avoid Known Trap";
    case "social_seek":
      return "Drawn to Stress";
    case "social_drift":
      return "Drift From Crowd";
    case "wander":
      return "Explore";
  }
}
