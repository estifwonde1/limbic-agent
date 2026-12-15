import type {
  CoreBeliefBiasKind,
  CoreSelfBelief,
  Drives,
  NeuroplasticityHistory,
  PassionDomain,
  RelationshipMemory,
  SkillSet,
  UpbringingArchetype,
} from "./types";

export const MAX_CORE_BELIEFS = 3;
const MIN_BELIEF_STRENGTH = 0.14;

const DOMAIN_LABELS: Record<PassionDomain, string> = {
  art: "Art",
  science: "Science",
  rhythm: "Rhythm",
};

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export interface BeliefTemplate {
  id: string;
  statement: string;
  biasKind: CoreBeliefBiasKind;
  valence: number;
  domain?: PassionDomain | null;
  opposes?: CoreBeliefBiasKind[];
}

export function getFlowDomainBeliefTemplate(
  domain: PassionDomain
): BeliefTemplate {
  const label = DOMAIN_LABELS[domain];
  return {
    id: `belief-flow-${domain}`,
    statement: `Effort in ${label} quiets the noise`,
    biasKind: "flow_domain",
    valence: 1,
    domain,
    opposes: ["calm_fragility"],
  };
}

export const CORE_BELIEF_TEMPLATES: Record<
  Exclude<CoreBeliefBiasKind, "flow_domain">,
  BeliefTemplate
> = {
  calm_fragility: {
    id: "belief-calm-fragility",
    statement: "Calm never lasts",
    biasKind: "calm_fragility",
    valence: -1,
    opposes: ["resilient_calm"],
  },
  exhaustion_loss: {
    id: "belief-exhaustion-loss",
    statement: "I lose control when exhausted",
    biasKind: "exhaustion_loss",
    valence: -1,
    opposes: ["resilient_calm"],
  },
  trap_skepticism: {
    id: "belief-trap-skepticism",
    statement: "Familiar comfort hides a sting",
    biasKind: "trap_skepticism",
    valence: -1,
  },
  social_safety: {
    id: "belief-social-safety",
    statement: "Others can steady my storm",
    biasKind: "social_safety",
    valence: 1,
    opposes: ["social_guard"],
  },
  social_guard: {
    id: "belief-social-guard",
    statement: "Getting close costs me peace",
    biasKind: "social_guard",
    valence: -1,
    opposes: ["social_safety"],
  },
  shortcut_hollow: {
    id: "belief-shortcut-hollow",
    statement: "Cheap thrills leave me emptier",
    biasKind: "shortcut_hollow",
    valence: -1,
  },
  resilient_calm: {
    id: "belief-resilient-calm",
    statement: "I can ride out discomfort",
    biasKind: "resilient_calm",
    valence: 1,
    opposes: ["calm_fragility", "exhaustion_loss"],
  },
};

export function createInitialPlasticityHistory(
  initialSelfAwareness: number,
  initialStressSensitivity: number
): NeuroplasticityHistory {
  return {
    flowSeconds: 0,
    burnoutSeconds: 0,
    crashCount: 0,
    exhaustedOverrides: 0,
    shatteredCalmCount: 0,
    resistedCount: 0,
    baselineSelfAwareness: initialSelfAwareness,
    initialSelfAwareness,
    initialStressSensitivity,
    awarenessDrift: 0,
    sensitivityDrift: 0,
  };
}

/**
 * Seeds a gentle formative Core Self-Belief matching the entity's upbringing.
 * Lived Flow, crashes, trust, or burnout will strengthen, challenge, or replace it.
 */
export function createInitialCoreBeliefs(
  upbringing: UpbringingArchetype,
  timestamp = 0
): CoreSelfBelief[] {
  const seedMap: Record<
    UpbringingArchetype,
    { key: Exclude<CoreBeliefBiasKind, "flow_domain">; strength: number }
  > = {
    secure: { key: "resilient_calm", strength: 0.38 },
    chaotic: { key: "calm_fragility", strength: 0.42 },
    avoidant: { key: "social_guard", strength: 0.4 },
    strict: { key: "exhaustion_loss", strength: 0.36 },
  };
  const seed = seedMap[upbringing];
  const tpl = CORE_BELIEF_TEMPLATES[seed.key];
  return [
    {
      id: tpl.id,
      statement: tpl.statement,
      biasKind: tpl.biasKind,
      strength: seed.strength,
      valence: tpl.valence,
      domain: null,
      updatedAt: timestamp,
    },
  ];
}

