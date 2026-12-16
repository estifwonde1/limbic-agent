import type { UpbringingArchetype } from "../types";
import type {
  DominantPathwayKind,
  DominantPathwaySummary,
  NeuralIntentReadout,
  NeuralLayer,
  NeuralNetworkState,
  NeuralSensoryInput,
  NeuralSynapse,
  NeuralTelemetry,
  Neuromodulators,
  NeuronId,
  NeuronNode,
  SynapseTag,
} from "./types";

export const NEURAL_PROPAGATION_STEPS = 3;
export const MAX_SYNAPSE_WEIGHT = 1.4;
export const MIN_SYNAPSE_WEIGHT = -1.4;

export interface NeuronSpec {
  id: NeuronId;
  label: string;
  layer: NeuralLayer;
  bias: number;
  leak: number;
}

/**
 * 28 specialized neurons across 4 hierarchical layers:
 * - Sensory (8)
 * - Limbic (7)
 * - Prefrontal (7)
 * - Intent (6)
 */
export const NEURON_SPECS: readonly NeuronSpec[] = [
  // Sensory Layer (8)
  { id: "s_energy_low", label: "Low Energy", layer: "sensory", bias: 0, leak: 0.25 },
  { id: "s_stress_raw", label: "Stress", layer: "sensory", bias: 0, leak: 0.25 },
  { id: "s_dopamine_cue", label: "DA Cue", layer: "sensory", bias: 0, leak: 0.2 },
  { id: "s_chaotic_allure", label: "Allure", layer: "sensory", bias: 0, leak: 0.2 },
  { id: "s_domain_novelty", label: "Novelty", layer: "sensory", bias: 0, leak: 0.25 },
  { id: "s_somatic_unease", label: "Unease", layer: "sensory", bias: 0, leak: 0.25 },
  { id: "s_somatic_warmth", label: "Flow Anchor", layer: "sensory", bias: 0, leak: 0.25 },
  { id: "s_social_signal", label: "Peer Cue", layer: "sensory", bias: 0, leak: 0.25 },

  // Limbic Layer (7)
  { id: "l_craving", label: "Craving", layer: "limbic", bias: -0.08, leak: 0.42 },
  { id: "l_fear_threat", label: "Vigilance", layer: "limbic", bias: -0.05, leak: 0.4 },
  { id: "l_comfort_seek", label: "Comfort", layer: "limbic", bias: -0.05, leak: 0.38 },
  { id: "l_curiosity", label: "Curiosity", layer: "limbic", bias: 0.04, leak: 0.4 },
  { id: "l_frustration", label: "Frustration", layer: "limbic", bias: -0.1, leak: 0.38 },
  { id: "l_trauma_echo", label: "Trauma Echo", layer: "limbic", bias: -0.12, leak: 0.5 },
  { id: "l_reward_expect", label: "Anticipation", layer: "limbic", bias: -0.06, leak: 0.38 },

  // Prefrontal Layer (7)
  { id: "p_foresight", label: "Foresight", layer: "prefrontal", bias: 0.05, leak: 0.42 },
  { id: "p_inhibition", label: "PFC Control", layer: "prefrontal", bias: 0.04, leak: 0.45 },
  { id: "p_self_awareness", label: "Awareness", layer: "prefrontal", bias: 0.05, leak: 0.45 },
  { id: "p_working_rules", label: "Rules", layer: "prefrontal", bias: 0.02, leak: 0.45 },
  { id: "p_surprise_gate", label: "Surprise", layer: "prefrontal", bias: -0.1, leak: 0.3 },
  { id: "p_focus_flow", label: "Flow Focus", layer: "prefrontal", bias: 0.02, leak: 0.45 },
  { id: "p_recovery_plan", label: "Recovery", layer: "prefrontal", bias: 0.0, leak: 0.42 },

  // Intent Layer (6)
  { id: "i_seek_reward", label: "Seek DA", layer: "intent", bias: -0.1, leak: 0.36 },
  { id: "i_seek_chaotic", label: "Seek Allure", layer: "intent", bias: -0.14, leak: 0.36 },
  { id: "i_inhibit_impulse", label: "Inhibition", layer: "intent", bias: 0.02, leak: 0.4 },
  { id: "i_creative_flow", label: "Creative Flow", layer: "intent", bias: 0.0, leak: 0.4 },
  { id: "i_rest_consolidate", label: "Rest", layer: "intent", bias: -0.06, leak: 0.4 },
  { id: "i_avoid_hazard", label: "Avoidance", layer: "intent", bias: -0.08, leak: 0.36 },
] as const;

