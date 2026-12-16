import { computeBeliefModifiers, getTopCoreBelief } from "./beliefs";
import { HIGH_SURPRISE_THRESHOLD } from "./foresight";
import { formatMemoryTriggerLabel } from "./memory";
import type {
  ArbitrationResult,
  CoreSelfBelief,
  DefenseMechanismState,
  DelayedTriggerEffect,
  Drives,
  EmotionalAppraisal,
  LifeStage,
  NodeMemoryEntry,
  PassionDomain,
  PrimaryEmotion,
  RelationshipMemory,
  ScheduledRegretSpike,
  SkillSet,
  SocialState,
  SomaticFieldSample,
  UpbringingArchetype,
} from "./types";

export const PRIMARY_EMOTIONS: PrimaryEmotion[] = [
  "in_flow",
  "torn",
  "anxious",
  "confused",
  "sad",
  "numb",
  "happy",
];

export const EMOTION_LABELS: Record<PrimaryEmotion, string> = {
  happy: "Happy",
  sad: "Sad",
  confused: "Confused",
  torn: "Torn",
  anxious: "Anxious",
  in_flow: "In Flow",
  numb: "Numb",
};

const DOMAIN_NAMES: Record<PassionDomain, string> = {
  art: "Art",
  science: "Science",
  rhythm: "Rhythm",
};

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export interface EmotionalAppraisalInput {
  drives: Drives;
  arbitration: ArbitrationResult;
  somaticSample: SomaticFieldSample;
  nodeMemory: Record<string, NodeMemoryEntry>;
  delayedEffects: DelayedTriggerEffect[];
  scheduledRegretSpikes: ScheduledRegretSpike[];
  socialState: SocialState;
  regret: number;
  selfAwareness: number;
  emotionalInertia: number;
  corePassion: PassionDomain | null;
  skills: SkillSet;
  upbringing: UpbringingArchetype;
  coreBeliefs?: CoreSelfBelief[];
  defenseMechanism?: DefenseMechanismState;
  relationships?: Record<string, RelationshipMemory>;
  previousEmotion?: PrimaryEmotion;
  /** Active predictive coding error [0..100] */
  predictionError?: number;
  /** Signed surprise polarity [-1..1] */
  surpriseValence?: number;
  /** Concise predictive coding surprise summary */
  surpriseSummary?: string | null;
  /** Slow-accumulating physiological wear-and-tear [0..100] */
  allostaticLoad?: number;
  /** True when high allostatic load has triggered sudden 'numb' burnout until cleared */
  allostaticBurnout?: boolean;
  /** True when resting calmly in offline memory consolidation mode */
  consolidating?: boolean;
  /** Developmental awakening stage */
  lifeStage?: LifeStage;
  /** Average environmental familiarity [0..1] */
  averageFamiliarity?: number;
}

/**
 * Emotional Appraisal Engine:
 * Derives a primary emotional state ('happy' | 'sad' | 'confused' | 'torn' | 'anxious' | 'in_flow' | 'numb')
 * with intensity (0..100) and a short internal reason string from the entity's drives,
 * episodic/spatial memory triggers, and Rational-vs-Impulse decision conflict.
 */
