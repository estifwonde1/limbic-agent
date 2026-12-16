import {
  MAX_SYNAPSE_WEIGHT,
  MIN_SYNAPSE_WEIGHT,
  NEURON_LABEL_MAP,
} from "./network";
import type { NeuralNetworkState, NeuralSynapse, NeuronId } from "./types";

/** Weak/noisy synapses below this absolute weight are pruned during regeneration */
export const SYNAPSE_PRUNE_WEIGHT_THRESHOLD = 0.05;
/** Minimum age (seconds) before a freshly sprouted synapse is eligible for pruning */
export const MIN_SYNAPSE_AGE_FOR_PRUNE = 4.0;
/** Maximum total active synapses maintained by autonomous synaptogenesis */
export const MAX_ACTIVE_SYNAPSES = 64;

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

interface ExploratorySproutCandidate {
  from: NeuronId;
  to: NeuronId;
  initialWeight: number;
}

/**
 * Candidate exploratory synapses sprouted by autonomous synaptogenesis during
 * Rest Consolidation or low-stress Flow — linking Prefrontal & Curiosity neurons
 * to Creative/Flow and executive Inhibition pathways.
 */
const SYNAPTOGENESIS_CANDIDATES: readonly ExploratorySproutCandidate[] = [
  { from: "p_self_awareness", to: "i_creative_flow", initialWeight: 0.24 },
  { from: "p_foresight", to: "i_creative_flow", initialWeight: 0.22 },
  { from: "p_working_rules", to: "p_focus_flow", initialWeight: 0.25 },
  { from: "p_working_rules", to: "i_creative_flow", initialWeight: 0.22 },
  { from: "l_curiosity", to: "p_self_awareness", initialWeight: 0.21 },
  { from: "l_curiosity", to: "p_foresight", initialWeight: 0.2 },
  { from: "s_domain_novelty", to: "i_creative_flow", initialWeight: 0.23 },
  { from: "s_somatic_warmth", to: "i_creative_flow", initialWeight: 0.25 },
  { from: "s_somatic_warmth", to: "p_inhibition", initialWeight: 0.21 },
  { from: "p_recovery_plan", to: "p_focus_flow", initialWeight: 0.2 },
  { from: "p_recovery_plan", to: "i_inhibit_impulse", initialWeight: 0.22 },
  { from: "p_surprise_gate", to: "l_curiosity", initialWeight: 0.24 },
  { from: "p_surprise_gate", to: "p_focus_flow", initialWeight: 0.21 },
  { from: "p_focus_flow", to: "i_inhibit_impulse", initialWeight: 0.24 },
  { from: "p_self_awareness", to: "p_recovery_plan", initialWeight: 0.22 },
  { from: "l_curiosity", to: "p_working_rules", initialWeight: 0.19 },
];

/**
 * Occasional noisy stress-drift candidates formed during prolonged high-cortisol stress
 * (giving rest consolidation genuine noisy synapses to prune cleanly!).
 */
const STRESS_NOISE_CANDIDATES: readonly ExploratorySproutCandidate[] = [
  { from: "s_stress_raw", to: "i_seek_reward", initialWeight: 0.042 },
  { from: "s_chaotic_allure", to: "l_craving", initialWeight: 0.044 },
  { from: "l_frustration", to: "i_seek_chaotic", initialWeight: 0.04 },
  { from: "s_social_signal", to: "l_craving", initialWeight: 0.038 },
  { from: "l_comfort_seek", to: "i_seek_reward", initialWeight: 0.043 },
];

export interface RegenerationInput {
  dt: number;
  consolidating: boolean;
  isResting: boolean;
  inFlowState: boolean;
  stress: number;
  allostaticLoad: number;
  allostaticBurnout: boolean;
  selfAwareness: number;
  random?: () => number;
}

export interface RegenerationResult {
  prunedThisTick: number;
  sproutedSynapse: NeuralSynapse | null;
  traumaDampenedAmount: number;
  eventSummary: string | null;
}

function hasSynapse(
  synapses: NeuralSynapse[],
  from: NeuronId,
  to: NeuronId
): boolean {
  return synapses.some((s) => s.from === from && s.to === to);
}