export const NEURON_LABEL_MAP: Record<NeuronId, string> = NEURON_SPECS.reduce(
  (acc, spec) => {
    acc[spec.id] = spec.label;
    return acc;
  },
  {} as Record<NeuronId, string>
);

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-x));
}

interface SynapseBlueprint {
  from: NeuronId;
  to: NeuronId;
  weight: number;
  plasticity?: number;
  tag?: SynapseTag;
}

const BASELINE_SYNAPSES: readonly SynapseBlueprint[] = [
  // Sensory -> Limbic
  { from: "s_stress_raw", to: "l_craving", weight: 0.46, plasticity: 0.72 },
  { from: "s_dopamine_cue", to: "l_craving", weight: 0.58, plasticity: 0.78 },
  { from: "s_dopamine_cue", to: "l_reward_expect", weight: 0.62, plasticity: 0.7 },
  { from: "s_chaotic_allure", to: "l_comfort_seek", weight: 0.44, plasticity: 0.65 },
  { from: "s_chaotic_allure", to: "l_trauma_echo", weight: 0.42, plasticity: 0.7, tag: "trauma" },
  { from: "s_stress_raw", to: "l_trauma_echo", weight: 0.38, plasticity: 0.68, tag: "trauma" },
  { from: "s_somatic_unease", to: "l_fear_threat", weight: 0.65, plasticity: 0.6 },
  { from: "s_energy_low", to: "l_comfort_seek", weight: 0.62, plasticity: 0.55 },
  { from: "s_domain_novelty", to: "l_curiosity", weight: 0.64, plasticity: 0.72 },
  { from: "s_somatic_warmth", to: "l_curiosity", weight: 0.48, plasticity: 0.68 },
  { from: "s_stress_raw", to: "l_frustration", weight: 0.36, plasticity: 0.62 },
  { from: "s_social_signal", to: "l_fear_threat", weight: 0.24, plasticity: 0.6 },

  // Sensory -> Prefrontal
  { from: "s_somatic_unease", to: "p_foresight", weight: 0.54, plasticity: 0.72 },
  { from: "s_somatic_warmth", to: "p_focus_flow", weight: 0.56, plasticity: 0.75 },
  { from: "s_energy_low", to: "p_recovery_plan", weight: 0.68, plasticity: 0.6 },
  { from: "s_stress_raw", to: "p_recovery_plan", weight: 0.42, plasticity: 0.62 },
  { from: "s_domain_novelty", to: "p_focus_flow", weight: 0.38, plasticity: 0.75 },

  // Limbic -> Limbic & Prefrontal cross-talk
  { from: "l_frustration", to: "l_craving", weight: 0.44, plasticity: 0.74 },
  { from: "l_reward_expect", to: "l_craving", weight: 0.48, plasticity: 0.72 },
  { from: "l_trauma_echo", to: "l_comfort_seek", weight: 0.36, plasticity: 0.66, tag: "trauma" },
  { from: "l_curiosity", to: "p_focus_flow", weight: 0.46, plasticity: 0.8 },
  { from: "l_fear_threat", to: "p_foresight", weight: 0.42, plasticity: 0.65 },

  // Prefrontal -> Prefrontal & Top-down Limbic Suppression
  { from: "p_foresight", to: "p_inhibition", weight: 0.56, plasticity: 0.78 },
  { from: "p_self_awareness", to: "p_foresight", weight: 0.52, plasticity: 0.74 },
  { from: "p_self_awareness", to: "p_inhibition", weight: 0.48, plasticity: 0.75 },
  { from: "p_working_rules", to: "p_inhibition", weight: 0.62, plasticity: 0.8 },
  { from: "p_surprise_gate", to: "p_self_awareness", weight: 0.55, plasticity: 0.7 },
  { from: "p_surprise_gate", to: "p_foresight", weight: 0.46, plasticity: 0.72 },
  { from: "p_inhibition", to: "l_craving", weight: -0.52, plasticity: 0.76 },
  { from: "p_inhibition", to: "l_trauma_echo", weight: -0.38, plasticity: 0.72 },
  { from: "p_focus_flow", to: "l_craving", weight: -0.45, plasticity: 0.74 },
  { from: "p_focus_flow", to: "l_frustration", weight: -0.35, plasticity: 0.68 },

  // Limbic -> Intent (Habit / Impulse pathways)
  { from: "l_craving", to: "i_seek_reward", weight: 0.68, plasticity: 0.82 },
  { from: "l_reward_expect", to: "i_seek_reward", weight: 0.5, plasticity: 0.76 },
  { from: "l_trauma_echo", to: "i_seek_chaotic", weight: 0.54, plasticity: 0.76, tag: "trauma" },
  { from: "l_comfort_seek", to: "i_seek_chaotic", weight: 0.3, plasticity: 0.68 },
  { from: "l_comfort_seek", to: "i_rest_consolidate", weight: 0.52, plasticity: 0.62 },
  { from: "l_curiosity", to: "i_creative_flow", weight: 0.54, plasticity: 0.84 },
  { from: "l_fear_threat", to: "i_avoid_hazard", weight: 0.62, plasticity: 0.66 },

  // Prefrontal -> Intent (Executive Control, Flow & Recovery pathways)
  { from: "p_inhibition", to: "i_inhibit_impulse", weight: 0.72, plasticity: 0.82 },
  { from: "p_foresight", to: "i_inhibit_impulse", weight: 0.52, plasticity: 0.78 },
  { from: "p_working_rules", to: "i_inhibit_impulse", weight: 0.58, plasticity: 0.8 },
  { from: "p_foresight", to: "i_avoid_hazard", weight: 0.6, plasticity: 0.74 },
  { from: "p_focus_flow", to: "i_creative_flow", weight: 0.66, plasticity: 0.84 },
  { from: "p_recovery_plan", to: "i_rest_consolidate", weight: 0.7, plasticity: 0.66 },
  { from: "p_inhibition", to: "i_seek_reward", weight: -0.48, plasticity: 0.78 },
  { from: "p_inhibition", to: "i_seek_chaotic", weight: -0.44, plasticity: 0.76 },
];

