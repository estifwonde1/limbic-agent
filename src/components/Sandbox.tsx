"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AutonomousSimulation,
  DEFAULT_SIMULATION_CONFIG,
} from "@/engine/simulation";
import type {
  NodeType,
  SimulationState,
  TuningParams,
  UpbringingArchetype,
  Vec2,
} from "@/engine/types";
import { EntityCanvas } from "./EntityCanvas";
import { MindInspector } from "./MindInspector";

const SPEEDS = [0.5, 1, 2] as const;

export function Sandbox() {
  const simRef = useRef<AutonomousSimulation | null>(null);
  if (simRef.current === null) {
    simRef.current = new AutonomousSimulation();
  }

  const [snapshot, setSnapshot] = useState<SimulationState>(() =>
    simRef.current!.getSnapshot()
  );
  const [selectedTool, setSelectedTool] = useState<NodeType>("art");
  const [isPaused, setIsPaused] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const [memoryRestored, setMemoryRestored] = useState(false);

  const isPausedRef = useRef(isPaused);
  const speedRef = useRef(speed);

  useEffect(() => {
    isPausedRef.current = isPaused;
  }, [isPaused]);

  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);

  // Client-only cross-session hydration from localStorage (avoids SSR hydration mismatch).
  // For fresh sessions without persisted memory, reseed via reset() so every birth is unique.
  useEffect(() => {
    const sim = simRef.current;
    if (!sim) return;
    const res = sim.hydrateFromPersistence();
    if (res.restored) {
      setMemoryRestored(true);
      setSnapshot(sim.getSnapshot());
    } else {
      sim.reset();
      setSnapshot(sim.getSnapshot());
    }

    const handleFlush = () => {
      simRef.current?.flushPersistence();
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        simRef.current?.flushPersistence();
      }
    };

    window.addEventListener("beforeunload", handleFlush);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      window.removeEventListener("beforeunload", handleFlush);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      simRef.current?.flushPersistence();
    };
  }, []);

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

  const handleSelectEntity = useCallback(
    (entityId: string) => {
      if (simRef.current?.selectEntity(entityId)) {
        syncSnapshotNow();
      }
    },
    [syncSnapshotNow]
  );

  const handleSpawnEntity = useCallback(
    (upbringing: UpbringingArchetype) => {
      const created = simRef.current?.spawnEntity(upbringing);
      if (created) {
        syncSnapshotNow();
      }
    },
    [syncSnapshotNow]
  );

  const handleRemoveEntity = useCallback(
    (entityId: string) => {
      if (simRef.current?.removeEntity(entityId)) {
        syncSnapshotNow();
      }
    },
    [syncSnapshotNow]
  );

  const handleUpbringingChange = useCallback(
    (entityId: string, upbringing: UpbringingArchetype) => {
      simRef.current?.setEntityUpbringing(entityId, upbringing);
      syncSnapshotNow();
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

  const handleTuningChange = useCallback(
    (partial: Partial<TuningParams>) => {
      simRef.current?.setTuning(partial);
      syncSnapshotNow();
    },
    [syncSnapshotNow]
  );

  const handleResetTuning = useCallback(() => {
    simRef.current?.resetTuning();
    syncSnapshotNow();
  }, [syncSnapshotNow]);

  const handleWipeMemory = useCallback(() => {
    simRef.current?.wipeMemory();
    setMemoryRestored(false);
    syncSnapshotNow();
  }, [syncSnapshotNow]);

  return (
    <main className="flex h-screen max-h-screen flex-col overflow-hidden bg-zinc-950 text-zinc-100">
      {/* Compact Top Bar */}
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-zinc-800/80 px-4 py-2">
        <div className="flex min-w-0 items-baseline gap-2.5">
          <h1 className="truncate text-sm font-semibold tracking-tight text-zinc-100 sm:text-base">
            Autonomous Mind Sandbox
          </h1>
          <span className="hidden truncate text-[11px] text-zinc-500 md:inline">
            Formative Upbringings · Curiosity &amp; Passions · Social Co-Regulation
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setIsPaused((p) => !p)}
            className="rounded-md border border-zinc-700/80 bg-zinc-900 px-2.5 py-1 font-mono text-[11px] text-zinc-200 transition-colors hover:border-zinc-600 hover:bg-zinc-800"
          >
            {isPaused ? "Resume" : "Pause"}
          </button>

          <div className="flex items-center rounded-md border border-zinc-800 bg-zinc-900/80 p-0.5 font-mono text-[11px]">
            {SPEEDS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSpeed(s)}
                className={`rounded px-1.5 py-0.5 transition-colors ${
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
            className="rounded-md border border-zinc-800 bg-zinc-900/70 px-2.5 py-1 font-mono text-[11px] text-zinc-400 transition-colors hover:border-zinc-700 hover:text-zinc-200"
          >
            Clear
          </button>

          <button
            type="button"
            onClick={handleReset}
            className="rounded-md border border-zinc-800 bg-zinc-900/70 px-2.5 py-1 font-mono text-[11px] text-zinc-300 transition-colors hover:border-zinc-700 hover:bg-zinc-800"
          >
            Reset
          </button>
        </div>
      </header>

      {/* Locked Single-Viewport 12-Column Split */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-hidden p-3 lg:grid-cols-12">
        {/* Left 8 Columns: Full-Height Canvas + Compact Floating Spawn Toolbar */}
        <div className="flex min-h-0 flex-col lg:col-span-8">
          <EntityCanvas
            simRef={simRef as React.MutableRefObject<AutonomousSimulation>}
            selectedTool={selectedTool}
            onSelectTool={setSelectedTool}
            entityCount={snapshot.entities.length}
            maxEntities={DEFAULT_SIMULATION_CONFIG.maxEntities}
            isPaused={isPaused}
            onSpawnNode={handleSpawnNode}
            onRemoveNode={handleRemoveNode}
            onSelectEntity={handleSelectEntity}
            onSpawnEntity={handleSpawnEntity}
          />
        </div>

        {/* Right 4 Columns: Compact Telemetry & Tabbed Mind Inspector */}
        <div className="flex min-h-0 flex-col overflow-hidden lg:col-span-4">
          <MindInspector
            state={snapshot}
            memoryRestored={memoryRestored}
            onSelectEntity={handleSelectEntity}
            onRemoveEntity={handleRemoveEntity}
            onUpbringingChange={handleUpbringingChange}
            onTuningChange={handleTuningChange}
            onResetTuning={handleResetTuning}
            onWipeMemory={handleWipeMemory}
          />
        </div>
      </div>
    </main>
  );
}
