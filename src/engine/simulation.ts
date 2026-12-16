import {
  createInitialCoreBeliefs,
  createInitialPlasticityHistory,
  recordBeliefEvent,
  stepNeuroplasticityAndBeliefs,
} from "./beliefs";
import {
  arbitrateMinds,
  AVOIDANT_CROWD_RADIUS,
  AWAKENING_THOUGHT,
  buildActiveThought,
  CHAOTIC_STRESS_PEER_THRESHOLD,
  clamp,
  computeAllostaticWillpowerCap,
  createIdleDefenseState,
  createScheduledRegretSpike,
  DEFAULT_TUNING,
  DEFAULT_UPBRINGING,
  DEFENSE_LABELS,
  distance,
  DOMAIN_SPECS,
  formatActionLabel,
  generateHiddenAffinities,
  getCorePassion,
  getDominantPassion,
  HESITATION_SPEED_MULTIPLIER,
  HIGH_CRASH_RISK_THRESHOLD,
  isPassionDomain,
  normalize,
  SKILL_CORE_PASSION_THRESHOLD,
  SKILL_FLOW_THRESHOLD,
  SKILL_FRUSTRATION_THRESHOLD,
  SOCIAL_PROXIMITY_RADIUS,
  stepHesitationState,
  stepScheduledRegretSpikes,
  TENTATIVE_SPEED_MULTIPLIER,
  UPBRINGING_PROFILES,
  type PeerSnapshot,
} from "./brain";
import { appraiseEmotion } from "./emotion";
import { buildExpectedOutcome, computePredictionError } from "./foresight";
import {
  consolidateMemoryIntoWisdom,
  decayVicariousObservations,
  learnFromFlowStabilization,
  learnFromMaskedTrapBetrayal,
  learnFromPredictionError,
  learnFromRegretSpike,
  OBSERVATION_PERCEPTION_RADIUS,
  recordVicariousCrashObservation,
  recordVicariousFlowObservation,
  VICARIOUS_CAUTION_RADIUS,
} from "./learning";
import {
  cloneFamiliarityMap,
  computeAverageFamiliarity,
  consolidateEmotionalMemories,
  createEmotionalMemory,
  createEmptyFamiliarityMap,
  decayEmotionalMemories,
  FAMILIARITY_RECOGNITION_THRESHOLD,
  getNodeFamiliarity,
  recordDirectInteractionFamiliarity,
  recordEmotionalMemory,
  sampleSomaticField,
  updateProximityFamiliarity,
} from "./memory";
import {
  applyHebbianPlasticity,
  cloneNeuralNetworkState,
  computeNeuromodulators,
  createInitialNeuralNetwork,
  propagateNeuralNetwork,
  runStructuralRegeneration,
  summarizeNeuralTelemetry,
  type NeuralSensoryInput,
} from "./neural";
import {
  clearPersistedMindMemory,
  createDebouncedPersistenceSaver,
  loadPersistedMindMemory,
  type DebouncedPersistenceController,
  type PersistedEntityMemory,
} from "./persistence";
import {
  decayRelationshipMemories,
  updateRelationshipMemory,
} from "./relationships";
import type {
  ActiveMind,
  DecisionLogEntry,
  DecisionLogKind,
  DefenseMechanismType,
  Drives,
  Entity,
  ExpectedOutcome,
  FeedbackPulse,
  HesitationState,
  MemoryTriggerType,
  MindAction,
  NodeMemoryEntry,
  NodeType,
  PassionDomain,
  RelationshipMemory,
  SimulationConfig,
  SimulationState,
  SocialLink,
  TuningParams,
  UpbringingArchetype,
  Vec2,
  WorldNode,
} from "./types";

export const DEFAULT_SIMULATION_CONFIG: SimulationConfig = {
  worldWidth: 880,
  worldHeight: 560,
  maxEntities: 4,
  maxLogEntries: 20,
  maxTrailLength: 90,
};

const NODE_DEFAULTS: Record<
  NodeType,
  {
    radius: number;
    influenceRadius: number;
    prefix: string;
    perceivedComfort: number;
    curiosityPull: number;
  }
> = {
  recharge: {
    radius: 24,
    influenceRadius: 72,
    prefix: "Recharge",
    perceivedComfort: 0.5,
    curiosityPull: 0.1,
  },
  reward: {
    radius: 22,
    influenceRadius: 118,
    prefix: "Cheap DA",
    perceivedComfort: 0.35,
    curiosityPull: 0.85,
  },
  chaotic: {
    radius: 22,
    influenceRadius: 122,
    prefix: "Familiar",
    perceivedComfort: 0.86,
    curiosityPull: 0.78,
  },
  art: {
    radius: 23,
    influenceRadius: 96,
    prefix: "Art",
    perceivedComfort: 0.25,
    curiosityPull: 0.92,
  },
  science: {
    radius: 23,
    influenceRadius: 96,
    prefix: "Science",
    perceivedComfort: 0.2,
    curiosityPull: 0.94,
  },
  rhythm: {
    radius: 23,
    influenceRadius: 96,
    prefix: "Rhythm",
    perceivedComfort: 0.32,
    curiosityPull: 0.9,
  },
};

interface EntityRuntimeTracker {
  lastLoggedMind: ActiveMind;
  lastLoggedActualAction: MindAction;
  lastLoggedRationalAction: MindAction;
  lastLoggedTargetId: string | null;
  lastLoggedPatternTension: boolean;
  lastLogTime: number;
  lastWithdrawalLogged: boolean;
  lastWithdrawalLogTime: number;
  lastPulseTime: number;
  lastBoredomPulseTime: number;
  lastFlowPulseTime: number;
  lastFrustrationPulseTime: number;
  lastSocialLogTime: number;
  lastHesitationPulseTime: number;
  lastSomaticUneaseLogTime: number;
  lastFlowAnchorTime: number;
  lastCrashRegretTime: number;
  lastRationalizationLogTime: number;
  lastLoggedRationalization: string | null;
  lastScheduledRegretTime: number;
  lastLoggedDefense: DefenseMechanismType;
  lastDefenseLogTime: number;
  lastVicariousFlowNotice: Record<string, number>;
  lastVicariousCrashNotice: Record<string, number>;
  wasInFlow: boolean;
  trailSampleAccum: number;
  restSettleTime: number;
  consolidationAccum: number;
  lastConsolidationLogTime: number;
  lastSurpriseLogTime: number;
  lastNeurogenesisLogTime: number;
  committedTargetKey: string | null;
  chaoticExpectedMap: Record<string, ExpectedOutcome>;
  /** Cooldown (s) until next stochastic softmax decision resampling epoch */
  decisionSampleCooldown: number;
  /** Phase timer (s) alternating tentative slow movement and brief cautious pauses */
  tentativePhaseTimer: number;
  /** Subtle gaze direction (+1 or -1) while paused in tentative stage */
  tentativeGlanceDir: number;
  /** Distant unknown node currently intersecting gaze during orienting */
  scannedUnknownNode: WorldNode | null;
}

function createEmptyTracker(): EntityRuntimeTracker {
  return {
    lastLoggedMind: "rational",
    lastLoggedActualAction: "sense_self",
    lastLoggedRationalAction: "sense_self",
    lastLoggedTargetId: null,
    lastLoggedPatternTension: false,
    lastLogTime: -10,
    lastWithdrawalLogged: false,
    lastWithdrawalLogTime: -20,
    lastPulseTime: -10,
    lastBoredomPulseTime: -10,
    lastFlowPulseTime: -10,
    lastFrustrationPulseTime: -10,
    lastSocialLogTime: -10,
    lastHesitationPulseTime: -10,
    lastSomaticUneaseLogTime: -15,
    lastFlowAnchorTime: -10,
    lastCrashRegretTime: -15,
    lastRationalizationLogTime: -10,
    lastLoggedRationalization: null,
    lastScheduledRegretTime: -10,
    lastLoggedDefense: "none",
    lastDefenseLogTime: -10,
    lastVicariousFlowNotice: {},
    lastVicariousCrashNotice: {},
    wasInFlow: false,
    trailSampleAccum: 0,
    restSettleTime: 0,
    consolidationAccum: 0,
    lastConsolidationLogTime: -15,
    lastSurpriseLogTime: -10,
    lastNeurogenesisLogTime: -15,
    committedTargetKey: null,
    chaoticExpectedMap: {},
    decisionSampleCooldown: 0,
    tentativePhaseTimer: 1.5,
    tentativeGlanceDir: 1,
    scannedUnknownNode: null,
  };
}

function createIdleHesitation(): HesitationState {
  return {
    active: false,
    remaining: 0,
    duration: 0,
    cooldown: 0,
    phase: 0,
    scoreGap: 100,
  };
}

const DEFAULT_SIMULATION_SEED = 0x5eed1234;

/**
 * Deterministic Mulberry32 PRNG so initial simulation state matches between
 * SSR and client hydration while subsequent spawns/resets still vary.
 */
function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createEntropySeed(nonce: number): number {
  const perfBits =
    typeof performance !== "undefined"
      ? Math.floor(performance.now() * 1000) >>> 0
      : 0;
  const timeBits = Date.now() >>> 0;
  const mathBits = Math.floor(Math.random() * 0xffffffff) >>> 0;
  const nonceBits = Math.imul(nonce + 1, 0x9e3779b1) >>> 0;
  return (timeBits ^ mathBits ^ perfBits ^ nonceBits) >>> 0 || 0x13579bdf;
}

export class AutonomousSimulation {
  private state: SimulationState;
  private config: SimulationConfig;
  private random: () => number;
  private resetNonce = 0;
  private idCounter = 1;
  private entityCounter = 0;
  private nodeCounters: Record<NodeType, number> = {
    recharge: 0,
    reward: 0,
    chaotic: 0,
    art: 0,
    science: 0,
    rhythm: 0,
  };
  private trackers = new Map<string, EntityRuntimeTracker>();
  private persistence: DebouncedPersistenceController =
    createDebouncedPersistenceSaver();
  private persistenceEnabled = false;

  constructor(
    config: Partial<SimulationConfig> = {},
    seed = DEFAULT_SIMULATION_SEED
  ) {
    this.config = { ...DEFAULT_SIMULATION_CONFIG, ...config };
    this.random = createSeededRandom(seed);
    this.state = this.createEmptyWorld({ ...DEFAULT_TUNING });
    this.seedDefaultScenario(DEFAULT_UPBRINGING);
  }

  /**
   * Re-seeds the PRNG with fresh wall-clock + Math.random entropy so every reset
   * or newly started client life unfolds uniquely without repeating prior runs.
   */
  public reseedFresh(explicitSeed?: number): void {
    this.resetNonce += 1;
    const nextSeed =
      explicitSeed !== undefined
        ? explicitSeed >>> 0
        : createEntropySeed(this.resetNonce);
    this.random = createSeededRandom(nextSeed);
  }

  private jitterDrive(base: number, min: number, max: number): number {
    const scale = 1 + (this.random() * 2 - 1) * 0.15;
    return clamp(base * scale, min, max);
  }

  private nextId(prefix: string): string {
    this.idCounter += 1;
    return `${prefix}-${this.idCounter}`;
  }

  private createEmptyWorld(tuning: TuningParams): SimulationState {
    return {
      time: 0,
      tick: 0,
      worldWidth: this.config.worldWidth,
      worldHeight: this.config.worldHeight,
      tuning: { ...tuning },
      entities: [],
      selectedEntityId: "",
      nodes: [],
      pulses: [],
      socialLinks: [],
    };
  }

  private buildEntity(
    upbringing: UpbringingArchetype,
    position: Vec2,
    tuning: TuningParams
  ): Entity {
    const spec = UPBRINGING_PROFILES[upbringing];
    this.entityCounter += 1;
    const id = this.nextId("ent");
    const name = `E${this.entityCounter}`;

    const baseStress =
      upbringing === "chaotic" ? 30 : upbringing === "strict" ? 26 : 18;
    const baseTolerance = upbringing === "chaotic" ? 10 : 4;

    // Non-repeating birth variance: subtle ±15% baseline drive offsets on every birth/reset
    const drives: Drives = {
      energy: this.jitterDrive(72, 42, 95),
      stress: this.jitterDrive(baseStress, 6, 60),
      dopamine: this.jitterDrive(46, 26, 70),
      tolerance: this.jitterDrive(baseTolerance, 0, 25),
      willpower: this.jitterDrive(spec.baselineWillpower, 26, 95),
      boredom: this.jitterDrive(20, 6, 40),
      curiosity: this.jitterDrive(62, 36, 86),
    };

    const heading = this.random() * Math.PI * 2;
    const awakeningDuration = 3.0 + this.random() * 2.0; // ~3-5s stationary self-sensing
    const orientingDuration = 4.0 + this.random() * 2.0; // ~4-6s stationary gaze scan
    const orientScanDir = this.random() < 0.5 ? -1 : 1;
    const orientScanSpeed = 0.45 + this.random() * 0.28;
    const familiarityMap = createEmptyFamiliarityMap();
    const interoception = {
      energySensed: drives.energy,
      stressSensed: drives.stress,
      baselinePulse: 0.5,
    };

    const skills = { art: 0, science: 0, rhythm: 0 };
    const affinities = generateHiddenAffinities(upbringing, this.random);
    const wanderTarget = this.pickWanderTarget(position);
    const initialBeliefs = createInitialCoreBeliefs(
      upbringing,
      this.state?.time ?? 0
    );
    const initialPlasticity = createInitialPlasticityHistory(
      spec.baselineSelfAwareness,
      spec.stressSensitivity
    );
    const initialSocialState = {
      activeReaction: null,
      nearbyPeerCount: 0,
      nearestPeerId: null,
      stressDeltaPerSec: 0,
      label: null,
    };

    const arbitration = arbitrateMinds({
      entityPos: position,
      drives,
      nodes: this.state?.nodes ?? [],
      nodeMemory: {},
      skills,
      affinities,
      habituation: {},
      peers: [],
      upbringing,
      entityComfortBias: spec.comfortBias,
      wanderTarget,
      worldWidth: this.config.worldWidth,
      worldHeight: this.config.worldHeight,
      timeSinceLastReward: 5,
      previousActiveMind: "rational",
      previousRationalAction: "sense_self",
      previousTargetNodeId: null,
      tuning,
      regret: 0,
      selfAwareness: spec.baselineSelfAwareness,
      emotionalInertia: 0,
      emotionalMemory: [],
      delayedEffects: [],
      currentTime: this.state?.time ?? 0,
      hesitating: false,
      hesitationOnCooldown: false,
      overrideCount: 0,
      stressSensitivity: spec.stressSensitivity,
      relationships: {},
      coreBeliefs: initialBeliefs,
      learnedHeuristics: [],
      vicariousObservations: [],
      socialState: initialSocialState,
      previousDefense: createIdleDefenseState(),
      lifeStage: "awakening",
      stageAge: 0,
      agencyLevel: 0,
      isTentativePaused: false,
      scannedUnknownNode: null,
      familiarityMap,
      averageFamiliarity: 0,
      entityHeading: heading,
      random: this.random,
      allowStochasticResample: true,
    });

    const initialEmotion = appraiseEmotion({
      drives,
      arbitration,
      somaticSample: arbitration.somaticSample,
      nodeMemory: {},
      delayedEffects: [],
      scheduledRegretSpikes: [],
      socialState: initialSocialState,
      regret: 0,
      selfAwareness: spec.baselineSelfAwareness,
      emotionalInertia: 0,
      corePassion: null,
      skills,
      upbringing,
      coreBeliefs: initialBeliefs,
      defenseMechanism: arbitration.defenseMechanism,
      relationships: {},
      lifeStage: "awakening",
      averageFamiliarity: 0,
    });

    const initialNeural = createInitialNeuralNetwork(upbringing, this.random);
    const initialNeuralTelemetry = summarizeNeuralTelemetry(initialNeural);

    const entity: Entity = {
      id,
      name,
      position: { ...position },
      velocity: { x: 0, y: 0 },
      heading,
      radius: 13,
      lifeStage: "awakening",
      lifeAge: 0,
      stageAge: 0,
      awakeningDuration,
      orientingDuration,
      orientScanDir,
      orientScanSpeed,
      isTentativePaused: false,
      interoception,
      familiarityMap,
      averageFamiliarity: 0,
      agencyLevel: 0,
      upbringing,
      baselineWillpower: spec.baselineWillpower,
      stressSensitivity: spec.stressSensitivity,
      comfortBias: spec.comfortBias,
      affinities,
      skills,
      corePassion: null,
      dominantPassion: null,
      inFlowState: false,
      flowDomain: null,
      frustrated: false,
      regret: 0,
      selfAwareness: spec.baselineSelfAwareness,
      emotionalInertia: 0,
      cognitiveState: arbitration.cognitiveState,
      emotion: initialEmotion,
      expectedOutcome: null,
      predictionError: 0,
      surpriseValence: 0,
      surpriseSummary: null,
      surpriseTimer: 0,
      allostaticLoad: 0,
      allostaticBurnout: false,
      consolidating: false,
      consolidationProgress: 0,
      lastConsolidationSummary: null,
      defenseMechanism: arbitration.defenseMechanism,
      activeThought: arbitration.thought,
      coreBeliefs: initialBeliefs,
      learnedHeuristics: [],
      vicariousObservations: [],
      plasticity: initialPlasticity,
      neuralNetwork: initialNeural,
      neuralTelemetry: initialNeuralTelemetry,
      relationships: {},
      hesitation: createIdleHesitation(),
      emotionalMemory: [],
      activeRationalization: null,
      scheduledRegretSpikes: [],
      pendingDissonanceRisk: 0,
      pendingDissonanceTimer: 0,
      pendingDissonanceLabel: null,
      drives,
      arbitration,
      nodeMemory: {},
      habituation: {},
      delayedEffects: [],
      socialState: initialSocialState,
      decisionLog: [],
      wanderTarget,
      timeSinceLastReward: 5,
      comfortDwellTime: 0,
      rewardHitsCount: 0,
      chaoticContactsCount: 0,
      overrideCount: 0,
      rationalCount: 0,
      trail: [],
    };

    this.trackers.set(id, createEmptyTracker());
    return entity;
  }

  /**
   * Populates a balanced starting sandbox with 1 entity and Recharge, Cheap Dopamine,
   * Familiar/Chaotic, and Art / Science / Rhythm Domain Nodes.
   */
  public seedDefaultScenario(
    initialUpbringing: UpbringingArchetype = DEFAULT_UPBRINGING
  ): void {
    const w = this.config.worldWidth;
    const h = this.config.worldHeight;

    // Core survival & impulse nodes
    this.addNode("recharge", { x: w * 0.16, y: h * 0.5 });
    this.addNode("reward", { x: w * 0.82, y: h * 0.28 });
    this.addNode("chaotic", { x: w * 0.78, y: h * 0.74 });

    // Domain Nodes (Art, Science, Rhythm)
    this.addNode("art", { x: w * 0.36, y: h * 0.24 });
    this.addNode("science", { x: w * 0.56, y: h * 0.52 });
    this.addNode("rhythm", { x: w * 0.38, y: h * 0.78 });

    // Randomize starting coordinates in open space away from nodes so every life begins uniquely
    const firstEntity = this.spawnEntity(initialUpbringing);
    if (firstEntity) {
      this.state.selectedEntityId = firstEntity.id;
    }
  }

