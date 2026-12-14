import type {
  ActiveMind,
  ArbitrationResult,
  Drives,
  MindAction,
  MindDecision,
  Vec2,
  WorldNode,
} from "./types";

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
 * Returns a multiplier in (0.14..1.0].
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
  timeSinceLastReward: number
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

  // Cue reactivity: proximity to any High-Dopamine Reward Node amplifies craving
  let cueSalience = 0;
  for (const node of nodes) {
    if (node.type !== "reward") continue;
    const d = distance(entityPos, node.position);
    const proximityBoost = 24 * Math.exp(-d / 190) * (0.55 + 0.45 * node.intensity);
    if (proximityBoost > cueSalience) {
      cueSalience = proximityBoost;
    }
  }

  const cravingRaw =
    drives.stress * 0.46 +
    dopamineDeficit * 0.72 +
    drives.tolerance * 0.34 +
    cueSalience +
    (withdrawalActive ? 12 : 0);
  const cravingLevel = clamp(cravingRaw, 0, 100);

  // Cognitive load & ego depletion: low energy and high stress erode executive control
  const energyFactor = 0.42 + 0.58 * (drives.energy / 100);
  const stressPenalty = drives.stress * 0.34;
  const withdrawalPenalty = withdrawalActive ? drives.tolerance * 0.12 : 0;
  const effectiveWillpower = clamp(
    drives.willpower * energyFactor - stressPenalty - withdrawalPenalty + 10,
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
      // Fallback direction if centered exactly on stress node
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
 * Evaluates long-term physiological health: prioritizes resting at Recharge Nodes when
 * energy is low, stress is high, or tolerance needs recovery; avoids Stress Triggers;
 * and refuses high-dopamine binging when depleted or desensitized.
 */
export function evaluateRationalMind(
  entityPos: Vec2,
  drives: Drives,
  nodes: WorldNode[],
  wanderTarget: Vec2,
  worldWidth: number,
  worldHeight: number,
  previousRationalAction: MindAction
): MindDecision {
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

  // 2. Recharge / Recovery evaluation
  const bestRecharge = findBestNode(entityPos, nodes, "recharge", stressNodes, 0.9);
  let rechargeDecision: MindDecision | null = null;

  if (bestRecharge) {
    const distToRecharge = distance(entityPos, bestRecharge.position);
    const insideRecharge = distToRecharge <= bestRecharge.radius + 10;

    const energyNeed = clamp((92 - drives.energy) * 1.05, 0, 100);
    const stressNeed = drives.stress * 0.62;
    const toleranceNeed = drives.tolerance * 0.45;
    const willpowerNeed = clamp((80 - drives.willpower) * 0.45, 0, 45);

    const restHysteresis = previousRationalAction === "rest" && insideRecharge ? 14 : 0;
    const needsRecovery =
      drives.energy < 74 ||
      drives.stress > 36 ||
      drives.tolerance > 30 ||
      drives.willpower < 58 ||
      (insideRecharge && (drives.energy < 90 || drives.stress > 16));

    if (needsRecovery) {
      const score = clamp(
        Math.max(energyNeed, stressNeed, toleranceNeed) +
          willpowerNeed * 0.35 +
          restHysteresis,
        28,
        98
      );

      let reason: string;
      if (drives.energy < 35) {
        reason = `Energy critical (${Math.round(drives.energy)}%). Must rest at ${bestRecharge.label}.`;
      } else if (drives.tolerance > 42) {
        reason = `Tolerance high (${Math.round(drives.tolerance)}%). Detox & reset at ${bestRecharge.label}.`;
      } else if (drives.stress > 52) {
        reason = `Stress elevated (${Math.round(drives.stress)}%). Decompress at ${bestRecharge.label}.`;
      } else if (insideRecharge) {
        reason = `Recharging stamina (${Math.round(drives.energy)}%) & executive control.`;
      } else {
        reason = `Healthy maintenance: head to ${bestRecharge.label}.`;
      }

      rechargeDecision = {
        action: insideRecharge ? "rest" : "seek_recharge",
        targetNodeId: bestRecharge.id,
        targetPosition: bestRecharge.position,
        score,
        reason,
      };
    }
  }

  // 3. Controlled reward ONLY when healthy, rested, and low tolerance
  const bestReward = findBestNode(entityPos, nodes, "reward", stressNodes, 0.8);
  let healthyRewardDecision: MindDecision | null = null;
  if (
    bestReward &&
    drives.energy >= 68 &&
    drives.stress <= 30 &&
    drives.tolerance < 22 &&
    drives.dopamine < 46
  ) {
    const insideReward = distance(entityPos, bestReward.position) <= bestReward.radius + 8;
    healthyRewardDecision = {
      action: insideReward ? "consume_reward" : "seek_reward",
      targetNodeId: bestReward.id,
      targetPosition: bestReward.position,
      score: 42,
      reason: `Drives balanced; moderate reward at ${bestReward.label} is sustainable.`,
    };
  }

  // Select highest-priority rational action
  if (
    inStressZone &&
    escape.activeThreat &&
    stressEscapeScore >= (rechargeDecision?.score ?? 0)
  ) {
    return {
      action: "avoid_stress",
      targetNodeId: escape.activeThreat.id,
      targetPosition: escape.target,
      score: stressEscapeScore,
      reason: `Inside ${escape.activeThreat.label} zone. Move to safety first.`,
    };
  }

  if (rechargeDecision && rechargeDecision.score >= (healthyRewardDecision?.score ?? 0)) {
    return rechargeDecision;
  }

  if (healthyRewardDecision) {
    return healthyRewardDecision;
  }

  // Fallback when energy is low but no Recharge Node exists
  if (drives.energy < 40) {
    return {
      action: "wander",
      targetNodeId: null,
      targetPosition: wanderTarget,
      score: 48,
      reason: `Energy low (${Math.round(drives.energy)}%), no Recharge Node available. Conserving pace.`,
    };
  }

  return {
    action: "wander",
    targetNodeId: null,
    targetPosition: wanderTarget,
    score: 26,
    reason: "Homeostasis stable. Exploring calmly.",
  };
}

/**
 * Layer 2: Emotional Impulse Mind
 * Short-horizon, cue-driven system: chases High-Dopamine Reward Nodes when stressed,
 * craving, or in withdrawal — ignoring low energy and rising tolerance.
 */
export function evaluateImpulseMind(
  entityPos: Vec2,
  drives: Drives,
  nodes: WorldNode[],
  neuro: NeuroState,
  wanderTarget: Vec2,
  worldWidth: number,
  worldHeight: number
): MindDecision {
  const stressNodes = nodes.filter((n) => n.type === "stress");
  const bestReward = findBestNode(entityPos, nodes, "reward", stressNodes, 0.15);

  if (bestReward) {
    const d = distance(entityPos, bestReward.position);
    const insideReward = d <= bestReward.radius + 10;

    // Emotional urge intensifies with craving, acute stress, withdrawal, and cue proximity
    const acuteStressBoost = drives.stress > 45 ? (drives.stress - 45) * 0.35 : 0;
    const proximityBoost = insideReward ? 10 : clamp((1 - d / 320) * 10, 0, 10);
    const urgeScore = clamp(
      neuro.cravingLevel + acuteStressBoost + proximityBoost,
      10,
      100
    );

    let reason: string;
    if (neuro.withdrawalActive && drives.energy < 40) {
      reason = `Withdrawal stress + fatigue ignored — chasing ${bestReward.label} (${Math.round(
        neuro.dopamineEfficiency * 100
      )}% return).`;
    } else if (neuro.withdrawalActive) {
      reason = `Tolerance withdrawal (${Math.round(
        drives.tolerance
      )}%). Compulsive pull toward ${bestReward.label}.`;
    } else if (drives.stress > 55) {
      reason = `Stressed (${Math.round(
        drives.stress
      )}%). Seeking fast dopamine escape at ${bestReward.label}.`;
    } else if (drives.energy < 35) {
      reason = `Exhausted (${Math.round(
        drives.energy
      )}%), yet craving quick hit from ${bestReward.label}.`;
    } else {
      reason = `Cue temptation: drawn to ${bestReward.label}.`;
    }

    return {
      action: insideReward ? "consume_reward" : "seek_reward",
      targetNodeId: bestReward.id,
      targetPosition: bestReward.position,
      score: urgeScore,
      reason,
    };
  }

  // No Reward Nodes available: check panic escape from nearby stress trigger
  const escape = computeStressEscapeTarget(
    entityPos,
    stressNodes,
    worldWidth,
    worldHeight
  );
  if (escape.activeThreat && escape.nearestDist < escape.activeThreat.influenceRadius) {
    return {
      action: "avoid_stress",
      targetNodeId: escape.activeThreat.id,
      targetPosition: escape.target,
      score: clamp(58 + drives.stress * 0.4, 0, 100),
      reason: `Acute distress from ${escape.activeThreat.label}. Fleeing reflexively.`,
    };
  }

  // No reward available while craving: restless agitation
  if (neuro.cravingLevel > 48) {
    return {
      action: "wander",
      targetNodeId: null,
      targetPosition: wanderTarget,
      score: clamp(neuro.cravingLevel * 0.78, 0, 90),
      reason: neuro.withdrawalActive
        ? "Withdrawal restlessness — no Reward Node to satisfy craving."
        : "Agitation & craving — searching for stimulation.",
    };
  }

  return {
    action: "wander",
    targetNodeId: null,
    targetPosition: wanderTarget,
    score: 18,
    reason: "Emotional drive quiet.",
  };
}

/**
 * Arbitrates between the Rational Mind and Emotional Impulse Mind.
 * An Impulse Override occurs when the Impulse Mind conflicts with Rational judgment
 * and its urge exceeds the entity's fatigue- & stress-adjusted effective willpower.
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
  previousRationalAction: MindAction
): ArbitrationResult {
  const neuro = evaluateNeuroState(drives, entityPos, nodes, timeSinceLastReward);

  const rational = evaluateRationalMind(
    entityPos,
    drives,
    nodes,
    wanderTarget,
    worldWidth,
    worldHeight,
    previousRationalAction
  );

  const impulse = evaluateImpulseMind(
    entityPos,
    drives,
    nodes,
    neuro,
    wanderTarget,
    worldWidth,
    worldHeight
  );

  const mindsConflict =
    impulse.action !== rational.action ||
    impulse.targetNodeId !== rational.targetNodeId;

  // Hysteresis prevents frame-to-frame oscillation near the override boundary
  const hysteresis = previousActiveMind === "impulse" ? -5.5 : 5.5;
  const controlThreshold = clamp(neuro.effectiveWillpower + hysteresis, 6, 94);
  const overrideMargin = impulse.score - controlThreshold;

  const isRewardImpulse =
    impulse.action === "seek_reward" || impulse.action === "consume_reward";
  const isStrongImpulse =
    (isRewardImpulse && impulse.score >= 30) || impulse.score >= 58;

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