function applyUpbringingWeights(
  synapses: NeuralSynapse[],
  upbringing: UpbringingArchetype
): void {
  const bump = (from: NeuronId, to: NeuronId, delta: number) => {
    const found = synapses.find((s) => s.from === from && s.to === to);
    if (found) {
      found.weight = clamp(
        found.weight + delta,
        MIN_SYNAPSE_WEIGHT,
        MAX_SYNAPSE_WEIGHT
      );
    }
  };

  if (upbringing === "chaotic") {
    bump("s_chaotic_allure", "l_trauma_echo", 0.34);
    bump("s_stress_raw", "l_trauma_echo", 0.32);
    bump("l_trauma_echo", "i_seek_chaotic", 0.34);
    bump("s_stress_raw", "l_craving", 0.16);
    bump("p_foresight", "p_inhibition", -0.14);
    bump("p_inhibition", "i_inhibit_impulse", -0.12);
  } else if (upbringing === "secure") {
    bump("p_foresight", "p_inhibition", 0.22);
    bump("p_inhibition", "i_inhibit_impulse", 0.18);
    bump("p_self_awareness", "p_foresight", 0.16);
    bump("s_chaotic_allure", "l_trauma_echo", -0.2);
    bump("l_trauma_echo", "i_seek_chaotic", -0.22);
    bump("l_curiosity", "i_creative_flow", 0.12);
  } else if (upbringing === "avoidant") {
    bump("s_somatic_unease", "l_fear_threat", 0.22);
    bump("s_social_signal", "l_fear_threat", 0.32);
    bump("l_fear_threat", "i_avoid_hazard", 0.22);
    bump("l_comfort_seek", "i_rest_consolidate", 0.14);
    bump("l_trauma_echo", "i_seek_chaotic", -0.16);
  } else if (upbringing === "strict") {
    bump("p_inhibition", "i_inhibit_impulse", 0.2);
    bump("p_working_rules", "p_inhibition", 0.14);
    bump("s_stress_raw", "l_frustration", 0.22);
    bump("l_frustration", "l_craving", 0.14);
    bump("p_focus_flow", "i_creative_flow", 0.1);
  }
}

