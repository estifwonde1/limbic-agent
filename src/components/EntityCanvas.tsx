"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  distance,
  DOMAIN_SPECS,
  formatActionLabel,
  SKILL_CORE_PASSION_THRESHOLD,
  SKILL_FLOW_THRESHOLD,
  UPBRINGING_ORDER,
  UPBRINGING_PROFILES,
} from "@/engine/brain";
import type { AutonomousSimulation } from "@/engine/simulation";
import type {
  EmotionalHotspot,
  Entity,
  NodeMemoryEntry,
  NodeType,
  PassionDomain,
  SimulationState,
  SocialLink,
  UpbringingArchetype,
  Vec2,
  WorldNode,
} from "@/engine/types";

interface EntityCanvasProps {
  simRef: React.MutableRefObject<AutonomousSimulation>;
  selectedTool: NodeType;
  onSelectTool: (tool: NodeType) => void;
  entityCount: number;
  maxEntities: number;
  isPaused: boolean;
  onSpawnNode: (type: NodeType, position: Vec2) => void;
  onRemoveNode: (position: Vec2) => void;
  onSelectEntity: (entityId: string) => void;
  onSpawnEntity: (upbringing: UpbringingArchetype) => void;
}

const CORE_TOOLS: {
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
    label: "Cheap DA",
    hint: "Cheap Dopamine: +DA spike, +Tolerance, Cue lure",
    dotClass: "bg-fuchsia-400",
    activeClass: "border-fuchsia-500/60 bg-fuchsia-500/15 text-fuchsia-200",
  },
  {
    type: "chaotic",
    label: "Familiar",
    hint: "Masked trigger: alluring aura, delayed stress spike",
    dotClass: "bg-amber-400",
    activeClass: "border-amber-500/60 bg-amber-500/15 text-amber-200",
  },
];

const DOMAIN_TOOLS: {
  type: PassionDomain;
  label: string;
  hint: string;
  dotClass: string;
  activeClass: string;
}[] = [
  {
    type: "art",
    label: "Art",
    hint: "Domain Node: Art mastery (<20 frustration, >=35 Flow, >=60 Core Passion)",
    dotClass: "bg-orange-400",
    activeClass: "border-orange-500/60 bg-orange-500/15 text-orange-200",
  },
  {
    type: "science",
    label: "Science",
    hint: "Domain Node: Science mastery (<20 frustration, >=35 Flow, >=60 Core Passion)",
    dotClass: "bg-sky-400",
    activeClass: "border-sky-500/60 bg-sky-500/15 text-sky-200",
  },
  {
    type: "rhythm",
    label: "Rhythm",
    hint: "Domain Node: Rhythm mastery (<20 frustration, >=35 Flow, >=60 Core Passion)",
    dotClass: "bg-violet-400",
    activeClass: "border-violet-500/60 bg-violet-500/15 text-violet-200",
  },
];

const UPBRINGING_DOT: Record<UpbringingArchetype, string> = {
  secure: "bg-emerald-400",
  chaotic: "bg-amber-400",
  avoidant: "bg-sky-400",
  strict: "bg-rose-400",
};

const UPBRINGING_HEX: Record<UpbringingArchetype, string> = {
  secure: "#34d399",
  chaotic: "#fbbf24",
  avoidant: "#38bdf8",
  strict: "#fb7185",
};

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
    label: "Cheap DA",
  },
  chaotic: {
    core: "#fbbf24",
    glow: "rgba(251, 191, 36, 0.22)",
    ring: "rgba(251, 191, 36, 0.52)",
    label: "Familiar",
  },
  art: {
    core: "#fb923c",
    glow: "rgba(251, 146, 60, 0.22)",
    ring: "rgba(251, 146, 60, 0.52)",
    label: "Art",
  },
  science: {
    core: "#38bdf8",
    glow: "rgba(56, 189, 248, 0.22)",
    ring: "rgba(56, 189, 248, 0.52)",
    label: "Science",
  },
  rhythm: {
    core: "#a78bfa",
    glow: "rgba(167, 139, 250, 0.22)",
    ring: "rgba(167, 139, 250, 0.52)",
    label: "Rhythm",
  },
};

function drawGrid(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number
): void {
  const step = 32;
  ctx.fillStyle = "rgba(255, 255, 255, 0.05)";
  for (let x = step; x < width; x += step) {
    for (let y = step; y < height; y += step) {
      ctx.fillRect(x - 0.75, y - 0.75, 1.5, 1.5);
    }
  }
}

/**
 * Renders the selected entity's spatial emotional memory hotspots on the world floor:
 * - Negative somatic imprints (from bad crashes/traps): faint crimson unease stain
 * - Positive creative anchors (from Flow states): soft warm teal-gold glow
 */
