import { computeBeliefModifiers } from "./beliefs";
import { computeHeuristicModifiers, sampleVicariousCaution } from "./learning";
import {
  FAMILIARITY_RECOGNITION_THRESHOLD,
  sampleSomaticField,
} from "./memory";
import type {
  ActionForesight,
  CoreSelfBelief,
  DelayedTriggerEffect,
  Drives,
  EmotionalMemory,
  ExpectedOutcome,
  ForesightStepSnapshot,
  LearnedHeuristic,
  MindAction,
  MindDecision,
  NodeMemoryEntry,
  PassionDomain,
  SkillSet,
  Vec2,
  VicariousObservation,
  WorldNode,
} from "./types";

/** Total 2-step foresight horizon in seconds */
export const FORESIGHT_HORIZON_SECONDS = 3.0;
/** Duration of each foresight simulation step (Step 1: 0->1.5s, Step 2: 1.5->3.0s) */
export const FORESIGHT_STEP_DT = 1.5;
/** Normalized crashRisk [0..1] above which an Impulse override triggers self-deception & delayed regret */
export const HIGH_CRASH_RISK_THRESHOLD = 0.6;
/** Prediction error [0..100] threshold above which high surprise interrupts autopilot & spikes appraisal */
export const HIGH_SURPRISE_THRESHOLD = 30;

const FLOW_SKILL_THRESHOLD = 35;
const FRUSTRATION_SKILL_THRESHOLD = 20;

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function isDomainType(type: WorldNode["type"]): type is PassionDomain {
  return type === "art" || type === "science" || type === "rhythm";
}

function dopamineEfficiencyFromTolerance(tolerance: number): number {
  const t = clamp(tolerance, 0, 100);
  return clamp(1 / (1 + Math.pow(t / 28, 1.35)), 0.14, 1);
}

function expectedDopamineFromTolerance(tolerance: number): number {
  return 36 + clamp(tolerance, 0, 100) * 0.36;
}

export interface ForesightSimulationInput {
  action: MindAction;
  entityPos: Vec2;
  targetPosition: Vec2 | null;
  targetNode: WorldNode | null;
  targetDomain?: PassionDomain | null;
  drives: Drives;
  nodeMemory: Record<string, NodeMemoryEntry>;
  skills: SkillSet;
  emotionalMemory: EmotionalMemory[];
  stressSensitivity: number;
  dopamineEfficiency?: number;
  delayedEffects?: DelayedTriggerEffect[];
  currentTime?: number;
  coreBeliefs?: CoreSelfBelief[];
  /** Learned metacognitive heuristics shaping risk perception & resilience */
  learnedHeuristics?: LearnedHeuristic[];
  /** Active vicarious social observations (peer Flow / peer crashes) */
  vicariousObservations?: VicariousObservation[];
  /** Learned trust [-1..1] toward the target peer when simulating social_seek */
  targetPeerTrust?: number;
  /** Mood-congruent perception risk bias applied to creative domains [-0.08..+0.16] */
  moodDomainRiskBias?: number;
  /** Earned familiarity [0..1] with targetNode; below recognition threshold functional foresight stays locked */
  targetFamiliarity?: number;
}

/**
 * 2-Step Mental Foresight (3-second simulation):
 * Simulates an action's 3-second trajectory across two 1.5s phases:
 * - Step 1 (0.0s -> 1.5s): Approach/execution and immediate energy, stress, tolerance, & dopamine shift.
 * - Step 2 (1.5s -> 3.0s): Aftermath — tolerance withdrawal rebound, masked-trigger delayed fallout,
 *   somatic memory unease, or Flow/Rest stabilization.
 * Computes a normalized `crashRisk` in [0..1] for the Rational Mind.
 */