/**
 * Purely reinforces or forms a Core Self-Belief, gently eroding contradictory beliefs,
 * and caps the active set to at most `MAX_CORE_BELIEFS` (3) strongest beliefs.
 */
export function reinforceCoreBelief(
  beliefs: CoreSelfBelief[],
  template: BeliefTemplate,
  delta: number,
  timestamp: number
): { beliefs: CoreSelfBelief[]; newlyFormed: CoreSelfBelief | null } {
  if (delta <= 0) {
    return { beliefs, newlyFormed: null };
  }

  let next = beliefs.map((b) => ({ ...b }));
  let newlyFormed: CoreSelfBelief | null = null;

  // Gently erode contradictory beliefs when strong counter-evidence arrives
  if (template.opposes && template.opposes.length > 0) {
    for (const b of next) {
      if (template.opposes.includes(b.biasKind)) {
        b.strength = Math.max(0, b.strength - delta * 0.42);
      }
    }
    next = next.filter((b) => b.strength >= MIN_BELIEF_STRENGTH);
  }

  const existing = next.find((b) => b.id === template.id);
  if (existing) {
    existing.strength = clamp(existing.strength + delta, 0, 1);
    existing.updatedAt = timestamp;
  } else {
    const initialStrength = clamp(0.2 + delta, 0.2, 0.95);
    const created: CoreSelfBelief = {
      id: template.id,
      statement: template.statement,
      biasKind: template.biasKind,
      strength: initialStrength,
      valence: template.valence,
      domain: template.domain ?? null,
      updatedAt: timestamp,
    };
    next.push(created);
    newlyFormed = created;
  }

  next.sort((a, b) => b.strength - a.strength || b.updatedAt - a.updatedAt);

  if (next.length > MAX_CORE_BELIEFS) {
    const kept = next.slice(0, MAX_CORE_BELIEFS);
    if (newlyFormed && !kept.some((b) => b.id === newlyFormed!.id)) {
      newlyFormed = null;
    }
    next = kept;
  }

  return { beliefs: next, newlyFormed };
}

export interface NeuroplasticityStepInput {
  plasticity: NeuroplasticityHistory;
  coreBeliefs: CoreSelfBelief[];
  selfAwareness: number;
  stressSensitivity: number;
  drives: Drives;
  skills: SkillSet;
  inFlowState: boolean;
  flowDomain: PassionDomain | null;
  isOverride: boolean;
  resistingTemptation: boolean;
  relationships: Record<string, RelationshipMemory>;
  dt: number;
  timestamp: number;
}

export interface NeuroplasticityStepResult {
  plasticity: NeuroplasticityHistory;
  coreBeliefs: CoreSelfBelief[];
  selfAwareness: number;
  stressSensitivity: number;
  newlyFormedBelief: CoreSelfBelief | null;
}

/**
 * Neuroplasticity & Evolving Beliefs Step:
 * - Slowly drifts baseline `selfAwareness` and `stressSensitivity` based on Flow vs. Burnout history.
 * - Continuously reinforces/updates up to 3 active Core Self-Beliefs from sustained experiences.
 */
