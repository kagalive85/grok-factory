import type { ItemId, Kind, ResourceId, ToolId } from "./types.ts";

export type Recipe = {
  id: string;
  machine: "miner" | "smelter" | "constructor" | "assembler" | "foundry" | "assembler2";
  inputs: { id: ItemId; n: number }[];
  output: ItemId;
  ticks: number;
  tier: 1 | 2;
};

export type OrderLine = { id: ItemId; count: number };

export type StoryOrder = {
  id: string;
  name: string;
  lines: OrderLine[];
};

export const ITEM_NAME: Record<ItemId, string> = {
  "iron-ore": "Iron ore",
  "iron-ingot": "Iron ingot",
  "iron-plate": "Iron plate",
  "iron-rod": "Iron rod",
  "copper-ore": "Copper ore",
  "copper-ingot": "Copper ingot",
  "copper-wire": "Copper wire",
  quartz: "Quartz",
  lens: "Lens",
  "alloy-ingot": "Alloy ingot",
  "alloy-plate": "Alloy plate",
  frame: "Frame",
  circuit: "Circuit",
  engine: "Engine",
  sensor: "Sensor",
  relay: "Relay",
};

export const ALL_ITEMS = Object.keys(ITEM_NAME) as ItemId[];

export type Family = "iron" | "copper" | "quartz" | "alloy" | "built";

export const ITEM_FAMILY: Record<ItemId, Family> = {
  "iron-ore": "iron",
  "iron-ingot": "iron",
  "iron-plate": "iron",
  "iron-rod": "iron",
  "copper-ore": "copper",
  "copper-ingot": "copper",
  "copper-wire": "copper",
  quartz: "quartz",
  lens: "quartz",
  "alloy-ingot": "alloy",
  "alloy-plate": "alloy",
  frame: "built",
  circuit: "built",
  engine: "built",
  sensor: "built",
  relay: "built",
};

export const FAMILY_HEX: Record<Exclude<Family, "alloy">, string> = {
  iron: "#2F5FD0",
  copper: "#E07A2F",
  quartz: "#14938F",
  built: "#1C2430",
};

export const RESOURCE_YIELD: Record<ResourceId, ItemId> = {
  iron: "iron-ore",
  copper: "copper-ore",
  quartz: "quartz",
};

export const RECIPES: Recipe[] = [
  { id: "mine-iron", machine: "miner", inputs: [], output: "iron-ore", ticks: 20, tier: 1 },
  { id: "mine-copper", machine: "miner", inputs: [], output: "copper-ore", ticks: 20, tier: 1 },
  { id: "mine-quartz", machine: "miner", inputs: [], output: "quartz", ticks: 20, tier: 1 },
  { id: "smelt-iron", machine: "smelter", inputs: [{ id: "iron-ore", n: 1 }], output: "iron-ingot", ticks: 40, tier: 1 },
  { id: "smelt-copper", machine: "smelter", inputs: [{ id: "copper-ore", n: 1 }], output: "copper-ingot", ticks: 40, tier: 1 },
  { id: "plate", machine: "constructor", inputs: [{ id: "iron-ingot", n: 1 }], output: "iron-plate", ticks: 20, tier: 1 },
  { id: "rod", machine: "constructor", inputs: [{ id: "iron-ingot", n: 1 }], output: "iron-rod", ticks: 20, tier: 1 },
  { id: "wire", machine: "constructor", inputs: [{ id: "copper-ingot", n: 1 }], output: "copper-wire", ticks: 20, tier: 1 },
  { id: "alloy-plate", machine: "constructor", inputs: [{ id: "alloy-ingot", n: 1 }], output: "alloy-plate", ticks: 20, tier: 2 },
  { id: "lens", machine: "constructor", inputs: [{ id: "quartz", n: 1 }], output: "lens", ticks: 20, tier: 2 },
  { id: "frame", machine: "assembler", inputs: [{ id: "iron-rod", n: 1 }, { id: "iron-plate", n: 1 }], output: "frame", ticks: 40, tier: 1 },
  { id: "circuit", machine: "assembler", inputs: [{ id: "copper-wire", n: 1 }, { id: "iron-plate", n: 1 }], output: "circuit", ticks: 40, tier: 1 },
  { id: "engine", machine: "assembler", inputs: [{ id: "frame", n: 1 }, { id: "circuit", n: 1 }], output: "engine", ticks: 40, tier: 2 },
  { id: "alloy", machine: "foundry", inputs: [{ id: "iron-ingot", n: 1 }, { id: "copper-ingot", n: 1 }], output: "alloy-ingot", ticks: 40, tier: 2 },
  { id: "sensor", machine: "assembler2", inputs: [{ id: "lens", n: 1 }, { id: "circuit", n: 1 }, { id: "alloy-plate", n: 1 }], output: "sensor", ticks: 40, tier: 2 },
  { id: "relay", machine: "assembler2", inputs: [{ id: "engine", n: 1 }, { id: "sensor", n: 1 }, { id: "alloy-plate", n: 1 }], output: "relay", ticks: 40, tier: 2 },
];