  public spawnEntity(
    upbringing: UpbringingArchetype = "secure",
    explicitPos?: Vec2
  ): Entity | null {
    if (this.state.entities.length >= this.config.maxEntities) {
      return null;
    }

    const w = this.state.worldWidth;
    const h = this.state.worldHeight;
    let pos: Vec2;
    if (explicitPos) {
      pos = {
        x: clamp(explicitPos.x, 42, w - 42),
        y: clamp(explicitPos.y, 42, h - 42),
      };
    } else {
      // Pick randomized open coordinates clear of existing entities & world nodes
      // so the entity wakes up in stillness with 0 familiarity
      pos = {
        x: clamp(w * (0.22 + this.random() * 0.56), 54, w - 54),
        y: clamp(h * (0.2 + this.random() * 0.6), 54, h - 54),
      };
      let bestClearance = -Infinity;
      for (let attempt = 0; attempt < 24; attempt++) {
        const candidate: Vec2 = {
          x: clamp(w * (0.18 + this.random() * 0.64), 54, w - 54),
          y: clamp(h * (0.18 + this.random() * 0.64), 54, h - 54),
        };
        const minEntityDist = this.state.entities.reduce(
          (min, e) => Math.min(min, distance(e.position, candidate)),
          Infinity
        );
        const minNodeMargin = this.state.nodes.reduce(
          (min, n) => Math.min(min, distance(n.position, candidate) - n.radius),
          Infinity
        );
        const clearance = Math.min(minEntityDist, minNodeMargin);
        if (clearance > bestClearance) {
          bestClearance = clearance;
          pos = candidate;
        }
        if (minEntityDist > 82 && minNodeMargin > 64) {
          pos = candidate;
          break;
        }
      }
    }

    const entity = this.buildEntity(upbringing, pos, this.state.tuning);
    this.state.entities.push(entity);
    this.state.selectedEntityId = entity.id;

    // Immediate arbitration against current nodes & peers
    const peers = this.buildPeerSnapshots(entity.id);
    entity.arbitration = arbitrateMinds({
      entityPos: entity.position,
      drives: entity.drives,
      nodes: this.state.nodes,
      nodeMemory: entity.nodeMemory,
      skills: entity.skills,
      affinities: entity.affinities,
      habituation: entity.habituation,
      peers,
      upbringing: entity.upbringing,
      entityComfortBias: entity.comfortBias,
      wanderTarget: entity.wanderTarget,
      worldWidth: this.state.worldWidth,
      worldHeight: this.state.worldHeight,
      timeSinceLastReward: entity.timeSinceLastReward,
      previousActiveMind: "rational",
      previousRationalAction: "wander",
      previousTargetNodeId: null,
      tuning: this.state.tuning,
      regret: entity.regret,
      selfAwareness: entity.selfAwareness,
      emotionalInertia: entity.emotionalInertia,
      emotionalMemory: entity.emotionalMemory,
      delayedEffects: entity.delayedEffects,
      currentTime: this.state.time,
      hesitating: entity.hesitation.active,
      hesitationOnCooldown: entity.hesitation.cooldown > 0,
      overrideCount: entity.overrideCount,
      stressSensitivity: entity.stressSensitivity,
      relationships: entity.relationships,
      coreBeliefs: entity.coreBeliefs,
      learnedHeuristics: entity.learnedHeuristics,
      vicariousObservations: entity.vicariousObservations,
      socialState: entity.socialState,
      previousDefense: entity.defenseMechanism,
      currentEmotion: entity.emotion.primary,
      allostaticLoad: entity.allostaticLoad,
      allostaticBurnout: entity.allostaticBurnout,
      lifeStage: entity.lifeStage,
      stageAge: entity.stageAge,
      agencyLevel: entity.agencyLevel,
      isTentativePaused: entity.isTentativePaused,
      scannedUnknownNode: null,
      familiarityMap: entity.familiarityMap,
      averageFamiliarity: entity.averageFamiliarity,
      entityHeading: entity.heading,
      random: this.random,
      allowStochasticResample: true,
    });
    entity.cognitiveState = entity.arbitration.cognitiveState;
    entity.defenseMechanism = entity.arbitration.defenseMechanism;
    entity.activeThought = entity.arbitration.thought;
    entity.emotion = appraiseEmotion({
      drives: entity.drives,
      arbitration: entity.arbitration,
      somaticSample: entity.arbitration.somaticSample,
      nodeMemory: entity.nodeMemory,
      delayedEffects: entity.delayedEffects,
      scheduledRegretSpikes: entity.scheduledRegretSpikes,
      socialState: entity.socialState,
      regret: entity.regret,
      selfAwareness: entity.selfAwareness,
      emotionalInertia: entity.emotionalInertia,
      corePassion: entity.corePassion,
      skills: entity.skills,
      upbringing: entity.upbringing,
      coreBeliefs: entity.coreBeliefs,
      defenseMechanism: entity.defenseMechanism,
      relationships: entity.relationships,
      allostaticLoad: entity.allostaticLoad,
      allostaticBurnout: entity.allostaticBurnout,
      lifeStage: entity.lifeStage,
      averageFamiliarity: entity.averageFamiliarity,
    });

    const tracker = this.getTracker(entity.id);
    tracker.lastLoggedMind = entity.arbitration.activeMind;
    tracker.lastLoggedActualAction = entity.arbitration.chosen.action;
    tracker.lastLoggedRationalAction = entity.arbitration.rational.action;
    tracker.lastLoggedTargetId = entity.arbitration.chosen.targetNodeId;
    tracker.lastLoggedPatternTension = entity.arbitration.patternTensionActive;
    tracker.lastLogTime = this.state.time;

    const spec = UPBRINGING_PROFILES[upbringing];
    this.pushLog(
      entity,
      "event",
      `${entity.name} awakened [${spec.label}] — WP ${spec.baselineWillpower}, Stress ×${spec.stressSensitivity.toFixed(
        2
      )}.`
    );

    if (this.state.time > 0.05) {
      this.addPulse(
        "social",
        entity.position.x,
        entity.position.y - 22,
        `+ ${entity.name} (${spec.shortLabel})`
      );
    }

    this.schedulePersistenceSave();
    return entity;
  }

  public removeEntity(entityId: string): boolean {
    if (this.state.entities.length <= 1) return false;
    const idx = this.state.entities.findIndex((e) => e.id === entityId);
    if (idx === -1) return false;
    this.state.entities.splice(idx, 1);
    this.trackers.delete(entityId);
    for (const remaining of this.state.entities) {
      delete remaining.relationships[entityId];
      delete remaining.habituation[entityId];
    }
    if (this.state.selectedEntityId === entityId) {
      this.state.selectedEntityId = this.state.entities[0]?.id ?? "";
    }
    this.schedulePersistenceSave();
    return true;
  }

  public selectEntity(entityId: string): boolean {
    const exists = this.state.entities.some((e) => e.id === entityId);
    if (!exists) return false;
    this.state.selectedEntityId = entityId;
    return true;
  }

  public findEntityNear(position: Vec2, extraRadius = 14): Entity | null {
    let best: Entity | null = null;
    let bestDist = Infinity;
    for (const entity of this.state.entities) {
      const d = distance(position, entity.position);
      if (d <= entity.radius + extraRadius && d < bestDist) {
        bestDist = d;
        best = entity;
      }
    }
    return best;
  }

  public getSelectedEntity(): Entity | null {
    return (
      this.state.entities.find((e) => e.id === this.state.selectedEntityId) ??
      this.state.entities[0] ??
      null
    );
  }

  public setEntityUpbringing(
    entityId: string,
    upbringing: UpbringingArchetype
  ): void {
    const entity = this.state.entities.find((e) => e.id === entityId);
    if (!entity || entity.upbringing === upbringing) return;

    const spec = UPBRINGING_PROFILES[upbringing];
    entity.upbringing = upbringing;
    entity.baselineWillpower = spec.baselineWillpower;
    entity.stressSensitivity = spec.stressSensitivity;
    entity.comfortBias = spec.comfortBias;
    // Gently shift current willpower & self-awareness toward new archetype baseline
    entity.drives.willpower = clamp(
      entity.drives.willpower * 0.45 + spec.baselineWillpower * 0.55,
      10,
      100
    );
    entity.selfAwareness = clamp(
      entity.selfAwareness * 0.5 + spec.baselineSelfAwareness * 0.5,
      10,
      100
    );
    entity.plasticity.initialStressSensitivity = spec.stressSensitivity;
    entity.plasticity.initialSelfAwareness = spec.baselineSelfAwareness;
    entity.plasticity.baselineSelfAwareness = entity.selfAwareness;
    entity.plasticity.awarenessDrift = 0;
    entity.plasticity.sensitivityDrift = 0;
    entity.affinities = generateHiddenAffinities(upbringing, this.random);
    entity.neuralNetwork = createInitialNeuralNetwork(upbringing, this.random);
    entity.neuralTelemetry = summarizeNeuralTelemetry(entity.neuralNetwork);

    const peers = this.buildPeerSnapshots(entity.id);
    entity.arbitration = arbitrateMinds({
      entityPos: entity.position,
      drives: entity.drives,
      nodes: this.state.nodes,
      nodeMemory: entity.nodeMemory,
      skills: entity.skills,
      affinities: entity.affinities,
      habituation: entity.habituation,
      peers,
      upbringing: entity.upbringing,
      entityComfortBias: entity.comfortBias,
      wanderTarget: entity.wanderTarget,
      worldWidth: this.state.worldWidth,
      worldHeight: this.state.worldHeight,
      timeSinceLastReward: entity.timeSinceLastReward,
      previousActiveMind: entity.arbitration.activeMind,
      previousRationalAction: entity.arbitration.rational.action,
      previousTargetNodeId: entity.arbitration.rational.targetNodeId,
      tuning: this.state.tuning,
      regret: entity.regret,
      selfAwareness: entity.selfAwareness,
      emotionalInertia: entity.emotionalInertia,
      emotionalMemory: entity.emotionalMemory,
      delayedEffects: entity.delayedEffects,
      currentTime: this.state.time,
      hesitating: entity.hesitation.active,
      hesitationOnCooldown: entity.hesitation.cooldown > 0,
      overrideCount: entity.overrideCount,
      stressSensitivity: entity.stressSensitivity,
      relationships: entity.relationships,
      coreBeliefs: entity.coreBeliefs,
      learnedHeuristics: entity.learnedHeuristics,
      vicariousObservations: entity.vicariousObservations,
      socialState: entity.socialState,
      previousDefense: entity.defenseMechanism,
      lifeStage: entity.lifeStage,
      stageAge: entity.stageAge,
      agencyLevel: entity.agencyLevel,
      isTentativePaused: entity.isTentativePaused,
      scannedUnknownNode: this.getTracker(entity.id).scannedUnknownNode,
      familiarityMap: entity.familiarityMap,
      averageFamiliarity: entity.averageFamiliarity,
      entityHeading: entity.heading,
      random: this.random,
      allowStochasticResample: true,
    });
    entity.cognitiveState = entity.arbitration.cognitiveState;
    entity.defenseMechanism = entity.arbitration.defenseMechanism;
    entity.activeThought = entity.arbitration.thought;
    entity.emotion = appraiseEmotion({
      drives: entity.drives,
      arbitration: entity.arbitration,
      somaticSample: entity.arbitration.somaticSample,
      nodeMemory: entity.nodeMemory,
      delayedEffects: entity.delayedEffects,
      scheduledRegretSpikes: entity.scheduledRegretSpikes,
      socialState: entity.socialState,
      regret: entity.regret,
      selfAwareness: entity.selfAwareness,
      emotionalInertia: entity.emotionalInertia,
      corePassion: entity.corePassion,
      skills: entity.skills,
      upbringing: entity.upbringing,
      coreBeliefs: entity.coreBeliefs,
      defenseMechanism: entity.defenseMechanism,
      relationships: entity.relationships,
      previousEmotion: entity.emotion.primary,
      predictionError: entity.surpriseTimer > 0 ? entity.predictionError : 0,
      surpriseValence: entity.surpriseValence,
      surpriseSummary: entity.surpriseSummary,
      allostaticLoad: entity.allostaticLoad,
      allostaticBurnout: entity.allostaticBurnout,
      consolidating: entity.consolidating,
      lifeStage: entity.lifeStage,
      averageFamiliarity: entity.averageFamiliarity,
    });

    this.addPulse(
      "pattern",
      entity.position.x,
      entity.position.y - 22,
      `${entity.name}: ${spec.shortLabel}`
    );
    this.pushLog(
      entity,
      "event",
      `Upbringing switched to ${spec.label} — ${spec.tagline}.`
    );
    this.schedulePersistenceSave();
  }

  /**
   * Client-side cross-session hydration from localStorage.
   * Restores each entity's learned heuristics, core beliefs, skills, affinities, and neuroplasticity drift.
   */
  public hydrateFromPersistence(): {
    restored: boolean;
    entityCount: number;
    savedAt: number | null;
  } {
    this.persistenceEnabled = true;
    const persisted = loadPersistedMindMemory();
    if (!persisted || persisted.entities.length === 0) {
      return { restored: false, entityCount: 0, savedAt: null };
    }

    const profiles = persisted.entities.slice(0, this.config.maxEntities);
    for (let i = 0; i < profiles.length; i++) {
      const profile = profiles[i];
      let target = this.state.entities[i];
      if (!target) {
        const spawned = this.spawnEntity(profile.upbringing);
        if (!spawned) continue;
        target = spawned;
      }
      this.applyPersistedProfile(target, profile);
    }

    if (this.state.entities[0]) {
      this.state.selectedEntityId = this.state.entities[0].id;
    }

    return {
      restored: true,
      entityCount: profiles.length,
      savedAt: persisted.savedAt,
    };
  }

  private applyPersistedProfile(
    entity: Entity,
    profile: PersistedEntityMemory
  ): void {
    const spec = UPBRINGING_PROFILES[profile.upbringing];
    entity.upbringing = profile.upbringing;
    entity.baselineWillpower = spec.baselineWillpower;
    entity.comfortBias = spec.comfortBias;
    entity.stressSensitivity = profile.stressSensitivity;
    entity.selfAwareness = profile.selfAwareness;
    entity.skills = { ...profile.skills };
    entity.affinities = { ...profile.affinities };
    entity.corePassion =
      profile.corePassion ?? getCorePassion(entity.skills);
    entity.dominantPassion =
      profile.dominantPassion ?? getDominantPassion(entity.skills, 20);
    entity.learnedHeuristics = profile.learnedHeuristics.map((h) => ({ ...h }));
    entity.coreBeliefs =
      profile.coreBeliefs.length > 0
        ? profile.coreBeliefs.map((b) => ({ ...b }))
        : createInitialCoreBeliefs(profile.upbringing, this.state.time);
    entity.plasticity = { ...profile.plasticity };
    entity.allostaticLoad = clamp(profile.allostaticLoad ?? 0, 0, 100);
    entity.allostaticBurnout = entity.allostaticLoad >= 72;
    entity.neuralNetwork = createInitialNeuralNetwork(
      profile.upbringing,
      this.random
    );
    if (profile.neuralSnapshot) {
      entity.neuralNetwork.synapses = profile.neuralSnapshot.synapses.map((s) => ({
        ...s,
      }));
      entity.neuralNetwork.neuralHealth = profile.neuralSnapshot.neuralHealth;
      entity.neuralNetwork.prunedCount = profile.neuralSnapshot.prunedCount;
      entity.neuralNetwork.sproutedCount = profile.neuralSnapshot.sproutedCount;
      entity.neuralNetwork.traumaDampened = profile.neuralSnapshot.traumaDampened;
      entity.neuralNetwork.lastStructuralEvent =
        profile.neuralSnapshot.lastStructuralEvent;
      entity.neuralNetwork.nextSynapseSeq =
        entity.neuralNetwork.synapses.length + 12;
    }
    entity.neuralTelemetry = summarizeNeuralTelemetry(entity.neuralNetwork);
    const restoredWillpowerCap = computeAllostaticWillpowerCap(
      entity.allostaticLoad
    );
    entity.drives.willpower = clamp(
      Math.min(spec.baselineWillpower, restoredWillpowerCap),
      10,
      100
    );

    const peers = this.buildPeerSnapshots(entity.id);
    entity.arbitration = arbitrateMinds({
      entityPos: entity.position,
      drives: entity.drives,
      nodes: this.state.nodes,
      nodeMemory: entity.nodeMemory,
      skills: entity.skills,
      affinities: entity.affinities,
      habituation: entity.habituation,
      peers,
      upbringing: entity.upbringing,
      entityComfortBias: entity.comfortBias,
      wanderTarget: entity.wanderTarget,
      worldWidth: this.state.worldWidth,
      worldHeight: this.state.worldHeight,
      timeSinceLastReward: entity.timeSinceLastReward,
      previousActiveMind: entity.arbitration.activeMind,
      previousRationalAction: entity.arbitration.rational.action,
      previousTargetNodeId: entity.arbitration.rational.targetNodeId,
      tuning: this.state.tuning,
      regret: entity.regret,
      selfAwareness: entity.selfAwareness,
      emotionalInertia: entity.emotionalInertia,
      emotionalMemory: entity.emotionalMemory,
      delayedEffects: entity.delayedEffects,
      currentTime: this.state.time,
      hesitating: entity.hesitation.active,
      hesitationOnCooldown: entity.hesitation.cooldown > 0,
      overrideCount: entity.overrideCount,
      stressSensitivity: entity.stressSensitivity,
      relationships: entity.relationships,
      coreBeliefs: entity.coreBeliefs,
      learnedHeuristics: entity.learnedHeuristics,
      vicariousObservations: entity.vicariousObservations,
      socialState: entity.socialState,
      previousDefense: entity.defenseMechanism,
      currentEmotion: entity.emotion.primary,
      allostaticLoad: entity.allostaticLoad,
      allostaticBurnout: entity.allostaticBurnout,
      lifeStage: entity.lifeStage,
      stageAge: entity.stageAge,
      agencyLevel: entity.agencyLevel,
      isTentativePaused: entity.isTentativePaused,
      scannedUnknownNode: null,
      familiarityMap: entity.familiarityMap,
      averageFamiliarity: entity.averageFamiliarity,
      entityHeading: entity.heading,
      random: this.random,
      allowStochasticResample: true,
    });
    entity.cognitiveState = entity.arbitration.cognitiveState;
    entity.defenseMechanism = entity.arbitration.defenseMechanism;
    entity.activeThought = entity.arbitration.thought;
    entity.emotion = appraiseEmotion({
      drives: entity.drives,
      arbitration: entity.arbitration,
      somaticSample: entity.arbitration.somaticSample,
      nodeMemory: entity.nodeMemory,
      delayedEffects: entity.delayedEffects,
      scheduledRegretSpikes: entity.scheduledRegretSpikes,
      socialState: entity.socialState,
      regret: entity.regret,
      selfAwareness: entity.selfAwareness,
      emotionalInertia: entity.emotionalInertia,
      corePassion: entity.corePassion,
      skills: entity.skills,
      upbringing: entity.upbringing,
      coreBeliefs: entity.coreBeliefs,
      defenseMechanism: entity.defenseMechanism,
      relationships: entity.relationships,
      allostaticLoad: entity.allostaticLoad,
      allostaticBurnout: entity.allostaticBurnout,
      lifeStage: entity.lifeStage,
      averageFamiliarity: entity.averageFamiliarity,
    });

    const maxSkill = Math.max(
      entity.skills.art,
      entity.skills.science,
      entity.skills.rhythm
    );
    if (
      entity.learnedHeuristics.length > 0 ||
      maxSkill >= 5 ||
      Math.abs(entity.plasticity.awarenessDrift) >= 0.5 ||
      Math.abs(entity.plasticity.sensitivityDrift) >= 0.02
    ) {
      this.pushLog(
        entity,
        "learning",
        `Restored persisted wisdom: ${entity.learnedHeuristics.length} rules, ${entity.coreBeliefs.length} beliefs, awareness ${Math.round(
          entity.selfAwareness
        )}%, peak skill ${Math.round(maxSkill)}%.`
      );
    }
  }

  private schedulePersistenceSave(): void {
    if (!this.persistenceEnabled) return;
    this.persistence.schedule(() => this.state.entities);
  }

  public flushPersistence(): void {
    if (!this.persistenceEnabled) return;
    this.persistence.flush(() => this.state.entities);
  }

  /**
   * Clears cross-session persisted localStorage memory and resets every entity's
   * learned heuristics, core beliefs, skills, observations, and neuroplasticity drift.
   */
  public wipeMemory(): void {
    this.persistence.cancel();
    clearPersistedMindMemory();

    for (const entity of this.state.entities) {
      const spec = UPBRINGING_PROFILES[entity.upbringing];
      entity.learnedHeuristics = [];
      entity.vicariousObservations = [];
      entity.coreBeliefs = createInitialCoreBeliefs(
        entity.upbringing,
        this.state.time
      );
      entity.skills = { art: 0, science: 0, rhythm: 0 };
      entity.affinities = generateHiddenAffinities(
        entity.upbringing,
        this.random
      );
      entity.corePassion = null;
      entity.dominantPassion = null;
      entity.inFlowState = false;
      entity.flowDomain = null;
      entity.frustrated = false;
      entity.regret = 0;
      entity.selfAwareness = spec.baselineSelfAwareness;
      entity.stressSensitivity = spec.stressSensitivity;
      entity.emotionalInertia = 0;
      entity.plasticity = createInitialPlasticityHistory(
        spec.baselineSelfAwareness,
        spec.stressSensitivity
      );
      entity.neuralNetwork = createInitialNeuralNetwork(
        entity.upbringing,
        this.random
      );
      entity.neuralTelemetry = summarizeNeuralTelemetry(entity.neuralNetwork);
      entity.emotionalMemory = [];
      entity.nodeMemory = {};
      entity.scheduledRegretSpikes = [];
      entity.pendingDissonanceRisk = 0;
      entity.pendingDissonanceTimer = 0;
      entity.pendingDissonanceLabel = null;
      entity.activeRationalization = null;
      entity.expectedOutcome = null;
      entity.predictionError = 0;
      entity.surpriseValence = 0;
      entity.surpriseSummary = null;
      entity.surpriseTimer = 0;
      entity.allostaticLoad = 0;
      entity.allostaticBurnout = false;
      entity.consolidating = false;
      entity.consolidationProgress = 0;
      entity.lastConsolidationSummary = null;
      entity.lifeStage = "awakening";
      entity.lifeAge = 0;
      entity.stageAge = 0;
      entity.awakeningDuration = 3.0 + this.random() * 2.0;
      entity.orientingDuration = 4.0 + this.random() * 2.0;
      entity.orientScanDir = this.random() < 0.5 ? -1 : 1;
      entity.orientScanSpeed = 0.45 + this.random() * 0.28;
      entity.isTentativePaused = false;
      entity.agencyLevel = 0;
      entity.velocity = { x: 0, y: 0 };
      entity.familiarityMap = createEmptyFamiliarityMap();
      entity.averageFamiliarity = 0;
      entity.interoception = {
        energySensed: entity.drives.energy,
        stressSensed: entity.drives.stress,
        baselinePulse: 0.5,
      };

      const tracker = this.getTracker(entity.id);
      tracker.lastVicariousFlowNotice = {};
      tracker.lastVicariousCrashNotice = {};
      tracker.wasInFlow = false;
      tracker.restSettleTime = 0;
      tracker.consolidationAccum = 0;
      tracker.committedTargetKey = null;
      tracker.chaoticExpectedMap = {};
      tracker.decisionSampleCooldown = 0;
      tracker.scannedUnknownNode = null;

      const peers = this.buildPeerSnapshots(entity.id);
      entity.arbitration = arbitrateMinds({
        entityPos: entity.position,
        drives: entity.drives,
        nodes: this.state.nodes,
        nodeMemory: entity.nodeMemory,
        skills: entity.skills,
        affinities: entity.affinities,
        habituation: entity.habituation,
        peers,
        upbringing: entity.upbringing,
        entityComfortBias: entity.comfortBias,
        wanderTarget: entity.wanderTarget,
        worldWidth: this.state.worldWidth,
        worldHeight: this.state.worldHeight,
        timeSinceLastReward: entity.timeSinceLastReward,
        previousActiveMind: "rational",
        previousRationalAction: "sense_self",
        previousTargetNodeId: null,
        tuning: this.state.tuning,
        regret: 0,
        selfAwareness: entity.selfAwareness,
        emotionalInertia: 0,
        emotionalMemory: [],
        delayedEffects: entity.delayedEffects,
        currentTime: this.state.time,
        hesitating: false,
        hesitationOnCooldown: false,
        overrideCount: entity.overrideCount,
        stressSensitivity: entity.stressSensitivity,
        relationships: entity.relationships,
        coreBeliefs: entity.coreBeliefs,
        learnedHeuristics: [],
        vicariousObservations: [],
        socialState: entity.socialState,
        previousDefense: createIdleDefenseState(),
        lifeStage: entity.lifeStage,
        stageAge: entity.stageAge,
        agencyLevel: entity.agencyLevel,
        isTentativePaused: false,
        scannedUnknownNode: null,
        familiarityMap: entity.familiarityMap,
        averageFamiliarity: 0,
        entityHeading: entity.heading,
        random: this.random,
        allowStochasticResample: true,
      });
      entity.cognitiveState = entity.arbitration.cognitiveState;
      entity.defenseMechanism = entity.arbitration.defenseMechanism;
      entity.activeThought = entity.arbitration.thought;
      entity.emotion = appraiseEmotion({
        drives: entity.drives,
        arbitration: entity.arbitration,
        somaticSample: entity.arbitration.somaticSample,
        nodeMemory: entity.nodeMemory,
        delayedEffects: entity.delayedEffects,
        scheduledRegretSpikes: [],
        socialState: entity.socialState,
        regret: 0,
        selfAwareness: entity.selfAwareness,
        emotionalInertia: 0,
        corePassion: null,
        skills: entity.skills,
        upbringing: entity.upbringing,
        coreBeliefs: entity.coreBeliefs,
        defenseMechanism: entity.defenseMechanism,
        relationships: entity.relationships,
        lifeStage: entity.lifeStage,
        averageFamiliarity: 0,
      });

      this.addPulse(
        "pattern",
        entity.position.x,
        entity.position.y - 24,
        "Memory Wiped"
      );
      this.pushLog(
        entity,
        "event",
        "Memory wiped — learned heuristics, core beliefs, skills, and neuroplasticity drift reset."
      );
    }
  }

