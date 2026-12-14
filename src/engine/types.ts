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

export interface MindDecision {
  action: MindAction;
  targetNodeId: string | null;
  targetPosition: Vec2 | null;
  /** Priority (Rational) or urge intensity (Impulse) [0..100] */
  score: number;
  reason: string;
  targetDomain?: PassionDomain | null;
  targetPeerId?: string | null;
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
}

export type DecisionLogKind =
  | "rational"
  | "override"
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
    | "social";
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
