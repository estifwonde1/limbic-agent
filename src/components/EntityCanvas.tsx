"use client";

import React, { useEffect, useRef, useState } from "react";
import { formatActionLabel } from "@/engine/brain";
import type { AutonomousSimulation } from "@/engine/simulation";
import type { NodeType, SimulationState, Vec2, WorldNode } from "@/engine/types";

interface EntityCanvasProps {
  simRef: React.MutableRefObject<AutonomousSimulation>;
  selectedTool: NodeType;
  onSelectTool: (tool: NodeType) => void;
  isPaused: boolean;
  onSpawnNode: (type: NodeType, position: Vec2) => void;
  onRemoveNode: (position: Vec2) => void;
}

const SPAWN_TOOLS: {
  type: NodeType;
  label: string;
  hint: string;
  dotClass: string;
  activeClass: string;
}[] = [
  {
    type: "recharge",
    label: "Recharge",
    hint: "+Energy, -Stress, -Tolerance",
    dotClass: "bg-emerald-400",
    activeClass: "border-emerald-500/60 bg-emerald-500/15 text-emerald-200",
  },
  {
    type: "reward",
    label: "Reward",
    hint: "+Dopamine spike, +Tolerance, Cue lure",
    dotClass: "bg-fuchsia-400",
    activeClass: "border-fuchsia-500/60 bg-fuchsia-500/15 text-fuchsia-200",
  },
  {
    type: "stress",
    label: "Stress",
    hint: "+Stress aura, -Willpower",
    dotClass: "bg-rose-400",
    activeClass: "border-rose-500/60 bg-rose-500/15 text-rose-200",
  },
];

const NODE_COLORS: Record<
  NodeType,
  { core: string; glow: string; ring: string; label: string }
> = {
  recharge: {
    core: "#34d399",
    glow: "rgba(52, 211, 153, 0.22)",
    ring: "rgba(52, 211, 153, 0.45)",
    label: "Recharge",
  },
  reward: {
    core: "#e879f9",
    glow: "rgba(232, 121, 249, 0.24)",
    ring: "rgba(232, 121, 249, 0.48)",
    label: "Reward",
  },
  stress: {
    core: "#fb7185",
    glow: "rgba(251, 113, 133, 0.2)",
    ring: "rgba(251, 113, 133, 0.45)",
    label: "Stress",
  },
};

function drawGrid(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number
): void {
  const step = 32;
  ctx.fillStyle = "rgba(255, 255, 255, 0.055)";
  for (let x = step; x < width; x += step) {
    for (let y = step; y < height; y += step) {
      ctx.fillRect(x - 0.75, y - 0.75, 1.5, 1.5);
    }
  }
}

