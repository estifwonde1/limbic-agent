import { HEURISTIC_TEMPLATES, MAX_LEARNED_HEURISTICS } from "./learning";
import {
  MAX_SYNAPSE_WEIGHT,
  MIN_SYNAPSE_WEIGHT,
  NEURON_SPECS,
} from "./neural";
import type { NeuralSynapse, NeuronId, SynapseTag } from "./neural/types";
import type {
  CoreBeliefBiasKind,
  CoreSelfBelief,
  Entity,
  HeuristicPattern,
  LearnedHeuristic,
  NeuroplasticityHistory,
  PassionDomain,
  SkillSet,
  UpbringingArchetype,
} from "./types";

export const PERSISTENCE_STORAGE_KEY = "autonomous-mind-sandbox:memory:v1";
export const PERSISTENCE_SCHEMA_VERSION = 1;
export const PERSISTENCE_DEBOUNCE_MS = 3000;

export interface PersistedNeuralSnapshot {
  synapses: NeuralSynapse[];
  neuralHealth: number;
  prunedCount: number;
  sproutedCount: number;
  traumaDampened: number;
  lastStructuralEvent: string | null;
}

export interface PersistedEntityMemory {
  name: string;
  upbringing: UpbringingArchetype;
  learnedHeuristics: LearnedHeuristic[];
  coreBeliefs: CoreSelfBelief[];
  skills: SkillSet;
  affinities: SkillSet;
  corePassion: PassionDomain | null;
  dominantPassion: PassionDomain | null;
  selfAwareness: number;
  stressSensitivity: number;
  allostaticLoad?: number;
  plasticity: NeuroplasticityHistory;
  neuralSnapshot?: PersistedNeuralSnapshot;
}

export interface PersistedMindMemory {
  version: number;
  savedAt: number;
  entities: PersistedEntityMemory[];
}

const VALID_UPBRINGINGS = new Set<UpbringingArchetype>([
  "secure",
  "chaotic",
  "avoidant",
  "strict",
]);

const VALID_DOMAINS = new Set<PassionDomain>(["art", "science", "rhythm"]);

const VALID_BELIEF_KINDS = new Set<CoreBeliefBiasKind>([
  "flow_domain",
  "calm_fragility",
  "exhaustion_loss",
  "trap_skepticism",
  "social_safety",
  "social_guard",
  "shortcut_hollow",
  "resilient_calm",
]);

const VALID_HEURISTIC_PATTERNS = new Set<HeuristicPattern>(
  Object.keys(HEURISTIC_TEMPLATES) as HeuristicPattern[]
);

const VALID_NEURON_IDS = new Set<NeuronId>(NEURON_SPECS.map((n) => n.id));
const VALID_SYNAPSE_TAGS = new Set<SynapseTag>(["baseline", "trauma", "sprouted"]);

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function isStorageAvailable(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return typeof window.localStorage !== "undefined";
  } catch {
    return false;
  }
}

export function extractPersistedEntityMemory(
  entity: Entity
): PersistedEntityMemory {
  return {
    name: entity.name,
    upbringing: entity.upbringing,
    learnedHeuristics: entity.learnedHeuristics.map((h) => ({
      id: h.id,
      pattern: h.pattern,
      lesson: h.lesson,
      confidence: clamp(h.confidence, 0, 1),
      reinforcedCount: Math.max(1, Math.round(h.reinforcedCount)),
      updatedAt: h.updatedAt,
    })),
    coreBeliefs: entity.coreBeliefs.map((b) => ({
      id: b.id,
      statement: b.statement,
      biasKind: b.biasKind,
      strength: clamp(b.strength, 0, 1),
      valence: clamp(b.valence, -1, 1),
      domain: b.domain ?? null,
      updatedAt: b.updatedAt,
    })),
    skills: {
      art: clamp(entity.skills.art, 0, 100),
      science: clamp(entity.skills.science, 0, 100),
      rhythm: clamp(entity.skills.rhythm, 0, 100),
    },
    affinities: {
      art: clamp(entity.affinities.art, 0.7, 1.5),
      science: clamp(entity.affinities.science, 0.7, 1.5),
      rhythm: clamp(entity.affinities.rhythm, 0.7, 1.5),
    },
    corePassion: entity.corePassion,
    dominantPassion: entity.dominantPassion,
    selfAwareness: clamp(entity.selfAwareness, 8, 100),
    stressSensitivity: clamp(entity.stressSensitivity, 0.45, 2.0),
    allostaticLoad: clamp(entity.allostaticLoad, 0, 100),
    plasticity: { ...entity.plasticity },
    neuralSnapshot: {
      synapses: entity.neuralNetwork.synapses.map((s) => ({
        id: s.id,
        from: s.from,
        to: s.to,
        weight: clamp(s.weight, MIN_SYNAPSE_WEIGHT, MAX_SYNAPSE_WEIGHT),
        plasticity: clamp(s.plasticity, 0.05, 1),
        age: Math.max(0, s.age),
        fireCount: Math.max(0, Math.round(s.fireCount)),
        tag: s.tag,
      })),
      neuralHealth: clamp(entity.neuralNetwork.neuralHealth, 10, 100),
      prunedCount: Math.max(0, Math.round(entity.neuralNetwork.prunedCount)),
      sproutedCount: Math.max(0, Math.round(entity.neuralNetwork.sproutedCount)),
      traumaDampened: Math.max(0, Math.round(entity.neuralNetwork.traumaDampened)),
      lastStructuralEvent: entity.neuralNetwork.lastStructuralEvent,
    },
  };
}