export function simulateActionForesight(
  input: ForesightSimulationInput
): ActionForesight {
  const {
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
    delayedEffects = [],
    currentTime,
    coreBeliefs = [],
    learnedHeuristics = [],
    vicariousObservations = [],
    targetPeerTrust = 0,
    moodDomainRiskBias = 0,
    targetFamiliarity = 1,
  } = input;

  const beliefMods = computeBeliefModifiers(coreBeliefs, drives);
  const heuristicMods = computeHeuristicModifiers(
    learnedHeuristics,
    drives,
    vicariousObservations
  );
  const vicarious = sampleVicariousCaution(
    targetPosition ?? entityPos,
    vicariousObservations,
    heuristicMods.observedHazardCaution
  );

  const dt1 = FORESIGHT_STEP_DT;
  const dt2 = FORESIGHT_STEP_DT;

  const dist = targetPosition
    ? Math.hypot(targetPosition.x - entityPos.x, targetPosition.y - entityPos.y)
    : 0;
  const approxSpeed = 100;
  const travelSeconds = clamp(dist / approxSpeed, 0, FORESIGHT_HORIZON_SECONDS);
  const travelEnergyStep1 = clamp(Math.min(travelSeconds, dt1) * 3.1, 0, 6.5);
  const travelEnergyStep2 = clamp(
    Math.max(0, travelSeconds - dt1) * 3.1,
    0,
    5.5
  );

  const somatic = targetPosition
    ? sampleSomaticField(targetPosition, emotionalMemory, currentTime)
    : sampleSomaticField(entityPos, emotionalMemory, currentTime);

  const startEfficiency =
    input.dopamineEfficiency ?? dopamineEfficiencyFromTolerance(drives.tolerance);

  // Working physiological state variables for the 2-step rollout
  let energy = drives.energy;
  let stress = drives.stress;
  let tolerance = drives.tolerance;
  let dopamine = drives.dopamine;

  // Include any already-armed delayed fallout expected to land within the 3-second horizon
  let imminentFalloutStep1Stress = 0;
  let imminentFalloutStep1Energy = 0;
  let imminentFalloutStep2Stress = 0;
  let imminentFalloutStep2Energy = 0;
  for (const eff of delayedEffects) {
    if (eff.remainingTime <= dt1) {
      imminentFalloutStep1Stress += eff.stressSpike * stressSensitivity;
      imminentFalloutStep1Energy += eff.energyDrain;
    } else if (eff.remainingTime <= FORESIGHT_HORIZON_SECONDS) {
      imminentFalloutStep2Stress += eff.stressSpike * stressSensitivity;
      imminentFalloutStep2Energy += eff.energyDrain;
    }
  }

  let structuralHazard = 0;
  let summary = "Low-risk ambient exploration";

  // Developmental stillness & unfamiliar-stimulus foresight gating:
  // True functional foresight only unlocks for nodes the entity has actually experienced.
  if (action === "sense_self" || action === "scan_surroundings") {
    const step1: ForesightStepSnapshot = {
      timeSeconds: dt1,
      energy: clamp(energy - imminentFalloutStep1Energy, 0, 100),
      stress: clamp(stress + imminentFalloutStep1Stress, 0, 100),
      tolerance,
      dopamine,
    };
    const step2: ForesightStepSnapshot = {
      timeSeconds: FORESIGHT_HORIZON_SECONDS,
      energy: clamp(step1.energy - imminentFalloutStep2Energy, 0, 100),
      stress: clamp(step1.stress + imminentFalloutStep2Stress, 0, 100),
      tolerance,
      dopamine,
    };
    summary =
      action === "sense_self"
        ? "Stillness interoception — sensing baseline internal pulse"
        : "Stationary scan — observing unfamiliar signals from afar";
    return buildForesightResult(step1, step2, 0.04, somatic.unease * 0.25, summary);
  }

  const targetUnfamiliar =
    action === "investigate_unknown" ||
    (targetNode !== null &&
      targetFamiliarity < FAMILIARITY_RECOGNITION_THRESHOLD &&
      action !== "avoid_trap" &&
      action !== "social_drift" &&
      action !== "wander");

  if (targetUnfamiliar) {
    // Epistemic uncertainty: functional outcome is unknown until observed/experienced
    const uncertainty = clamp(
      1 - targetFamiliarity / FAMILIARITY_RECOGNITION_THRESHOLD,
      0.2,
      1
    );
    energy = clamp(
      energy - travelEnergyStep1 * 0.8 - 1.5 - imminentFalloutStep1Energy,
      0,
      100
    );
    stress = clamp(
      stress + 1.8 * uncertainty + somatic.unease * 4.5 + imminentFalloutStep1Stress,
      0,
      100
    );
    const step1: ForesightStepSnapshot = {
      timeSeconds: dt1,
      energy,
      stress,
      tolerance,
      dopamine,
    };

    energy = clamp(
      energy - travelEnergyStep2 * 0.75 - 1.5 - imminentFalloutStep2Energy,
      0,
      100
    );
    stress = clamp(
      stress + 1.5 * uncertainty + somatic.unease * 4.0 + imminentFalloutStep2Stress,
      0,
      100
    );
    const step2: ForesightStepSnapshot = {
      timeSeconds: FORESIGHT_HORIZON_SECONDS,
      energy,
      stress,
      tolerance,
      dopamine,
    };

    structuralHazard = 0.14 + uncertainty * 0.12;
    summary = "3s outlook: unknown stimulus — functional outcome uncertain until explored";
    return buildForesightResult(step1, step2, structuralHazard, somatic.unease, summary);
  }

  // Helper to apply Step 1 and Step 2 dynamics per action family
  switch (action) {
    case "rest":
    case "seek_recharge": {
      const restTimeStep1 = Math.max(0, dt1 - travelSeconds);
      const restTimeStep2 = Math.max(
        0,
        FORESIGHT_HORIZON_SECONDS - Math.max(dt1, travelSeconds)
      );

      // Step 1: travel toward recharge + begin restoring energy/stress/tolerance
      energy = clamp(
        energy - travelEnergyStep1 * 0.65 + restTimeStep1 * 16.5 - imminentFalloutStep1Energy,
        0,
        100
      );
      stress = clamp(
        stress - restTimeStep1 * 11.5 + somatic.unease * 2.5 + imminentFalloutStep1Stress,
        0,
        100
      );
      tolerance = clamp(tolerance - restTimeStep1 * 4.8 - 1.2, 0, 100);
      dopamine = clamp(dopamine + (dopamine < 44 ? restTimeStep1 * 3.5 : -2.2), 6, 100);
      const step1: ForesightStepSnapshot = {
        timeSeconds: dt1,
        energy,
        stress,
        tolerance,
        dopamine,
      };

      // Step 2: sustained recovery & withdrawal easing
      energy = clamp(
        energy - travelEnergyStep2 * 0.55 + restTimeStep2 * 16.5 - imminentFalloutStep2Energy,
        0,
        100
      );
      stress = clamp(
        stress - restTimeStep2 * 11.5 + somatic.unease * 2.0 + imminentFalloutStep2Stress,
        0,
        100
      );
      tolerance = clamp(tolerance - restTimeStep2 * 4.8 - 1.5, 0, 100);
      dopamine = clamp(dopamine + (dopamine < 44 ? restTimeStep2 * 3.2 : -1.5), 6, 100);
      const step2: ForesightStepSnapshot = {
        timeSeconds: FORESIGHT_HORIZON_SECONDS,
        energy,
        stress,
        tolerance,
        dopamine,
      };

      structuralHazard = somatic.unease * 0.16 - somatic.warmth * 0.05;
      summary = "3s outlook: restores energy, lowers stress & tolerance";
      return buildForesightResult(step1, step2, structuralHazard, somatic.unease, summary);
    }

    case "seek_reward":
    case "consume_reward": {
      // Step 1 (0 -> 1.5s): fast cheap dopamine spike, receptor tolerance surge, energy dip
      const hitEff = dopamineEfficiencyFromTolerance(tolerance);
      const daGain = 36 * hitEff;
      const tolGain = 14.5 + (1 - hitEff) * 4.2;
      const immediateStressDrop = 13 * (0.35 + 0.65 * hitEff);

      energy = clamp(
        energy - travelEnergyStep1 - 6.2 - imminentFalloutStep1Energy,
        0,
        100
      );
      tolerance = clamp(tolerance + tolGain, 0, 100);
      dopamine = clamp(dopamine + daGain - 3.5, 0, 100);
      stress = clamp(
        stress - immediateStressDrop + somatic.unease * 4.5 + imminentFalloutStep1Stress,
        0,
        100
      );
      const step1: ForesightStepSnapshot = {
        timeSeconds: dt1,
        energy,
        stress,
        tolerance,
        dopamine,
      };

      // Step 2 (1.5 -> 3.0s): DA decays fast, elevated tolerance triggers withdrawal rebound & energy crash
      const expectedDa = expectedDopamineFromTolerance(tolerance);
      const reboundDaDrop = 10.5 + (tolerance / 100) * 14.5;
      dopamine = clamp(dopamine - reboundDaDrop, 6, 100);

      const postDeficit = Math.max(0, expectedDa - dopamine);
      const withdrawalRebound =
        tolerance >= 18
          ? ((tolerance - 14) * 0.42 + postDeficit * 0.48) * stressSensitivity
          : 5 * stressSensitivity;
      const energyReboundLoss =
        4.2 + (tolerance > 30 ? (tolerance - 30) * 0.16 : 0) + travelEnergyStep2 * 0.4;

      energy = clamp(energy - energyReboundLoss - imminentFalloutStep2Energy, 0, 100);
      stress = clamp(
        stress + withdrawalRebound + somatic.unease * 7.5 + imminentFalloutStep2Stress,
        0,
        100
      );
      // Tolerance barely recovers within 3s of a fresh cheap-dopamine hit
      tolerance = clamp(tolerance - 0.4, 0, 100);
      const step2: ForesightStepSnapshot = {
        timeSeconds: FORESIGHT_HORIZON_SECONDS,
        energy,
        stress,
        tolerance,
        dopamine,
      };

      // Structural crash hazard rises steeply with tolerance desensitization, diminishing returns,
      // and learned heuristics (low-energy cue resistance / withdrawal wisdom / observed peer crashes)
      const lowEnergyHeuristicRisk = heuristicMods.activeLowEnergyResist * 0.24;
      const withdrawalHeuristicRisk =
        tolerance >= 20 ? heuristicMods.resistWithdrawal * 0.2 : 0;
      const vicariousRewardCaution = vicarious.caution * 0.18;

      structuralHazard =
        0.16 +
        (tolerance / 100) * 0.44 +
        (1 - startEfficiency) * 0.28 +
        (drives.stress > 45 ? ((drives.stress - 45) / 55) * 0.14 : 0) +
        beliefMods.crashRiskBias +
        beliefMods.rewardRiskBias +
        lowEnergyHeuristicRisk +
        withdrawalHeuristicRisk +
        vicariousRewardCaution;

      summary =
        lowEnergyHeuristicRisk >= 0.08
          ? "3s outlook: learned rule flags low-energy dopamine crash"
          : tolerance >= 32 || energy < 38
            ? "3s outlook: tolerance rebound & energy/DA crash"
            : "3s outlook: brief DA spike, rising tolerance cost";
      return buildForesightResult(
        step1,
        step2,
        structuralHazard,
        clamp(somatic.unease + vicarious.caution * 0.35, 0, 1),
        summary
      );
    }

    case "seek_chaotic":
    case "engage_chaotic": {
      const mem = targetNode ? nodeMemory[targetNode.id] : undefined;
      const knownTrap = Boolean(mem?.flaggedAsTrap);
      const priorHits = mem?.painfulContacts ?? 0;

      // Step 1 (0 -> 1.5s): deceptive familiar soothing masks the impending delayed spike
      energy = clamp(
        energy - travelEnergyStep1 - 2.6 - imminentFalloutStep1Energy,
        0,
        100
      );
      stress = clamp(
        stress - 3.0 + somatic.unease * 6.5 + imminentFalloutStep1Stress,
        0,
        100
      );
      dopamine = clamp(dopamine + 4.8, 0, 100);
      const step1: ForesightStepSnapshot = {
        timeSeconds: dt1,
        energy,
        stress,
        tolerance,
        dopamine,
      };

      // Step 2 (1.5 -> 3.0s): masked-trigger delayed fallout hits (~1.9s)
      // Learned masked-trap recognition & vicarious peer crash observations let Rational spot traps BEFORE contact
      const baseFalloutScale = knownTrap
        ? 1.0
        : priorHits >= 1
          ? 0.72
          : somatic.unease > 0.22
            ? 0.52
            : 0.26;
      const expectedFalloutScale = clamp(
        Math.max(
          baseFalloutScale,
          0.26 + heuristicMods.trapRecognition * 0.64,
          0.26 + vicarious.caution * 0.58
        ),
        0.26,
        1.0
      );
      const step2StressJump =
        22 * expectedFalloutScale * stressSensitivity +
        somatic.unease * 9 +
        vicarious.caution * 8;
      const step2EnergyDrop = 13 * expectedFalloutScale + 2.8;

      energy = clamp(energy - step2EnergyDrop - imminentFalloutStep2Energy, 0, 100);
      stress = clamp(stress + step2StressJump + imminentFalloutStep2Stress, 0, 100);
      dopamine = clamp(dopamine - 6.5 * expectedFalloutScale, 6, 100);
      const step2: ForesightStepSnapshot = {
        timeSeconds: FORESIGHT_HORIZON_SECONDS,
        energy,
        stress,
        tolerance,
        dopamine,
      };

      structuralHazard =
        (knownTrap
          ? 0.56
          : priorHits >= 1
            ? 0.38
            : somatic.unease > 0.22
              ? 0.26
              : 0.14) +
        beliefMods.crashRiskBias +
        beliefMods.chaoticRiskBias +
        heuristicMods.trapRecognition * 0.28 +
        vicarious.caution * 0.24;

      summary = knownTrap
        ? "3s outlook: known masked trap — delayed stress & energy crash"
        : heuristicMods.trapRecognition >= 0.32
          ? "3s outlook: learned heuristic spots masked-trap danger before contact"
          : vicarious.caution >= 0.24
            ? "3s outlook: peer crashed here — vicarious caution active"
            : priorHits >= 1
              ? "3s outlook: prior painful hit — delayed fallout likely"
              : somatic.unease > 0.22
                ? "3s outlook: negative somatic marker warns of unease"
                : "3s outlook: unverified allure with potential fallout";
      return buildForesightResult(
        step1,
        step2,
        structuralHazard,
        clamp(somatic.unease + vicarious.caution * 0.55, 0, 1),
        summary
      );
    }

    case "seek_domain":
    case "practice_domain": {
      const domain =
        targetDomain ??
        (targetNode && isDomainType(targetNode.type) ? targetNode.type : null);
      const skill = domain ? skills[domain] : 0;
      const domainBeliefCalm = domain ? beliefMods.domainAffinityBonus[domain] : 0;
      const practiceStep1 = Math.max(0, dt1 - travelSeconds);
      const practiceStep2 = Math.max(
        0,
        FORESIGHT_HORIZON_SECONDS - Math.max(dt1, travelSeconds)
      );

      if (skill >= FLOW_SKILL_THRESHOLD) {
        // Flow State: clean dopamine (0 tolerance), stress drops, mild energy expenditure
        energy = clamp(
          energy - travelEnergyStep1 * 0.65 - practiceStep1 * 1.1 - imminentFalloutStep1Energy,
          0,
          100
        );
        stress = clamp(
          stress - practiceStep1 * 8.0 - somatic.warmth * 3.0 - domainBeliefCalm * 2.5 + somatic.unease * 3.5 + imminentFalloutStep1Stress,
          0,
          100
        );
        tolerance = clamp(tolerance - practiceStep1 * 2.2, 0, 100);
        dopamine = clamp(dopamine + practiceStep1 * 9.5, 0, 88);
        const step1: ForesightStepSnapshot = {
          timeSeconds: dt1,
          energy,
          stress,
          tolerance,
          dopamine,
        };

        energy = clamp(
          energy - travelEnergyStep2 * 0.55 - practiceStep2 * 1.1 - imminentFalloutStep2Energy,
          0,
          100
        );
        stress = clamp(
          stress - practiceStep2 * 8.5 - somatic.warmth * 3.0 - domainBeliefCalm * 2.5 + somatic.unease * 3.0 + imminentFalloutStep2Stress,
          0,
          100
        );
        tolerance = clamp(tolerance - practiceStep2 * 2.4, 0, 100);
        dopamine = clamp(dopamine + practiceStep2 * 10.0, 0, 88);
        const step2: ForesightStepSnapshot = {
          timeSeconds: FORESIGHT_HORIZON_SECONDS,
          energy,
          stress,
          tolerance,
          dopamine,
        };

        const flowWithdrawalInsight =
          drives.tolerance >= 16 ? heuristicMods.flowStabilizesWithdrawal : 0;
        structuralHazard =
          -somatic.warmth * 0.08 -
          domainBeliefCalm * 0.06 -
          flowWithdrawalInsight * 0.08 +
          somatic.unease * 0.1 +
          vicarious.caution * 0.08 +
          beliefMods.crashRiskBias * 0.5 +
          moodDomainRiskBias * 0.6;
        summary =
          flowWithdrawalInsight >= 0.3
            ? "3s outlook: learned insight — creative Flow stabilizes withdrawal"
            : somatic.warmth > 0.22
              ? "3s outlook: warm Flow anchor — clean DA, falling stress"
              : "3s outlook: clean Flow — steady focus, zero tolerance";
        return buildForesightResult(step1, step2, structuralHazard, somatic.unease, summary);
      }

      if (skill < FRUSTRATION_SKILL_THRESHOLD) {
        // Early learning friction (< 20 skill): rises stress slightly while building competence
        energy = clamp(
          energy - travelEnergyStep1 * 0.7 - practiceStep1 * 1.9 - imminentFalloutStep1Energy,
          0,
          100
        );
        stress = clamp(
          stress + practiceStep1 * 4.4 * stressSensitivity + somatic.unease * 4.0 + imminentFalloutStep1Stress,
          0,
          100
        );
        tolerance = clamp(tolerance - 1.4, 0, 100);
        dopamine = clamp(dopamine - 2.0, 6, 100);
        const step1: ForesightStepSnapshot = {
          timeSeconds: dt1,
          energy,
          stress,
          tolerance,
          dopamine,
        };

        energy = clamp(
          energy - travelEnergyStep2 * 0.65 - practiceStep2 * 1.9 - imminentFalloutStep2Energy,
          0,
          100
        );
        stress = clamp(
          stress + practiceStep2 * 4.4 * stressSensitivity + somatic.unease * 3.5 + imminentFalloutStep2Stress,
          0,
          100
        );
        tolerance = clamp(tolerance - 1.5, 0, 100);
        dopamine = clamp(dopamine - 1.8, 6, 100);
        const step2: ForesightStepSnapshot = {
          timeSeconds: FORESIGHT_HORIZON_SECONDS,
          energy,
          stress,
          tolerance,
          dopamine,
        };

        structuralHazard = 0.08 + moodDomainRiskBias;
        summary = "3s outlook: early learning friction before skill clicks";
        return buildForesightResult(step1, step2, structuralHazard, somatic.unease, summary);
      }

      // Intermediate mastery (20..34)
      energy = clamp(
        energy - travelEnergyStep1 * 0.65 - practiceStep1 * 1.65 - imminentFalloutStep1Energy,
        0,
        100
      );
      stress = clamp(
        stress - practiceStep1 * 1.6 + somatic.unease * 3.0 - somatic.warmth * 2.0 + imminentFalloutStep1Stress,
        0,
        100
      );
      tolerance = clamp(tolerance - 1.5, 0, 100);
      dopamine = clamp(dopamine + practiceStep1 * 3.2, 6, 68);
      const step1: ForesightStepSnapshot = {
        timeSeconds: dt1,
        energy,
        stress,
        tolerance,
        dopamine,
      };

      energy = clamp(
        energy - travelEnergyStep2 * 0.6 - practiceStep2 * 1.65 - imminentFalloutStep2Energy,
        0,
        100
      );
      stress = clamp(
        stress - practiceStep2 * 1.8 + somatic.unease * 2.5 - somatic.warmth * 2.0 + imminentFalloutStep2Stress,
        0,
        100
      );
      tolerance = clamp(tolerance - 1.6, 0, 100);
      dopamine = clamp(dopamine + practiceStep2 * 3.5, 6, 68);
      const step2: ForesightStepSnapshot = {
        timeSeconds: FORESIGHT_HORIZON_SECONDS,
        energy,
        stress,
        tolerance,
        dopamine,
      };

      structuralHazard = 0.03 - somatic.warmth * 0.04 + moodDomainRiskBias * 0.85;
      summary = "3s outlook: steady skill climb toward Flow State";
      return buildForesightResult(step1, step2, structuralHazard, somatic.unease, summary);
    }

    case "avoid_trap":
    case "social_drift": {
      energy = clamp(energy - 3.6 - imminentFalloutStep1Energy, 0, 100);
      stress = clamp(stress - 4.5 + imminentFalloutStep1Stress, 0, 100);
      tolerance = clamp(tolerance - 1.5, 0, 100);
      dopamine = clamp(dopamine - 2.0, 6, 100);
      const step1: ForesightStepSnapshot = {
        timeSeconds: dt1,
        energy,
        stress,
        tolerance,
        dopamine,
      };

      energy = clamp(energy - 3.2 - imminentFalloutStep2Energy, 0, 100);
      stress = clamp(stress - 6.0 + imminentFalloutStep2Stress, 0, 100);
      tolerance = clamp(tolerance - 1.5, 0, 100);
      dopamine = clamp(dopamine - 1.5, 6, 100);
      const step2: ForesightStepSnapshot = {
        timeSeconds: FORESIGHT_HORIZON_SECONDS,
        energy,
        stress,
        tolerance,
        dopamine,
      };

      structuralHazard = 0.02;
      summary = "3s outlook: increases distance from stress source";
      return buildForesightResult(step1, step2, structuralHazard, somatic.unease * 0.4, summary);
    }

    case "social_seek": {
      if (targetPeerTrust > 0.2) {
        // Approaching a trusted co-regulating peer eases stress over the 3-second horizon
        const sootheScale = clamp(targetPeerTrust, 0.2, 1);
        energy = clamp(
          energy - travelEnergyStep1 * 0.85 - imminentFalloutStep1Energy,
          0,
          100
        );
        stress = clamp(
          stress - 6.5 * sootheScale + somatic.unease * 3.0 + imminentFalloutStep1Stress,
          0,
          100
        );
        tolerance = clamp(tolerance - 1.4, 0, 100);
        dopamine = clamp(dopamine + 2.5 * sootheScale, 6, 100);
        const step1: ForesightStepSnapshot = {
          timeSeconds: dt1,
          energy,
          stress,
          tolerance,
          dopamine,
        };

        energy = clamp(
          energy - travelEnergyStep2 * 0.7 - imminentFalloutStep2Energy,
          0,
          100
        );
        stress = clamp(
          stress - 9.0 * sootheScale + somatic.unease * 2.5 + imminentFalloutStep2Stress,
          0,
          100
        );
        tolerance = clamp(tolerance - 1.4, 0, 100);
        dopamine = clamp(dopamine + 3.0 * sootheScale, 6, 100);
        const step2: ForesightStepSnapshot = {
          timeSeconds: FORESIGHT_HORIZON_SECONDS,
          energy,
          stress,
          tolerance,
          dopamine,
        };

        structuralHazard =
          0.02 - sootheScale * 0.05 + beliefMods.crashRiskBias * 0.5;
        summary = "3s outlook: trusted peer co-regulation lowers stress";
        return buildForesightResult(step1, step2, structuralHazard, somatic.unease, summary);
      }

      // Approaching a high-stress peer creates emotional contagion across the 3s window
      energy = clamp(
        energy - travelEnergyStep1 - 2.4 - imminentFalloutStep1Energy,
        0,
        100
      );
      stress = clamp(
        stress + 6.5 * stressSensitivity + somatic.unease * 5.0 + imminentFalloutStep1Stress,
        0,
        100
      );
      tolerance = clamp(tolerance - 1.0, 0, 100);
      dopamine = clamp(dopamine - 2.0, 6, 100);
      const step1: ForesightStepSnapshot = {
        timeSeconds: dt1,
        energy,
        stress,
        tolerance,
        dopamine,
      };

      energy = clamp(
        energy - travelEnergyStep2 - 3.0 - imminentFalloutStep2Energy,
        0,
        100
      );
      stress = clamp(
        stress + 8.5 * stressSensitivity + somatic.unease * 6.0 + imminentFalloutStep2Stress,
        0,
        100
      );
      tolerance = clamp(tolerance - 1.0, 0, 100);
      dopamine = clamp(dopamine - 3.0, 6, 100);
      const step2: ForesightStepSnapshot = {
        timeSeconds: FORESIGHT_HORIZON_SECONDS,
        energy,
        stress,
        tolerance,
        dopamine,
      };

      structuralHazard =
        0.34 +
        beliefMods.crashRiskBias +
        heuristicMods.peerStressBoundary * 0.2 +
        vicarious.caution * 0.14;
      summary =
        heuristicMods.peerStressBoundary >= 0.3
          ? "3s outlook: learned boundary flags peer stress contagion"
          : "3s outlook: stress contagion risk near agitated peer";
      return buildForesightResult(step1, step2, structuralHazard, somatic.unease, summary);
    }

    case "wander":
    default: {
      energy = clamp(energy - 2.6 - imminentFalloutStep1Energy, 0, 100);
      stress = clamp(
        stress - 1.2 + somatic.unease * 4.5 - somatic.warmth * 2.0 + imminentFalloutStep1Stress,
        0,
        100
      );
      tolerance = clamp(tolerance - 1.4, 0, 100);
      dopamine = clamp(dopamine - 2.2, 6, 100);
      const step1: ForesightStepSnapshot = {
        timeSeconds: dt1,
        energy,
        stress,
        tolerance,
        dopamine,
      };

      energy = clamp(energy - 2.6 - imminentFalloutStep2Energy, 0, 100);
      stress = clamp(
        stress - 1.2 + somatic.unease * 4.5 - somatic.warmth * 2.0 + imminentFalloutStep2Stress,
        0,
        100
      );
      tolerance = clamp(tolerance - 1.5, 0, 100);
      dopamine = clamp(dopamine - 1.8, 6, 100);
      const step2: ForesightStepSnapshot = {
        timeSeconds: FORESIGHT_HORIZON_SECONDS,
        energy,
        stress,
        tolerance,
        dopamine,
      };

      structuralHazard = 0.03;
      summary =
        somatic.unease > 0.25
          ? "3s outlook: lingering unease from nearby crash memory"
          : "3s outlook: low-risk ambient exploration";
      return buildForesightResult(step1, step2, structuralHazard, somatic.unease, summary);
    }
  }
}

