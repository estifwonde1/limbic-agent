"use client";

import React, { useState } from "react";
import { getTopCoreBelief } from "@/engine/beliefs";
import {
  DEFENSE_LABELS,
  DOMAIN_SPECS,
  formatActionLabel,
  HIGH_CRASH_RISK_THRESHOLD,
  HIGH_SURPRISE_THRESHOLD,
  LIFE_STAGE_LABELS,
  PASSION_DOMAINS,
  SKILL_CORE_PASSION_THRESHOLD,
  SKILL_FLOW_THRESHOLD,
  SKILL_FRUSTRATION_THRESHOLD,
  UPBRINGING_ORDER,
  UPBRINGING_PROFILES,
} from "@/engine/brain";
import { EMOTION_LABELS } from "@/engine/emotion";
import { METACOGNITIVE_AWARENESS_THRESHOLD } from "@/engine/learning";
import {
  FAMILIARITY_RECOGNITION_THRESHOLD,
  FAMILIARITY_SECTOR_COLS,
  FAMILIARITY_SECTOR_ROWS,
  formatMemoryTriggerLabel,
} from "@/engine/memory";
import { summarizePeerTrust } from "@/engine/relationships";
import type {
  DefenseMechanismType,
  LifeStage,
  PassionDomain,
  PrimaryEmotion,
  SimulationState,
  TuningParams,
  UpbringingArchetype,
} from "@/engine/types";

interface MindInspectorProps {
  state: SimulationState;
  memoryRestored?: boolean;
  onSelectEntity: (entityId: string) => void;
  onRemoveEntity: (entityId: string) => void;
  onUpbringingChange: (entityId: string, upbringing: UpbringingArchetype) => void;
  onTuningChange: (partial: Partial<TuningParams>) => void;
  onResetTuning: () => void;
  onWipeMemory: () => void;
}

type InspectorTab = "decision" | "tune" | "guide";

const UPBRINGING_ACCENTS: Record<
  UpbringingArchetype,
  { badge: string; activeCard: string; dot: string }
> = {
  secure: {
    badge: "border-emerald-500/45 bg-emerald-500/10 text-emerald-300",
    activeCard: "border-emerald-500/60 bg-emerald-500/15 text-emerald-200",
    dot: "bg-emerald-400",
  },
  chaotic: {
    badge: "border-amber-500/45 bg-amber-500/10 text-amber-300",
    activeCard: "border-amber-500/60 bg-amber-500/15 text-amber-200",
    dot: "bg-amber-400",
  },
  avoidant: {
    badge: "border-sky-500/45 bg-sky-500/10 text-sky-300",
    activeCard: "border-sky-500/60 bg-sky-500/15 text-sky-200",
    dot: "bg-sky-400",
  },
  strict: {
    badge: "border-rose-500/45 bg-rose-500/10 text-rose-300",
    activeCard: "border-rose-500/60 bg-rose-500/15 text-rose-200",
    dot: "bg-rose-400",
  },
};

const DOMAIN_ACCENTS: Record<
  PassionDomain,
  { bar: string; text: string; badge: string }
> = {
  art: {
    bar: "bg-orange-400",
    text: "text-orange-300",
    badge: "border-orange-500/50 bg-orange-500/15 text-orange-200",
  },
  science: {
    bar: "bg-sky-400",
    text: "text-sky-300",
    badge: "border-sky-500/50 bg-sky-500/15 text-sky-200",
  },
  rhythm: {
    bar: "bg-violet-400",
    text: "text-violet-300",
    badge: "border-violet-500/50 bg-violet-500/15 text-violet-200",
  },
};

const EMOTION_ACCENTS: Record<PrimaryEmotion, string> = {
  happy: "border-emerald-500/45 bg-emerald-500/12 text-emerald-200",
  in_flow: "border-teal-400/55 bg-teal-500/15 text-teal-200",
  torn: "border-fuchsia-500/50 bg-fuchsia-500/12 text-fuchsia-200",
  anxious: "border-rose-500/50 bg-rose-500/12 text-rose-200",
  confused: "border-amber-500/50 bg-amber-500/12 text-amber-200",
  sad: "border-sky-500/45 bg-sky-500/12 text-sky-200",
  numb: "border-zinc-600/60 bg-zinc-800/70 text-zinc-300",
};

const DEFENSE_ACCENTS: Record<DefenseMechanismType, string> = {
  none: "border-zinc-800 bg-zinc-950/70 text-zinc-500",
  denial: "border-fuchsia-500/50 bg-fuchsia-500/12 text-fuchsia-200",
  hyperfixation: "border-cyan-500/50 bg-cyan-500/12 text-cyan-200",
  withdrawal: "border-sky-500/50 bg-sky-500/12 text-sky-200",
  rebellion: "border-amber-500/55 bg-amber-500/15 text-amber-200",
};

const LIFE_STAGE_ACCENTS: Record<LifeStage, string> = {
  awakening: "border-amber-400/55 bg-amber-500/14 text-amber-200",
  orienting: "border-cyan-400/55 bg-cyan-500/14 text-cyan-200",
  tentative: "border-violet-400/55 bg-violet-500/14 text-violet-200",
  autonomous: "border-emerald-400/45 bg-emerald-500/12 text-emerald-200",
};

interface MiniMeterProps {
  label: string;
  value: number;
  barClass: string;
  tag?: string;
  tagClass?: string;
}