export function stepNeuroplasticityAndBeliefs(
  input: NeuroplasticityStepInput
): NeuroplasticityStepResult {
  const {
    drives,
    inFlowState,
    flowDomain,
    isOverride,
    resistingTemptation,
    relationships,
    dt,
    timestamp,
  } = input;

  const plasticity: NeuroplasticityHistory = { ...input.plasticity };
  let coreBeliefs = input.coreBeliefs;
  let selfAwareness = input.selfAwareness;
  let stressSensitivity = input.stressSensitivity;
  let newlyFormedBelief: CoreSelfBelief | null = null;

  const isBurnout =
    drives.stress >= 64 ||
    drives.energy <= 24 ||
    (drives.tolerance >= 46 && drives.energy < 40);

  const minSens = clamp(plasticity.initialStressSensitivity * 0.65, 0.52, 1.4);
  const maxSens = clamp(plasticity.initialStressSensitivity * 1.42, 0.9, 1.85);
  const minAware = clamp(plasticity.initialSelfAwareness - 18, 12, 80);
  const maxAware = clamp(plasticity.initialSelfAwareness + 36, 40, 96);

  if (inFlowState && flowDomain) {
    plasticity.flowSeconds += dt;

    // Sustained Flow builds neuroplastic resilience: lower stress sensitivity, higher baseline clarity
    stressSensitivity = clamp(stressSensitivity - 0.0085 * dt, minSens, maxSens);
    plasticity.baselineSelfAwareness = clamp(
      plasticity.baselineSelfAwareness + 0.34 * dt,
      minAware,
      maxAware
    );

    const flowRes = reinforceCoreBelief(
      coreBeliefs,
      getFlowDomainBeliefTemplate(flowDomain),
      0.026 * dt,
      timestamp
    );
    coreBeliefs = flowRes.beliefs;
    if (flowRes.newlyFormed) newlyFormedBelief = flowRes.newlyFormed;

    if (plasticity.flowSeconds >= 10) {
      const calmRes = reinforceCoreBelief(
        coreBeliefs,
        CORE_BELIEF_TEMPLATES.resilient_calm,
        0.009 * dt,
        timestamp
      );
      coreBeliefs = calmRes.beliefs;
      if (calmRes.newlyFormed && !newlyFormedBelief) {
        newlyFormedBelief = calmRes.newlyFormed;
      }
    }
  } else if (isBurnout) {
    plasticity.burnoutSeconds += dt;

    // Chronic burnout sensitizes the stress response and fogs baseline clarity
    stressSensitivity = clamp(stressSensitivity + 0.011 * dt, minSens, maxSens);
    plasticity.baselineSelfAwareness = clamp(
      plasticity.baselineSelfAwareness - 0.16 * dt,
      minAware,
      maxAware
    );

    if (plasticity.burnoutSeconds >= 5) {
      const fragRes = reinforceCoreBelief(
        coreBeliefs,
        CORE_BELIEF_TEMPLATES.calm_fragility,
        0.016 * dt,
        timestamp
      );
      coreBeliefs = fragRes.beliefs;
      if (fragRes.newlyFormed) newlyFormedBelief = fragRes.newlyFormed;
    }

    if (drives.energy <= 34 && isOverride) {
      const exhRes = reinforceCoreBelief(
        coreBeliefs,
        CORE_BELIEF_TEMPLATES.exhaustion_loss,
        0.032 * dt,
        timestamp
      );
      coreBeliefs = exhRes.beliefs;
      if (exhRes.newlyFormed && !newlyFormedBelief) {
        newlyFormedBelief = exhRes.newlyFormed;
      }
    }
  } else if (resistingTemptation) {
    // Conscious executive restraint nudges baseline self-awareness slightly upward
    plasticity.baselineSelfAwareness = clamp(
      plasticity.baselineSelfAwareness + 0.12 * dt,
      minAware,
      maxAware
    );
  }

  // Gentle homeostatic pull of live selfAwareness toward the neuroplastically drifted baseline
  const baselinePull = (plasticity.baselineSelfAwareness - selfAwareness) * 0.055 * dt;
  selfAwareness = clamp(selfAwareness + baselinePull, 8, 100);

  // Relational history can slowly crystallize social safety vs. social guard beliefs
  let maxComfort = 0;
  let maxPeerStress = 0;
  for (const rel of Object.values(relationships)) {
    if (rel.trust >= 0.35 && rel.comfortGiven > maxComfort) {
      maxComfort = rel.comfortGiven;
    }
    if (rel.trust <= -0.3 && rel.stressCaused > maxPeerStress) {
      maxPeerStress = rel.stressCaused;
    }
  }
  if (maxComfort >= 14) {
    const res = reinforceCoreBelief(
      coreBeliefs,
      CORE_BELIEF_TEMPLATES.social_safety,
      0.014 * dt,
      timestamp
    );
    coreBeliefs = res.beliefs;
    if (res.newlyFormed && !newlyFormedBelief) newlyFormedBelief = res.newlyFormed;
  }
  if (maxPeerStress >= 14) {
    const res = reinforceCoreBelief(
      coreBeliefs,
      CORE_BELIEF_TEMPLATES.social_guard,
      0.014 * dt,
      timestamp
    );
    coreBeliefs = res.beliefs;
    if (res.newlyFormed && !newlyFormedBelief) newlyFormedBelief = res.newlyFormed;
  }

  // Very slow natural decay of unreinforced beliefs so new life phases can emerge
  const decayed: CoreSelfBelief[] = [];
  for (const b of coreBeliefs) {
    const age = Math.max(0, timestamp - b.updatedAt);
    const nextStrength =
      age > 24 ? b.strength - 0.0022 * dt : b.strength;
    if (nextStrength >= MIN_BELIEF_STRENGTH) {
      decayed.push({ ...b, strength: nextStrength });
    }
  }
  decayed.sort((a, b) => b.strength - a.strength || b.updatedAt - a.updatedAt);
  coreBeliefs = decayed.slice(0, MAX_CORE_BELIEFS);

  plasticity.awarenessDrift =
    plasticity.baselineSelfAwareness - plasticity.initialSelfAwareness;
  plasticity.sensitivityDrift =
    stressSensitivity - plasticity.initialStressSensitivity;

  return {
    plasticity,
    coreBeliefs,
    selfAwareness,
    stressSensitivity,
    newlyFormedBelief,
  };
}