export function createInitialNeuralNetwork(
  upbringing: UpbringingArchetype,
  random: () => number = Math.random
): NeuralNetworkState {
  const neurons = {} as Record<NeuronId, NeuronNode>;
  for (const spec of NEURON_SPECS) {
    neurons[spec.id] = {
      id: spec.id,
      label: spec.label,
      layer: spec.layer,
      activation: 0.15,
      bias: spec.bias,
      leak: spec.leak,
    };
  }

  let seq = 1;
  const synapses: NeuralSynapse[] = BASELINE_SYNAPSES.map((bp) => ({
    id: `syn-${seq++}`,
    from: bp.from,
    to: bp.to,
    weight: clamp(bp.weight, MIN_SYNAPSE_WEIGHT, MAX_SYNAPSE_WEIGHT),
    plasticity: bp.plasticity ?? 0.7,
    age: 10,
    fireCount: 0,
    tag: bp.tag ?? "baseline",
  }));

  applyUpbringingWeights(synapses, upbringing);

  // Apply ±20% initial neural synapse jitter on every birth/reset so every mind starts uniquely
  for (const syn of synapses) {
    const jitterScale = 1 + (random() * 2 - 1) * 0.2;
    syn.weight = clamp(
      syn.weight * jitterScale,
      MIN_SYNAPSE_WEIGHT,
      MAX_SYNAPSE_WEIGHT
    );
  }

  const initialModulators: Neuromodulators = {
    dopamine: 0.45,
    cortisol: 0.2,
    serotonin: 0.6,
  };

  const readout = computeIntentReadout(neurons);

  return {
    neurons,
    synapses,
    modulators: initialModulators,
    readout,
    neuralHealth: upbringing === "chaotic" ? 68 : upbringing === "secure" ? 86 : 76,
    neurogenesisRate: 0,
    prunedCount: 0,
    sproutedCount: 0,
    traumaDampened: 0,
    regenerationStatus: "stable",
    regenerationAccum: 0,
    lastStructuralEvent: null,
    nextSynapseSeq: seq,
  };
}

/**
 * Computes global neuromodulators (dopamine, cortisol, serotonin) in [0..1]
 * from live entity physiological drives and cognitive state.
 */
export function computeNeuromodulators(params: {
  dopamine: number;
  stress: number;
  energy: number;
  regret: number;
  allostaticLoad: number;
  inFlowState: boolean;
  consolidating: boolean;
}): Neuromodulators {
  const dopamine = clamp(params.dopamine / 100, 0, 1);
  const cortisol = clamp(
    (params.stress * 0.7 + params.allostaticLoad * 0.45) / 100,
    0,
    1
  );
  const serotonin = clamp(
    (params.energy * 0.32 +
      (100 - params.stress) * 0.34 +
      (100 - params.regret) * 0.16 +
      (params.inFlowState ? 18 : 0) +
      (params.consolidating ? 16 : 0) -
      params.allostaticLoad * 0.22) /
      100,
    0.08,
    1
  );

  return { dopamine, cortisol, serotonin };
}

function computeIntentReadout(
  neurons: Record<NeuronId, NeuronNode>
): NeuralIntentReadout {
  const seekReward = neurons.i_seek_reward.activation;
  const seekChaotic = neurons.i_seek_chaotic.activation;
  const inhibitImpulse = neurons.i_inhibit_impulse.activation;
  const creativeFlow = neurons.i_creative_flow.activation;
  const restConsolidate = neurons.i_rest_consolidate.activation;
  const avoidHazard = neurons.i_avoid_hazard.activation;

  const pInhibit = neurons.p_inhibition.activation;
  const pFlow = neurons.p_focus_flow.activation;

  return {
    seekReward,
    seekChaotic,
    inhibitImpulse,
    creativeFlow,
    restConsolidate,
    avoidHazard,
    rewardBias: clamp((seekReward - 0.35) * 18, -6, 12),
    chaoticBias: clamp((seekChaotic - 0.32) * 18, -6, 12),
    inhibitionStrength: clamp((inhibitImpulse * 0.6 + pInhibit * 0.4 - 0.3) * 22, -4, 15),
    creativeFlowDrive: clamp((creativeFlow * 0.6 + pFlow * 0.4 - 0.3) * 18, -3, 12),
    restDrive: clamp((restConsolidate - 0.35) * 15, -2, 10),
    hazardAvoidance: clamp((avoidHazard - 0.32) * 14, 0, 10),
  };
}

