import type {
  NeuralIntentReadout,
  NeuralNetworkState,
  NeuralTelemetry,
} from "./neural/types";

export interface Vec2 {
  x: number;
  y: number;
}

export type PassionDomain = "art" | "science" | "rhythm";

export type NodeType =
  | "recharge"
  | "reward"
  | "chaotic"
  | PassionDomain;

export type LifeStage = "awakening" | "orienting" | "tentative" | "autonomous";

export type PerceivedNodeKind = NodeType | "unknown_stimulus";

export interface FamiliarityMap {
  /** Earned familiarity [0..1] per world node ID */
  nodes: Record<string, number>;
  /** Earned familiarity [0..1] per spatial sector key ("col:row") */
  sectors: Record<string, number>;
}

export interface PerceivedNode {
  node: WorldNode;
  /** Purely 'unknown_stimulus' until earned familiarity crosses recognition threshold */
  perceivedKind: PerceivedNodeKind;
  /** Earned familiarity [0..1] for this node */
  familiarity: number;
  /** Raw sensory intensity [0..1] derived from proximity and node intensity */
  rawIntensity: number;
  /** Distance from the entity to this node (px) */
  distance: number;
  /** Subjective label ("Unknown Stimulus" until recognized) */
  perceivedLabel: string;
}

export interface InteroceptionState {
  /** Internally sensed energy [0..100] */
  energySensed: number;
  /** Internally sensed stress [0..100] */
  stressSensed: number;
  /** Baseline internal pulse phase [0..1] */
  baselinePulse: number;
}

export type UpbringingArchetype = "secure" | "chaotic" | "avoidant" | "strict";

export interface SkillSet {
  art: number;
  science: number;
  rhythm: number;
}

export interface WorldNode {
  id: string;
  type: NodeType;
  position: Vec2;
  /** Direct interaction radius (px) */
  radius: number;
  /** Ambient influence / cue / allure aura radius (px) */
  influenceRadius: number;
  /** Visual and functional charge [0..1] */
  intensity: number;
  /** Cooldown timer (seconds) between discrete node interactions */
  cooldown: number;
  /** Deceptive/familiar comfort allure emitted by the node [0..1] */
  perceivedComfort: number;
  /** Novelty/intrigue pull emitted by the node [0..1] */
  curiosityPull: number;
  createdAt: number;
  label: string;
}

export interface NodeMemoryEntry {
  nodeId: string;
  nodeType: NodeType;
  label: string;
  interactions: number;
  painfulContacts: number;
  totalStressCost: number;
  totalEnergyCost: number;
  flaggedAsTrap: boolean;
  flaggedAt: number | null;
  lastContactAt: number;
}

export interface DelayedTriggerEffect {
  id: string;
  sourceNodeId: string;
  sourceNodeLabel: string;
  sourceNodeType: NodeType;
  sourcePosition?: Vec2;
  remainingTime: number;
  totalDelay: number;
  stressSpike: number;
  energyDrain: number;
  willpowerDrain: number;
}

export interface Drives {
  /** Physical & mental stamina [0..100] */
  energy: number;
  /** Acute, frustration & withdrawal tension [0..100] */
  stress: number;
  /** Neurochemical reward state [0..100] */
  dopamine: number;
  /** Receptor desensitization from cheap dopamine rewards [0..100] */
  tolerance: number;
  /** Executive control reserve [0..100] */
  willpower: number;
  /** Stimulation deficit & restlessness from idling or comfort zones [0..100] */
  boredom: number;
  /** Exploratory drive that rises when idle and drops with habituation [0..100] */
  curiosity: number;
}

export interface TuningParams {
  /** Scales emotional impulse urge & craving sensitivity [0.3..2.0] */
  impulsivity: number;
  /** Scales rational comfort/rest priority [0.2..2.0] */
  comfortBias: number;
  /** Scales boredom buildup rate, willpower drain, and restlessness [0.2..2.0] */
  boredomSensitivity: number;
}

export type MindAction =
  | "sense_self"
  | "scan_surroundings"
  | "investigate_unknown"
  | "seek_recharge"
  | "rest"
  | "seek_reward"
  | "consume_reward"
  | "seek_chaotic"
  | "engage_chaotic"
  | "seek_domain"
  | "practice_domain"
  | "avoid_trap"
  | "social_seek"
  | "social_drift"
  | "wander";

