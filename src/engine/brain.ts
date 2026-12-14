import type {
  ActiveMind,
  ArbitrationResult,
  Drives,
  MindAction,
  MindDecision,
  TuningParams,
  Vec2,
  WorldNode,
} from "./types";

export const DEFAULT_TUNING: TuningParams = {
  impulsivity: 1.0,
  comfortBias: 1.0,
  boredomSensitivity: 1.0,
};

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
    // Near zero above 75 energy
    energyRestCurve = clamp((100 - energy) * 0.06, 0, 1.5);
  }

  // Secondary recovery needs (stress/tolerance) are heavily damped once well-rested (> 75)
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

  // High boredom breaks the comfort zone loop, except when genuinely exhausted (< 35 energy)
  const boredomFactor = energy < 35 ? 0.2 : 1.0;
  const boredomPenalty =
    drives.boredom > 38
      ? (drives.boredom - 38) * 0.48 * tuning.boredomSensitivity * boredomFactor
      : 0;

  // Comfort bias scales willingness to rest, while preserving the steep >75 drop-off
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
  rewardNode: WorldNode
): CueTemptation {
  const cueRange = Math.max(rewardNode.influenceRadius * 1.45, 175);
  const d = distance(entityPos, rewardNode.position);

  if (d >= cueRange) {
    return { active: false, multiplier: 1, proximity: 0 };
  }

  const proximity = clamp(1 - d / cueRange, 0, 1);
  const chargeFactor = 0.65 + 0.35 * rewardNode.intensity;
  const multiplier = clamp(
    1 + (0.65 * proximity + 1.2 * proximity * proximity) * chargeFactor,
    1,
    2.5
  );

  return {
    active: proximity >= 0.16,
    multiplier,
    proximity,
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
  tuning: TuningParams = DEFAULT_TUNING
): NeuroState {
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
      22 * Math.exp(-d / 170) * (0.6 + 0.4 * node.intensity);
    if (proximityBoost > cueSalience) {
      cueSalience = proximityBoost;
    }
  }

  // Boredom increases stimulation craving
  const boredomCraving = drives.boredom * 0.34 * tuning.boredomSensitivity;

  const cravingRaw =
    drives.stress * 0.42 +
    dopamineDeficit * 0.68 +
    drives.tolerance * 0.32 +
    boredomCraving +
    cueSalience +
    (withdrawalActive ? 12 : 0);
  const cravingLevel = clamp(cravingRaw, 0, 100);

  // Cognitive load, ego depletion & boredom erosion of executive control
  const energyFactor = 0.42 + 0.58 * (drives.energy / 100);
  const stressPenalty = drives.stress * 0.32;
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
      10,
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
  stressNodes: WorldNode[],
  avoidStressWeight: number
): WorldNode | null {
  let best: WorldNode | null = null;
  let bestUtility = -Infinity;

  for (const node of nodes) {
    if (node.type !== type) continue;
    const d = distance(entityPos, node.position);
    let stressHazard = 0;

    if (avoidStressWeight > 0) {
      for (const s of stressNodes) {
        const ds = distance(node.position, s.position);
        if (ds < s.influenceRadius * 1.4) {
          stressHazard += (1 - ds / (s.influenceRadius * 1.4)) * 220;
        }
      }
    }

    const utility = -d - stressHazard * avoidStressWeight + node.intensity * 60;
    if (utility > bestUtility) {
      bestUtility = utility;
      best = node;
    }
  }

  return best;
}

function computeStressEscapeTarget(
  entityPos: Vec2,
  stressNodes: WorldNode[],
  worldWidth: number,
  worldHeight: number
): { target: Vec2; nearestDist: number; activeThreat: WorldNode | null } {
  let repelX = 0;
  let repelY = 0;
  let nearestDist = Infinity;
  let activeThreat: WorldNode | null = null;

  for (const s of stressNodes) {
    const d = distance(entityPos, s.position);
    if (d < nearestDist) {
      nearestDist = d;
      activeThreat = s;
    }
    if (d < s.influenceRadius * 1.35) {
      const dir = normalize({
        x: entityPos.x - s.position.x,
        y: entityPos.y - s.position.y,
      });
      const weight = 1 - d / (s.influenceRadius * 1.35);
      const fx = dir.x === 0 && dir.y === 0 ? 1 : dir.x;
      const fy = dir.x === 0 && dir.y === 0 ? 0 : dir.y;
      repelX += fx * weight;
      repelY += fy * weight;
    }
  }

  const escapeDir = normalize({ x: repelX, y: repelY });
  const padding = 44;
  const target: Vec2 = {
    x: clamp(entityPos.x + escapeDir.x * 160, padding, worldWidth - padding),
    y: clamp(entityPos.y + escapeDir.y * 160, padding, worldHeight - padding),
  };

  return { target, nearestDist, activeThreat };
}

