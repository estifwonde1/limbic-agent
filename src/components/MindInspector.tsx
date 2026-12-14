"use client";

import React from "react";
import { formatActionLabel } from "@/engine/brain";
import type { SimulationState } from "@/engine/types";

interface MindInspectorProps {
  state: SimulationState;
}

interface DriveBarProps {
  label: string;
  value: number;
  barClass: string;
  meta?: string;
  metaClass?: string;
}

function DriveBar({
  label,
  value,
  barClass,
  meta,
  metaClass = "text-zinc-500",
}: DriveBarProps) {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="font-medium text-zinc-300">{label}</span>
        <div className="flex items-baseline gap-2 font-mono">
          {meta && <span className={`text-[10px] ${metaClass}`}>{meta}</span>}
          <span className="w-8 text-right tabular-nums text-zinc-200">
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

function formatSimTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = (seconds % 60).toFixed(1).padStart(4, "0");
  return `${String(mins).padStart(2, "0")}:${secs}`;
}

export function MindInspector({ state }: MindInspectorProps) {
  const { entity, decisionLog, time } = state;
  const { drives, arbitration } = entity;
  const {
    rational,
    impulse,
    isOverride,
    effectiveWillpower,
    withdrawalActive,
    withdrawalRate,
    dopamineEfficiency,
    cravingLevel,
  } = arbitration;

  const energyBarClass =
    drives.energy < 30
      ? "bg-rose-400"
      : drives.energy < 55
        ? "bg-amber-400"
        : "bg-emerald-400";

  return (
    <aside className="flex flex-col gap-3">
      {/* Active Mind Header Card */}
      <section className="rounded-xl border border-zinc-800/90 bg-zinc-900/60 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                isOverride
                  ? "bg-fuchsia-400 shadow-[0_0_10px_rgba(232,121,249,0.85)]"
                  : "bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.75)]"
              }`}
            />
            <span
              className={`font-mono text-xs font-semibold tracking-wider ${
                isOverride ? "text-fuchsia-300" : "text-emerald-300"
              }`}
            >
              {isOverride ? "IMPULSE OVERRIDE" : "RATIONAL IN CONTROL"}
            </span>
          </div>
          <span className="font-mono text-[11px] tabular-nums text-zinc-500">
            t={formatSimTime(time)}
          </span>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-2 font-mono text-[11px] text-zinc-400">
          <span className="rounded border border-zinc-800 bg-zinc-950/70 px-2 py-0.5">
            Overrides: <strong className="text-fuchsia-300">{entity.overrideCount}</strong>
          </span>
          <span className="rounded border border-zinc-800 bg-zinc-950/70 px-2 py-0.5">
            Rewards: <strong className="text-zinc-200">{entity.rewardHitsCount}</strong>
          </span>
          {withdrawalActive && (
            <span className="rounded border border-rose-500/40 bg-rose-500/10 px-2 py-0.5 text-rose-300">
              WITHDRAWAL +{withdrawalRate.toFixed(1)}/s
            </span>
          )}
        </div>
      </section>

      {/* Internal Drives */}
      <section className="rounded-xl border border-zinc-800/90 bg-zinc-900/60 p-3.5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Internal Drives
          </h2>
          <span className="font-mono text-[10px] text-zinc-500">
            Craving {Math.round(cravingLevel)}%
          </span>
        </div>

        <div className="space-y-2.5">
          <DriveBar
            label="Energy"
            value={drives.energy}
            barClass={energyBarClass}
            meta={drives.energy < 30 ? "Low stamina" : undefined}
            metaClass="text-rose-400"
          />
          <DriveBar
            label="Stress"
            value={drives.stress}
            barClass="bg-rose-400"
            meta={withdrawalActive ? "Withdrawal active" : undefined}
            metaClass="text-rose-400"
          />
          <DriveBar
            label="Dopamine"
            value={drives.dopamine}
            barClass="bg-fuchsia-400"
            meta={`Return ${Math.round(dopamineEfficiency * 100)}%`}
            metaClass={
              dopamineEfficiency < 0.5 ? "text-amber-400" : "text-zinc-400"
            }
          />
          <DriveBar
            label="Tolerance"
            value={drives.tolerance}
            barClass="bg-amber-400"
            meta={drives.tolerance >= 40 ? "Desensitized" : undefined}
            metaClass="text-amber-400"
          />
          <DriveBar
            label="Willpower"
            value={drives.willpower}
            barClass="bg-sky-400"
            meta={`Eff. ${Math.round(effectiveWillpower)}%`}
            metaClass="text-sky-400"
          />
        </div>
      </section>

      {/* Dual Decision Layers */}
      <section className="rounded-xl border border-zinc-800/90 bg-zinc-900/60 p-3.5">
        <h2 className="mb-2.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
          Decision Layers
        </h2>

        <div className="space-y-2">
          {/* Rational Mind */}
          <div
            className={`rounded-lg border p-2.5 transition-colors ${
              !isOverride
                ? "border-emerald-500/40 bg-emerald-500/[0.06]"
                : "border-zinc-800/80 bg-zinc-950/60 opacity-75"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
                Rational Mind
              </span>
              <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-medium text-emerald-300">
                {formatActionLabel(rational.action)}
              </span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-zinc-300">
              {rational.reason}
            </p>
          </div>

          {/* Emotional Impulse Mind */}
          <div
            className={`rounded-lg border p-2.5 transition-colors ${
              isOverride
                ? "border-fuchsia-500/50 bg-fuchsia-500/[0.08]"
                : "border-zinc-800/80 bg-zinc-950/60 opacity-80"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-fuchsia-400">
                Emotional Impulse
              </span>
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-[10px] text-zinc-500">
                  Urge {Math.round(impulse.score)} vs WP {Math.round(effectiveWillpower)}
                </span>
                <span className="rounded bg-fuchsia-500/15 px-1.5 py-0.5 font-mono text-[10px] font-medium text-fuchsia-300">
                  {formatActionLabel(impulse.action)}
                </span>
              </div>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-zinc-300">
              {impulse.reason}
            </p>
          </div>
        </div>
      </section>

      {/* Live Decision Log */}
      <section className="flex min-h-[210px] flex-1 flex-col rounded-xl border border-zinc-800/90 bg-zinc-900/60 p-3.5">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Live Decision Log
          </h2>
          <span className="font-mono text-[10px] text-zinc-500">
            {decisionLog.length} entries
          </span>
        </div>

        <div className="max-h-[250px] flex-1 space-y-2 overflow-y-auto pr-1">
          {decisionLog.length === 0 ? (
            <p className="py-6 text-center text-xs text-zinc-500">
              Waiting for agent decisions...
            </p>
          ) : (
            decisionLog.map((entry) => (
              <div
                key={entry.id}
                className={`rounded-lg border px-2.5 py-2 text-xs ${
                  entry.kind === "override"
                    ? "border-fuchsia-500/35 bg-fuchsia-500/[0.06]"
                    : entry.kind === "event"
                      ? "border-amber-500/25 bg-amber-500/[0.04]"
                      : "border-zinc-800/80 bg-zinc-950/60"
                }`}
              >
                <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                  <span
                    className={`font-semibold uppercase tracking-wider ${
                      entry.kind === "override"
                        ? "text-fuchsia-300"
                        : entry.kind === "event"
                          ? "text-amber-300"
                          : "text-emerald-300"
                    }`}
                  >
                    {entry.kind === "override"
                      ? "Impulse Override"
                      : entry.kind === "event"
                        ? "Neuro Event"
                        : "Rational Choice"}
                  </span>
                  <span className="tabular-nums text-zinc-500">
                    {formatSimTime(entry.timestamp)}
                  </span>
                </div>

                <p className="mt-1 text-[11px] font-medium text-zinc-200">
                  {entry.summary}
                </p>

                <div className="mt-1.5 grid grid-cols-2 gap-1.5 border-t border-zinc-800/70 pt-1.5 font-mono text-[10px]">
                  <div className="min-w-0">
                    <span className="text-zinc-500">Rational: </span>
                    <span className="text-emerald-300">
                      {formatActionLabel(entry.rationalAction)}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <span className="text-zinc-500">Actual: </span>
                    <span
                      className={
                        entry.override ? "text-fuchsia-300" : "text-emerald-300"
                      }
                    >
                      {formatActionLabel(entry.actualAction)}
                    </span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </aside>
  );
}