/**
 * Multi-step continuous activation propagation modulated by global neuromodulators
 * (dopamine, cortisol, serotonin). Runs `NEURAL_PROPAGATION_STEPS` (3) passes per tick.
 */
export function propagateNeuralNetwork(
  network: NeuralNetworkState,
  sensory: NeuralSensoryInput,
  modulators: Neuromodulators
): NeuralIntentReadout {
  network.modulators = { ...modulators };
  const neurons = network.neurons;

  // 1. Clamp sensory input neurons directly with leaky smoothing
  const setSensory = (id: NeuronId, raw: number) => {
    const n = neurons[id];
    const target = clamp(raw, 0, 1);
    n.activation = n.activation * n.leak + target * (1 - n.leak);
  };

  setSensory("s_energy_low", sensory.energyLow);
  setSensory("s_stress_raw", sensory.stressRaw);
  setSensory("s_dopamine_cue", sensory.dopamineCue);
  setSensory("s_chaotic_allure", sensory.chaoticAllure);
  setSensory("s_domain_novelty", sensory.domainNovelty);
  setSensory("s_somatic_unease", sensory.somaticUnease);
  setSensory("s_somatic_warmth", sensory.somaticWarmth);
  setSensory("s_social_signal", sensory.socialSignal);

  // External context drives onto specialized internal hubs
  const extBias: Partial<Record<NeuronId, number>> = {
    p_foresight: sensory.foresightRisk * 0.9,
    p_self_awareness: sensory.selfAwareness * 0.95,
    p_working_rules: sensory.learnedRuleSupport * 1.0,
    p_surprise_gate: sensory.predictionError * 1.2,
    l_frustration: sensory.frustration * 0.9,
    p_focus_flow: sensory.flowEngagement * 0.9,
    p_recovery_plan: sensory.allostaticLoad * 0.8,
  };

  // Global neuromodulator layer gain multipliers
  const limbicGain =
    1 + modulators.cortisol * 0.36 + modulators.dopamine * 0.2 - modulators.serotonin * 0.16;
  const prefrontalGain =
    1 + modulators.serotonin * 0.34 - modulators.cortisol * 0.28 + modulators.dopamine * 0.08;
  const intentGain = 1 + modulators.dopamine * 0.18 + modulators.serotonin * 0.08;

  // 2. Multi-step propagation (Sensory -> Limbic/Prefrontal -> Recurrent -> Intent)
  for (let step = 0; step < NEURAL_PROPAGATION_STEPS; step++) {
    const sums = {} as Record<NeuronId, number>;
    for (const spec of NEURON_SPECS) {
      sums[spec.id] = neurons[spec.id].bias + (extBias[spec.id] ?? 0);
    }

    for (const syn of network.synapses) {
      const pre = neurons[syn.from].activation;
      if (pre <= 0.005) continue;
      sums[syn.to] += pre * syn.weight;
    }

    for (const spec of NEURON_SPECS) {
      if (spec.layer === "sensory") continue;
      const n = neurons[spec.id];
      const gain =
        spec.layer === "limbic"
          ? limbicGain
          : spec.layer === "prefrontal"
            ? prefrontalGain
            : intentGain;
      // Smooth continuous activation centered so 0 input -> ~0.25 and strong excitation -> ~0.95
      const target = sigmoid((sums[spec.id] * gain - 0.42) * 2.35);
      n.activation = clamp(n.activation * n.leak + target * (1 - n.leak), 0, 1);
    }
  }

  const readout = computeIntentReadout(neurons);
  network.readout = readout;
  return readout;
}

function classifyPathwayKind(syn: NeuralSynapse): DominantPathwayKind {
  if (
    syn.tag === "trauma" ||
    syn.from === "l_trauma_echo" ||
    syn.to === "l_trauma_echo"
  ) {
    return "trauma";
  }
  if (syn.to === "i_seek_reward" || syn.to === "l_craving" || syn.to === "i_seek_chaotic") {
    return "habit";
  }
  if (syn.to === "i_inhibit_impulse" || syn.to === "p_inhibition") {
    return "inhibition";
  }
  if (syn.to === "i_creative_flow" || syn.to === "p_focus_flow") {
    return "flow";
  }
  if (syn.to === "i_avoid_hazard" || syn.to === "l_fear_threat") {
    return "avoidance";
  }
  return "recovery";
}