/**
 * Autonomous Neurogenesis & Synaptic Regeneration:
 * Tracks `neuralHealth`, `synapseCount`, `neurogenesisRate`, and `prunedCount`.
 * - When resting/consolidating or in low-stress Flow:
 *   1. Prunes weak/noisy synapses (|weight| < 0.05) and clears low-fire clutter.
 *   2. Gradually dampens hyper-reactive trauma pathways (`tag === "trauma"`).
 *   3. Sprouts new exploratory synapses (synaptogenesis) linking Prefrontal &
 *      Curiosity neurons to Creative/Flow and Inhibition intents.
 */
export function runStructuralRegeneration(
  network: NeuralNetworkState,
  input: RegenerationInput
): RegenerationResult {
  const {
    dt,
    consolidating,
    isResting,
    inFlowState,
    stress,
    allostaticLoad,
    allostaticBurnout,
    selfAwareness,
    random = Math.random,
  } = input;

  if (dt <= 0) {
    return {
      prunedThisTick: 0,
      sproutedSynapse: null,
      traumaDampenedAmount: 0,
      eventSummary: null,
    };
  }

  const mods = network.modulators;
  const lowStressFlow = inFlowState && stress < 40 && !allostaticBurnout;
  const calmResting = consolidating || (isResting && stress < 44);
  const highStressStrain = stress >= 62 || allostaticLoad >= 60 || allostaticBurnout;

  let prunedThisTick = 0;
  let sproutedSynapse: NeuralSynapse | null = null;
  let traumaDampenedAmount = 0;
  let eventSummary: string | null = null;

  if (consolidating || calmResting || lowStressFlow) {
    network.regenerationStatus = consolidating
      ? "consolidating"
      : lowStressFlow
        ? "flow_genesis"
        : "consolidating";

    const modeIntensity = consolidating ? 1.0 : lowStressFlow ? 0.82 : 0.55;
    const serotoninFactor = 0.6 + mods.serotonin * 0.7;
    const awarenessFactor = 0.7 + clamp(selfAwareness / 100, 0, 1) * 0.5;

    // Live neurogenesis rate indicator [0..100]
    network.neurogenesisRate = clamp(
      (34 + modeIntensity * 42) * serotoninFactor * (1 - mods.cortisol * 0.45),
      10,
      100
    );

    // 1. Gradually dampen hyper-reactive trauma pathways & gently fade weak noisy synapses
    const surviving: NeuralSynapse[] = [];
    for (const syn of network.synapses) {
      // Dampen hyper-reactive trauma pathways toward healthy calm baseline
      if (syn.tag === "trauma" && syn.weight > 0.22) {
        const dampen = 0.045 * modeIntensity * serotoninFactor * dt;
        const prev = syn.weight;
        syn.weight = Math.max(0.18, syn.weight - dampen);
        traumaDampenedAmount += prev - syn.weight;
      }

      // Gently nudge weak / unused noisy traces toward pruning threshold during sleep/rest consolidation
      if (
        syn.age >= MIN_SYNAPSE_AGE_FOR_PRUNE &&
        Math.abs(syn.weight) < 0.14 &&
        (syn.fireCount < 8 || Math.abs(syn.weight) < 0.08)
      ) {
        const fade = 0.055 * modeIntensity * dt;
        syn.weight =
          Math.sign(syn.weight) * Math.max(0, Math.abs(syn.weight) - fade);
      }

      // Prune weak/noisy synapses (|weight| < 0.05)
      if (
        syn.age >= MIN_SYNAPSE_AGE_FOR_PRUNE &&
        Math.abs(syn.weight) < SYNAPSE_PRUNE_WEIGHT_THRESHOLD
      ) {
        prunedThisTick += 1;
        network.prunedCount += 1;
        continue;
      }

      surviving.push(syn);
    }
    network.synapses = surviving;

    if (traumaDampenedAmount > 0.004) {
      network.traumaDampened += 1;
    }

    // 2. Autonomous Synaptogenesis: sprout new exploratory synapses linking Prefrontal & Curiosity -> Flow/Control
    const sproutRate = 0.24 * modeIntensity * serotoninFactor * awarenessFactor;
    network.regenerationAccum += sproutRate * dt;

    if (
      network.regenerationAccum >= 1.0 &&
      network.synapses.length < MAX_ACTIVE_SYNAPSES
    ) {
      network.regenerationAccum -= 1.0;

      const available = SYNAPTOGENESIS_CANDIDATES.filter(
        (c) => !hasSynapse(network.synapses, c.from, c.to)
      );
      if (available.length > 0) {
        const pick = available[Math.floor(random() * available.length)];
        const created: NeuralSynapse = {
          id: `syn-${network.nextSynapseSeq++}`,
          from: pick.from,
          to: pick.to,
          weight: clamp(
            pick.initialWeight + (random() - 0.5) * 0.04,
            MIN_SYNAPSE_WEIGHT,
            MAX_SYNAPSE_WEIGHT
          ),
          plasticity: 0.94,
          age: 0,
          fireCount: 0,
          tag: "sprouted",
        };
        network.synapses.push(created);
        network.sproutedCount += 1;
        sproutedSynapse = created;
        const fromLabel = NEURON_LABEL_MAP[created.from] ?? created.from;
        const toLabel = NEURON_LABEL_MAP[created.to] ?? created.to;
        eventSummary = `Sprouted ${fromLabel} → ${toLabel}`;
        network.lastStructuralEvent = eventSummary;
      }
    }

    if (!eventSummary && prunedThisTick > 0) {
      eventSummary = `Pruned ${prunedThisTick} weak ${
        prunedThisTick === 1 ? "synapse" : "synapses"
      }`;
      network.lastStructuralEvent = eventSummary;
    } else if (!eventSummary && traumaDampenedAmount > 0.008 && !network.lastStructuralEvent) {
      network.lastStructuralEvent = "Dampening trauma pathways";
    }
  } else if (highStressStrain) {
    network.regenerationStatus = "stressed";
    network.neurogenesisRate = clamp(
      network.neurogenesisRate - 28 * dt,
      0,
      100
    );
    network.regenerationAccum = Math.max(0, network.regenerationAccum - 0.12 * dt);

    // Chronic cortisol/allostatic strain can occasionally seed weak noisy stress traces (< 0.05)
    // which later get cleanly pruned during Rest Consolidation!
    if (
      network.synapses.length < MAX_ACTIVE_SYNAPSES &&
      stress >= 68 &&
      random() < 0.05 * dt
    ) {
      const availableNoise = STRESS_NOISE_CANDIDATES.filter(
        (c) => !hasSynapse(network.synapses, c.from, c.to)
      );
      if (availableNoise.length > 0) {
        const pick = availableNoise[Math.floor(random() * availableNoise.length)];
        network.synapses.push({
          id: `syn-${network.nextSynapseSeq++}`,
          from: pick.from,
          to: pick.to,
          weight: pick.initialWeight,
          plasticity: 0.65,
          age: 5.0,
          fireCount: 0,
          tag: "baseline",
        });
      }
    }
  } else {
    network.regenerationStatus = "stable";
    network.neurogenesisRate = clamp(
      network.neurogenesisRate - 14 * dt,
      0,
      100
    );
  }

  // 3. Recompute composite `neuralHealth` [0..100]
  let pfcStrength = 0;
  let limbicTraumaStrength = 0;
  let noisyCount = 0;
  for (const syn of network.synapses) {
    const preLayer = network.neurons[syn.from].layer;
    if (preLayer === "prefrontal" && Math.abs(syn.weight) > 0.15) {
      pfcStrength += Math.abs(syn.weight);
    }
    if (syn.tag === "trauma" && syn.weight > 0.2) {
      limbicTraumaStrength += syn.weight;
    }
    if (Math.abs(syn.weight) < SYNAPSE_PRUNE_WEIGHT_THRESHOLD) {
      noisyCount += 1;
    }
  }

  const pfcRatio = clamp(pfcStrength / 9.5, 0, 1);
  const traumaPenalty = clamp(limbicTraumaStrength * 9.5, 0, 28);
  const noisePenalty = clamp(noisyCount * 3.5, 0, 15);
  const cortisolPenalty = clamp(mods.cortisol * 24 + (allostaticBurnout ? 12 : 0), 0, 34);
  const genesisBonus = clamp(
    network.sproutedCount * 1.4 + network.prunedCount * 0.8 + mods.serotonin * 16,
    0,
    24
  );

  const targetHealth = clamp(
    54 + pfcRatio * 34 + genesisBonus - traumaPenalty - noisePenalty - cortisolPenalty,
    12,
    100
  );
  network.neuralHealth = clamp(
    network.neuralHealth + (targetHealth - network.neuralHealth) * clamp(dt * 1.6, 0, 1),
    10,
    100
  );

  return {
    prunedThisTick,
    sproutedSynapse,
    traumaDampenedAmount,
    eventSummary,
  };
}
