import type {
  ActiveMind,
  ArbitrationResult,
  Drives,
  MindAction,
  MindDecision,
  NodeMemoryEntry,
  NodeType,
  PassionDomain,
  SkillSet,
  TuningParams,
  UpbringingArchetype,
  Vec2,
  WorldNode,
} from "./types";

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
  entityComfortBias = 1.0
): number {
  const energy = clamp(drives.energy, 0, 100);
  const effectiveComfortBias = clamp(
    tuning.comfortBias * entityComfortBias,
    0.2,
    2.4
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
    energy > 75 ? clamp(1 - (energy - 75) / 14, 0.05, 1) : 1;

  const stressNeed =
    drives.stress > 42 ? (drives.stress - 34) * 0.82 * wellRestedDamp : 0;
  const toleranceNeed =
    drives.tolerance > 36 ? (drives.tolerance - 28) * 0.62 * wellRestedDamp : 0;
  const willpowerNeed =
    drives.willpower < 52 && energy < 70 ? (52 - drives.willpower) * 0.45 : 0;

  const baseNeed =
    Math.max(energyRestCurve, stressNeed, toleranceNeed) + willpowerNeed * 0.25;

  const boredomFactor = energy < 35 ? 0.2 : 1.0;
  const boredomPenalty =
    drives.boredom > 38
      ? (drives.boredom - 38) * 0.48 * tuning.boredomSensitivity * boredomFactor
      : 0;
  const curiosityPenalty =
    energy > 50 && drives.curiosity > 55
      ? (drives.curiosity - 55) * 0.28
      : 0;

  const biasedNeed =
    energy > 75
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
  tuning: TuningParams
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

  const comfortComponent =
    node.perceivedComfort *
    profile.chaoticComfortWeight *
    (1 + stressNorm * profile.stressFamiliarityAmplifier);

  const curiosityComponent =
    node.curiosityPull *
    profile.chaoticCuriosityWeight *
    (1 + boredomNorm * 0.55 + (drives.curiosity / 100) * 0.25) *
    novelty *
    (isFlaggedTrap ? 0.45 : 1.0);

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
    memoryFactor =
      upbringing === "chaotic"
        ? clamp(profile.trapMemoryDiscount + stressNorm * 0.18, 0.7, 1.06)
        : profile.trapMemoryDiscount;
  } else if (
    painfulContacts === 1 &&
    (upbringing === "secure" || upbringing === "avoidant")
  ) {
    memoryFactor = 0.76;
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
  tuning: TuningParams = DEFAULT_TUNING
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

  const effectiveWillpower = clamp(
    drives.willpower * energyFactor -
      stressPenalty -
      withdrawalPenalty -
      boredomPenalty +
      10 +
      profile.willpowerStability,
    5,
    95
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
}

function evaluateBestDomainNode(
  entityPos: Vec2,
  drives: Drives,
  nodes: WorldNode[],
  knownTraps: WorldNode[],
  skills: SkillSet,
  affinities: SkillSet,
  habituation: Record<string, number>,
  upbringing: UpbringingArchetype,
  previousRationalAction: MindAction,
  previousTargetNodeId: string | null
): DomainEvaluation | null {
  const profile = UPBRINGING_PROFILES[upbringing];
  let best: DomainEvaluation | null = null;

  for (const node of nodes) {
    if (!isPassionDomain(node.type)) continue;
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

    // Curiosity + affinity spark exploration of Domain Nodes
    const curiosityPull =
      (drives.curiosity * 0.58 + drives.boredom * 0.16) *
      novelty *
      affinity;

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
      // Low-skill frustration zone (< 20): stress & low willpower reduce Rational grit
      const frustrationResistance =
        (drives.stress * 0.26 + Math.max(0, 50 - drives.willpower) * 0.22) /
        profile.frustrationPersistence;
      const gritBonus = upbringing === "strict" ? 10 : 4;
      masteryPull = gritBonus - frustrationResistance;
    }

    // Engagement hysteresis when already practicing this node and not exhausted
    const practiceHysteresis =
      previousRationalAction === "practice_domain" &&
      previousTargetNodeId === node.id &&
      inside &&
      drives.energy > 30
        ? isFlow
          ? 14
          : 7
        : 0;

    // Severe fatigue damps domain practice so Recharge wins
    const energyScale =
      drives.energy < 24
        ? 0.25
        : drives.energy < 38
          ? 0.65
          : 1.0;

    const rawScore =
      (curiosityPull + masteryPull + practiceHysteresis - trapPenalty) *
      distFactor *
      energyScale;

    const score = clamp(rawScore, 0, 92);

    if (!best || score > best.score) {
      best = {
        node,
        domain,
        score,
        inside,
        skill,
        novelty,
        isFlow,
        isFrustration,
        isCorePassion,
      };
    }
  }

  return best;
}

/**
 * Layer 1: Rational Mind
 * Evaluates Hindsight Trap Avoidance, Steep Rest Curve, Curiosity & Domain Mastery
 * (including Flow State & Core Passions), and sustainable exploration.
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
  tuning: TuningParams = DEFAULT_TUNING
): {
  decision: MindDecision;
  restUtility: number;
  flowActive: boolean;
  flowDomain: PassionDomain | null;
  frustrationActive: boolean;
} {
  const knownTraps = nodes.filter(
    (n) => nodeMemory[n.id]?.flaggedAsTrap === true
  );
  const escape = computeTrapEscapeTarget(
    entityPos,
    knownTraps,
    worldWidth,
    worldHeight
  );

  // 1. Learned Trap Avoidance
  const inKnownTrapZone =
    escape.activeTrap !== null &&
    escape.nearestDist < escape.activeTrap.influenceRadius * 1.12;

  const trapEscapeScore = inKnownTrapZone
    ? clamp(64 + drives.stress * 0.36, 0, 100)
    : 0;

  // 2. Steep Comfort/Rest utility
  const restUtility = computeRestUtility(drives, tuning, entityComfortBias);
  const bestRecharge = findBestNode(
    entityPos,
    nodes,
    "recharge",
    knownTraps,
    0.95
  );
  let rechargeDecision: MindDecision | null = null;

  if (bestRecharge) {
    const distToRecharge = distance(entityPos, bestRecharge.position);
    const insideRecharge = distToRecharge <= bestRecharge.radius + 10;

    const restHysteresis =
      previousRationalAction === "rest" && insideRecharge && drives.energy < 70
        ? 8
        : 0;

    const effectiveRestScore = clamp(restUtility + restHysteresis, 0, 98);

    if (effectiveRestScore >= 18) {
      let reason: string;
      if (drives.energy < 35) {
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
        action: insideRecharge ? "rest" : "seek_recharge",
        targetNodeId: bestRecharge.id,
        targetPosition: bestRecharge.position,
        score: effectiveRestScore,
        reason,
      };
    }
  }

  // 3. Curiosity, Domain Practice, Flow State & Emergent Passion
  const bestDomain = evaluateBestDomainNode(
    entityPos,
    drives,
    nodes,
    knownTraps,
    skills,
    affinities,
    habituation,
    upbringing,
    previousRationalAction,
    previousTargetNodeId
  );

  let domainDecision: MindDecision | null = null;
  if (bestDomain && bestDomain.score >= 22) {
    const spec = DOMAIN_SPECS[bestDomain.domain];
    let reason: string;
    if (bestDomain.inside && bestDomain.isCorePassion) {
      reason = `Core Passion (${spec.label} ${Math.round(bestDomain.skill)}%) — deep ${spec.flowLabel} with clean dopamine.`;
    } else if (bestDomain.inside && bestDomain.isFlow) {
      reason = `${spec.flowLabel} at ${bestDomain.node.label} (skill ${Math.round(bestDomain.skill)}%) — clean dopamine, lowering stress.`;
    } else if (bestDomain.inside && bestDomain.isFrustration) {
      reason = `Practicing ${spec.label} (${Math.round(bestDomain.skill)}% < 20%) — early frustration testing willpower.`;
    } else if (bestDomain.inside) {
      reason = `Building ${spec.label} mastery (${Math.round(bestDomain.skill)}%) toward Flow State (35%).`;
    } else if (bestDomain.isCorePassion) {
      reason = `Drawn to Core Passion: ${spec.label} (${Math.round(bestDomain.skill)}%) at ${bestDomain.node.label}.`;
    } else if (bestDomain.isFlow) {
      reason = `Seeking ${spec.flowLabel} at ${bestDomain.node.label} (skill ${Math.round(bestDomain.skill)}%).`;
    } else {
      reason = `Curiosity (${Math.round(drives.curiosity)}%) exploring ${bestDomain.node.label} (${Math.round(bestDomain.novelty * 100)}% novel).`;
    }

    domainDecision = {
      action: bestDomain.inside ? "practice_domain" : "seek_domain",
      targetNodeId: bestDomain.node.id,
      targetPosition: bestDomain.node.position,
      targetDomain: bestDomain.domain,
      score: bestDomain.score,
      reason,
    };
  }

  // 4. Controlled, sustainable reward only when no domain is preferred & tolerance is low
  const bestReward = findBestNode(
    entityPos,
    nodes,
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
    const rewardScore = clamp(
      28 + (drives.boredom - 55) * 0.35,
      28,
      44
    );
    healthyRewardDecision = {
      action: insideReward ? "consume_reward" : "seek_reward",
      targetNodeId: bestReward.id,
      targetPosition: bestReward.position,
      score: rewardScore,
      reason: `Well-rested & bored (${Math.round(drives.boredom)}%); controlled stimulation at ${bestReward.label}.`,
    };
  }

  // Pick highest-priority Rational decision
  let chosenRational: MindDecision;

  if (
    inKnownTrapZone &&
    escape.activeTrap &&
    trapEscapeScore >= (rechargeDecision?.score ?? 0) &&
    trapEscapeScore >= (domainDecision?.score ?? 0)
  ) {
    const mem = nodeMemory[escape.activeTrap.id];
    const hits = mem?.painfulContacts ?? 2;
    chosenRational = {
      action: "avoid_trap",
      targetNodeId: escape.activeTrap.id,
      targetPosition: escape.target,
      score: trapEscapeScore,
      reason: `Learned pattern: high stress cost at ${escape.activeTrap.label} (${hits} painful contacts). Moving away.`,
    };
  } else if (
    domainDecision &&
    domainDecision.score >= (rechargeDecision?.score ?? 0) &&
    domainDecision.score >= (healthyRewardDecision?.score ?? 0)
  ) {
    chosenRational = domainDecision;
  } else if (
    rechargeDecision &&
    rechargeDecision.score >= (healthyRewardDecision?.score ?? 0)
  ) {
    chosenRational = rechargeDecision;
  } else if (healthyRewardDecision) {
    chosenRational = healthyRewardDecision;
  } else if (drives.energy < 38) {
    chosenRational = {
      action: "wander",
      targetNodeId: null,
      targetPosition: wanderTarget,
      score: 48,
      reason: `Energy low (${Math.round(drives.energy)}%), no Recharge Node. Conserving pace.`,
    };
  } else if (drives.curiosity > 55 || drives.energy > 75 || drives.boredom > 45) {
    const exploreScore = clamp(
      26 + Math.max(drives.curiosity - 40, drives.boredom - 30) * 0.44,
      26,
      58
    );
    chosenRational = {
      action: "wander",
      targetNodeId: null,
      targetPosition: wanderTarget,
      score: exploreScore,
      reason:
        drives.curiosity > 55
          ? `Curiosity rising (${Math.round(drives.curiosity)}%). Seeking novel nodes or peers.`
          : drives.energy > 75
            ? `Well-rested (${Math.round(drives.energy)}% energy). Restless — leaving comfort zone.`
            : `Boredom rising (${Math.round(drives.boredom)}%). Roaming for stimulation.`,
    };
  } else {
    chosenRational = {
      action: "wander",
      targetNodeId: null,
      targetPosition: wanderTarget,
      score: 24,
      reason: "Homeostasis stable. Exploring calmly.",
    };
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
 * Shaped by Formative Upbringing:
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
  tuning: TuningParams = DEFAULT_TUNING
): {
  decision: MindDecision;
  cue: CueTemptation;
  allureActive: boolean;
  allureStrength: number;
} {
  const profile = UPBRINGING_PROFILES[upbringing];
  const knownTraps = nodes.filter(
    (n) => nodeMemory[n.id]?.flaggedAsTrap === true
  );
  const chaoticNodes = nodes.filter((n) => n.type === "chaotic");

  // Flow State naturally calms impulsive cravings (clean dopamine + absorption)
  const flowCalmFactor = flowActive ? 0.56 : 1.0;

  const candidates: Array<{
    decision: MindDecision;
    cue: CueTemptation;
    allureActive: boolean;
    allureStrength: number;
  }> = [];

  const noCue: CueTemptation = { active: false, multiplier: 1, proximity: 0 };

  // Candidate A: Familiar / Chaotic Node Allure
  let bestChaotic: ChaoticAllureEvaluation | null = null;
  for (const node of chaoticNodes) {
    const evalResult = evaluateChaoticAllure(
      entityPos,
      node,
      drives,
      upbringing,
      nodeMemory,
      habituation,
      tuning
    );
    if (!bestChaotic || evalResult.urgeScore > bestChaotic.urgeScore) {
      bestChaotic = evalResult;
    }
  }

  if (bestChaotic && bestChaotic.urgeScore * flowCalmFactor >= 16) {
    const { node, allureStrength, isFlaggedTrap, insideNode } = bestChaotic;
    const urgeScore = clamp(bestChaotic.urgeScore * flowCalmFactor, 0, 100);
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

    candidates.push({
      cue: noCue,
      allureActive: urgeScore >= 24,
      allureStrength,
      decision: {
        action: insideNode ? "engage_chaotic" : "seek_chaotic",
        targetNodeId: node.id,
        targetPosition: node.position,
        score: urgeScore,
        reason,
      },
    });
  }

  // Candidate B: Cheap Dopamine Reward Craving (heightened by low-skill frustration!)
  const trapAvoidance =
    upbringing === "secure" ? 0.55 : upbringing === "avoidant" ? 0.5 : 0.12;
  const bestReward = findBestNode(
    entityPos,
    nodes,
    "reward",
    knownTraps,
    trapAvoidance
  );

  if (bestReward) {
    const d = distance(entityPos, bestReward.position);
    const insideReward = d <= bestReward.radius + 10;
    const cue = computeCueTemptation(entityPos, bestReward, upbringing);

    const acuteStressBoost = drives.stress > 42 ? (drives.stress - 42) * 0.32 : 0;
    const boredomBoost =
      drives.boredom > 32
        ? (drives.boredom - 32) * 0.36 * tuning.boredomSensitivity
        : 0;
    // Frustration while learning a low-skill (<20) domain tempts quitting for Cheap Dopamine!
    const frustrationEscapeBoost = frustrationActive
      ? (18 + drives.stress * 0.25) / profile.frustrationPersistence
      : 0;

    const rawBase = Math.max(
      12,
      (neuro.cravingLevel +
        acuteStressBoost +
        boredomBoost +
        frustrationEscapeBoost) *
        profile.rewardCravingScale
    );
    const rewardCooldownFactor = bestReward.cooldown > 0 ? 0.62 : 1.0;
    const rewardExhaustionDamp = drives.energy < 22 ? 0.58 : 1.0;
    const urgeScore = clamp(
      rawBase *
        tuning.impulsivity *
        cue.multiplier *
        rewardCooldownFactor *
        rewardExhaustionDamp *
        flowCalmFactor,
      8,
      100
    );

    let reason: string;
    if (frustrationActive && urgeScore >= 40) {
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

    candidates.push({
      cue,
      allureActive: false,
      allureStrength: 0,
      decision: {
        action: insideReward ? "consume_reward" : "seek_reward",
        targetNodeId: bestReward.id,
        targetPosition: bestReward.position,
        score: urgeScore,
        reason,
      },
    });
  }

  // Candidate C: Social Upbringing Impulses
  // 1. Avoidant: gains stress when crowded and drifts away from nearby peers
  if (upbringing === "avoidant" && peers.length > 0) {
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
      const driftScore = clamp(
        (42 + crowd.crowdCount * 16 + proximityUrgency * 22 + drives.stress * 0.28) *
          tuning.impulsivity,
        30,
        94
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
          reason: `Avoidant crowding (${crowd.crowdCount} nearby ${
            crowd.crowdCount === 1 ? "peer" : "peers"
          }) — stress climbing, drifting away for space.`,
        },
      });
    }
  }

  // 2. Chaotic: drawn toward high-stress peers
  if (upbringing === "chaotic" && peers.length > 0 && !flowActive) {
    let bestPeer: PeerSnapshot | null = null;
    let bestPeerScore = 0;

    for (const peer of peers) {
      if (peer.stress < CHAOTIC_STRESS_PEER_THRESHOLD) continue;
      const d = distance(entityPos, peer.position);
      if (d > 380 || d < 32) continue;
      const hab = habituation[peer.id] ?? 0;
      const proximity = clamp(1 - d / 380, 0.2, 1);
      const peerPull = clamp(
        ((peer.stress - 32) * 0.92 + drives.stress * 0.25) *
          proximity *
          (1 - hab * 0.35) *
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
        },
      });
    }
  }

  if (candidates.length > 0) {
    candidates.sort((a, b) => b.decision.score - a.decision.score);
    return candidates[0];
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
}

/**
 * Arbitrates between the Rational Mind (hindsight, curiosity, mastery, Flow) and
 * Emotional Impulse Mind (upbringing conditioning, cheap dopamine relapse, social impulses).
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
  } = input;

  const neuro = evaluateNeuroState(
    drives,
    entityPos,
    nodes,
    timeSinceLastReward,
    upbringing,
    tuning
  );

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
    tuning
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
    tuning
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

  const hysteresis = previousActiveMind === "impulse" ? -4.5 : 4.5;
  const survivalFloorBoost =
    drives.energy < 22 ? (22 - drives.energy) * 1.85 : 0;
  // Flow State reinforces executive focus so entities stay in flow rather than relapsing
  const flowFocusBoost = flowActive ? 14 : 0;
  const controlThreshold = clamp(
    neuro.effectiveWillpower + hysteresis + survivalFloorBoost + flowFocusBoost,
    8,
    96
  );
  const overrideMargin = impulse.score - controlThreshold;

  const isRewardImpulse =
    impulse.action === "seek_reward" || impulse.action === "consume_reward";
  const isSocialImpulse =
    impulse.action === "social_drift" || impulse.action === "social_seek";
  const isStrongImpulse =
    ((isRewardImpulse || isChaoticImpulse || isSocialImpulse) &&
      impulse.score >= 28) ||
    impulse.score >= 52;

  const isOverride = mindsConflict && isStrongImpulse && overrideMargin > 0;
  const activeMind: ActiveMind = isOverride ? "impulse" : "rational";
  const chosen = isOverride ? impulse : rational;

  const effectiveFlowActive = !isOverride && flowActive;
  const effectiveFrustrationActive = !isOverride && frustrationActive;

  return {
    rational,
    impulse,
    activeMind,
    chosen,
    isOverride,
    upbringing,
    overrideMargin,
    effectiveWillpower: neuro.effectiveWillpower,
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
  };
}

export function formatActionLabel(
  action: MindAction,
  domain?: PassionDomain | null
): string {
  switch (action) {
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