export function recipeById(id: string | null): Recipe | undefined {
  if (!id) return undefined;
  return RECIPES.find((r) => r.id === id);
}

export const STORY: StoryOrder[] = [
  { id: "plates", name: "First plates", lines: [{ id: "iron-plate", count: 16 }] },
  { id: "spool", name: "Spool", lines: [{ id: "copper-wire", count: 16 }] },
  { id: "skeleton", name: "Skeleton", lines: [{ id: "frame", count: 8 }] },
  { id: "spark", name: "Spark", lines: [{ id: "circuit", count: 8 }] },
  { id: "bright-stock", name: "Bright stock", lines: [{ id: "alloy-plate", count: 12 }] },
  { id: "drive", name: "Drive", lines: [{ id: "engine", count: 6 }] },
  { id: "sight", name: "Sight", lines: [{ id: "sensor", count: 6 }] },
  { id: "charter", name: "Charter relay", lines: [{ id: "relay", count: 4 }] },
];

export function activeOrder(ordersDone: number): { name: string; lines: OrderLine[]; bonus: boolean } {
  if (ordersDone < STORY.length) {
    const order = STORY[ordersDone]!;
    return { name: order.name, lines: order.lines, bonus: false };
  }
  const b = ordersDone - STORY.length;
  const base = STORY[b % STORY.length]!;
  const mult = 2 + Math.floor(b / STORY.length);
  return {
    name: `${base.name} reprise`,
    lines: base.lines.map((line) => ({ id: line.id, count: line.count * mult })),
    bonus: true,
  };
}

export type HotbarEntry = { key: string; tool: ToolId; name: string; tier: 1 | 2; kind: Kind | null };

export const HOTBAR: HotbarEntry[] = [
  { key: "1", tool: "hand", name: "Hand", tier: 1, kind: null },
  { key: "2", tool: "miner", name: "Miner", tier: 1, kind: "miner" },
  { key: "3", tool: "belt", name: "Conveyor", tier: 1, kind: "belt" },
  { key: "4", tool: "splitter", name: "Splitter", tier: 1, kind: "splitter" },
  { key: "5", tool: "merger", name: "Merger", tier: 1, kind: "merger" },
  { key: "6", tool: "smelter", name: "Smelter", tier: 1, kind: "smelter" },
  { key: "7", tool: "constructor", name: "Constructor", tier: 1, kind: "constructor" },
  { key: "8", tool: "assembler", name: "Assembler", tier: 1, kind: "assembler" },
  { key: "9", tool: "storage", name: "Storage", tier: 1, kind: "storage" },
  { key: "0", tool: "fast", name: "Fast conveyor", tier: 2, kind: "fast" },
  { key: "-", tool: "tunnel", name: "Underground", tier: 2, kind: null },
  { key: "=", tool: "filter", name: "Filter", tier: 2, kind: "filter" },
  { key: "", tool: "foundry", name: "Foundry", tier: 2, kind: "foundry" },
  { key: "", tool: "assembler2", name: "Assembler Mk2", tier: 2, kind: "assembler2" },
];

export function toolOfKey(key: string): ToolId | null {
  const hit = HOTBAR.find((entry) => entry.key === key);
  return hit ? hit.tool : null;
}

export function toolMeta(tool: ToolId): HotbarEntry {
  return HOTBAR.find((entry) => entry.tool === tool) ?? HOTBAR[0]!;
}

export const MACHINE_NAMES: Record<Kind, string> = {
  belt: "Conveyor",
  fast: "Fast conveyor",
  splitter: "Splitter",
  merger: "Merger",
  filter: "Filter",
  "tunnel-in": "Underground entrance",
  "tunnel-out": "Underground exit",
  storage: "Storage",
  depot: "Charter depot",
  miner: "Miner",
  smelter: "Smelter",
  constructor: "Constructor",
  assembler: "Assembler",
  foundry: "Foundry",
  assembler2: "Assembler Mk2",
};

export function recipesFor(kind: Kind, tier: 1 | 2): Recipe[] {
  return RECIPES.filter((recipe) => recipe.machine === kind && recipe.tier <= tier);
}

export function ticksForOutput(kind: Kind, output: ItemId | null): number {
  if (!output) return 20;
  const recipe = RECIPES.find((entry) => entry.machine === kind && entry.output === output);
  return recipe?.ticks ?? 20;
}