export interface ForesightStepSnapshot {
  /** Simulated time offset in seconds (1.5s for Step 1, 3.0s for Step 2) */
  timeSeconds: number;
  /** Projected energy [0..100] */
  energy: number;
  /** Projected stress [0..100] */
  stress: number;
  /** Projected tolerance [0..100] */
  tolerance: number;
  /** Projected dopamine [0..100] */
  dopamine: number;
}

export interface ActionForesight {
  /** Total foresight lookahead horizon in seconds (3s across 2 steps) */
  horizonSeconds: number;
  /** Step 1 (0 -> 1.5s): approach & immediate action impact */
  step1: ForesightStepSnapshot;
  /** Step 2 (1.5 -> 3.0s): aftermath, rebound, withdrawal, or stabilization */
  step2: ForesightStepSnapshot;
  /** Projected energy [0..100] after the 3-second 2-step simulation */
  predictedEnergy: number;
  /** Projected stress [0..100] after the 3-second 2-step simulation */
  predictedStress: number;
  /** Projected tolerance [0..100] after the 3-second 2-step simulation */
  predictedTolerance: number;
  /** Projected dopamine [0..100] after the 3-second 2-step simulation */
  predictedDopamine: number;
  /** Normalized crash/burnout/fallout risk [0..1] for the Rational Mind */
  crashRisk: number;
  /** Percentage mirror of crashRisk [0..100] */
  predictedCrashRisk: number;
  /** Concise 2-step foresight note */
  summary: string;
}

export type MemoryTriggerType =
  | "crash"
  | "masked_trap"
  | "energy_crash"
  | "withdrawal_crash"
  | "flow"
  | "core_passion"
  | "regret";

export interface EmotionalMemory {
  id: string;
  x: number;
  y: number;
  triggerType: MemoryTriggerType;
  /** Negative (-1..0) for crash/trap somatic markers, positive (0..+1) for Flow creative anchors */
  valence: number;
  /** Current somatic marker strength [0..1] */
  intensity: number;
  /** Simulation timestamp (seconds) when recorded or reinforced */
  timestamp: number;
  /** Spatial influence radius (px) */
  radius: number;
  /** Intensity decay per second */
  decay: number;
  /** Optional short episodic context (node label or cause) */
  label?: string;
  /** True once this high-intensity memory has been crystallized during Rest Consolidation */
  consolidated?: boolean;
}

/** Alias preserved for canvas rendering compatibility */
export type EmotionalHotspot = EmotionalMemory;

export interface SomaticFieldSample {
  /** Net spatial emotional valence [-1..1] at this point */
  valence: number;
  /** Somatic unease [0..1] from nearby negative crash/trap markers */
  unease: number;
  /** Warm creative anchor pull [0..1] from nearby positive Flow markers */
  warmth: number;
  /** Strongest memory influencing this position */
  dominantMemory: EmotionalMemory | null;
  /** Strongest negative somatic marker nearby */
  nearestNegative: EmotionalMemory | null;
  /** Strongest positive Flow anchor nearby */
  nearestPositive: EmotionalMemory | null;
  /** Number of memories currently within range */
  activeCount: number;
}

export type CognitiveState =
  | "rational"
  | "hesitating"
  | "impulse_override"
  | "self_deception"
  | "in_flow"
  | "consolidating";

export interface ExpectedOutcome {
  targetNodeId: string | null;
  targetPeerId?: string | null;
  targetLabel: string;
  action: MindAction;
  targetDomain?: PassionDomain | null;
  /** Expected dopamine [0..100] upon target arrival/contact */
  expectedDopamine: number;
  /** Expected stress [0..100] upon target arrival/contact */
  expectedStress: number;
  /** Baseline dopamine at commitment */
  baselineDopamine: number;
  /** Baseline stress at commitment */
  baselineStress: number;
  /** Simulation timestamp (seconds) when target commitment was recorded */
  committedAt: number;
}