export function appraiseEmotion(
  input: EmotionalAppraisalInput
): EmotionalAppraisal {
  const {
    drives,
    arbitration,
    somaticSample,
    nodeMemory,
    delayedEffects,
    scheduledRegretSpikes,
    socialState,
    regret,
    selfAwareness,
    emotionalInertia,
    corePassion,
    skills,
    coreBeliefs = [],
    defenseMechanism,
    relationships = {},
    previousEmotion,
    predictionError = 0,
    surpriseValence = 0,
    surpriseSummary = null,
    allostaticLoad = 0,
    allostaticBurnout = false,
    consolidating = false,
    lifeStage = "autonomous",
    averageFamiliarity = 1,
  } = input;

  // Developmental Awakening & Orienting stages: stillness & unfamiliarity produce 'confused' appraisal
  if (lifeStage === "awakening") {
    const scores: Record<PrimaryEmotion, number> = {
      in_flow: 0,
      torn: 8,
      anxious: Math.round(clamp(drives.stress * 0.45, 0, 34)),
      confused: 78,
      sad: 6,
      numb: 10,
      happy: 14,
    };
    return {
      primary: "confused",
      intensity: 78,
      reason: "Registering internal state... everything is unfamiliar.",
      secondary: null,
      scores,
    };
  }

  if (lifeStage === "orienting") {
    const orientConfused = Math.round(clamp(72 - averageFamiliarity * 20, 56, 74));
    const orientAnxious = Math.round(clamp(drives.stress * 0.48, 0, 42));
    const scores: Record<PrimaryEmotion, number> = {
      in_flow: 0,
      torn: 12,
      anxious: orientAnxious,
      confused: orientConfused,
      sad: 6,
      numb: 8,
      happy: 18,
    };
    return {
      primary: "confused",
      intensity: orientConfused,
      reason:
        "Orienting in stillness — scanning unfamiliar shapes from a distance.",
      secondary: orientAnxious >= 35 ? "anxious" : null,
      scores,
    };
  }

  const highSurprise = predictionError >= HIGH_SURPRISE_THRESHOLD;
  const positiveSurprise = highSurprise && surpriseValence > 0.2;
  const aversiveSurprise = highSurprise && surpriseValence <= 0.2;

  const beliefMods = computeBeliefModifiers(coreBeliefs, drives);
  const topBelief = getTopCoreBelief(coreBeliefs);
  const activeDefense = defenseMechanism?.active ?? "none";
  const defenseStrength = defenseMechanism?.intensity ?? 0;

  // Check if nearest peer has a strong positive or negative relational trust memory
  const nearestRel = socialState.nearestPeerId
    ? relationships[socialState.nearestPeerId]
    : undefined;
  const nearTrustedPeer = Boolean(nearestRel && nearestRel.trust >= 0.25);
  const nearDistrustedPeer = Boolean(nearestRel && nearestRel.trust <= -0.22);

  const {
    rational,
    impulse,
    isOverride,
    hesitating,
    scoreGap,
    dissonanceActive,
    patternTensionActive,
    tensionNodeLabel,
    flowActive,
    flowDomain,
    frustrationActive,
    withdrawalActive,
    dopamineEfficiency,
    impulseCrashRisk,
  } = arbitration;

  const mindsConflict =
    rational.action !== impulse.action ||
    rational.targetNodeId !== impulse.targetNodeId;

  const reasons: Record<PrimaryEmotion, string> = {
    in_flow: "Deeply absorbed in craft.",
    torn: "Rationality and impulse are pulling in opposite directions.",
    anxious: "Tension rising under stress and looming risk.",
    confused: "Conflicting internal signals with no clear anchor.",
    sad: "Weighed down by regret and depleted mood.",
    numb: "Blunted responsiveness from high tolerance or fatigue.",
    happy: "Balanced energy and steady mood.",
  };

  // 1. IN FLOW — Active domain Flow State (>= 35 skill), amplified by Core Passion & warm Flow anchors
  let inFlowScore = 0;
  if (flowActive && flowDomain) {
    const skill = skills[flowDomain];
    const masteryBonus = clamp((skill - 35) * 0.45, 0, 26);
    const coreBonus = corePassion === flowDomain ? 12 : 0;
    const anchorBonus = somaticSample.warmth * 12;
    const calmBonus = drives.stress < 35 ? (35 - drives.stress) * 0.25 : 0;
    inFlowScore = clamp(
      62 +
        masteryBonus +
        coreBonus +
        anchorBonus +
        calmBonus +
        beliefMods.inFlowBias +
        (activeDefense === "hyperfixation" ? 8 * defenseStrength : 0) -
        drives.stress * 0.18,
      48,
      100
    );

    const dName = DOMAIN_NAMES[flowDomain];
    if (corePassion === flowDomain) {
      reasons.in_flow = `Deep ${dName} Core Passion flow — clean dopamine, mind unified.`;
    } else if (somaticSample.warmth > 0.25) {
      reasons.in_flow = `Warm Flow anchor reinforcing ${dName} focus with calm clarity.`;
    } else {
      reasons.in_flow = `Absorbed in ${dName} Flow — clean focus dissolving stress.`;
    }
  } else if (
    somaticSample.warmth > 0.45 &&
    arbitration.chosen.action === "seek_domain" &&
    drives.stress < 40
  ) {
    inFlowScore = clamp(24 + somaticSample.warmth * 22, 0, 46);
    reasons.in_flow = "Pulled back toward a familiar warm Flow anchor.";
  }

  // Predictive coding positive surprise spikes in_flow appraisal!
  if (positiveSurprise) {
    const surpriseInFlow = clamp(
      52 + (predictionError - HIGH_SURPRISE_THRESHOLD) * 0.65 + surpriseValence * 18,
      52,
      96
    );
    if (surpriseInFlow > inFlowScore) {
      inFlowScore = surpriseInFlow;
      reasons.in_flow =
        surpriseSummary ??
        `Pleasant prediction breakthrough (${Math.round(predictionError)}% surprise) — locked into Flow.`;
    }
  }
  if (allostaticBurnout) {
    inFlowScore = clamp(inFlowScore - 26, 0, 100);
  }

  // 2. TORN — Active deliberation/hesitation, high-risk self-deception, or trap pattern tension
  let tornScore = 0;
  if (hesitating) {
    const closeness = clamp(1 - scoreGap / 12, 0, 1);
    tornScore += 58 + closeness * 24 + (patternTensionActive ? 10 : 0);
  }
  if (dissonanceActive) {
    tornScore = Math.max(
      tornScore,
      56 + clamp((impulseCrashRisk - 0.6) * 75, 0, 30) + (selfAwareness / 100) * 12
    );
  }
  if (patternTensionActive) {
    tornScore = Math.max(tornScore, 50 + (isOverride ? 18 : 10) + drives.stress * 0.16);
  }
  if (mindsConflict && !hesitating && scoreGap <= 18 && Math.max(rational.score, impulse.score) >= 34) {
    tornScore = Math.max(tornScore, 42 + (18 - scoreGap) * 1.4);
  }
  if (scheduledRegretSpikes.length > 0 && isOverride) {
    tornScore += 8;
  }
  if (activeDefense === "rebellion") {
    tornScore += 14 * defenseStrength;
  } else if (activeDefense === "denial") {
    tornScore += 8 * defenseStrength;
  }
  tornScore = clamp(
    tornScore + beliefMods.tornBias - (allostaticBurnout ? 18 : 0),
    0,
    100
  );

  if (hesitating) {
    reasons.torn = `Hesitating between Rational and Impulse (±${Math.round(scoreGap)} pts).`;
  } else if (activeDefense === "rebellion") {
    reasons.torn =
      "Rebellion defense active — pushing back against rational restraint to assert autonomy.";
  } else if (dissonanceActive) {
    reasons.torn = `Self-deception override despite ${Math.round(impulseCrashRisk * 100)}% crash risk.`;
  } else if (patternTensionActive && tensionNodeLabel) {
    reasons.torn = `Drawn toward ${tensionNodeLabel} even while remembering it is a trap.`;
  } else if (mindsConflict) {
    reasons.torn = "Competing rational goals and impulsive cravings creating inner friction.";
  }

  // 3. ANXIOUS — Elevated stress, negative somatic markers (crash/trap memory), withdrawal, delayed spikes, crowding
  const uneaseDrive = somaticSample.unease * 62;
  const stressDrive = drives.stress > 26 ? (drives.stress - 26) * 1.08 : 0;
  const withdrawalDrive = withdrawalActive ? 22 + drives.tolerance * 0.24 : 0;
  const delayedDrive = delayedEffects.length > 0 ? 22 : 0;
  const crowdDrive =
    socialState.activeReaction === "crowded"
      ? 30
      : socialState.activeReaction === "contagion"
        ? 18
        : 0;
  const riskDread =
    !flowActive && impulseCrashRisk > 0.6 && !isOverride
      ? (impulseCrashRisk - 0.55) * 28
      : 0;

  const anxiousScore = clamp(
    stressDrive +
      uneaseDrive * 0.85 +
      withdrawalDrive * 0.6 +
      delayedDrive +
      crowdDrive +
      riskDread +
      beliefMods.anxiousBias +
      (nearDistrustedPeer ? 12 : 0) +
      (activeDefense === "withdrawal" ? 8 * defenseStrength : 0) -
      (allostaticBurnout ? 14 : 0) -
      somaticSample.warmth * 10 -
      (nearTrustedPeer ? 8 : 0),
    0,
    100
  );

  if (
    nearDistrustedPeer &&
    nearestRel &&
    socialState.nearbyPeerCount > 0 &&
    stressDrive < 42
  ) {
    reasons.anxious = `Tense near distrusted peer ${
      nearestRel.peerName ?? nearestRel.peerId
    } (past stress trigger).`;
  } else if (
    somaticSample.unease >= 0.28 &&
    somaticSample.nearestNegative &&
    uneaseDrive >= stressDrive * 0.75
  ) {
    const trigLabel = formatMemoryTriggerLabel(
      somaticSample.nearestNegative.triggerType
    );
    reasons.anxious = `Somatic unease near ${trigLabel.toLowerCase()} memory; vigilance spiking.`;
  } else if (socialState.activeReaction === "crowded") {
    reasons.anxious = "Crowded by nearby peers; tension climbing and seeking distance.";
  } else if (withdrawalActive) {
    reasons.anxious = `Tolerance withdrawal (${Math.round(drives.tolerance)}%) driving restless stress.`;
  } else if (delayedEffects.length > 0) {
    reasons.anxious = "Unsettled after chaotic contact — tension building beneath the surface.";
  } else if (drives.stress >= 55) {
    reasons.anxious = `Stress elevated (${Math.round(drives.stress)}%), straining executive control.`;
  } else if (topBelief && topBelief.biasKind === "calm_fragility") {
    reasons.anxious = `Core belief ("${topBelief.statement}") keeps guard raised.`;
  } else {
    reasons.anxious = "Anticipating crash fallout and bracing against discomfort.";
  }

  // 4. CONFUSED — Early learning friction, contradictory somatic cues, unflagged chaotic ambiguity, foggy wandering
  const mixedSomatic =
    somaticSample.unease > 0.16 && somaticSample.warmth > 0.16
      ? (somaticSample.unease + somaticSample.warmth) * 46
      : 0;
  const frustConfusion = frustrationActive
    ? 44 + drives.stress * 0.24 + (100 - selfAwareness) * 0.14
    : 0;

  const targetMem = impulse.targetNodeId ? nodeMemory[impulse.targetNodeId] : undefined;
  const ambiguousTrap =
    targetMem &&
    targetMem.nodeType === "chaotic" &&
    targetMem.painfulContacts === 1 &&
    !targetMem.flaggedAsTrap
      ? 48
      : 0;

  const aimlessDrift =
    arbitration.chosen.action === "wander" &&
    drives.curiosity > 56 &&
    drives.boredom > 44 &&
    selfAwareness < 48
      ? 36 + (drives.curiosity - 50) * 0.45
      : 0;

  const lowConfidenceConflict =
    mindsConflict &&
    Math.max(rational.score, impulse.score) < 38 &&
    scoreGap <= 16
      ? 42
      : 0;

  // Predictive coding aversive/unexpected surprise immediately spikes confused appraisal
  const surpriseConfusion = aversiveSurprise
    ? clamp(54 + (predictionError - HIGH_SURPRISE_THRESHOLD) * 0.72, 54, 96)
    : 0;

  // Unfamiliarity confusion during tentative/early autonomous exploration fades as familiarity grows
  const unfamiliarityConfusion =
    lifeStage === "tentative"
      ? clamp((1 - averageFamiliarity) * 58, 16, 58)
      : averageFamiliarity < 0.35
        ? clamp((0.35 - averageFamiliarity) * 65, 0, 26)
        : 0;

  const confusedScore = clamp(
    Math.max(
      mixedSomatic,
      frustConfusion,
      ambiguousTrap,
      aimlessDrift,
      lowConfidenceConflict,
      surpriseConfusion,
      unfamiliarityConfusion
    ) +
      (hesitating && selfAwareness < 40 ? 14 : 0),
    0,
    100
  );

  if (
    surpriseConfusion > 0 &&
    surpriseConfusion >=
      Math.max(
        mixedSomatic,
        frustConfusion,
        ambiguousTrap,
        aimlessDrift,
        unfamiliarityConfusion
      )
  ) {
    reasons.confused =
      surpriseSummary ??
      `High prediction error (${Math.round(predictionError)}%) — actual outcome violated expectation.`;
  } else if (
    unfamiliarityConfusion >=
      Math.max(mixedSomatic, frustConfusion, ambiguousTrap, aimlessDrift) &&
    unfamiliarityConfusion >= 24
  ) {
    reasons.confused =
      "Exploring unfamiliar surroundings — cautiously testing unknown stimuli.";
  } else if (mixedSomatic >= Math.max(frustConfusion, ambiguousTrap, aimlessDrift)) {
    reasons.confused =
      "Mixed spatial memories — both somatic unease and Flow warmth linger here.";
  } else if (ambiguousTrap >= Math.max(frustConfusion, aimlessDrift) && targetMem) {
    reasons.confused = `${targetMem.label} felt comforting yet stung once; unsure whether to trust it.`;
  } else if (frustConfusion >= aimlessDrift && frustrationActive) {
    reasons.confused =
      "Early learning friction (<20 skill) — effort feels unrewarding before patterns click.";
  } else if (aimlessDrift > 0) {
    reasons.confused =
      "Restless curiosity without a clear anchor or direction to commit to.";
  } else {
    reasons.confused = "Weak, competing pulls leaving the next step unclear.";
  }

  // 5. SAD — Regret spikes, post-crash emotional dip, negative inertia, low dopamine/energy aftermath
  const regretWeight = regret * 0.95;
  const inertiaDip = emotionalInertia < -0.1 ? -emotionalInertia * 48 : 0;
  const lowDopamineDip = drives.dopamine < 36 ? (36 - drives.dopamine) * 0.85 : 0;
  const lowEnergyDip = drives.energy < 34 ? (34 - drives.energy) * 0.55 : 0;
  const crashMemoryWeight =
    somaticSample.nearestNegative &&
    (somaticSample.nearestNegative.triggerType === "regret" ||
      somaticSample.nearestNegative.triggerType === "crash")
      ? somaticSample.unease * 22
      : 0;

  const sadScore = clamp(
    regretWeight * 0.72 +
      inertiaDip * 0.62 +
      lowDopamineDip * 0.55 +
      lowEnergyDip * 0.35 +
      crashMemoryWeight +
      beliefMods.sadBias -
      (flowActive ? 25 : 0),
    0,
    100
  );

  if (regret >= 24) {
    reasons.sad = `Regret weighing heavily (${Math.round(regret)}%) after crashing from an override.`;
  } else if (emotionalInertia < -0.22) {
    reasons.sad = "Heavy emotional hangover following recent crash fallout.";
  } else if (drives.dopamine < 30 && drives.energy < 38) {
    reasons.sad = "Drained energy and low dopamine after the rush faded.";
  } else {
    reasons.sad = "Low spirits lingering from negative memories and depletion.";
  }

  // 6. NUMB — High tolerance desensitization (anhedonia), deep boredom/habituation, or burnout flatness
  const toleranceBlunt =
    drives.tolerance >= 36
      ? (drives.tolerance - 26) * 0.95 + (1 - dopamineEfficiency) * 34
      : 0;
  const boredomFlatness =
    drives.boredom >= 58 && drives.curiosity <= 36
      ? (drives.boredom - 50) * 0.85 + (36 - drives.curiosity) * 0.45
      : 0;
  const burnoutFlatness =
    drives.energy < 24 && drives.willpower < 34 && drives.dopamine < 36
      ? 52 + (24 - drives.energy) * 0.9
      : 0;
  const allostaticNumbDrive = allostaticBurnout
    ? clamp(86 + (allostaticLoad - 38) * 0.24, 86, 100)
    : allostaticLoad >= 45
      ? (allostaticLoad - 40) * 0.8
      : 0;

  const numbScore = clamp(
    Math.max(toleranceBlunt, boredomFlatness, burnoutFlatness, allostaticNumbDrive) +
      (drives.boredom > 65 ? 8 : 0) +
      (activeDefense === "withdrawal" ? 12 * defenseStrength : 0) +
      (activeDefense === "denial" ? 8 * defenseStrength : 0) -
      (flowActive && !allostaticBurnout ? 35 : 0) -
      (hesitating && !allostaticBurnout ? 14 : 0),
    0,
    100
  );

  if (allostaticBurnout) {
    reasons.numb = `Allostatic overload (${Math.round(allostaticLoad)}%) — sudden numb burnout until rest clears load.`;
  } else if (
    allostaticNumbDrive >= Math.max(toleranceBlunt, boredomFlatness, burnoutFlatness) &&
    allostaticLoad >= 45
  ) {
    reasons.numb = `Rising allostatic load (${Math.round(allostaticLoad)}%) from masking stress — emotional flatness setting in.`;
  } else if (activeDefense === "withdrawal" && defenseStrength >= 0.45 && toleranceBlunt < 35) {
    reasons.numb = "Withdrawal defense active — shutting down engagement to stay guarded.";
  } else if (toleranceBlunt >= Math.max(boredomFlatness, burnoutFlatness) && drives.tolerance >= 36) {
    reasons.numb = `High tolerance (${Math.round(drives.tolerance)}%) blunting reward returns to ${Math.round(
      dopamineEfficiency * 100
    )}%.`;
  } else if (burnoutFlatness >= boredomFlatness && burnoutFlatness > 0) {
    reasons.numb = "Exhausted burnout — energy, willpower, and drive all running hollow.";
  } else {
    reasons.numb = `Deep boredom (${Math.round(drives.boredom)}%) and habituation flattening motivation.`;
  }

  // 7. HAPPY — Healthy energy, low stress, clean dopamine, positive inertia, warm anchor, social co-regulation
  const wellnessBase =
    drives.energy * 0.36 +
    (100 - drives.stress) * 0.34 +
    clamp(drives.dopamine, 0, 80) * 0.25;
  const positiveInertiaBoost = emotionalInertia > 0 ? emotionalInertia * 24 : 0;
  const warmAnchorBoost = somaticSample.warmth * 18;
  const coRegBoost =
    socialState.activeReaction === "soothed" ||
    socialState.activeReaction === "co_regulating"
      ? 14
      : 0;
  const happyPenalties =
    regret * 0.42 +
    drives.tolerance * 0.25 +
    somaticSample.unease * 28 +
    (drives.boredom > 62 ? (drives.boredom - 62) * 0.45 : 0) +
    (frustrationActive ? 18 : 0) +
    (withdrawalActive ? 22 : 0) +
    (hesitating ? 15 : 0);

  const happyScore = clamp(
    wellnessBase * 0.72 +
      positiveInertiaBoost +
      warmAnchorBoost +
      coRegBoost +
      beliefMods.happyBias +
      (nearTrustedPeer ? 8 : 0) -
      happyPenalties,
    0,
    100
  );

  if (consolidating && !allostaticBurnout && drives.stress < 42) {
    reasons.happy = "Quiet rest consolidation — clearing wear-and-tear and integrating lessons.";
  } else if (nearTrustedPeer && nearestRel && drives.stress < 48) {
    reasons.happy = `Steady and reassured near trusted peer ${
      nearestRel.peerName ?? nearestRel.peerId
    }.`;
  } else if (
    socialState.activeReaction === "soothed" ||
    socialState.activeReaction === "co_regulating"
  ) {
    reasons.happy = "Soothed by Secure co-regulation; stress easing and mood steady.";
  } else if (somaticSample.warmth > 0.22) {
    reasons.happy = "Near a warm Flow anchor — calm, energized, and clear-headed.";
  } else if (arbitration.chosen.action === "rest" && drives.stress < 45) {
    reasons.happy = "Recovering calmly in comfort with steady stamina and low tension.";
  } else if (drives.dopamine >= 52 && drives.stress < 35) {
    reasons.happy = "Healthy energy and buoyant dopamine keeping outlook bright.";
  } else {
    reasons.happy = "Balanced drives and calm mental clarity.";
  }

  // During sudden allostatic 'numb' burnout, emotional flatness blunts acute arousal so 'numb' wins decisively
  const burnoutCeiling = allostaticBurnout ? 74 : 100;
  const rawScores: Record<PrimaryEmotion, number> = {
    in_flow: Math.min(burnoutCeiling, Math.round(inFlowScore)),
    torn: Math.min(burnoutCeiling, Math.round(tornScore)),
    anxious: Math.min(burnoutCeiling, Math.round(anxiousScore)),
    confused: Math.min(burnoutCeiling, Math.round(confusedScore)),
    sad: Math.min(burnoutCeiling, Math.round(sadScore)),
    numb: Math.round(numbScore),
    happy: Math.min(burnoutCeiling, Math.round(happyScore)),
  };

  // Gentle hysteresis (+5) prevents jittery frame-to-frame flips between near-tied emotions
  // while letting sharp states (in_flow, hesitating torn, high surprise, allostatic numb burnout) win immediately.
  const ranked = PRIMARY_EMOTIONS.map((emotion) => {
    const hysteresis =
      previousEmotion === emotion &&
      !(flowActive && emotion !== "in_flow") &&
      !(hesitating && emotion !== "torn") &&
      !(aversiveSurprise && emotion !== "confused") &&
      !(positiveSurprise && emotion !== "in_flow") &&
      !(allostaticBurnout && emotion !== "numb")
        ? 5
        : 0;
    return {
      emotion,
      raw: rawScores[emotion],
      effective: rawScores[emotion] + hysteresis,
    };
  }).sort((a, b) => b.effective - a.effective);

  const winner = ranked[0];
  const runnerUp = ranked[1];

  const primary = winner.emotion;
  const intensity = clamp(Math.round(winner.raw), 10, 100);
  const secondary =
    runnerUp && runnerUp.raw >= 35 && winner.raw - runnerUp.raw <= 18
      ? runnerUp.emotion
      : null;

  return {
    primary,
    intensity,
    reason: reasons[primary],
    secondary,
    scores: rawScores,
  };
}
