import { canPlace, canDeliver, findTunnelExit, tunnelSpan } from "./sim.ts";
import type { Building, Camera, Dir, ItemId, Kind, ToolId } from "./types.ts";
import {
  DX,
  DY,
  MAP_SIZE,
  TILE,
  type State,
  isBeltLike,
  isMachine,
  tileThreshold,
} from "./types.ts";
import { ITEM_FAMILY, ticksForOutput } from "./content.ts";

const PAPER = "#F4F0E6";
const PAPER2 = "#E7E1D4";
const INK = "#1C2430";
const COBALT = "#2457F5";
const WARN = "#9A3B2F";
const IRON = "#2F5FD0";
const COPPER = "#E07A2F";
const QUARTZ = "#14938F";

const RESOURCE_FILL: Record<string, string> = {
  iron: "rgba(47,95,208,0.28)",
  copper: "rgba(224,122,47,0.28)",
  quartz: "rgba(20,147,143,0.28)",
};

export type Hover = { x: number; y: number } | null;

export function screenToWorld(
  clientX: number,
  clientY: number,
  camera: Camera,
  rect: DOMRect,
): { x: number; y: number } {
  const sx = clientX - rect.left - rect.width / 2;
  const sy = clientY - rect.top - rect.height / 2;
  return { x: camera.x + sx / camera.zoom, y: camera.y + sy / camera.zoom };
}

