export type NeuralLayer = "sensory" | "limbic" | "prefrontal" | "intent";

export type NeuronId =
  // Sensory Layer (8)
  | "s_energy_low"
  | "s_stress_raw"
  | "s_dopamine_cue"
  | "s_chaotic_allure"
  | "s_domain_novelty"
  | "s_somatic_unease"
  | "s_somatic_warmth"
  | "s_social_signal"
  // Limbic Layer (7)
  | "l_craving"
  | "l_fear_threat"
  | "l_comfort_seek"
  | "l_curiosity"
  | "l_frustration"
  | "l_trauma_echo"
  | "l_reward_expect"
  // Prefrontal Layer (7)
  | "p_foresight"
  | "p_inhibition"
  | "p_self_awareness"
  | "p_working_rules"
  | "p_surprise_gate"
  | "p_focus_flow"
  | "p_recovery_plan"
  // Intent Layer (6)
  | "i_seek_reward"
  | "i_seek_chaotic"
  | "i_inhibit_impulse"
  | "i_creative_flow"
  | "i_rest_consolidate"
  | "i_avoid_hazard";

export interface NeuronNode {
  id: NeuronId;
  label: string;
  layer: NeuralLayer;
  /** Continuous activation [0..1] */
  activation: number;
  /** Baseline intrinsic excitability bias [-0.4..0.4] */
  bias: number;
  /** Membrane leak / persistence factor [0..1] */
  leak: number;
}

export type SynapseTag = "baseline" | "trauma" | "sprouted";

export interface NeuralSynapse {
  id: string;
  from: NeuronId;
  to: NeuronId;
  /** Synaptic efficacy [-1.4..1.4] (positive excitatory, negative inhibitory) */
  weight: number;
  /** Plasticity / mutability [0.05..1.0] */
  plasticity: number;
  /** Age of synapse in simulation seconds */
  age: number;
  /** Cumulative co-activation fire count */
  fireCount: number;
  /** Structural origin tag for regeneration & trauma dampening */
  tag?: SynapseTag;
}

export interface Neuromodulators {
  /** Dopamine [0..1]: boosts reward drive, curiosity & learning salience */
  dopamine: number;
  /** Cortisol [0..1]: stress + allostatic load; amplifies limbic reactivity & dampens PFC */
  cortisol: number;
  /** Serotonin [0..1]: calm/flow stability; boosts prefrontal inhibition & regeneration */
  serotonin: number;
}

export interface NeuralSensoryInput {
  energyLow: number;
  stressRaw: number;
  dopamineCue: number;
  chaoticAllure: number;
  domainNovelty: number;
  somaticUnease: number;
  somaticWarmth: number;
  socialSignal: number;
  /** Top-down cognitive context nudges */
  foresightRisk: number;
  selfAwareness: number;
  learnedRuleSupport: number;
  predictionError: number;
  frustration: number;
  flowEngagement: number;
  allostaticLoad: number;
}

export interface NeuralIntentReadout {
  /** Continuous intent activations [0..1] */
  seekReward: number;
  seekChaotic: number;
  inhibitImpulse: number;
  creativeFlow: number;
  restConsolidate: number;
  avoidHazard: number;
  /** Derived signed biases applied inside brain.ts */
  rewardBias: number;
  chaoticBias: number;
  inhibitionStrength: number;
  creativeFlowDrive: number;
  restDrive: number;
  hazardAvoidance: number;
}

export type DominantPathwayKind =
  | "habit"
  | "inhibition"
  | "flow"
  | "trauma"
  | "avoidance"
  | "recovery";

export interface DominantPathwaySummary {
  synapseId: string;
  from: NeuronId;
  to: NeuronId;
  fromLabel: string;
  toLabel: string;
  /** Human-readable pathway string, e.g. "Stress → Craving" */
  label: string;
  weight: number;
  fireCount: number;
  kind: DominantPathwayKind;
}

export type RegenerationStatus =
  | "stable"
  | "consolidating"
  | "flow_genesis"
  | "stressed";

export interface NeuralTelemetry {
  /** Composite structural health score [0..100] */
  neuralHealth: number;
  /** Active synapse count */
  synapseCount: number;
  /** Active neurogenesis rate indicator [0..100] */
  neurogenesisRate: number;
  /** Cumulative weak/noisy synapses pruned */
  prunedCount: number;
  /** Cumulative new exploratory synapses sprouted */
  sproutedCount: number;
  /** Cumulative trauma dampening ticks/events */
  traumaDampened: number;
  /** Average trauma pathway strength [0..1] */
  traumaWeightAvg: number;
  /** Current structural regeneration mode */
  regenerationStatus: RegenerationStatus;
  /** Strongest active strengthened pathway */
  dominantPathway: DominantPathwaySummary | null;
  /** Secondary contrasting pathway (e.g., strongest prefrontal vs limbic) */
  counterPathway: DominantPathwaySummary | null;
  /** Latest neuromodulator snapshot */
  modulators: Neuromodulators;
  /** Most recent notable structural rewiring note */
  lastStructuralEvent: string | null;
}

export interface NeuralNetworkState {
  neurons: Record<NeuronId, NeuronNode>;
  synapses: NeuralSynapse[];
  modulators: Neuromodulators;
  readout: NeuralIntentReadout;
  /** Regeneration & structural metrics */
  neuralHealth: number;
  neurogenesisRate: number;
  prunedCount: number;
  sproutedCount: number;
  traumaDampened: number;
  regenerationStatus: RegenerationStatus;
  regenerationAccum: number;
  lastStructuralEvent: string | null;
  nextSynapseSeq: number;
}
