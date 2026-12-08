export const SIM_HZ = 20;
export const MAP_SIZE = 48;
export const CENTER = 23;
export const TILE = 48;

export type Dir = 0 | 1 | 2 | 3;
export type ResourceId = "iron" | "copper" | "quartz";

export type ItemId =
  | "iron-ore"
  | "iron-ingot"
  | "iron-plate"
  | "iron-rod"
  | "copper-ore"
  | "copper-ingot"
  | "copper-wire"
  | "quartz"
  | "lens"
  | "alloy-ingot"
  | "alloy-plate"
  | "frame"
  | "circuit"
  | "engine"
  | "sensor"
  | "relay";

export type Kind =
  | "belt"
  | "fast"
  | "splitter"
  | "merger"
  | "filter"
  | "tunnel-in"
  | "tunnel-out"
  | "storage"
  | "depot"
  | "miner"
  | "smelter"
  | "constructor"
  | "assembler"
  | "foundry"
  | "assembler2";

export type ToolId =
  | "hand"
  | "miner"
  | "belt"
  | "splitter"
  | "merger"
  | "smelter"
  | "constructor"
  | "assembler"
  | "storage"
  | "fast"
  | "tunnel"
  | "filter"
  | "foundry"
  | "assembler2";

export type BeltItem = { id: ItemId; step: number };

export type Building = {
  kind: Kind;
  dir: Dir;
  item: BeltItem | null;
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

export type State = {
  seed: number;
  tick: number;
  tier: 1 | 2;
  ordersDone: number;
  victory: boolean;
  hq: Partial<Record<ItemId, number>>;
  ground: (ResourceId | null)[];
  buildings: (Building | null)[];
};

export type Camera = { x: number; y: number; zoom: number };

export const DX = [0, 1, 0, -1] as const;
export const DY = [-1, 0, 1, 0] as const;

export function left(d: Dir): Dir {
  return ((d + 3) % 4) as Dir;
}
export function right(d: Dir): Dir {
  return ((d + 1) % 4) as Dir;
}
export function back(d: Dir): Dir {
  return ((d + 2) % 4) as Dir;
}

export function idx(x: number, y: number): number {
  return y * MAP_SIZE + x;
}

export function inBounds(x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < MAP_SIZE && y < MAP_SIZE;
}

export function isMachine(kind: Kind): boolean {
  return (
    kind === "miner" ||
    kind === "smelter" ||
    kind === "constructor" ||
    kind === "assembler" ||
    kind === "foundry" ||
    kind === "assembler2"
  );
}

export function isBeltLike(kind: Kind): boolean {
  return kind === "belt" || kind === "fast" || kind === "tunnel-in" || kind === "tunnel-out";
}

export function tileThreshold(kind: Kind): number {
  return kind === "fast" ? 5 : 10;
}

export function makeBuilding(
  kind: Kind,
  dir: Dir,
  resource: ResourceId | null = null,
): Building {
  return {
    kind,
    dir,
    item: null,
    hold: null,
    rr: 0,
    filter: null,
    slots: [],
    buf: {},
    outId: null,
    outCount: 0,
    craft: 0,
    pending: null,
    craftOut: null,
    recipe: null,
    resource,
  };
}