  public setTuning(partial: Partial<TuningParams>): void {
    this.state.tuning = {
      impulsivity: clamp(
        partial.impulsivity ?? this.state.tuning.impulsivity,
        0.3,
        2.0
      ),
      comfortBias: clamp(
        partial.comfortBias ?? this.state.tuning.comfortBias,
        0.2,
        2.0
      ),
      boredomSensitivity: clamp(
        partial.boredomSensitivity ?? this.state.tuning.boredomSensitivity,
        0.2,
        2.0
      ),
    };
  }

  public resetTuning(): void {
    this.state.tuning = { ...DEFAULT_TUNING };
  }

  public reset(): void {
    const preservedTuning = { ...this.state.tuning };
    const selected = this.getSelectedEntity();
    const preservedUpbringing = selected?.upbringing ?? DEFAULT_UPBRINGING;

    // Fresh non-repeating entropy on every reset so coordinates, heading, drives, synapses & choices always vary
    this.reseedFresh();

    this.idCounter = 1;
    this.entityCounter = 0;
    this.nodeCounters = {
      recharge: 0,
      reward: 0,
      chaotic: 0,
      art: 0,
      science: 0,
      rhythm: 0,
    };
    this.trackers.clear();

    this.state = this.createEmptyWorld(preservedTuning);
    this.seedDefaultScenario(preservedUpbringing);
  }

  public clearNodes(): void {
    this.state.nodes = [];
    this.nodeCounters = {
      recharge: 0,
      reward: 0,
      chaotic: 0,
      art: 0,
      science: 0,
      rhythm: 0,
    };
    for (const entity of this.state.entities) {
      entity.nodeMemory = {};
      entity.delayedEffects = [];
      entity.habituation = {};
      entity.familiarityMap.nodes = {};
      entity.averageFamiliarity = computeAverageFamiliarity(
        entity.familiarityMap,
        this.state.nodes
      );
      this.pushLog(entity, "event", "Cleared all world nodes and node memory.");
    }
  }

  public addNode(type: NodeType, position: Vec2): WorldNode {
    const spec = NODE_DEFAULTS[type];
    this.nodeCounters[type] += 1;

    const margin = spec.radius + 10;
    const clampedPos: Vec2 = {
      x: clamp(position.x, margin, this.state.worldWidth - margin),
      y: clamp(position.y, margin, this.state.worldHeight - margin),
    };

    const node: WorldNode = {
      id: this.nextId(type),
      type,
      position: clampedPos,
      radius: spec.radius,
      influenceRadius: spec.influenceRadius,
      intensity: 1,
      cooldown: 0,
      perceivedComfort: spec.perceivedComfort,
      curiosityPull: spec.curiosityPull,
      createdAt: this.state.time,
      label: `${spec.prefix} #${this.nodeCounters[type]}`,
    };

    this.state.nodes.push(node);

    // Newly spawned nodes start at 0.0 familiarity ('unknown_stimulus') for all entities
    for (const entity of this.state.entities) {
      entity.averageFamiliarity = computeAverageFamiliarity(
        entity.familiarityMap,
        this.state.nodes
      );
    }

    if (this.state.time > 0.05) {
      this.addPulse(type, clampedPos.x, clampedPos.y, `Spawned ${node.label}`);
    }

    return node;
  }

  public removeNodeNear(position: Vec2, maxDist = 36): WorldNode | null {
    let closestIndex = -1;
    let closestDist = maxDist;

    for (let i = 0; i < this.state.nodes.length; i++) {
      const node = this.state.nodes[i];
      const d = distance(position, node.position);
      if (d <= Math.max(maxDist, node.radius + 8) && d < closestDist) {
        closestDist = d;
        closestIndex = i;
      }
    }

    if (closestIndex === -1) return null;
    const [removed] = this.state.nodes.splice(closestIndex, 1);
    for (const entity of this.state.entities) {
      delete entity.nodeMemory[removed.id];
      delete entity.habituation[removed.id];
      delete entity.familiarityMap.nodes[removed.id];
      entity.averageFamiliarity = computeAverageFamiliarity(
        entity.familiarityMap,
        this.state.nodes
      );
    }
    return removed;
  }

  public resizeWorld(width: number, height: number): void {
    if (width < 200 || height < 200) return;
    const scaleX = width / this.state.worldWidth;
    const scaleY = height / this.state.worldHeight;

    this.state.worldWidth = width;
    this.state.worldHeight = height;
    this.config.worldWidth = width;
    this.config.worldHeight = height;

    for (const entity of this.state.entities) {
      entity.position.x = clamp(entity.position.x * scaleX, 20, width - 20);
      entity.position.y = clamp(entity.position.y * scaleY, 20, height - 20);
      entity.wanderTarget.x = clamp(
        entity.wanderTarget.x * scaleX,
        40,
        width - 40
      );
      entity.wanderTarget.y = clamp(
        entity.wanderTarget.y * scaleY,
        40,
        height - 40
      );
      for (const h of entity.emotionalMemory) {
        h.x = clamp(h.x * scaleX, 24, width - 24);
        h.y = clamp(h.y * scaleY, 24, height - 24);
      }
      for (const obs of entity.vicariousObservations) {
        if (obs.sourcePosition) {
          obs.sourcePosition.x = clamp(obs.sourcePosition.x * scaleX, 24, width - 24);
          obs.sourcePosition.y = clamp(obs.sourcePosition.y * scaleY, 24, height - 24);
        }
      }
    }

    for (const node of this.state.nodes) {
      node.position.x = clamp(node.position.x * scaleX, 32, width - 32);
      node.position.y = clamp(node.position.y * scaleY, 32, height - 32);
    }
  }

  public getState(): SimulationState {
    return this.state;
  }

  /**
   * Returns a cloned snapshot safe for React UI rendering.
   */
  public getSnapshot(): SimulationState {
    return {
      time: this.state.time,
      tick: this.state.tick,
      worldWidth: this.state.worldWidth,
      worldHeight: this.state.worldHeight,
      tuning: { ...this.state.tuning },
      selectedEntityId: this.state.selectedEntityId,
      entities: this.state.entities.map((e) => {
        const clonedMemory: Record<string, NodeMemoryEntry> = {};
        for (const [id, entry] of Object.entries(e.nodeMemory)) {
          clonedMemory[id] = { ...entry };
        }
        const clonedRelationships: Record<string, RelationshipMemory> = {};
        for (const [peerId, rel] of Object.entries(e.relationships)) {
          clonedRelationships[peerId] = { ...rel };
        }
        return {
          ...e,
          position: { ...e.position },
          velocity: { ...e.velocity },
          interoception: { ...e.interoception },
          familiarityMap: cloneFamiliarityMap(e.familiarityMap),
          affinities: { ...e.affinities },
          skills: { ...e.skills },
          drives: { ...e.drives },
          arbitration: {
            ...e.arbitration,
            rational: {
              ...e.arbitration.rational,
              foresight: {
                ...e.arbitration.rational.foresight,
                step1: { ...e.arbitration.rational.foresight.step1 },
                step2: { ...e.arbitration.rational.foresight.step2 },
              },
            },
            impulse: {
              ...e.arbitration.impulse,
              foresight: {
                ...e.arbitration.impulse.foresight,
                step1: { ...e.arbitration.impulse.foresight.step1 },
                step2: { ...e.arbitration.impulse.foresight.step2 },
              },
            },
            chosen: {
              ...e.arbitration.chosen,
              foresight: {
                ...e.arbitration.chosen.foresight,
                step1: { ...e.arbitration.chosen.foresight.step1 },
                step2: { ...e.arbitration.chosen.foresight.step2 },
              },
            },
            impulseForesight: {
              ...e.arbitration.impulseForesight,
              step1: { ...e.arbitration.impulseForesight.step1 },
              step2: { ...e.arbitration.impulseForesight.step2 },
            },
            defenseMechanism: { ...e.arbitration.defenseMechanism },
            moodPerceptionBias: e.arbitration.moodPerceptionBias
              ? { ...e.arbitration.moodPerceptionBias }
              : undefined,
            neuralReadout: e.arbitration.neuralReadout
              ? { ...e.arbitration.neuralReadout }
              : undefined,
            somaticSample: {
              ...e.arbitration.somaticSample,
              dominantMemory: e.arbitration.somaticSample.dominantMemory
                ? { ...e.arbitration.somaticSample.dominantMemory }
                : null,
              nearestNegative: e.arbitration.somaticSample.nearestNegative
                ? { ...e.arbitration.somaticSample.nearestNegative }
                : null,
              nearestPositive: e.arbitration.somaticSample.nearestPositive
                ? { ...e.arbitration.somaticSample.nearestPositive }
                : null,
            },
          },
          emotion: {
            ...e.emotion,
            scores: { ...e.emotion.scores },
          },
          expectedOutcome: e.expectedOutcome ? { ...e.expectedOutcome } : null,
          defenseMechanism: { ...e.defenseMechanism },
          coreBeliefs: e.coreBeliefs.map((b) => ({ ...b })),
          learnedHeuristics: e.learnedHeuristics.map((h) => ({ ...h })),
          neuralNetwork: cloneNeuralNetworkState(e.neuralNetwork),
          neuralTelemetry: {
            ...e.neuralTelemetry,
            dominantPathway: e.neuralTelemetry.dominantPathway
              ? { ...e.neuralTelemetry.dominantPathway }
              : null,
            counterPathway: e.neuralTelemetry.counterPathway
              ? { ...e.neuralTelemetry.counterPathway }
              : null,
            modulators: { ...e.neuralTelemetry.modulators },
          },
          vicariousObservations: e.vicariousObservations.map((o) => ({
            ...o,
            sourcePosition: o.sourcePosition ? { ...o.sourcePosition } : undefined,
          })),
          plasticity: { ...e.plasticity },
          relationships: clonedRelationships,
          hesitation: { ...e.hesitation },
          emotionalMemory: e.emotionalMemory.map((h) => ({ ...h })),
          scheduledRegretSpikes: e.scheduledRegretSpikes.map((s) => ({ ...s })),
          nodeMemory: clonedMemory,
          habituation: { ...e.habituation },
          delayedEffects: e.delayedEffects.map((d) => ({ ...d })),
          socialState: { ...e.socialState },
          decisionLog: e.decisionLog.slice(),
          wanderTarget: { ...e.wanderTarget },
          trail: e.trail.map((p) => ({ ...p })),
        };
      }),
      nodes: this.state.nodes.map((n) => ({
        ...n,
        position: { ...n.position },
      })),
      pulses: this.state.pulses.map((p) => ({ ...p })),
      socialLinks: this.state.socialLinks.map((l) => ({ ...l })),
    };
  }

  private getTracker(entityId: string): EntityRuntimeTracker {
    let t = this.trackers.get(entityId);
    if (!t) {
      t = createEmptyTracker();
      this.trackers.set(entityId, t);
    }
    return t;
  }

  private getOrCreateMemory(entity: Entity, node: WorldNode): NodeMemoryEntry {
    const existing = entity.nodeMemory[node.id];
    if (existing) {
      return existing;
    }
    const created: NodeMemoryEntry = {
      nodeId: node.id,
      nodeType: node.type,
      label: node.label,
      interactions: 0,
      painfulContacts: 0,
      totalStressCost: 0,
      totalEnergyCost: 0,
      flaggedAsTrap: false,
      flaggedAt: null,
      lastContactAt: this.state.time,
    };
    entity.nodeMemory[node.id] = created;
    return created;
  }

  private buildPeerSnapshots(excludeId: string): PeerSnapshot[] {
    const peers: PeerSnapshot[] = [];
    for (const e of this.state.entities) {
      if (e.id === excludeId) continue;
      peers.push({
        id: e.id,
        name: e.name,
        position: e.position,
        stress: e.drives.stress,
        upbringing: e.upbringing,
        inFlowState: e.inFlowState,
      });
    }
    return peers;
  }

  /**
   * Advances the simulation by `dt` seconds (clamped for numerical stability).
   */
  public step(rawDt: number): void {
    const dt = clamp(rawDt, 0.001, 0.08);
    this.state.time += dt;
    this.state.tick += 1;

    // 1. Update global node cooldowns & charge
    for (const node of this.state.nodes) {
      if (node.cooldown > 0) {
        node.cooldown = Math.max(0, node.cooldown - dt);
      }
      if (node.intensity < 1) {
        node.intensity = clamp(node.intensity + dt * 0.28, 0, 1);
      }
    }

    // 2. Social Contagion & Co-Regulation across entities
    this.processSocialInteractions(dt);

    // 3. Step each entity's brain, movement, physiology, curiosity, & skills
    for (const entity of this.state.entities) {
      this.stepEntity(entity, dt);
    }

    // 4. Soft entity-entity separation so peers don't stack invisibly
    this.resolveEntitySeparation(dt);

    // 5. Update floating feedback pulses
    for (let i = this.state.pulses.length - 1; i >= 0; i--) {
      const pulse = this.state.pulses[i];
      pulse.ttl -= dt;
      pulse.y -= 16 * dt;
      if (pulse.ttl <= 0) {
        this.state.pulses.splice(i, 1);
      }
    }

    // 6. Debounced cross-session persistence of learned heuristics, beliefs, skills & plasticity
    this.schedulePersistenceSave();
  }

  private processSocialInteractions(dt: number): void {
    const entities = this.state.entities;
    const links: SocialLink[] = [];

    for (const e of entities) {
      e.socialState = {
        activeReaction: null,
        nearbyPeerCount: 0,
        nearestPeerId: null,
        stressDeltaPerSec: 0,
        label: null,
      };
    }

    if (entities.length < 2) {
      this.state.socialLinks = links;
      return;
    }

    const existingPeerIds = new Set(entities.map((e) => e.id));

    for (let i = 0; i < entities.length; i++) {
      const a = entities[i];
      let nearestDist = Infinity;
      let nearestId: string | null = null;
      let nearbyCount = 0;
      let stressRate = 0;
      let hasCoRegSource = false;
      let isCoRegulatingPeer = false;
      let isCrowdedAvoidant = false;
      let drawnToStressPeer = false;
      let feltContagion = false;
      const nearbyPeerIds = new Set<string>();

      for (let j = 0; j < entities.length; j++) {
        if (i === j) continue;
        const b = entities[j];
        const d = distance(a.position, b.position);

        // Observational learning: noticing a peer in Flow within perception radius
        if (
          b.inFlowState &&
          b.flowDomain &&
          d <= OBSERVATION_PERCEPTION_RADIUS
        ) {
          this.observePeerFlow(a, b, b.flowDomain, b.position, undefined, d);
        }

        if (d > SOCIAL_PROXIMITY_RADIUS) continue;

        nearbyCount += 1;
        nearbyPeerIds.add(b.id);
        if (d < nearestDist) {
          nearestDist = d;
          nearestId = b.id;
        }
        const prox = clamp(1 - d / SOCIAL_PROXIMITY_RADIUS, 0.1, 1);

        // Habituation builds toward nearby peers (lowering curiosity novelty)
        const prevHab = a.habituation[b.id] ?? 0;
        a.habituation[b.id] = clamp(prevHab + 0.12 * prox * dt, 0, 1);

        let peerStressCaused = 0;
        let peerComfortGiven = 0;

        // 1. Secure Co-Regulation: 'secure' peer lowers nearby entity's stress
        if (b.upbringing === "secure") {
          const soothe = 7.8 * prox;
          stressRate -= soothe;
          peerComfortGiven += soothe * dt;
          a.drives.willpower = clamp(
            a.drives.willpower + 1.8 * prox * dt,
            0,
            100
          );
          hasCoRegSource = true;
          links.push({
            fromId: b.id,
            toId: a.id,
            kind: "co_regulate",
            strength: prox,
          });
        }

        if (a.upbringing === "secure" && b.drives.stress > 15) {
          isCoRegulatingPeer = true;
        }

        // 2. Avoidant Crowding: 'avoidant' gains stress when crowded
        if (a.upbringing === "avoidant" && d < AVOIDANT_CROWD_RADIUS) {
          const crowdProx = clamp(1 - d / AVOIDANT_CROWD_RADIUS, 0.15, 1);
          const crowdStress = 6.2 * crowdProx * a.stressSensitivity;
          stressRate += crowdStress;
          peerStressCaused += crowdStress * dt;
          isCrowdedAvoidant = true;
          links.push({
            fromId: a.id,
            toId: b.id,
            kind: "crowded",
            strength: crowdProx,
          });
        }

        // 3. Chaotic drawn toward high-stress peers + emotional contagion
        if (
          a.upbringing === "chaotic" &&
          b.drives.stress >= CHAOTIC_STRESS_PEER_THRESHOLD
        ) {
          drawnToStressPeer = true;
          if (b.upbringing !== "secure") {
            const pullStress = 3.6 * prox * a.stressSensitivity;
            stressRate += pullStress;
            peerStressCaused += pullStress * dt;
          }
          links.push({
            fromId: a.id,
            toId: b.id,
            kind: "stress_pull",
            strength: prox,
          });
        } else if (
          a.upbringing !== "secure" &&
          b.upbringing !== "secure" &&
          b.drives.stress > 58 &&
          d < 105
        ) {
          // General mild stress contagion between close non-secure peers
          const contagionStress = 2.6 * prox * a.stressSensitivity;
          stressRate += contagionStress;
          peerStressCaused += contagionStress * dt;
          feltContagion = true;
          if (i < j) {
            links.push({
              fromId: b.id,
              toId: a.id,
              kind: "contagion",
              strength: prox,
            });
          }
        }

        // 4. Update per-peer Relational Memory & Trust
        a.relationships[b.id] = updateRelationshipMemory(a.relationships[b.id], {
          peerId: b.id,
          peerName: b.name,
          proximity: prox,
          stressCausedDelta: peerStressCaused,
          comfortGivenDelta: peerComfortGiven,
          peerInFlow: b.inFlowState,
          upbringing: a.upbringing,
          dt,
          timestamp: this.state.time,
        });
      }

      a.relationships = decayRelationshipMemories(
        a.relationships,
        existingPeerIds,
        nearbyPeerIds,
        dt
      );

      if (stressRate !== 0) {
        a.drives.stress = clamp(a.drives.stress + stressRate * dt, 0, 100);
      }

      let activeReaction: Entity["socialState"]["activeReaction"] = null;
      let label: string | null = null;
      if (isCrowdedAvoidant) {
        activeReaction = "crowded";
        label = "Crowded (+Stress)";
      } else if (drawnToStressPeer) {
        activeReaction = "drawn_to_stress";
        label = "Drawn to Stress";
      } else if (hasCoRegSource && stressRate < -0.5) {
        activeReaction = "soothed";
        label = "Co-Regulated (-Stress)";
      } else if (isCoRegulatingPeer) {
        activeReaction = "co_regulating";
        label = "Co-Regulating";
      } else if (feltContagion) {
        activeReaction = "contagion";
        label = "Stress Contagion";
      }

      a.socialState = {
        activeReaction,
        nearbyPeerCount: nearbyCount,
        nearestPeerId: nearestId,
        stressDeltaPerSec: stressRate,
        label,
      };

      const tracker = this.getTracker(a.id);
      if (
        activeReaction &&
        this.state.time - tracker.lastSocialLogTime > 9.5
      ) {
        tracker.lastSocialLogTime = this.state.time;
        if (activeReaction === "soothed") {
          this.pushLog(
            a,
            "social",
            "Co-regulated by nearby Secure peer — stress easing."
          );
          this.addPulse(
            "social",
            a.position.x,
            a.position.y - 20,
            "Co-Regulated -Stress"
          );
        } else if (activeReaction === "crowded") {
          this.pushLog(
            a,
            "social",
            `Avoidant crowding (${nearbyCount} nearby) — stress climbing, drifting away.`
          );
          this.addPulse(
            "social",
            a.position.x,
            a.position.y - 20,
            "Crowded +Stress"
          );
        } else if (activeReaction === "drawn_to_stress") {
          this.pushLog(
            a,
            "social",
            "Chaotic pull toward nearby high-stress peer."
          );
        }
      }
    }

    this.state.socialLinks = links;
  }

