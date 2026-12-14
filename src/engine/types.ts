export interface Vec2 {
  x: number;
  y: number;
}

export type NodeType = "recharge" | "reward" | "stress";

export interface WorldNode {
  id: string;
  type: NodeType;
  position: Vec2;
  /** Direct interaction radius (px) */
  radius: number;
  /** Ambient influence / cue / aura radius (px) */
  influenceRadius: number;
  /** Visual and functional charge [0..1] */
  intensity: number;
  /** Cooldown timer (seconds) between discrete reward hits */
  cooldown: number;
  createdAt: number;
  label: string;
}

export interface Drives {
  /** Physical & mental stamina [0..100] */
  energy: number;
  /** Acute & withdrawal tension [0..100] */
  stress: number;
  /** Neurochemical reward state [0..100] */
  dopamine: number;
  /** Receptor desensitization from repeated rewards [0..100] */
  tolerance: number;
  /** Executive control reserve [0..100] */
  willpower: number;
  /** Stimulation deficit & restlessness from idling or comfort zones [0..100] */
  boredom: number;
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
  | "avoid_stress"
  | "wander";

export interface MindDecision {
  action: MindAction;
  targetNodeId: string | null;
  targetPosition: Vec2 | null;
  /** Priority (Rational) or urge intensity (Impulse) [0..100] */
  score: number;
  reason: string;
}

export type ActiveMind = "rational" | "impulse";

export interface ArbitrationResult {
  rational: MindDecision;
  impulse: MindDecision;
  activeMind: ActiveMind;
  chosen: MindDecision;
  isOverride: boolean;
  /** Positive when impulse urge exceeds effective willpower threshold */
  overrideMargin: number;
  /** Willpower adjusted by energy fatigue and stress load [0..100] */
  effectiveWillpower: number;
  /** Computed dopamine craving intensity [0..100] */
  cravingLevel: number;
  /** True when tolerance-induced withdrawal is generating stress */
  withdrawalActive: boolean;
  /** Stress added per second due to withdrawal */
  withdrawalRate: number;
  /** Dopamine return multiplier [0..1] after tolerance diminishing returns */
  dopamineEfficiency: number;
  /** True when close proximity to a Reward Node sharply multiplies impulse craving */
  cueTemptationActive: boolean;
  /** Proximity temptation multiplier applied to Emotional Impulse score [1..2.5] */
  cueMultiplier: number;
  /** Current steep-curve Comfort/Rest utility [0..100] */
  restUtility: number;
}

export type DecisionLogKind = "rational" | "override" | "event";

export interface DecisionLogEntry {
  id: string;
  timestamp: number;
  kind: DecisionLogKind;
  rationalAction: MindAction;
  rationalReason: string;
  actualAction: MindAction;
  actualReason: string;
  override: boolean;
  summary: string;
  drivesSnapshot: Drives;
}

export interface TrailPoint {
  x: number;
  y: number;
  activeMind: ActiveMind;
  age: number;
}

export interface FeedbackPulse {
  id: string;
  kind: NodeType | "withdrawal" | "override" | "boredom";
  x: number;
  y: number;
  text: string;
  ttl: number;
  maxTtl: number;
}

export interface EntityState {
  position: Vec2;
  velocity: Vec2;
  heading: number;
  radius: number;
  drives: Drives;
  arbitration: ArbitrationResult;
  wanderTarget: Vec2;
  timeSinceLastReward: number;
  comfortDwellTime: number;
  rewardHitsCount: number;
  overrideCount: number;
  rationalCount: number;
  trail: TrailPoint[];
}

export interface SimulationConfig {
  worldWidth: number;
  worldHeight: number;
  maxLogEntries: number;
  maxTrailLength: number;
}

export interface SimulationState {
  time: number;
  tick: number;
  worldWidth: number;
  worldHeight: number;
  tuning: TuningParams;
  entity: EntityState;
  nodes: WorldNode[];
  decisionLog: DecisionLogEntry[];
  pulses: FeedbackPulse[];
}