function drawEmotionalHotspots(
  ctx: CanvasRenderingContext2D,
  hotspots: EmotionalHotspot[],
  time: number
): void {
  if (hotspots.length === 0) return;

  for (const h of hotspots) {
    if (h.intensity <= 0.04) continue;
    const breathe = 0.94 + 0.06 * Math.sin(time * (h.valence < 0 ? 2.4 : 1.3) + h.x * 0.02);
    const r = h.radius * breathe;

    ctx.save();
    if (h.valence < 0) {
      // Negative somatic crash imprint
      const grad = ctx.createRadialGradient(h.x, h.y, r * 0.12, h.x, h.y, r);
      grad.addColorStop(0, `rgba(244, 63, 94, ${h.intensity * 0.17})`);
      grad.addColorStop(0.55, `rgba(225, 29, 72, ${h.intensity * 0.08})`);
      grad.addColorStop(1, "rgba(244, 63, 94, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(h.x, h.y, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(251, 113, 133, ${h.intensity * 0.24})`;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 6]);
      ctx.beginPath();
      ctx.arc(h.x, h.y, r * 0.62, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      if (h.intensity > 0.3) {
        ctx.fillStyle = `rgba(253, 164, 175, ${Math.min(0.48, h.intensity * 0.55)})`;
        ctx.font = "500 8.5px ui-monospace, SFMono-Regular, Menlo, monospace";
        ctx.textAlign = "center";
        ctx.fillText("somatic unease", h.x, h.y + r * 0.62 + 10);
      }
    } else {
      // Warm creative Flow anchor
      const grad = ctx.createRadialGradient(h.x, h.y, r * 0.1, h.x, h.y, r);
      grad.addColorStop(0, `rgba(45, 212, 191, ${h.intensity * 0.16})`);
      grad.addColorStop(0.5, `rgba(251, 191, 36, ${h.intensity * 0.08})`);
      grad.addColorStop(1, "rgba(45, 212, 191, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(h.x, h.y, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(94, 234, 212, ${h.intensity * 0.22})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(h.x, h.y, r * 0.58, 0, Math.PI * 2);
      ctx.stroke();

      if (h.intensity > 0.3) {
        ctx.fillStyle = `rgba(153, 246, 228, ${Math.min(0.45, h.intensity * 0.5)})`;
        ctx.font = "500 8.5px ui-monospace, SFMono-Regular, Menlo, monospace";
        ctx.textAlign = "center";
        ctx.fillText("flow anchor", h.x, h.y + r * 0.58 + 10);
      }
    }
    ctx.restore();
  }
}

function drawNode(
  ctx: CanvasRenderingContext2D,
  node: WorldNode,
  time: number,
  isCueHighlighted: boolean,
  isAllureHighlighted: boolean,
  isFlowTarget: boolean,
  memory: NodeMemoryEntry | undefined
): void {
  const palette = NODE_COLORS[node.type];
  const { x, y } = node.position;
  const pulse =
    0.5 + 0.5 * Math.sin(time * (node.type === "chaotic" ? 2.6 : 2.1));
  const isFlaggedTrap = Boolean(memory?.flaggedAsTrap);

  // Ambient aura
  if (node.type === "chaotic") {
    const allureRadius = node.influenceRadius * (0.92 + pulse * 0.08);
    const grad = ctx.createRadialGradient(
      x,
      y,
      node.radius * 0.35,
      x,
      y,
      allureRadius
    );
    grad.addColorStop(
      0,
      isAllureHighlighted
        ? "rgba(251, 191, 36, 0.25)"
        : "rgba(251, 191, 36, 0.15)"
    );
    grad.addColorStop(
      0.55,
      isFlaggedTrap
        ? "rgba(251, 113, 133, 0.08)"
        : "rgba(245, 158, 11, 0.07)"
    );
    grad.addColorStop(1, "rgba(251, 191, 36, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, allureRadius, 0, Math.PI * 2);
    ctx.fill();

    if (isAllureHighlighted) {
      const wavePhase = (time * 0.75) % 1;
      const waveR =
        node.radius + wavePhase * (node.influenceRadius - node.radius);
      ctx.save();
      ctx.strokeStyle = `rgba(251, 191, 36, ${(1 - wavePhase) * 0.38})`;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(x, y, waveR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (isFlaggedTrap) {
      ctx.save();
      ctx.strokeStyle = `rgba(251, 113, 133, ${0.32 + pulse * 0.22})`;
      ctx.lineWidth = 1.3;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.arc(x, y, node.influenceRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.save();
      ctx.strokeStyle = `rgba(251, 191, 36, ${0.14 + pulse * 0.12})`;
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 6]);
      ctx.beginPath();
      ctx.arc(x, y, node.influenceRadius * 0.88, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  } else if (node.type === "reward") {
    const cueRadius = node.influenceRadius * (0.76 + pulse * 0.08);
    const grad = ctx.createRadialGradient(
      x,
      y,
      node.radius * 0.5,
      x,
      y,
      cueRadius
    );
    grad.addColorStop(
      0,
      isCueHighlighted
        ? "rgba(232, 121, 249, 0.24)"
        : "rgba(232, 121, 249, 0.14)"
    );
    grad.addColorStop(1, "rgba(232, 121, 249, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, cueRadius, 0, Math.PI * 2);
    ctx.fill();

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
  } else if (node.type === "recharge") {
    const auraRadius = node.influenceRadius * (0.85 + pulse * 0.06);
    const grad = ctx.createRadialGradient(
      x,
      y,
      node.radius * 0.4,
      x,
      y,
      auraRadius
    );
    grad.addColorStop(0, "rgba(52, 211, 153, 0.13)");
    grad.addColorStop(1, "rgba(52, 211, 153, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, auraRadius, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Domain Nodes (Art, Science, Rhythm)
    const auraRadius = node.influenceRadius * (0.82 + pulse * 0.08);
    const grad = ctx.createRadialGradient(
      x,
      y,
      node.radius * 0.3,
      x,
      y,
      auraRadius
    );
    const rgb =
      node.type === "art"
        ? "251, 146, 60"
        : node.type === "science"
          ? "56, 189, 248"
          : "167, 139, 250";
    grad.addColorStop(0, `rgba(${rgb}, ${isFlowTarget ? 0.24 : 0.14})`);
    grad.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, auraRadius, 0, Math.PI * 2);
    ctx.fill();

    if (isFlowTarget) {
      const wave = (time * 0.65) % 1;
      ctx.save();
      ctx.strokeStyle = `rgba(${rgb}, ${(1 - wave) * 0.45})`;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(x, y, node.radius + wave * 42, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Node body disc
  ctx.fillStyle = "#111116";
  ctx.beginPath();
  ctx.arc(x, y, node.radius, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = palette.glow;
  ctx.beginPath();
  ctx.arc(x, y, node.radius, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = isFlaggedTrap
    ? "rgba(251, 113, 133, 0.78)"
    : isFlowTarget
      ? palette.core
      : palette.ring;
  ctx.lineWidth =
    isCueHighlighted || isAllureHighlighted || isFlaggedTrap || isFlowTarget
      ? 2
      : 1.5;
  ctx.beginPath();
  ctx.arc(x, y, node.radius, 0, Math.PI * 2);
  ctx.stroke();

  // Cooldown arc for reward & chaotic nodes
  if ((node.type === "reward" || node.type === "chaotic") && node.cooldown > 0) {
    const maxCd = node.type === "reward" ? 2.0 : 3.5;
    const progress = 1 - Math.min(1, node.cooldown / maxCd);
    ctx.strokeStyle = palette.core;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(
      x,
      y,
      node.radius - 3.5,
      -Math.PI / 2,
      -Math.PI / 2 + progress * Math.PI * 2
    );
    ctx.stroke();
  }

  // Distinct geometric glyph
  ctx.save();
  ctx.strokeStyle = palette.core;
  ctx.fillStyle = palette.core;
  ctx.lineWidth = 1.7;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (node.type === "recharge") {
    ctx.beginPath();
    ctx.moveTo(x - 6, y);
    ctx.lineTo(x + 6, y);
    ctx.moveTo(x, y - 6);
    ctx.lineTo(x, y + 6);
    ctx.stroke();
  } else if (node.type === "reward") {
    const s = 6.2 * (0.7 + 0.3 * node.intensity);
    ctx.beginPath();
    ctx.moveTo(x, y - s);
    ctx.lineTo(x + s, y);
    ctx.lineTo(x, y + s);
    ctx.lineTo(x - s, y);
    ctx.closePath();
    ctx.fill();
  } else if (node.type === "chaotic") {
    const angle = time * 1.8;
    ctx.beginPath();
    ctx.arc(x, y, 6.8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = isFlaggedTrap ? "#fb7185" : "#fde68a";
    ctx.beginPath();
    ctx.arc(
      x + Math.cos(angle) * 6.8,
      y + Math.sin(angle) * 6.8,
      1.9,
      0,
      Math.PI * 2
    );
    ctx.fill();
  } else if (node.type === "art") {
    // Harmonious overlapping prism triangles
    const rot = time * 0.4;
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      const a = rot + (i * Math.PI * 2) / 3 - Math.PI / 2;
      const px = x + Math.cos(a) * 7.2;
      const py = y + Math.sin(a) * 7.2;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();

    ctx.fillStyle = "#f472b6";
    ctx.beginPath();
    ctx.arc(x, y, 2.3, 0, Math.PI * 2);
    ctx.fill();
  } else if (node.type === "science") {
    // Analytical node-link triangle + center vertex
    const pts = [
      { x: x, y: y - 7 },
      { x: x + 6.5, y: y + 4.5 },
      { x: x - 6.5, y: y + 4.5 },
    ];
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    ctx.lineTo(pts[1].x, pts[1].y);
    ctx.lineTo(pts[2].x, pts[2].y);
    ctx.closePath();
    ctx.stroke();
    for (const p of pts) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (node.type === "rhythm") {
    // Steady concentric harmonic rings
    const rPulse = 1 + 0.14 * Math.sin(time * 3.14);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(x, y, 7.2 * rPulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, 3.6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, 1.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Label below node
  ctx.fillStyle = "rgba(228, 228, 231, 0.74)";
  ctx.font = "500 10px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.textAlign = "center";
  ctx.fillText(node.label, x, y + node.radius + 13);

  // Hindsight status tag below Familiar / Chaotic nodes (for selected entity)
  if (node.type === "chaotic" && memory) {
    if (memory.flaggedAsTrap) {
      const tag = `TRAP (${memory.painfulContacts})`;
      ctx.font = "600 9px ui-monospace, SFMono-Regular, Menlo, monospace";
      const tw = ctx.measureText(tag).width;
      const pw = tw + 10;
      const ph = 14;
      const px = x - pw / 2;
      const py = y + node.radius + 17;

      ctx.fillStyle = "rgba(24, 9, 14, 0.88)";
      ctx.strokeStyle = "rgba(251, 113, 133, 0.65)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(px, py, pw, ph, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#fda4af";
      ctx.textBaseline = "middle";
      ctx.fillText(tag, x, py + ph / 2 + 0.5);
      ctx.textBaseline = "alphabetic";
    } else if (memory.painfulContacts === 1) {
      ctx.fillStyle = "rgba(251, 191, 36, 0.72)";
      ctx.font = "500 9px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillText("1/2 hits", x, y + node.radius + 24);
    }
  }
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
  ctx.arc(to.x, to.y, 3.8, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawSocialLinks(
  ctx: CanvasRenderingContext2D,
  entities: Entity[],
  links: SocialLink[],
  time: number
): void {
  if (links.length === 0) return;
  const byId = new Map<string, Entity>();
  for (const e of entities) byId.set(e.id, e);

  for (const link of links) {
    const a = byId.get(link.fromId);
    const b = byId.get(link.toId);
    if (!a || !b) continue;

    ctx.save();
    if (link.kind === "co_regulate") {
      // Calm undulating emerald co-regulation thread
      ctx.strokeStyle = `rgba(52, 211, 153, ${0.18 + link.strength * 0.32})`;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(a.position.x, a.position.y);
      ctx.lineTo(b.position.x, b.position.y);
      ctx.stroke();
    } else if (link.kind === "crowded") {
      ctx.strokeStyle = `rgba(56, 189, 248, ${0.16 + link.strength * 0.28})`;
      ctx.lineWidth = 1.1;
      ctx.setLineDash([2, 5]);
      ctx.beginPath();
      ctx.moveTo(a.position.x, a.position.y);
      ctx.lineTo(b.position.x, b.position.y);
      ctx.stroke();
    } else if (link.kind === "stress_pull") {
      const pulse = 0.5 + 0.5 * Math.sin(time * 6);
      ctx.strokeStyle = `rgba(251, 191, 36, ${0.22 + link.strength * 0.25 + pulse * 0.14})`;
      ctx.lineWidth = 1.35;
      ctx.beginPath();
      ctx.moveTo(a.position.x, a.position.y);
      ctx.lineTo(b.position.x, b.position.y);
      ctx.stroke();
    } else {
      ctx.strokeStyle = `rgba(251, 113, 133, ${0.14 + link.strength * 0.2})`;
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 4]);
      ctx.beginPath();
      ctx.moveTo(a.position.x, a.position.y);
      ctx.lineTo(b.position.x, b.position.y);
      ctx.stroke();
    }
    ctx.restore();
  }
}

/**
 * Renders subtle visual signatures based on an entity's dominant passion:
 * - Art: harmonious colored geometric trails (facets/diamonds/triangles along motion trail)
 * - Science: crisp analytical node-link constellation lines to nearby nodes & vertices
 * - Rhythm: steady calming concentric harmonic pulse rings
 */
function drawPassionSignature(
  ctx: CanvasRenderingContext2D,
  entity: Entity,
  nodes: WorldNode[],
  entities: Entity[],
  time: number
): void {
  const passion = entity.corePassion ?? entity.dominantPassion;
  if (!passion) return;

  const skill = entity.skills[passion];
  if (skill < 20) return;

  // Intensity ramps smoothly from 20 -> 35 (Flow) -> 60+ (Core Passion)
  const masteryNorm = Math.min(1, (skill - 18) / 48);
  const flowBoost = entity.inFlowState && entity.flowDomain === passion ? 1.35 : 1.0;
  const strength = Math.min(1, masteryNorm * flowBoost);

  ctx.save();

  if (passion === "art") {
    // Harmonious colored geometric trails (coral, rose, gold, teal harmony)
    const artPalette = [
      [251, 146, 60], // coral-orange
      [244, 114, 182], // rose
      [251, 191, 36], // warm gold
      [45, 212, 191], // soft teal
    ];
    const trail = entity.trail;
    for (let i = 4; i < trail.length; i += 5) {
      const pt = trail[i];
      const frac = i / trail.length;
      const col = artPalette[Math.floor(i / 5) % artPalette.length];
      const alpha = frac * 0.42 * strength;
      const size = (2.8 + frac * 4.4) * (0.75 + 0.35 * strength);
      const rot = time * 0.7 + i * 0.35;

      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.rotate(rot);
      ctx.strokeStyle = `rgba(${col[0]}, ${col[1]}, ${col[2]}, ${alpha})`;
      ctx.fillStyle = `rgba(${col[0]}, ${col[1]}, ${col[2]}, ${alpha * 0.28})`;
      ctx.lineWidth = 1.1;

      if ((i / 5) % 2 === 0) {
        // Geometric diamond facet
        ctx.beginPath();
        ctx.moveTo(0, -size);
        ctx.lineTo(size * 0.75, 0);
        ctx.lineTo(0, size);
        ctx.lineTo(-size * 0.75, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        // Harmonious triangle
        ctx.beginPath();
        for (let k = 0; k < 3; k++) {
          const a = (k * Math.PI * 2) / 3 - Math.PI / 2;
          const vx = Math.cos(a) * size;
          const vy = Math.sin(a) * size;
          if (k === 0) ctx.moveTo(vx, vy);
          else ctx.lineTo(vx, vy);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  } else if (passion === "science") {
    // Crisp analytical node-link lines connecting entity to nearest nodes & peers
    const anchors: Array<{ pos: Vec2; d: number }> = [];
    const maxRange = 210 + strength * 80;

    for (const node of nodes) {
      const d = distance(entity.position, node.position);
      if (d <= maxRange && d > 18) {
        anchors.push({ pos: node.position, d });
      }
    }
    for (const peer of entities) {
      if (peer.id === entity.id) continue;
      const d = distance(entity.position, peer.position);
      if (d <= maxRange * 0.85 && d > 20) {
        anchors.push({ pos: peer.position, d });
      }
    }
    anchors.sort((a, b) => a.d - b.d);
    const linked = anchors.slice(0, skill >= SKILL_CORE_PASSION_THRESHOLD ? 3 : 2);

    for (const target of linked) {
      const prox = 1 - target.d / maxRange;
      const alpha = (0.14 + prox * 0.28) * strength;
      ctx.strokeStyle = `rgba(56, 189, 248, ${alpha})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(entity.position.x, entity.position.y);
      ctx.lineTo(target.pos.x, target.pos.y);
      ctx.stroke();

      // Analytical midpoint vertex tick
      const mx = (entity.position.x + target.pos.x) * 0.5;
      const my = (entity.position.y + target.pos.y) * 0.5;
      ctx.strokeStyle = `rgba(125, 211, 252, ${alpha * 1.25})`;
      ctx.strokeRect(mx - 2, my - 2, 4, 4);
    }

    // Triangulation chord between first two linked anchors
    if (linked.length >= 2) {
      ctx.strokeStyle = `rgba(56, 189, 248, ${0.12 * strength})`;
      ctx.lineWidth = 0.85;
      ctx.setLineDash([2, 4]);
      ctx.beginPath();
      ctx.moveTo(linked[0].pos.x, linked[0].pos.y);
      ctx.lineTo(linked[1].pos.x, linked[1].pos.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Subtle rotating geometric precision brackets around entity
    if (skill >= SKILL_FLOW_THRESHOLD) {
      const r = entity.radius + 9;
      const rot = time * 0.55;
      ctx.strokeStyle = `rgba(56, 189, 248, ${0.32 * strength})`;
      ctx.lineWidth = 1.1;
      for (let i = 0; i < 4; i++) {
        const a = rot + (i * Math.PI) / 2;
        ctx.beginPath();
        ctx.arc(entity.position.x, entity.position.y, r, a - 0.18, a + 0.18);
        ctx.stroke();
      }
    }
  } else if (passion === "rhythm") {
    // Steady calming concentric pulse rings synced to a calm even tempo
    const ringCount = skill >= SKILL_CORE_PASSION_THRESHOLD ? 3 : 2;
    const tempo = 0.42; // calm steady BPM-like cycle
    const maxRingR = entity.radius + 26 + strength * 26;

    for (let i = 0; i < ringCount; i++) {
      const phase = (time * tempo + i / ringCount) % 1;
      const r = entity.radius + 4 + phase * (maxRingR - entity.radius - 4);
      const fade = Math.sin(phase * Math.PI);
      const alpha = fade * 0.38 * strength;

      ctx.strokeStyle = `rgba(167, 139, 250, ${alpha})`;
      ctx.lineWidth = 1.2 + (1 - phase) * 0.8;
      ctx.beginPath();
      ctx.arc(entity.position.x, entity.position.y, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  ctx.restore();
}

function drawEntity(
  ctx: CanvasRenderingContext2D,
  entity: Entity,
  isSelected: boolean,
  isHovered: boolean,
  time: number,
  worldWidth: number
): void {
  const {
    rational,
    impulse,
    chosen,
    isOverride,
    withdrawalActive,
    patternTensionActive,
    flowActive,
    flowDomain,
  } = entity.arbitration;

  // Motion trail colored by mind / Flow State
  if (entity.trail.length > 1) {
    ctx.save();
    ctx.lineCap = "round";
    for (let i = 1; i < entity.trail.length; i++) {
      const prev = entity.trail[i - 1];
      const curr = entity.trail[i];
      const alpha = (i / entity.trail.length) * (isSelected ? 0.5 : 0.3);
      if (curr.inFlow && curr.domain) {
        const rgb =
          curr.domain === "art"
            ? "251, 146, 60"
            : curr.domain === "science"
              ? "56, 189, 248"
              : "167, 139, 250";
        ctx.strokeStyle = `rgba(${rgb}, ${alpha * 1.15})`;
      } else {
        ctx.strokeStyle =
          curr.activeMind === "impulse"
            ? `rgba(232, 121, 249, ${alpha})`
            : `rgba(52, 211, 153, ${alpha})`;
      }
      ctx.lineWidth = (isSelected ? 1.5 : 1.1) + (i / entity.trail.length) * 1.6;
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(curr.x, curr.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Intention lines & Inner Conflict visualization
  const chasingChaotic =
    chosen.action === "seek_chaotic" || chosen.action === "engage_chaotic";
  const isHesitating = entity.hesitation.active;
  const deviatingToImpulse =
    isOverride &&
    Boolean(rational.targetPosition) &&
    Boolean(chosen.targetPosition) &&
    (rational.targetNodeId !== chosen.targetNodeId ||
      rational.action !== chosen.action);

  if (isSelected) {
    if (isHesitating && rational.targetPosition && impulse.targetPosition) {
      // During hesitation micro-state, alternate emphasis between both competing targets
      const sway = 0.5 + 0.5 * Math.sin(entity.hesitation.phase);
      drawIntentionLine(
        ctx,
        entity.position,
        rational.targetPosition,
        `rgba(52, 211, 153, ${0.28 + (1 - sway) * 0.42})`,
        true,
        1.5
      );
      drawIntentionLine(
        ctx,
        entity.position,
        impulse.targetPosition,
        `rgba(232, 121, 249, ${0.28 + sway * 0.42})`,
        true,
        1.5
      );
    } else if (rational.targetPosition) {
      const ratColor =
        flowActive && flowDomain
          ? DOMAIN_SPECS[flowDomain].color
          : isOverride
            ? "rgba(52, 211, 153, 0.44)"
            : "rgba(52, 211, 153, 0.56)";
      drawIntentionLine(
        ctx,
        entity.position,
        rational.targetPosition,
        ratColor,
        true,
        isOverride ? 1.35 : 1.5
      );
    }

    if (!isHesitating && isOverride && chosen.targetPosition) {
      const pulseAlpha = 0.65 + 0.28 * Math.sin(time * 7);
      const overrideStroke = chasingChaotic
        ? `rgba(251, 191, 36, ${pulseAlpha})`
        : chosen.action === "social_drift"
          ? `rgba(56, 189, 248, ${pulseAlpha})`
          : `rgba(232, 121, 249, ${pulseAlpha})`;
      drawIntentionLine(
        ctx,
        entity.position,
        chosen.targetPosition,
        overrideStroke,
        false,
        2.0
      );

      // Subtle label on the faint dashed Rational line so the inner conflict gap is self-evident
      if (deviatingToImpulse && rational.targetPosition) {
        const ratDist = distance(entity.position, rational.targetPosition);
        if (ratDist > 58) {
          const mx =
            entity.position.x +
            (rational.targetPosition.x - entity.position.x) * 0.52;
          const my =
            entity.position.y +
            (rational.targetPosition.y - entity.position.y) * 0.52;
          const knowsLabel = `knows: ${formatActionLabel(
            rational.action,
            rational.targetDomain
          )}`;
          ctx.save();
          ctx.font = "500 9px ui-monospace, SFMono-Regular, Menlo, monospace";
          const lw = ctx.measureText(knowsLabel).width + 8;
          ctx.fillStyle = "rgba(9, 9, 11, 0.72)";
          ctx.beginPath();
          ctx.roundRect(mx - lw / 2, my - 7, lw, 13, 3);
          ctx.fill();
          ctx.fillStyle = "rgba(110, 231, 183, 0.78)";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(knowsLabel, mx, my);
          ctx.restore();
        }
      }
    } else if (!isHesitating && patternTensionActive && impulse.targetPosition) {
      const tugAlpha = 0.34 + 0.2 * Math.sin(time * 6);
      drawIntentionLine(
        ctx,
        entity.position,
        impulse.targetPosition,
        `rgba(251, 191, 36, ${tugAlpha})`,
        true,
        1.3
      );
    }
  } else {
    // Unselected entities: still reveal the faint dashed Rational target whenever deviating toward Impulse
    if (deviatingToImpulse && rational.targetPosition) {
      drawIntentionLine(
        ctx,
        entity.position,
        rational.targetPosition,
        "rgba(52, 211, 153, 0.26)",
        true,
        1.0
      );
    }
    if (chosen.targetPosition && chosen.action !== "wander") {
      drawIntentionLine(
        ctx,
        entity.position,
        chosen.targetPosition,
        isOverride ? "rgba(232, 121, 249, 0.26)" : "rgba(52, 211, 153, 0.18)",
        !isOverride,
        1.0
      );
    }
  }

  const { x, y } = entity.position;
  const activeColor =
    flowActive && flowDomain
      ? DOMAIN_SPECS[flowDomain].color
      : isOverride
        ? chasingChaotic
          ? "#fbbf24"
          : chosen.action === "social_drift"
            ? "#38bdf8"
            : "#e879f9"
        : "#34d399";

  const haloColor =
    flowActive && flowDomain
      ? flowDomain === "art"
        ? "rgba(251, 146, 60, 0.28)"
        : flowDomain === "science"
          ? "rgba(56, 189, 248, 0.28)"
          : "rgba(167, 139, 250, 0.28)"
      : isOverride
        ? chasingChaotic
          ? "rgba(251, 191, 36, 0.24)"
          : "rgba(232, 121, 249, 0.24)"
        : "rgba(52, 211, 153, 0.2)";

  // Selection ring or hover affordance
  if (isSelected) {
    ctx.save();
    ctx.strokeStyle = "rgba(244, 244, 245, 0.62)";
    ctx.lineWidth = 1.25;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.arc(x, y, entity.radius + 11, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  } else if (isHovered) {
    ctx.save();
    ctx.strokeStyle = "rgba(244, 244, 245, 0.38)";
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(x, y, entity.radius + 9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Delayed stress-spike countdown ring
  if (entity.delayedEffects.length > 0) {
    const nextEffect = entity.delayedEffects[0];
    const progress =
      1 - Math.max(0, nextEffect.remainingTime / nextEffect.totalDelay);
    ctx.save();
    ctx.strokeStyle = "rgba(251, 113, 133, 0.85)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(
      x,
      y,
      entity.radius + 6.5,
      -Math.PI / 2,
      -Math.PI / 2 + progress * Math.PI * 2
    );
    ctx.stroke();
    ctx.restore();
  }

  // Hesitation split-mind oscillation brackets
  if (entity.hesitation.active) {
    const swayAngle = Math.sin(entity.hesitation.phase) * 0.45;
    const hr = entity.radius + 9.5;
    ctx.save();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = "rgba(52, 211, 153, 0.72)";
    ctx.beginPath();
    ctx.arc(x, y, hr, Math.PI * 0.65 + swayAngle, Math.PI * 1.35 + swayAngle);
    ctx.stroke();

    ctx.strokeStyle = "rgba(232, 121, 249, 0.72)";
    ctx.beginPath();
    ctx.arc(x, y, hr, -Math.PI * 0.35 + swayAngle, Math.PI * 0.35 + swayAngle);
    ctx.stroke();
    ctx.restore();
  }

  // Withdrawal or frustration jitter ring
  if (withdrawalActive || entity.frustrated) {
    const jitter = Math.sin(time * 16) * 1.2;
    ctx.strokeStyle = entity.frustrated
      ? "rgba(251, 146, 60, 0.55)"
      : "rgba(251, 113, 133, 0.55)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(x, y, entity.radius + 8 + jitter, 0, Math.PI * 2);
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

  // Subtle upbringing inner ring
  ctx.strokeStyle = UPBRINGING_HEX[entity.upbringing];
  ctx.lineWidth = 1.1;
  ctx.globalAlpha = 0.55;
  ctx.beginPath();
  ctx.arc(x, y, entity.radius - 3.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Energy arc around outer rim
  const energyAngle = (entity.drives.energy / 100) * Math.PI * 2;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(x, y, entity.radius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = activeColor;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(x, y, entity.radius, -Math.PI / 2, -Math.PI / 2 + energyAngle);
  ctx.stroke();

  // Entity short name inside core
  ctx.fillStyle = "#f4f4f5";
  ctx.font = "700 9px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(entity.name, x, y + 0.5);
  ctx.textBaseline = "alphabetic";

  // Heading dot on rim
  const hx = x + Math.cos(entity.heading) * (entity.radius + 1);
  const hy = y + Math.sin(entity.heading) * (entity.radius + 1);
  ctx.fillStyle = activeColor;
  ctx.beginPath();
  ctx.arc(hx, hy, 2.6, 0, Math.PI * 2);
  ctx.fill();

  // Floating status pill above entity
  const passionBadge = entity.corePassion
    ? ` ★${DOMAIN_SPECS[entity.corePassion].shortLabel.toUpperCase()}`
    : "";

  let tagText: string;
  if (isSelected) {
    const prefix = entity.hesitation.active
      ? `HESITATING (±${Math.round(entity.hesitation.scoreGap)})`
      : flowActive
        ? "FLOW"
        : isOverride
          ? patternTensionActive
            ? "UPBRINGING OVERRIDE"
            : entity.arbitration.dissonanceActive
              ? "DISSONANCE"
              : "OVERRIDE"
          : entity.frustrated
            ? "FRUSTRATED"
            : "RATIONAL";
    tagText = entity.hesitation.active
      ? `${entity.name} · ${prefix}${passionBadge}`
      : `${entity.name} · ${prefix} · ${formatActionLabel(
          chosen.action,
          chosen.targetDomain
        ).toUpperCase()}${passionBadge}`;
  } else {
    const shortStatus = entity.hesitation.active
      ? "HESITATING"
      : flowActive
        ? "FLOW"
        : isOverride
          ? "IMPULSE"
          : UPBRINGING_PROFILES[entity.upbringing].shortLabel.toUpperCase();
    tagText = `${entity.name} · ${shortStatus}${passionBadge}`;
  }

  ctx.font = "600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace";
  const textWidth = ctx.measureText(tagText).width;
  const pillW = textWidth + 14;
  const pillH = 18;
  const pillX = Math.max(8, Math.min(worldWidth - pillW - 8, x - pillW / 2));
  const pillY = Math.max(48, y - entity.radius - 29);

  ctx.fillStyle = isSelected
    ? "rgba(9, 9, 11, 0.9)"
    : "rgba(9, 9, 11, 0.72)";
  ctx.strokeStyle = isSelected
    ? activeColor
    : "rgba(113, 113, 122, 0.45)";
  ctx.lineWidth = isSelected ? 1.1 : 0.8;
  ctx.beginPath();
  ctx.roundRect(pillX, pillY, pillW, pillH, 5);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = isSelected ? activeColor : "rgba(228, 228, 231, 0.82)";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(tagText, pillX + pillW / 2, pillY + pillH / 2 + 0.5);
  ctx.textBaseline = "alphabetic";
}

function renderSimulation(
  ctx: CanvasRenderingContext2D,
  state: SimulationState,
  hoverPos: Vec2 | null,
  hoveredEntityId: string | null,
  selectedTool: NodeType
): void {
  const {
    worldWidth,
    worldHeight,
    entities,
    selectedEntityId,
    nodes,
    pulses,
    socialLinks,
    time,
  } = state;

  const selectedEntity =
    entities.find((e) => e.id === selectedEntityId) ?? entities[0] ?? null;

  // Background
  ctx.fillStyle = "#09090b";
  ctx.fillRect(0, 0, worldWidth, worldHeight);

  drawGrid(ctx, worldWidth, worldHeight);

  // Draw selected entity's spatial emotional memory hotspots (crash scars & warm Flow anchors)
  if (selectedEntity && selectedEntity.emotionalMemory.length > 0) {
    drawEmotionalHotspots(ctx, selectedEntity.emotionalMemory, time);
  }

  // Draw nodes with selected entity's memory / highlights
  for (const node of nodes) {
    const isCueHighlighted = Boolean(
      selectedEntity &&
        selectedEntity.arbitration.cueTemptationActive &&
        node.type === "reward" &&
        selectedEntity.arbitration.impulse.targetNodeId === node.id
    );
    const isAllureHighlighted = Boolean(
      selectedEntity &&
        selectedEntity.arbitration.allurePullActive &&
        node.type === "chaotic" &&
        selectedEntity.arbitration.impulse.targetNodeId === node.id
    );
    const isFlowTarget = entities.some(
      (e) =>
        e.inFlowState &&
        e.arbitration.chosen.targetNodeId === node.id
    );
    drawNode(
      ctx,
      node,
      time,
      isCueHighlighted,
      isAllureHighlighted,
      isFlowTarget,
      selectedEntity?.nodeMemory[node.id]
    );
  }

  // Draw social contagion / co-regulation links
  drawSocialLinks(ctx, entities, socialLinks, time);

  // Draw passion visual expressions (behind entity bodies)
  for (const entity of entities) {
    drawPassionSignature(ctx, entity, nodes, entities, time);
  }

  // Draw unselected entities first, then selected entity on top
  for (const entity of entities) {
    if (entity.id === selectedEntity?.id) continue;
    drawEntity(
      ctx,
      entity,
      false,
      hoveredEntityId === entity.id,
      time,
      worldWidth
    );
  }
  if (selectedEntity) {
    drawEntity(
      ctx,
      selectedEntity,
      true,
      hoveredEntityId === selectedEntity.id,
      time,
      worldWidth
    );
  }

  // Floating feedback pulses
  for (const p of pulses) {
    const alpha = Math.max(0, Math.min(1, p.ttl / p.maxTtl));
    let color = `rgba(228, 228, 231, ${alpha})`;
    if (p.kind === "recharge") color = `rgba(52, 211, 153, ${alpha})`;
    else if (p.kind === "reward" || p.kind === "override")
      color = `rgba(232, 121, 249, ${alpha})`;
    else if (p.kind === "chaotic") color = `rgba(251, 191, 36, ${alpha})`;
    else if (p.kind === "art" || p.kind === "frustration")
      color = `rgba(251, 146, 60, ${alpha})`;
    else if (p.kind === "science" || p.kind === "pattern")
      color = `rgba(56, 189, 248, ${alpha})`;
    else if (p.kind === "rhythm" || p.kind === "boredom")
      color = `rgba(167, 139, 250, ${alpha})`;
    else if (p.kind === "flow") color = `rgba(45, 212, 191, ${alpha})`;
    else if (p.kind === "passion") color = `rgba(253, 224, 71, ${alpha})`;
    else if (p.kind === "social") color = `rgba(110, 231, 183, ${alpha})`;
    else if (p.kind === "dissonance") color = `rgba(240, 171, 252, ${alpha})`;
    else if (p.kind === "hesitate") color = `rgba(125, 211, 252, ${alpha})`;
    else if (p.kind === "regret" || p.kind === "somatic")
      color = `rgba(251, 113, 133, ${alpha})`;
    else if (p.kind === "delayed_spike" || p.kind === "withdrawal")
      color = `rgba(251, 113, 133, ${alpha})`;

    ctx.font = "600 10.5px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.fillText(p.text, p.x, p.y);
  }

  // Hover spawn preview reticle (hidden when hovering an entity to select)
  if (hoverPos && !hoveredEntityId) {
    const palette = NODE_COLORS[selectedTool];
    ctx.save();
    ctx.strokeStyle = palette.ring;
    ctx.lineWidth = 1.25;
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.arc(hoverPos.x, hoverPos.y, 22, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = palette.core;
    ctx.beginPath();
    ctx.arc(hoverPos.x, hoverPos.y, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

export function EntityCanvas({
  simRef,
  selectedTool,
  onSelectTool,
  entityCount,
  maxEntities,
  isPaused,
  onSpawnNode,
  onRemoveNode,
  onSelectEntity,
  onSpawnEntity,
}: EntityCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hoverPosRef = useRef<Vec2 | null>(null);
  const hoveredEntityIdRef = useRef<string | null>(null);
  const selectedToolRef = useRef<NodeType>(selectedTool);
  const [dimensions, setDimensions] = useState({ width: 880, height: 560 });
  const [isHoveringEntity, setIsHoveringEntity] = useState(false);
  const [spawnMenuOpen, setSpawnMenuOpen] = useState(false);

  useEffect(() => {
    selectedToolRef.current = selectedTool;
  }, [selectedTool]);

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
            hoveredEntityIdRef.current,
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
    if (spawnMenuOpen) {
      setSpawnMenuOpen(false);
    }
    const pos = getPointerPos(e);
    if (e.shiftKey) {
      onRemoveNode(pos);
      return;
    }

    // Clicking an entity selects it for the Mind Inspector
    const clickedEntity = simRef.current.findEntityNear(pos, 12);
    if (clickedEntity) {
      onSelectEntity(clickedEntity.id);
      return;
    }

    onSpawnNode(selectedTool, pos);
  };

  const handleContextMenu = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const pos = getPointerPos(e);
    onRemoveNode(pos);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const pos = getPointerPos(e);
    hoverPosRef.current = pos;
    const hit = simRef.current.findEntityNear(pos, 12);
    const nextId = hit?.id ?? null;
    if (hoveredEntityIdRef.current !== nextId) {
      hoveredEntityIdRef.current = nextId;
      setIsHoveringEntity(Boolean(nextId));
    }
  };

  const canSpawnEntity = entityCount < maxEntities;

  return (
    <div
      ref={containerRef}
      className="relative h-full min-h-[240px] w-full flex-1 overflow-hidden rounded-xl border border-zinc-800/90 bg-zinc-950"
    >
      <canvas
        ref={canvasRef}
        style={{ width: dimensions.width, height: dimensions.height }}
        className={`block h-full w-full select-none ${
          isHoveringEntity ? "cursor-pointer" : "cursor-crosshair"
        }`}
        onClick={handleClick}
        onContextMenu={handleContextMenu}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => {
          hoverPosRef.current = null;
          hoveredEntityIdRef.current = null;
          setIsHoveringEntity(false);
        }}
      />

      {/* Compact Floating Spawn Toolbar */}
      <div className="absolute left-3 right-3 top-3 z-10 flex flex-wrap items-center justify-between gap-1.5 pointer-events-none">
        <div className="pointer-events-auto flex flex-wrap items-center gap-1 rounded-lg border border-zinc-800/90 bg-zinc-950/88 p-1 shadow-lg backdrop-blur-md">
          {CORE_TOOLS.map((tool) => {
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

          <span className="mx-0.5 h-4 w-px bg-zinc-800" aria-hidden="true" />

          {DOMAIN_TOOLS.map((tool) => {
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

        {/* + Spawn Entity Control (up to 4 entities) */}
        <div className="pointer-events-auto relative flex items-center gap-1.5">
          {isPaused && (
            <div className="rounded-md border border-zinc-700/80 bg-zinc-900/90 px-2 py-1 font-mono text-[10px] tracking-wider text-zinc-300">
              PAUSED
            </div>
          )}

          <button
            type="button"
            disabled={!canSpawnEntity}
            onClick={() => setSpawnMenuOpen((open) => !open)}
            title={
              canSpawnEntity
                ? "Spawn a new entity with a chosen Formative Upbringing"
                : `Maximum ${maxEntities} entities reached`
            }
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-[11px] font-medium shadow-lg backdrop-blur-md transition-colors ${
              canSpawnEntity
                ? "border-zinc-700/90 bg-zinc-900/90 text-zinc-100 hover:border-zinc-500 hover:bg-zinc-800"
                : "cursor-not-allowed border-zinc-800/70 bg-zinc-950/75 text-zinc-500"
            }`}
          >
            <span className="text-emerald-400">+</span>
            <span>Spawn Entity</span>
            <span className="rounded bg-zinc-800 px-1 py-0.2 text-[9px] text-zinc-400">
              {entityCount}/{maxEntities}
            </span>
          </button>

          {spawnMenuOpen && canSpawnEntity && (
            <div className="absolute right-0 top-full mt-1.5 w-52 rounded-lg border border-zinc-800 bg-zinc-950/95 p-1.5 shadow-xl backdrop-blur-md">
              <div className="px-1.5 pb-1 font-mono text-[9px] uppercase tracking-wider text-zinc-500">
                Choose Formative Upbringing
              </div>
              <div className="space-y-1">
                {UPBRINGING_ORDER.map((archetype) => {
                  const spec = UPBRINGING_PROFILES[archetype];
                  return (
                    <button
                      key={archetype}
                      type="button"
                      onClick={() => {
                        onSpawnEntity(archetype);
                        setSpawnMenuOpen(false);
                      }}
                      className="flex w-full items-start gap-2 rounded-md border border-transparent px-2 py-1.5 text-left transition-colors hover:border-zinc-800 hover:bg-zinc-900"
                    >
                      <span
                        className={`mt-1 h-2 w-2 shrink-0 rounded-full ${UPBRINGING_DOT[archetype]}`}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center justify-between gap-1 text-[11px] font-medium text-zinc-200">
                          <span>{spec.label}</span>
                          <span className="font-mono text-[9px] text-zinc-500">
                            WP {spec.baselineWillpower}
                          </span>
                        </div>
                        <p className="truncate text-[9.5px] text-zinc-400">
                          {spec.socialTrait}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Minimal Legend Overlay */}
      <div className="pointer-events-none absolute bottom-3 left-3 z-10 flex flex-wrap items-center gap-3 rounded-lg border border-zinc-800/80 bg-zinc-950/85 px-2.5 py-1 text-[10px] text-zinc-400 backdrop-blur-sm">
        <span className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          Rational / Co-Reg
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-fuchsia-400" />
          Cheap DA
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-orange-400" />
          Art
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
          Science
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-violet-400" />
          Rhythm
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3 border-t border-dashed border-emerald-400/80" />
          Rational Gap
        </span>
        <span className="hidden text-zinc-500 xl:inline">
          Click entity to inspect · Click empty to spawn · Right-click to remove
        </span>
      </div>
    </div>
  );
}
