import {
  arbitrateMinds,
  clamp,
  DEFAULT_TUNING,
  distance,
  formatActionLabel,
  normalize,
} from "./brain";
import type {
  ActiveMind,
  DecisionLogEntry,
  DecisionLogKind,
  Drives,
  EntityState,
  FeedbackPulse,
  MindAction,
  NodeType,
  SimulationConfig,
  SimulationState,
  TuningParams,
  Vec2,
  WorldNode,
} from "./types";

export const DEFAULT_SIMULATION_CONFIG: SimulationConfig = {
  worldWidth: 880,
  worldHeight: 560,
  maxLogEntries: 15,
  maxTrailLength: 90,
};

const NODE_DEFAULTS: Record<
  NodeType,
  { radius: number; influenceRadius: number; prefix: string }
> = {
  recharge: {
    radius: 26,
    influenceRadius: 72,
    prefix: "Recharge",
  },
  reward: {
    radius: 24,
    influenceRadius: 120,
    prefix: "Reward",
  },
  stress: {
    radius: 22,
    influenceRadius: 118,
    prefix: "Stress",
  },
};

export class AutonomousSimulation {
  private state: SimulationState;
  private config: SimulationConfig;
  private idCounter = 1;
  private nodeCounters: Record<NodeType, number> = {
    recharge: 0,
    reward: 0,
    stress: 0,
  };

  private lastLoggedMind: ActiveMind = "rational";
  private lastLoggedActualAction: MindAction = "wander";
  private lastLoggedRationalAction: MindAction = "wander";
  private lastLoggedTargetId: string | null = null;
  private lastLogTime = -10;
  private lastWithdrawalLogged = false;
  private lastWithdrawalLogTime = -20;
  private lastPulseTime = -10;
  private lastBoredomPulseTime = -10;
  private trailSampleAccum = 0;

  constructor(config: Partial<SimulationConfig> = {}) {
    this.config = { ...DEFAULT_SIMULATION_CONFIG, ...config };
    this.state = this.createInitialState({ ...DEFAULT_TUNING });
    this.seedDefaultScenario();
  }

  private nextId(prefix: string): string {
    this.idCounter += 1;
    return `${prefix}-${this.idCounter}`;
  }

  private createInitialState(tuning: TuningParams): SimulationState {
    const center: Vec2 = {
      x: this.config.worldWidth * 0.5,
      y: this.config.worldHeight * 0.5,
    };

    const drives: Drives = {
      energy: 68,
      stress: 26,
      dopamine: 46,
      tolerance: 12,
      willpower: 70,
      boredom: 18,
    };

    const wanderTarget = this.pickWanderTarget(center);
    const arbitration = arbitrateMinds(
      center,
      drives,
      [],
      wanderTarget,
      this.config.worldWidth,
      this.config.worldHeight,
      5,
      "rational",
      "wander",
      tuning
    );

    const entity: EntityState = {
      position: { ...center },
      velocity: { x: 0, y: 0 },
      heading: 0,
      radius: 13,
      drives,
      arbitration,
      wanderTarget,
      timeSinceLastReward: 5,
      comfortDwellTime: 0,
      rewardHitsCount: 0,
      overrideCount: 0,
      rationalCount: 0,
      trail: [],
    };

    return {
      time: 0,
      tick: 0,
      worldWidth: this.config.worldWidth,
      worldHeight: this.config.worldHeight,
      tuning: { ...tuning },
      entity,
      nodes: [],
      decisionLog: [],
      pulses: [],
    };
  }