function buildForesightResult(
  step1: ForesightStepSnapshot,
  step2: ForesightStepSnapshot,
  structuralHazard: number,
  somaticUnease: number,
  summary: string
): ActionForesight {
  // Worst-case energy & peak stress across the 2-step 3-second rollout
  const minEnergy = Math.min(step1.energy, step2.energy);
  const peakStress = Math.max(step1.stress, step2.stress);
  const peakTolerance = Math.max(step1.tolerance, step2.tolerance);

  // Energy collapse contribution [0..0.46]
  const energyRisk =
    minEnergy < 22
      ? 0.32 + ((22 - minEnergy) / 22) * 0.16
      : minEnergy < 45
        ? ((45 - minEnergy) / 23) * 0.24
        : 0;

  // Stress overload contribution [0..0.42]
  const stressRisk =
    peakStress > 72
      ? 0.28 + ((peakStress - 72) / 28) * 0.16
      : peakStress > 42
        ? ((peakStress - 42) / 30) * 0.22
        : 0;

  // Tolerance withdrawal & desensitization contribution [0..0.24]
  const toleranceRisk =
    peakTolerance > 24 ? ((peakTolerance - 24) / 76) * 0.24 : 0;

  // Spatial somatic marker unease contribution [0..0.18]
  const somaticRisk = clamp(somaticUnease, 0, 1) * 0.18;

  const crashRisk = clamp(
    structuralHazard + energyRisk + stressRisk + toleranceRisk + somaticRisk,
    0,
    1
  );

  return {
    horizonSeconds: FORESIGHT_HORIZON_SECONDS,
    step1,
    step2,
    predictedEnergy: step2.energy,
    predictedStress: step2.stress,
    predictedTolerance: step2.tolerance,
    predictedDopamine: step2.dopamine,
    crashRisk,
    predictedCrashRisk: Math.round(crashRisk * 100),
    summary,
  };
}

