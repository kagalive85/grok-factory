import { useEffect, useReducer, useRef, useState, type ReactNode } from "react";
import {
  Archive,
  ArrowRight,
  Blend,
  BookOpen,
  ChevronsRight,
  Combine,
  Cpu,
  Filter,
  Flame,
  Hammer,
  type LucideIcon,
  Merge,
  MousePointer2,
  Move,
  Pause,
  Pickaxe,
  Play,
  RotateCw,
  Split,
  Trash2,
  UnfoldHorizontal,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { playDelete, playDepot, playOrder, playPlace, playUnlock, unlockAudio } from "@/game/audio";
import {
  HOTBAR,
  ITEM_FAMILY,
  ITEM_NAME,
  MACHINE_NAMES,
  RECIPES,
  activeOrder,
  recipesFor,
  toolOfKey,
} from "@/game/content";
import { renderFrame, screenToWorld, worldToCell } from "@/game/render";
import { captureSave, parseSave, SAVE_KEY } from "@/game/save";
import { freshSession, randomSeed, type Cell, type Session } from "@/game/session";
import {
  at,
  buildingFault,
  place,
  removeBuilding,
  rotateBuilding,
  tick,
  tunnelSpan,
} from "@/game/sim";
import { SIM_HZ, right, type Dir, type ItemId, type Kind, type ToolId } from "@/game/types";

const COACH = [
  "Iron is blue. Copper is orange. Put a miner on a patch.",
  "Stand the miner on the rim of a patch, notch aimed onto bare paper, then drag a belt that way. Belts cannot sit on ore, and they only move the way the chevron points.",
  "A smelter takes ore from a belt aimed into its side, and pushes ingots out the notched side.",
  "Aim a belt into the depot at the center. It keeps everything, and spends it on the order.",
  "Constructors can make more than one thing. Select one and lock the recipe.",
];

const ICONS: Record<ToolId, LucideIcon> = {
  hand: MousePointer2,
  miner: Pickaxe,
  belt: ArrowRight,
  splitter: Split,
  merger: Merge,
  smelter: Flame,
  constructor: Hammer,
  assembler: Combine,
  storage: Archive,
  fast: ChevronsRight,
  tunnel: UnfoldHorizontal,
  filter: Filter,
  foundry: Blend,
  assembler2: Cpu,
};

const DIR_NAME = ["North", "East", "South", "West"];

const SHORT: Record<ToolId, string> = {
  hand: "Hand",
  miner: "Miner",
  belt: "Belt",
  splitter: "Split",
  merger: "Merge",
  smelter: "Smelt",
  constructor: "Make",
  assembler: "Assemble",
  storage: "Store",
  fast: "Fast",
  tunnel: "Tunnel",
  filter: "Filter",
  foundry: "Alloy",
  assembler2: "Mk2",
};

type Gesture = {
  id: number;
  button: number;
  x: number;
  y: number;
  lastX: number;
  lastY: number;
  dragged: boolean;
  belt: Cell | null;
  panning: boolean;
};

function warehouseSignal(session: Session): number {
  let n = session.sim.ordersDone * 100000;
  for (const value of Object.values(session.sim.hq)) n += value ?? 0;
  return n;
}

function hasKind(session: Session, kind: Kind): boolean {
  return session.sim.buildings.some((building) => building?.kind === kind);
}

function advanceCoach(session: Session) {
  if (session.dismissedCoach || session.coach >= COACH.length) return;
  const signal = warehouseSignal(session);
  let moved = true;
  while (moved) {
    moved = false;
    if (session.coach === 0 && hasKind(session, "miner")) {
      session.coach = 1;
      moved = true;
    } else if (session.coach === 1 && (hasKind(session, "belt") || hasKind(session, "fast"))) {
      session.coach = 2;
      moved = true;
    } else if (session.coach === 2 && hasKind(session, "smelter")) {
      session.coach = 3;
      moved = true;
    } else if (session.coach === 3 && signal > 0) {
      session.coach = 4;
      moved = true;
    } else if (session.coach === 4 && session.sim.ordersDone >= 1) {
      session.coach = 5;
      moved = true;
    }
  }
}

function persist(session: Session) {
  const file = captureSave(
    session.sim,
    session.camera,
    session.mute,
    session.coach,
    session.dismissedCoach,
  );
  localStorage.setItem(SAVE_KEY, JSON.stringify(file));
}

function stepDir(a: Cell, b: Cell): Dir {
  if (b.x > a.x) return 1;
  if (b.x < a.x) return 3;
  if (b.y > a.y) return 2;
  return 0;
}

function extendBelt(session: Session, from: Cell, to: Cell, kind: "belt" | "fast"): Cell {
  if (from.x === to.x && from.y === to.y) return from;
  const horizontalFirst = Math.abs(to.x - from.x) >= Math.abs(to.y - from.y);
  const steps: Cell[] = [];
  let x = from.x;
  let y = from.y;
  const sx = Math.sign(to.x - from.x);
  const sy = Math.sign(to.y - from.y);
  if (horizontalFirst) {
    while (x !== to.x) {
      x += sx;
      steps.push({ x, y });
    }
    while (y !== to.y) {
      y += sy;
      steps.push({ x, y });
    }
  } else {
    while (y !== to.y) {
      y += sy;
      steps.push({ x, y });
    }
    while (x !== to.x) {
      x += sx;
      steps.push({ x, y });
    }
  }
  let prev = from;
  for (const cell of steps) {
    const dir = stepDir(prev, cell);
    const existing = at(session.sim, prev.x, prev.y);
    if (existing && (existing.kind === "belt" || existing.kind === "fast")) existing.dir = dir;
    if (!place(session.sim, cell.x, cell.y, kind, dir)) return prev;
    prev = cell;
  }
  return prev;
}

function cellFromEvent(session: Session, canvas: HTMLCanvasElement, clientX: number, clientY: number) {
  const rect = canvas.getBoundingClientRect();
  const world = screenToWorld(clientX, clientY, session.camera, rect);
  return worldToCell(world.x, world.y);
}

function arm(session: Session, tool: ToolId) {
  const meta = HOTBAR.find((entry) => entry.tool === tool);
  if (!meta) return;
  if (meta.tier > session.sim.tier) return;
  if (session.tool !== tool) session.pendingTunnel = null;
  session.tool = tool;
}

function turn(session: Session) {
  if (session.tool === "hand" && session.selected) {
    const building = at(session.sim, session.selected.x, session.selected.y);
    if (!building) return;
    rotateBuilding(building);
    playPlace(session.mute);
    return;
  }
  session.dir = right(session.dir);
}

function deleteAt(session: Session, x: number, y: number) {
  if (session.pendingTunnel && session.pendingTunnel.x === x && session.pendingTunnel.y === y) {
    session.pendingTunnel = null;
  }
  if (!removeBuilding(session.sim, x, y)) return;
  if (session.selected?.x === x && session.selected?.y === y) session.selected = null;
  if (session.pendingTunnel?.x === x && session.pendingTunnel?.y === y) session.pendingTunnel = null;
  playDelete(session.mute);
}

function useTool(session: Session, cell: Cell) {
  if (session.panMode) return;
  if (session.tool === "hand") {
    session.selected = at(session.sim, cell.x, cell.y) ? cell : null;
    return;
  }
  if (session.tool === "tunnel") {
    if (!session.pendingTunnel) {
      if (place(session.sim, cell.x, cell.y, "tunnel-in", session.dir)) {
        session.pendingTunnel = cell;
        session.selected = cell;
        playPlace(session.mute);
      }
      return;
    }
    const entrance = at(session.sim, session.pendingTunnel.x, session.pendingTunnel.y);
    if (!entrance || entrance.kind !== "tunnel-in") {
      session.pendingTunnel = null;
      return;
    }
    if (tunnelSpan(session.pendingTunnel, cell, entrance.dir) == null) return;
    if (place(session.sim, cell.x, cell.y, "tunnel-out", entrance.dir)) {
      session.pendingTunnel = null;
      session.selected = cell;
      playPlace(session.mute);
    }
    return;
  }
  if (session.tool === "belt" || session.tool === "fast") {
    if (place(session.sim, cell.x, cell.y, session.tool, session.dir)) playPlace(session.mute);
    return;
  }
  const kind = HOTBAR.find((entry) => entry.tool === session.tool)?.kind;
  if (!kind) return;
  if (place(session.sim, cell.x, cell.y, kind, session.dir)) {
    session.selected = cell;
    playPlace(session.mute);
  }
}

function Swatch({ id }: { id: ItemId }) {
  const family = ITEM_FAMILY[id];
  if (family === "alloy") {
    return (
      <span className="inline-flex h-3 w-3 overflow-hidden rounded-sm" aria-hidden="true">
        <span className="swatch-iron h-full w-1/2" />
        <span className="swatch-copper h-full w-1/2" />
      </span>
    );
  }
  const tone =
    family === "iron"
      ? "swatch-iron"
      : family === "copper"
        ? "swatch-copper"
        : family === "quartz"
          ? "swatch-quartz"
          : "swatch-built";
  return <span className={`inline-block h-3 w-3 rounded-sm ${tone}`} aria-hidden="true" />;
}

export function Brightworks() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sessionRef = useRef<Session | null>(null);
  const keys = useRef(new Set<string>());
  const gesture = useRef<Gesture | null>(null);
  const points = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; zoom: number } | null>(null);
  const [phase, setPhase] = useState<"title" | "play">("title");
  const [hasSave, setHasSave] = useState(false);
  const [rev, bump] = useReducer((n: number) => n + 1, 0);
  const [codex, setCodex] = useState(false);
  const [confirmNew, setConfirmNew] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    setHasSave(localStorage.getItem(SAVE_KEY) != null);
  }, []);

  useEffect(() => {
    if (!banner) return;
    const id = window.setTimeout(() => setBanner(null), 4200);
    return () => window.clearTimeout(id);
  }, [banner]);

  useEffect(() => {
    if (phase !== "play") return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    let saveClock = 0;
    const frame = (now: number) => {
      const session = sessionRef.current;
      if (!session) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const speed = (640 * dt) / session.camera.zoom;
      if (keys.current.has("a") || keys.current.has("arrowleft")) session.camera.x -= speed;
      if (keys.current.has("d") || keys.current.has("arrowright")) session.camera.x += speed;
      if (keys.current.has("w") || keys.current.has("arrowup")) session.camera.y -= speed;
      if (keys.current.has("s") || keys.current.has("arrowdown")) session.camera.y += speed;
      let alpha = 0;
      if (!session.paused) {
        acc += dt;
        const step = 1 / SIM_HZ;
        const startOrders = session.sim.ordersDone;
        const startTier = session.sim.tier;
        const startSignal = warehouseSignal(session);
        let guard = 0;
        while (acc >= step && guard < 8) {
          tick(session.sim);
          acc -= step;
          guard += 1;
        }
        if (guard >= 8) acc = 0;
        alpha = Math.min(1, acc / step);
        if (warehouseSignal(session) > startSignal) playDepot(session.mute);
        if (session.sim.ordersDone > startOrders) {
          if (session.sim.tier > startTier) {
            playUnlock(session.mute);
            setBanner("Tier 2 is open. Fast belts, tunnels, filters, foundries.");
          } else playOrder(session.mute);
          if (startOrders < 8 && session.sim.ordersDone >= 8) session.victoryOpen = true;
          bump();
        }
        advanceCoach(session);
      }
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const width = Math.max(1, rect.width);
      const height = Math.max(1, rect.height);
      if (!session.fitted) {
        const fit = Math.min(width, height) / (26 * 48);
        session.camera.zoom = Math.min(1.05, Math.max(0.34, fit));
        session.camera.y -= 130 / session.camera.zoom;
        session.fitted = true;
      }
      const pw = Math.round(width * dpr);
      const ph = Math.round(height * dpr);
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      renderFrame(ctx, {
        sim: session.sim,
        camera: session.camera,
        width,
        height,
        dpr,
        hover: session.hover,
        tool: session.tool,
        dir: session.dir,
        selected: session.selected,
        pendingTunnel: session.pendingTunnel,
        alpha,
        paused: session.paused,
      });
      if (session.selected && !at(session.sim, session.selected.x, session.selected.y)) session.selected = null;
      const iron: { x: number; y: number }[] = [];
      for (let i = 0; i < session.sim.ground.length && iron.length < 4; i++) {
        if (session.sim.ground[i] !== "iron") continue;
        const tx = i % 48;
        const ty = Math.floor(i / 48);
        iron.push({
          x: ((tx + 0.5) * 48 - session.camera.x) * session.camera.zoom + width / 2,
          y: ((ty + 0.5) * 48 - session.camera.y) * session.camera.zoom + height / 2,
        });
      }
      (window as unknown as { __bw?: () => unknown }).__bw = () => ({
        x: session.camera.x,
        y: session.camera.y,
        zoom: session.camera.zoom,
        miners: session.sim.buildings.filter((building) => building?.kind === "miner").length,
        belts: session.sim.buildings.filter((building) => building?.kind === "belt").length,
        hq: session.sim.hq,
        orders: session.sim.ordersDone,
        keys: [...keys.current],
        iron,
      });
      saveClock += dt;
      if (saveClock > 5) {
        persist(session);
        saveClock = 0;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    const onHide = () => {
      if (sessionRef.current) persist(sessionRef.current);
    };
    const onWheel = (event: WheelEvent) => {
      const session = sessionRef.current;
      if (!session) return;
      event.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const world = screenToWorld(event.clientX, event.clientY, session.camera, rect);
      const next = Math.min(1.85, Math.max(0.32, session.camera.zoom * Math.exp(-event.deltaY * 0.001)));
      const sx = event.clientX - rect.left - rect.width / 2;
      const sy = event.clientY - rect.top - rect.height / 2;
      session.camera.zoom = next;
      session.camera.x = world.x - sx / next;
      session.camera.y = world.y - sy / next;
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onHide);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onHide);
      canvas.removeEventListener("wheel", onWheel);
    };
  }, [phase]);

  useEffect(() => {
    if (phase !== "play") return;
    const id = window.setInterval(() => bump(), 200);
    return () => window.clearInterval(id);
  }, [phase]);

  useEffect(() => {
    if (phase !== "play") return;
    const down = (event: KeyboardEvent) => {
      const session = sessionRef.current;
      if (!session) return;
      keys.current.add(event.key.toLowerCase());
      if (event.key === " " || event.key.startsWith("Arrow")) event.preventDefault();
      if (event.repeat) return;
      if (event.key === " ") {
        session.paused = !session.paused;
        persist(session);
        bump();
      } else if (event.key === "Escape") {
        session.tool = "hand";
        session.pendingTunnel = null;
        setCodex(false);
        bump();
      } else if (event.key.toLowerCase() === "r") {
        turn(session);
        bump();
      } else if (event.key === "x" || event.key === "Delete" || event.key === "Backspace") {
        if (session.selected) deleteAt(session, session.selected.x, session.selected.y);
        bump();
      } else if (event.key.toLowerCase() === "f") {
        setCodex((open) => !open);
      } else if (event.key.toLowerCase() === "m") {
        session.mute = !session.mute;
        persist(session);
        bump();
      } else {
        const tool = toolOfKey(event.key);
        if (tool) {
          arm(session, tool);
          bump();
        }
      }
    };
    const up = (event: KeyboardEvent) => {
      keys.current.delete(event.key.toLowerCase());
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      keys.current.clear();
    };
  }, [phase]);

  function begin(session: Session) {
    sessionRef.current = session;
    unlockAudio();
    setConfirmNew(false);
    setCodex(false);
    setPhase("play");
    persist(session);
    setHasSave(true);
  }

  function continueFloor() {
    const raw = localStorage.getItem(SAVE_KEY);
    const loaded = raw ? parseSave(raw) : null;
    if (!loaded) {
      setNote("That save could not be read. This is a new floor.");
      begin(freshSession(randomSeed()));
      return;
    }
    const session = freshSession(loaded.state.seed);
    session.sim = loaded.state;
    session.camera = loaded.camera;
    session.mute = loaded.mute;
    session.coach = loaded.coach;
    session.dismissedCoach = loaded.dismissedCoach;
    session.tool = "hand";
    session.fitted = true;
    begin(session);
  }

  function newFloor() {
    setNote(null);
    begin(freshSession(randomSeed()));
  }

  const session = sessionRef.current;
  const playing = phase === "play" && session;
  const order = playing ? activeOrder(session.sim.ordersDone) : null;
  const selected =
    playing && session.selected ? at(session.sim, session.selected.x, session.selected.y) : null;
  const fault =
    playing && session.selected && selected
      ? buildingFault(session.sim, session.selected.x, session.selected.y)
      : null;

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-paper text-ink" data-rev={rev}>
      {playing ? (
        <canvas
          ref={canvasRef}
          className="absolute inset-0 z-0 h-full w-full touch-none"
          onContextMenu={(event) => event.preventDefault()}
          onPointerDown={(event) => {
            const current = sessionRef.current;
            const canvas = canvasRef.current;
            if (!current || !canvas) return;
            try {
              canvas.setPointerCapture(event.pointerId);
            } catch {
              /* Synthetic events and some browsers reject capture. Placement still works. */
            }
            points.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
            if (points.current.size === 2) {
              const [a, b] = [...points.current.values()];
              pinch.current = {
                dist: Math.hypot(a!.x - b!.x, a!.y - b!.y),
                zoom: current.camera.zoom,
              };
              gesture.current = null;
              return;
            }
            const cell = cellFromEvent(current, canvas, event.clientX, event.clientY);
            const belt =
              !current.panMode && (current.tool === "belt" || current.tool === "fast") && event.button === 0
                ? cell
                : null;
            gesture.current = {
              id: event.pointerId,
              button: event.button,
              x: event.clientX,
              y: event.clientY,
              lastX: event.clientX,
              lastY: event.clientY,
              dragged: false,
              belt,
              panning: event.button === 1 || current.panMode,
            };
            if (event.button === 0 && !current.panMode) {
              useTool(current, cell);
              advanceCoach(current);
              bump();
            }
          }}
          onPointerMove={(event) => {
            const current = sessionRef.current;
            const canvas = canvasRef.current;
            if (!current || !canvas) return;
            points.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
            if (points.current.size >= 2 && pinch.current) {
              const [a, b] = [...points.current.values()];
              const dist = Math.hypot(a!.x - b!.x, a!.y - b!.y);
              const midX = (a!.x + b!.x) / 2;
              const midY = (a!.y + b!.y) / 2;
              const rect = canvas.getBoundingClientRect();
              const world = screenToWorld(midX, midY, current.camera, rect);
              const next = Math.min(1.85, Math.max(0.32, pinch.current.zoom * (dist / pinch.current.dist)));
              const sx = midX - rect.left - rect.width / 2;
              const sy = midY - rect.top - rect.height / 2;
              current.camera.zoom = next;
              current.camera.x = world.x - sx / next;
              current.camera.y = world.y - sy / next;
              return;
            }
            const cell = cellFromEvent(current, canvas, event.clientX, event.clientY);
            current.hover = cell;
            const active = gesture.current;
            if (!active || active.id !== event.pointerId) return;
            const moved = Math.hypot(event.clientX - active.x, event.clientY - active.y) > 5;
            if (moved) active.dragged = true;
            if (active.button === 2 && active.dragged) active.panning = true;
            if (active.panning) {
              current.camera.x -= (event.clientX - active.lastX) / current.camera.zoom;
              current.camera.y -= (event.clientY - active.lastY) / current.camera.zoom;
              active.lastX = event.clientX;
              active.lastY = event.clientY;
              return;
            }
            if (active.belt && (current.tool === "belt" || current.tool === "fast")) {
              active.belt = extendBelt(current, active.belt, cell, current.tool);
              advanceCoach(current);
            }
          }}
          onPointerUp={(event) => {
            const current = sessionRef.current;
            const canvas = canvasRef.current;
            points.current.delete(event.pointerId);
            if (points.current.size < 2) pinch.current = null;
            const active = gesture.current;
            gesture.current = null;
            if (!current || !canvas || !active || active.id !== event.pointerId) return;
            if (active.button === 2 && !active.dragged) {
              if (current.pendingTunnel) current.pendingTunnel = null;
              else {
                const cell = cellFromEvent(current, canvas, event.clientX, event.clientY);
                deleteAt(current, cell.x, cell.y);
              }
              bump();
            }
          }}
        />
      ) : null}

      {phase !== "play" ? (
        <div className="flex h-full items-center justify-center px-4">
          <div className="w-full max-w-md rounded-2xl border border-line bg-paper p-8">
            <p className="font-display text-4xl text-ink">Brightworks</p>
            <p className="mt-2 text-pretty text-muted">A charter on a bright floor.</p>
            <p className="mt-4 text-pretty text-sm leading-6 text-ink">
              Mine the colored patches, belt the ore through smelters and assemblers, and fill the
              depot's orders. The fourth order opens a second tier of machines.
            </p>
            {note ? <p className="mt-3 text-sm text-muted">{note}</p> : null}
            <div className="mt-6 flex flex-wrap gap-2">
              {hasSave ? (
                <button type="button" className="min-h-11 rounded-full bg-cobalt px-5 text-sm font-medium text-paper" onClick={continueFloor}>
                  Continue
                </button>
              ) : (
                <button type="button" className="min-h-11 rounded-full bg-cobalt px-5 text-sm font-medium text-paper" onClick={newFloor}>
                  Open the floor
                </button>
              )}
              {hasSave ? (
                <button type="button" className="min-h-11 rounded-full border border-line px-5 text-sm font-medium" onClick={() => setConfirmNew(true)}>
                  New floor
                </button>
              ) : null}
            </div>
            {confirmNew ? (
              <div className="mt-4 rounded-xl border border-line bg-paper-2 p-3">
                <p className="text-sm">This replaces the saved floor.</p>
                <div className="mt-2 flex gap-2">
                  <button type="button" className="min-h-11 rounded-full bg-ink px-4 text-sm text-paper" onClick={newFloor}>
                    Replace the floor
                  </button>
                  <button type="button" className="min-h-11 rounded-full px-4 text-sm" onClick={() => setConfirmNew(false)}>
                    Keep it
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {playing && order ? (
        <div className="pointer-events-none absolute inset-0 z-10 flex flex-col">
          <div className="flex flex-wrap items-start gap-2 p-3">
            <div className="pointer-events-none">
              <p className="font-display text-xl leading-none">Brightworks</p>
              <p className="mt-1 text-xs tabular-nums text-muted">Seed {session.sim.seed}</p>
            </div>
            <section className="pointer-events-auto min-w-0 flex-1 rounded-2xl border border-line bg-paper px-3 py-2" aria-label="Current order">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="font-display text-lg leading-tight">{order.name}</h2>
                <p className="shrink-0 text-xs tabular-nums text-muted">
                  {session.sim.ordersDone < 8 ? `Order ${session.sim.ordersDone + 1} of 8` : `Bonus ${session.sim.ordersDone - 7}`}
                </p>
              </div>
              <ul className="mt-1 flex flex-col gap-1">
                {order.lines.map((line) => {
                  const have = session.sim.hq[line.id] ?? 0;
                  const pct = Math.min(1, have / line.count);
                  return (
                    <li key={line.id} className="flex items-center gap-2 text-sm">
                      <Swatch id={line.id} />
                      <span className="min-w-0 flex-1 truncate">{ITEM_NAME[line.id]}</span>
                      <span className="tabular-nums text-muted">
                        {Math.min(have, line.count)}/{line.count}
                      </span>
                      <span className="h-1.5 w-16 overflow-hidden rounded-full bg-paper-2" aria-hidden="true">
                        <span className="block h-full bg-cobalt" style={{ width: `${pct * 100}%` }} />
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
            <div className="pointer-events-auto ml-auto flex gap-1">
              <IconButton label={session.paused ? "Resume" : "Pause"} onClick={() => { session.paused = !session.paused; persist(session); bump(); }}>
                {session.paused ? <Play className="size-5" /> : <Pause className="size-5" />}
              </IconButton>
              <IconButton label={session.mute ? "Unmute" : "Mute"} pressed={session.mute} onClick={() => { session.mute = !session.mute; persist(session); bump(); }}>
                {session.mute ? <VolumeX className="size-5" /> : <Volume2 className="size-5" />}
              </IconButton>
              <IconButton label="Codex" pressed={codex} onClick={() => setCodex((open) => !open)}>
                <BookOpen className="size-5" />
              </IconButton>
              <IconButton label={session.panMode ? "Stop panning" : "Pan the floor"} pressed={session.panMode} onClick={() => { session.panMode = !session.panMode; bump(); }}>
                <Move className="size-5" />
              </IconButton>
            </div>
          </div>

          {banner ? (
            <p className="pointer-events-none mx-auto mt-1 rounded-full border border-line bg-paper px-4 py-2 text-sm">{banner}</p>
          ) : null}

          <div className="min-h-0 flex-1" />

          {session.coach < COACH.length && !session.dismissedCoach ? (
            <div className="pointer-events-auto mx-3 mb-2 flex max-w-xl items-start gap-3 rounded-2xl border border-line bg-paper px-3 py-2">
              <p className="flex-1 text-sm text-pretty">{COACH[session.coach]}</p>
              <button type="button" className="min-h-11 min-w-11 text-muted" aria-label="Dismiss coach" onClick={() => { session.dismissedCoach = true; bump(); }}>
                <X className="mx-auto size-4" />
              </button>
            </div>
          ) : null}

          {selected && session.selected ? (
            <Inspector
              session={session}
              fault={fault?.text ?? null}
              info={fault?.level === "info"}
              onChange={() => bump()}
            />
          ) : null}

          <div className="pointer-events-auto pad-safe border-t border-line bg-paper">
            <div className="flex items-stretch gap-1 overflow-x-auto px-2 py-2">
              <button type="button" className="flex min-h-11 min-w-11 shrink-0 flex-col items-center justify-center rounded-xl border border-line px-2 text-ink" aria-label="Turn" onClick={() => { turn(session); bump(); }}>
                <RotateCw className="size-5" />
                <span className="text-xs text-muted">{DIR_NAME[session.dir]}</span>
              </button>
              {HOTBAR.map((entry) => {
                const Icon = ICONS[entry.tool];
                const locked = entry.tier > session.sim.tier;
                const armed = session.tool === entry.tool;
                return (
                  <button
                    key={entry.tool}
                    type="button"
                    disabled={locked}
                    aria-pressed={armed}
                    title={entry.key ? `${entry.name} (${entry.key})` : entry.name}
                    className={`flex min-h-11 w-14 shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl border px-1 text-xs ${armed ? "border-cobalt text-ink" : "border-transparent text-muted"} ${locked ? "opacity-40" : ""}`}
                    onClick={() => { arm(session, entry.tool); bump(); }}
                  >
                    <Icon className="size-5" />
                    <span className="max-w-full truncate">{SHORT[entry.tool]}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}

      {playing && session.paused ? (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-start justify-center bg-paper/50 pt-24">
          <div className="pointer-events-auto rounded-2xl border border-line bg-paper px-6 py-4 text-center">
            <p className="font-display text-2xl">Paused</p>
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <button type="button" className="min-h-11 rounded-full bg-cobalt px-4 text-sm text-paper" onClick={() => { session.paused = false; bump(); }}>
                Resume
              </button>
              <button type="button" className="min-h-11 rounded-full border border-line px-4 text-sm" onClick={() => setConfirmNew(true)}>
                New floor
              </button>
            </div>
            {confirmNew ? (
              <div className="mt-3">
                <p className="text-sm text-muted">This replaces the saved floor.</p>
                <button type="button" className="mt-2 min-h-11 rounded-full bg-ink px-4 text-sm text-paper" onClick={newFloor}>
                  Replace the floor
                </button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {playing && session.victoryOpen ? (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-paper/70 px-4">
          <div className="w-full max-w-md rounded-2xl border border-line bg-paper p-6">
            <p className="font-display text-3xl">Charter complete</p>
            <p className="mt-2 text-pretty text-sm leading-6 text-muted">
              The depot has its relay. The floor stays. Bonus orders will keep asking, a little louder each time.
            </p>
            <button
              type="button"
              className="mt-5 min-h-11 rounded-full bg-cobalt px-5 text-sm font-medium text-paper"
              onClick={() => {
                session.victoryOpen = false;
                bump();
              }}
            >
              Keep the floor
            </button>
          </div>
        </div>
      ) : null}

      {playing && codex ? (
        <div className="absolute inset-y-0 right-0 z-30 flex w-full max-w-md flex-col border-l border-line bg-paper">
          <div className="flex items-center justify-between px-4 py-3">
            <h2 className="font-display text-2xl">Codex</h2>
            <button type="button" className="min-h-11 min-w-11" aria-label="Close codex" onClick={() => setCodex(false)}>
              <X className="mx-auto size-5" />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-8 text-sm leading-6">
            <p className="text-pretty text-muted">Buildings are free. The puzzle is the line.</p>
            <h3 className="mt-4 font-display text-lg">Ratios</h3>
            <ul className="mt-1 list-disc pl-4">
              <li>1 miner feeds 2 smelters.</li>
              <li>2 smelters feed 1 constructor.</li>
              <li>A normal belt carries 2 items a second: two miners, not three.</li>
              <li>A fast belt carries 4. It unlocks with Spark, the fourth order.</li>
              <li>One plate constructor and one rod constructor feed two frame assemblers.</li>
            </ul>
            <h3 className="mt-4 font-display text-lg">Recipes</h3>
            <ul className="mt-2 flex flex-col gap-2">
              {RECIPES.filter((recipe) => recipe.machine !== "miner").map((recipe) => (
                <li key={recipe.id} className="rounded-xl border border-line px-3 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span>{ITEM_NAME[recipe.output]}</span>
                    <span className="text-xs tabular-nums text-muted">
                      {recipe.ticks / SIM_HZ}s · tier {recipe.tier}
                    </span>
                  </div>
                  <p className="text-muted">
                    {recipe.inputs.map((input) => ITEM_NAME[input.id]).join(" + ") || "Patch"} → {ITEM_NAME[recipe.output]}
                  </p>
                </li>
              ))}
            </ul>
            <h3 className="mt-4 font-display text-lg">Keys</h3>
            <ul className="mt-1 text-muted">
              <li>WASD or arrows pan. A and left move toward the west.</li>
              <li>R turns the ghost, or the selected building if the hand is armed.</li>
              <li>Space pauses. F is the codex. M mutes. Esc returns to the hand.</li>
              <li>Right-click deletes. Right-drag pans. Scroll zooms.</li>
            </ul>
          </div>
        </div>
      ) : null}
    </main>
  );
}

function IconButton({
  label,
  pressed,
  onClick,
  children,
}: {
  label: string;
  pressed?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      className={`flex min-h-11 min-w-11 items-center justify-center rounded-full border ${pressed ? "border-cobalt" : "border-line"} bg-paper`}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function Inspector({
  session,
  fault,
  info,
  onChange,
}: {
  session: Session;
  fault: string | null;
  info: boolean;
  onChange: () => void;
}) {
  const cell = session.selected;
  if (!cell) return null;
  const building = at(session.sim, cell.x, cell.y);
  if (!building) return null;
  const choices = recipesFor(building.kind, session.sim.tier);
  const lockedChoices = building.kind === "constructor" || building.kind === "assembler" || building.kind === "assembler2";
  return (
    <section className="pointer-events-auto mx-3 mb-2 max-w-md rounded-2xl border border-line bg-paper p-3" aria-label="Building">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="font-display text-lg leading-tight">{MACHINE_NAMES[building.kind]}</h2>
          <p className="text-xs text-muted">Facing {DIR_NAME[building.dir]}</p>
        </div>
        <div className="flex gap-1">
          {building.kind !== "depot" ? (
            <>
              <button type="button" className="min-h-11 min-w-11 rounded-full border border-line" aria-label="Rotate" onClick={() => { rotateBuilding(building); onChange(); }}>
                <RotateCw className="mx-auto size-4" />
              </button>
              <button type="button" className="min-h-11 min-w-11 rounded-full border border-line" aria-label="Delete" onClick={() => { deleteAt(session, cell.x, cell.y); onChange(); }}>
                <Trash2 className="mx-auto size-4" />
              </button>
            </>
          ) : null}
        </div>
      </div>
      {fault ? <p className={`mt-2 text-sm ${info ? "text-muted" : "text-ink"}`}>{fault}</p> : null}
      {lockedChoices ? (
        <div className="mt-2 flex flex-wrap gap-1">
          {choices.map((recipe) => (
            <button
              key={recipe.id}
              type="button"
              aria-pressed={building.recipe === recipe.id}
              className={`min-h-11 rounded-full border px-3 text-sm ${building.recipe === recipe.id ? "border-cobalt" : "border-line"}`}
              onClick={() => {
                building.recipe = recipe.id;
                onChange();
              }}
            >
              {ITEM_NAME[recipe.output]}
            </button>
          ))}
        </div>
      ) : null}
      {building.kind === "filter" ? (
        <div className="mt-2 flex max-h-28 flex-wrap gap-1 overflow-y-auto">
          <button type="button" aria-pressed={building.filter == null} className={`min-h-11 rounded-full border px-3 text-sm ${building.filter == null ? "border-cobalt" : "border-line"}`} onClick={() => { building.filter = null; onChange(); }}>
            Forward
          </button>
          {(Object.keys(ITEM_NAME) as ItemId[]).map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={building.filter === id}
              className={`inline-flex min-h-11 items-center gap-1 rounded-full border px-2 text-xs ${building.filter === id ? "border-cobalt" : "border-line"}`}
              onClick={() => {
                building.filter = id;
                onChange();
              }}
            >
              <Swatch id={id} />
              {ITEM_NAME[id]}
            </button>
          ))}
        </div>
      ) : null}
      {building.kind === "storage" ? <p className="mt-2 text-sm tabular-nums text-muted">{building.slots.length} / 50</p> : null}
    </section>
  );
}