export function serializeMindMemory(entities: Entity[]): PersistedMindMemory {
  return {
    version: PERSISTENCE_SCHEMA_VERSION,
    savedAt: Date.now(),
    entities: entities.map(extractPersistedEntityMemory),
  };
}

function sanitizeSkillSet(
  raw: unknown,
  min: number,
  max: number,
  fallback: number
): SkillSet {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<
    string,
    unknown
  >;
  return {
    art: clamp(typeof obj.art === "number" ? obj.art : fallback, min, max),
    science: clamp(
      typeof obj.science === "number" ? obj.science : fallback,
      min,
      max
    ),
    rhythm: clamp(
      typeof obj.rhythm === "number" ? obj.rhythm : fallback,
      min,
      max
    ),
  };
}

function sanitizeHeuristics(raw: unknown): LearnedHeuristic[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<HeuristicPattern>();
  const out: LearnedHeuristic[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const pattern = obj.pattern as HeuristicPattern;
    if (!VALID_HEURISTIC_PATTERNS.has(pattern) || seen.has(pattern)) continue;
    seen.add(pattern);
    const tpl = HEURISTIC_TEMPLATES[pattern];
    out.push({
      id: typeof obj.id === "string" && obj.id ? obj.id : tpl.id,
      pattern,
      lesson:
        typeof obj.lesson === "string" && obj.lesson ? obj.lesson : tpl.lesson,
      confidence: clamp(
        typeof obj.confidence === "number" ? obj.confidence : 0.3,
        0.1,
        0.98
      ),
      reinforcedCount: Math.max(
        1,
        Math.round(
          typeof obj.reinforcedCount === "number" ? obj.reinforcedCount : 1
        )
      ),
      updatedAt: typeof obj.updatedAt === "number" ? obj.updatedAt : 0,
    });
  }
  out.sort(
    (a, b) => b.confidence - a.confidence || b.reinforcedCount - a.reinforcedCount
  );
  return out.slice(0, MAX_LEARNED_HEURISTICS);
}

function sanitizeCoreBeliefs(raw: unknown): CoreSelfBelief[] {
  if (!Array.isArray(raw)) return [];
  const out: CoreSelfBelief[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const biasKind = obj.biasKind as CoreBeliefBiasKind;
    if (
      typeof obj.id !== "string" ||
      typeof obj.statement !== "string" ||
      !VALID_BELIEF_KINDS.has(biasKind)
    ) {
      continue;
    }
    const domain =
      typeof obj.domain === "string" &&
      VALID_DOMAINS.has(obj.domain as PassionDomain)
        ? (obj.domain as PassionDomain)
        : null;
    out.push({
      id: obj.id,
      statement: obj.statement,
      biasKind,
      strength: clamp(
        typeof obj.strength === "number" ? obj.strength : 0.3,
        0.14,
        1
      ),
      valence: clamp(typeof obj.valence === "number" ? obj.valence : 0, -1, 1),
      domain,
      updatedAt: typeof obj.updatedAt === "number" ? obj.updatedAt : 0,
    });
  }
  return out.slice(0, 3);
}