  private stepEntity(entity: Entity, dt: number): void {
    const drives = entity.drives;
    const spec = UPBRINGING_PROFILES[entity.upbringing];
    const tracker = this.getTracker(entity.id);
    const tuning = this.state.tuning;

    // 0. Developmental Awakening Stages & Internal Self-Sensing (Interoception)
    entity.lifeAge += dt;
    entity.stageAge += dt;
    entity.interoception = {
      energySensed: drives.energy,
      stressSensed: drives.stress,
      baselinePulse: 0.5 + 0.5 * Math.sin(entity.lifeAge * 2.6),
    };

    if (entity.lifeStage === "awakening") {
      entity.velocity.x = 0;
      entity.velocity.y = 0;
      entity.agencyLevel = 0;
      entity.isTentativePaused = false;
      tracker.scannedUnknownNode = null;

      if (entity.stageAge >= entity.awakeningDuration) {
        entity.lifeStage = "orienting";
        entity.stageAge = 0;
        entity.agencyLevel = 0.08;
        this.addPulse(
          "pattern",
          entity.position.x,
          entity.position.y - 24,
          "Orienting Gaze"
        );
        this.pushLog(
          entity,
          "event",
          "Internal self-sensing settled — rotating gaze in place to scan unfamiliar surroundings."
        );
      }
    } else if (entity.lifeStage === "orienting") {
      entity.velocity.x = 0;
      entity.velocity.y = 0;
      entity.agencyLevel = 0.08;
      entity.isTentativePaused = false;

      // Slowly rotate gaze/perception angle in place to scan distant unknown stimuli
      const scanSpeed = tracker.scannedUnknownNode
        ? entity.orientScanSpeed * 0.48
        : entity.orientScanSpeed;
      entity.heading =
        (entity.heading + entity.orientScanDir * scanSpeed * dt + Math.PI * 2) %
        (Math.PI * 2);

      if (entity.stageAge >= entity.orientingDuration) {
        entity.lifeStage = "tentative";
        entity.stageAge = 0;
        entity.agencyLevel = 0.25;
        entity.isTentativePaused = false;
        tracker.tentativePhaseTimer = 1.3 + this.random() * 1.1;
        tracker.decisionSampleCooldown = 0;
        this.addPulse(
          "pattern",
          entity.position.x,
          entity.position.y - 24,
          "Tentative Exploration"
        );
        this.pushLog(
          entity,
          "event",
          "Orientation complete — taking slow tentative steps as curiosity begins overcoming strangeness."
        );
      }
    } else if (entity.lifeStage === "tentative") {
      // Frequent brief pauses during tentative movement as curiosity overcomes initial strangeness
      tracker.tentativePhaseTimer -= dt;
      if (tracker.tentativePhaseTimer <= 0) {
        entity.isTentativePaused = !entity.isTentativePaused;
        if (entity.isTentativePaused) {
          tracker.tentativePhaseTimer = 0.65 + this.random() * 0.8;
          tracker.tentativeGlanceDir = this.random() < 0.5 ? -1 : 1;
        } else {
          tracker.tentativePhaseTimer = 1.45 + this.random() * 1.35;
          tracker.decisionSampleCooldown = 0;
        }
      }
      if (entity.isTentativePaused) {
        entity.heading =
          (entity.heading + tracker.tentativeGlanceDir * 0.36 * dt + Math.PI * 2) %
          (Math.PI * 2);
      }

      entity.agencyLevel = clamp(0.25 + entity.averageFamiliarity * 1.15, 0.25, 0.55);

      const recognizedNodesCount = this.state.nodes.filter(
        (n) =>
          getNodeFamiliarity(entity.familiarityMap, n.id) >=
          FAMILIARITY_RECOGNITION_THRESHOLD
      ).length;
      const readyForAutonomy =
        entity.averageFamiliarity >= 0.24 ||
        (recognizedNodesCount >= 2 && entity.averageFamiliarity >= 0.16) ||
        (this.state.nodes.length === 0 && entity.stageAge >= 12) ||
        (entity.stageAge >= 22 && entity.averageFamiliarity >= 0.12);

      if (readyForAutonomy) {
        entity.lifeStage = "autonomous";
        entity.stageAge = 0;
        entity.isTentativePaused = false;
        entity.agencyLevel = clamp(0.58 + entity.averageFamiliarity * 0.5, 0.58, 1);
        tracker.decisionSampleCooldown = 0;
        this.addPulse(
          "flow",
          entity.position.x,
          entity.position.y - 26,
          "Autonomous Agency"
        );
        this.pushLog(
          entity,
          "event",
          `Environmental familiarity reached ${Math.round(
            entity.averageFamiliarity * 100
          )}% — autonomous agency unlocking.`
        );
      }
    } else {
      entity.isTentativePaused = false;
      entity.agencyLevel = clamp(
        0.55 +
          entity.averageFamiliarity * 0.72 +
          Math.min(0.16, entity.stageAge * 0.008),
        0.55,
        1.0
      );
    }

    // 0b. Earned Familiarity: gaze scan (orienting) & proximity observation (tentative/autonomous)
    const famUpdate = updateProximityFamiliarity({
      familiarityMap: entity.familiarityMap,
      entityPos: entity.position,
      entityHeading: entity.heading,
      nodes: this.state.nodes,
      worldWidth: this.state.worldWidth,
      worldHeight: this.state.worldHeight,
      lifeStage: entity.lifeStage,
      dt,
    });
    tracker.scannedUnknownNode = famUpdate.scannedUnknownNode;
    entity.averageFamiliarity = computeAverageFamiliarity(
      entity.familiarityMap,
      this.state.nodes
    );

    if (famUpdate.newlyRecognizedNodeIds.length > 0) {
      tracker.decisionSampleCooldown = 0;
      for (const nodeId of famUpdate.newlyRecognizedNodeIds) {
        const node = this.state.nodes.find((n) => n.id === nodeId);
        if (node) {
          this.addPulse(
            node.type,
            node.position.x,
            node.position.y - node.radius - 10,
            `Identified: ${node.label}`
          );
          this.pushLog(
            entity,
            "learning",
            `Observed unknown stimulus up close — recognized ${node.label} (functional appraisal unlocked).`
          );
        }
      }
    }

    // 1. Refresh wander target if reached
    if (distance(entity.position, entity.wanderTarget) < 28) {
      entity.wanderTarget = this.pickWanderTarget(entity.position);
      tracker.decisionSampleCooldown = 0;
    }

    // 2. Process delayed masked-trigger spikes
    this.processDelayedEffects(entity, dt);

    // 3. Arbitrate Rational vs. Emotional Impulse Minds
    const peers = this.buildPeerSnapshots(entity.id);
    const prevActiveMind = entity.arbitration.activeMind;
    const prevRationalAction = entity.arbitration.rational.action;
    const prevTargetNodeId = entity.arbitration.rational.targetNodeId;
    const prevImpulseAction = entity.arbitration.impulse.action;
    const prevImpulseTargetId = entity.arbitration.impulse.targetNodeId;

    // Stochastic softmax decision resampling cadence (avoids 60Hz flickering while keeping every life unique)
    tracker.decisionSampleCooldown -= dt;
    const allowStochasticResample =
      tracker.decisionSampleCooldown <= 0 ||
      (entity.surpriseTimer > 0 && entity.predictionError >= 30);
    if (allowStochasticResample) {
      tracker.decisionSampleCooldown =
        entity.lifeStage === "tentative"
          ? 0.95 + this.random() * 0.85
          : 1.05 + this.random() * 0.9;
    }

    // Decay predictive-coding surprise salience timer smoothly
    if (entity.surpriseTimer > 0) {
      entity.surpriseTimer = Math.max(0, entity.surpriseTimer - dt);
      if (entity.surpriseTimer === 0) {
        entity.predictionError = Math.max(0, entity.predictionError - 24 * dt);
      }
    } else if (entity.predictionError > 0) {
      entity.predictionError = Math.max(0, entity.predictionError - 18 * dt);
      if (entity.predictionError === 0) {
        entity.surpriseValence = 0;
        entity.surpriseSummary = null;
      }
    }

    // 2b. Propagate 28-neuron continuous-activation neural network modulated by DA/Cortisol/Serotonin
    const modulators = computeNeuromodulators({
      dopamine: drives.dopamine,
      stress: drives.stress,
      energy: drives.energy,
      regret: entity.regret,
      allostaticLoad: entity.allostaticLoad,
      inFlowState: entity.inFlowState,
      consolidating: entity.consolidating,
    });
    const sensoryInput = this.buildNeuralSensoryInput(entity);
    const neuralReadout = propagateNeuralNetwork(
      entity.neuralNetwork,
      sensoryInput,
      modulators
    );

    const arbitration = arbitrateMinds({
      entityPos: entity.position,
      drives,
      nodes: this.state.nodes,
      nodeMemory: entity.nodeMemory,
      skills: entity.skills,
      affinities: entity.affinities,
      habituation: entity.habituation,
      peers,
      upbringing: entity.upbringing,
      entityComfortBias: entity.comfortBias,
      wanderTarget: entity.wanderTarget,
      worldWidth: this.state.worldWidth,
      worldHeight: this.state.worldHeight,
      timeSinceLastReward: entity.timeSinceLastReward,
      previousActiveMind: prevActiveMind,
      previousRationalAction: prevRationalAction,
      previousTargetNodeId: prevTargetNodeId,
      tuning,
      regret: entity.regret,
      selfAwareness: entity.selfAwareness,
      emotionalInertia: entity.emotionalInertia,
      emotionalMemory: entity.emotionalMemory,
      delayedEffects: entity.delayedEffects,
      currentTime: this.state.time,
      hesitating: entity.hesitation.active,
      hesitationOnCooldown: entity.hesitation.cooldown > 0,
      overrideCount: entity.overrideCount,
      stressSensitivity: entity.stressSensitivity,
      relationships: entity.relationships,
      coreBeliefs: entity.coreBeliefs,
      learnedHeuristics: entity.learnedHeuristics,
      vicariousObservations: entity.vicariousObservations,
      socialState: entity.socialState,
      previousDefense: entity.defenseMechanism,
      currentEmotion: entity.emotion.primary,
      allostaticLoad: entity.allostaticLoad,
      allostaticBurnout: entity.allostaticBurnout,
      predictionError: entity.predictionError,
      surpriseActive: entity.surpriseTimer > 0,
      consolidating: entity.consolidating,
      neuralReadout,
      dt,
      lifeStage: entity.lifeStage,
      stageAge: entity.stageAge,
      agencyLevel: entity.agencyLevel,
      isTentativePaused: entity.isTentativePaused,
      scannedUnknownNode: tracker.scannedUnknownNode,
      familiarityMap: entity.familiarityMap,
      averageFamiliarity: entity.averageFamiliarity,
      entityHeading: entity.heading,
      random: this.random,
      allowStochasticResample,
      previousImpulseAction: prevImpulseAction,
      previousImpulseTargetId: prevImpulseTargetId,
    });
    entity.arbitration = arbitration;
    entity.defenseMechanism = arbitration.defenseMechanism;
    entity.inFlowState = arbitration.flowActive;
    entity.flowDomain = arbitration.flowDomain;
    entity.frustrated = arbitration.frustrationActive;

    // 3a. Predictive Coding: record expectedOutcome (expectedDopamine, expectedStress) when committing to a target
    const chosenTargetId =
      arbitration.chosen.targetNodeId ?? arbitration.chosen.targetPeerId ?? null;
    const isTargetAction =
      chosenTargetId !== null &&
      arbitration.chosen.action !== "sense_self" &&
      arbitration.chosen.action !== "scan_surroundings" &&
      arbitration.chosen.action !== "investigate_unknown" &&
      arbitration.chosen.action !== "avoid_trap" &&
      arbitration.chosen.action !== "social_drift" &&
      arbitration.chosen.action !== "wander";
    if (isTargetAction) {
      const targetKey = `${arbitration.chosen.action}:${chosenTargetId}`;
      if (tracker.committedTargetKey !== targetKey) {
        tracker.committedTargetKey = targetKey;
        const targetNode = arbitration.chosen.targetNodeId
          ? this.state.nodes.find((n) => n.id === arbitration.chosen.targetNodeId)
          : undefined;
        const targetPeer = arbitration.chosen.targetPeerId
          ? this.state.entities.find((e) => e.id === arbitration.chosen.targetPeerId)
          : undefined;
        const targetLabel =
          targetNode?.label ??
          targetPeer?.name ??
          formatActionLabel(
            arbitration.chosen.action,
            arbitration.chosen.targetDomain
          );
        entity.expectedOutcome = buildExpectedOutcome({
          decision: arbitration.chosen,
          drives,
          targetLabel,
          isOverride: arbitration.isOverride,
          dissonanceActive: arbitration.dissonanceActive,
          timestamp: this.state.time,
        });
      }
    } else if (!chosenTargetId) {
      tracker.committedTargetKey = null;
    }

    // Log defense mechanism transitions cleanly
    if (
      entity.defenseMechanism.active !== tracker.lastLoggedDefense &&
      this.state.time - tracker.lastDefenseLogTime > 4.5
    ) {
      tracker.lastLoggedDefense = entity.defenseMechanism.active;
      tracker.lastDefenseLogTime = this.state.time;
      if (entity.defenseMechanism.active !== "none") {
        this.pushLog(
          entity,
          "defense",
          `Defense engaged: ${DEFENSE_LABELS[entity.defenseMechanism.active]} — ${
            entity.defenseMechanism.reason
          }`
        );
      }
    }

    // 3b. Deliberation & Hesitation state machine (inactive during stillness awakening/orienting)
    const inStillnessStage =
      entity.lifeStage === "awakening" || entity.lifeStage === "orienting";
    const hesitationStep = inStillnessStage
      ? {
          hesitation: {
            ...entity.hesitation,
            active: false,
            remaining: 0,
          },
          started: false,
          resolved: false,
        }
      : stepHesitationState({
          current: entity.hesitation,
          rational: arbitration.rational,
          impulse: arbitration.impulse,
          scoreGap: arbitration.scoreGap,
          drives,
          selfAwareness: entity.selfAwareness,
          inFlowState: entity.inFlowState,
          dt,
        });
    entity.hesitation = hesitationStep.hesitation;
    entity.arbitration.hesitating = entity.hesitation.active;
    entity.arbitration.cognitiveState = entity.hesitation.active
      ? "hesitating"
      : entity.consolidating && !arbitration.isOverride
        ? "consolidating"
        : arbitration.dissonanceActive
          ? "self_deception"
          : arbitration.isOverride
            ? "impulse_override"
            : arbitration.flowActive
              ? "in_flow"
              : "rational";

    const stageSpeedMult = inStillnessStage
      ? 0
      : entity.lifeStage === "tentative"
        ? entity.isTentativePaused
          ? 0
          : TENTATIVE_SPEED_MULTIPLIER
        : clamp(0.68 + entity.agencyLevel * 0.32, 0.68, 1.0);
    const cogSpeedMult = entity.hesitation.active
      ? HESITATION_SPEED_MULTIPLIER
      : arbitration.autopilotInterrupted
        ? 0.55
        : 1.0;
    entity.arbitration.movementSpeedMultiplier =
      inStillnessStage || (entity.lifeStage === "tentative" && entity.isTentativePaused)
        ? 0
        : Math.min(stageSpeedMult, stageSpeedMult * cogSpeedMult);

    entity.arbitration.thought =
      entity.lifeStage === "awakening"
        ? AWAKENING_THOUGHT
        : buildActiveThought({
            cognitiveState: entity.arbitration.cognitiveState,
            rational: arbitration.rational,
            impulse: arbitration.impulse,
            rationalization: arbitration.rationalization,
            scoreGap: arbitration.scoreGap,
            impulseCrashRisk: arbitration.impulseCrashRisk,
            patternTensionActive: arbitration.patternTensionActive,
            tensionNodeLabel: arbitration.tensionNodeLabel,
            somaticSample: arbitration.somaticSample,
            flowActive: arbitration.flowActive,
            flowDomain: arbitration.flowDomain,
            defenseMechanism: entity.defenseMechanism,
            appliedHeuristicLesson: arbitration.appliedHeuristicLesson,
            autopilotInterrupted: arbitration.autopilotInterrupted,
            predictionError: entity.predictionError,
            allostaticBurnout: entity.allostaticBurnout,
            lifeStage: entity.lifeStage,
            isTentativePaused: entity.isTentativePaused,
            scannedUnknownNode: tracker.scannedUnknownNode,
          });
    entity.cognitiveState = entity.arbitration.cognitiveState;
    entity.activeThought = entity.arbitration.thought;

    if (
      hesitationStep.started &&
      this.state.time - tracker.lastHesitationPulseTime > 3.8
    ) {
      tracker.lastHesitationPulseTime = this.state.time;
      this.addPulse(
        "hesitate",
        entity.position.x,
        entity.position.y - 24,
        `Hesitating (±${Math.round(arbitration.scoreGap)})`
      );
    }

    // 3c. Self-Deception & Scheduled Delayed Regret Spike (when Impulse overrides despite crashRisk > 0.6)
    if (arbitration.shouldScheduleRegret && arbitration.rationalization) {
      entity.activeRationalization = arbitration.rationalization;
      entity.pendingDissonanceRisk = Math.max(
        entity.pendingDissonanceRisk,
        arbitration.impulseCrashRisk
      );
      entity.pendingDissonanceTimer = Math.max(
        entity.pendingDissonanceTimer,
        12.0
      );
      const sourceLabel = formatActionLabel(
        arbitration.chosen.action,
        arbitration.chosen.targetDomain
      );
      entity.pendingDissonanceLabel = sourceLabel;

      const hasRecentSameSpike = entity.scheduledRegretSpikes.some(
        (s) =>
          s.sourceAction === arbitration.chosen.action &&
          this.state.time - s.createdAt < 4.5
      );
      if (
        !hasRecentSameSpike &&
        this.state.time - tracker.lastScheduledRegretTime >= 3.2
      ) {
        tracker.lastScheduledRegretTime = this.state.time;
        entity.scheduledRegretSpikes.push(
          createScheduledRegretSpike({
            id: this.nextId("regret"),
            action: arbitration.chosen.action,
            sourceLabel,
            rationalization: arbitration.rationalization,
            crashRisk: arbitration.impulseCrashRisk,
            drives,
            selfAwareness: entity.selfAwareness,
            origin: entity.position,
            timestamp: this.state.time,
          })
        );
        if (entity.scheduledRegretSpikes.length > 4) {
          entity.scheduledRegretSpikes.shift();
        }
        if (drives.energy < 42) {
          const bRes = recordBeliefEvent({
            plasticity: entity.plasticity,
            coreBeliefs: entity.coreBeliefs,
            event: "exhausted_override",
            energy: drives.energy,
            timestamp: this.state.time,
          });
          entity.plasticity = bRes.plasticity;
          entity.coreBeliefs = bRes.coreBeliefs;
          if (bRes.newlyFormedBelief) {
            this.pushLog(
              entity,
              "belief",
              `Core belief formed: "${bRes.newlyFormedBelief.statement}"`
            );
          }
        }
      }
    } else if (!arbitration.isOverride) {
      entity.activeRationalization = null;
    }

    if (entity.pendingDissonanceTimer > 0) {
      entity.pendingDissonanceTimer = Math.max(
        0,
        entity.pendingDissonanceTimer - dt
      );
      if (entity.pendingDissonanceTimer === 0) {
        entity.pendingDissonanceRisk = 0;
        entity.pendingDissonanceLabel = null;
      }
    }

    // 4. Movement & steering
    this.updateEntityMovement(entity, dt);

    // 5. Baseline physiological drives, Curiosity & Habituation
    entity.timeSinceLastReward += dt;
    const speed = Math.hypot(entity.velocity.x, entity.velocity.y);
    const speedRatio = clamp(speed / 120, 0, 1.5);

    let inComfortZone = false;
    let habituatingNearAny = false;
    let maxNearbyHab = 0;

    for (const node of this.state.nodes) {
      const d = distance(entity.position, node.position);
      if (
        node.type === "recharge" &&
        d <= node.radius + entity.radius + 14
      ) {
        inComfortZone = true;
      }

      if (d <= node.influenceRadius) {
        habituatingNearAny = true;
        const prevHab = entity.habituation[node.id] ?? 0;
        const prox = clamp(1 - d / node.influenceRadius, 0.15, 1);
        const habGain =
          isPassionDomain(node.type) &&
          entity.skills[node.type] >= SKILL_FLOW_THRESHOLD
            ? 0.05
            : 0.2;
        const nextHab = clamp(prevHab + habGain * prox * dt, 0, 1);
        entity.habituation[node.id] = nextHab;
        if (nextHab > maxNearbyHab) {
          maxNearbyHab = nextHab;
        }
      } else if (entity.habituation[node.id]) {
        // Gradually recover novelty when away from the node
        entity.habituation[node.id] = Math.max(
          0,
          entity.habituation[node.id] - 0.038 * dt
        );
      }
    }

    // Decay peer habituation when peers are far away, track max nearby peer habituation
    for (const peerId of Object.keys(entity.habituation)) {
      if (!peerId.startsWith("ent-")) continue;
      const peer = this.state.entities.find((e) => e.id === peerId);
      if (
        !peer ||
        distance(entity.position, peer.position) > SOCIAL_PROXIMITY_RADIUS
      ) {
        entity.habituation[peerId] = Math.max(
          0,
          entity.habituation[peerId] - 0.04 * dt
        );
      } else if (entity.habituation[peerId] > maxNearbyHab) {
        maxNearbyHab = entity.habituation[peerId];
      }
    }

    const isResting = arbitration.chosen.action === "rest" || inComfortZone;
    const isSeekingComfort = arbitration.chosen.action === "seek_recharge";
    const isPracticing = arbitration.chosen.action === "practice_domain";
    const isPassiveIdle =
      arbitration.chosen.action === "wander" || speed < 24;

    // Curiosity drive (0..100): rises when idle and drops as the entity habituates to nearby nodes/peers
    // During 'awakening' interoception, hold baseline steady; during 'orienting', gently awaken curiosity
    const nearPeer = entity.socialState.nearbyPeerCount > 0;
    if (entity.lifeStage === "awakening") {
      // Interoceptive stillness — baseline drives remain calm while registering internal state
    } else if (entity.lifeStage === "orienting") {
      drives.curiosity = clamp(drives.curiosity + 1.8 * dt, 0, 100);
    } else if (isPracticing) {
      drives.curiosity = clamp(drives.curiosity - 7.0 * dt, 0, 100);
    } else if (isResting && drives.energy > 72 && drives.boredom > 48) {
      // Well-rested restlessness rekindles curiosity to explore outward
      drives.curiosity = clamp(drives.curiosity + 4.8 * dt, 0, 100);
    } else if (habituatingNearAny || nearPeer) {
      const habDrop = 5.4 + maxNearbyHab * 5.2 + (nearPeer ? 2.2 : 0);
      drives.curiosity = clamp(drives.curiosity - habDrop * dt, 0, 100);
    } else if (isPassiveIdle || isSeekingComfort) {
      const idleRise = 6.4 + (drives.boredom > 40 ? 2.6 : 0);
      drives.curiosity = clamp(drives.curiosity + idleRise * dt, 0, 100);
    } else {
      drives.curiosity = clamp(drives.curiosity + 3.2 * dt, 0, 100);
    }

    // Boredom dynamics
    if (inStillnessStage) {
      // Stillness awakening/orienting is self-sensing & scanning, not comfort-zone idling
    } else if (isResting) {
      entity.comfortDwellTime += dt;
      const dwellAccel = Math.min(entity.comfortDwellTime * 0.5, 6.0);
      const restedBoost = drives.energy > 60 ? (drives.energy - 60) * 0.2 : 0;
      // Gently dampen restlessness while consolidating allostatic load or high-intensity memories
      const consolidationCalmScale =
        entity.consolidating &&
        (entity.allostaticLoad > 20 || entity.allostaticBurnout)
          ? 0.42
          : 1.0;
      const boredomGain =
        (5.2 + dwellAccel + restedBoost) *
        tuning.boredomSensitivity *
        spec.comfortRestlessnessScale *
        consolidationCalmScale;
      drives.boredom = clamp(drives.boredom + boredomGain * dt, 0, 100);

      if (
        drives.boredom >= 68 &&
        drives.energy >= 65 &&
        this.state.time - tracker.lastBoredomPulseTime > 4.0
      ) {
        tracker.lastBoredomPulseTime = this.state.time;
        this.addPulse(
          "boredom",
          entity.position.x,
          entity.position.y - 20,
          "Restless +Boredom"
        );
      }
    } else if (isPracticing) {
      entity.comfortDwellTime = Math.max(0, entity.comfortDwellTime - dt * 3);
      const relief = entity.inFlowState ? 18 : 6;
      drives.boredom = clamp(drives.boredom - relief * dt, 0, 100);
    } else if (isPassiveIdle || isSeekingComfort) {
      entity.comfortDwellTime += dt * (isSeekingComfort ? 0.5 : 0.75);
      const slowBonus = speed < 24 ? 2.2 : 0;
      const dwellAccel = Math.min(entity.comfortDwellTime * 0.28, 3.2);
      const baseRise = isSeekingComfort && drives.energy < 35 ? 1.4 : 3.4;
      const boredomGain =
        (baseRise + slowBonus + dwellAccel) * tuning.boredomSensitivity;
      drives.boredom = clamp(drives.boredom + boredomGain * dt, 0, 100);
    } else {
      entity.comfortDwellTime = Math.max(0, entity.comfortDwellTime - dt * 2.5);
      const stimulationRelief =
        arbitration.chosen.action === "avoid_trap" ? 6.0 : 2.2;
      drives.boredom = clamp(drives.boredom - stimulationRelief * dt, 0, 100);
    }

    if (drives.boredom > 45 && !entity.inFlowState) {
      const boredomWillpowerDrain =
        ((drives.boredom - 45) / 55) * 4.2 * tuning.boredomSensitivity;
      drives.willpower = clamp(
        drives.willpower - boredomWillpowerDrain * dt,
        0,
        100
      );
    }

    // Energy expenditure (zero during stationary awakening/orienting stillness)
    const baseEnergyDrain =
      inStillnessStage || arbitration.chosen.action === "rest"
        ? 0
        : isPracticing
          ? entity.inFlowState
            ? 1.05
            : 1.85
          : 1.45 + speedRatio * 2.2 + (arbitration.isOverride ? 1.0 : 0);
    drives.energy = clamp(drives.energy - baseEnergyDrain * dt, 0, 100);

    // Dopamine natural decay (paused while in Flow State)
    if (!entity.inFlowState) {
      const naturalDopamineFloor = clamp(32 - drives.tolerance * 0.24, 6, 32);
      const dopamineDecayRate =
        drives.dopamine > naturalDopamineFloor ? 4.2 : 0.8;
      if (drives.dopamine > naturalDopamineFloor) {
        drives.dopamine = Math.max(
          naturalDopamineFloor,
          drives.dopamine - dopamineDecayRate * dt
        );
      } else {
        drives.dopamine = Math.min(
          naturalDopamineFloor,
          drives.dopamine + 1.1 * dt
        );
      }
    }

    // Tolerance recovery when abstaining from Cheap Dopamine
    const abstaining = entity.timeSinceLastReward > 3.2;
    if (abstaining && drives.tolerance > 0) {
      const flowDetoxBonus = entity.inFlowState ? 1.2 : 0;
      drives.tolerance = clamp(
        drives.tolerance - (1.4 + flowDetoxBonus) * dt,
        0,
        100
      );
    }

    // Withdrawal stress
    if (arbitration.withdrawalActive) {
      drives.stress = clamp(
        drives.stress +
          arbitration.withdrawalRate * entity.stressSensitivity * dt,
        0,
        100
      );
      drives.willpower = clamp(drives.willpower - 1.3 * dt, 0, 100);

      if (
        !tracker.lastWithdrawalLogged &&
        this.state.time - tracker.lastWithdrawalLogTime >= 8
      ) {
        tracker.lastWithdrawalLogged = true;
        tracker.lastWithdrawalLogTime = this.state.time;
        this.addPulse(
          "withdrawal",
          entity.position.x,
          entity.position.y - 18,
          "Withdrawal +Stress"
        );
        this.pushLog(
          entity,
          "event",
          `Withdrawal triggered (Tolerance ${Math.round(
            drives.tolerance
          )}%, Dopamine ${Math.round(drives.dopamine)}%) — stress climbing.`
        );
      }
    } else if (!entity.frustrated) {
      drives.stress = clamp(drives.stress - 0.85 * dt, 0, 100);
      if (drives.tolerance < 14) {
        tracker.lastWithdrawalLogged = false;
      }
    }

    // Willpower consumption / recovery toward upbringing baseline
    if (
      !arbitration.isOverride &&
      arbitration.impulse.score > 45 &&
      arbitration.impulse.action !== arbitration.rational.action
    ) {
      const resistDrain = arbitration.patternTensionActive ? 3.0 : 2.3;
      drives.willpower = clamp(drives.willpower - resistDrain * dt, 0, 100);
      // Resisting temptation steadily builds metacognitive self-awareness
      entity.selfAwareness = clamp(entity.selfAwareness + 0.55 * dt, 0, 100);
    } else if (arbitration.isOverride) {
      drives.willpower = clamp(drives.willpower - 1.3 * dt, 0, 100);
    } else if (
      drives.energy > 52 &&
      drives.stress < 42 &&
      drives.boredom < 55 &&
      drives.willpower < entity.baselineWillpower + 10
    ) {
      drives.willpower = clamp(drives.willpower + 2.2 * dt, 0, 100);
    }

    // 5a. Allostatic Load (0..100): slow-accumulating wear-and-tear whenever masking stress with dopamine instead of resting
    const maskingStressWithDopamine =
      !isResting &&
      drives.stress >= 36 &&
      (drives.dopamine >= 52 ||
        drives.tolerance >= 24 ||
        arbitration.chosen.action === "seek_reward" ||
        arbitration.chosen.action === "consume_reward");
    if (maskingStressWithDopamine) {
      const loadGain =
        (0.38 +
          Math.max(0, drives.stress - 36) * 0.014 +
          drives.tolerance * 0.008) *
        dt;
      entity.allostaticLoad = clamp(entity.allostaticLoad + loadGain, 0, 100);
    } else if (
      !entity.consolidating &&
      drives.stress < 20 &&
      drives.tolerance < 12 &&
      !arbitration.isOverride
    ) {
      entity.allostaticLoad = clamp(entity.allostaticLoad - 0.25 * dt, 0, 100);
    }

    // 5a-ii. Rest Consolidation / Dreaming: resting at a Recharge Node with low movement
    const calmAtRecharge =
      inComfortZone &&
      speed < 20 &&
      !arbitration.isOverride &&
      (arbitration.chosen.action === "rest" ||
        arbitration.chosen.action === "seek_recharge");
    if (calmAtRecharge) {
      tracker.restSettleTime += dt;
      if (tracker.restSettleTime >= 0.65) {
        const justEnteredConsolidation = !entity.consolidating;
        entity.consolidating = true;
        if (!entity.hesitation.active) {
          entity.cognitiveState = "consolidating";
          entity.arbitration.cognitiveState = "consolidating";
          entity.activeThought =
            "Consolidating memories in quiet rest — clearing allostatic load and crystallizing lessons.";
          entity.arbitration.thought = entity.activeThought;
        }

        // Gradually clear allostatic load during deep rest consolidation
        entity.allostaticLoad = clamp(entity.allostaticLoad - 8.5 * dt, 0, 100);

        // Dream consolidation cycle (~1.8s per crystallization pass)
        const cycleDuration = 1.8;
        tracker.consolidationAccum += dt;
        const crystallizeTick = tracker.consolidationAccum >= cycleDuration;
        if (crystallizeTick) {
          tracker.consolidationAccum -= cycleDuration;
        }
        entity.consolidationProgress = clamp(
          tracker.consolidationAccum / cycleDuration,
          0,
          1
        );

        const consRes = consolidateEmotionalMemories(
          entity.emotionalMemory,
          dt,
          crystallizeTick
        );
        entity.emotionalMemory = consRes.memories;

        if (consRes.prunedCount > 0 && consRes.crystallized.length === 0) {
          entity.lastConsolidationSummary = `Pruned ${consRes.prunedCount} faint ${
            consRes.prunedCount === 1 ? "memory" : "memories"
          }`;
        }

        for (const vividMem of consRes.crystallized) {
          const wisdom = consolidateMemoryIntoWisdom({
            memory: vividMem,
            heuristics: entity.learnedHeuristics,
            coreBeliefs: entity.coreBeliefs,
            selfAwareness: entity.selfAwareness,
            drives,
            skills: entity.skills,
            timestamp: this.state.time,
          });
          entity.learnedHeuristics = wisdom.heuristics;
          entity.coreBeliefs = wisdom.coreBeliefs;

          const parts: string[] = [];
          if (wisdom.learnedHeuristic) {
            parts.push(`"${wisdom.learnedHeuristic.lesson}"`);
          }
          if (wisdom.newlyFormedBelief) {
            parts.push(`belief "${wisdom.newlyFormedBelief.statement}"`);
          } else if (wisdom.reinforcedBeliefStatement && !wisdom.learnedHeuristic) {
            parts.push(`belief "${wisdom.reinforcedBeliefStatement}"`);
          }
          entity.lastConsolidationSummary =
            parts.length > 0
              ? `Crystallized ${parts.join(" + ")}`
              : `Integrated ${vividMem.label ?? vividMem.triggerType}`;

          this.addPulse(
            "flow",
            entity.position.x,
            entity.position.y - 32,
            "Dream Consolidated"
          );
          this.pushLog(
            entity,
            "learning",
            `Rest consolidation: ${entity.lastConsolidationSummary}${
              consRes.prunedCount > 0
                ? ` (pruned ${consRes.prunedCount} faint traces)`
                : ""
            }.`
          );
          if (wisdom.newlyFormedBelief) {
            this.pushLog(
              entity,
              "belief",
              `Dream crystallized core belief: "${wisdom.newlyFormedBelief.statement}"`
            );
          }
        }

        if (
          justEnteredConsolidation &&
          this.state.time - tracker.lastConsolidationLogTime > 12
        ) {
          tracker.lastConsolidationLogTime = this.state.time;
          this.addPulse(
            "recharge",
            entity.position.x,
            entity.position.y - 26,
            "Consolidating..."
          );
          this.pushLog(
            entity,
            "event",
            `Entered rest consolidation mode — clearing allostatic load (${Math.round(
              entity.allostaticLoad
            )}%) and sorting episodic memories.`
          );
        }
      }
    } else {
      tracker.restSettleTime = 0;
      tracker.consolidationAccum = 0;
      entity.consolidating = false;
      entity.consolidationProgress = 0;
    }

    // Enforce allostatic willpower cap & sudden 'numb' burnout hysteresis
    const willpowerCap = computeAllostaticWillpowerCap(entity.allostaticLoad);
    drives.willpower = clamp(Math.min(drives.willpower, willpowerCap), 0, 100);

    if (!entity.allostaticBurnout && entity.allostaticLoad >= 72) {
      entity.allostaticBurnout = true;
      entity.emotionalInertia = clamp(entity.emotionalInertia - 0.28, -1, 1);
      drives.dopamine = clamp(drives.dopamine - 10, 6, 100);
      this.addPulse(
        "somatic",
        entity.position.x,
        entity.position.y - 34,
        "Numb Burnout · High Load"
      );
      this.pushLog(
        entity,
        "event",
        `Allostatic overload (${Math.round(
          entity.allostaticLoad
        )}%) triggered sudden 'numb' burnout — max willpower capped at ${willpowerCap}% until rest clears load.`
      );
    } else if (entity.allostaticBurnout && entity.allostaticLoad <= 38) {
      entity.allostaticBurnout = false;
      this.addPulse(
        "recharge",
        entity.position.x,
        entity.position.y - 30,
        "Allostatic Load Cleared"
      );
      this.pushLog(
        entity,
        "event",
        `Rest consolidation cleared allostatic burnout (${Math.round(
          entity.allostaticLoad
        )}% load) — executive willpower ceiling restored.`
      );
    }

    // 5b. Episodic & Spatial Emotional Memory + Vicarious Observation decay & somatic field reaction
    entity.emotionalMemory = decayEmotionalMemories(entity.emotionalMemory, dt);
    entity.vicariousObservations = decayVicariousObservations(
      entity.vicariousObservations,
      dt
    );

    if (arbitration.somaticUnease > 0.24) {
      drives.stress = clamp(
        drives.stress +
          arbitration.somaticUnease * 3.4 * entity.stressSensitivity * dt,
        0,
        100
      );
      entity.emotionalInertia = clamp(
        entity.emotionalInertia - 0.08 * arbitration.somaticUnease * dt,
        -1,
        1
      );
      if (
        this.state.time - tracker.lastSomaticUneaseLogTime > 12 &&
        !isResting
      ) {
        tracker.lastSomaticUneaseLogTime = this.state.time;
        this.addPulse(
          "somatic",
          entity.position.x,
          entity.position.y - 20,
          "Somatic Unease"
        );
        this.pushLog(
          entity,
          "event",
          "Returned to a negative somatic memory marker — lingering unease elevating stress."
        );
      }
    } else if (arbitration.somaticWarmth > 0.24) {
      drives.stress = clamp(
        drives.stress - arbitration.somaticWarmth * 2.0 * dt,
        0,
        100
      );
      entity.emotionalInertia = clamp(
        entity.emotionalInertia + 0.07 * arbitration.somaticWarmth * dt,
        -1,
        1
      );
    }

    // 5c. Emotional inertia & regret decay dynamics
    entity.emotionalInertia *= Math.max(0, 1 - 0.085 * dt);
    if (isResting) {
      entity.emotionalInertia = clamp(
        entity.emotionalInertia + 0.08 * dt,
        -1,
        1
      );
      entity.regret = clamp(entity.regret - 3.6 * dt, 0, 100);
    } else if (!entity.inFlowState) {
      entity.regret = clamp(entity.regret - 0.65 * dt, 0, 100);
    }

    // 5d. Evaluate scheduled delayed regret spikes (fire once energy/dopamine drops!)
    const regretEval = stepScheduledRegretSpikes(
      entity.scheduledRegretSpikes,
      drives,
      dt
    );
    entity.scheduledRegretSpikes = regretEval.remaining;
    for (const { spike, dropReason } of regretEval.triggered) {
      entity.regret = clamp(entity.regret + spike.regretAmount, 0, 100);
      drives.stress = clamp(
        drives.stress + spike.stressRipple * entity.stressSensitivity,
        0,
        100
      );
      entity.selfAwareness = clamp(entity.selfAwareness + 4.2, 0, 100);
      entity.emotionalInertia = clamp(entity.emotionalInertia - 0.28, -1, 1);

      this.recordEpisodicMemory(
        entity,
        entity.position,
        "regret",
        -clamp(0.76 + spike.crashRisk * 0.24, 0.76, 1),
        clamp(0.72 + spike.crashRisk * 0.26, 0.72, 1),
        `Regret: ${spike.sourceLabel}`
      );

      tracker.lastCrashRegretTime = this.state.time;
      entity.pendingDissonanceTimer = 0;
      entity.pendingDissonanceRisk = 0;
      entity.pendingDissonanceLabel = null;

      this.addPulse(
        "regret",
        entity.position.x,
        entity.position.y - 34,
        `Delayed Regret +${Math.round(spike.regretAmount)}`
      );
      this.pushLog(
        entity,
        "regret",
        `Delayed regret spike (+${Math.round(
          spike.regretAmount
        )}) after ${dropReason} following ${spike.sourceLabel} (risk ${spike.crashRisk.toFixed(
          2
        )}).`
      );

      const beliefRes = recordBeliefEvent({
        plasticity: entity.plasticity,
        coreBeliefs: entity.coreBeliefs,
        event: "regret_spike",
        energy: drives.energy,
        timestamp: this.state.time,
      });
      entity.plasticity = beliefRes.plasticity;
      entity.coreBeliefs = beliefRes.coreBeliefs;
      if (beliefRes.newlyFormedBelief) {
        this.pushLog(
          entity,
          "belief",
          `Core belief formed: "${beliefRes.newlyFormedBelief.statement}"`
        );
      }

      // Metacognitive learning from delayed regret spike (requires selfAwareness >= threshold)
      const regretLearn = learnFromRegretSpike({
        heuristics: entity.learnedHeuristics,
        selfAwareness: entity.selfAwareness,
        sourceAction: spike.sourceAction,
        rationalization: spike.rationalization,
        crashRisk: spike.crashRisk,
        baselineEnergy: spike.baselineEnergy,
        drives,
        skills: entity.skills,
        timestamp: this.state.time,
        surpriseBoost:
          entity.surpriseTimer > 0 ? entity.predictionError / 100 : 0,
      });
      entity.learnedHeuristics = regretLearn.heuristics;
      for (const h of regretLearn.learned) {
        const isNew = regretLearn.newlyExtracted.some((n) => n.id === h.id);
        this.addPulse(
          "pattern",
          entity.position.x,
          entity.position.y - 46,
          isNew
            ? `Learned Rule (${Math.round(h.confidence * 100)}%)`
            : `Rule ×${h.reinforcedCount} (${Math.round(h.confidence * 100)}%)`
        );
        this.pushLog(
          entity,
          "learning",
          isNew
            ? `Extracted rule: "${h.lesson}" (${Math.round(h.confidence * 100)}% conf).`
            : `Reinforced rule (×${h.reinforcedCount}): "${h.lesson}" (${Math.round(
                h.confidence * 100
              )}% conf).`
        );
      }
    }

    // 5e. Energy / Stress crash detection following a risky rationalized override
    const energyOrStressCrash =
      drives.energy <= 26 ||
      drives.stress >= 72 ||
      (arbitration.withdrawalActive && drives.stress >= 58);
    if (
      entity.pendingDissonanceTimer > 0 &&
      energyOrStressCrash &&
      this.state.time - tracker.lastCrashRegretTime > 6.5
    ) {
      const crashTrigger: MemoryTriggerType =
        drives.energy <= 26
          ? "energy_crash"
          : arbitration.withdrawalActive
            ? "withdrawal_crash"
            : "crash";
      const crashReason =
        drives.energy <= 26
          ? `Energy crash (${Math.round(drives.energy)}%)`
          : arbitration.withdrawalActive
            ? `Withdrawal stress crash (${Math.round(drives.stress)}%)`
            : `Stress crash (${Math.round(drives.stress)}%)`;
      this.recordCrashEvent(
        entity,
        crashReason,
        clamp((drives.stress / 100 + (100 - drives.energy) / 100) * 0.55, 0.35, 1),
        crashTrigger
      );
    }

    // 6. Node interactions (Recharge, Cheap Dopamine, Familiar/Chaotic, Domain Nodes)
    this.applyNodeInteractions(entity, dt);

    // 6b. Neuroplasticity & Evolving Core Self-Beliefs (Flow vs. Burnout drift)
    const resistingTemptation =
      !arbitration.isOverride &&
      arbitration.impulse.score > 45 &&
      arbitration.impulse.action !== arbitration.rational.action;
    const plasticityStep = stepNeuroplasticityAndBeliefs({
      plasticity: entity.plasticity,
      coreBeliefs: entity.coreBeliefs,
      selfAwareness: entity.selfAwareness,
      stressSensitivity: entity.stressSensitivity,
      drives: entity.drives,
      skills: entity.skills,
      inFlowState: entity.inFlowState,
      flowDomain: entity.flowDomain,
      isOverride: arbitration.isOverride,
      resistingTemptation,
      relationships: entity.relationships,
      dt,
      timestamp: this.state.time,
    });
    entity.plasticity = plasticityStep.plasticity;
    entity.coreBeliefs = plasticityStep.coreBeliefs;
    entity.selfAwareness = plasticityStep.selfAwareness;
    entity.stressSensitivity = plasticityStep.stressSensitivity;
    if (plasticityStep.newlyFormedBelief) {
      this.pushLog(
        entity,
        "belief",
        `Core belief formed: "${plasticityStep.newlyFormedBelief.statement}"`
      );
    }

    // 7. Derive primary emotional state (happy/sad/confused/torn/anxious/in_flow/numb)
    const freshSomatic = sampleSomaticField(
      entity.position,
      entity.emotionalMemory,
      this.state.time
    );
    entity.arbitration.somaticSample = freshSomatic;
    entity.arbitration.somaticValence = freshSomatic.valence;
    entity.arbitration.somaticUnease = freshSomatic.unease;
    entity.arbitration.somaticWarmth = freshSomatic.warmth;
    entity.emotion = appraiseEmotion({
      drives: entity.drives,
      arbitration: entity.arbitration,
      somaticSample: freshSomatic,
      nodeMemory: entity.nodeMemory,
      delayedEffects: entity.delayedEffects,
      scheduledRegretSpikes: entity.scheduledRegretSpikes,
      socialState: entity.socialState,
      regret: entity.regret,
      selfAwareness: entity.selfAwareness,
      emotionalInertia: entity.emotionalInertia,
      corePassion: entity.corePassion,
      skills: entity.skills,
      upbringing: entity.upbringing,
      coreBeliefs: entity.coreBeliefs,
      defenseMechanism: entity.defenseMechanism,
      relationships: entity.relationships,
      previousEmotion: entity.emotion.primary,
      predictionError: entity.surpriseTimer > 0 ? entity.predictionError : 0,
      surpriseValence: entity.surpriseValence,
      surpriseSummary: entity.surpriseSummary,
      allostaticLoad: entity.allostaticLoad,
      allostaticBurnout: entity.allostaticBurnout,
      consolidating: entity.consolidating,
      lifeStage: entity.lifeStage,
      averageFamiliarity: entity.averageFamiliarity,
    });

    // 7b. Hebbian Plasticity & Autonomous Synaptic Regeneration / Neurogenesis
    const emotionValence =
      entity.emotion.primary === "in_flow"
        ? 0.9
        : entity.emotion.primary === "happy"
          ? 0.65
          : entity.emotion.primary === "sad" || entity.emotion.primary === "anxious"
            ? -0.65
            : entity.emotion.primary === "numb"
              ? -0.45
              : entity.emotion.primary === "confused" || entity.emotion.primary === "torn"
                ? -0.25
                : 0;
    const blendedValence = clamp(
      emotionValence * 0.65 + entity.emotionalInertia * 0.35,
      -1,
      1
    );
    const mindsConflict =
      arbitration.rational.action !== arbitration.impulse.action ||
      arbitration.rational.targetNodeId !== arbitration.impulse.targetNodeId;
    const successfulInhibition =
      !arbitration.isOverride &&
      mindsConflict &&
      arbitration.impulse.score >= 38;
    const acuteAversiveEvent =
      entity.surpriseTimer > 3.6 && entity.surpriseValence < -0.2;

    applyHebbianPlasticity(entity.neuralNetwork, {
      dt,
      predictionError: entity.surpriseTimer > 0 ? entity.predictionError : 0,
      surpriseValence: entity.surpriseValence,
      emotionalValence: blendedValence,
      isOverride: arbitration.isOverride,
      successfulInhibition,
      inFlowState: entity.inFlowState,
      isResting,
      selfAwareness: entity.selfAwareness,
      acuteAversiveEvent,
    });

    const regenRes = runStructuralRegeneration(entity.neuralNetwork, {
      dt,
      consolidating: entity.consolidating,
      isResting,
      inFlowState: entity.inFlowState,
      stress: entity.drives.stress,
      allostaticLoad: entity.allostaticLoad,
      allostaticBurnout: entity.allostaticBurnout,
      selfAwareness: entity.selfAwareness,
      random: this.random,
    });

    if (
      regenRes.sproutedSynapse &&
      regenRes.eventSummary &&
      this.state.time - tracker.lastNeurogenesisLogTime > 6.0
    ) {
      tracker.lastNeurogenesisLogTime = this.state.time;
      this.pushLog(
        entity,
        "learning",
        `Synaptogenesis: ${regenRes.eventSummary} (active synapses: ${entity.neuralNetwork.synapses.length}).`
      );
    }

    entity.neuralTelemetry = summarizeNeuralTelemetry(entity.neuralNetwork);

    // 8. Update motion trail
    this.updateEntityTrail(entity, dt);

    // 9. Log meaningful transitions
    this.maybeLogDecision(entity);
  }