export type BeliefEventKind =
  | "crash"
  | "masked_trap_flagged"
  | "exhausted_override"
  | "regret_spike"
  | "flow_milestone"
  | "core_passion";

/**
 * Applies a discrete life event to the entity's Core Self-Beliefs and plasticity counters.
 */
export function recordBeliefEvent(params: {
  plasticity: NeuroplasticityHistory;
  coreBeliefs: CoreSelfBelief[];
  event: BeliefEventKind;
  domain?: PassionDomain | null;
  energy?: number;
  timestamp: number;
}): {
  plasticity: NeuroplasticityHistory;
  coreBeliefs: CoreSelfBelief[];
  newlyFormedBelief: CoreSelfBelief | null;
} {
  const plasticity: NeuroplasticityHistory = { ...params.plasticity };
  let coreBeliefs = params.coreBeliefs;
  let newlyFormedBelief: CoreSelfBelief | null = null;

  const apply = (tpl: BeliefTemplate, delta: number) => {
    const res = reinforceCoreBelief(coreBeliefs, tpl, delta, params.timestamp);
    coreBeliefs = res.beliefs;
    if (res.newlyFormed && !newlyFormedBelief) {
      newlyFormedBelief = res.newlyFormed;
    }
  };

  switch (params.event) {
    case "crash":
      plasticity.crashCount += 1;
      plasticity.shatteredCalmCount += 1;
      apply(CORE_BELIEF_TEMPLATES.calm_fragility, 0.14);
      if ((params.energy ?? 100) < 38) {
        apply(CORE_BELIEF_TEMPLATES.exhaustion_loss, 0.16);
      }
      break;

    case "masked_trap_flagged":
      plasticity.crashCount += 1;
      apply(CORE_BELIEF_TEMPLATES.trap_skepticism, 0.24);
      apply(CORE_BELIEF_TEMPLATES.calm_fragility, 0.1);
      break;

    case "exhausted_override":
      plasticity.exhaustedOverrides += 1;
      apply(CORE_BELIEF_TEMPLATES.exhaustion_loss, 0.18);
      break;

    case "regret_spike":
      apply(CORE_BELIEF_TEMPLATES.shortcut_hollow, 0.2);
      if ((params.energy ?? 100) < 42) {
        apply(CORE_BELIEF_TEMPLATES.exhaustion_loss, 0.14);
      }
      break;

    case "flow_milestone":
      if (params.domain) {
        apply(getFlowDomainBeliefTemplate(params.domain), 0.18);
      }
      apply(CORE_BELIEF_TEMPLATES.resilient_calm, 0.1);
      break;

    case "core_passion":
      if (params.domain) {
        apply(getFlowDomainBeliefTemplate(params.domain), 0.3);
      }
      apply(CORE_BELIEF_TEMPLATES.resilient_calm, 0.14);
      break;
  }

  return { plasticity, coreBeliefs, newlyFormedBelief };
}