function sanitizePlasticity(
  raw: unknown,
  fallbackAwareness: number,
  fallbackSensitivity: number
): NeuroplasticityHistory {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<
    string,
    unknown
  >;
  const num = (key: string, fallback: number, min: number, max: number) =>
    clamp(typeof obj[key] === "number" ? (obj[key] as number) : fallback, min, max);

  const initialSelfAwareness = num(
    "initialSelfAwareness",
    fallbackAwareness,
    10,
    95
  );
  const initialStressSensitivity = num(
    "initialStressSensitivity",
    fallbackSensitivity,
    0.5,
    1.85
  );
  const baselineSelfAwareness = num(
    "baselineSelfAwareness",
    fallbackAwareness,
    10,
    96
  );

  return {
    flowSeconds: num("flowSeconds", 0, 0, 1e7),
    burnoutSeconds: num("burnoutSeconds", 0, 0, 1e7),
    crashCount: Math.round(num("crashCount", 0, 0, 1e6)),
    exhaustedOverrides: Math.round(num("exhaustedOverrides", 0, 0, 1e6)),
    shatteredCalmCount: Math.round(num("shatteredCalmCount", 0, 0, 1e6)),
    resistedCount: Math.round(num("resistedCount", 0, 0, 1e6)),
    baselineSelfAwareness,
    initialSelfAwareness,
    initialStressSensitivity,
    awarenessDrift: num(
      "awarenessDrift",
      baselineSelfAwareness - initialSelfAwareness,
      -50,
      50
    ),
    sensitivityDrift: num("sensitivityDrift", 0, -1, 1),
  };
}

function sanitizeNeuralSnapshot(raw: unknown): PersistedNeuralSnapshot | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.synapses) || obj.synapses.length === 0) return undefined;

  const synapses: NeuralSynapse[] = [];
  const seenPairs = new Set<string>();
  let seq = 1;
  for (const item of obj.synapses) {
    if (!item || typeof item !== "object") continue;
    const s = item as Record<string, unknown>;
    const from = s.from as NeuronId;
    const to = s.to as NeuronId;
    if (!VALID_NEURON_IDS.has(from) || !VALID_NEURON_IDS.has(to)) continue;
    const pairKey = `${from}->${to}`;
    if (seenPairs.has(pairKey)) continue;
    seenPairs.add(pairKey);

    const tag =
      typeof s.tag === "string" && VALID_SYNAPSE_TAGS.has(s.tag as SynapseTag)
        ? (s.tag as SynapseTag)
        : "baseline";
    synapses.push({
      id: typeof s.id === "string" && s.id ? s.id : `syn-${seq++}`,
      from,
      to,
      weight: clamp(
        typeof s.weight === "number" ? s.weight : 0.25,
        MIN_SYNAPSE_WEIGHT,
        MAX_SYNAPSE_WEIGHT
      ),
      plasticity: clamp(typeof s.plasticity === "number" ? s.plasticity : 0.7, 0.05, 1),
      age: clamp(typeof s.age === "number" ? s.age : 10, 0, 1e7),
      fireCount: Math.max(0, Math.round(typeof s.fireCount === "number" ? s.fireCount : 0)),
      tag,
    });
  }

  if (synapses.length === 0) return undefined;

  return {
    synapses: synapses.slice(0, 72),
    neuralHealth: clamp(typeof obj.neuralHealth === "number" ? obj.neuralHealth : 75, 10, 100),
    prunedCount: Math.max(0, Math.round(typeof obj.prunedCount === "number" ? obj.prunedCount : 0)),
    sproutedCount: Math.max(0, Math.round(typeof obj.sproutedCount === "number" ? obj.sproutedCount : 0)),
    traumaDampened: Math.max(0, Math.round(typeof obj.traumaDampened === "number" ? obj.traumaDampened : 0)),
    lastStructuralEvent:
      typeof obj.lastStructuralEvent === "string" ? obj.lastStructuralEvent : null,
  };
}