/**
 * Predictive Coding:
 * Records the entity's expected outcome (expectedDopamine, expectedStress) when committing
 * to a target. Impulse overrides and optimistic denial subtly inflate expected reward/relief,
 * producing authentic prediction errors when reality under-delivers or backfires.
 */
export function buildExpectedOutcome(params: {
  decision: MindDecision;
  drives: Drives;
  targetLabel: string;
  isOverride: boolean;
  dissonanceActive: boolean;
  timestamp: number;
}): ExpectedOutcome {
  const { decision, drives, targetLabel, isOverride, dissonanceActive, timestamp } =
    params;

  let expectedDopamine = decision.foresight.step1.dopamine;
  let expectedStress = decision.foresight.step1.stress;

  // Impulsive/self-deceptive commitments carry optimistic expectation bias (expecting a cleaner hit)
  if (
    decision.action === "seek_reward" ||
    decision.action === "consume_reward"
  ) {
    const optimism = dissonanceActive ? 14 : isOverride ? 9 : 3;
    expectedDopamine = clamp(expectedDopamine + optimism, 0, 100);
    expectedStress = clamp(expectedStress - (dissonanceActive ? 10 : isOverride ? 6 : 0), 0, 100);
  } else if (
    decision.action === "seek_chaotic" ||
    decision.action === "engage_chaotic"
  ) {
    // Chaotic allure deceives expectation toward soothing comfort before delayed fallout lands
    expectedDopamine = clamp(Math.max(expectedDopamine, drives.dopamine + 7), 0, 100);
    expectedStress = clamp(Math.min(expectedStress, drives.stress - 8), 0, 100);
  }

  return {
    targetNodeId: decision.targetNodeId,
    targetPeerId: decision.targetPeerId ?? null,
    targetLabel,
    action: decision.action,
    targetDomain: decision.targetDomain ?? null,
    expectedDopamine,
    expectedStress,
    baselineDopamine: drives.dopamine,
    baselineStress: drives.stress,
    committedAt: timestamp,
  };
}