export interface MoodPerceptionBias {
  emotion: PrimaryEmotion;
  /** Multiplier on perceived effort/friction on creative domains (>1 heavier, <1 smoother) */
  domainFrictionScale: number;
  /** Additive perceived risk bias on creative domains [-0.08..+0.16] */
  domainRiskBias: number;
  /** Multiplier on perceived comfort/rest & comforting-allure pull (>1 exaggerated) */
  comfortPullScale: number;
  /** Multiplier on escapist cheap-dopamine perception */
  escapismBias: number;
  /** Compact telemetry label describing the active perceptual filter */
  label: string;
}

export interface ScheduledRegretSpike {
  id: string;
  sourceAction: MindAction;
  sourceLabel: string;
  rationalization: string;
  /** Predicted crashRisk [0..1] at the moment of the risky override */
  crashRisk: number;
  /** Entity energy when the override occurred */
  baselineEnergy: number;
  /** Entity dopamine when the override occurred */
  baselineDopamine: number;
  /** Minimum grace period (s) before a drop triggers regret */
  minDelay: number;
  /** Remaining arming window (s) waiting for energy/dopamine drop */
  remainingTime: number;
  /** Regret spike magnitude [0..45] once triggered */
  regretAmount: number;
  /** Accompanying stress ripple when regret lands */
  stressRipple: number;
  originX: number;
  originY: number;
  createdAt: number;
}

export type PrimaryEmotion =
  | "happy"
  | "sad"
  | "confused"
  | "torn"
  | "anxious"
  | "in_flow"
  | "numb";

export interface EmotionalAppraisal {
  /** Derived primary emotional state for telemetry and future visual expressions */
  primary: PrimaryEmotion;
  /** Emotional intensity [0..100] */
  intensity: number;
  /** Short internal reason string derived from drives, memory triggers, and decision conflict */
  reason: string;
  /** Secondary underlying emotion if a close runner-up exists */
  secondary: PrimaryEmotion | null;
  /** Candidate scores [0..100] across all seven emotional states */
  scores: Record<PrimaryEmotion, number>;
}

export interface RelationshipMemory {
  peerId: string;
  /** Cached display name of the peer */
  peerName?: string;
  /** Learned interpersonal trust [-1..1] (positive after co-regulation, negative after stress/crowding) */
  trust: number;
  /** Relational familiarity [0..1] built through shared proximity */
  familiarity: number;
  /** Cumulative stress caused by this peer */
  stressCaused: number;
  /** Cumulative comfort/co-regulation given by this peer */
  comfortGiven: number;
  /** Simulation timestamp (seconds) of most recent proximity interaction */
  lastInteractionAt: number;
}

export type DefenseMechanismType =
  | "none"
  | "denial"
  | "hyperfixation"
  | "withdrawal"
  | "rebellion";

export interface DefenseMechanismState {
  active: DefenseMechanismType;
  /** Activation intensity [0..1] */
  intensity: number;
  /** Concise explanation of why this psychological defense engaged */
  reason: string;
  /** Minimum persistence timer (s) to avoid rapid flickering */
  persistence: number;
}

export type CoreBeliefBiasKind =
  | "flow_domain"
  | "calm_fragility"
  | "exhaustion_loss"
  | "trap_skepticism"
  | "social_safety"
  | "social_guard"
  | "shortcut_hollow"
  | "resilient_calm";

export interface CoreSelfBelief {
  id: string;
  /** Human-readable self-belief (e.g. "Effort in Art quiets the noise", "Calm never lasts") */
  statement: string;
  biasKind: CoreBeliefBiasKind;
  /** Conviction strength [0..1] */
  strength: number;
  /** Adaptive (+1) vs. protective/scarred (-1) belief valence */
  valence: number;
  /** Linked domain for domain-specific beliefs */
  domain?: PassionDomain | null;
  /** Simulation timestamp (seconds) when formed or last reinforced */
  updatedAt: number;
}

export type HeuristicPattern =
  | "masked_trap_recognition"
  | "resist_dopamine_low_energy"
  | "resist_dopamine_withdrawal"
  | "resist_frustration_relapse"
  | "flow_stabilizes_withdrawal"
  | "peer_stress_boundary"
  | "caution_observed_hazard";

