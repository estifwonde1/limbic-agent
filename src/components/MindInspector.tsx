"use client";

import React, { useState } from "react";
import {
  formatActionLabel,
  IMPRINT_ORDER,
  IMPRINT_PROFILES,
} from "@/engine/brain";
import type {
  ImprintProfile,
  SimulationState,
  TuningParams,
} from "@/engine/types";

interface MindInspectorProps {
  state: SimulationState;
  onImprintChange: (imprint: ImprintProfile) => void;
  onTuningChange: (partial: Partial<TuningParams>) => void;
  onResetTuning: () => void;
}

type InspectorTab = "decision" | "tune" | "guide";

const IMPRINT_ACCENTS: Record<
  ImprintProfile,
  { badge: string; activeCard: string; dot: string }
> = {
  "chaos-bonded": {
    badge: "border-amber-500/45 bg-amber-500/10 text-amber-300",
    activeCard: "border-amber-500/60 bg-amber-500/15 text-amber-200",
    dot: "bg-amber-400",
  },
  "approval-seeker": {
    badge: "border-fuchsia-500/45 bg-fuchsia-500/10 text-fuchsia-300",
    activeCard: "border-fuchsia-500/60 bg-fuchsia-500/15 text-fuchsia-200",
    dot: "bg-fuchsia-400",
  },
  avoidant: {
    badge: "border-sky-500/45 bg-sky-500/10 text-sky-300",
    activeCard: "border-sky-500/60 bg-sky-500/15 text-sky-200",
    dot: "bg-sky-400",
  },
  secure: {
    badge: "border-emerald-500/45 bg-emerald-500/10 text-emerald-300",
    activeCard: "border-emerald-500/60 bg-emerald-500/15 text-emerald-200",
    dot: "bg-emerald-400",
  },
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
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-1 text-[11px]">
        <span className="truncate font-medium text-zinc-300">{label}</span>
        <div className="flex shrink-0 items-baseline gap-1 font-mono">
          {tag && <span className={`text-[9px] ${tagClass}`}>{tag}</span>}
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
  onImprintChange,
  onTuningChange,
  onResetTuning,
}: MindInspectorProps) {
  const [activeTab, setActiveTab] = useState<InspectorTab>("decision");

  const { entity, decisionLog, time, tuning } = state;
  const { drives, arbitration, imprint, nodeMemory, delayedEffects } = entity;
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
  } = arbitration;

  const imprintSpec = IMPRINT_PROFILES[imprint];
  const imprintAccent = IMPRINT_ACCENTS[imprint];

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
    <aside className="flex h-full min-h-0 flex-col gap-2.5 overflow-hidden">
      {/* Compact Active Mind Header */}
      <section className="shrink-0 rounded-xl border border-zinc-800/90 bg-zinc-900/60 px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${
                isOverride
                  ? patternTensionActive
                    ? "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.9)]"
                    : "bg-fuchsia-400 shadow-[0_0_8px_rgba(232,121,249,0.85)]"
                  : "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]"
              }`}
            />
            <span
              className={`truncate font-mono text-[11px] font-semibold tracking-wider ${
                isOverride
                  ? patternTensionActive
                    ? "text-amber-300"
                    : "text-fuchsia-300"
                  : "text-emerald-300"
              }`}
            >
              {isOverride
                ? patternTensionActive
                  ? "IMPRINT OVERRIDE"
                  : "IMPULSE OVERRIDE"
                : patternTensionActive
                  ? "RATIONAL RESISTING"
                  : "RATIONAL IN CONTROL"}
            </span>
          </div>
          <span className="shrink-0 font-mono text-[10px] tabular-nums text-zinc-500">
            t={formatSimTime(time)}
          </span>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-zinc-400">
          <button
            type="button"
            onClick={() => setActiveTab("tune")}
            title="Click to switch Early Imprint in Tune tab"
            className={`rounded border px-1.5 py-0.5 transition-opacity hover:opacity-90 ${imprintAccent.badge}`}
          >
            {imprintSpec.shortLabel}
          </button>
          <span className="rounded border border-zinc-800 bg-zinc-950/70 px-1.5 py-0.5">
            Overrides:{" "}
            <strong className="text-fuchsia-300">{entity.overrideCount}</strong>
          </span>
          <span className="rounded border border-zinc-800 bg-zinc-950/70 px-1.5 py-0.5">
            Traps:{" "}
            <strong
              className={
                knownTrapsCount > 0 ? "text-rose-300" : "text-zinc-300"
              }
            >
              {knownTrapsCount}
            </strong>
          </span>
          {patternTensionActive && (
            <span className="rounded border border-amber-500/45 bg-amber-500/15 px-1.5 py-0.5 text-amber-200">
              TENSION
            </span>
          )}
          {delayedEffects.length > 0 && (
            <span className="rounded border border-rose-500/45 bg-rose-500/15 px-1.5 py-0.5 text-rose-300">
              DELAYED HIT ({delayedEffects[0].remainingTime.toFixed(1)}s)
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
        </div>
      </section>

      {/* Compact 2-Column Neuro Telemetry */}
      <section className="shrink-0 rounded-xl border border-zinc-800/90 bg-zinc-900/60 px-3 py-2.5">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
            Neuro Telemetry
          </h2>
          <span className="font-mono text-[10px] text-zinc-500">
            Craving {Math.round(cravingLevel)}%
          </span>
        </div>

        <div className="grid grid-cols-2 gap-x-3 gap-y-2">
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
              delayedEffects.length > 0
                ? "Brewing"
                : withdrawalActive
                  ? "W/D"
                  : undefined
            }
            tagClass="text-rose-400"
          />
          <MiniMeter
            label="Dopamine"
            value={drives.dopamine}
            barClass="bg-fuchsia-400"
            tag={`Ret ${Math.round(dopamineEfficiency * 100)}%`}
            tagClass={
              dopamineEfficiency < 0.5 ? "text-amber-400" : "text-zinc-500"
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
            tag={`Eff ${Math.round(effectiveWillpower)}%`}
            tagClass="text-sky-400"
          />
          <MiniMeter
            label="Boredom"
            value={drives.boredom}
            barClass="bg-violet-400"
            tag={drives.boredom >= 58 ? "Restless" : undefined}
            tagClass="text-violet-400"
          />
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
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden p-3">
          {activeTab === "decision" && (
            <div className="flex min-h-0 flex-1 flex-col gap-2">
              {/* Side-by-Side Rational vs. Impulse Score Comparison */}
              <div className="grid shrink-0 grid-cols-2 gap-2">
                {/* Rational Card */}
                <div
                  className={`flex flex-col rounded-lg border p-2 transition-colors ${
                    !isOverride
                      ? "border-emerald-500/45 bg-emerald-500/[0.07]"
                      : "border-zinc-800/80 bg-zinc-950/60 opacity-80"
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-1">
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
                      Rational
                    </span>
                    <span className="font-mono text-sm font-bold tabular-nums text-emerald-300">
                      {Math.round(rational.score)}
                    </span>
                  </div>
                  <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-zinc-800">
                    <div
                      className="h-full rounded-full bg-emerald-400 transition-all duration-150"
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
                      {formatActionLabel(rational.action)}
                    </span>
                    {patternTensionActive && (
                      <span className="shrink-0 font-mono text-[8px] font-semibold uppercase text-rose-300">
                        Trap
                      </span>
                    )}
                  </div>
                  <p className="mt-1 line-clamp-2 text-[10px] leading-snug text-zinc-400">
                    {rational.reason}
                  </p>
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
                      {formatActionLabel(impulse.action)}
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
                  <p className="mt-1 line-clamp-2 text-[10px] leading-snug text-zinc-400">
                    {impulse.reason}
                  </p>
                </div>
              </div>

              {/* Compact Hindsight Memory Strip */}
              {memoryEntries.length > 0 && (
                <div className="flex shrink-0 flex-wrap items-center gap-1 rounded-lg border border-zinc-800/80 bg-zinc-950/60 px-2 py-1.5">
                  <span className="mr-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-zinc-500">
                    Memory:
                  </span>
                  {memoryEntries.slice(0, 5).map((mem) => (
                    <span
                      key={mem.nodeId}
                      title={`${mem.label} (${mem.nodeType}) — ${mem.interactions} contacts, ${mem.painfulContacts} painful hits`}
                      className={`rounded border px-1.5 py-0.5 font-mono text-[9px] ${
                        mem.flaggedAsTrap
                          ? "border-rose-500/45 bg-rose-500/12 text-rose-300"
                          : mem.painfulContacts > 0
                            ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                            : "border-zinc-800 bg-zinc-900 text-zinc-400"
                      }`}
                    >
                      {mem.label}
                      {mem.flaggedAsTrap
                        ? ` · TRAP (${mem.painfulContacts})`
                        : mem.painfulContacts > 0
                          ? ` · ${mem.painfulContacts}/2`
                          : ` · ×${mem.interactions}`}
                    </span>
                  ))}
                </div>
              )}

              {/* Scrollable Decision Log showing Rational vs. Imprint Tension */}
              <div className="flex min-h-0 flex-1 flex-col">
                <div className="mb-1 flex shrink-0 items-center justify-between">
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                    Decision Log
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
                          entry.kind === "pattern"
                            ? "border-sky-500/40 bg-sky-500/[0.08]"
                            : entry.kind === "override"
                              ? entry.patternTension
                                ? "border-amber-500/40 bg-amber-500/[0.07]"
                                : "border-fuchsia-500/35 bg-fuchsia-500/[0.06]"
                              : entry.kind === "event"
                                ? "border-rose-500/25 bg-rose-500/[0.04]"
                                : entry.patternTension
                                  ? "border-emerald-500/35 bg-emerald-500/[0.06]"
                                  : "border-zinc-800/80 bg-zinc-950/60"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 font-mono text-[9px]">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`font-semibold uppercase tracking-wider ${
                                entry.kind === "pattern"
                                  ? "text-sky-300"
                                  : entry.kind === "override"
                                    ? entry.patternTension
                                      ? "text-amber-300"
                                      : "text-fuchsia-300"
                                    : entry.kind === "event"
                                      ? "text-rose-300"
                                      : "text-emerald-300"
                              }`}
                            >
                              {entry.kind === "pattern"
                                ? "Pattern Learned"
                                : entry.kind === "override"
                                  ? entry.patternTension
                                    ? "Imprint Override"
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
                        <p className="mt-0.5 leading-snug text-[11px] text-zinc-200">
                          {entry.summary}
                        </p>
                        {(entry.patternTension || entry.override) &&
                          entry.kind !== "pattern" && (
                            <div className="mt-1 space-y-0.5 border-t border-zinc-800/70 pt-1 text-[9.5px] leading-tight">
                              <p className="text-emerald-300/85">
                                <span className="font-mono font-semibold uppercase">
                                  R:
                                </span>{" "}
                                {entry.rationalReason}
                              </p>
                              <p className="text-amber-300/85">
                                <span className="font-mono font-semibold uppercase">
                                  I ({IMPRINT_PROFILES[entry.imprint].shortLabel}):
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
                {/* Early Imprint (Core Conditioning) Selector */}
                <div className="rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-2.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-300">
                      Early Imprint
                    </span>
                    <span className="font-mono text-[9px] text-zinc-500">
                      Core Conditioning
                    </span>
                  </div>

                  <div className="mt-2 grid grid-cols-2 gap-1.5">
                    {IMPRINT_ORDER.map((id) => {
                      const spec = IMPRINT_PROFILES[id];
                      const accent = IMPRINT_ACCENTS[id];
                      const selected = imprint === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => onImprintChange(id)}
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
                      {imprintSpec.tagline}:
                    </strong>{" "}
                    {imprintSpec.description}
                  </p>
                </div>

                <TuningSlider
                  label="Impulsivity"
                  value={tuning.impulsivity}
                  min={0.3}
                  max={2.0}
                  step={0.05}
                  accentClass="accent-fuchsia-400"
                  description="Scales emotional craving strength, allure pull, and cue-induced overrides."
                  onChange={(impulsivity) => onTuningChange({ impulsivity })}
                />
                <TuningSlider
                  label="Comfort Bias"
                  value={tuning.comfortBias}
                  min={0.2}
                  max={2.0}
                  step={0.05}
                  accentClass="accent-emerald-400"
                  description="Weights how strongly the Rational Mind prioritizes recharging and rest."
                  onChange={(comfortBias) => onTuningChange({ comfortBias })}
                />
                <TuningSlider
                  label="Boredom Sensitivity"
                  value={tuning.boredomSensitivity}
                  min={0.2}
                  max={2.0}
                  step={0.05}
                  accentClass="accent-violet-400"
                  description="Controls how fast comfort-zone boredom rises, drains willpower, and sparks restlessness."
                  onChange={(boredomSensitivity) =>
                    onTuningChange({ boredomSensitivity })
                  }
                />
              </div>

              <button
                type="button"
                onClick={onResetTuning}
                className="w-full shrink-0 rounded-md border border-zinc-800 bg-zinc-950/70 py-1.5 font-mono text-[11px] text-zinc-400 transition-colors hover:border-zinc-700 hover:text-zinc-200"
              >
                Reset Sliders to 1.00x
              </button>
            </div>
          )}

          {activeTab === "guide" && (
            <div className="space-y-2 overflow-y-auto pr-0.5 text-xs leading-relaxed text-zinc-300">
              <p className="rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-2.5">
                <strong className="text-amber-300">
                  1. Early Imprints (Conditioning):
                </strong>{" "}
                Switch the entity&apos;s imprint in the Tune tab. A{" "}
                <span className="text-amber-200">Chaos-Bonded</span> mind feels
                magnetic comfort from chaotic nodes when stressed, while{" "}
                <span className="text-emerald-200">Secure</span> holds steadier
                willpower and drops trap attraction fast.
              </p>
              <p className="rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-2.5">
                <strong className="text-rose-300">
                  2. Masked Triggers (Deceptive Allure):
                </strong>{" "}
                Familiar / Chaotic nodes emit a warm comfort &amp; curiosity
                aura on approach, giving brief relief on touch before secretly
                detonating a delayed stress spike and energy drain.
              </p>
              <p className="rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-2.5">
                <strong className="text-sky-300">
                  3. Hindsight Pattern Learning:
                </strong>{" "}
                After 2+ painful contacts with a node, the Rational Mind flags
                it as a known trap (&ldquo;Learned pattern: high stress
                cost&rdquo;), creating visible Rational-vs-Imprint tension in
                the decision log.
              </p>
              <p className="rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-2.5">
                <strong className="text-fuchsia-300">
                  4. Tolerance, Boredom &amp; Cue Lure:
                </strong>{" "}
                Reward hits build tolerance and withdrawal stress, while
                lingering well-rested builds boredom that erodes executive
                control.
              </p>
            </div>
          )}
        </div>
      </section>
    </aside>
  );
}