function drawNode(
  ctx: CanvasRenderingContext2D,
  node: WorldNode,
  time: number,
  isCueHighlighted: boolean
): void {
  const palette = NODE_COLORS[node.type];
  const { x, y } = node.position;
  const pulse = 0.5 + 0.5 * Math.sin(time * (node.type === "stress" ? 3.8 : 2.1));

  // Influence aura
  if (node.type === "stress") {
    const grad = ctx.createRadialGradient(
      x,
      y,
      node.radius * 0.4,
      x,
      y,
      node.influenceRadius
    );
    grad.addColorStop(0, "rgba(251, 113, 133, 0.16)");
    grad.addColorStop(0.65, "rgba(251, 113, 133, 0.05)");
    grad.addColorStop(1, "rgba(251, 113, 133, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, node.influenceRadius, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.strokeStyle = `rgba(251, 113, 133, ${0.18 + pulse * 0.16})`;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    ctx.arc(x, y, node.influenceRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  } else if (node.type === "reward") {
    const cueRadius = node.influenceRadius * (0.76 + pulse * 0.08);
    const grad = ctx.createRadialGradient(x, y, node.radius * 0.5, x, y, cueRadius);
    grad.addColorStop(
      0,
      isCueHighlighted ? "rgba(232, 121, 249, 0.24)" : "rgba(232, 121, 249, 0.14)"
    );
    grad.addColorStop(1, "rgba(232, 121, 249, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, cueRadius, 0, Math.PI * 2);
    ctx.fill();

    // Subtle cue-temptation proximity ring when actively triggering craving
    if (isCueHighlighted) {
      const temptationRange = Math.max(node.influenceRadius * 1.45, 175);
      ctx.save();
      ctx.strokeStyle = `rgba(232, 121, 249, ${0.22 + pulse * 0.22})`;
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.arc(x, y, temptationRange, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  } else {
    const auraRadius = node.influenceRadius * (0.85 + pulse * 0.06);
    const grad = ctx.createRadialGradient(x, y, node.radius * 0.4, x, y, auraRadius);
    grad.addColorStop(0, "rgba(52, 211, 153, 0.13)");
    grad.addColorStop(1, "rgba(52, 211, 153, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, auraRadius, 0, Math.PI * 2);
    ctx.fill();
  }

  // Node body disc
  ctx.fillStyle = "#111116";
  ctx.beginPath();
  ctx.arc(x, y, node.radius, 0, Math.PI * 2);
  ctx.fill();

  // Inner tint
  ctx.fillStyle = palette.glow;
  ctx.beginPath();
  ctx.arc(x, y, node.radius, 0, Math.PI * 2);
  ctx.fill();

  // Outer border ring
  ctx.strokeStyle = palette.ring;
  ctx.lineWidth = isCueHighlighted ? 2 : 1.5;
  ctx.beginPath();
  ctx.arc(x, y, node.radius, 0, Math.PI * 2);
  ctx.stroke();

  // Reward cooldown / charge arc
  if (node.type === "reward" && node.cooldown > 0) {
    const progress = 1 - Math.min(1, node.cooldown / 2.0);
    ctx.strokeStyle = palette.core;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(
      x,
      y,
      node.radius - 3,
      -Math.PI / 2,
      -Math.PI / 2 + progress * Math.PI * 2
    );
    ctx.stroke();
  }

  // Distinct geometric glyph in center
  ctx.save();
  ctx.strokeStyle = palette.core;
  ctx.fillStyle = palette.core;
  ctx.lineWidth = 1.8;
  ctx.lineCap = "round";

  if (node.type === "recharge") {
    ctx.beginPath();
    ctx.moveTo(x - 6, y);
    ctx.lineTo(x + 6, y);
    ctx.moveTo(x, y - 6);
    ctx.lineTo(x, y + 6);
    ctx.stroke();
  } else if (node.type === "reward") {
    const s = 6.5 * (0.7 + 0.3 * node.intensity);
    ctx.beginPath();
    ctx.moveTo(x, y - s);
    ctx.lineTo(x + s, y);
    ctx.lineTo(x, y + s);
    ctx.lineTo(x - s, y);
    ctx.closePath();
    ctx.fill();
  } else {
    const s = 6.5;
    ctx.beginPath();
    ctx.moveTo(x, y - s);
    ctx.lineTo(x + s, y + s * 0.8);
    ctx.lineTo(x - s, y + s * 0.8);
    ctx.closePath();
    ctx.stroke();
  }
  ctx.restore();

  // Minimal label below node
  ctx.fillStyle = "rgba(228, 228, 231, 0.72)";
  ctx.font = "500 10px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.textAlign = "center";
  ctx.fillText(node.label, x, y + node.radius + 14);
}

function drawIntentionLine(
  ctx: CanvasRenderingContext2D,
  from: Vec2,
  to: Vec2,
  color: string,
  dashed: boolean,
  lineWidth: number
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  if (dashed) {
    ctx.setLineDash([5, 5]);
  }
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(to.x, to.y);
  ctx.stroke();

  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(to.x, to.y, 4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function renderSimulation(
  ctx: CanvasRenderingContext2D,
  state: SimulationState,
  hoverPos: Vec2 | null,
  selectedTool: NodeType
): void {
  const { worldWidth, worldHeight, entity, nodes, pulses, time } = state;
  const {
    rational,
    impulse,
    chosen,
    isOverride,
    withdrawalActive,
    cueTemptationActive,
  } = entity.arbitration;

  // Background fill
  ctx.fillStyle = "#09090b";
  ctx.fillRect(0, 0, worldWidth, worldHeight);

  drawGrid(ctx, worldWidth, worldHeight);

  // Draw nodes
  for (const node of nodes) {
    const isCueHighlighted =
      cueTemptationActive &&
      node.type === "reward" &&
      impulse.targetNodeId === node.id;
    drawNode(ctx, node, time, isCueHighlighted);
  }

  // Draw motion trail colored by which mind was in control
  if (entity.trail.length > 1) {
    ctx.save();
    ctx.lineCap = "round";
    for (let i = 1; i < entity.trail.length; i++) {
      const prev = entity.trail[i - 1];
      const curr = entity.trail[i];
      const alpha = (i / entity.trail.length) * 0.52;
      ctx.strokeStyle =
        curr.activeMind === "impulse"
          ? `rgba(232, 121, 249, ${alpha})`
          : `rgba(52, 211, 153, ${alpha})`;
      ctx.lineWidth = 1.5 + (i / entity.trail.length) * 2;
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(curr.x, curr.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Draw dual intention vectors
  if (rational.targetPosition) {
    drawIntentionLine(
      ctx,
      entity.position,
      rational.targetPosition,
      isOverride ? "rgba(52, 211, 153, 0.36)" : "rgba(52, 211, 153, 0.55)",
      true,
      isOverride ? 1.25 : 1.5
    );
  }

  if (isOverride && chosen.targetPosition) {
    const pulseAlpha = 0.62 + 0.28 * Math.sin(time * 7);
    drawIntentionLine(
      ctx,
      entity.position,
      chosen.targetPosition,
      `rgba(232, 121, 249, ${pulseAlpha})`,
      false,
      2
    );
  }

  // Draw Entity
  const { x, y } = entity.position;
  const activeColor = isOverride ? "#e879f9" : "#34d399";
  const haloColor = isOverride
    ? "rgba(232, 121, 249, 0.25)"
    : "rgba(52, 211, 153, 0.22)";

  // Withdrawal agitation ring
  if (withdrawalActive) {
    const jitter = Math.sin(time * 18) * 1.5;
    ctx.strokeStyle = "rgba(251, 113, 133, 0.55)";
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.arc(x, y, entity.radius + 11 + jitter, 0, Math.PI * 2);
    ctx.stroke();
  } else if (entity.drives.boredom >= 65) {
    // Subtle violet restlessness ring when highly bored
    const drift = Math.sin(time * 8) * 1.2;
    ctx.strokeStyle = "rgba(167, 139, 250, 0.45)";
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(x, y, entity.radius + 9 + drift, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Soft outer aura
  const aura = ctx.createRadialGradient(
    x,
    y,
    entity.radius * 0.4,
    x,
    y,
    entity.radius + 18
  );
  aura.addColorStop(0, haloColor);
  aura.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(x, y, entity.radius + 18, 0, Math.PI * 2);
  ctx.fill();

  // Entity core disc
  ctx.fillStyle = "#18181b";
  ctx.beginPath();
  ctx.arc(x, y, entity.radius, 0, Math.PI * 2);
  ctx.fill();

  // Energy arc around rim
  const energyAngle = (entity.drives.energy / 100) * Math.PI * 2;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(x, y, entity.radius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = activeColor;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(x, y, entity.radius, -Math.PI / 2, -Math.PI / 2 + energyAngle);
  ctx.stroke();

  // Heading indicator chevron
  const hx = x + Math.cos(entity.heading) * (entity.radius * 0.62);
  const hy = y + Math.sin(entity.heading) * (entity.radius * 0.62);
  ctx.fillStyle = activeColor;
  ctx.beginPath();
  ctx.arc(hx, hy, 3, 0, Math.PI * 2);
  ctx.fill();

  // Floating status pill above entity
  const tagText = `${isOverride ? "OVERRIDE" : "RATIONAL"} · ${formatActionLabel(
    chosen.action
  ).toUpperCase()}`;
  ctx.font = "600 10px ui-monospace, SFMono-Regular, Menlo, monospace";
  const textWidth = ctx.measureText(tagText).width;
  const pillW = textWidth + 14;
  const pillH = 19;
  const pillX = Math.max(8, Math.min(worldWidth - pillW - 8, x - pillW / 2));
  const pillY = Math.max(48, y - entity.radius - 28);

  ctx.fillStyle = "rgba(9, 9, 11, 0.86)";
  ctx.strokeStyle = isOverride
    ? "rgba(232, 121, 249, 0.55)"
    : "rgba(52, 211, 153, 0.45)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(pillX, pillY, pillW, pillH, 5);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = activeColor;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(tagText, pillX + pillW / 2, pillY + pillH / 2 + 0.5);
  ctx.textBaseline = "alphabetic";

  // Floating event pulses
  for (const p of pulses) {
    const alpha = Math.max(0, Math.min(1, p.ttl / p.maxTtl));
    let color = `rgba(228, 228, 231, ${alpha})`;
    if (p.kind === "recharge") color = `rgba(52, 211, 153, ${alpha})`;
    else if (p.kind === "reward" || p.kind === "override")
      color = `rgba(232, 121, 249, ${alpha})`;
    else if (p.kind === "stress" || p.kind === "withdrawal")
      color = `rgba(251, 113, 133, ${alpha})`;
    else if (p.kind === "boredom") color = `rgba(167, 139, 250, ${alpha})`;

    ctx.font = "600 11px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.fillText(p.text, p.x, p.y);
  }

  // Hover spawn preview reticle
  if (hoverPos) {
    const palette = NODE_COLORS[selectedTool];
    ctx.save();
    ctx.strokeStyle = palette.ring;
    ctx.lineWidth = 1.25;
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.arc(hoverPos.x, hoverPos.y, 24, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = palette.core;
    ctx.beginPath();
    ctx.arc(hoverPos.x, hoverPos.y, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

export function EntityCanvas({
  simRef,
  selectedTool,
  onSelectTool,
  isPaused,
  onSpawnNode,
  onRemoveNode,
}: EntityCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hoverPosRef = useRef<Vec2 | null>(null);
  const selectedToolRef = useRef<NodeType>(selectedTool);
  const [dimensions, setDimensions] = useState({ width: 880, height: 560 });

  useEffect(() => {
    selectedToolRef.current = selectedTool;
  }, [selectedTool]);

  // Keep canvas & world dimensions synchronized with container
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const width = Math.max(300, Math.floor(rect.width));
      const height = Math.max(240, Math.floor(rect.height));
      setDimensions({ width, height });
      simRef.current.resizeWorld(width, height);
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, [simRef]);

  // Continuous 60fps canvas render loop
  useEffect(() => {
    let rafId = 0;

    const draw = () => {
      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = window.devicePixelRatio || 1;
        const targetW = Math.floor(dimensions.width * dpr);
        const targetH = Math.floor(dimensions.height * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }

        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);
          renderSimulation(
            ctx,
            simRef.current.getState(),
            hoverPosRef.current,
            selectedToolRef.current
          );
          ctx.restore();
        }
      }
      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, [dimensions, simRef]);

  const getPointerPos = (e: React.MouseEvent<HTMLCanvasElement>): Vec2 => {
    const rect = e.currentTarget.getBoundingClientRect();
    const state = simRef.current.getState();
    return {
      x: ((e.clientX - rect.left) / rect.width) * state.worldWidth,
      y: ((e.clientY - rect.top) / rect.height) * state.worldHeight,
    };
  };

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const pos = getPointerPos(e);
    if (e.shiftKey) {
      onRemoveNode(pos);
      return;
    }
    onSpawnNode(selectedTool, pos);
  };

  const handleContextMenu = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const pos = getPointerPos(e);
    onRemoveNode(pos);
  };

  return (
    <div
      ref={containerRef}
      className="relative h-full min-h-[240px] w-full flex-1 overflow-hidden rounded-xl border border-zinc-800/90 bg-zinc-950"
    >
      <canvas
        ref={canvasRef}
        style={{ width: dimensions.width, height: dimensions.height }}
        className="block h-full w-full cursor-crosshair select-none"
        onClick={handleClick}
        onContextMenu={handleContextMenu}
        onMouseMove={(e) => {
          hoverPosRef.current = getPointerPos(e);
        }}
        onMouseLeave={() => {
          hoverPosRef.current = null;
        }}
      />

      {/* Compact Floating Spawn Toolbar */}
      <div className="absolute left-3 top-3 z-10 flex items-center gap-1 rounded-lg border border-zinc-800/90 bg-zinc-950/85 p-1 shadow-lg backdrop-blur-md">
        <span className="hidden px-1.5 font-mono text-[10px] uppercase tracking-wider text-zinc-500 sm:inline">
          Spawn
        </span>
        {SPAWN_TOOLS.map((tool) => {
          const active = selectedTool === tool.type;
          return (
            <button
              key={tool.type}
              type="button"
              title={`${tool.label}: ${tool.hint}`}
              onClick={() => onSelectTool(tool.type)}
              className={`flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                active
                  ? tool.activeClass
                  : "border-transparent bg-transparent text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"
              }`}
            >
              <span className={`h-2 w-2 rounded-full ${tool.dotClass}`} />
              <span>{tool.label}</span>
            </button>
          );
        })}
      </div>

      {/* Minimal Legend Overlay */}
      <div className="pointer-events-none absolute bottom-3 left-3 z-10 flex flex-wrap items-center gap-3 rounded-lg border border-zinc-800/80 bg-zinc-950/85 px-2.5 py-1 text-[10px] text-zinc-400 backdrop-blur-sm">
        <span className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          Rational
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-fuchsia-400" />
          Impulse
        </span>
        <span className="hidden text-zinc-500 sm:inline">
          Click to spawn · Right-click to remove
        </span>
      </div>

      {isPaused && (
        <div className="pointer-events-none absolute right-3 top-3 z-10 rounded-md border border-zinc-700/80 bg-zinc-900/90 px-2 py-0.5 font-mono text-[10px] tracking-wider text-zinc-300">
          PAUSED
        </div>
      )}
    </div>
  );
}