export interface LearnedHeuristic {
  id: string;
  pattern: HeuristicPattern;
  lesson: string;
  /** Confidence weight [0..1] applied directly inside brain.ts and foresight.ts */
  confidence: number;
  /** Number of times this heuristic has been extracted or reinforced */
  reinforcedCount: number;
  /** Simulation timestamp (seconds) of most recent reinforcement */
  updatedAt?: number;
}

export type VicariousObservationKind = "peer_flow" | "peer_crash";

export interface VicariousObservation {
  id: string;
  kind: VicariousObservationKind;
  peerId: string;
  peerName: string;
  /** Flow domain observed when a peer enters in_flow */
  domain?: PassionDomain | null;
  /** Spatial source of an observed peer crash */
  sourcePosition?: Vec2;
  /** Short label of the observed crash cause or domain node */
  sourceLabel?: string;
  /** Current observation salience [0..1], decays over time */
  strength: number;
  /** Simulation timestamp (seconds) when observed or reinforced */
  timestamp: number;
}

export interface NeuroplasticityHistory {
  /** Cumulative seconds spent in Flow State */
  flowSeconds: number;
  /** Cumulative seconds spent in high-stress / exhaustion burnout */
  burnoutSeconds: number;
  /** Total crashes or masked-trigger trap hits experienced */
  crashCount: number;
  /** Total risky overrides performed while exhausted */
  exhaustedOverrides: number;
  /** Times calm or rest was disrupted by delayed fallout or withdrawal */
  shatteredCalmCount: number;
  /** Total sustained resistances against impulsive urges */
  resistedCount: number;
  /** Drifting baseline selfAwareness [10..95] shaped by Flow vs. Burnout */
  baselineSelfAwareness: number;
  /** Initial upbringing baseline selfAwareness */
  initialSelfAwareness: number;
  /** Initial upbringing stressSensitivity */
  initialStressSensitivity: number;
  /** Net drift applied to baseline selfAwareness */
  awarenessDrift: number;
  /** Net drift applied to stressSensitivity */
  sensitivityDrift: number;
}

export interface HesitationState {
  active: boolean;
  /** Remaining hesitation oscillation duration (seconds) */
  remaining: number;
  /** Total duration of this hesitation window (seconds) */
  duration: number;
  /** Cooldown before hesitation can re-trigger (seconds) */
  cooldown: number;
  /** Continuous oscillation phase (radians) */
  phase: number;
  /** Rational vs. Impulse score gap that triggered hesitation */
  scoreGap: number;
}

export interface MindDecision {
  action: MindAction;
  targetNodeId: string | null;
  targetPosition: Vec2 | null;
  /** Priority (Rational) or urge intensity (Impulse) [0..100] */
  score: number;
  reason: string;
  targetDomain?: PassionDomain | null;
  targetPeerId?: string | null;
  /** 2-step projected consequence of taking this candidate action */
  foresight: ActionForesight;
}

export type ActiveMind = "rational" | "impulse";