function sanitizeEntityMemory(raw: unknown): PersistedEntityMemory | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const upbringing = obj.upbringing as UpbringingArchetype;
  if (!VALID_UPBRINGINGS.has(upbringing)) return null;

  const selfAwareness = clamp(
    typeof obj.selfAwareness === "number" ? obj.selfAwareness : 40,
    8,
    100
  );
  const stressSensitivity = clamp(
    typeof obj.stressSensitivity === "number" ? obj.stressSensitivity : 1,
    0.45,
    2.0
  );

  const corePassion =
    typeof obj.corePassion === "string" &&
    VALID_DOMAINS.has(obj.corePassion as PassionDomain)
      ? (obj.corePassion as PassionDomain)
      : null;
  const dominantPassion =
    typeof obj.dominantPassion === "string" &&
    VALID_DOMAINS.has(obj.dominantPassion as PassionDomain)
      ? (obj.dominantPassion as PassionDomain)
      : null;

  return {
    name:
      typeof obj.name === "string" && obj.name.trim() ? obj.name.trim() : "E1",
    upbringing,
    learnedHeuristics: sanitizeHeuristics(obj.learnedHeuristics),
    coreBeliefs: sanitizeCoreBeliefs(obj.coreBeliefs),
    skills: sanitizeSkillSet(obj.skills, 0, 100, 0),
    affinities: sanitizeSkillSet(obj.affinities, 0.7, 1.5, 1.0),
    corePassion,
    dominantPassion,
    selfAwareness,
    stressSensitivity,
    allostaticLoad: clamp(
      typeof obj.allostaticLoad === "number" ? obj.allostaticLoad : 0,
      0,
      100
    ),
    plasticity: sanitizePlasticity(
      obj.plasticity,
      selfAwareness,
      stressSensitivity
    ),
    neuralSnapshot: sanitizeNeuralSnapshot(obj.neuralSnapshot),
  };
}

/**
 * Loads validated cross-session entity memory from `localStorage`, or null if unavailable/empty.
 */
export function loadPersistedMindMemory(
  storageKey = PERSISTENCE_STORAGE_KEY
): PersistedMindMemory | null {
  if (!isStorageAvailable()) return null;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.entities)) {
      return null;
    }
    const entities: PersistedEntityMemory[] = [];
    for (const item of parsed.entities) {
      const sanitized = sanitizeEntityMemory(item);
      if (sanitized) entities.push(sanitized);
    }
    if (entities.length === 0) return null;
    return {
      version:
        typeof parsed.version === "number"
          ? parsed.version
          : PERSISTENCE_SCHEMA_VERSION,
      savedAt: typeof parsed.savedAt === "number" ? parsed.savedAt : Date.now(),
      entities,
    };
  } catch {
    return null;
  }
}

/**
 * Saves cross-session entity memory immediately to `localStorage`.
 */
export function savePersistedMindMemory(
  entities: Entity[],
  storageKey = PERSISTENCE_STORAGE_KEY
): PersistedMindMemory | null {
  if (!isStorageAvailable() || entities.length === 0) return null;
  try {
    const payload = serializeMindMemory(entities);
    window.localStorage.setItem(storageKey, JSON.stringify(payload));
    return payload;
  } catch {
    return null;
  }
}

/**
 * Wipes all cross-session persisted entity memory from `localStorage`.
 */
export function clearPersistedMindMemory(
  storageKey = PERSISTENCE_STORAGE_KEY
): void {
  if (!isStorageAvailable()) return;
  try {
    window.localStorage.removeItem(storageKey);
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export interface DebouncedPersistenceController {
  /** Schedules a debounced/throttled save using the latest entities getter */
  schedule: (getEntities: () => Entity[]) => void;
  /** Immediately flushes any pending save */
  flush: (getEntities?: () => Entity[]) => PersistedMindMemory | null;
  /** Cancels any pending timer without writing (used before Wipe Memory) */
  cancel: () => void;
}

/**
 * Creates a debounced localStorage persistence controller that writes at most once every
 * `debounceMs` (default 3 seconds) while guaranteeing no lost writes on flush.
 */
export function createDebouncedPersistenceSaver(
  debounceMs = PERSISTENCE_DEBOUNCE_MS,
  storageKey = PERSISTENCE_STORAGE_KEY
): DebouncedPersistenceController {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let latestGetter: (() => Entity[]) | null = null;

  const cancel = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    latestGetter = null;
  };

  const flush = (
    overrideGetter?: () => Entity[]
  ): PersistedMindMemory | null => {
    const getter = overrideGetter ?? latestGetter;
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    latestGetter = null;
    if (!getter) return null;
    return savePersistedMindMemory(getter(), storageKey);
  };

  const schedule = (getEntities: () => Entity[]) => {
    latestGetter = getEntities;
    if (timer !== null) return;
    timer = setTimeout(() => {
      timer = null;
      const getter = latestGetter;
      latestGetter = null;
      if (getter) {
        savePersistedMindMemory(getter(), storageKey);
      }
    }, debounceMs);
  };

  return { schedule, flush, cancel };
}