  private processDelayedEffects(entity: Entity, dt: number): void {
    const drives = entity.drives;

    for (let i = entity.delayedEffects.length - 1; i >= 0; i--) {
      const effect = entity.delayedEffects[i];
      effect.remainingTime -= dt;
      if (effect.remainingTime > 0) continue;

      entity.delayedEffects.splice(i, 1);

      const scaledStressSpike = effect.stressSpike * entity.stressSensitivity;
      drives.stress = clamp(drives.stress + scaledStressSpike, 0, 100);
      drives.energy = clamp(drives.energy - effect.energyDrain, 0, 100);
      drives.willpower = clamp(drives.willpower - effect.willpowerDrain, 0, 100);

      let mem = entity.nodeMemory[effect.sourceNodeId];
      if (!mem) {
        mem = {
          nodeId: effect.sourceNodeId,
          nodeType: effect.sourceNodeType,
          label: effect.sourceNodeLabel,
          interactions: 1,
          painfulContacts: 0,
          totalStressCost: 0,
          totalEnergyCost: 0,
          flaggedAsTrap: false,
          flaggedAt: null,
          lastContactAt: this.state.time,
        };
        entity.nodeMemory[effect.sourceNodeId] = mem;
      }

      mem.painfulContacts += 1;
      mem.totalStressCost += scaledStressSpike;
      mem.totalEnergyCost += effect.energyDrain;

      this.addPulse(
        "delayed_spike",
        entity.position.x,
        entity.position.y - 22,
        `Delayed Spike +${Math.round(scaledStressSpike)} Stress`
      );

      // Delayed trap fallout is a masked-trigger crash: stamp negative somatic marker at trap & entity
      const sourceNode = this.state.nodes.find(
        (n) => n.id === effect.sourceNodeId
      );
      const trapPos = sourceNode?.position ?? effect.sourcePosition ?? entity.position;
      this.recordCrashEvent(
        entity,
        `Delayed crash from ${mem.label} (+${Math.round(scaledStressSpike)} stress)`,
        clamp(scaledStressSpike / 32, 0.55, 1),
        "masked_trap",
        trapPos
      );
      if (distance(trapPos, entity.position) > 76) {
        this.recordEpisodicMemory(
          entity,
          entity.position,
          "crash",
          -0.78,
          0.66,
          `Fallout from ${mem.label}`
        );
      }

      if (mem.painfulContacts >= 2 && !mem.flaggedAsTrap) {
        mem.flaggedAsTrap = true;
        mem.flaggedAt = this.state.time;

        this.addPulse(
          "pattern",
          entity.position.x,
          entity.position.y - 40,
          "LEARNED PATTERN: TRAP"
        );
        this.pushLog(
          entity,
          "pattern",
          `Learned pattern: ${mem.label} flagged as known trap (${mem.painfulContacts} painful contacts).`
        );
        const bRes = recordBeliefEvent({
          plasticity: entity.plasticity,
          coreBeliefs: entity.coreBeliefs,
          event: "masked_trap_flagged",
          energy: drives.energy,
          timestamp: this.state.time,
        });
        entity.plasticity = bRes.plasticity;
        entity.coreBeliefs = bRes.coreBeliefs;
        if (bRes.newlyFormedBelief) {
          this.pushLog(
            entity,
            "belief",
            `Core belief formed: "${bRes.newlyFormedBelief.statement}"`
          );
        }
      } else if (mem.flaggedAsTrap) {
        this.pushLog(
          entity,
          "event",
          `Delayed fallout from known trap ${mem.label}: +${Math.round(
            scaledStressSpike
          )} stress, -${Math.round(effect.energyDrain)} energy.`
        );
      } else {
        this.pushLog(
          entity,
          "event",
          `Delayed fallout from ${mem.label}: +${Math.round(
            scaledStressSpike
          )} stress (${mem.painfulContacts}/2 hits to learn pattern).`
        );
      }

      // Predictive Coding: evaluate surprise against expectation recorded at chaotic contact
      const tracker = this.getTracker(entity.id);
      const chaoticExpected = tracker.chaoticExpectedMap[effect.sourceNodeId];
      if (chaoticExpected) {
        delete tracker.chaoticExpectedMap[effect.sourceNodeId];
        this.evaluateArrivalPredictionError(
          entity,
          effect.sourceNodeId,
          chaoticExpected
        );
      }

      // Metacognitive learning from masked-trap betrayal (requires selfAwareness >= threshold)
      const trapLearn = learnFromMaskedTrapBetrayal({
        heuristics: entity.learnedHeuristics,
        selfAwareness: entity.selfAwareness,
        severity: clamp(scaledStressSpike / 32, 0.55, 1),
        isFlaggedTrap: mem.flaggedAsTrap || mem.painfulContacts >= 2,
        timestamp: this.state.time,
        surpriseBoost:
          entity.surpriseTimer > 0 ? entity.predictionError / 100 : 0,
      });
      entity.learnedHeuristics = trapLearn.heuristics;
      if (trapLearn.learned && trapLearn.heuristic) {
        const h = trapLearn.heuristic;
        this.addPulse(
          "pattern",
          entity.position.x,
          entity.position.y - 52,
          trapLearn.isNew
            ? `Learned: Spot Traps`
            : `Trap Rule ×${h.reinforcedCount}`
        );
        this.pushLog(
          entity,
          "learning",
          trapLearn.isNew
            ? `Extracted rule from betrayal: "${h.lesson}" (${Math.round(
                h.confidence * 100
              )}% conf).`
            : `Reinforced trap rule (×${h.reinforcedCount}): "${h.lesson}" (${Math.round(
                h.confidence * 100
              )}% conf).`
        );
      }
    }
  }