export interface ArbitrationResult {
  rational: MindDecision;
  impulse: MindDecision;
  activeMind: ActiveMind;
  chosen: MindDecision;
  isOverride: boolean;
  /** Active formative upbringing archetype shaping perception and resilience */
  upbringing: UpbringingArchetype;
  /** Positive when impulse urge exceeds effective willpower threshold */
  overrideMargin: number;
  /** Willpower adjusted by energy fatigue, stress load, and upbringing stability [0..100] */
  effectiveWillpower: number;
  /** Computed cheap-dopamine craving intensity [0..100] */
  cravingLevel: number;
  /** True when tolerance-induced withdrawal is generating stress */
  withdrawalActive: boolean;
  /** Stress added per second due to withdrawal */
  withdrawalRate: number;
  /** Dopamine return multiplier [0..1] after tolerance diminishing returns */
  dopamineEfficiency: number;
  /** True when close proximity to a Cheap Dopamine Node sharply multiplies impulse craving */
  cueTemptationActive: boolean;
  /** Proximity temptation multiplier applied to Emotional Impulse score [1..2.5] */
  cueMultiplier: number;
  /** True when Impulse is drawn by a Familiar / Chaotic node's allure aura */
  allurePullActive: boolean;
  /** Normalized allure attraction strength [0..1] */
  allureStrength: number;
  /** True when Impulse is pulled toward a node Rational has flagged as a known trap */
  patternTensionActive: boolean;
  /** Label of the flagged trap node creating Rational-vs-Upbringing tension */
  tensionNodeLabel: string | null;
  /** Current steep-curve Comfort/Rest utility [0..100] */
  restUtility: number;
  /** True when practicing a domain at skill >= 35 */
  flowActive: boolean;
  /** Domain currently triggering Flow State, if any */
  flowDomain: PassionDomain | null;
  /** True when practicing a domain at skill < 20 and experiencing frustration stress */
  frustrationActive: boolean;
  /** Rational Mind's 2-step projection of the Impulse Mind's candidate action */
  impulseForesight: ActionForesight;
  /** Normalized crashRisk [0..1] of the chosen action */
  crashRisk: number;
  /** Normalized crashRisk [0..1] of the Impulse Mind's candidate action */
  impulseCrashRisk: number;
  /** Absolute score gap between Rational and Impulse candidates */
  scoreGap: number;
  /** Explicit cognitive deliberation state */
  cognitiveState: CognitiveState;
  /** Movement speed multiplier applied during deliberation/hesitation [0..1] */
  movementSpeedMultiplier: number;
  /** True when Rational & Impulse scores are close (<= 12) and entity is hesitating */
  hesitating: boolean;
  /** True when Impulse overrides Rationality despite high predicted crash risk (> 0.6) */
  dissonanceActive: boolean;
  /** True when a high-risk override (> 0.6) should schedule a delayed regret spike */
  shouldScheduleRegret: boolean;
  /** Contextual self-deception rationalization generated on high-risk overrides */
  rationalization: string | null;
  /** Short internal thought reflecting current deliberation, rationalization, or focus */
  thought: string;
  /** Active psychological defense mechanism triggered by upbringing & stress/regret */
  defenseMechanism: DefenseMechanismState;
  /** Full sampled spatial emotional memory response at entity's current position */
  somaticSample: SomaticFieldSample;
  /** Net spatial emotional memory valence [-1..1] at entity's current position */
  somaticValence: number;
  /** Somatic unease [0..1] from negative crash/trap markers near entity */
  somaticUnease: number;
  /** Warm creative anchor strength [0..1] from Flow markers near entity */
  somaticWarmth: number;
  /** Concise lesson label when a learned heuristic actively bolstered rational control or foresight */
  appliedHeuristicLesson?: string | null;
  /** Active mood-congruent perception filter derived from current emotion.primary */
  moodPerceptionBias?: MoodPerceptionBias;
  /** Max willpower ceiling [32..100] enforced by current allostaticLoad */
  allostaticWillpowerCap?: number;
  /** True when high predictive-coding surprise actively interrupted autopilot */
  autopilotInterrupted?: boolean;
  /** Live continuous intent readout from the entity's self-rewiring neural network */
  neuralReadout?: NeuralIntentReadout;
  /** Active developmental awakening stage during this arbitration */
  lifeStage?: LifeStage;
  /** Active softmax sampling temperature used for probabilistic action selection */
  decisionTemperature?: number;
}

export type DecisionLogKind =
  | "rational"
  | "override"
  | "dissonance"
  | "regret"
  | "defense"
  | "belief"
  | "learning"
  | "event"
  | "pattern"
  | "flow"
  | "passion"
  | "social";

export interface DecisionLogEntry {
  id: string;
  timestamp: number;
  kind: DecisionLogKind;
  rationalAction: MindAction;
  rationalReason: string;
  impulseAction: MindAction;
  impulseReason: string;
  actualAction: MindAction;
  actualReason: string;
  override: boolean;
  patternTension: boolean;
  upbringing: UpbringingArchetype;
  summary: string;
  rationalization?: string | null;
  predictedCrashRisk?: number;
  drivesSnapshot: Drives;
}

export interface TrailPoint {
  x: number;
  y: number;
  activeMind: ActiveMind;
  age: number;
  inFlow: boolean;
  domain: PassionDomain | null;
}