function toPathwaySummary(syn: NeuralSynapse): DominantPathwaySummary {
  const fromLabel = NEURON_LABEL_MAP[syn.from] ?? syn.from;
  const toLabel = NEURON_LABEL_MAP[syn.to] ?? syn.to;
  return {
    synapseId: syn.id,
    from: syn.from,
    to: syn.to,
    fromLabel,
    toLabel,
    label: `${fromLabel} → ${toLabel}`,
    weight: syn.weight,
    fireCount: syn.fireCount,
    kind: classifyPathwayKind(syn),
  };
}

/**
 * Produces compact diagnostics for MindInspector.tsx:
 * active synapse count, newly sprouted/pruned counts, dominant strengthened pathway,
 * counter-pathway, and overall neural health/regeneration status.
 */
export function summarizeNeuralTelemetry(
  network: NeuralNetworkState
): NeuralTelemetry {
  let traumaWeightSum = 0;
  let traumaSynCount = 0;

  let bestOverall: { syn: NeuralSynapse; score: number } | null = null;
  let bestPfc: { syn: NeuralSynapse; score: number } | null = null;
  let bestLimbic: { syn: NeuralSynapse; score: number } | null = null;

  for (const syn of network.synapses) {
    if (syn.weight <= 0.12) continue;
    const preAct = network.neurons[syn.from].activation;
    const postAct = network.neurons[syn.to].activation;
    const activityScore =
      syn.weight * (0.55 + preAct * postAct * 0.65) +
      Math.min(0.28, syn.fireCount * 0.0025);

    const kind = classifyPathwayKind(syn);
    if (kind === "trauma") {
      traumaWeightSum += syn.weight;
      traumaSynCount += 1;
    }

    if (!bestOverall || activityScore > bestOverall.score) {
      bestOverall = { syn, score: activityScore };
    }
    if (kind === "inhibition" || kind === "flow" || kind === "recovery") {
      if (!bestPfc || activityScore > bestPfc.score) {
        bestPfc = { syn, score: activityScore };
      }
    } else if (kind === "habit" || kind === "trauma") {
      if (!bestLimbic || activityScore > bestLimbic.score) {
        bestLimbic = { syn, score: activityScore };
      }
    }
  }

  const dominantPathway = bestOverall ? toPathwaySummary(bestOverall.syn) : null;
  let counterPathway: DominantPathwaySummary | null = null;
  if (dominantPathway) {
    const domIsLimbic =
      dominantPathway.kind === "habit" || dominantPathway.kind === "trauma";
    const candidate = domIsLimbic ? bestPfc : bestLimbic;
    if (candidate && candidate.syn.id !== dominantPathway.synapseId) {
      counterPathway = toPathwaySummary(candidate.syn);
    }
  }

  return {
    neuralHealth: Math.round(clamp(network.neuralHealth, 0, 100)),
    synapseCount: network.synapses.length,
    neurogenesisRate: Math.round(clamp(network.neurogenesisRate, 0, 100)),
    prunedCount: network.prunedCount,
    sproutedCount: network.sproutedCount,
    traumaDampened: network.traumaDampened,
    traumaWeightAvg:
      traumaSynCount > 0 ? clamp(traumaWeightSum / traumaSynCount, 0, 1.4) : 0,
    regenerationStatus: network.regenerationStatus,
    dominantPathway,
    counterPathway,
    modulators: { ...network.modulators },
    lastStructuralEvent: network.lastStructuralEvent,
  };
}

export function cloneNeuralNetworkState(
  network: NeuralNetworkState
): NeuralNetworkState {
  const clonedNeurons = {} as Record<NeuronId, NeuronNode>;
  for (const spec of NEURON_SPECS) {
    clonedNeurons[spec.id] = { ...network.neurons[spec.id] };
  }
  return {
    ...network,
    neurons: clonedNeurons,
    synapses: network.synapses.map((s) => ({ ...s })),
    modulators: { ...network.modulators },
    readout: { ...network.readout },
  };
}