  private updateEntityMovement(entity: Entity, dt: number): void {
    // Awakening & Orienting stages remain completely stationary (speed = 0);
    // Tentative pauses also hold completely still while glancing around.
    if (
      entity.lifeStage === "awakening" ||
      entity.lifeStage === "orienting" ||
      (entity.lifeStage === "tentative" && entity.isTentativePaused)
    ) {
      entity.velocity.x = 0;
      entity.velocity.y = 0;
      return;
    }

    const { chosen, isOverride } = entity.arbitration;
    const drives = entity.drives;

    const fatigueFactor = 0.48 + 0.52 * (drives.energy / 100);
    const baseMaxSpeed = isOverride
      ? 124 * (0.72 + 0.28 * fatigueFactor)
      : chosen.action === "avoid_trap" || chosen.action === "social_drift"
        ? 118 * fatigueFactor
        : chosen.action === "wander"
          ? 64 * fatigueFactor
          : 100 * fatigueFactor;

    let desiredVel: Vec2 = { x: 0, y: 0 };

    if (chosen.targetPosition) {
      const toTarget = {
        x: chosen.targetPosition.x - entity.position.x,
        y: chosen.targetPosition.y - entity.position.y,
      };
      const dist = Math.hypot(toTarget.x, toTarget.y);

      if (chosen.action === "rest" && dist < 24) {
        desiredVel = { x: toTarget.x * 0.55, y: toTarget.y * 0.55 };
      } else if (chosen.action === "practice_domain" && dist < 24) {
        // Gentle expressive orbit around the Domain Node while practicing
        const orbitSpeed = entity.inFlowState ? 2.1 : 1.5;
        const angle =
          this.state.time * orbitSpeed +
          (entity.id.charCodeAt(entity.id.length - 1) % 7);
        const orbitR = 14;
        const targetX = chosen.targetPosition.x + Math.cos(angle) * orbitR;
        const targetY = chosen.targetPosition.y + Math.sin(angle) * orbitR;
        desiredVel = {
          x: (targetX - entity.position.x) * 2.6,
          y: (targetY - entity.position.y) * 2.6,
        };
      } else if (
        (chosen.action === "consume_reward" ||
          chosen.action === "engage_chaotic") &&
        dist < 14
      ) {
        const angle = this.state.time * 2.8;
        desiredVel = {
          x: Math.cos(angle) * 18,
          y: Math.sin(angle) * 18,
        };
      } else {
        const dir = normalize(toTarget);
        const arrivalScale = dist < 44 ? clamp(dist / 44, 0.25, 1) : 1;
        desiredVel = {
          x: dir.x * baseMaxSpeed * arrivalScale,
          y: dir.y * baseMaxSpeed * arrivalScale,
        };
      }
    }

    // Subtle repulsion from known traps unless Impulse is actively chasing chaotic
    const chasingChaotic =
      chosen.action === "seek_chaotic" || chosen.action === "engage_chaotic";
    const trapAvoidanceWeight = isOverride
      ? chasingChaotic
        ? 0.0
        : 0.25
      : 1.0;

    if (trapAvoidanceWeight > 0) {
      for (const node of this.state.nodes) {
        if (!entity.nodeMemory[node.id]?.flaggedAsTrap) continue;
        const d = distance(entity.position, node.position);
        if (d < node.influenceRadius * 1.1 && d > 1) {
          const push = normalize({
            x: entity.position.x - node.position.x,
            y: entity.position.y - node.position.y,
          });
          const strength =
            (1 - d / (node.influenceRadius * 1.1)) * 95 * trapAvoidanceWeight;
          desiredVel.x += push.x * strength;
          desiredVel.y += push.y * strength;
        }
      }
    }

    // Subtle gentle drift force for Avoidant entities, Withdrawal defense, or distrusted peers
    for (const peer of this.state.entities) {
      if (peer.id === entity.id) continue;
      const d = distance(entity.position, peer.position);
      const rel = entity.relationships[peer.id];
      const isDistrusted = Boolean(rel && rel.trust <= -0.25);
      const wantsSpace =
        entity.upbringing === "avoidant" ||
        entity.defenseMechanism.active === "withdrawal" ||
        isDistrusted;

      if (wantsSpace && d < AVOIDANT_CROWD_RADIUS && d > 1) {
        const away = normalize({
          x: entity.position.x - peer.position.x,
          y: entity.position.y - peer.position.y,
        });
        const basePush =
          entity.upbringing === "avoidant" ||
          entity.defenseMechanism.active === "withdrawal"
            ? 58
            : 42 * Math.abs(rel?.trust ?? 0.3);
        const push = (1 - d / AVOIDANT_CROWD_RADIUS) * basePush;
        desiredVel.x += away.x * push;
        desiredVel.y += away.y * push;
      }
    }

    // Subtle somatic unease deflection around negative spatial memory hotspots in Rational mode
    if (
      !isOverride &&
      chosen.action !== "rest" &&
      chosen.action !== "seek_recharge" &&
      chosen.action !== "avoid_trap"
    ) {
      for (const h of entity.emotionalMemory) {
        if (h.valence >= 0 || h.intensity < 0.25) continue;
        const d = distance(entity.position, { x: h.x, y: h.y });
        if (d < h.radius * 0.92 && d > 2) {
          const away = normalize({
            x: entity.position.x - h.x,
            y: entity.position.y - h.y,
          });
          const push = (1 - d / (h.radius * 0.92)) * h.intensity * 36;
          desiredVel.x += away.x * push;
          desiredVel.y += away.y * push;
        }
      }

      // Vicarious caution deflection around locations where nearby peers crashed
      for (const obs of entity.vicariousObservations) {
        if (obs.kind !== "peer_crash" || !obs.sourcePosition || obs.strength < 0.2) {
          continue;
        }
        const d = distance(entity.position, obs.sourcePosition);
        if (d < VICARIOUS_CAUTION_RADIUS && d > 2) {
          const away = normalize({
            x: entity.position.x - obs.sourcePosition.x,
            y: entity.position.y - obs.sourcePosition.y,
          });
          const push =
            (1 - d / VICARIOUS_CAUTION_RADIUS) * obs.strength * 32;
          desiredVel.x += away.x * push;
          desiredVel.y += away.y * push;
        }
      }
    }

    // Apply developmental / cognitive movementSpeedMultiplier (e.g. 0.35x in tentative, gradual unlock in autonomous)
    const speedMult = clamp(entity.arbitration.movementSpeedMultiplier, 0, 1);
    desiredVel.x *= speedMult;
    desiredVel.y *= speedMult;

    // Hesitation micro-state: oscillate briefly between Rational and Impulse pulls (speed already scaled)
    if (entity.hesitation.active) {
      const ratTarget = entity.arbitration.rational.targetPosition;
      const impTarget = entity.arbitration.impulse.targetPosition;
      const osc = Math.sin(entity.hesitation.phase);

      let oscAxis: Vec2 = { x: -Math.sin(entity.heading), y: Math.cos(entity.heading) };
      if (ratTarget && impTarget) {
        const ratDir = normalize({
          x: ratTarget.x - entity.position.x,
          y: ratTarget.y - entity.position.y,
        });
        const impDir = normalize({
          x: impTarget.x - entity.position.x,
          y: impTarget.y - entity.position.y,
        });
        const diff = normalize({
          x: impDir.x - ratDir.x,
          y: impDir.y - ratDir.y,
        });
        if (Math.hypot(diff.x, diff.y) > 0.1) {
          oscAxis = diff;
        }
      }

      desiredVel.x += oscAxis.x * osc * 30 * Math.max(0.35, speedMult);
      desiredVel.y += oscAxis.y * osc * 30 * Math.max(0.35, speedMult);
    }

    const steerAlpha = clamp(dt * 5.2, 0, 1);
    entity.velocity.x += (desiredVel.x - entity.velocity.x) * steerAlpha;
    entity.velocity.y += (desiredVel.y - entity.velocity.y) * steerAlpha;

    entity.position.x += entity.velocity.x * dt;
    entity.position.y += entity.velocity.y * dt;

    const pad = entity.radius + 8;
    if (entity.position.x < pad) {
      entity.position.x = pad;
      entity.velocity.x = Math.abs(entity.velocity.x) * 0.4;
    } else if (entity.position.x > this.state.worldWidth - pad) {
      entity.position.x = this.state.worldWidth - pad;
      entity.velocity.x = -Math.abs(entity.velocity.x) * 0.4;
    }

    if (entity.position.y < pad) {
      entity.position.y = pad;
      entity.velocity.y = Math.abs(entity.velocity.y) * 0.4;
    } else if (entity.position.y > this.state.worldHeight - pad) {
      entity.position.y = this.state.worldHeight - pad;
      entity.velocity.y = -Math.abs(entity.velocity.y) * 0.4;
    }

    const speed = Math.hypot(entity.velocity.x, entity.velocity.y);
    if (speed > 4) {
      entity.heading = Math.atan2(entity.velocity.y, entity.velocity.x);
    }
  }