  /**
   * Populates a balanced starting sandbox so the dual-mind conflict is immediately observable.
   */
  public seedDefaultScenario(): void {
    const w = this.config.worldWidth;
    const h = this.config.worldHeight;

    this.addNode("recharge", { x: w * 0.22, y: h * 0.52 });
    this.addNode("reward", { x: w * 0.78, y: h * 0.34 });
    this.addNode("stress", { x: w * 0.62, y: h * 0.72 });

    // Re-evaluate initial arbitration against the seeded world
    const e = this.state.entity;
    e.arbitration = arbitrateMinds(
      e.position,
      e.drives,
      this.state.nodes,
      e.wanderTarget,
      this.state.worldWidth,
      this.state.worldHeight,
      e.timeSinceLastReward,
      "rational",
      "wander",
      this.state.tuning
    );

    this.lastLoggedMind = e.arbitration.activeMind;
    this.lastLoggedActualAction = e.arbitration.chosen.action;
    this.lastLoggedRationalAction = e.arbitration.rational.action;
    this.lastLoggedTargetId = e.arbitration.chosen.targetNodeId;
    this.lastLogTime = 0;

    this.pushLog(
      e.arbitration.isOverride ? "override" : "rational",
      e.arbitration.isOverride
        ? `Impulse overrode Rational (${formatActionLabel(e.arbitration.rational.action)} -> ${formatActionLabel(e.arbitration.chosen.action)})`
        : `Simulation started — Rational mind chose ${formatActionLabel(e.arbitration.rational.action)}`
    );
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
    this.idCounter = 1;
    this.nodeCounters = { recharge: 0, reward: 0, stress: 0 };
    this.lastLoggedMind = "rational";
    this.lastLoggedActualAction = "wander";
    this.lastLoggedRationalAction = "wander";
    this.lastLoggedTargetId = null;
    this.lastLogTime = -10;
    this.lastWithdrawalLogged = false;
    this.lastWithdrawalLogTime = -20;
    this.lastPulseTime = -10;
    this.lastBoredomPulseTime = -10;
    this.trailSampleAccum = 0;

    this.state = this.createInitialState(preservedTuning);
    this.seedDefaultScenario();
  }

  public clearNodes(): void {
    this.state.nodes = [];
    this.nodeCounters = { recharge: 0, reward: 0, stress: 0 };
    this.pushLog("event", "Cleared all world nodes.");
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
      createdAt: this.state.time,
      label: `${spec.prefix} #${this.nodeCounters[type]}`,
    };

    this.state.nodes.push(node);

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

    this.state.entity.position.x = clamp(
      this.state.entity.position.x * scaleX,
      20,
      width - 20
    );
    this.state.entity.position.y = clamp(
      this.state.entity.position.y * scaleY,
      20,
      height - 20
    );
    this.state.entity.wanderTarget.x = clamp(
      this.state.entity.wanderTarget.x * scaleX,
      40,
      width - 40
    );
    this.state.entity.wanderTarget.y = clamp(
      this.state.entity.wanderTarget.y * scaleY,
      40,
      height - 40
    );