/**
 * Layer 1: Rational Mind
 * Uses the steep rest curve (high utility below 35 energy, near zero above 75 energy),
 * avoids acute stress zones, and refuses comfort-zone camping when well-rested or bored.
 */
export function evaluateRationalMind(
  entityPos: Vec2,
  drives: Drives,
  nodes: WorldNode[],
  wanderTarget: Vec2,
  worldWidth: number,
  worldHeight: number,
  previousRationalAction: MindAction,
  tuning: TuningParams = DEFAULT_TUNING
): { decision: MindDecision; restUtility: number } {
  const stressNodes = nodes.filter((n) => n.type === "stress");
  const escape = computeStressEscapeTarget(
    entityPos,
    stressNodes,
    worldWidth,
    worldHeight
  );

  // 1. Acute danger: inside a Stress Trigger's influence zone
  const inStressZone =
    escape.activeThreat !== null &&
    escape.nearestDist < escape.activeThreat.influenceRadius * 1.05;

  const stressEscapeScore = inStressZone
    ? clamp(62 + drives.stress * 0.38, 0, 100)
    : 0;

  // 2. Steep Comfort/Rest utility evaluation
  const restUtility = computeRestUtility(drives, tuning);
  const bestRecharge = findBestNode(entityPos, nodes, "recharge", stressNodes, 0.9);
  let rechargeDecision: MindDecision | null = null;

  if (bestRecharge) {
    const distToRecharge = distance(entityPos, bestRecharge.position);
    const insideRecharge = distToRecharge <= bestRecharge.radius + 10;

    // Only apply modest hysteresis while still genuinely needing recovery (< 72 energy)
    const restHysteresis =
      previousRationalAction === "rest" && insideRecharge && drives.energy < 72
        ? 8
        : 0;

    const effectiveRestScore = clamp(restUtility + restHysteresis, 0, 98);

    // Above 75 energy, utility drops near zero so entity leaves instead of hiding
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
  const bestReward = findBestNode(entityPos, nodes, "reward", stressNodes, 0.8);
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
    inStressZone &&
    escape.activeThreat &&
    stressEscapeScore >= (rechargeDecision?.score ?? 0)
  ) {
    return {
      restUtility,
      decision: {
        action: "avoid_stress",
        targetNodeId: escape.activeThreat.id,
        targetPosition: escape.target,
        score: stressEscapeScore,
        reason: `Inside ${escape.activeThreat.label} zone. Moving to safety.`,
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

  // Fallback when energy is low but no Recharge Node exists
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

  // Restless exploration when well-rested (>75 energy) or bored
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
 * Short-horizon, cue-driven system: chases High-Dopamine Reward Nodes when stressed,
 * bored, craving, in withdrawal, or triggered by close-proximity cue temptation.
 */
export function evaluateImpulseMind(
  entityPos: Vec2,
  drives: Drives,
  nodes: WorldNode[],
  neuro: NeuroState,
  wanderTarget: Vec2,
  worldWidth: number,
  worldHeight: number,
  tuning: TuningParams = DEFAULT_TUNING
): { decision: MindDecision; cue: CueTemptation } {
  const stressNodes = nodes.filter((n) => n.type === "stress");
  const bestReward = findBestNode(entityPos, nodes, "reward", stressNodes, 0.15);

  if (bestReward) {
    const d = distance(entityPos, bestReward.position);
    const insideReward = d <= bestReward.radius + 10;
    const cue = computeCueTemptation(entityPos, bestReward);

    const acuteStressBoost = drives.stress > 45 ? (drives.stress - 45) * 0.34 : 0;
    const boredomBoost =
      drives.boredom > 32
        ? (drives.boredom - 32) * 0.36 * tuning.boredomSensitivity
        : 0;

    // Multiply sharply when a Reward Node is within close proximity
    const rawBase = Math.max(
      14,
      neuro.cravingLevel + acuteStressBoost + boredomBoost
    );
    const urgeScore = clamp(
      rawBase * tuning.impulsivity * cue.multiplier,
      10,
      100
    );

    let reason: string;
    if (cue.active && cue.multiplier >= 1.45) {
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
      )}%). Escaping via dopamine at ${bestReward.label}.`;
    } else if (drives.energy < 35) {
      reason = `Exhausted (${Math.round(
        drives.energy
      )}%), yet craving quick hit from ${bestReward.label}.`;
    } else {
      reason = `Mild pull toward ${bestReward.label}.`;
    }

    return {
      cue,
      decision: {
        action: insideReward ? "consume_reward" : "seek_reward",
        targetNodeId: bestReward.id,
        targetPosition: bestReward.position,
        score: urgeScore,
        reason,
      },
    };
  }

  const noCue: CueTemptation = { active: false, multiplier: 1, proximity: 0 };

  // No Reward Nodes available: check panic escape from nearby stress trigger
  const escape = computeStressEscapeTarget(
    entityPos,
    stressNodes,
    worldWidth,
    worldHeight
  );
  if (
    escape.activeThreat &&
    escape.nearestDist < escape.activeThreat.influenceRadius
  ) {
    return {
      cue: noCue,
      decision: {
        action: "avoid_stress",
        targetNodeId: escape.activeThreat.id,
        targetPosition: escape.target,
        score: clamp((58 + drives.stress * 0.4) * tuning.impulsivity, 0, 100),
        reason: `Acute distress from ${escape.activeThreat.label}. Fleeing reflexively.`,
      },
    };
  }

  // No reward available while craving or bored: restless agitation
  if (neuro.cravingLevel > 44 || drives.boredom > 60) {
    return {
      cue: noCue,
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
          ? "Withdrawal restlessness — no Reward Node available."
          : "Boredom agitation — roaming for stimulation.",
      },
    };
  }

  return {
    cue: noCue,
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
 * Arbitrates between the Rational Mind and Emotional Impulse Mind.
 * An Impulse Override occurs when the Impulse Mind conflicts with Rational judgment
 * and its urge exceeds the entity's fatigue-, stress-, & boredom-adjusted effective willpower.
 */
export function arbitrateMinds(
  entityPos: Vec2,
  drives: Drives,
  nodes: WorldNode[],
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
    tuning
  );

  const { decision: rational, restUtility } = evaluateRationalMind(
    entityPos,
    drives,
    nodes,
    wanderTarget,
    worldWidth,
    worldHeight,
    previousRationalAction,
    tuning
  );

  const { decision: impulse, cue } = evaluateImpulseMind(
    entityPos,
    drives,
    nodes,
    neuro,
    wanderTarget,
    worldWidth,
    worldHeight,
    tuning
  );

  const mindsConflict =
    impulse.action !== rational.action ||
    impulse.targetNodeId !== rational.targetNodeId;

  // Hysteresis prevents frame-to-frame oscillation near the override boundary
  const hysteresis = previousActiveMind === "impulse" ? -5.0 : 5.0;
  const controlThreshold = clamp(neuro.effectiveWillpower + hysteresis, 6, 94);
  const overrideMargin = impulse.score - controlThreshold;

  const isRewardImpulse =
    impulse.action === "seek_reward" || impulse.action === "consume_reward";
  const isStrongImpulse =
    (isRewardImpulse && impulse.score >= 28) || impulse.score >= 55;

  const isOverride = mindsConflict && isStrongImpulse && overrideMargin > 0;
  const activeMind: ActiveMind = isOverride ? "impulse" : "rational";
  const chosen = isOverride ? impulse : rational;

  return {
    rational,
    impulse,
    activeMind,
    chosen,
    isOverride,
    overrideMargin,
    effectiveWillpower: neuro.effectiveWillpower,
    cravingLevel: neuro.cravingLevel,
    withdrawalActive: neuro.withdrawalActive,
    withdrawalRate: neuro.withdrawalRate,
    dopamineEfficiency: neuro.dopamineEfficiency,
    cueTemptationActive: cue.active,
    cueMultiplier: cue.multiplier,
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
    case "avoid_stress":
      return "Flee Stress";
    case "wander":
      return "Wander";
  }
}