  private resolveEntitySeparation(dt: number): void {
    const entities = this.state.entities;
    const minSeparation = 32;
    for (let i = 0; i < entities.length; i++) {
      for (let j = i + 1; j < entities.length; j++) {
        const a = entities[i];
        const b = entities[j];
        const dx = b.position.x - a.position.x;
        const dy = b.position.y - a.position.y;
        const d = Math.hypot(dx, dy);
        if (d < minSeparation && d > 0.01) {
          const overlap = (minSeparation - d) * 0.5;
          const nx = dx / d;
          const ny = dy / d;
          const shift = Math.min(overlap, 60 * dt);
          a.position.x = clamp(
            a.position.x - nx * shift,
            a.radius + 8,
            this.state.worldWidth - a.radius - 8
          );
          a.position.y = clamp(
            a.position.y - ny * shift,
            a.radius + 8,
            this.state.worldHeight - a.radius - 8
          );
          b.position.x = clamp(
            b.position.x + nx * shift,
            b.radius + 8,
            this.state.worldWidth - b.radius - 8
          );
          b.position.y = clamp(
            b.position.y + ny * shift,
            b.radius + 8,
            this.state.worldHeight - b.radius - 8
          );
        }
      }
    }
  }

  private applyNodeInteractions(entity: Entity, dt: number): void {
    if (entity.lifeStage === "awakening" || entity.lifeStage === "orienting") {
      return;
    }

    const drives = entity.drives;
    const tracker = this.getTracker(entity.id);

    const recordInteractionDiscovery = (node: WorldNode, amount: number) => {
      const famRes = recordDirectInteractionFamiliarity(
        entity.familiarityMap,
        node.id,
        amount
      );
      entity.averageFamiliarity = computeAverageFamiliarity(
        entity.familiarityMap,
        this.state.nodes
      );
      if (famRes.newlyRecognized) {
        tracker.decisionSampleCooldown = 0;
        this.addPulse(
          node.type,
          node.position.x,
          node.position.y - node.radius - 10,
          `Discovered: ${node.label}`
        );
        this.pushLog(
          entity,
          "learning",
          `Direct contact revealed ${node.label} — functional appraisal and foresight unlocked.`
        );
      }
    };

    for (const node of this.state.nodes) {
      const d = distance(entity.position, node.position);

      if (node.type === "recharge") {
        if (d <= node.radius + entity.radius + 4) {
          const mem = this.getOrCreateMemory(entity, node);
          const isFirstContact = mem.interactions === 0;
          if (
            this.state.time - mem.lastContactAt > 3.5 ||
            isFirstContact
          ) {
            mem.interactions += 1;
          }
          mem.lastContactAt = this.state.time;
          recordInteractionDiscovery(
            node,
            (isFirstContact ? 0.36 : 0) + 0.24 * dt
          );

          drives.energy = clamp(drives.energy + 16.5 * dt, 0, 100);
          drives.stress = clamp(drives.stress - 11.5 * dt, 0, 100);
          const boredomRecoveryFactor = clamp(
            1 - (drives.boredom - 35) / 55,
            0.15,
            1
          );
          drives.willpower = clamp(
            Math.min(
              drives.willpower + 11.0 * boredomRecoveryFactor * dt,
              computeAllostaticWillpowerCap(entity.allostaticLoad)
            ),
            0,
            100
          );
          drives.tolerance = clamp(drives.tolerance - 4.8 * dt, 0, 100);
          if (drives.dopamine < 44) {
            drives.dopamine = clamp(drives.dopamine + 4.0 * dt, 0, 44);
          }

          if (entity.expectedOutcome?.targetNodeId === node.id) {
            this.evaluateArrivalPredictionError(entity, node.id);
          }

          if (this.state.time - tracker.lastPulseTime > 2.6) {
            tracker.lastPulseTime = this.state.time;
            this.addPulse(
              "recharge",
              node.position.x,
              node.position.y - node.radius,
              "+Energy  -Stress"
            );
          }
        }
      } else if (node.type === "reward") {
        if (d <= node.radius + entity.radius + 4 && node.cooldown <= 0) {
          const mem = this.getOrCreateMemory(entity, node);
          mem.interactions += 1;
          mem.lastContactAt = this.state.time;
          recordInteractionDiscovery(node, 0.48);

          const efficiency = entity.arbitration.dopamineEfficiency;
          const preContactStress = drives.stress;
          const baseSpike = 38;
          const actualDopamineGain = baseSpike * efficiency;

          drives.dopamine = clamp(
            drives.dopamine + actualDopamineGain,
            0,
            100
          );
          const stressRelief = 16 * (0.35 + 0.65 * efficiency);
          drives.stress = clamp(drives.stress - stressRelief, 0, 100);
          drives.boredom = clamp(drives.boredom - 44, 0, 100);

          const toleranceGain = 14.5 + (1 - efficiency) * 4;
          drives.tolerance = clamp(drives.tolerance + toleranceGain, 0, 100);
          drives.energy = clamp(drives.energy - 5.5, 0, 100);
          drives.willpower = clamp(drives.willpower - 7.0, 0, 100);

          // Allostatic Load: masking elevated stress with cheap dopamine instead of resting adds wear-and-tear
          if (preContactStress >= 28) {
            const maskingLoad =
              3.2 +
              (preContactStress / 100) * 3.8 +
              (1 - efficiency) * 2.5;
            entity.allostaticLoad = clamp(
              entity.allostaticLoad + maskingLoad,
              0,
              100
            );
          }

          entity.timeSinceLastReward = 0;
          entity.comfortDwellTime = 0;
          entity.rewardHitsCount += 1;

          node.cooldown = 2.0;
          node.intensity = 0.35;

          // Predictive Coding: compare actual dopamine & stress impact against expectedOutcome
          if (entity.expectedOutcome?.targetNodeId === node.id) {
            this.evaluateArrivalPredictionError(entity, node.id);
          }

          const effPct = Math.round(efficiency * 100);
          this.addPulse(
            "reward",
            node.position.x,
            node.position.y - node.radius,
            `+${Math.round(actualDopamineGain)} DA (${effPct}% eff)`
          );

          this.pushLog(
            entity,
            entity.arbitration.isOverride ? "override" : "event",
            `Consumed ${node.label}: +${Math.round(
              actualDopamineGain
            )} dopamine (${effPct}% return), tolerance -> ${Math.round(
              drives.tolerance
            )}%.`
          );

          // If consumed via risky override under low efficiency or exhaustion, arm or fire crash regret
          if (
            entity.arbitration.isOverride &&
            (efficiency < 0.62 || drives.energy < 34 || drives.tolerance >= 36)
          ) {
            entity.pendingDissonanceRisk = Math.max(
              entity.pendingDissonanceRisk,
              Math.max(
                HIGH_CRASH_RISK_THRESHOLD,
                entity.arbitration.impulseCrashRisk
              )
            );
            entity.pendingDissonanceTimer = Math.max(
              entity.pendingDissonanceTimer,
              9.0
            );
            entity.pendingDissonanceLabel = node.label;
            if (
              (drives.energy < 28 || (drives.tolerance >= 48 && efficiency < 0.45)) &&
              this.state.time - tracker.lastCrashRegretTime > 6.5
            ) {
              this.recordCrashEvent(
                entity,
                `Diminished binge crash at ${node.label} (${effPct}% return)`,
                clamp((1 - efficiency) * 0.9 + (100 - drives.energy) / 140, 0.45, 1),
                "withdrawal_crash"
              );
            }
          }
        }
      } else if (node.type === "chaotic") {
        if (d <= node.radius + entity.radius + 6 && node.cooldown <= 0) {
          const mem = this.getOrCreateMemory(entity, node);
          mem.interactions += 1;
          mem.lastContactAt = this.state.time;
          recordInteractionDiscovery(node, 0.46);

          const preChaoticStress = drives.stress;
          drives.boredom = clamp(drives.boredom - 16, 0, 100);
          drives.stress = clamp(drives.stress - 3.5, 0, 100);
          drives.dopamine = clamp(drives.dopamine + 5.5, 0, 100);

          // Masking stress with familiar chaotic allure also compounds allostatic load
          if (preChaoticStress >= 30) {
            entity.allostaticLoad = clamp(
              entity.allostaticLoad + 2.5 + (preChaoticStress / 100) * 3.0,
              0,
              100
            );
          }

          // Preserve expectation so the delayed masked-trap betrayal triggers true predictive-coding surprise
          if (entity.expectedOutcome?.targetNodeId === node.id) {
            tracker.chaoticExpectedMap[node.id] = { ...entity.expectedOutcome };
            this.evaluateArrivalPredictionError(entity, node.id);
          } else {
            tracker.chaoticExpectedMap[node.id] = buildExpectedOutcome({
              decision: entity.arbitration.chosen,
              drives,
              targetLabel: node.label,
              isOverride: entity.arbitration.isOverride,
              dissonanceActive: entity.arbitration.dissonanceActive,
              timestamp: this.state.time,
            });
          }

          entity.comfortDwellTime = 0;
          entity.chaoticContactsCount += 1;

          node.cooldown = 3.5;
          node.intensity = 0.42;

          const delaySeconds = 1.9;
          entity.delayedEffects.push({
            id: this.nextId("delay"),
            sourceNodeId: node.id,
            sourceNodeLabel: node.label,
            sourceNodeType: node.type,
            sourcePosition: { ...node.position },
            remainingTime: delaySeconds,
            totalDelay: delaySeconds,
            stressSpike: 22,
            energyDrain: 13,
            willpowerDrain: 8.5,
          });

          this.addPulse(
            "chaotic",
            node.position.x,
            node.position.y - node.radius,
            mem.flaggedAsTrap ? "Familiar Relapse..." : "Familiar Allure..."
          );

          if (mem.flaggedAsTrap) {
            this.pushLog(
              entity,
              "override",
              `Contacted known trap ${node.label} despite learned pattern — delayed stress spike incoming.`
            );
          } else {
            this.pushLog(
              entity,
              "event",
              `Touched ${node.label} (allure felt comforting) — hidden fallout brewing.`
            );
          }
        }
      } else if (isPassionDomain(node.type)) {
        // Domain Node (Art, Science, Rhythm) — Learning Curve vs. Flow State
        if (
          d <= node.radius + entity.radius + 12 &&
          !entity.arbitration.isOverride
        ) {
          this.applyDomainPractice(entity, node, node.type, dt);
        }
      }
    }

    // Track exit from flow so re-entering Flow logs cleanly
    if (!entity.inFlowState) {
      tracker.wasInFlow = false;
    }
  }

  private applyDomainPractice(
    entity: Entity,
    node: WorldNode,
    domain: PassionDomain,
    dt: number
  ): void {
    const drives = entity.drives;
    const tracker = this.getTracker(entity.id);
    const mem = this.getOrCreateMemory(entity, node);
    const isFirstContact = mem.interactions === 0;
    if (this.state.time - mem.lastContactAt > 3.5 || isFirstContact) {
      mem.interactions += 1;
    }
    mem.lastContactAt = this.state.time;

    const domainFamRes = recordDirectInteractionFamiliarity(
      entity.familiarityMap,
      node.id,
      (isFirstContact ? 0.36 : 0) + 0.24 * dt
    );
    entity.averageFamiliarity = computeAverageFamiliarity(
      entity.familiarityMap,
      this.state.nodes
    );
    if (domainFamRes.newlyRecognized) {
      tracker.decisionSampleCooldown = 0;
      this.addPulse(
        node.type,
        node.position.x,
        node.position.y - node.radius - 10,
        `Discovered: ${node.label}`
      );
      this.pushLog(
        entity,
        "learning",
        `Direct contact revealed ${node.label} — functional appraisal and foresight unlocked.`
      );
    }

    const prevSkill = entity.skills[domain];
    const affinity = entity.affinities[domain];
    const spec = DOMAIN_SPECS[domain];

    // Skill gain curve: steady through learning, energetic in flow, tapering slightly past 75
    const masteryDamp = prevSkill > 75 ? 0.65 : 1.0;
    const flowAccel = prevSkill >= SKILL_FLOW_THRESHOLD ? 1.15 : 1.0;
    const skillGain = 3.6 * affinity * masteryDamp * flowAccel * dt;
    const nextSkill = clamp(prevSkill + skillGain, 0, 100);
    entity.skills[domain] = nextSkill;

    // Stage 1: Low skill (< 20) -> Mild frustration stress & willpower strain
    if (nextSkill < SKILL_FRUSTRATION_THRESHOLD) {
      entity.frustrated = true;
      entity.inFlowState = false;
      entity.flowDomain = null;

      // Affinity softens frustration slightly; stressSensitivity amplifies it
      const frustrationStress =
        (4.8 / affinity) * entity.stressSensitivity * dt;
      drives.stress = clamp(drives.stress + frustrationStress, 0, 100);
      drives.willpower = clamp(drives.willpower - 2.6 * dt, 0, 100);

      if (this.state.time - tracker.lastFrustrationPulseTime > 3.2) {
        tracker.lastFrustrationPulseTime = this.state.time;
        this.addPulse(
          "frustration",
          entity.position.x,
          entity.position.y - 20,
          `${spec.shortLabel} Frustration +Stress`
        );
      }
    } else if (nextSkill < SKILL_FLOW_THRESHOLD) {
      // Stage 2: Intermediate (20..34) -> Growing competence, fading friction
      entity.frustrated = false;
      entity.inFlowState = false;
      entity.flowDomain = null;

      drives.stress = clamp(drives.stress - 1.6 * dt, 0, 100);
      // Mild clean dopamine (zero tolerance!)
      if (drives.dopamine < 64) {
        drives.dopamine = clamp(drives.dopamine + 4.0 * dt, 0, 64);
      }

      if (prevSkill < SKILL_FRUSTRATION_THRESHOLD) {
        this.addPulse(
          domain,
          entity.position.x,
          entity.position.y - 22,
          `${spec.label} Clicking!`
        );
        this.pushLog(
          entity,
          "rational",
          `Passed early frustration in ${spec.label} (20% skill) — building toward Flow.`
        );
      }
    } else {
      // Stage 3: Flow State (skill >= 35) -> Clean dopamine (ZERO tolerance!), -stress, +willpower
      entity.frustrated = false;
      entity.inFlowState = true;
      entity.flowDomain = domain;

      // Clean dopamine with ZERO tolerance buildup
      if (drives.dopamine < 88) {
        drives.dopamine = clamp(drives.dopamine + 12.0 * dt, 0, 88);
      }
      drives.stress = clamp(drives.stress - 8.5 * dt, 0, 100);
      drives.willpower = clamp(
        Math.min(
          drives.willpower + 3.8 * dt,
          computeAllostaticWillpowerCap(entity.allostaticLoad)
        ),
        0,
        100
      );
      // Flow deepens clarity, eases regret, and builds positive emotional inertia
      entity.selfAwareness = clamp(entity.selfAwareness + 0.85 * dt, 0, 100);
      entity.regret = clamp(entity.regret - 4.8 * dt, 0, 100);
      entity.emotionalInertia = clamp(entity.emotionalInertia + 0.16 * dt, -1, 1);

      if (!tracker.wasInFlow) {
        tracker.wasInFlow = true;
        tracker.lastFlowAnchorTime = this.state.time;
        this.recordEpisodicMemory(
          entity,
          node.position,
          "flow",
          0.92,
          0.84,
          `${spec.label} Flow Anchor`
        );
        this.addPulse(
          "flow",
          entity.position.x,
          entity.position.y - 24,
          `FLOW: ${spec.label.toUpperCase()}`
        );
        this.pushLog(
          entity,
          "flow",
          `Entered ${spec.flowLabel} (${spec.label} ${Math.round(
            nextSkill
          )}%) — clean dopamine, zero tolerance, warm creative anchor imprinted.`
        );
        const flowBeliefRes = recordBeliefEvent({
          plasticity: entity.plasticity,
          coreBeliefs: entity.coreBeliefs,
          event: "flow_milestone",
          domain,
          timestamp: this.state.time,
        });
        entity.plasticity = flowBeliefRes.plasticity;
        entity.coreBeliefs = flowBeliefRes.coreBeliefs;
        if (flowBeliefRes.newlyFormedBelief) {
          this.pushLog(
            entity,
            "belief",
            `Core belief formed: "${flowBeliefRes.newlyFormedBelief.statement}"`
          );
        }

        // Metacognitive realization: Creative Flow stabilizes withdrawal / tolerance tension
        const flowLearn = learnFromFlowStabilization({
          heuristics: entity.learnedHeuristics,
          selfAwareness: entity.selfAwareness,
          drives,
          regret: entity.regret,
          timestamp: this.state.time,
        });
        entity.learnedHeuristics = flowLearn.heuristics;
        if (flowLearn.learned && flowLearn.heuristic) {
          const h = flowLearn.heuristic;
          this.pushLog(
            entity,
            "learning",
            flowLearn.isNew
              ? `Extracted rule: "${h.lesson}" (${Math.round(
                  h.confidence * 100
                )}% conf).`
              : `Reinforced rule (×${h.reinforcedCount}): "${h.lesson}" (${Math.round(
                  h.confidence * 100
                )}% conf).`
          );
        }

        // Social / observational learning: notify peers within perception radius of entering Flow
        for (const peer of this.state.entities) {
          if (peer.id === entity.id) continue;
          const d = distance(peer.position, entity.position);
          if (d <= OBSERVATION_PERCEPTION_RADIUS) {
            this.observePeerFlow(peer, entity, domain, node.position, node.label, d);
          }
        }
      } else if (this.state.time - tracker.lastFlowPulseTime > 3.6) {
        tracker.lastFlowPulseTime = this.state.time;
        this.addPulse(
          "flow",
          node.position.x,
          node.position.y - node.radius,
          `Flow +Clean DA  -Stress`
        );
      }

      if (this.state.time - tracker.lastFlowAnchorTime > 4.5) {
        tracker.lastFlowAnchorTime = this.state.time;
        this.recordEpisodicMemory(
          entity,
          node.position,
          entity.corePassion === domain ? "core_passion" : "flow",
          entity.corePassion === domain ? 1.0 : 0.92,
          0.8,
          entity.corePassion === domain
            ? `${spec.label} Core Passion`
            : `${spec.label} Flow Anchor`
        );
      }
    }

    // Predictive Coding: evaluate domain arrival surprise once engaged at the domain node
    if (
      entity.expectedOutcome?.targetNodeId === node.id &&
      this.state.time - entity.expectedOutcome.committedAt >= 0.35
    ) {
      this.evaluateArrivalPredictionError(entity, node.id);
    }

    // Update dominant passion & check Core Passion crystallization (>= 60)
    entity.dominantPassion = getDominantPassion(entity.skills, 20);
    const prevCore = entity.corePassion;
    const nextCore = getCorePassion(entity.skills);
    if (
      nextCore &&
      (prevCore !== nextCore ||
        (prevSkill < SKILL_CORE_PASSION_THRESHOLD &&
          nextSkill >= SKILL_CORE_PASSION_THRESHOLD))
    ) {
      entity.corePassion = nextCore;
      const coreSpec = DOMAIN_SPECS[nextCore];
      this.recordEpisodicMemory(
        entity,
        node.position,
        "core_passion",
        1.0,
        0.96,
        `${coreSpec.label} Core Passion`
      );
      this.addPulse(
        "passion",
        entity.position.x,
        entity.position.y - 36,
        `★ CORE PASSION: ${coreSpec.label.toUpperCase()}`
      );
      this.pushLog(
        entity,
        "passion",
        `Core Passion crystallized: ${coreSpec.label} (${Math.round(
          entity.skills[nextCore]
        )}% mastery)!`
      );
      const passionBeliefRes = recordBeliefEvent({
        plasticity: entity.plasticity,
        coreBeliefs: entity.coreBeliefs,
        event: "core_passion",
        domain: nextCore,
        timestamp: this.state.time,
      });
      entity.plasticity = passionBeliefRes.plasticity;
      entity.coreBeliefs = passionBeliefRes.coreBeliefs;
      if (passionBeliefRes.newlyFormedBelief) {
        this.pushLog(
          entity,
          "belief",
          `Core belief formed: "${passionBeliefRes.newlyFormedBelief.statement}"`
        );
      }
    }
  }