    for (const node of this.state.nodes) {
      node.position.x = clamp(node.position.x * scaleX, 32, width - 32);
      node.position.y = clamp(node.position.y * scaleY, 32, height - 32);
    }
  }

  public getState(): SimulationState {
    return this.state;
  }

  /**
   * Returns a shallow-cloned snapshot safe for UI rendering.
   */
  public getSnapshot(): SimulationState {
    const e = this.state.entity;
    return {
      time: this.state.time,
      tick: this.state.tick,
      worldWidth: this.state.worldWidth,
      worldHeight: this.state.worldHeight,
      tuning: { ...this.state.tuning },
      entity: {
        ...e,
        position: { ...e.position },
        velocity: { ...e.velocity },
        drives: { ...e.drives },
        arbitration: {
          ...e.arbitration,
          rational: { ...e.arbitration.rational },
          impulse: { ...e.arbitration.impulse },
          chosen: { ...e.arbitration.chosen },
        },
        wanderTarget: { ...e.wanderTarget },
        trail: e.trail.map((p) => ({ ...p })),
      },
      nodes: this.state.nodes.map((n) => ({
        ...n,
        position: { ...n.position },
      })),
      decisionLog: this.state.decisionLog.slice(),
      pulses: this.state.pulses.map((p) => ({ ...p })),
    };
  }

  /**
   * Advances the simulation by `dt` seconds (clamped for numerical stability).
   */
  public step(rawDt: number): void {
    const dt = clamp(rawDt, 0.001, 0.08);
    this.state.time += dt;
    this.state.tick += 1;

    const entity = this.state.entity;
    const drives = entity.drives;

    // 1. Update node cooldowns and recharge visuals
    for (const node of this.state.nodes) {
      if (node.cooldown > 0) {
        node.cooldown = Math.max(0, node.cooldown - dt);
      }
      if (node.intensity < 1) {
        node.intensity = clamp(node.intensity + dt * 0.28, 0, 1);
      }
    }

    // 2. Refresh wander target if close or periodically
    if (distance(entity.position, entity.wanderTarget) < 28) {
      entity.wanderTarget = this.pickWanderTarget(entity.position);
    }

    // 3. Run dual-mind arbitration
    const prevActiveMind = entity.arbitration.activeMind;
    const prevRationalAction = entity.arbitration.rational.action;
    const tuning = this.state.tuning;

    const arbitration = arbitrateMinds(
      entity.position,
      drives,
      this.state.nodes,
      entity.wanderTarget,
      this.state.worldWidth,
      this.state.worldHeight,
      entity.timeSinceLastReward,
      prevActiveMind,
      prevRationalAction,
      tuning
    );
    entity.arbitration = arbitration;

    // 4. Compute steering & movement based on chosen action
    this.updateMovement(dt);

    // 5. Update baseline physiological dynamics
    entity.timeSinceLastReward += dt;
    const speed = Math.hypot(entity.velocity.x, entity.velocity.y);
    const speedRatio = clamp(speed / 120, 0, 1.5);

    // Check whether the entity is dwelling in a comfort zone (Recharge Node) or idling passively
    let inComfortZone = false;
    for (const node of this.state.nodes) {
      if (
        node.type === "recharge" &&
        distance(entity.position, node.position) <= node.radius + entity.radius + 14
      ) {
        inComfortZone = true;
        break;
      }
    }

    const isResting = arbitration.chosen.action === "rest" || inComfortZone;
    const isSeekingComfort = arbitration.chosen.action === "seek_recharge";
    const isPassiveIdle =
      arbitration.chosen.action === "wander" || speed < 24;

    if (isResting) {
      entity.comfortDwellTime += dt;
      const dwellAccel = Math.min(entity.comfortDwellTime * 0.5, 6.0);
      const restedBoost = drives.energy > 60 ? (drives.energy - 60) * 0.2 : 0;
      const boredomGain =
        (5.5 + dwellAccel + restedBoost) * tuning.boredomSensitivity;
      drives.boredom = clamp(drives.boredom + boredomGain * dt, 0, 100);

      if (
        drives.boredom >= 68 &&
        drives.energy >= 65 &&
        this.state.time - this.lastBoredomPulseTime > 3.5
      ) {
        this.lastBoredomPulseTime = this.state.time;
        this.addPulse(
          "boredom",
          entity.position.x,
          entity.position.y - 20,
          "Restless +Boredom"
        );
      }
    } else if (isPassiveIdle || isSeekingComfort) {
      entity.comfortDwellTime += dt * (isSeekingComfort ? 0.5 : 0.75);
      const slowBonus = speed < 24 ? 2.4 : 0;
      const dwellAccel = Math.min(entity.comfortDwellTime * 0.3, 3.5);
      const baseRise = isSeekingComfort && drives.energy < 35 ? 1.4 : 3.6;
      const boredomGain =
        (baseRise + slowBonus + dwellAccel) * tuning.boredomSensitivity;
      drives.boredom = clamp(drives.boredom + boredomGain * dt, 0, 100);
    } else {
      entity.comfortDwellTime = Math.max(0, entity.comfortDwellTime - dt * 2.5);
      const stimulationRelief =
        arbitration.chosen.action === "avoid_stress" ? 6.0 : 1.8;
      drives.boredom = clamp(drives.boredom - stimulationRelief * dt, 0, 100);
    }

    // High boredom gradually drains willpower, pushing the entity toward stimulation
    if (drives.boredom > 45) {
      const boredomWillpowerDrain =
        ((drives.boredom - 45) / 55) * 4.4 * tuning.boredomSensitivity;
      drives.willpower = clamp(
        drives.willpower - boredomWillpowerDrain * dt,
        0,
        100
      );
    }

    // Energy expenditure: moving costs energy; chasing impulses burns extra adrenaline
    const baseEnergyDrain =
      arbitration.chosen.action === "rest"
        ? 0
        : 1.5 + speedRatio * 2.4 + (arbitration.isOverride ? 1.1 : 0);
    drives.energy = clamp(drives.energy - baseEnergyDrain * dt, 0, 100);

    // Dopamine naturally decays toward a tolerance-suppressed floor
    const naturalDopamineFloor = clamp(32 - drives.tolerance * 0.24, 6, 32);
    const dopamineDecayRate = drives.dopamine > naturalDopamineFloor ? 4.4 : 0.8;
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

    // Tolerance slowly recovers when abstaining from rewards
    const abstaining = entity.timeSinceLastReward > 3.2;
    if (abstaining && drives.tolerance > 0) {
      const naturalDetox = 1.4;
      drives.tolerance = clamp(drives.tolerance - naturalDetox * dt, 0, 100);
    }

    // Withdrawal stress from high tolerance + falling dopamine
    if (arbitration.withdrawalActive) {
      drives.stress = clamp(
        drives.stress + arbitration.withdrawalRate * dt,
        0,
        100
      );
      drives.willpower = clamp(drives.willpower - 1.3 * dt, 0, 100);

      if (
        !this.lastWithdrawalLogged &&
        this.state.time - this.lastWithdrawalLogTime >= 8
      ) {
        this.lastWithdrawalLogged = true;
        this.lastWithdrawalLogTime = this.state.time;
        this.addPulse(
          "withdrawal",
          entity.position.x,
          entity.position.y - 18,
          "Withdrawal +Stress"
        );
        this.pushLog(
          "event",
          `Withdrawal triggered (Tolerance ${Math.round(
            drives.tolerance
          )}%, Dopamine ${Math.round(drives.dopamine)}%) — stress climbing.`
        );
      }
    } else {
      // Gentle baseline stress settlement when safe
      drives.stress = clamp(drives.stress - 0.85 * dt, 0, 100);
      if (drives.tolerance < 14) {
        this.lastWithdrawalLogged = false;
      }
    }

    // Willpower: resisting an impulse costs executive effort; low energy drains willpower
    if (
      !arbitration.isOverride &&
      arbitration.impulse.score > 45 &&
      arbitration.impulse.action !== arbitration.rational.action
    ) {
      // Active self-control consumes willpower over time
      drives.willpower = clamp(drives.willpower - 2.6 * dt, 0, 100);
    } else if (arbitration.isOverride) {
      // Surrendering to impulse erodes executive reserve slightly
      drives.willpower = clamp(drives.willpower - 1.4 * dt, 0, 100);
    } else if (drives.energy > 55 && drives.stress < 40 && drives.boredom < 55) {
      drives.willpower = clamp(drives.willpower + 2.2 * dt, 0, 100);
    }

    // 6. Node interactions (Recharge, Reward, Stress Triggers)
    this.applyNodeInteractions(dt);

    // 7. Update trail & visual feedback pulses
    this.updateTrailAndPulses(dt);

    // 8. Record meaningful decision transitions in the live decision log
    this.maybeLogDecision();
  }

  private updateMovement(dt: number): void {
    const entity = this.state.entity;
    const { chosen, isOverride } = entity.arbitration;
    const drives = entity.drives;

    // Fatigue slows the agent down, though adrenaline during an impulse override pushes harder
    const fatigueFactor = 0.48 + 0.52 * (drives.energy / 100);
    const baseMaxSpeed = isOverride
      ? 128 * (0.72 + 0.28 * fatigueFactor)
      : chosen.action === "avoid_stress"
        ? 124 * fatigueFactor
        : chosen.action === "wander"
          ? 64 * fatigueFactor
          : 102 * fatigueFactor;

    let desiredVel: Vec2 = { x: 0, y: 0 };

    if (chosen.targetPosition) {
      const toTarget = {
        x: chosen.targetPosition.x - entity.position.x,
        y: chosen.targetPosition.y - entity.position.y,
      };
      const dist = Math.hypot(toTarget.x, toTarget.y);

      if (chosen.action === "rest" && dist < 14) {
        // Gently settle inside the recharge node
        desiredVel = { x: toTarget.x * 0.8, y: toTarget.y * 0.8 };
      } else if (chosen.action === "consume_reward" && dist < 12) {
        // Slight restless orbit/hover inside the reward node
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

    // Subtle repulsion from stress triggers unless desperately chasing a reward right through it
    const stressAvoidanceWeight = isOverride ? 0.25 : 1.0;
    for (const node of this.state.nodes) {
      if (node.type !== "stress") continue;
      const d = distance(entity.position, node.position);
      if (d < node.influenceRadius * 1.1 && d > 1) {
        const push = normalize({
          x: entity.position.x - node.position.x,
          y: entity.position.y - node.position.y,
        });
        const strength =
          (1 - d / (node.influenceRadius * 1.1)) * 95 * stressAvoidanceWeight;
        desiredVel.x += push.x * strength;
        desiredVel.y += push.y * strength;
      }
    }

    // Smooth steering acceleration
    const steerAlpha = clamp(dt * 5.2, 0, 1);
    entity.velocity.x += (desiredVel.x - entity.velocity.x) * steerAlpha;
    entity.velocity.y += (desiredVel.y - entity.velocity.y) * steerAlpha;

    entity.position.x += entity.velocity.x * dt;
    entity.position.y += entity.velocity.y * dt;

    // Keep inside world bounds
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

  private applyNodeInteractions(dt: number): void {
    const entity = this.state.entity;
    const drives = entity.drives;

    for (const node of this.state.nodes) {
      const d = distance(entity.position, node.position);

      if (node.type === "recharge") {
        if (d <= node.radius + entity.radius + 4) {
          // Restorative effects: energy, calm, willpower (blunted by boredom), and accelerated tolerance reset
          drives.energy = clamp(drives.energy + 16.5 * dt, 0, 100);
          drives.stress = clamp(drives.stress - 11.5 * dt, 0, 100);
          const boredomRecoveryFactor = clamp(1 - (drives.boredom - 35) / 55, 0.15, 1);
          drives.willpower = clamp(
            drives.willpower + 11.0 * boredomRecoveryFactor * dt,
            0,
            100
          );
          drives.tolerance = clamp(drives.tolerance - 4.8 * dt, 0, 100);
          // Mild healthy baseline dopamine stabilization (never causes tolerance)
          if (drives.dopamine < 44) {
            drives.dopamine = clamp(drives.dopamine + 4.0 * dt, 0, 44);
          }

          if (this.state.time - this.lastPulseTime > 2.2) {
            this.lastPulseTime = this.state.time;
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
          // Discrete High-Dopamine Reward hit with diminishing returns + tolerance buildup
          const efficiency = entity.arbitration.dopamineEfficiency;
          const baseSpike = 38;
          const actualDopamineGain = baseSpike * efficiency;

          drives.dopamine = clamp(drives.dopamine + actualDopamineGain, 0, 100);
          // Temporary numbing of stress, also diminishing with tolerance
          const stressRelief = 16 * (0.35 + 0.65 * efficiency);
          drives.stress = clamp(drives.stress - stressRelief, 0, 100);
          // Strong stimulation sharply relieves boredom
          drives.boredom = clamp(drives.boredom - 44, 0, 100);

          // Tolerance rises steeply with each hit; energy and willpower pay a cost
          const toleranceGain = 14.5 + (1 - efficiency) * 4;
          drives.tolerance = clamp(drives.tolerance + toleranceGain, 0, 100);
          drives.energy = clamp(drives.energy - 5.5, 0, 100);
          drives.willpower = clamp(drives.willpower - 7.0, 0, 100);

          entity.timeSinceLastReward = 0;
          entity.comfortDwellTime = 0;
          entity.rewardHitsCount += 1;

          node.cooldown = 2.0;
          node.intensity = 0.35;

          const effPct = Math.round(efficiency * 100);
          this.addPulse(
            "reward",
            node.position.x,
            node.position.y - node.radius,
            `+${Math.round(actualDopamineGain)} DA (${effPct}% eff)`
          );

          this.pushLog(
            entity.arbitration.isOverride ? "override" : "event",
            `Consumed ${node.label}: +${Math.round(
              actualDopamineGain
            )} dopamine (${effPct}% return), tolerance -> ${Math.round(
              drives.tolerance
            )}%.`
          );
        }
      } else if (node.type === "stress") {
        if (d <= node.influenceRadius) {
          const proximity = 1 - d / node.influenceRadius;
          const stressDelta = (12 + proximity * 24) * dt;
          const willpowerDrain = (5 + proximity * 12) * dt;

          drives.stress = clamp(drives.stress + stressDelta, 0, 100);
          drives.willpower = clamp(drives.willpower - willpowerDrain, 0, 100);
          drives.energy = clamp(drives.energy - 2.5 * proximity * dt, 0, 100);
          drives.boredom = clamp(drives.boredom - 12 * proximity * dt, 0, 100);

          if (proximity > 0.45 && this.state.time - this.lastPulseTime > 2.0) {
            this.lastPulseTime = this.state.time;
            this.addPulse(
              "stress",
              node.position.x,
              node.position.y - node.radius,
              "+Stress  -Willpower"
            );
          }
        }
      }
    }
  }

  private updateTrailAndPulses(dt: number): void {
    const entity = this.state.entity;

    this.trailSampleAccum += dt;
    if (this.trailSampleAccum >= 0.055) {
      this.trailSampleAccum = 0;
      entity.trail.push({
        x: entity.position.x,
        y: entity.position.y,
        activeMind: entity.arbitration.activeMind,
        age: 0,
      });
      if (entity.trail.length > this.config.maxTrailLength) {
        entity.trail.shift();
      }
    }

    for (const point of entity.trail) {
      point.age += dt;
    }

    for (let i = this.state.pulses.length - 1; i >= 0; i--) {
      const pulse = this.state.pulses[i];
      pulse.ttl -= dt;
      pulse.y -= 16 * dt;
      if (pulse.ttl <= 0) {
        this.state.pulses.splice(i, 1);
      }
    }
  }

  private maybeLogDecision(): void {
    const arb = this.state.entity.arbitration;
    const mindChanged = arb.activeMind !== this.lastLoggedMind;
    const actualActionChanged = arb.chosen.action !== this.lastLoggedActualAction;
    const rationalChanged = arb.rational.action !== this.lastLoggedRationalAction;
    const targetChanged = arb.chosen.targetNodeId !== this.lastLoggedTargetId;

    const elapsed = this.state.time - this.lastLogTime;
    const shouldLog =
      mindChanged ||
      (actualActionChanged && elapsed >= 0.65) ||
      (rationalChanged && arb.isOverride && elapsed >= 1.2) ||
      (targetChanged && elapsed >= 1.2);

    if (!shouldLog) return;

    if (mindChanged) {
      if (arb.isOverride) {
        this.state.entity.overrideCount += 1;
        this.addPulse(
          "override",
          this.state.entity.position.x,
          this.state.entity.position.y - 22,
          "IMPULSE OVERRIDE"
        );
      } else {
        this.state.entity.rationalCount += 1;
      }
    }

    const kind: DecisionLogKind = arb.isOverride ? "override" : "rational";
    const summary = arb.isOverride
      ? `Impulse overrode Rational (${formatActionLabel(
          arb.rational.action
        )} -> ${formatActionLabel(arb.chosen.action)})`
      : mindChanged
        ? `Rational regained control -> ${formatActionLabel(arb.chosen.action)}`
        : `Rational chose ${formatActionLabel(arb.chosen.action)}`;

    this.pushLog(kind, summary);

    this.lastLoggedMind = arb.activeMind;
    this.lastLoggedActualAction = arb.chosen.action;
    this.lastLoggedRationalAction = arb.rational.action;
    this.lastLoggedTargetId = arb.chosen.targetNodeId;
    this.lastLogTime = this.state.time;
  }

  private pushLog(kind: DecisionLogKind, summary: string): void {
    const entity = this.state.entity;
    const arb = entity.arbitration;

    const entry: DecisionLogEntry = {
      id: this.nextId("log"),
      timestamp: this.state.time,
      kind,
      rationalAction: arb.rational.action,
      rationalReason: arb.rational.reason,
      actualAction: arb.chosen.action,
      actualReason: arb.chosen.reason,
      override: arb.isOverride,
      summary,
      drivesSnapshot: { ...entity.drives },
    };

    this.state.decisionLog.unshift(entry);
    if (this.state.decisionLog.length > this.config.maxLogEntries) {
      this.state.decisionLog.length = this.config.maxLogEntries;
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
      ttl: 1.55,
      maxTtl: 1.55,
    });
  }

  private pickWanderTarget(from: Vec2): Vec2 {
    const margin = 70;
    const w = this.config.worldWidth;
    const h = this.config.worldHeight;
    const rechargeNodes = this.state?.nodes
      ? this.state.nodes.filter((n) => n.type === "recharge")
      : [];

    // Spread around the arena, avoiding camping right back on top of Recharge Nodes
    let bestCandidate: Vec2 = { x: w * 0.5, y: h * 0.5 };
    let bestScore = -Infinity;

    for (let attempt = 0; attempt < 8; attempt++) {
      const candidate: Vec2 = {
        x: margin + Math.random() * Math.max(10, w - margin * 2),
        y: margin + Math.random() * Math.max(10, h - margin * 2),
      };
      const distFromSelf = distance(from, candidate);
      let minRechargeDist = 260;
      for (const r of rechargeNodes) {
        minRechargeDist = Math.min(minRechargeDist, distance(candidate, r.position));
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