export interface PredictionErrorEvaluation {
  /** Prediction error magnitude [0..100] */
  predictionError: number;
  /** Signed dopamine surprise (actual - expected) */
  dopamineError: number;
  /** Signed stress surprise (actual - expected; positive means worse stress than expected) */
  stressError: number;
  /** Signed surprise valence [-1..1]: positive = better than expected, negative = worse */
  surpriseValence: number;
  /** True when predictionError >= HIGH_SURPRISE_THRESHOLD */
  highSurprise: boolean;
  /** Short human-readable description of the expectation mismatch */
  summary: string;
}

/**
 * Predictive Coding & Surprise:
 * Computes predictionError (0..100) between the committed `expectedOutcome` and the
 * actual physiological impact upon arrival/contact (or delayed betrayal fallout).
 */
export function computePredictionError(params: {
  expected: ExpectedOutcome;
  actualDopamine: number;
  actualStress: number;
}): PredictionErrorEvaluation {
  const { expected, actualDopamine, actualStress } = params;

  const dopamineError = actualDopamine - expected.expectedDopamine;
  const stressError = actualStress - expected.expectedStress;

  // Weight both dopamine shortfall/surplus and unexpected stress spikes into a 0..100 error score
  const predictionError = clamp(
    Math.round(Math.abs(dopamineError) * 1.45 + Math.abs(stressError) * 1.65),
    0,
    100
  );

  // Positive valence = more dopamine and/or less stress than expected
  const surpriseValence = clamp((dopamineError - stressError) / 34, -1, 1);
  const highSurprise = predictionError >= HIGH_SURPRISE_THRESHOLD;

  let summary: string;
  if (surpriseValence > 0.22) {
    summary =
      dopamineError >= Math.abs(stressError)
        ? `Pleasant surprise at ${expected.targetLabel}: +${Math.round(dopamineError)} DA above expectation`
        : `Pleasant relief at ${expected.targetLabel}: ${Math.round(-stressError)} less stress than expected`;
  } else if (stressError >= 10 && dopamineError <= -8) {
    summary = `Sharp mismatch at ${expected.targetLabel}: +${Math.round(stressError)} unexpected stress, ${Math.round(dopamineError)} DA`;
  } else if (stressError >= 8) {
    summary = `Unexpected stress (+${Math.round(stressError)}) at ${expected.targetLabel}`;
  } else if (dopamineError <= -8) {
    summary = `Underwhelming hit (${Math.round(dopamineError)} DA vs expected) at ${expected.targetLabel}`;
  } else {
    summary = `Outcome at ${expected.targetLabel} matched expectation`;
  }

  return {
    predictionError,
    dopamineError,
    stressError,
    surpriseValence,
    highSurprise,
    summary,
  };
}