export interface FeedbackPulse {
  id: string;
  kind:
    | NodeType
    | "withdrawal"
    | "override"
    | "boredom"
    | "delayed_spike"
    | "pattern"
    | "flow"
    | "passion"
    | "frustration"
    | "social"
    | "dissonance"
    | "regret"
    | "hesitate"
    | "somatic";
  x: number;
  y: number;
  text: string;
  ttl: number;
  maxTtl: number;
}

export type SocialReactionKind =
  | "co_regulating"
  | "soothed"
  | "crowded"
  | "drawn_to_stress"
  | "contagion";

export interface SocialState {
  activeReaction: SocialReactionKind | null;
  nearbyPeerCount: number;
  nearestPeerId: string | null;
  stressDeltaPerSec: number;
  label: string | null;
}

export interface SocialLink {
  fromId: string;
  toId: string;
  kind: "co_regulate" | "crowded" | "stress_pull" | "contagion";
  strength: number;
}

export interface Entity {
  id: string;
  name: string;
  position: Vec2;
  velocity: Vec2;
  heading: number;
  radius: number;
  /** Developmental awakening stage: awakening -> orienting -> tentative -> autonomous */
  lifeStage: LifeStage;
  /** Elapsed lifetime (seconds) since birth or reset */
  lifeAge: number;
  /** Elapsed seconds spent in the current developmental stage */
  stageAge: number;
  /** Per-entity randomized duration of the initial stationary awakening stage (3-5s) */
  awakeningDuration: number;
  /** Per-entity randomized duration of the stationary gaze-orienting stage (4-6s) */
  orientingDuration: number;
  /** Gaze rotation direction (+1 or -1) during orienting scan */
  orientScanDir: number;
  /** Gaze rotation angular speed (rad/s) during orienting scan */
  orientScanSpeed: number;
  /** True when briefly pausing during tentative exploration */
  isTentativePaused: boolean;
  /** Internal self-sensing (interoception) readings of energy, stress, and baseline pulse */
  interoception: InteroceptionState;
  /** Earned familiarity [0..1] per node ID and spatial sector */
  familiarityMap: FamiliarityMap;
  /** Average environmental familiarity [0..1] across nodes and spatial sectors */
  averageFamiliarity: number;
  /** Gradual agency unlock factor [0..1] scaling from stillness to full autonomy */
  agencyLevel: number;
  upbringing: UpbringingArchetype;
  /** Upbringing baseline willpower reserve */
  baselineWillpower: number;
  /** Multiplier applied to incoming stress */
  stressSensitivity: number;
  /** Per-entity baseline comfort bias from upbringing */
  comfortBias: number;
  /** Hidden initial domain affinities shaping curiosity & learning resonance */
  affinities: SkillSet;
  /** Domain mastery levels [0..100] */
  skills: SkillSet;
  /** Crystallized Core Passion once any skill reaches >= 60 */
  corePassion: PassionDomain | null;
  /** Highest emerging or crystallized passion domain (>= 20) for visual expression */
  dominantPassion: PassionDomain | null;
  /** True while actively practicing a domain with skill >= 35 */
  inFlowState: boolean;
  /** Domain currently in Flow State */
  flowDomain: PassionDomain | null;
  /** True while practicing a domain with skill < 20 (experiencing learning frustration) */
  frustrated: boolean;
  /** Accumulated cognitive dissonance regret [0..100] after risky overrides crash */
  regret: number;
  /** Metacognitive clarity [0..100] that deepens foresight and trap/crash insight */
  selfAwareness: number;
  /** Affective momentum [-1..1]: negative after crashes/regret, positive after Flow/calm */
  emotionalInertia: number;
  /** Explicit cognitive deliberation state ('rational' | 'hesitating' | 'impulse_override' | 'self_deception' | 'in_flow' | 'consolidating') */
  cognitiveState: CognitiveState;
  /** Derived primary emotional state, intensity (0-100), and internal reason ready for future visual expressions */
  emotion: EmotionalAppraisal;
  /** Predictive coding expectation recorded when committing to a target */
  expectedOutcome: ExpectedOutcome | null;
  /** Most recent / active prediction error magnitude [0..100] */
  predictionError: number;
  /** Signed surprise polarity [-1..1]: positive -> in_flow surprise, negative -> confused surprise */
  surpriseValence: number;
  /** Concise summary of the latest predictive coding surprise event */
  surpriseSummary: string | null;
  /** Remaining salience duration (seconds) of the latest surprise spike */
  surpriseTimer: number;
  /** Slow-accumulating physiological wear-and-tear [0..100] from masking stress with dopamine */
  allostaticLoad: number;
  /** True when high allostaticLoad triggered a sudden 'numb' burnout state until rest clears load */
  allostaticBurnout: boolean;
  /** True when resting calmly at a Recharge Node in offline memory consolidation / dreaming mode */
  consolidating: boolean;
  /** Progress [0..1] toward the next rest-consolidation memory crystallization pulse */
  consolidationProgress: number;
  /** Concise summary of the most recent rest consolidation / dreaming pass */
  lastConsolidationSummary: string | null;
  /** Active psychological defense mechanism ('none' | 'denial' | 'hyperfixation' | 'withdrawal' | 'rebellion') */
  defenseMechanism: DefenseMechanismState;
  /** Short internal thought summarizing deliberation, self-deception, or focus */
  activeThought: string;
  /** Up to 3 evolving Core Self-Beliefs that subtly bias foresight & emotional appraisal */
  coreBeliefs: CoreSelfBelief[];
  /** Metacognitive learned rules extracted from regret spikes, trap betrayals, and Flow insight */
  learnedHeuristics: LearnedHeuristic[];
  /** Active vicarious social observations of peers entering Flow or suffering crashes */
  vicariousObservations: VicariousObservation[];
  /** Long-term Flow vs. Burnout neuroplasticity tracker governing baseline awareness & sensitivity drift */
  plasticity: NeuroplasticityHistory;
  /** Self-rewiring 28-neuron continuous-activation neural network */
  neuralNetwork: NeuralNetworkState;
  /** Compact neural health, plasticity & dominant pathway telemetry for MindInspector */
  neuralTelemetry: NeuralTelemetry;
  /** Per-peer relational memory & trust map keyed by peerId */
  relationships: Record<string, RelationshipMemory>;
  /** Micro-state when Rational & Impulse scores are close (within 12 points) */
  hesitation: HesitationState;
  /** Episodic & spatial emotional memories (negative crash/trap markers & positive Flow anchors) */
  emotionalMemory: EmotionalMemory[];
  /** Current self-deception rationalization active during a high-risk (>0.6) override */
  activeRationalization: string | null;
  /** Scheduled delayed regret spikes awaiting an energy or dopamine drop */
  scheduledRegretSpikes: ScheduledRegretSpike[];
  /** Highest predicted crash risk [0..1] from recent risky override awaiting fallout check */
  pendingDissonanceRisk: number;
  /** Remaining window (seconds) where a crash will trigger regret accumulation */
  pendingDissonanceTimer: number;
  /** Context label of the risky override for crash-regret logging */
  pendingDissonanceLabel: string | null;
  drives: Drives;
  arbitration: ArbitrationResult;
  nodeMemory: Record<string, NodeMemoryEntry>;
  /** Per-target habituation [0..1] keyed by nodeId or peerId */
  habituation: Record<string, number>;
  delayedEffects: DelayedTriggerEffect[];
  socialState: SocialState;
  decisionLog: DecisionLogEntry[];
  wanderTarget: Vec2;
  timeSinceLastReward: number;
  comfortDwellTime: number;
  rewardHitsCount: number;
  chaoticContactsCount: number;
  overrideCount: number;
  rationalCount: number;
  trail: TrailPoint[];
}

export type EntityState = Entity;

export interface SimulationConfig {
  worldWidth: number;
  worldHeight: number;
  maxEntities: number;
  maxLogEntries: number;
  maxTrailLength: number;
}

export interface SimulationState {
  time: number;
  tick: number;
  worldWidth: number;
  worldHeight: number;
  tuning: TuningParams;
  entities: Entity[];
  selectedEntityId: string;
  nodes: WorldNode[];
  pulses: FeedbackPulse[];
  socialLinks: SocialLink[];
}
