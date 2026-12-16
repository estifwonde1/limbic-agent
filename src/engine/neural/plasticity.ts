import { MAX_SYNAPSE_WEIGHT, MIN_SYNAPSE_WEIGHT } from "./network";
import type { NeuralNetworkState, NeuronId } from "./types";

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

const LIMBIC_SEEK_TARGETS = new Set<NeuronId>([
  "i_seek_reward",
  "i_seek_chaotic",
  "l_craving",
  "l_trauma_echo",
]);

const PREFRONTAL_INHIBITION_TARGETS = new Set<NeuronId>([
  "p_inhibition",
  "i_inhibit_impulse",
  "p_foresight",
  "i_avoid_hazard",
]);

const CREATIVE_FLOW_TARGETS = new Set<NeuronId>([
  "p_focus_flow",
  "i_creative_flow",
]);

export interface HebbianPlasticityInput {
  /** Frame delta time in seconds */
  dt: number;
  /** Predictive coding surprise magnitude [0..100] */
  predictionError: number;
  /** Signed surprise polarity [-1..1] */
  surpriseValence: number;
  /** Emotional valence [-1..1] derived from emotion & inertia (positive = Flow/Happy, negative = Regret/Crash/Sad) */
  emotionalValence: number;
  /** True when Impulse overrode Rationality this tick */
  isOverride: boolean;
  /** True when Rational successfully inhibited a strong competing impulse */
  successfulInhibition: boolean;
  /** True when actively in Flow State */
  inFlowState: boolean;
  /** True when resting / consolidating */
  isResting: boolean;
  /** Entity self-awareness [0..100] */
  selfAwareness: number;
  /** True on an acute crash / regret / trap betrayal event tick */
  acuteAversiveEvent?: boolean;
}

export interface HebbianPlasticityResult {
  strengthenedCount: number;
  weakenedCount: number;
  totalDelta: number;
}

/**
 * Hebbian Learning & Habit Strengthening:
 * Implements "fire together, wire together" synaptic weight updates scaled by
 * prediction error (surprise) and emotional valence:
 * - Repeated impulsive overrides physically thicken Limbic -> Seek synapses.
 * - Successful executive inhibition thickens Prefrontal -> Inhibition pathways.
 * - Flow engagement strengthens Prefrontal / Curiosity -> Creative Flow pathways.
 * - High surprise + aversive fallout weakens betrayed Seek pathways (if aware) & sharpens Foresight/Avoidance.
 */
