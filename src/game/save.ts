import type { Building, Camera, Dir, ItemId, Kind, ResourceId, State } from "./types.ts";
import { CENTER, MAP_SIZE, idx, makeBuilding } from "./types.ts";
import { createState } from "./sim.ts";

export const SAVE_KEY = "brightworks.v1";

export type SaveFile = {
  v: 1;
  seed: number;
  tick: number;
  tier: 1 | 2;
  ordersDone: number;
  victory: boolean;
  hq: Partial<Record<ItemId, number>>;
  ground: string;
  buildings: SavedBuilding[];
  camera: Camera;
  mute: boolean;
  coach: number;
  dismissedCoach: boolean;
};

type SavedBuilding = {
  x: number;
  y: number;
  kind: Kind;
  dir: Dir;
  item: { id: ItemId; step: number } | null;
  hold: ItemId | null;
  rr: number;
  filter: ItemId | null;
  slots: ItemId[];
  buf: Partial<Record<ItemId, number>>;
  outId: ItemId | null;
  outCount: number;
  craft: number;
  pending: ItemId | null;
  craftOut: ItemId | null;
  recipe: string | null;
  resource: ResourceId | null;
};

const KINDS = new Set<Kind>([
  "belt",
  "fast",
  "splitter",
  "merger",
  "filter",
  "tunnel-in",
  "tunnel-out",
  "storage",
  "depot",
  "miner",
  "smelter",
  "constructor",
  "assembler",
  "foundry",
  "assembler2",
]);

export function encodeGround(ground: (ResourceId | null)[]): string {
  let out = "";
  for (const cell of ground) {
    out += cell === "iron" ? "i" : cell === "copper" ? "c" : cell === "quartz" ? "q" : ".";
  }
  return out;
}

export function decodeGround(raw: string): (ResourceId | null)[] | null {
  if (raw.length !== MAP_SIZE * MAP_SIZE) return null;
  const ground: (ResourceId | null)[] = [];
  for (const ch of raw) {
    if (ch === ".") ground.push(null);
    else if (ch === "i") ground.push("iron");
    else if (ch === "c") ground.push("copper");
    else if (ch === "q") ground.push("quartz");
    else return null;
  }
  return ground;
}

function isDir(n: number): n is Dir {
  return n === 0 || n === 1 || n === 2 || n === 3;
}

export function captureSave(
  state: State,
  camera: Camera,
  mute: boolean,
  coach: number,
  dismissedCoach: boolean,
): SaveFile {
  const buildings: SavedBuilding[] = [];
  for (let y = 0; y < MAP_SIZE; y++) {
    for (let x = 0; x < MAP_SIZE; x++) {
      const building = state.buildings[idx(x, y)];
      if (!building) continue;
      buildings.push({
        x,
        y,
        kind: building.kind,
        dir: building.dir,
        item: building.item ? { id: building.item.id, step: building.item.step } : null,
        hold: building.hold,
        rr: building.rr,
        filter: building.filter,
        slots: [...building.slots],
        buf: { ...building.buf },
        outId: building.outId,
        outCount: building.outCount,
        craft: building.craft,
        pending: building.pending,
        craftOut: building.craftOut,
        recipe: building.recipe,
        resource: building.resource,
      });
    }
  }
  return {
    v: 1,
    seed: state.seed,
    tick: state.tick,
    tier: state.ordersDone >= 4 ? 2 : 1,
    ordersDone: state.ordersDone,
    victory: state.ordersDone >= 8,
    hq: { ...state.hq },
    ground: encodeGround(state.ground),
    buildings,
    camera: { ...camera },
    mute,
    coach,
    dismissedCoach,
  };
}

export function applySave(file: SaveFile): { state: State; camera: Camera; mute: boolean; coach: number; dismissedCoach: boolean } | null {
  if (file.v !== 1) return null;
  const ground = decodeGround(file.ground);
  if (!ground) return null;
  const state = createState(typeof file.seed === "number" ? file.seed : 1);
  state.ground = ground;
  state.buildings = Array<Building | null>(MAP_SIZE * MAP_SIZE).fill(null);
  state.tick = file.tick | 0;
  state.ordersDone = file.ordersDone | 0;
  state.tier = state.ordersDone >= 4 ? 2 : 1;
  state.victory = state.ordersDone >= 8;
  state.hq = { ...file.hq };
  for (const saved of file.buildings) {
    if (!KINDS.has(saved.kind) || !isDir(saved.dir)) continue;
    if (saved.x < 0 || saved.y < 0 || saved.x >= MAP_SIZE || saved.y >= MAP_SIZE) continue;
    const building = makeBuilding(saved.kind, saved.dir, saved.resource ?? null);
    building.item = saved.item ? { id: saved.item.id, step: saved.item.step | 0 } : null;
    building.hold = saved.hold ?? null;
    building.rr = saved.rr | 0;
    building.filter = saved.filter ?? null;
    building.slots = Array.isArray(saved.slots) ? [...saved.slots] : [];
    building.buf = { ...(saved.buf ?? {}) };
    building.outId = saved.outId ?? null;
    building.outCount = saved.outCount | 0;
    building.craft = saved.craft | 0;
    building.pending = saved.pending ?? null;
    building.craftOut = saved.craftOut ?? null;
    building.recipe = saved.recipe ?? null;
    building.resource = saved.resource ?? null;
    state.buildings[idx(saved.x, saved.y)] = building;
  }
  if (state.buildings[idx(CENTER, CENTER)]?.kind !== "depot") {
    state.buildings[idx(CENTER, CENTER)] = makeBuilding("depot", 1);
  }
  const camera = file.camera ?? { x: (CENTER + 0.5) * 48, y: (CENTER + 0.5) * 48, zoom: 1 };
  return {
    state,
    camera,
    mute: Boolean(file.mute),
    coach: file.coach | 0,
    dismissedCoach: Boolean(file.dismissedCoach),
  };
}

export function parseSave(raw: string): ReturnType<typeof applySave> {
  try {
    const file = JSON.parse(raw) as SaveFile;
    return applySave(file);
  } catch {
    return null;
  }
}