  private buildNeuralSensoryInput(entity: Entity): NeuralSensoryInput {
    const drives = entity.drives;
    let maxCue = 0;
    let maxAllure = 0;
    let maxNovelty = 0;

    // During initial 'awakening', only interoceptive internal sensing (energy, stress) is active
    if (entity.lifeStage !== "awakening") {
      for (const node of this.state.nodes) {
        const d = distance(entity.position, node.position);
        const fam = getNodeFamiliarity(entity.familiarityMap, node.id);
        const recognized = fam >= FAMILIARITY_RECOGNITION_THRESHOLD;

        if (!recognized) {
          // Unfamiliar nodes are perceived purely as raw external stimulus intensity/proximity
          const prox = clamp(1 - d / 480, 0, 1);
          const rawNovelty = prox * (0.45 + 0.35 * node.intensity);
          if (rawNovelty > maxNovelty) maxNovelty = rawNovelty;
          continue;
        }

        const famScale = clamp(0.5 + fam * 0.5, 0.5, 1);
        if (node.type === "reward") {
          const cueRange = Math.max(node.influenceRadius * 1.6, 190);
          if (d < cueRange) {
            maxCue = Math.max(
              maxCue,
              (1 - d / cueRange) * (0.65 + 0.35 * node.intensity) * famScale
            );
          }
        } else if (node.type === "chaotic") {
          const allureRange = Math.max(node.influenceRadius * 2.1, 250);
          if (d < allureRange) {
            maxAllure = Math.max(
              maxAllure,
              (1 - d / allureRange) * node.perceivedComfort * famScale
            );
          }
        } else if (isPassionDomain(node.type)) {
          const hab = entity.habituation[node.id] ?? 0;
          const prox = clamp(1 - d / 540, 0.2, 1);
          const skill = entity.skills[node.type];
          const novelty = clamp(
            (1 - hab * 0.75) * prox * (skill >= 35 ? 1.15 : 1) * famScale,
            0,
            1
          );
          if (novelty > maxNovelty) maxNovelty = novelty;
        }
      }
    }

    const avgRuleConfidence =
      entity.learnedHeuristics.length > 0
        ? clamp(
            entity.learnedHeuristics.reduce((acc, h) => acc + h.confidence, 0) /
              Math.min(3, entity.learnedHeuristics.length),
            0,
            1
          )
        : 0;

    const socialSignal =
      entity.lifeStage !== "awakening" && entity.socialState.nearbyPeerCount > 0
        ? clamp(
            entity.socialState.activeReaction === "crowded" ||
              entity.socialState.activeReaction === "contagion"
              ? 0.85
              : 0.45,
            0,
            1
          )
        : 0;

    return {
      energyLow: clamp((100 - drives.energy) / 100, 0, 1),
      stressRaw: clamp(drives.stress / 100, 0, 1),
      dopamineCue:
        entity.lifeStage === "awakening"
          ? 0
          : clamp(maxCue + (drives.tolerance / 100) * 0.35, 0, 1),
      chaoticAllure: clamp(maxAllure, 0, 1),
      domainNovelty:
        entity.lifeStage === "awakening"
          ? 0
          : clamp(maxNovelty * 0.65 + (drives.curiosity / 100) * 0.45, 0, 1),
      somaticUnease: clamp(entity.arbitration.somaticUnease, 0, 1),
      somaticWarmth: clamp(entity.arbitration.somaticWarmth, 0, 1),
      socialSignal,
      foresightRisk: clamp(entity.arbitration.impulseCrashRisk, 0, 1),
      selfAwareness: clamp(entity.selfAwareness / 100, 0, 1),
      learnedRuleSupport: avgRuleConfidence,
      predictionError:
        entity.surpriseTimer > 0 ? clamp(entity.predictionError / 100, 0, 1) : 0,
      frustration: entity.frustrated ? 0.85 : 0,
      flowEngagement: entity.inFlowState ? 0.92 : 0,
      allostaticLoad: clamp(entity.allostaticLoad / 100, 0, 1),
    };
  }

  private evaluateArrivalPredictionError(
    entity: Entity,
    targetNodeId: string,
    overrideExpected?: ExpectedOutcome
  ): void {
    const expected =
      overrideExpected ??
      (entity.expectedOutcome?.targetNodeId === targetNodeId
        ? entity.expectedOutcome
        : null);
    if (!expected) return;

    if (!overrideExpected) {
      entity.expectedOutcome = null;
    }

    const evalRes = computePredictionError({
      expected,
      actualDopamine: entity.drives.dopamine,
      actualStress: entity.drives.stress,
    });

    entity.predictionError = evalRes.predictionError;
    entity.surpriseValence = evalRes.surpriseValence;
    entity.surpriseSummary = evalRes.summary;
    entity.surpriseTimer = evalRes.highSurprise ? 4.4 : 1.6;

    if (!evalRes.highSurprise) return;

    // High surprise immediately interrupts autopilot: damp momentum, wake awareness, reset hesitation gate
    entity.velocity.x *= 0.3;
    entity.velocity.y *= 0.3;
    entity.selfAwareness = clamp(entity.selfAwareness + 2.6, 0, 100);
    entity.hesitation.cooldown = 0;

    // Accelerate heuristic learning from the expectation violation
    const learnRes = learnFromPredictionError({
      heuristics: entity.learnedHeuristics,
      selfAwareness: entity.selfAwareness,
      action: expected.action,
      predictionError: evalRes.predictionError,
      surpriseValence: evalRes.surpriseValence,
      drives: entity.drives,
      skills: entity.skills,
      timestamp: this.state.time,
    });
    entity.learnedHeuristics = learnRes.heuristics;

    const tracker = this.getTracker(entity.id);
    if (this.state.time - tracker.lastSurpriseLogTime > 2.2) {
      tracker.lastSurpriseLogTime = this.state.time;
      this.addPulse(
        evalRes.surpriseValence > 0.2 ? "flow" : "hesitate",
        entity.position.x,
        entity.position.y - 36,
        `Surprise ${evalRes.predictionError}%`
      );
      this.pushLog(
        entity,
        "learning",
        `Prediction error (${evalRes.predictionError}%): ${evalRes.summary} — autopilot interrupted.`
      );
    }

    if (learnRes.learned && learnRes.heuristic) {
      const h = learnRes.heuristic;
      this.pushLog(
        entity,
        "learning",
        learnRes.isNew
          ? `Surprise-accelerated rule: "${h.lesson}" (${Math.round(
              h.confidence * 100
            )}% conf).`
          : `Surprise reinforced rule (×${h.reinforcedCount}): "${h.lesson}" (${Math.round(
              h.confidence * 100
            )}% conf).`
      );
    }
  }

  private updateEntityTrail(entity: Entity, dt: number): void {
    const tracker = this.getTracker(entity.id);
    tracker.trailSampleAccum += dt;
    if (tracker.trailSampleAccum >= 0.055) {
      tracker.trailSampleAccum = 0;
      entity.trail.push({
        x: entity.position.x,
        y: entity.position.y,
        activeMind: entity.arbitration.activeMind,
        age: 0,
        inFlow: entity.inFlowState,
        domain: entity.flowDomain ?? entity.dominantPassion,
      });
      if (entity.trail.length > this.config.maxTrailLength) {
        entity.trail.shift();
      }
    }

    for (const point of entity.trail) {
      point.age += dt;
    }
  }

  private maybeLogDecision(entity: Entity): void {
    const tracker = this.getTracker(entity.id);
    const arb = entity.arbitration;
    const mindChanged = arb.activeMind !== tracker.lastLoggedMind;
    const actualActionChanged =
      arb.chosen.action !== tracker.lastLoggedActualAction;
    const rationalChanged =
      arb.rational.action !== tracker.lastLoggedRationalAction;
    const targetChanged =
      arb.chosen.targetNodeId !== tracker.lastLoggedTargetId;
    const tensionStarted =
      arb.patternTensionActive && !tracker.lastLoggedPatternTension;

    const elapsed = this.state.time - tracker.lastLogTime;
    const newRationalization =
      Boolean(arb.dissonanceActive && arb.rationalization) &&
      (arb.rationalization !== tracker.lastLoggedRationalization ||
        this.state.time - tracker.lastRationalizationLogTime > 6.0);

    const shouldLog =
      mindChanged ||
      (newRationalization && elapsed >= 0.45) ||
      (tensionStarted && elapsed >= 0.5) ||
      (actualActionChanged && elapsed >= 0.75) ||
      (rationalChanged && arb.isOverride && elapsed >= 1.3) ||
      (targetChanged && elapsed >= 1.3);

    if (!shouldLog) return;

    if (mindChanged) {
      if (arb.isOverride) {
        entity.overrideCount += 1;
        this.addPulse(
          arb.dissonanceActive ? "dissonance" : "override",
          entity.position.x,
          entity.position.y - 22,
          arb.patternTensionActive
            ? "UPBRINGING OVERRIDE"
            : arb.dissonanceActive
              ? "RATIONALIZED OVERRIDE"
              : arb.chosen.action === "seek_reward" &&
                  tracker.lastLoggedActualAction === "practice_domain"
                ? "QUIT -> CHEAP DA"
                : "IMPULSE OVERRIDE"
        );
      } else {
        entity.rationalCount += 1;
      }
    }

    const upLabel = UPBRINGING_PROFILES[arb.upbringing].shortLabel;
    const isDissonanceEntry = Boolean(
      arb.dissonanceActive && arb.rationalization
    );
    const kind: DecisionLogKind = isDissonanceEntry
      ? "dissonance"
      : arb.isOverride
        ? "override"
        : arb.flowActive
          ? "flow"
          : "rational";

    let summary: string;
    if (isDissonanceEntry && arb.rationalization) {
      summary = `${arb.rationalization} (Crash risk ${arb.impulseCrashRisk.toFixed(
        2
      )}, E→${Math.round(arb.impulseForesight.predictedEnergy)}%, T→${Math.round(
        arb.impulseForesight.predictedTolerance
      )}%)`;
      tracker.lastLoggedRationalization = arb.rationalization;
      tracker.lastRationalizationLogTime = this.state.time;
    } else if (arb.isOverride && arb.patternTensionActive) {
      summary = `${upLabel} impulse overrode Learned Pattern (${formatActionLabel(
        arb.rational.action,
        arb.rational.targetDomain
      )} -> ${formatActionLabel(arb.chosen.action, arb.chosen.targetDomain)})`;
    } else if (
      arb.isOverride &&
      tracker.lastLoggedActualAction === "practice_domain" &&
      (arb.chosen.action === "seek_reward" ||
        arb.chosen.action === "consume_reward")
    ) {
      summary = `Frustration relapse: quit practice -> ${formatActionLabel(
        arb.chosen.action
      )}`;
    } else if (arb.isOverride) {
      summary = `Impulse overrode Rational (${formatActionLabel(
        arb.rational.action,
        arb.rational.targetDomain
      )} -> ${formatActionLabel(arb.chosen.action, arb.chosen.targetDomain)})`;
    } else if (arb.patternTensionActive) {
      summary = `Rational resisted ${upLabel} trap pull -> ${formatActionLabel(
        arb.chosen.action,
        arb.chosen.targetDomain
      )}`;
    } else if (mindChanged) {
      summary = `Rational regained control -> ${formatActionLabel(
        arb.chosen.action,
        arb.chosen.targetDomain
      )}`;
    } else {
      summary = `Rational chose ${formatActionLabel(
        arb.chosen.action,
        arb.chosen.targetDomain
      )}`;
    }

    this.pushLog(
      entity,
      kind,
      summary,
      isDissonanceEntry ? arb.rationalization : null,
      isDissonanceEntry ? arb.impulseForesight.predictedCrashRisk : undefined
    );

    tracker.lastLoggedMind = arb.activeMind;
    tracker.lastLoggedActualAction = arb.chosen.action;
    tracker.lastLoggedRationalAction = arb.rational.action;
    tracker.lastLoggedTargetId = arb.chosen.targetNodeId;
    tracker.lastLoggedPatternTension = arb.patternTensionActive;
    tracker.lastLogTime = this.state.time;
  }

  private recordEpisodicMemory(
    entity: Entity,
    position: Vec2,
    triggerType: MemoryTriggerType,
    valence: number,
    intensity: number,
    label?: string
  ): void {
    const incoming = createEmotionalMemory({
      id: this.nextId("mem"),
      x: position.x,
      y: position.y,
      triggerType,
      valence,
      intensity,
      timestamp: this.state.time,
      label,
    });
    entity.emotionalMemory = recordEmotionalMemory(
      entity.emotionalMemory,
      incoming
    );
  }

  private recordCrashEvent(
    entity: Entity,
    causeLabel: string,
    severity: number,
    triggerType: MemoryTriggerType,
    markerPos: Vec2 = entity.position
  ): void {
    const tracker = this.getTracker(entity.id);
    tracker.lastCrashRegretTime = this.state.time;

    const hadDissonance =
      entity.pendingDissonanceTimer > 0 &&
      entity.pendingDissonanceRisk > HIGH_CRASH_RISK_THRESHOLD;

    const awarenessScale = 0.55 + entity.selfAwareness / 140;
    const regretGain = hadDissonance
      ? (13 + entity.pendingDissonanceRisk * 18) * awarenessScale
      : (6 + severity * 9) * awarenessScale;

    entity.regret = clamp(entity.regret + regretGain, 0, 100);
    entity.selfAwareness = clamp(
      entity.selfAwareness + (hadDissonance ? 4.8 : 2.2),
      0,
      100
    );
    entity.emotionalInertia = clamp(
      entity.emotionalInertia - (0.3 + severity * 0.22),
      -1,
      1
    );

    // Leave negative somatic marker at crash / masked-trap location
    this.recordEpisodicMemory(
      entity,
      markerPos,
      triggerType,
      -clamp(0.74 + severity * 0.26, 0.74, 1),
      clamp(0.78 + severity * 0.22, 0.78, 1),
      causeLabel
    );

    const contextSuffix =
      hadDissonance && entity.pendingDissonanceLabel
        ? ` after rationalizing ${entity.pendingDissonanceLabel}`
        : "";

    this.addPulse(
      "regret",
      entity.position.x,
      entity.position.y - 34,
      `+${Math.round(regretGain)} Regret · Somatic Marker`
    );

    this.pushLog(
      entity,
      "regret",
      `${causeLabel}${contextSuffix} — regret +${Math.round(
        regretGain
      )} (now ${Math.round(entity.regret)}%), awareness ${Math.round(
        entity.selfAwareness
      )}%. Negative marker stored.`
    );

    entity.pendingDissonanceTimer = 0;
    entity.pendingDissonanceRisk = 0;
    entity.pendingDissonanceLabel = null;

    const crashBeliefRes = recordBeliefEvent({
      plasticity: entity.plasticity,
      coreBeliefs: entity.coreBeliefs,
      event: "crash",
      energy: entity.drives.energy,
      timestamp: this.state.time,
    });
    entity.plasticity = crashBeliefRes.plasticity;
    entity.coreBeliefs = crashBeliefRes.coreBeliefs;
    if (crashBeliefRes.newlyFormedBelief) {
      this.pushLog(
        entity,
        "belief",
        `Core belief formed: "${crashBeliefRes.newlyFormedBelief.statement}"`
      );
    }

    // Social / observational learning: nearby peers witness the crash and heighten caution near source
    this.notifyPeerCrashObserved(
      entity,
      markerPos,
      causeLabel,
      triggerType,
      severity
    );
  }

  private observePeerFlow(
    observer: Entity,
    actor: Entity,
    domain: PassionDomain,
    sourcePosition: Vec2,
    sourceLabel: string | undefined,
    dist: number
  ): void {
    const tracker = this.getTracker(observer.id);
    const key = `${actor.id}:${domain}`;
    const lastNoticed = tracker.lastVicariousFlowNotice[key] ?? -999;
    if (this.state.time - lastNoticed < 14) return;

    tracker.lastVicariousFlowNotice[key] = this.state.time;
    const proximity = clamp(1 - dist / OBSERVATION_PERCEPTION_RADIUS, 0.15, 1);

    const res = recordVicariousFlowObservation({
      observations: observer.vicariousObservations,
      heuristics: observer.learnedHeuristics,
      selfAwareness: observer.selfAwareness,
      drives: observer.drives,
      peerId: actor.id,
      peerName: actor.name,
      domain,
      sourcePosition,
      sourceLabel,
      proximity,
      timestamp: this.state.time,
      id: this.nextId("obs"),
    });

    observer.vicariousObservations = res.observations;
    observer.learnedHeuristics = res.heuristics;
    observer.drives.curiosity = clamp(
      observer.drives.curiosity + res.curiosityDelta,
      0,
      100
    );
    observer.affinities[domain] = clamp(
      observer.affinities[domain] + res.affinityDelta,
      0.7,
      1.5
    );

    const spec = DOMAIN_SPECS[domain];
    this.addPulse(
      "social",
      observer.position.x,
      observer.position.y - 26,
      `Observed ${actor.name} ${spec.shortLabel} Flow`
    );
    this.pushLog(
      observer,
      "learning",
      `Observed ${actor.name} enter ${spec.label} Flow — curiosity nudged (+${Math.round(
        res.curiosityDelta
      )}) toward ${spec.label}.`
    );

    if (res.learnedHeuristic) {
      const h = res.learnedHeuristic;
      this.pushLog(
        observer,
        "learning",
        res.isNewHeuristic
          ? `Vicarious insight: "${h.lesson}" (${Math.round(h.confidence * 100)}% conf).`
          : `Vicarious reinforcement (×${h.reinforcedCount}): "${h.lesson}" (${Math.round(
              h.confidence * 100
            )}% conf).`
      );
    }
  }

  private notifyPeerCrashObserved(
    actor: Entity,
    markerPos: Vec2,
    causeLabel: string,
    triggerType: MemoryTriggerType,
    severity: number
  ): void {
    for (const observer of this.state.entities) {
      if (observer.id === actor.id) continue;
      const dPeer = distance(observer.position, actor.position);
      const dSource = distance(observer.position, markerPos);
      const minDist = Math.min(dPeer, dSource);
      if (minDist > OBSERVATION_PERCEPTION_RADIUS) continue;

      const tracker = this.getTracker(observer.id);
      const lastNoticed = tracker.lastVicariousCrashNotice[actor.id] ?? -999;
      if (this.state.time - lastNoticed < 5.0) continue;
      tracker.lastVicariousCrashNotice[actor.id] = this.state.time;

      const proximity = clamp(
        1 - minDist / OBSERVATION_PERCEPTION_RADIUS,
        0.15,
        1
      );
      const res = recordVicariousCrashObservation({
        observations: observer.vicariousObservations,
        heuristics: observer.learnedHeuristics,
        selfAwareness: observer.selfAwareness,
        peerId: actor.id,
        peerName: actor.name,
        sourcePosition: markerPos,
        sourceLabel: causeLabel,
        triggerType,
        severity,
        proximity,
        timestamp: this.state.time,
        id: this.nextId("obs"),
      });

      observer.vicariousObservations = res.observations;
      observer.learnedHeuristics = res.heuristics;

      // Imprint a vicarious negative somatic trace at the crash source so observer stays cautious there
      this.recordEpisodicMemory(
        observer,
        markerPos,
        triggerType,
        -0.68,
        res.somaticIntensity,
        `Observed: ${causeLabel}`
      );

      this.addPulse(
        "somatic",
        observer.position.x,
        observer.position.y - 26,
        `Saw ${actor.name} Crash · Caution`
      );
      this.pushLog(
        observer,
        "learning",
        `Observed ${actor.name} crash (${causeLabel}) — vicarious caution raised near source.`
      );

      for (const h of res.learnedHeuristics) {
        const isNew = res.newlyExtracted.some((n) => n.id === h.id);
        this.pushLog(
          observer,
          "learning",
          isNew
            ? `Vicarious rule extracted: "${h.lesson}" (${Math.round(
                h.confidence * 100
              )}% conf).`
            : `Vicarious rule reinforced (×${h.reinforcedCount}): "${h.lesson}" (${Math.round(
                h.confidence * 100
              )}% conf).`
        );
      }
    }
  }

  private pushLog(
    entity: Entity,
    kind: DecisionLogKind,
    summary: string,
    rationalization: string | null = null,
    predictedCrashRisk?: number
  ): void {
    const arb = entity.arbitration;

    const entry: DecisionLogEntry = {
      id: this.nextId("log"),
      timestamp: this.state.time,
      kind,
      rationalAction: arb.rational.action,
      rationalReason: arb.rational.reason,
      impulseAction: arb.impulse.action,
      impulseReason: arb.impulse.reason,
      actualAction: arb.chosen.action,
      actualReason: arb.chosen.reason,
      override: arb.isOverride,
      patternTension: arb.patternTensionActive,
      upbringing: entity.upbringing,
      summary,
      rationalization,
      predictedCrashRisk,
      drivesSnapshot: { ...entity.drives },
    };

    entity.decisionLog.unshift(entry);
    if (entity.decisionLog.length > this.config.maxLogEntries) {
      entity.decisionLog.length = this.config.maxLogEntries;
    }
  }

  private addPulse(
    kind: FeedbackPulse["kind"],
    x: number,
    y: number,
    text: string
  ): void {
    this.state.pulses.push({
      id: this.nextId("pulse"),
      kind,
      x,
      y,
      text,
      ttl: 1.75,
      maxTtl: 1.75,
    });
  }

  private pickWanderTarget(from: Vec2): Vec2 {
    const margin = 70;
    const w = this.config.worldWidth;
    const h = this.config.worldHeight;
    const rechargeNodes = this.state?.nodes
      ? this.state.nodes.filter((n) => n.type === "recharge")
      : [];

    let bestCandidate: Vec2 = { x: w * 0.5, y: h * 0.5 };
    let bestScore = -Infinity;

    for (let attempt = 0; attempt < 8; attempt++) {
      const candidate: Vec2 = {
        x: margin + this.random() * Math.max(10, w - margin * 2),
        y: margin + this.random() * Math.max(10, h - margin * 2),
      };
      const distFromSelf = distance(from, candidate);
      let minRechargeDist = 260;
      for (const r of rechargeNodes) {
        minRechargeDist = Math.min(
          minRechargeDist,
          distance(candidate, r.position)
        );
      }

      const score = Math.min(distFromSelf, 260) + minRechargeDist * 0.8;
      if (score > bestScore) {
        bestScore = score;
        bestCandidate = candidate;
      }
      if (distFromSelf > 150 && minRechargeDist > 130) {
        return candidate;
      }
    }

    return bestCandidate;
  }
}
