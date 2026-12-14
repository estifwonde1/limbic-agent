import type {
  ActiveMind,
  ArbitrationResult,
  Drives,
  ImprintProfile,
  MindAction,
  MindDecision,
  NodeMemoryEntry,
  TuningParams,
  Vec2,
  WorldNode,
} from "./types";

export const DEFAULT_TUNING: TuningParams = {
  impulsivity: 1.0,
  comfortBias: 1.0,
  boredomSensitivity: 1.0,
};

export const DEFAULT_IMPRINT: ImprintProfile = "chaos-bonded";

export interface ImprintProfileSpec {
  id: ImprintProfile;
  label: string;
  shortLabel: string;
  tagline: string;
  description: string;
  /** Weight applied to a chaotic node's perceivedComfort aura */
  chaoticComfortWeight: number;
  /** Weight applied to a chaotic node's curiosityPull aura */
  chaoticCuriosityWeight: number;
  /** How much elevated stress amplifies magnetic pull toward chaotic familiarity */
  stressFamiliarityAmplifier: number;
  /** Remaining allure multiplier after Rational flags a chaotic node as a known trap */
  trapMemoryDiscount: number;
  /** Scaling applied to High-Dopamine Reward craving & cue salience */
  rewardCravingScale: number;
  /** Baseline executive willpower stability modifier */
  willpowerStability: number;
  /** Scaling applied to boredom/restlessness buildup in comfort zones */
  comfortRestlessnessScale: number;
}

export const IMPRINT_PROFILES: Record<ImprintProfile, ImprintProfileSpec> = {
  "chaos-bonded": {
    id: "chaos-bonded",
    label: "Chaos-Bonded",
    shortLabel: "Chaos-Bonded",
    tagline: "Turbulence feels like home under stress",
    description:
      "Impulse Mind perceives Familiar / Chaotic nodes as magnetically comforting when stressed—pulling back toward them even after Rational flags them as traps.",
    chaoticComfortWeight: 1.5,
    chaoticCuriosityWeight: 0.92,
    stressFamiliarityAmplifier: 1.25,
    trapMemoryDiscount: 0.84,
    rewardCravingScale: 0.86,
    willpowerStability: -3,
    comfortRestlessnessScale: 1.22,
  },
  "approval-seeker": {
    id: "approval-seeker",
    label: "Approval-Seeker",
    shortLabel: "Approval-Seeker",
    tagline: "Hyper-reactive to external allure & cues",
    description:
      "Amplifies cue temptation toward Reward nodes and strong curiosity pull toward alluring Familiar / Chaotic auras for validation.",
    chaoticComfortWeight: 1.05,
    chaoticCuriosityWeight: 1.55,
    stressFamiliarityAmplifier: 0.45,
    trapMemoryDiscount: 0.62,
    rewardCravingScale: 1.18,
    willpowerStability: -2,
    comfortRestlessnessScale: 1.08,
  },
  avoidant: {
    id: "avoidant",
    label: "Avoidant",
    shortLabel: "Avoidant",
    tagline: "Pulls away from prolonged closeness & pain",
    description:
      "Grows restless quickly in Recharge zones and recoils sharply from flagged traps, preferring distance or brief solitary dopamine hits.",
    chaoticComfortWeight: 0.52,
    chaoticCuriosityWeight: 1.05,
    stressFamiliarityAmplifier: 0.1,
    trapMemoryDiscount: 0.25,
    rewardCravingScale: 0.9,
    willpowerStability: 6,
    comfortRestlessnessScale: 1.45,
  },
  secure: {
    id: "secure",
    label: "Secure",
    shortLabel: "Secure",
    tagline: "Grounded regulation & fast hindsight learning",
    description:
      "Higher willpower stability and minimal allure distortion—once Rational flags a node as a trap, Impulse attraction fades rapidly.",
    chaoticComfortWeight: 0.35,
    chaoticCuriosityWeight: 0.85,
    stressFamiliarityAmplifier: 0.05,
    trapMemoryDiscount: 0.18,
    rewardCravingScale: 0.62,
    willpowerStability: 16,
    comfortRestlessnessScale: 0.85,
  },
};