export function applyHebbianPlasticity(
  network: NeuralNetworkState,
  input: HebbianPlasticityInput
): HebbianPlasticityResult {
  const {
    dt,
    predictionError,
    surpriseValence,
    emotionalValence,
    isOverride,
    successfulInhibition,
    inFlowState,
    isResting,
    selfAwareness,
    acuteAversiveEvent = false,
  } = input;

  if (dt <= 0 || network.synapses.length === 0) {
    return { strengthenedCount: 0, weakenedCount: 0, totalDelta: 0 };
  }

  const neurons = network.neurons;
  const mods = network.modulators;

  // Prediction error sharply accelerates synaptic plasticity (neuromodulatory surprise gate)
  const surpriseGain = 1 + (clamp(predictionError, 0, 100) / 100) * 1.55;
  // Dopamine & serotonin together determine baseline plasticity window
  const baseLr = 0.042 * (0.72 + mods.dopamine * 0.42 + mods.serotonin * 0.24);
  const awarenessNorm = clamp(selfAwareness / 100, 0, 1);

  let strengthenedCount = 0;
  let weakenedCount = 0;
  let totalDelta = 0;

  for (const syn of network.synapses) {
    syn.age += dt;

    const pre = neurons[syn.from];
    const post = neurons[syn.to];
    const preAct = pre.activation;
    const postAct = post.activation;
    const coActivation = preAct * postAct;

    if (preAct >= 0.38 && postAct >= 0.38) {
      syn.fireCount += 1;
    }

    const fromLimbicOrSensory =
      pre.layer === "limbic" || pre.layer === "sensory";
    const fromPrefrontal = pre.layer === "prefrontal";
    const toSeek = LIMBIC_SEEK_TARGETS.has(syn.to);
    const toInhibition = PREFRONTAL_INHIBITION_TARGETS.has(syn.to);
    const toFlow = CREATIVE_FLOW_TARGETS.has(syn.to);
    const isInhibitorySynapse = syn.weight < 0;

    let delta = 0;

    // 1. Classic Hebbian co-activation term (centered so quiet synapses gently drift, active ones wire)
    if (coActivation > 0.14) {
      const valenceScale = 0.75 + Math.abs(emotionalValence) * 0.55;
      const sign = isInhibitorySynapse ? -1 : 1;

      if (fromLimbicOrSensory && toSeek) {
        if (isOverride) {
          // Impulsive override loop physically thickens Limbic -> Seek habit synapses!
          const habitBoost = 1.45 + mods.dopamine * 0.55 + mods.cortisol * 0.3;
          delta +=
            sign *
            baseLr *
            coActivation *
            syn.plasticity *
            surpriseGain *
            habitBoost *
            dt;
        } else if (acuteAversiveEvent || (predictionError >= 30 && surpriseValence < -0.15)) {
          // Betrayed expectation / regret applies anti-Hebbian weakening when self-aware
          delta -=
            sign *
            baseLr *
            coActivation *
            syn.plasticity *
            surpriseGain *
            (0.65 + awarenessNorm * 1.1) *
            dt;
        } else if (successfulInhibition && !isInhibitorySynapse) {
          // Resisting the urge gently erodes the unrewarded Limbic -> Seek pathway
          delta -=
            baseLr * 0.35 * preAct * syn.plasticity * (0.5 + awarenessNorm * 0.7) * dt;
        }
      } else if (fromPrefrontal && toInhibition) {
        if (successfulInhibition) {
          // Successful inhibition thickens Prefrontal -> Inhibition pathways!
          const controlBoost = 1.6 + mods.serotonin * 0.45 + awarenessNorm * 0.4;
          delta +=
            sign *
            baseLr *
            coActivation *
            syn.plasticity *
            surpriseGain *
            controlBoost *
            dt;
        } else if (acuteAversiveEvent && awarenessNorm >= 0.3) {
          // Regret/betrayal with awareness strengthens Foresight -> Avoidance/Inhibition
          delta +=
            sign *
            baseLr *
            coActivation *
            syn.plasticity *
            surpriseGain *
            1.25 *
            dt;
        } else if (emotionalValence > 0) {
          delta +=
            sign *
            baseLr *
            0.35 *
            coActivation *
            syn.plasticity *
            valenceScale *
            dt;
        }
      } else if (fromPrefrontal && isInhibitorySynapse && toSeek) {
        // Top-down prefrontal inhibitory brakes (negative weights) deepen on successful inhibition
        if (successfulInhibition) {
          delta -=
            baseLr *
            1.45 *
            coActivation *
            syn.plasticity *
            surpriseGain *
            (0.8 + mods.serotonin * 0.4) *
            dt;
        }
      } else if (toFlow) {
        if (inFlowState || (predictionError >= 30 && surpriseValence > 0.2)) {
          // Creative Flow & positive surprise strongly thicken Flow & sprouted exploratory synapses
          const flowBoost =
            1.55 +
            mods.serotonin * 0.4 +
            (syn.tag === "sprouted" ? 0.5 : 0);
          delta +=
            sign *
            baseLr *
            coActivation *
            syn.plasticity *
            surpriseGain *
            flowBoost *
            dt;
        } else if (emotionalValence >= 0) {
          delta +=
            sign * baseLr * 0.4 * coActivation * syn.plasticity * valenceScale * dt;
        }
      } else if (syn.to === "i_rest_consolidate" || syn.to === "p_recovery_plan") {
        if (isResting && emotionalValence >= -0.1) {
          delta += sign * baseLr * 0.65 * coActivation * syn.plasticity * dt;
        }
      } else {
        // General sensory/associative Hebbian coupling modulated by valence & surprise
        const polarity =
          emotionalValence >= -0.25 ? 1 : pre.layer === "prefrontal" ? 0.65 : -0.35;
        delta +=
          sign *
          polarity *
          baseLr *
          0.45 *
          coActivation *
          syn.plasticity *
          (1 + (predictionError / 100) * 0.7) *
          dt;
      }
    } else if (!isResting && Math.abs(syn.weight) > 0.02) {
      // Gentle synaptic homeostatic decay on idle synapses (keeps weights bounded & lets unused noise fade)
      const idleDecay = 0.0045 * syn.plasticity * dt;
      delta -= Math.sign(syn.weight) * Math.min(Math.abs(syn.weight), idleDecay);
    }

    if (delta !== 0) {
      // Soft saturation near weight ceilings to preserve stability
      const headroom =
        delta > 0
          ? clamp(1 - syn.weight / MAX_SYNAPSE_WEIGHT, 0.12, 1.2)
          : clamp(1 - syn.weight / MIN_SYNAPSE_WEIGHT, 0.12, 1.2);
      const effectiveDelta = delta * headroom;
      syn.weight = clamp(
        syn.weight + effectiveDelta,
        MIN_SYNAPSE_WEIGHT,
        MAX_SYNAPSE_WEIGHT
      );
      totalDelta += Math.abs(effectiveDelta);
      if (effectiveDelta > 0.0001) strengthenedCount += 1;
      else if (effectiveDelta < -0.0001) weakenedCount += 1;

      // Newly sprouted synapses gradually stabilize plasticity as they wire in
      if (syn.tag === "sprouted" && syn.plasticity > 0.62) {
        syn.plasticity = clamp(syn.plasticity - 0.015 * dt, 0.62, 1.0);
      }
    }
  }

  return { strengthenedCount, weakenedCount, totalDelta };
}
