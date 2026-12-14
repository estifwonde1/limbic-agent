"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { AutonomousSimulation } from "@/engine/simulation";
import type { NodeType, SimulationState, Vec2 } from "@/engine/types";
import { EntityCanvas } from "./EntityCanvas";
import { MindInspector } from "./MindInspector";

const TOOLS: {
  type: NodeType;
  label: string;
  hint: string;
  dotClass: string;
  activeClass: string;
}[] = [
  {
    type: "recharge",
    label: "Healthy Recharge",
    hint: "+Energy, -Stress, -Tolerance",
    dotClass: "bg-emerald-400",
    activeClass: "border-emerald-500/60 bg-emerald-500/10 text-emerald-200",
  },
  {
    type: "reward",
    label: "High-Dopamine Reward",
    hint: "+Dopamine spike, +Tolerance",
    dotClass: "bg-fuchsia-400",
    activeClass: "border-fuchsia-500/60 bg-fuchsia-500/10 text-fuchsia-200",
  },
  {
    type: "stress",
    label: "Stress Trigger",
    hint: "+Stress aura, -Willpower",
    dotClass: "bg-rose-400",
    activeClass: "border-rose-500/60 bg-rose-500/10 text-rose-200",
  },
];

const SPEEDS = [0.5, 1, 2] as const;

export function Sandbox() {
  const simRef = useRef<AutonomousSimulation | null>(null);
  if (simRef.current === null) {
    simRef.current = new AutonomousSimulation();
  }

  const [snapshot, setSnapshot] = useState<SimulationState>(() =>
    simRef.current!.getSnapshot()
  );
  const [selectedTool, setSelectedTool] = useState<NodeType>("reward");
  const [isPaused, setIsPaused] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);

  const isPausedRef = useRef(isPaused);
  const speedRef = useRef(speed);

  useEffect(() => {
    isPausedRef.current = isPaused;
  }, [isPaused]);

  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);

  // Fixed-rate simulation loop + throttled React UI snapshot sync (~16Hz)
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let uiSyncAccum = 0;

    const tick = (now: number) => {
      const rawDt = Math.min(0.06, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;

      if (!isPausedRef.current && simRef.current) {
        const scaledDt = rawDt * speedRef.current;
        // Sub-step when running at 2x to keep steering & integration smooth
        const steps = speedRef.current > 1 ? 2 : 1;
        for (let i = 0; i < steps; i++) {
          simRef.current.step(scaledDt / steps);
        }

        uiSyncAccum += rawDt;
        if (uiSyncAccum >= 0.06) {
          uiSyncAccum = 0;
          setSnapshot(simRef.current.getSnapshot());
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const syncSnapshotNow = useCallback(() => {
    if (simRef.current) {
      setSnapshot(simRef.current.getSnapshot());
    }
  }, []);

  const handleSpawnNode = useCallback(
    (type: NodeType, position: Vec2) => {
      simRef.current?.addNode(type, position);
      syncSnapshotNow();
    },
    [syncSnapshotNow]
  );

  const handleRemoveNode = useCallback(
    (position: Vec2) => {
      const removed = simRef.current?.removeNodeNear(position);
      if (removed) {
        syncSnapshotNow();
      }
    },
    [syncSnapshotNow]
  );

  const handleReset = useCallback(() => {
    simRef.current?.reset();
    syncSnapshotNow();
  }, [syncSnapshotNow]);

  const handleClearNodes = useCallback(() => {
    simRef.current?.clearNodes();
    syncSnapshotNow();
  }, [syncSnapshotNow]);

  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100">
      <div className="mx-auto flex max-w-[1440px] flex-col gap-4 px-4 py-5 sm:px-6">
        {/* Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 pb-4">
          <div>
            <h1 className="text-base font-semibold tracking-tight text-zinc-100 sm:text-lg">
              Autonomous Mind Sandbox
            </h1>
            <p className="text-xs text-zinc-400">
              Dual-layer decision simulation — Rational health planning vs.
              Emotional dopamine impulse &amp; tolerance withdrawal
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setIsPaused((p) => !p)}
              className="rounded-lg border border-zinc-700/80 bg-zinc-900 px-3 py-1.5 font-mono text-xs text-zinc-200 transition-colors hover:border-zinc-600 hover:bg-zinc-800"
            >
              {isPaused ? "Resume" : "Pause"}
            </button>

            <div className="flex items-center rounded-lg border border-zinc-800 bg-zinc-900/80 p-0.5 font-mono text-xs">
              {SPEEDS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSpeed(s)}
                  className={`rounded-md px-2 py-1 transition-colors ${
                    speed === s
                      ? "bg-zinc-800 text-zinc-100"
                      : "text-zinc-500 hover:text-zinc-300"
                  }`}
                >
                  {s}x
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleClearNodes}
              className="rounded-lg border border-zinc-800 bg-zinc-900/70 px-3 py-1.5 font-mono text-xs text-zinc-400 transition-colors hover:border-zinc-700 hover:text-zinc-200"
            >
              Clear Nodes
            </button>

            <button
              type="button"
              onClick={handleReset}
              className="rounded-lg border border-zinc-800 bg-zinc-900/70 px-3 py-1.5 font-mono text-xs text-zinc-300 transition-colors hover:border-zinc-700 hover:bg-zinc-800"
            >
              Reset
            </button>
          </div>
        </header>

        {/* Main Workspace Grid */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_390px] xl:grid-cols-[1fr_420px]">
          <div className="flex flex-col gap-3">
            {/* Spawn Node Palette */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {TOOLS.map((tool) => {
                const active = selectedTool === tool.type;
                return (
                  <button
                    key={tool.type}
                    type="button"
                    onClick={() => setSelectedTool(tool.type)}
                    className={`flex flex-col items-start rounded-xl border px-3 py-2 text-left transition-all ${
                      active
                        ? tool.activeClass
                        : "border-zinc-800/90 bg-zinc-900/50 text-zinc-300 hover:border-zinc-700 hover:bg-zinc-900"
                    }`}
                  >
                    <div className="flex items-center gap-2 text-xs font-medium">
                      <span className={`h-2 w-2 rounded-full ${tool.dotClass}`} />
                      <span>{tool.label}</span>
                    </div>
                    <span className="mt-0.5 font-mono text-[10px] text-zinc-500">
                      {tool.hint}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Interactive 2D Simulation Canvas */}
            <EntityCanvas
              simRef={simRef as React.MutableRefObject<AutonomousSimulation>}
              selectedTool={selectedTool}
              isPaused={isPaused}
              onSpawnNode={handleSpawnNode}
              onRemoveNode={handleRemoveNode}
            />
          </div>

          {/* Right-side Live Telemetry & Decision Inspector */}
          <MindInspector state={snapshot} />
        </div>
      </div>
    </main>
  );
}