export const IMPRINT_ORDER: ImprintProfile[] = [
  "chaos-bonded",
  "approval-seeker",
  "avoidant",
  "secure",
];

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
 * - Drops near zero when energy > 75 so a well-rested entity feels restless instead of hiding.
 */
export function computeRestUtility(
  drives: Drives,
  tuning: TuningParams = DEFAULT_TUNING
): number {
  const energy = clamp(drives.energy, 0, 100);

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
    drives.stress > 40 ? (drives.stress - 32) * 0.85 * wellRestedDamp : 0;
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

  const biasedNeed =
    energy > 75
      ? baseNeed * (0.45 + 0.55 * tuning.comfortBias)
      : baseNeed * tuning.comfortBias;

  return clamp(biasedNeed - boredomPenalty, 0, 98);
}

export interface CueTemptation {
  active: boolean;
  multiplier: number;
  proximity: number;
}

/**
 * Cue-Induced Temptation:
 * When a High-Dopamine Reward Node is within close proximity, sharply multiplies
 * the Emotional Impulse score so immediate visibility triggers strong craving.
 */
export function computeCueTemptation(
  entityPos: Vec2,
  rewardNode: WorldNode,
  imprint: ImprintProfile = DEFAULT_IMPRINT
): CueTemptation {
  const cueRange = Math.max(rewardNode.influenceRadius * 1.45, 175);
  const d = distance(entityPos, rewardNode.position);

  if (d >= cueRange) {
    return { active: false, multiplier: 1, proximity: 0 };
  }

  const proximity = clamp(1 - d / cueRange, 0, 1);
  const chargeFactor = 0.65 + 0.35 * rewardNode.intensity;
  const imprintCueBoost =
    imprint === "approval-seeker" ? 1.2 : imprint === "secure" ? 0.82 : 1.0;
  const multiplier = clamp(
    1 +
      (0.65 * proximity + 1.2 * proximity * proximity) *
        chargeFactor *
        imprintCueBoost,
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

/**
 * Computes how strongly the Emotional Impulse Mind is attracted to a
 * Familiar / Chaotic Node based on its allure aura (perceivedComfort & curiosityPull),
 * current stress/boredom state, and the entity's Early Imprint profile.
 */
export function evaluateChaoticAllure(
  entityPos: Vec2,
  node: WorldNode,
  drives: Drives,
  imprint: ImprintProfile,
  nodeMemory: Record<string, NodeMemoryEntry>,
  tuning: TuningParams
): ChaoticAllureEvaluation {
  const profile = IMPRINT_PROFILES[imprint];
  const d = distance(entityPos, node.position);
  const allureRange = Math.max(node.influenceRadius * 2.1, 260);
  const proximity = clamp(1 - d / allureRange, 0, 1);
  const memory = nodeMemory[node.id];
  const isFlaggedTrap = Boolean(memory?.flaggedAsTrap);
  const painfulContacts = memory?.painfulContacts ?? 0;

  // Perceived comfort surges under stress for chaos-bonded conditioning
  const stressNorm = drives.stress / 100;
  const boredomNorm = drives.boredom / 100;

  const comfortComponent =
    node.perceivedComfort *
    profile.chaoticComfortWeight *
    (1 + stressNorm * profile.stressFamiliarityAmplifier);

  const curiosityComponent =
    node.curiosityPull *
    profile.chaoticCuriosityWeight *
    (1 + boredomNorm * 0.65) *
    (isFlaggedTrap ? 0.45 : 1.0);

  // Proximity sharply heightens allure; chaos-bonded also feels distant magnetic pull when stressed
  const ambientReach =
    imprint === "chaos-bonded"
      ? 0.46 + 0.34 * stressNorm
      : imprint === "approval-seeker"
        ? 0.36
        : 0.22;
  const spatialFactor = clamp(ambientReach + proximity * 0.95, 0.18, 1.38);

  // Brief post-contact refractory dip while cooldown ticks so entity pulls back
  // as the delayed spike hits before potentially relapsing once allure recharges
  const cooldownFactor = node.cooldown > 0 ? 0.2 : 1.0;

  // Severe exhaustion dampens allure slightly so Rational can sometimes pull entity to Recharge
  const exhaustionDamp = drives.energy < 22 ? 0.62 : 1.0;

  // After Rational flags the node as a trap, Secure & Avoidant lose attraction fast,
  // while Chaos-Bonded still feels familiarity pull (especially under stress!)
  let memoryFactor = 1.0;
  if (isFlaggedTrap) {
    memoryFactor =
      imprint === "chaos-bonded"
        ? clamp(profile.trapMemoryDiscount + stressNorm * 0.18, 0.7, 1.06)
        : profile.trapMemoryDiscount;
  } else if (painfulContacts === 1 && (imprint === "secure" || imprint === "avoidant")) {
    memoryFactor = 0.78;
  }

  const rawPull =
    (comfortComponent * 26 + curiosityComponent * 24) *
    spatialFactor *
    memoryFactor *
    cooldownFactor *
    exhaustionDamp *
    (0.65 + 0.35 * node.intensity);

  // Stress + boredom agitation adds urgency to seek perceived comfort (when node is active)
  const stressDrive =
    node.cooldown > 0
      ? 0
      : imprint === "chaos-bonded"
        ? drives.stress * 0.3
        : imprint === "approval-seeker"
          ? drives.stress * 0.12
          : 0;
  const boredomDrive =
    node.cooldown > 0
      ? 0
      : drives.boredom > 30
        ? (drives.boredom - 30) * 0.2 * tuning.boredomSensitivity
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
  imprint: ImprintProfile = DEFAULT_IMPRINT,
  tuning: TuningParams = DEFAULT_TUNING
): NeuroState {
  const profile = IMPRINT_PROFILES[imprint];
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

  // Ambient cue reactivity from nearby High-Dopamine Reward Nodes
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

  // Cognitive load, ego depletion, boredom erosion & imprint stability
  const energyFactor = 0.42 + 0.58 * (drives.energy / 100);
  const stressPenalty =
    drives.stress * (imprint === "secure" ? 0.24 : 0.33);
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

/**
 * Layer 1: Rational Mind
 * Uses the steep rest curve, tracks Hindsight Pattern Recognition (avoiding only
 * nodes flagged as known traps after 2+ painful contacts), and refuses comfort-zone
 * camping when well-rested or bored.
 */
export function evaluateRationalMind(
  entityPos: Vec2,
  drives: Drives,
  nodes: WorldNode[],
  nodeMemory: Record<string, NodeMemoryEntry>,
  wanderTarget: Vec2,
  worldWidth: number,
  worldHeight: number,
  previousRationalAction: MindAction,
  tuning: TuningParams = DEFAULT_TUNING
): { decision: MindDecision; restUtility: number } {
  // Rational Mind only avoids nodes it has learned (2+ painful contacts) are traps
  const knownTraps = nodes.filter(
    (n) => nodeMemory[n.id]?.flaggedAsTrap === true
  );
  const escape = computeTrapEscapeTarget(
    entityPos,
    knownTraps,
    worldWidth,
    worldHeight
  );

  // 1. Learned Trap Avoidance: inside a known trap's influence zone
  const inKnownTrapZone =
    escape.activeTrap !== null &&
    escape.nearestDist < escape.activeTrap.influenceRadius * 1.12;

  const trapEscapeScore = inKnownTrapZone
    ? clamp(64 + drives.stress * 0.36, 0, 100)
    : 0;

  // 2. Steep Comfort/Rest utility evaluation
  const restUtility = computeRestUtility(drives, tuning);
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
      previousRationalAction === "rest" && insideRecharge && drives.energy < 72
        ? 8
        : 0;

    const effectiveRestScore = clamp(restUtility + restHysteresis, 0, 98);

    if (effectiveRestScore >= 16) {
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

  // 3. Controlled, sustainable reward when rested, calm, low tolerance, and seeking stimulation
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
    drives.energy >= 62 &&
    drives.stress <= 34 &&
    drives.tolerance < 24 &&
    (drives.dopamine < 46 || drives.boredom > 55)
  ) {
    const insideReward =
      distance(entityPos, bestReward.position) <= bestReward.radius + 8;
    const rewardScore = clamp(
      34 + (drives.boredom > 45 ? (drives.boredom - 45) * 0.42 : 0),
      34,
      56
    );
    healthyRewardDecision = {
      action: insideReward ? "consume_reward" : "seek_reward",
      targetNodeId: bestReward.id,
      targetPosition: bestReward.position,
      score: rewardScore,
      reason:
        drives.boredom > 55
          ? `Well-rested & bored (${Math.round(drives.boredom)}%); controlled stimulation at ${bestReward.label}.`
          : `Drives balanced; moderate reward at ${bestReward.label} is sustainable.`,
    };
  }

  // Select highest-priority rational action
  if (
    inKnownTrapZone &&
    escape.activeTrap &&
    trapEscapeScore >= (rechargeDecision?.score ?? 0)
  ) {
    const mem = nodeMemory[escape.activeTrap.id];
    const hits = mem?.painfulContacts ?? 2;
    return {
      restUtility,
      decision: {
        action: "avoid_trap",
        targetNodeId: escape.activeTrap.id,
        targetPosition: escape.target,
        score: trapEscapeScore,
        reason: `Learned pattern: high stress cost at ${escape.activeTrap.label} (${hits} painful contacts). Moving away.`,
      },
    };
  }

  if (
    rechargeDecision &&
    rechargeDecision.score >= (healthyRewardDecision?.score ?? 0)
  ) {
    return { restUtility, decision: rechargeDecision };
  }

  if (healthyRewardDecision) {
    return { restUtility, decision: healthyRewardDecision };
  }

  if (drives.energy < 38) {
    return {
      restUtility,
      decision: {
        action: "wander",
        targetNodeId: null,
        targetPosition: wanderTarget,
        score: 48,
        reason: `Energy low (${Math.round(drives.energy)}%), no Recharge Node. Conserving pace.`,
      },
    };
  }

  if (drives.energy > 75 || drives.boredom > 45) {
    const restlessScore = clamp(
      26 + (drives.boredom - 30) * 0.48 + (drives.energy > 75 ? 8 : 0),
      26,
      58
    );
    return {
      restUtility,
      decision: {
        action: "wander",
        targetNodeId: null,
        targetPosition: wanderTarget,
        score: restlessScore,
        reason:
          drives.energy > 75
            ? `Well-rested (${Math.round(drives.energy)}% energy). Restless — leaving comfort zone.`
            : `Boredom rising (${Math.round(drives.boredom)}%). Roaming for stimulation.`,
      },
    };
  }

  return {
    restUtility,
    decision: {
      action: "wander",
      targetNodeId: null,
      targetPosition: wanderTarget,
      score: 24,
      reason: "Homeostasis stable. Exploring calmly.",
    },
  };
}

/**
 * Layer 2: Emotional Impulse Mind
 * Shaped by the entity's Early Imprint profile:
 * - Reacts to Familiar / Chaotic Nodes' allure auras (perceivedComfort & curiosityPull)
 * - Chases High-Dopamine Reward Nodes under craving, boredom, withdrawal, or cue temptation
 * - For Avoidant imprint, recoils from flagged traps and prolonged closeness in Recharge zones
 */
export function evaluateImpulseMind(
  entityPos: Vec2,
  drives: Drives,
  nodes: WorldNode[],
  nodeMemory: Record<string, NodeMemoryEntry>,
  neuro: NeuroState,
  imprint: ImprintProfile,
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
  const profile = IMPRINT_PROFILES[imprint];
  const knownTraps = nodes.filter(
    (n) => nodeMemory[n.id]?.flaggedAsTrap === true
  );
  const chaoticNodes = nodes.filter((n) => n.type === "chaotic");

  const candidates: Array<{
    decision: MindDecision;
    cue: CueTemptation;
    allureActive: boolean;
    allureStrength: number;
  }> = [];

  const noCue: CueTemptation = { active: false, multiplier: 1, proximity: 0 };

  // Candidate A: Familiar / Chaotic Node Allure (Imprint-conditioned perception)
  let bestChaotic: ChaoticAllureEvaluation | null = null;
  for (const node of chaoticNodes) {
    const evalResult = evaluateChaoticAllure(
      entityPos,
      node,
      drives,
      imprint,
      nodeMemory,
      tuning
    );
    if (!bestChaotic || evalResult.urgeScore > bestChaotic.urgeScore) {
      bestChaotic = evalResult;
    }
  }

  if (bestChaotic && bestChaotic.urgeScore >= 16) {
    const { node, urgeScore, allureStrength, isFlaggedTrap, insideNode } =
      bestChaotic;
    let reason: string;

    if (imprint === "chaos-bonded") {
      if (isFlaggedTrap) {
        reason = `Chaos-bonded imprint: ${node.label} feels magnetically comforting under stress (${Math.round(
          drives.stress
        )}%), ignoring known trap cost.`;
      } else if (drives.stress > 40) {
        reason = `Chaos-bonded pull: familiar tension at ${node.label} feels soothing when stressed (${Math.round(
          drives.stress
        )}%).`;
      } else {
        reason = `Chaos-bonded familiarity: warm allure aura draws impulse toward ${node.label}.`;
      }
    } else if (imprint === "approval-seeker") {
      if (isFlaggedTrap) {
        reason = `Approval-seeker urge: lured back by ${node.label}'s bright allure despite prior stress fallout.`;
      } else {
        reason = `Approval-seeker pull: high curiosity & allure emitted by ${node.label}.`;
      }
    } else if (imprint === "avoidant") {
      if (isFlaggedTrap) {
        reason = `Residual curiosity toward ${node.label}, tempered by avoidant caution.`;
      } else {
        reason = `Fleeting intrigue toward unverified aura of ${node.label}.`;
      }
    } else {
      if (isFlaggedTrap) {
        reason = `Minimal residual pull toward flagged trap ${node.label}.`;
      } else {
        reason = `Mild curiosity toward unverified familiar aura at ${node.label}.`;
      }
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

  // Candidate B: High-Dopamine Reward Craving
  const trapAvoidance =
    imprint === "secure" ? 0.55 : imprint === "avoidant" ? 0.5 : 0.1;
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
    const cue = computeCueTemptation(entityPos, bestReward, imprint);

    const acuteStressBoost = drives.stress > 45 ? (drives.stress - 45) * 0.3 : 0;
    const boredomBoost =
      drives.boredom > 32
        ? (drives.boredom - 32) * 0.36 * tuning.boredomSensitivity
        : 0;

    const rawBase = Math.max(
      12,
      (neuro.cravingLevel + acuteStressBoost + boredomBoost) *
        profile.rewardCravingScale
    );
    // Brief refractory dip during reward cooldown + exhaustion damp prevents permanent 0-energy camping
    const rewardCooldownFactor = bestReward.cooldown > 0 ? 0.62 : 1.0;
    const rewardExhaustionDamp = drives.energy < 22 ? 0.58 : 1.0;
    const urgeScore = clamp(
      rawBase *
        tuning.impulsivity *
        cue.multiplier *
        rewardCooldownFactor *
        rewardExhaustionDamp,
      10,
      100
    );

    let reason: string;
    if (cue.active && cue.multiplier >= 1.45) {
      reason =
        imprint === "approval-seeker"
          ? `Approval-seeker cue spike (×${cue.multiplier.toFixed(1)}) — intense craving near ${bestReward.label}.`
          : `Cue temptation (×${cue.multiplier.toFixed(1)}) — proximity to ${bestReward.label} spikes craving.`;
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
      )}%). Escaping via dopamine at ${bestReward.label}.`;
    } else if (drives.energy < 35) {
      reason = `Exhausted (${Math.round(
        drives.energy
      )}%), yet craving quick hit from ${bestReward.label}.`;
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

  // Candidate C: Avoidant Imprint — defensive recoil from flagged traps or stifling recharge closeness
  if (imprint === "avoidant") {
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

    // Unease from lingering in Recharge comfort once partially rested
    const nearRecharge = nodes.find(
      (n) =>
        n.type === "recharge" &&
        distance(entityPos, n.position) <= n.radius + 32
    );
    if (nearRecharge && drives.energy >= 48 && drives.boredom >= 34) {
      const detachDir = normalize({
        x: entityPos.x - nearRecharge.position.x + (wanderTarget.x - entityPos.x) * 0.35,
        y: entityPos.y - nearRecharge.position.y + (wanderTarget.y - entityPos.y) * 0.35,
      });
      const detachTarget: Vec2 = {
        x: clamp(entityPos.x + detachDir.x * 180, 48, worldWidth - 48),
        y: clamp(entityPos.y + detachDir.y * 180, 48, worldHeight - 48),
      };
      const detachScore = clamp(
        (38 + (drives.boredom - 30) * 0.65 + (drives.energy - 45) * 0.35) *
          tuning.impulsivity,
        24,
        88
      );
      candidates.push({
        cue: noCue,
        allureActive: false,
        allureStrength: 0,
        decision: {
          action: "wander",
          targetNodeId: null,
          targetPosition: detachTarget,
          score: detachScore,
          reason: `Avoidant unease: prolonged stillness at ${nearRecharge.label} feels stifling — detaching.`,
        },
      });
    }
  }

  // Pick the strongest emotional impulse candidate
  if (candidates.length > 0) {
    candidates.sort((a, b) => b.decision.score - a.decision.score);
    return candidates[0];
  }

  // Fallback agitation when no nodes are compelling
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
            tuning.impulsivity,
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
      score: clamp(16 * tuning.impulsivity, 8, 40),
      reason: "Emotional drive quiet.",
    },
  };
}

/**
 * Arbitrates between the Rational Mind (hindsight-informed) and Emotional Impulse Mind
 * (imprint-conditioned). Detects explicit Rational-vs-Imprint tension whenever the Impulse
 * Mind is pulled toward a node Rational has already flagged as a known trap.
 */
export function arbitrateMinds(
  entityPos: Vec2,
  drives: Drives,
  nodes: WorldNode[],
  nodeMemory: Record<string, NodeMemoryEntry>,
  imprint: ImprintProfile,
  wanderTarget: Vec2,
  worldWidth: number,
  worldHeight: number,
  timeSinceLastReward: number,
  previousActiveMind: ActiveMind,
  previousRationalAction: MindAction,
  tuning: TuningParams = DEFAULT_TUNING
): ArbitrationResult {
  const neuro = evaluateNeuroState(
    drives,
    entityPos,
    nodes,
    timeSinceLastReward,
    imprint,
    tuning
  );

  const { decision: rawRational, restUtility } = evaluateRationalMind(
    entityPos,
    drives,
    nodes,
    nodeMemory,
    wanderTarget,
    worldWidth,
    worldHeight,
    previousRationalAction,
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
    neuro,
    imprint,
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

  // Enrich Rational's visible reasoning when actively countering an Imprint pull to a known trap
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

  // Hysteresis prevents frame-to-frame oscillation near the override boundary
  const hysteresis = previousActiveMind === "impulse" ? -4.5 : 4.5;
  // Critical survival instinct gives Rational a boost when energy is nearly depleted
  const survivalFloorBoost = drives.energy < 22 ? (22 - drives.energy) * 1.85 : 0;
  const controlThreshold = clamp(
    neuro.effectiveWillpower + hysteresis + survivalFloorBoost,
    8,
    95
  );
  const overrideMargin = impulse.score - controlThreshold;

  const isRewardImpulse =
    impulse.action === "seek_reward" || impulse.action === "consume_reward";
  const isStrongImpulse =
    ((isRewardImpulse || isChaoticImpulse) && impulse.score >= 26) ||
    impulse.score >= 52;

  const isOverride = mindsConflict && isStrongImpulse && overrideMargin > 0;
  const activeMind: ActiveMind = isOverride ? "impulse" : "rational";
  const chosen = isOverride ? impulse : rational;

  return {
    rational,
    impulse,
    activeMind,
    chosen,
    isOverride,
    imprint,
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
  };
}

export function formatActionLabel(action: MindAction): string {
  switch (action) {
    case "seek_recharge":
      return "Seek Recharge";
    case "rest":
      return "Rest & Recover";
    case "seek_reward":
      return "Chase Reward";
    case "consume_reward":
      return "Binge Reward";
    case "seek_chaotic":
      return "Drawn to Familiar";
    case "engage_chaotic":
      return "Engage Familiar";
    case "avoid_trap":
      return "Avoid Known Trap";
    case "wander":
      return "Wander";
  }
}