function MiniMeter({
  label,
  value,
  barClass,
  tag,
  tagClass = "text-zinc-500",
}: MiniMeterProps) {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div className="space-y-0.5">
      <div className="flex items-baseline justify-between gap-1 text-[10.5px]">
        <span className="truncate font-medium text-zinc-300">{label}</span>
        <div className="flex shrink-0 items-baseline gap-1 font-mono">
          {tag && <span className={`text-[8.5px] ${tagClass}`}>{tag}</span>}
          <span className="w-7 text-right tabular-nums text-zinc-200">
            {pct}%
          </span>
        </div>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800/90">
        <div
          className={`h-full rounded-full transition-all duration-150 ${barClass}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

interface TuningSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  accentClass: string;
  description: string;
  onChange: (value: number) => void;
}

function TuningSlider({
  label,
  value,
  min,
  max,
  step,
  accentClass,
  description,
  onChange,
}: TuningSliderProps) {
  return (
    <div className="rounded-lg border border-zinc-800/80 bg-zinc-950/60 px-2.5 py-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-medium text-zinc-200">{label}</span>
        <span className="font-mono text-[11px] tabular-nums text-zinc-300">
          {value.toFixed(2)}x
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className={`mt-1.5 h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-zinc-800 ${accentClass}`}
      />
      <p className="mt-1 text-[10px] leading-snug text-zinc-500">
        {description}
      </p>
    </div>
  );
}

function formatSimTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = (seconds % 60).toFixed(1).padStart(4, "0");
  return `${String(mins).padStart(2, "0")}:${secs}`;
}

export function MindInspector({
  state,
  memoryRestored = false,
  onSelectEntity,
  onRemoveEntity,
  onUpbringingChange,
  onTuningChange,
  onResetTuning,
  onWipeMemory,
}: MindInspectorProps) {
  const [activeTab, setActiveTab] = useState<InspectorTab>("decision");

  const { entities, selectedEntityId, time, tuning } = state;
  const entity =
    entities.find((e) => e.id === selectedEntityId) ?? entities[0];

  if (!entity) {
    return null;
  }

  const {
    drives,
    arbitration,
    upbringing,
    lifeStage,
    isTentativePaused,
    familiarityMap,
    averageFamiliarity,
    agencyLevel,
    skills,
    corePassion,
    inFlowState,
    flowDomain,
    frustrated,
    regret,
    selfAwareness,
    emotionalInertia,
    cognitiveState,
    emotion,
    expectedOutcome,
    predictionError,
    surpriseValence,
    surpriseSummary,
    allostaticLoad,
    allostaticBurnout,
    consolidating,
    consolidationProgress,
    lastConsolidationSummary,
    defenseMechanism,
    activeThought,
    coreBeliefs,
    learnedHeuristics,
    vicariousObservations,
    plasticity,
    neuralTelemetry,
    relationships,
    hesitation,
    emotionalMemory,
    activeRationalization,
    scheduledRegretSpikes,
    nodeMemory,
    delayedEffects,
    socialState,
    decisionLog,
  } = entity;

  const {
    rational,
    impulse,
    isOverride,
    effectiveWillpower,
    withdrawalActive,
    withdrawalRate,
    dopamineEfficiency,
    cravingLevel,
    cueTemptationActive,
    cueMultiplier,
    allurePullActive,
    patternTensionActive,
    impulseForesight,
    impulseCrashRisk,
    scoreGap,
    dissonanceActive,
    somaticSample,
    somaticUnease,
    somaticWarmth,
    moodPerceptionBias,
    allostaticWillpowerCap = 100,
    autopilotInterrupted = false,
  } = arbitration;

  const negativeHotspotsCount = emotionalMemory.filter((h) => h.valence < 0).length;
  const positiveHotspotsCount = emotionalMemory.filter((h) => h.valence > 0).length;
  const topBelief = getTopCoreBelief(coreBeliefs);
  const peerTrustSummary = summarizePeerTrust(relationships);
  const familiarityPct = Math.round(averageFamiliarity * 100);
  const recognizedNodesCount = state.nodes.filter(
    (n) => (familiarityMap.nodes[n.id] ?? 0) >= FAMILIARITY_RECOGNITION_THRESHOLD
  ).length;
  const exploredSectorsCount = Object.values(familiarityMap.sectors).filter(
    (v) => v >= 0.08
  ).length;
  const totalSectorsCount = FAMILIARITY_SECTOR_COLS * FAMILIARITY_SECTOR_ROWS;

  const upbringingSpec = UPBRINGING_PROFILES[upbringing];
  const upbringingAccent = UPBRINGING_ACCENTS[upbringing];

  const memoryEntries = Object.values(nodeMemory).sort(
    (a, b) =>
      Number(b.flaggedAsTrap) - Number(a.flaggedAsTrap) ||
      b.painfulContacts - a.painfulContacts ||
      b.lastContactAt - a.lastContactAt
  );
  const knownTrapsCount = memoryEntries.filter((m) => m.flaggedAsTrap).length;

  const energyBarClass =
    drives.energy < 35
      ? "bg-rose-400"
      : drives.energy < 60
        ? "bg-amber-400"
        : "bg-emerald-400";

  const visibleLogs = decisionLog.slice(0, 20);

  return (
    <aside className="flex h-full min-h-0 flex-col gap-2 overflow-hidden">
      {/* Compact Active Entity & Mind Header */}
      <section className="shrink-0 rounded-xl border border-zinc-800/90 bg-zinc-900/60 px-3 py-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${
                hesitation.active
                  ? "bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.9)]"
                  : consolidating
                    ? "bg-indigo-400 shadow-[0_0_8px_rgba(129,140,248,0.9)]"
                    : inFlowState
                      ? "bg-teal-400 shadow-[0_0_8px_rgba(45,212,191,0.9)]"
                      : isOverride
                        ? patternTensionActive
                          ? "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.9)]"
                          : "bg-fuchsia-400 shadow-[0_0_8px_rgba(232,121,249,0.85)]"
                        : "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]"
              }`}
            />
            <span
              className={`truncate font-mono text-[11px] font-semibold tracking-wider ${
                hesitation.active
                  ? "text-sky-300"
                  : consolidating
                    ? "text-indigo-300"
                    : inFlowState
                      ? "text-teal-300"
                      : isOverride
                        ? patternTensionActive
                          ? "text-amber-300"
                          : "text-fuchsia-300"
                        : "text-emerald-300"
              }`}
            >
              {entity.name} ·{" "}
              {lifeStage === "awakening"
                ? "AWAKENING · SELF-SENSING"
                : lifeStage === "orienting"
                  ? "ORIENTING · SCANNING"
                  : lifeStage === "tentative" && isTentativePaused
                    ? "TENTATIVE · PAUSING"
                    : hesitation.active
                      ? `HESITATING (±${Math.round(scoreGap)})`
                      : consolidating
                        ? `CONSOLIDATING (${Math.round(consolidationProgress * 100)}%)`
                        : inFlowState && flowDomain
                          ? `FLOW (${DOMAIN_SPECS[flowDomain].shortLabel.toUpperCase()})`
                          : isOverride
                            ? patternTensionActive
                              ? "UPBRINGING OVERRIDE"
                              : dissonanceActive
                                ? "COGNITIVE DISSONANCE"
                                : "IMPULSE OVERRIDE"
                            : allostaticBurnout
                              ? "ALLOSTATIC BURNOUT"
                              : frustrated
                                ? "FRUSTRATED PRACTICE"
                                : patternTensionActive
                                  ? "RATIONAL RESISTING"
                                  : "RATIONAL CONTROL"}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {entities.length > 1 && (
              <div className="flex items-center gap-0.5 rounded-md border border-zinc-800 bg-zinc-950/70 p-0.5">
                {entities.map((ent) => {
                  const active = ent.id === entity.id;
                  return (
                    <button
                      key={ent.id}
                      type="button"
                      onClick={() => onSelectEntity(ent.id)}
                      title={`Inspect ${ent.name} (${UPBRINGING_PROFILES[ent.upbringing].label})`}
                      className={`flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[9.5px] transition-colors ${
                        active
                          ? "bg-zinc-800 text-zinc-100"
                          : "text-zinc-500 hover:text-zinc-300"
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          UPBRINGING_ACCENTS[ent.upbringing].dot
                        }`}
                      />
                      {ent.name}
                    </button>
                  );
                })}
              </div>
            )}
            <span className="font-mono text-[10px] tabular-nums text-zinc-500">
              {formatSimTime(time)}
            </span>
          </div>
        </div>

        <div className="mt-1.5 flex flex-wrap items-center gap-1 font-mono text-[9.5px] text-zinc-400">
          <button
            type="button"
            onClick={() => setActiveTab("tune")}
            title="Click to change Formative Upbringing in Tune tab"
            className={`rounded border px-1.5 py-0.5 transition-opacity hover:opacity-90 ${upbringingAccent.badge}`}
          >
            {upbringingSpec.label}
          </button>

          <span
            title={`Developmental Stage: ${LIFE_STAGE_LABELS[lifeStage]} (Agency ${Math.round(
              agencyLevel * 100
            )}%)${
              lifeStage === "awakening"
                ? " — Stationary internal self-sensing (interoception)"
                : lifeStage === "orienting"
                  ? " — Stationary gaze rotation scanning distant unknown stimuli"
                  : lifeStage === "tentative"
                    ? " — Slow 0.35x exploration with frequent cautious pauses"
                    : " — Agency scaling smoothly with earned environmental familiarity"
            }`}
            className={`rounded border px-1.5 py-0.5 font-semibold ${LIFE_STAGE_ACCENTS[lifeStage]}`}
          >
            {LIFE_STAGE_LABELS[lifeStage]}
          </span>

          <span
            title={`Average Environmental Familiarity: ${familiarityPct}%\nRecognized nodes: ${recognizedNodesCount}/${state.nodes.length} · Explored sectors: ${exploredSectorsCount}/${totalSectorsCount}\nUnfamiliar nodes are perceived purely as unknown stimuli until observed or experienced.`}
            className={`rounded border px-1.5 py-0.5 tabular-nums ${
              familiarityPct >= 50
                ? "border-teal-500/45 bg-teal-500/10 text-teal-200"
                : familiarityPct >= 20
                  ? "border-sky-500/40 bg-sky-500/10 text-sky-200"
                  : "border-zinc-700/80 bg-zinc-950/70 text-zinc-300"
            }`}
          >
            Familiarity: <strong>{familiarityPct}%</strong>
          </span>

          {corePassion && (
            <span
              className={`rounded border px-1.5 py-0.5 font-semibold ${DOMAIN_ACCENTS[corePassion].badge}`}
            >
              ★ {DOMAIN_SPECS[corePassion].label} Passion
            </span>
          )}

          {inFlowState && flowDomain && (
            <span className="rounded border border-teal-500/45 bg-teal-500/15 px-1.5 py-0.5 text-teal-200">
              FLOW · Clean DA
            </span>
          )}

          {consolidating && (
            <span
              title={
                lastConsolidationSummary
                  ? `Rest Consolidation / Dreaming (${Math.round(
                      consolidationProgress * 100
                    )}%) · Last: ${lastConsolidationSummary}`
                  : `Rest Consolidation / Dreaming — clearing allostatic load, pruning faint traces & crystallizing vivid memories`
              }
              className="rounded border border-indigo-400/50 bg-indigo-500/15 px-1.5 py-0.5 text-indigo-200"
            >
              DREAM · {Math.round(consolidationProgress * 100)}%
            </span>
          )}

          {allostaticBurnout && (
            <span
              title={`Allostatic overload (${Math.round(
                allostaticLoad
              )}%) — max willpower capped at ${allostaticWillpowerCap}% & forced 'numb' burnout until rest consolidation clears load`}
              className="rounded border border-zinc-500/60 bg-zinc-700/40 px-1.5 py-0.5 text-zinc-200"
            >
              NUMB BURNOUT · CAP {allostaticWillpowerCap}%
            </span>
          )}

          {predictionError >= HIGH_SURPRISE_THRESHOLD && (
            <span
              title={
                surpriseSummary ??
                `Predictive coding error ${Math.round(predictionError)}%`
              }
              className={`rounded border px-1.5 py-0.5 ${
                surpriseValence > 0.2
                  ? "border-teal-400/50 bg-teal-500/15 text-teal-200"
                  : "border-amber-400/55 bg-amber-500/15 text-amber-200"
              }`}
            >
              SURPRISE {Math.round(predictionError)}%
              {autopilotInterrupted ? " · INT" : ""}
            </span>
          )}

          {socialState.label && (
            <span
              className={`rounded border px-1.5 py-0.5 ${
                socialState.activeReaction === "soothed" ||
                socialState.activeReaction === "co_regulating"
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                  : socialState.activeReaction === "crowded"
                    ? "border-sky-500/45 bg-sky-500/12 text-sky-300"
                    : "border-amber-500/45 bg-amber-500/12 text-amber-300"
              }`}
            >
              {socialState.label}
            </span>
          )}

          <span className="rounded border border-zinc-800 bg-zinc-950/70 px-1.5 py-0.5">
            OVR:{" "}
            <strong className="text-fuchsia-300">{entity.overrideCount}</strong>
          </span>

          {knownTrapsCount > 0 && (
            <span className="rounded border border-zinc-800 bg-zinc-950/70 px-1.5 py-0.5">
              Traps: <strong className="text-rose-300">{knownTrapsCount}</strong>
            </span>
          )}

          {learnedHeuristics.length > 0 && (
            <span
              title={`Learned Rules (${learnedHeuristics.length}):\n${learnedHeuristics
                .map(
                  (h) =>
                    `• ${h.lesson} (${Math.round(h.confidence * 100)}%, ×${
                      h.reinforcedCount
                    })`
                )
                .join("\n")}`}
              className="rounded border border-indigo-500/45 bg-indigo-500/12 px-1.5 py-0.5 text-indigo-200"
            >
              RULES: <strong>{learnedHeuristics.length}</strong>
            </span>
          )}

          <span
            title={`Self-Rewiring Neural Network (28 neurons · ${neuralTelemetry.synapseCount} synapses)\nHealth: ${neuralTelemetry.neuralHealth}% · Status: ${neuralTelemetry.regenerationStatus}\nSprouted: +${neuralTelemetry.sproutedCount} · Pruned: -${neuralTelemetry.prunedCount} · Neurogenesis: ${neuralTelemetry.neurogenesisRate}%\nModulators: DA ${Math.round(
              neuralTelemetry.modulators.dopamine * 100
            )}% · Cort ${Math.round(
              neuralTelemetry.modulators.cortisol * 100
            )}% · 5-HT ${Math.round(neuralTelemetry.modulators.serotonin * 100)}%${
              neuralTelemetry.dominantPathway
                ? `\nDominant: ${neuralTelemetry.dominantPathway.label} (w ${neuralTelemetry.dominantPathway.weight.toFixed(
                    2
                  )})`
                : ""
            }`}
            className={`rounded border px-1.5 py-0.5 ${
              neuralTelemetry.regenerationStatus === "consolidating" ||
              neuralTelemetry.regenerationStatus === "flow_genesis"
                ? "border-emerald-400/50 bg-emerald-500/12 text-emerald-200"
                : neuralTelemetry.regenerationStatus === "stressed"
                  ? "border-amber-500/45 bg-amber-500/12 text-amber-200"
                  : "border-zinc-700/80 bg-zinc-950/70 text-zinc-300"
            }`}
          >
            NN: <strong>{neuralTelemetry.neuralHealth}%</strong> ·{" "}
            {neuralTelemetry.synapseCount}s
          </span>

          {vicariousObservations.length > 0 && (
            <span
              title={`Social Observations (${vicariousObservations.length}):\n${vicariousObservations
                .map((o) =>
                  o.kind === "peer_flow" && o.domain
                    ? `• Saw ${o.peerName} in ${DOMAIN_SPECS[o.domain].label} Flow (${Math.round(
                        o.strength * 100
                      )}%)`
                    : `• Saw ${o.peerName} crash (${o.sourceLabel ?? "hazard"})`
                )
                .join("\n")}`}
              className="rounded border border-cyan-500/40 bg-cyan-500/10 px-1.5 py-0.5 text-cyan-200"
            >
              OBS: <strong>{vicariousObservations.length}</strong>
            </span>
          )}

          {delayedEffects.length > 0 && (
            <span className="rounded border border-rose-500/45 bg-rose-500/15 px-1.5 py-0.5 text-rose-300">
              DELAYED ({delayedEffects[0].remainingTime.toFixed(1)}s)
            </span>
          )}

          {cueTemptationActive && (
            <span className="rounded border border-fuchsia-500/40 bg-fuchsia-500/10 px-1.5 py-0.5 text-fuchsia-300">
              CUE ×{cueMultiplier.toFixed(1)}
            </span>
          )}

          {withdrawalActive && (
            <span className="rounded border border-rose-500/40 bg-rose-500/10 px-1.5 py-0.5 text-rose-300">
              W/D +{withdrawalRate.toFixed(1)}/s
            </span>
          )}

          {somaticUnease > 0.24 && (
            <span className="rounded border border-rose-500/40 bg-rose-500/10 px-1.5 py-0.5 text-rose-300">
              UNEASE {Math.round(somaticUnease * 100)}%
            </span>
          )}

          {somaticWarmth > 0.24 && (
            <span className="rounded border border-teal-500/40 bg-teal-500/10 px-1.5 py-0.5 text-teal-300">
              ANCHOR {Math.round(somaticWarmth * 100)}%
            </span>
          )}

          {scheduledRegretSpikes.length > 0 && (
            <span
              title={`Delayed regret armed after high-risk override (crashRisk ${scheduledRegretSpikes[0].crashRisk.toFixed(
                2
              )}) — fires when energy or dopamine drops`}
              className="rounded border border-rose-400/50 bg-rose-500/15 px-1.5 py-0.5 text-rose-200"
            >
              REGRET ARMED ({scheduledRegretSpikes[0].crashRisk.toFixed(2)})
            </span>
          )}

          <span
            title={`Active Defense Mechanism: ${DEFENSE_LABELS[defenseMechanism.active]}${
              defenseMechanism.active !== "none"
                ? ` (${Math.round(defenseMechanism.intensity * 100)}%)`
                : ""
            } — ${defenseMechanism.reason}`}
            className={`rounded border px-1.5 py-0.5 uppercase ${
              DEFENSE_ACCENTS[defenseMechanism.active]
            }`}
          >
            DEF: {DEFENSE_LABELS[defenseMechanism.active]}
          </span>
        </div>

        {/* Derived Emotion, Active Thought, Top Core Belief & Peer Trust Strip */}
        <div className="mt-1.5 space-y-1 border-t border-zinc-800/75 pt-1.5">
          <div className="flex items-center gap-1.5">
            <span
              title={`Primary emotion: ${emotion.primary} (${emotion.intensity}/100)${
                emotion.secondary ? ` · secondary: ${emotion.secondary}` : ""
              }`}
              className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider ${
                EMOTION_ACCENTS[emotion.primary]
              }`}
            >
              {EMOTION_LABELS[emotion.primary]} · {emotion.intensity}%
            </span>
            {emotion.secondary && (
              <span className="shrink-0 rounded border border-zinc-800 bg-zinc-950/70 px-1 py-0.5 font-mono text-[8.5px] uppercase text-zinc-400">
                +{EMOTION_LABELS[emotion.secondary]}
              </span>
            )}
            {moodPerceptionBias && (
              <span
                title={`Mood-Congruent Perception Filter (${EMOTION_LABELS[moodPerceptionBias.emotion]}): Domain friction ×${moodPerceptionBias.domainFrictionScale.toFixed(
                  2
                )}, risk ${
                  moodPerceptionBias.domainRiskBias >= 0 ? "+" : ""
                }${moodPerceptionBias.domainRiskBias.toFixed(
                  2
                )}, comfort pull ×${moodPerceptionBias.comfortPullScale.toFixed(2)}`}
                className="shrink-0 rounded border border-zinc-700/70 bg-zinc-950/80 px-1 py-0.5 font-mono text-[8px] text-zinc-300"
              >
                Lens: {moodPerceptionBias.label}
              </span>
            )}
            <span className="min-w-0 truncate text-[10px] text-zinc-300">
              {emotion.reason}
            </span>
          </div>
          <div className="flex items-baseline gap-1.5 text-[9.5px] leading-snug text-zinc-400">
            <span className="shrink-0 font-mono text-[8.5px] font-semibold uppercase tracking-wider text-zinc-500">
              {cognitiveState === "hesitating"
                ? "Deliberating"
                : cognitiveState === "consolidating"
                  ? "Dreaming"
                  : cognitiveState === "self_deception"
                    ? "Self-Deception"
                    : "Thought"}
              :
            </span>
            <span
              className={`truncate ${
                cognitiveState === "self_deception"
                  ? "italic text-fuchsia-200"
                  : cognitiveState === "consolidating"
                    ? "text-indigo-200"
                    : cognitiveState === "hesitating"
                      ? "text-sky-200"
                      : "text-zinc-300"
              }`}
              title={activeThought}
            >
              {activeThought}
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t border-zinc-800/60 pt-1 text-[9.5px]">
            <div
              className="flex min-w-0 flex-1 items-center gap-1.5"
              title={
                coreBeliefs.length > 0
                  ? `Active Core Self-Beliefs (${coreBeliefs.length}/3):\n${coreBeliefs
                      .map((b) => `• "${b.statement}" (${Math.round(b.strength * 100)}%)`)
                      .join("\n")}\nNeuroplasticity: Stress Sens ×${entity.stressSensitivity.toFixed(
                      2
                    )} (${plasticity.sensitivityDrift >= 0 ? "+" : ""}${plasticity.sensitivityDrift.toFixed(
                      2
                    )}), Flow ${plasticity.flowSeconds.toFixed(0)}s / Burnout ${plasticity.burnoutSeconds.toFixed(
                      0
                    )}s`
                  : "No active core beliefs yet"
              }
            >
              <span className="shrink-0 font-mono text-[8.5px] font-semibold uppercase tracking-wider text-zinc-500">
                Belief:
              </span>
              {topBelief ? (
                <span
                  className={`truncate italic ${
                    topBelief.valence > 0 ? "text-teal-200/90" : "text-amber-200/90"
                  }`}
                >
                  &ldquo;{topBelief.statement}&rdquo;
                </span>
              ) : (
                <span className="text-zinc-500">Forming...</span>
              )}
              {topBelief && (
                <span className="shrink-0 font-mono text-[8.5px] tabular-nums text-zinc-500">
                  {Math.round(topBelief.strength * 100)}%
                  {coreBeliefs.length > 1 ? ` (+${coreBeliefs.length - 1})` : ""}
                </span>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1 font-mono text-[8.5px]">
              <span className="uppercase tracking-wider text-zinc-500">
                Trust:
              </span>
              {peerTrustSummary.entries.length === 0 ? (
                <span className="text-zinc-600">none</span>
              ) : (
                peerTrustSummary.entries.slice(0, 3).map((rel) => (
                  <span
                    key={rel.peerId}
                    title={`${rel.peerName ?? rel.peerId} · Trust ${
                      rel.trust >= 0 ? "+" : ""
                    }${rel.trust.toFixed(2)} · Fam ${Math.round(
                      rel.familiarity * 100
                    )}% · Comfort ${rel.comfortGiven.toFixed(
                      1
                    )} · Stress ${rel.stressCaused.toFixed(1)}`}
                    className={`rounded border px-1 py-0.2 tabular-nums ${
                      rel.trust >= 0.2
                        ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                        : rel.trust <= -0.2
                          ? "border-rose-500/40 bg-rose-500/10 text-rose-300"
                          : "border-zinc-800 bg-zinc-950/70 text-zinc-400"
                    }`}
                  >
                    {rel.peerName ?? rel.peerId} {rel.trust >= 0 ? "+" : ""}
                    {rel.trust.toFixed(2)}
                  </span>
                ))
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Compact Drives + Emerging Passions Strip */}
      <section className="shrink-0 rounded-xl border border-zinc-800/90 bg-zinc-900/60 px-3 py-2">
        <div className="mb-1.5 flex items-center justify-between">
          <h2 className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
            Neuro Telemetry
          </h2>
          <span className="font-mono text-[10px] text-zinc-500">
            Craving {Math.round(cravingLevel)}% · Inertia{" "}
            <span
              className={
                emotionalInertia > 0.12
                  ? "text-teal-300"
                  : emotionalInertia < -0.12
                    ? "text-rose-300"
                    : "text-zinc-400"
              }
            >
              {emotionalInertia >= 0 ? "+" : ""}
              {emotionalInertia.toFixed(2)}
            </span>
          </span>
        </div>

        <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
          <MiniMeter
            label="Energy"
            value={drives.energy}
            barClass={energyBarClass}
            tag={
              drives.energy < 35
                ? "Low"
                : drives.energy > 75
                  ? "Full"
                  : undefined
            }
            tagClass={
              drives.energy < 35 ? "text-rose-400" : "text-emerald-400"
            }
          />
          <MiniMeter
            label="Stress"
            value={drives.stress}
            barClass="bg-rose-400"
            tag={
              frustrated
                ? "Frust"
                : delayedEffects.length > 0
                  ? "Brewing"
                  : withdrawalActive
                    ? "W/D"
                    : undefined
            }
            tagClass={frustrated ? "text-orange-400" : "text-rose-400"}
          />
          <MiniMeter
            label="Dopamine"
            value={drives.dopamine}
            barClass={inFlowState ? "bg-teal-400" : "bg-fuchsia-400"}
            tag={
              inFlowState
                ? "Clean"
                : `Ret ${Math.round(dopamineEfficiency * 100)}%`
            }
            tagClass={
              inFlowState
                ? "text-teal-300"
                : dopamineEfficiency < 0.5
                  ? "text-amber-400"
                  : "text-zinc-500"
            }
          />
          <MiniMeter
            label="Tolerance"
            value={drives.tolerance}
            barClass="bg-amber-400"
            tag={drives.tolerance >= 40 ? "High" : undefined}
            tagClass="text-amber-400"
          />
          <MiniMeter
            label="Willpower"
            value={drives.willpower}
            barClass="bg-sky-400"
            tag={
              allostaticWillpowerCap < 100
                ? `Cap ${allostaticWillpowerCap}%`
                : `Eff ${Math.round(effectiveWillpower)}%`
            }
            tagClass={
              allostaticWillpowerCap < 70 ? "text-amber-300" : "text-sky-400"
            }
          />
          <MiniMeter
            label="Boredom"
            value={drives.boredom}
            barClass="bg-violet-400"
            tag={drives.boredom >= 58 ? "Restless" : undefined}
            tagClass="text-violet-400"
          />
          <MiniMeter
            label="Regret"
            value={regret}
            barClass="bg-rose-500"
            tag={regret >= 40 ? "Heavy" : regret >= 15 ? "Lingering" : undefined}
            tagClass="text-rose-300"
          />
          <MiniMeter
            label="Self-Awareness"
            value={selfAwareness}
            barClass="bg-teal-400"
            tag={selfAwareness >= 65 ? "Lucid" : selfAwareness < 35 ? "Foggy" : undefined}
            tagClass={selfAwareness >= 65 ? "text-teal-300" : "text-amber-300"}
          />
          <MiniMeter
            label="Curiosity"
            value={drives.curiosity}
            barClass="bg-cyan-400"
            tag={
              drives.curiosity >= 60
                ? "Novelty"
                : drives.curiosity <= 25
                  ? "Habit"
                  : undefined
            }
            tagClass={
              drives.curiosity >= 60 ? "text-cyan-300" : "text-zinc-500"
            }
          />
          <MiniMeter
            label="Allostatic Load"
            value={allostaticLoad}
            barClass={
              allostaticBurnout
                ? "bg-zinc-400"
                : allostaticLoad >= 55
                  ? "bg-orange-400"
                  : "bg-amber-400/80"
            }
            tag={
              allostaticBurnout
                ? "Numb"
                : consolidating
                  ? "Clearing"
                  : allostaticLoad >= 50
                    ? `Cap ${allostaticWillpowerCap}%`
                    : undefined
            }
            tagClass={
              allostaticBurnout
                ? "text-zinc-300"
                : consolidating
                  ? "text-indigo-300"
                  : "text-amber-300"
            }
          />
        </div>

        {/* Compact Predictive Coding & Rest Consolidation Strip */}
        {(expectedOutcome ||
          predictionError >= 12 ||
          consolidating ||
          lastConsolidationSummary) && (
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t border-zinc-800/70 pt-1.5 font-mono text-[8.5px]">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="shrink-0 uppercase tracking-wider text-zinc-500">
                Pred:
              </span>
              {expectedOutcome ? (
                <span
                  title={`Expected upon arrival at ${expectedOutcome.targetLabel}: Dopamine ${Math.round(
                    expectedOutcome.expectedDopamine
                  )}%, Stress ${Math.round(expectedOutcome.expectedStress)}%`}
                  className="truncate text-zinc-300"
                >
                  {expectedOutcome.targetLabel} (DA{" "}
                  {Math.round(expectedOutcome.expectedDopamine)} · S{" "}
                  {Math.round(expectedOutcome.expectedStress)})
                </span>
              ) : (
                <span className="text-zinc-500">idle</span>
              )}
              {predictionError >= 12 && (
                <span
                  title={surpriseSummary ?? undefined}
                  className={`shrink-0 rounded border px-1 py-0.2 tabular-nums ${
                    predictionError >= HIGH_SURPRISE_THRESHOLD
                      ? surpriseValence > 0.2
                        ? "border-teal-500/45 bg-teal-500/15 text-teal-200"
                        : "border-amber-500/50 bg-amber-500/15 text-amber-200"
                      : "border-zinc-700 bg-zinc-950/70 text-zinc-400"
                  }`}
                >
                  Err {Math.round(predictionError)}%
                </span>
              )}
            </div>
            {(consolidating || lastConsolidationSummary) && (
              <span
                title={lastConsolidationSummary ?? "Consolidating memories during quiet rest"}
                className={`max-w-[48%] truncate ${
                  consolidating ? "text-indigo-300" : "text-zinc-400"
                }`}
              >
                {consolidating
                  ? `Dreaming ${Math.round(consolidationProgress * 100)}%`
                  : lastConsolidationSummary}
              </span>
            )}
          </div>
        )}

        {/* Emerging Passion / Domain Skill Bars */}
        <div className="mt-2 border-t border-zinc-800/80 pt-1.5">
          <div className="mb-1 flex items-center justify-between font-mono text-[9.5px]">
            <span className="font-semibold uppercase tracking-wider text-zinc-400">
              Domain Skills &amp; Passions
            </span>
            <span className="text-[8.5px] text-zinc-500">
              &lt;20 Frust · 35 Flow · 60 ★
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {PASSION_DOMAINS.map((domain) => {
              const val = Math.round(skills[domain]);
              const spec = DOMAIN_SPECS[domain];
              const accent = DOMAIN_ACCENTS[domain];
              const isCore = corePassion === domain;
              const isFlow = val >= SKILL_FLOW_THRESHOLD;
              const isFrust = val > 0 && val < SKILL_FRUSTRATION_THRESHOLD;

              return (
                <div key={domain} className="space-y-0.5">
                  <div className="flex items-baseline justify-between font-mono text-[9.5px]">
                    <span
                      className={`font-medium ${
                        isCore || (inFlowState && flowDomain === domain)
                          ? accent.text
                          : "text-zinc-300"
                      }`}
                    >
                      {isCore ? "★ " : ""}
                      {spec.label}
                    </span>
                    <span className="tabular-nums text-zinc-300">{val}</span>
                  </div>
                  <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-zinc-800/90">
                    <div
                      className={`h-full rounded-full transition-all duration-150 ${accent.bar}`}
                      style={{ width: `${Math.min(100, val)}%` }}
                    />
                    {/* Threshold ticks at 35% (Flow) and 60% (Core Passion) */}
                    <span
                      className="pointer-events-none absolute top-0 bottom-0 w-px bg-zinc-500/60"
                      style={{ left: `${SKILL_FLOW_THRESHOLD}%` }}
                    />
                    <span
                      className="pointer-events-none absolute top-0 bottom-0 w-px bg-amber-300/60"
                      style={{ left: `${SKILL_CORE_PASSION_THRESHOLD}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between font-mono text-[8px] text-zinc-500">
                    <span>
                      {isCore
                        ? "Core Passion"
                        : isFlow
                          ? "Flow Ready"
                          : isFrust
                            ? "Learning"
                            : "Untapped"}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Lower Tabbed Inspector Panel */}
      <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-zinc-800/90 bg-zinc-900/60">
        {/* 3-Tab Header */}
        <div
          role="tablist"
          aria-label="Mind Inspector Tabs"
          className="grid shrink-0 grid-cols-3 gap-1 border-b border-zinc-800/80 bg-zinc-950/50 p-1"
        >
          {(
            [
              { id: "decision", label: "Decision" },
              { id: "tune", label: "Tune" },
              { id: "guide", label: "Guide" },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`rounded-md py-1 font-mono text-[11px] font-medium transition-colors ${
                  active
                    ? "bg-zinc-800 text-zinc-100 shadow-sm"
                    : "text-zinc-500 hover:text-zinc-300"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Tab Body */}
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden p-2.5">
          {activeTab === "decision" && (
            <div className="flex min-h-0 flex-1 flex-col gap-2">
              {/* Side-by-Side Rational vs. Impulse Score Comparison */}
              <div className="grid shrink-0 grid-cols-2 gap-2">
                {/* Rational Card */}
                <div
                  className={`flex flex-col rounded-lg border p-2 transition-colors ${
                    !isOverride
                      ? inFlowState
                        ? "border-teal-500/45 bg-teal-500/[0.07]"
                        : "border-emerald-500/45 bg-emerald-500/[0.07]"
                      : "border-zinc-800/80 bg-zinc-950/60 opacity-80"
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-1">
                    <span
                      className={`font-mono text-[10px] font-semibold uppercase tracking-wider ${
                        inFlowState ? "text-teal-300" : "text-emerald-400"
                      }`}
                    >
                      Rational
                    </span>
                    <span
                      className={`font-mono text-sm font-bold tabular-nums ${
                        inFlowState ? "text-teal-200" : "text-emerald-300"
                      }`}
                    >
                      {Math.round(rational.score)}
                    </span>
                  </div>
                  <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-zinc-800">
                    <div
                      className={`h-full rounded-full transition-all duration-150 ${
                        inFlowState ? "bg-teal-400" : "bg-emerald-400"
                      }`}
                      style={{
                        width: `${Math.max(
                          0,
                          Math.min(100, Math.round(rational.score))
                        )}%`,
                      }}
                    />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between gap-1">
                    <span className="truncate rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[9px] font-medium text-emerald-300">
                      {formatActionLabel(rational.action, rational.targetDomain)}
                    </span>
                    {patternTensionActive && (
                      <span className="shrink-0 font-mono text-[8px] font-semibold uppercase text-rose-300">
                        Trap
                      </span>
                    )}
                  </div>
                  <p className="mt-1 line-clamp-2 text-[9.5px] leading-snug text-zinc-400">
                    {rational.reason}
                  </p>
                  <div className="mt-1 flex items-center justify-between border-t border-zinc-800/70 pt-1 font-mono text-[8.5px] text-zinc-500">
                    <span title="3s 2-step projection: Energy / Stress / Tolerance">
                      3s E{Math.round(rational.foresight.predictedEnergy)}·S
                      {Math.round(rational.foresight.predictedStress)}·T
                      {Math.round(rational.foresight.predictedTolerance)}
                    </span>
                    <span
                      className={
                        rational.foresight.crashRisk > HIGH_CRASH_RISK_THRESHOLD
                          ? "font-semibold text-amber-300"
                          : "text-emerald-400/80"
                      }
                    >
                      Risk {rational.foresight.crashRisk.toFixed(2)}
                    </span>
                  </div>
                </div>

                {/* Impulse Card */}
                <div
                  className={`flex flex-col rounded-lg border p-2 transition-colors ${
                    isOverride
                      ? allurePullActive
                        ? "border-amber-500/55 bg-amber-500/[0.08]"
                        : "border-fuchsia-500/50 bg-fuchsia-500/[0.08]"
                      : "border-zinc-800/80 bg-zinc-950/60 opacity-85"
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-1">
                    <span
                      className={`font-mono text-[10px] font-semibold uppercase tracking-wider ${
                        allurePullActive ? "text-amber-400" : "text-fuchsia-400"
                      }`}
                    >
                      Impulse
                    </span>
                    <div className="flex items-baseline gap-1 font-mono">
                      <span className="text-[9px] text-zinc-500">
                        WP {Math.round(effectiveWillpower)}
                      </span>
                      <span
                        className={`text-sm font-bold tabular-nums ${
                          allurePullActive
                            ? "text-amber-300"
                            : "text-fuchsia-300"
                        }`}
                      >
                        {Math.round(impulse.score)}
                      </span>
                    </div>
                  </div>
                  <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-zinc-800">
                    <div
                      className={`h-full rounded-full transition-all duration-150 ${
                        allurePullActive ? "bg-amber-400" : "bg-fuchsia-400"
                      }`}
                      style={{
                        width: `${Math.max(
                          0,
                          Math.min(100, Math.round(impulse.score))
                        )}%`,
                      }}
                    />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between gap-1">
                    <span
                      className={`truncate rounded px-1.5 py-0.5 font-mono text-[9px] font-medium ${
                        allurePullActive
                          ? "bg-amber-500/15 text-amber-300"
                          : "bg-fuchsia-500/15 text-fuchsia-300"
                      }`}
                    >
                      {formatActionLabel(impulse.action, impulse.targetDomain)}
                    </span>
                    {allurePullActive ? (
                      <span className="shrink-0 font-mono text-[8px] font-semibold uppercase text-amber-300">
                        Allure
                      </span>
                    ) : (
                      cueTemptationActive && (
                        <span className="shrink-0 font-mono text-[9px] font-semibold text-fuchsia-300">
                          ×{cueMultiplier.toFixed(1)}
                        </span>
                      )
                    )}
                  </div>
                  <p className="mt-1 line-clamp-2 text-[9.5px] leading-snug text-zinc-400">
                    {impulse.reason}
                  </p>
                  <div className="mt-1 flex items-center justify-between border-t border-zinc-800/70 pt-1 font-mono text-[8.5px] text-zinc-500">
                    <span title="3s 2-step projection: Energy / Stress / Tolerance">
                      3s E{Math.round(impulseForesight.predictedEnergy)}·S
                      {Math.round(impulseForesight.predictedStress)}·T
                      {Math.round(impulseForesight.predictedTolerance)}
                    </span>
                    <span
                      className={
                        impulseCrashRisk > HIGH_CRASH_RISK_THRESHOLD
                          ? "font-semibold text-rose-300"
                          : "text-zinc-400"
                      }
                    >
                      Risk {impulseCrashRisk.toFixed(2)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Active Hesitation or Self-Deception Rationalization Strip */}
              {hesitation.active ? (
                <div className="flex shrink-0 items-center justify-between gap-2 rounded-lg border border-sky-500/40 bg-sky-500/[0.08] px-2.5 py-1.5 font-mono text-[9.5px] text-sky-200">
                  <span>
                    Hesitating — Rational &amp; Impulse within{" "}
                    <strong>{Math.round(scoreGap)}</strong> pts
                  </span>
                  <span className="shrink-0 tabular-nums text-sky-300">
                    {hesitation.remaining.toFixed(1)}s
                  </span>
                </div>
              ) : activeRationalization ? (
                <div className="shrink-0 rounded-lg border border-fuchsia-500/40 bg-fuchsia-500/[0.07] px-2.5 py-1.5 text-[10px] italic leading-snug text-fuchsia-200">
                  {activeRationalization}
                </div>
              ) : null}

              {/* Compact Neural Network Health & Synaptic Plasticity Diagnostics */}
              <div className="shrink-0 rounded-lg border border-zinc-800/80 bg-zinc-950/60 px-2 py-1.5">
                <div className="flex items-center justify-between gap-1.5 font-mono text-[8.5px]">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="font-semibold uppercase tracking-wider text-emerald-300">
                      Neural Net
                    </span>
                    <span
                      title={`Neural Health ${neuralTelemetry.neuralHealth}% · Neuromodulators DA ${Math.round(
                        neuralTelemetry.modulators.dopamine * 100
                      )}% / Cort ${Math.round(
                        neuralTelemetry.modulators.cortisol * 100
                      )}% / 5-HT ${Math.round(
                        neuralTelemetry.modulators.serotonin * 100
                      )}%`}
                      className="tabular-nums text-zinc-300"
                    >
                      {neuralTelemetry.neuralHealth}%
                    </span>
                    <span className="tabular-nums text-zinc-500">
                      {neuralTelemetry.synapseCount} syn
                    </span>
                    <span
                      title="Newly sprouted exploratory synapses vs. pruned weak/noisy synapses"
                      className="tabular-nums"
                    >
                      <span className="text-emerald-300">
                        +{neuralTelemetry.sproutedCount}
                      </span>
                      <span className="text-zinc-600">/</span>
                      <span className="text-rose-300">
                        -{neuralTelemetry.prunedCount}
                      </span>
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {neuralTelemetry.neurogenesisRate > 0 && (
                      <span
                        title="Active neurogenesis & synaptic regeneration rate"
                        className="tabular-nums text-teal-300"
                      >
                        Gen {neuralTelemetry.neurogenesisRate}%
                      </span>
                    )}
                    <span
                      className={`rounded border px-1 py-0.2 text-[8px] uppercase ${
                        neuralTelemetry.regenerationStatus === "consolidating"
                          ? "border-indigo-400/50 bg-indigo-500/15 text-indigo-200"
                          : neuralTelemetry.regenerationStatus === "flow_genesis"
                            ? "border-teal-400/50 bg-teal-500/15 text-teal-200"
                            : neuralTelemetry.regenerationStatus === "stressed"
                              ? "border-amber-500/45 bg-amber-500/12 text-amber-200"
                              : "border-zinc-800 bg-zinc-900/80 text-zinc-400"
                      }`}
                    >
                      {neuralTelemetry.regenerationStatus === "flow_genesis"
                        ? "Flow Genesis"
                        : neuralTelemetry.regenerationStatus === "consolidating"
                          ? "Regenerating"
                          : neuralTelemetry.regenerationStatus === "stressed"
                            ? "Cortisol Strain"
                            : "Stable"}
                    </span>
                  </div>
                </div>
                <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 font-mono text-[8.5px]">
                  <div className="flex min-w-0 items-center gap-1">
                    <span className="shrink-0 text-zinc-500">Dominant:</span>
                    {neuralTelemetry.dominantPathway ? (
                      <span
                        title={`Dominant strengthened pathway (${neuralTelemetry.dominantPathway.kind}) · weight ${neuralTelemetry.dominantPathway.weight.toFixed(
                          2
                        )} · fires ${neuralTelemetry.dominantPathway.fireCount}`}
                        className={`truncate rounded border px-1 py-0.2 ${
                          neuralTelemetry.dominantPathway.kind === "inhibition" ||
                          neuralTelemetry.dominantPathway.kind === "flow"
                            ? "border-teal-500/40 bg-teal-500/10 text-teal-200"
                            : neuralTelemetry.dominantPathway.kind === "trauma" ||
                                neuralTelemetry.dominantPathway.kind === "habit"
                              ? "border-fuchsia-500/40 bg-fuchsia-500/10 text-fuchsia-200"
                              : "border-zinc-700 bg-zinc-900/70 text-zinc-300"
                        }`}
                      >
                        {neuralTelemetry.dominantPathway.label} (
                        {neuralTelemetry.dominantPathway.weight.toFixed(2)})
                      </span>
                    ) : (
                      <span className="text-zinc-500">Balancing...</span>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5 text-[8px] text-zinc-400">
                    {neuralTelemetry.counterPathway && (
                      <span
                        title={`Contrasting pathway · weight ${neuralTelemetry.counterPathway.weight.toFixed(
                          2
                        )}`}
                        className="truncate text-zinc-400"
                      >
                        vs {neuralTelemetry.counterPathway.label}
                      </span>
                    )}
                    {neuralTelemetry.lastStructuralEvent && (
                      <span
                        title={`Latest structural rewiring: ${neuralTelemetry.lastStructuralEvent}`}
                        className="max-w-[115px] truncate text-emerald-300/85"
                      >
                        · {neuralTelemetry.lastStructuralEvent}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Compact Learned Rules & Observational Learning Strip */}
              <div className="shrink-0 rounded-lg border border-zinc-800/80 bg-zinc-950/60 px-2 py-1.5">
                <div className="flex items-center justify-between gap-1.5 font-mono text-[8.5px]">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="font-semibold uppercase tracking-wider text-indigo-300">
                      Learned Rules
                    </span>
                    <span className="tabular-nums text-zinc-500">
                      {learnedHeuristics.length}
                    </span>
                    {arbitration.appliedHeuristicLesson && (
                      <span
                        title={`Active rule aiding restraint: ${arbitration.appliedHeuristicLesson}`}
                        className="truncate rounded border border-indigo-500/45 bg-indigo-500/15 px-1 py-0.2 text-[8px] text-indigo-200"
                      >
                        ACTIVE
                      </span>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {vicariousObservations.slice(0, 2).map((obs) => (
                      <span
                        key={obs.id}
                        title={
                          obs.kind === "peer_flow" && obs.domain
                            ? `Vicarious Flow: saw ${obs.peerName} in ${DOMAIN_SPECS[obs.domain].label} Flow`
                            : `Vicarious Caution: saw ${obs.peerName} crash (${obs.sourceLabel ?? "hazard"})`
                        }
                        className={`rounded border px-1 py-0.2 text-[8px] ${
                          obs.kind === "peer_flow"
                            ? "border-teal-500/40 bg-teal-500/10 text-teal-300"
                            : "border-amber-500/40 bg-amber-500/10 text-amber-300"
                        }`}
                      >
                        {obs.kind === "peer_flow" && obs.domain
                          ? `Saw ${obs.peerName} ${DOMAIN_SPECS[obs.domain].shortLabel}`
                          : `Avoid ${obs.peerName} Crash`}
                      </span>
                    ))}
                    <span
                      className={
                        selfAwareness >= METACOGNITIVE_AWARENESS_THRESHOLD
                          ? "text-teal-400/90"
                          : "text-zinc-500"
                      }
                    >
                      {selfAwareness >= METACOGNITIVE_AWARENESS_THRESHOLD
                        ? "Lucid"
                        : `<${METACOGNITIVE_AWARENESS_THRESHOLD}% Aware`}
                    </span>
                  </div>
                </div>

                {learnedHeuristics.length === 0 ? (
                  <p className="mt-0.5 truncate text-[9.5px] text-zinc-500">
                    {selfAwareness >= METACOGNITIVE_AWARENESS_THRESHOLD
                      ? "Ready — extracts rules from regret spikes, trap betrayals & Flow."
                      : `Build self-awareness to ${METACOGNITIVE_AWARENESS_THRESHOLD}% to extract rules from mistakes.`}
                  </p>
                ) : (
                  <div className="mt-1 space-y-1">
                    {learnedHeuristics.slice(0, 3).map((h) => {
                      const pct = Math.round(h.confidence * 100);
                      const isActive =
                        arbitration.appliedHeuristicLesson === h.lesson;
                      return (
                        <div
                          key={h.id}
                          title={`${h.lesson} · Confidence ${pct}% · Reinforced ×${h.reinforcedCount}`}
                          className="flex items-center justify-between gap-2 text-[9.5px]"
                        >
                          <span
                            className={`min-w-0 truncate ${
                              isActive
                                ? "font-medium text-indigo-200"
                                : "text-zinc-300"
                            }`}
                          >
                            {h.lesson}
                          </span>
                          <div className="flex shrink-0 items-center gap-1.5 font-mono text-[8.5px]">
                            <span className="text-zinc-500">
                              ×{h.reinforcedCount}
                            </span>
                            <div className="h-1 w-10 overflow-hidden rounded-full bg-zinc-800">
                              <div
                                className="h-full rounded-full bg-indigo-400 transition-all duration-150"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <span className="w-7 text-right tabular-nums text-indigo-300">
                              {pct}%
                            </span>
                          </div>
                        </div>
                      );
                    })}
                    {learnedHeuristics.length > 3 && (
                      <div className="font-mono text-[8px] text-zinc-500">
                        +{learnedHeuristics.length - 3} more rules stored
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Compact Hindsight & Spatial Emotional Memory Strip */}
              {(memoryEntries.length > 0 || emotionalMemory.length > 0) && (
                <div className="flex shrink-0 flex-wrap items-center gap-1 rounded-lg border border-zinc-800/80 bg-zinc-950/60 px-2 py-1">
                  <span className="mr-0.5 font-mono text-[8.5px] font-semibold uppercase tracking-wider text-zinc-500">
                    Memory:
                  </span>
                  {somaticSample.dominantMemory && (
                    <span
                      title={`Active nearby episodic marker (${somaticSample.dominantMemory.triggerType}) recorded at ${formatSimTime(
                        somaticSample.dominantMemory.timestamp
                      )}`}
                      className={`rounded border px-1.5 py-0.2 font-mono text-[8.5px] ${
                        somaticSample.dominantMemory.valence < 0
                          ? "border-rose-400/50 bg-rose-500/15 text-rose-200"
                          : "border-teal-400/50 bg-teal-500/15 text-teal-200"
                      }`}
                    >
                      Near:{" "}
                      {formatMemoryTriggerLabel(
                        somaticSample.dominantMemory.triggerType
                      )}
                    </span>
                  )}
                  {negativeHotspotsCount > 0 && (
                    <span
                      title="Spatial crash imprints causing somatic unease when returning to those areas"
                      className="rounded border border-rose-500/40 bg-rose-500/10 px-1.5 py-0.2 font-mono text-[8.5px] text-rose-300"
                    >
                      {negativeHotspotsCount} Unease{" "}
                      {negativeHotspotsCount === 1 ? "Zone" : "Zones"}
                    </span>
                  )}
                  {positiveHotspotsCount > 0 && (
                    <span
                      title="Warm creative anchors left by past Flow states"
                      className="rounded border border-teal-500/40 bg-teal-500/10 px-1.5 py-0.2 font-mono text-[8.5px] text-teal-300"
                    >
                      {positiveHotspotsCount} Flow{" "}
                      {positiveHotspotsCount === 1 ? "Anchor" : "Anchors"}
                    </span>
                  )}
                  {memoryEntries.slice(0, 3).map((mem) => (
                    <span
                      key={mem.nodeId}
                      title={`${mem.label} (${mem.nodeType}) — ${mem.interactions} contacts, ${mem.painfulContacts} painful hits`}
                      className={`rounded border px-1.5 py-0.2 font-mono text-[8.5px] ${
                        mem.flaggedAsTrap
                          ? "border-rose-500/45 bg-rose-500/12 text-rose-300"
                          : mem.painfulContacts > 0
                            ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                            : "border-zinc-800 bg-zinc-900 text-zinc-400"
                      }`}
                    >
                      {mem.label}
                      {mem.flaggedAsTrap
                        ? ` · TRAP`
                        : mem.painfulContacts > 0
                          ? ` · ${mem.painfulContacts}/2`
                          : ` · ×${mem.interactions}`}
                    </span>
                  ))}
                </div>
              )}

              {/* Scrollable Entity Decision Log */}
              <div className="flex min-h-0 flex-1 flex-col">
                <div className="mb-1 flex shrink-0 items-center justify-between">
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                    {entity.name} Decision Log
                  </span>
                  <span className="font-mono text-[10px] text-zinc-500">
                    {visibleLogs.length}/20
                  </span>
                </div>

                <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-1">
                  {visibleLogs.length === 0 ? (
                    <p className="py-4 text-center text-[11px] text-zinc-500">
                      Waiting for agent decisions...
                    </p>
                  ) : (
                    visibleLogs.map((entry) => (
                      <div
                        key={entry.id}
                        className={`rounded-md border px-2 py-1.5 text-[11px] ${
                          entry.kind === "passion"
                            ? "border-amber-400/50 bg-amber-400/[0.09]"
                            : entry.kind === "flow"
                              ? "border-teal-500/40 bg-teal-500/[0.08]"
                              : entry.kind === "social"
                                ? "border-emerald-500/35 bg-emerald-500/[0.06]"
                                : entry.kind === "pattern"
                                  ? "border-sky-500/40 bg-sky-500/[0.08]"
                                  : entry.kind === "dissonance"
                                    ? "border-fuchsia-400/45 bg-fuchsia-500/[0.09]"
                                    : entry.kind === "regret"
                                      ? "border-rose-500/45 bg-rose-500/[0.08]"
                                      : entry.kind === "defense"
                                        ? "border-amber-400/45 bg-amber-500/[0.08]"
                                        : entry.kind === "belief"
                                          ? "border-cyan-400/45 bg-cyan-500/[0.08]"
                                          : entry.kind === "learning"
                                            ? "border-indigo-400/45 bg-indigo-500/[0.08]"
                                            : entry.kind === "override"
                                        ? entry.patternTension
                                          ? "border-amber-500/40 bg-amber-500/[0.07]"
                                          : "border-fuchsia-500/35 bg-fuchsia-500/[0.06]"
                                        : entry.kind === "event"
                                          ? "border-rose-500/25 bg-rose-500/[0.04]"
                                          : "border-zinc-800/80 bg-zinc-950/60"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 font-mono text-[9px]">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`font-semibold uppercase tracking-wider ${
                                entry.kind === "passion"
                                  ? "text-amber-300"
                                  : entry.kind === "flow"
                                    ? "text-teal-300"
                                    : entry.kind === "social"
                                      ? "text-emerald-300"
                                      : entry.kind === "pattern"
                                        ? "text-sky-300"
                                        : entry.kind === "dissonance"
                                          ? "text-fuchsia-300"
                                          : entry.kind === "regret"
                                            ? "text-rose-300"
                                            : entry.kind === "defense"
                                              ? "text-amber-300"
                                              : entry.kind === "belief"
                                                ? "text-cyan-300"
                                                : entry.kind === "learning"
                                                  ? "text-indigo-300"
                                                  : entry.kind === "override"
                                              ? entry.patternTension
                                                ? "text-amber-300"
                                                : "text-fuchsia-300"
                                              : entry.kind === "event"
                                                ? "text-rose-300"
                                                : "text-emerald-300"
                              }`}
                            >
                              {entry.kind === "passion"
                                ? "Core Passion"
                                : entry.kind === "flow"
                                  ? "Flow State"
                                  : entry.kind === "social"
                                    ? "Social"
                                    : entry.kind === "pattern"
                                      ? "Pattern Learned"
                                      : entry.kind === "dissonance"
                                        ? "Rationalization"
                                        : entry.kind === "regret"
                                          ? "Crash & Regret"
                                          : entry.kind === "defense"
                                            ? "Defense"
                                            : entry.kind === "belief"
                                              ? "Core Belief"
                                              : entry.kind === "learning"
                                                ? "Learning"
                                                : entry.kind === "override"
                                            ? entry.patternTension
                                              ? "Upbringing Override"
                                              : "Override"
                                            : entry.kind === "event"
                                              ? "Event"
                                              : "Rational"}
                            </span>
                            {entry.patternTension && (
                              <span className="rounded bg-amber-500/15 px-1 py-0.2 text-[8px] font-semibold uppercase text-amber-300">
                                Tension
                              </span>
                            )}
                          </div>
                          <span className="tabular-nums text-zinc-500">
                            {formatSimTime(entry.timestamp)}
                          </span>
                        </div>
                        <p
                          className={`mt-0.5 leading-snug text-[10.5px] ${
                            entry.kind === "dissonance"
                              ? "italic text-fuchsia-100"
                              : "text-zinc-200"
                          }`}
                        >
                          {entry.summary}
                        </p>
                        {(entry.patternTension || entry.override) &&
                          entry.kind !== "pattern" &&
                          entry.kind !== "passion" && (
                            <div className="mt-1 space-y-0.5 border-t border-zinc-800/70 pt-1 text-[9px] leading-tight">
                              <p className="text-emerald-300/85">
                                <span className="font-mono font-semibold uppercase">
                                  R:
                                </span>{" "}
                                {entry.rationalReason}
                              </p>
                              <p className="text-amber-300/85">
                                <span className="font-mono font-semibold uppercase">
                                  I ({UPBRINGING_PROFILES[entry.upbringing].shortLabel}):
                                </span>{" "}
                                {entry.impulseReason}
                              </p>
                            </div>
                          )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === "tune" && (
            <div className="flex min-h-0 flex-1 flex-col justify-between gap-2 overflow-y-auto pr-0.5">
              <div className="space-y-2">
                {/* Formative Upbringing Selector for Selected Entity */}
                <div className="rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-2.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-300">
                      {entity.name} Upbringing
                    </span>
                    <span className="font-mono text-[9px] text-zinc-500">
                      WP {upbringingSpec.baselineWillpower} · Stress ×
                      {upbringingSpec.stressSensitivity.toFixed(2)} · Rest ×
                      {upbringingSpec.comfortBias.toFixed(2)}
                    </span>
                  </div>

                  <div className="mt-2 grid grid-cols-2 gap-1.5">
                    {UPBRINGING_ORDER.map((id) => {
                      const spec = UPBRINGING_PROFILES[id];
                      const accent = UPBRINGING_ACCENTS[id];
                      const selected = upbringing === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => onUpbringingChange(entity.id, id)}
                          aria-pressed={selected}
                          className={`flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-left text-[11px] font-medium transition-colors ${
                            selected
                              ? accent.activeCard
                              : "border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                          }`}
                        >
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${accent.dot}`}
                          />
                          <span className="truncate">{spec.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <p className="mt-2 text-[10px] leading-snug text-zinc-400">
                    <strong className="text-zinc-200">
                      {upbringingSpec.tagline}:
                    </strong>{" "}
                    {upbringingSpec.description}
                  </p>
                </div>

                <TuningSlider
                  label="Impulsivity"
                  value={tuning.impulsivity}
                  min={0.3}
                  max={2.0}
                  step={0.05}
                  accentClass="accent-fuchsia-400"
                  description="Scales emotional craving strength, frustration relapse, and allure pull."
                  onChange={(impulsivity) => onTuningChange({ impulsivity })}
                />
                <TuningSlider
                  label="Comfort Bias"
                  value={tuning.comfortBias}
                  min={0.2}
                  max={2.0}
                  step={0.05}
                  accentClass="accent-emerald-400"
                  description="Weights global rest priority alongside each entity's upbringing comfort bias."
                  onChange={(comfortBias) => onTuningChange({ comfortBias })}
                />
                <TuningSlider
                  label="Boredom Sensitivity"
                  value={tuning.boredomSensitivity}
                  min={0.2}
                  max={2.0}
                  step={0.05}
                  accentClass="accent-violet-400"
                  description="Controls how fast comfort-zone boredom rises, erodes willpower, and spurs restlessness."
                  onChange={(boredomSensitivity) =>
                    onTuningChange({ boredomSensitivity })
                  }
                />

                {/* Cross-Session Memory & Neuroplasticity Persistence Status */}
                <div className="rounded-lg border border-zinc-800/80 bg-zinc-950/60 px-2.5 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-300">
                      Persisted Memory
                    </span>
                    <span className="font-mono text-[9px] text-indigo-300/90">
                      {memoryRestored ? "Restored · Auto-save" : "Auto-save (3s)"}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 font-mono text-[9px] text-zinc-400">
                    <span>
                      {learnedHeuristics.length} rules · {coreBeliefs.length}{" "}
                      beliefs
                    </span>
                    <span className="tabular-nums text-zinc-500">
                      Drift A{plasticity.awarenessDrift >= 0 ? "+" : ""}
                      {plasticity.awarenessDrift.toFixed(1)} · S
                      {plasticity.sensitivityDrift >= 0 ? "+" : ""}
                      {plasticity.sensitivityDrift.toFixed(2)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 gap-1.5">
                <button
                  type="button"
                  onClick={onResetTuning}
                  className="flex-1 rounded-md border border-zinc-800 bg-zinc-950/70 py-1.5 font-mono text-[11px] text-zinc-400 transition-colors hover:border-zinc-700 hover:text-zinc-200"
                >
                  Reset Sliders
                </button>
                <button
                  type="button"
                  onClick={onWipeMemory}
                  title="Clear localStorage persistence and reset all learned heuristics, core beliefs, skills, and neuroplasticity drift"
                  className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 font-mono text-[11px] text-amber-200 transition-colors hover:border-amber-400/60 hover:bg-amber-500/15"
                >
                  Wipe Memory
                </button>
                {entities.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onRemoveEntity(entity.id)}
                    className="rounded-md border border-rose-500/35 bg-rose-500/10 px-2.5 py-1.5 font-mono text-[11px] text-rose-300 transition-colors hover:border-rose-500/55 hover:bg-rose-500/15"
                  >
                    Remove {entity.name}
                  </button>
                )}
              </div>
            </div>
          )}

          {activeTab === "guide" && (
            <div className="space-y-2 overflow-y-auto pr-0.5 text-[11.5px] leading-relaxed text-zinc-300">
              <p className="rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-2.5">
                <strong className="text-emerald-300">
                  1. Formative Upbringings &amp; Social Dynamics:
                </strong>{" "}
                Spawn up to 4 entities and click any entity on the canvas to
                inspect it. <span className="text-emerald-200">Secure</span>{" "}
                peers co-regulate nearby stress;{" "}
                <span className="text-sky-200">Avoidant</span> peers gain stress
                when crowded and drift away;{" "}
                <span className="text-amber-200">Chaotic</span> peers are drawn
                toward high-stress peers;{" "}
                <span className="text-rose-200">Strict</span> peers bring high
                willpower grit alongside higher stress sensitivity.
              </p>
              <p className="rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-2.5">
                <strong className="text-cyan-300">
                  2. Curiosity &amp; Habituation:
                </strong>{" "}
                Curiosity rises when idle and drops as entities habituate to
                nearby nodes and peers, nudging exploration of novel Domain
                Nodes (<span className="text-orange-300">Art</span>,{" "}
                <span className="text-sky-300">Science</span>,{" "}
                <span className="text-violet-300">Rhythm</span>).
              </p>
              <p className="rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-2.5">
                <strong className="text-teal-300">
                  3. Learning Curve vs. Flow State:
                </strong>{" "}
                At low skill (&lt;20), practice creates mild frustration stress
                that tempts low-willpower minds to quit and relapse into Cheap
                Dopamine. Reaching <span className="text-teal-200">35+</span>{" "}
                unlocks Flow State (clean dopamine, zero tolerance, falling
                stress), and <span className="text-amber-200">60+</span>{" "}
                crystallizes a Core Passion with signature canvas expression.
              </p>
              <p className="rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-2.5">
                <strong className="text-amber-300">
                  4. Masked Triggers &amp; Hindsight:
                </strong>{" "}
                Familiar nodes emit deceptive allure before triggering a delayed
                stress spike. After 2 painful hits, Rational flags them as known
                traps.
              </p>
              <p className="rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-2.5">
                <strong className="text-fuchsia-300">
                  5. Foresight, Self-Deception &amp; Spatial Memory:
                </strong>{" "}
                Rational projects 2-step energy and crash risk for each action.
                When Rational and Impulse scores fall within 12 points, the
                entity hesitates and oscillates before committing. Risky
                overrides spark contextual rationalizations and accumulate{" "}
                <span className="text-rose-300">regret</span> &amp;{" "}
                <span className="text-teal-300">self-awareness</span> when
                crashes hit—leaving negative somatic imprints where crashes
                occur and warm creative anchors where Flow emerges. A faint
                dashed emerald line reveals what the entity knows is right
                whenever Impulse pulls it off course.
              </p>
              <p className="rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-2.5">
                <strong className="text-indigo-300">
                  6. Metacognitive Rules, Social Learning &amp; Persistence:
                </strong>{" "}
                Once self-awareness passes{" "}
                <span className="text-teal-200">
                  {METACOGNITIVE_AWARENESS_THRESHOLD}%
                </span>
                , delayed regret spikes, masked-trap betrayals, and Flow relief
                extract &amp; reinforce concrete heuristics that directly sharpen
                foresight and willpower against repeat mistakes. Peers within
                perception radius also learn vicariously—gaining curiosity toward
                observed Flow domains and caution near peer crashes. Rules,
                beliefs, skills, and neuroplasticity drift auto-save across
                reloads (use <span className="text-amber-200">Wipe Memory</span>{" "}
                in Tune to clear).
              </p>
              <p className="rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-2.5">
                <strong className="text-sky-300">
                  7. Predictive Coding, Mood Lens, Allostatic Load &amp; Dreaming:
                </strong>{" "}
                Committing to a target records expected dopamine &amp; stress;
                large mismatches compute a{" "}
                <span className="text-amber-200">prediction error</span> that
                interrupts autopilot, spikes{" "}
                <span className="text-sky-200">confused</span> or{" "}
                <span className="text-teal-200">in_flow</span> appraisal, and
                accelerates heuristic learning. Current emotion also filters node
                perception (sad/anxious inflates creative friction &amp; comfort
                pull; happy/in_flow lowers friction). Masking stress with
                dopamine slowly builds{" "}
                <span className="text-orange-300">allostatic load</span>,
                capping max willpower and triggering sudden{" "}
                <span className="text-zinc-300">numb</span> burnout until quiet
                rest at a Recharge Node enters{" "}
                <span className="text-indigo-300">consolidating</span> mode to
                clear load, prune faint memories, and crystallize vivid events
                into rules &amp; core beliefs.
              </p>
              <p className="rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-2.5">
                <strong className="text-emerald-300">
                  8. Self-Rewiring Neural Network &amp; Regeneration:
                </strong>{" "}
                Each entity runs a continuous 28-neuron network (Sensory,
                Limbic, Prefrontal, Intent) modulated by{" "}
                <span className="text-fuchsia-300">dopamine</span>,{" "}
                <span className="text-amber-300">cortisol</span>, and{" "}
                <span className="text-teal-300">serotonin</span>. Hebbian
                learning (&ldquo;fire together, wire together&rdquo;) scaled by
                prediction error physically thickens repeated habit loops or
                prefrontal inhibition pathways. During rest consolidation or
                low-stress Flow, autonomous regeneration prunes weak/noisy
                synapses (&lt;0.05), dampens trauma loops, and sprouts new
                exploratory synapses into Creative Flow and executive control.
              </p>
            </div>
          )}
        </div>
      </section>
    </aside>
  );
}