export interface BeliefModifiers {
  /** Subtle offset added to baseline crashRisk [-0.08..+0.14] */
  crashRiskBias: number;
  /** Additional crashRisk sensitivity on cheap dopamine rewards [0..0.12] */
  rewardRiskBias: number;
  /** Additional crashRisk sensitivity on chaotic/familiar nodes [0..0.14] */
  chaoticRiskBias: number;
  /** Per-domain calm & pull bonus from 'Effort in X quiets the noise' [0..1] */
  domainAffinityBonus: Record<PassionDomain, number>;
  /** Subtle emotion appraisal offsets */
  anxiousBias: number;
  happyBias: number;
  tornBias: number;
  sadBias: number;
  inFlowBias: number;
  /** Social trust approach bias [-1..1] */
  socialTrustBias: number;
}

/**
 * Computes subtle foresight & emotional appraisal biases from the entity's active Core Self-Beliefs.
 */
export function computeBeliefModifiers(
  beliefs: CoreSelfBelief[],
  drives: Drives
): BeliefModifiers {
  const mods: BeliefModifiers = {
    crashRiskBias: 0,
    rewardRiskBias: 0,
    chaoticRiskBias: 0,
    domainAffinityBonus: { art: 0, science: 0, rhythm: 0 },
    anxiousBias: 0,
    happyBias: 0,
    tornBias: 0,
    sadBias: 0,
    inFlowBias: 0,
    socialTrustBias: 0,
  };

  for (const b of beliefs) {
    const s = clamp(b.strength, 0, 1);
    switch (b.biasKind) {
      case "flow_domain":
        if (b.domain) {
          mods.domainAffinityBonus[b.domain] = clamp(
            mods.domainAffinityBonus[b.domain] + s * 0.85,
            0,
            1
          );
        }
        mods.inFlowBias += s * 8;
        mods.happyBias += s * 5;
        mods.anxiousBias -= s * 4;
        break;

      case "calm_fragility":
        mods.crashRiskBias += s * 0.06;
        mods.anxiousBias += s * 9;
        mods.happyBias -= s * 6;
        break;

      case "exhaustion_loss":
        if (drives.energy < 46) {
          const fatigueWeight = clamp((46 - drives.energy) / 30, 0.3, 1);
          mods.crashRiskBias += s * 0.1 * fatigueWeight;
          mods.tornBias += s * 7 * fatigueWeight;
          mods.anxiousBias += s * 6 * fatigueWeight;
        } else {
          mods.crashRiskBias += s * 0.02;
        }
        break;

      case "trap_skepticism":
        mods.chaoticRiskBias += s * 0.12;
        mods.anxiousBias += s * 4;
        break;

      case "social_safety":
        mods.socialTrustBias += s * 0.8;
        mods.happyBias += s * 5;
        break;

      case "social_guard":
        mods.socialTrustBias -= s * 0.8;
        mods.anxiousBias += s * 5;
        break;

      case "shortcut_hollow":
        mods.rewardRiskBias += s * 0.1;
        mods.sadBias += s * 4;
        break;

      case "resilient_calm":
        mods.crashRiskBias -= s * 0.05;
        mods.happyBias += s * 6;
        mods.anxiousBias -= s * 6;
        break;
    }
  }

  mods.crashRiskBias = clamp(mods.crashRiskBias, -0.08, 0.15);
  mods.socialTrustBias = clamp(mods.socialTrustBias, -1, 1);
  return mods;
}

export function getTopCoreBelief(
  beliefs: CoreSelfBelief[]
): CoreSelfBelief | null {
  if (beliefs.length === 0) return null;
  let best = beliefs[0];
  for (let i = 1; i < beliefs.length; i++) {
    if (beliefs[i].strength > best.strength) {
      best = beliefs[i];
    }
  }
  return best;
}