export function worldToCell(wx: number, wy: number): { x: number; y: number } {
  return { x: Math.floor(wx / TILE), y: Math.floor(wy / TILE) };
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawGlyph(ctx: CanvasRenderingContext2D, id: ItemId, x: number, y: number, size: number) {
  const family = ITEM_FAMILY[id];
  ctx.save();
  ctx.translate(x, y);
  const s = size;
  if (family === "alloy") {
    ctx.fillStyle = IRON;
    ctx.fillRect(-s * 0.42, -s * 0.28, s * 0.42, s * 0.56);
    ctx.fillStyle = COPPER;
    ctx.fillRect(0, -s * 0.28, s * 0.42, s * 0.56);
    ctx.restore();
    return;
  }
  ctx.fillStyle = family === "iron" ? IRON : family === "copper" ? COPPER : family === "quartz" ? QUARTZ : INK;
  ctx.strokeStyle = family === "built" ? COBALT : ctx.fillStyle;
  ctx.lineWidth = Math.max(1.25, s * 0.12);
  if (id.endsWith("-ore") || id === "quartz") {
    for (const [ox, oy] of [
      [0, -0.22],
      [-0.22, 0.16],
      [0.22, 0.16],
    ] as const) {
      ctx.beginPath();
      ctx.arc(ox * s, oy * s, s * 0.16, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (id.endsWith("-ingot") || id === "alloy-ingot") {
    roundRect(ctx, -s * 0.42, -s * 0.18, s * 0.84, s * 0.36, s * 0.1);
    ctx.fill();
  } else if (id.endsWith("-plate") || id === "alloy-plate") {
    roundRect(ctx, -s * 0.36, -s * 0.36, s * 0.72, s * 0.72, s * 0.12);
    ctx.fill();
  } else if (id === "iron-rod") {
    roundRect(ctx, -s * 0.12, -s * 0.42, s * 0.24, s * 0.84, s * 0.12);
    ctx.fill();
  } else if (id === "copper-wire" || id === "lens") {
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.32, 0, Math.PI * 2);
    ctx.stroke();
    if (id === "lens") {
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.1, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (id === "frame") {
    ctx.strokeStyle = INK;
    roundRect(ctx, -s * 0.34, -s * 0.34, s * 0.68, s * 0.68, s * 0.08);
    ctx.stroke();
  } else if (id === "circuit") {
    roundRect(ctx, -s * 0.34, -s * 0.28, s * 0.68, s * 0.56, s * 0.12);
    ctx.fill();
    ctx.fillStyle = COBALT;
    ctx.beginPath();
    ctx.arc(-s * 0.1, 0, s * 0.08, 0, Math.PI * 2);
    ctx.arc(s * 0.12, 0, s * 0.08, 0, Math.PI * 2);
    ctx.fill();
  } else if (id === "engine") {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i - Math.PI / 6;
      const px = Math.cos(a) * s * 0.38;
      const py = Math.sin(a) * s * 0.38;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = COBALT;
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.1, 0, Math.PI * 2);
    ctx.fill();
  } else if (id === "sensor") {
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.4);
    ctx.lineTo(s * 0.32, 0);
    ctx.lineTo(0, s * 0.4);
    ctx.lineTo(-s * 0.32, 0);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.38);
    ctx.lineTo(s * 0.28, 0);
    ctx.lineTo(0, s * 0.38);
    ctx.lineTo(-s * 0.28, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = COBALT;
    ctx.fillRect(-s * 0.28, s * 0.16, s * 0.56, s * 0.1);
  }
  ctx.restore();
}

function notch(
  ctx: CanvasRenderingContext2D,
  dir: Dir,
  x: number,
  y: number,
  blocked: boolean,
) {
  const cx = x * TILE + TILE / 2 + DX[dir] * (TILE * 0.34);
  const cy = y * TILE + TILE / 2 + DY[dir] * (TILE * 0.34);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate([0, Math.PI / 2, Math.PI, -Math.PI / 2][dir] ?? 0);
  ctx.fillStyle = blocked ? WARN : COBALT;
  ctx.beginPath();
  ctx.moveTo(0, -7);
  ctx.lineTo(6, 5);
  ctx.lineTo(-6, 5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawMark(ctx: CanvasRenderingContext2D, kind: Kind, cx: number, cy: number) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1.35, 1.35);
  ctx.strokeStyle = INK;
  ctx.fillStyle = INK;
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (kind === "miner") {
    ctx.beginPath();
    ctx.moveTo(-9, 7);
    ctx.lineTo(3, -8);
    ctx.lineTo(9, -2);
    ctx.stroke();
  } else if (kind === "smelter") {
    ctx.beginPath();
    ctx.moveTo(-8, 6);
    ctx.lineTo(-8, -2);
    ctx.quadraticCurveTo(0, -12, 8, -2);
    ctx.lineTo(8, 6);
    ctx.closePath();
    ctx.stroke();
  } else if (kind === "constructor") {
    ctx.strokeRect(-7, -7, 14, 14);
  } else if (kind === "assembler" || kind === "assembler2") {
    ctx.strokeRect(-8, -4, 8, 8);
    ctx.strokeRect(0, -4, 8, 8);
    if (kind === "assembler2") {
      ctx.beginPath();
      ctx.arc(0, -8, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === "foundry") {
    ctx.fillStyle = IRON;
    ctx.fillRect(-8, -6, 8, 12);
    ctx.fillStyle = COPPER;
    ctx.fillRect(0, -6, 8, 12);
  } else if (kind === "splitter") {
    ctx.beginPath();
    ctx.moveTo(0, 8);
    ctx.lineTo(0, 0);
    ctx.lineTo(-7, -8);
    ctx.moveTo(0, 0);
    ctx.lineTo(7, -8);
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -8);
    ctx.stroke();
  } else if (kind === "merger") {
    ctx.beginPath();
    ctx.moveTo(-7, 8);
    ctx.lineTo(0, 0);
    ctx.lineTo(7, 8);
    ctx.moveTo(0, 8);
    ctx.lineTo(0, 0);
    ctx.lineTo(0, -8);
    ctx.stroke();
  } else if (kind === "filter") {
    ctx.beginPath();
    ctx.moveTo(0, 8);
    ctx.lineTo(0, -8);
    ctx.moveTo(0, 0);
    ctx.lineTo(8, 0);
    ctx.stroke();
  } else if (kind === "storage") {
    ctx.strokeRect(-8, -6, 16, 12);
    ctx.beginPath();
    ctx.moveTo(-8, -2);
    ctx.lineTo(8, -2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawChevron(ctx: CanvasRenderingContext2D, dir: Dir, x: number, y: number, ox: number) {
  ctx.save();
  ctx.translate(x * TILE + TILE / 2 + DX[dir] * ox, y * TILE + TILE / 2 + DY[dir] * ox);
  ctx.rotate([0, Math.PI / 2, Math.PI, -Math.PI / 2][dir] ?? 0);
  ctx.strokeStyle = COBALT;
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-4, 4);
  ctx.lineTo(0, -4);
  ctx.lineTo(4, 4);
  ctx.stroke();
  ctx.restore();
}

function drawBuilding(
  ctx: CanvasRenderingContext2D,
  sim: State,
  building: Building,
  x: number,
  y: number,
  alpha: number,
  paused: boolean,
) {
  const px = x * TILE;
  const py = y * TILE;
  if (isBeltLike(building.kind)) {
    ctx.fillStyle = PAPER2;
    roundRect(ctx, px + 10, py + 10, TILE - 20, TILE - 20, 8);
    ctx.fill();
    if (building.kind === "fast") {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      drawChevron(ctx, building.dir, x, y, -6);
      drawChevron(ctx, building.dir, x, y, 6);
    } else if (building.kind === "tunnel-in" || building.kind === "tunnel-out") {
      ctx.fillStyle = INK;
      ctx.font = "600 11px Outfit, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(building.kind === "tunnel-in" ? "IN" : "OUT", px + TILE / 2, py + TILE / 2 - 8);
      drawChevron(ctx, building.dir, x, y, 8);
    } else {
      drawChevron(ctx, building.dir, x, y, 0);
    }
    if (building.item) {
      const th = tileThreshold(building.kind);
      let shown = building.item.step;
      if (!paused && shown < th) shown = Math.min(th, shown + alpha);
      const t = shown / th;
      const ix = px + TILE / 2 + DX[building.dir] * (t - 0.5) * TILE * 0.7;
      const iy = py + TILE / 2 + DY[building.dir] * (t - 0.5) * TILE * 0.7;
      drawGlyph(ctx, building.item.id, ix, iy, 14);
    }
    return;
  }

  if (building.kind === "depot") {
    ctx.fillStyle = PAPER;
    ctx.strokeStyle = COBALT;
    ctx.lineWidth = 2;
    roundRect(ctx, px + 4, py + 4, TILE - 8, TILE - 8, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = COBALT;
    ctx.beginPath();
    ctx.moveTo(px + TILE / 2, py + 12);
    ctx.lineTo(px + TILE - 12, py + TILE / 2);
    ctx.lineTo(px + TILE / 2, py + TILE - 12);
    ctx.lineTo(px + 12, py + TILE / 2);
    ctx.closePath();
    ctx.globalAlpha = 0.18;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = INK;
    ctx.font = "650 12px Fraunces, serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("HQ", px + TILE / 2, py + TILE / 2 + 1);
    return;
  }

  ctx.fillStyle = PAPER;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.25;
  roundRect(ctx, px + 4, py + 4, TILE - 8, TILE - 8, 10);
  ctx.fill();
  ctx.stroke();

  const blocked =
    isMachine(building.kind) &&
    building.outId != null &&
    building.outCount > 0 &&
    !canDeliver(sim, x, y, building.dir, building.outId);
  notch(ctx, building.dir, x, y, blocked);

  const showItem = building.hold ?? building.outId ?? building.slots[0] ?? null;
  const needsRecipe =
    isMachine(building.kind) &&
    !building.recipe &&
    (building.kind === "constructor" || building.kind === "assembler" || building.kind === "assembler2");
  if (showItem) drawGlyph(ctx, showItem, px + TILE / 2, py + TILE / 2 + 2, 16);
  else if (needsRecipe) {
    ctx.strokeStyle = COBALT;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(px + TILE / 2, py + 22);
    ctx.lineTo(px + TILE / 2 + 8, py + 32);
    ctx.lineTo(px + TILE / 2, py + 42);
    ctx.lineTo(px + TILE / 2 - 8, py + 32);
    ctx.closePath();
    ctx.stroke();
  } else drawMark(ctx, building.kind, px + TILE / 2, py + TILE / 2 + 2);

  if (building.craft > 0 && building.craftOut) {
    const total = ticksForOutput(building.kind, building.craftOut);
    const p = 1 - building.craft / total;
    ctx.strokeStyle = COBALT;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(px + TILE - 12, py + 12, 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p);
    ctx.stroke();
  }

  if (building.kind === "storage") {
    ctx.fillStyle = INK;
    ctx.font = "500 10px Outfit, sans-serif";
    ctx.fillText(String(building.slots.length), px + TILE / 2, py + TILE - 12);
  }
}

function ghostKind(tool: ToolId, pending: boolean): Kind | null {
  if (tool === "hand") return null;
  if (tool === "tunnel") return pending ? "tunnel-out" : "tunnel-in";
  if (tool === "miner") return "miner";
  if (tool === "belt") return "belt";
  if (tool === "fast") return "fast";
  if (tool === "splitter") return "splitter";
  if (tool === "merger") return "merger";
  if (tool === "smelter") return "smelter";
  if (tool === "constructor") return "constructor";
  if (tool === "assembler") return "assembler";
  if (tool === "storage") return "storage";
  if (tool === "filter") return "filter";
  if (tool === "foundry") return "foundry";
  if (tool === "assembler2") return "assembler2";
  return null;
}

export function renderFrame(
  ctx: CanvasRenderingContext2D,
  opts: {
    sim: State;
    camera: Camera;
    width: number;
    height: number;
    dpr: number;
    hover: Hover;
    tool: ToolId;
    dir: Dir;
    selected: Hover;
    pendingTunnel: Hover;
    alpha: number;
    paused: boolean;
  },
) {
  const { sim, camera, width, height, dpr } = opts;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, width, height);
  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-camera.x, -camera.y);

  const viewW = width / camera.zoom;
  const viewH = height / camera.zoom;
  const x0 = Math.max(0, Math.floor((camera.x - viewW / 2) / TILE) - 1);
  const y0 = Math.max(0, Math.floor((camera.y - viewH / 2) / TILE) - 1);
  const x1 = Math.min(MAP_SIZE, Math.ceil((camera.x + viewW / 2) / TILE) + 1);
  const y1 = Math.min(MAP_SIZE, Math.ceil((camera.y + viewH / 2) / TILE) + 1);

  ctx.strokeStyle = "rgba(28,36,48,0.07)";
  ctx.lineWidth = 1 / camera.zoom;
  ctx.beginPath();
  for (let x = x0; x <= x1; x++) {
    ctx.moveTo(x * TILE, y0 * TILE);
    ctx.lineTo(x * TILE, y1 * TILE);
  }
  for (let y = y0; y <= y1; y++) {
    ctx.moveTo(x0 * TILE, y * TILE);
    ctx.lineTo(x1 * TILE, y * TILE);
  }
  ctx.stroke();

  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const g = sim.ground[y * MAP_SIZE + x];
      if (!g) continue;
      ctx.fillStyle = RESOURCE_FILL[g] ?? PAPER2;
      roundRect(ctx, x * TILE + 3, y * TILE + 3, TILE - 6, TILE - 6, 8);
      ctx.fill();
      if (!sim.buildings[y * MAP_SIZE + x]) {
        const yieldId = g === "iron" ? "iron-ore" : g === "copper" ? "copper-ore" : "quartz";
        drawGlyph(ctx, yieldId, x * TILE + TILE / 2, y * TILE + TILE / 2, 12);
      }
    }
  }

  if (opts.pendingTunnel) {
    const entrance = sim.buildings[opts.pendingTunnel.y * MAP_SIZE + opts.pendingTunnel.x];
    if (entrance && entrance.kind === "tunnel-in") {
      const exit = findTunnelExit(sim, opts.pendingTunnel.x, opts.pendingTunnel.y, entrance.dir);
      ctx.strokeStyle = COBALT;
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 2 / camera.zoom;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(opts.pendingTunnel.x * TILE + TILE / 2, opts.pendingTunnel.y * TILE + TILE / 2);
      const end = exit ?? {
        x: opts.pendingTunnel.x + DX[entrance.dir] * 5,
        y: opts.pendingTunnel.y + DY[entrance.dir] * 5,
      };
      ctx.lineTo(end.x * TILE + TILE / 2, end.y * TILE + TILE / 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }
  }

  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const building = sim.buildings[y * MAP_SIZE + x];
      if (building) drawBuilding(ctx, sim, building, x, y, opts.alpha, opts.paused);
    }
  }

  if (opts.selected) {
    ctx.strokeStyle = COBALT;
    ctx.lineWidth = 2 / camera.zoom;
    roundRect(
      ctx,
      opts.selected.x * TILE + 2,
      opts.selected.y * TILE + 2,
      TILE - 4,
      TILE - 4,
      12,
    );
    ctx.stroke();
  }

  const kind = ghostKind(opts.tool, Boolean(opts.pendingTunnel));
  if (opts.hover && kind && opts.hover.x >= 0 && opts.hover.y >= 0 && opts.hover.x < 48 && opts.hover.y < 48) {
    let legal = canPlace(sim, opts.hover.x, opts.hover.y, kind);
    if (opts.pendingTunnel && kind === "tunnel-out") {
      const entrance = sim.buildings[opts.pendingTunnel.y * MAP_SIZE + opts.pendingTunnel.x];
      const dir = entrance?.dir ?? opts.dir;
      legal =
        tunnelSpan(opts.pendingTunnel, opts.hover, dir) != null &&
        canPlace(sim, opts.hover.x, opts.hover.y, "tunnel-out");
    }
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = legal ? COBALT : WARN;
    roundRect(ctx, opts.hover.x * TILE + 6, opts.hover.y * TILE + 6, TILE - 12, TILE - 12, 10);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  ctx.restore();
}
