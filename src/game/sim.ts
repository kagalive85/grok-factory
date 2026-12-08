import { ITEM_NAME, activeOrder, recipeById, RECIPES, RESOURCE_YIELD } from "./content.ts";
import { mulberry32 } from "./rng.ts";
import {
  type Building,
  type Dir,
  type ItemId,
  type Kind,
  type ResourceId,
  type State,
  CENTER,
  DX,
  DY,
  MAP_SIZE,
  back,
  idx,
  inBounds,
  isBeltLike,
  isMachine,
  left,
  makeBuilding,
  right,
  tileThreshold,
} from "./types.ts";

export function blankState(seed = 0): State {
  return {
    seed,
    tick: 0,
    tier: 1,
    ordersDone: 0,
    victory: false,
    hq: {},
    ground: Array<ResourceId | null>(MAP_SIZE * MAP_SIZE).fill(null),
    buildings: Array<Building | null>(MAP_SIZE * MAP_SIZE).fill(null),
  };
}

export function at(state: State, x: number, y: number): Building | null {
  if (!inBounds(x, y)) return null;
  return state.buildings[idx(x, y)] ?? null;
}

export function groundAt(state: State, x: number, y: number): ResourceId | null {
  if (!inBounds(x, y)) return null;
  return state.ground[idx(x, y)] ?? null;
}

function chebyshev(x: number, y: number): number {
  return Math.max(Math.abs(x - CENTER), Math.abs(y - CENTER));
}

function stampPatch(
  ground: (ResourceId | null)[],
  rng: () => number,
  resource: ResourceId,
  radius: number,
  minDist: number,
  maxDist: number,
) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const dist = minDist + Math.floor(rng() * (maxDist - minDist + 1));
    const angle = rng() * Math.PI * 2;
    const cx = Math.round(CENTER + Math.cos(angle) * dist);
    const cy = Math.round(CENTER + Math.sin(angle) * dist);
    const stamped: number[] = [];
    for (let y = cy - radius; y <= cy + radius; y++) {
      for (let x = cx - radius; x <= cx + radius; x++) {
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy > radius * radius) continue;
        if (!inBounds(x, y)) continue;
        if (chebyshev(x, y) <= 4) continue;
        const i = idx(x, y);
        if (ground[i]) continue;
        ground[i] = resource;
        stamped.push(i);
      }
    }
    if (stamped.length < 6) {
      for (const i of stamped) ground[i] = null;
      continue;
    }
    return;
  }
}

export function createState(seed: number): State {
  const state = blankState(seed >>> 0);
  const rng = mulberry32(state.seed);
  for (let n = 0; n < 3; n++) stampPatch(state.ground, rng, "iron", 2, 7, 12);
  for (let n = 0; n < 3; n++) stampPatch(state.ground, rng, "copper", 2, 8, 14);
  for (let n = 0; n < 2; n++) stampPatch(state.ground, rng, "quartz", 2, 16, 21);
  state.buildings[idx(CENTER, CENTER)] = makeBuilding("depot", 1);
  return state;
}

const TIER2: ReadonlySet<Kind> = new Set(["fast", "tunnel-in", "tunnel-out", "filter", "foundry", "assembler2"]);

export function canPlace(state: State, x: number, y: number, kind: Kind): boolean {
  if (!inBounds(x, y)) return false;
  if (x === CENTER && y === CENTER) return false;
  if (kind === "depot") return false;
  if (TIER2.has(kind) && state.tier < 2) return false;
  const g = state.ground[idx(x, y)];
  const b = state.buildings[idx(x, y)];
  if (kind === "miner") return g != null && b == null;
  if (g != null) return false;
  if ((kind === "belt" || kind === "fast") && b && (b.kind === "belt" || b.kind === "fast")) return true;
  return b == null;
}

export function place(state: State, x: number, y: number, kind: Kind, dir: Dir): boolean {
  if (!canPlace(state, x, y, kind)) return false;
  const i = idx(x, y);
  const existing = state.buildings[i];
  if (
    existing &&
    (kind === "belt" || kind === "fast") &&
    (existing.kind === "belt" || existing.kind === "fast")
  ) {
    existing.kind = kind;
    existing.dir = dir;
    return true;
  }
  const resource = kind === "miner" ? (state.ground[i] ?? null) : null;
  state.buildings[i] = makeBuilding(kind, dir, resource);
  return true;
}

export function insertBuilding(state: State, x: number, y: number, kind: Kind, dir: Dir): Building {
  const building = makeBuilding(kind, dir, kind === "miner" ? (state.ground[idx(x, y)] ?? null) : null);
  state.buildings[idx(x, y)] = building;
  return building;
}

export function removeBuilding(state: State, x: number, y: number): boolean {
  if (!inBounds(x, y)) return false;
  const building = state.buildings[idx(x, y)];
  if (!building || building.kind === "depot") return false;
  state.buildings[idx(x, y)] = null;
  return true;
}

export function rotateBuilding(building: Building) {
  if (building.kind === "depot") return;
  building.dir = ((building.dir + 1) % 4) as Dir;
}

export function tunnelSpan(
  from: { x: number; y: number },
  to: { x: number; y: number },
  dir: Dir,
): number | null {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (DX[dir] === 0) {
    if (dx !== 0 || DY[dir] === 0) return null;
    const step = dy / DY[dir];
    return step >= 1 && step <= 5 ? step : null;
  }
  if (dy !== 0) return null;
  const step = dx / DX[dir];
  return step >= 1 && step <= 5 ? step : null;
}

export function findTunnelExit(state: State, x: number, y: number, dir: Dir): { x: number; y: number } | null {
  for (let k = 1; k <= 5; k++) {
    const nx = x + DX[dir] * k;
    const ny = y + DY[dir] * k;
    if (!inBounds(nx, ny)) return null;
    const tile = state.buildings[idx(nx, ny)];
    if (tile && tile.kind === "tunnel-out" && tile.dir === dir) return { x: nx, y: ny };
  }
  return null;
}

function hasInputs(building: Building, inputs: { id: ItemId; n: number }[]): boolean {
  return inputs.every((input) => (building.buf[input.id] ?? 0) >= input.n);
}

function consume(building: Building, inputs: { id: ItemId; n: number }[]) {
  for (const input of inputs) {
    const next = (building.buf[input.id] ?? 0) - input.n;
    if (next <= 0) delete building.buf[input.id];
    else building.buf[input.id] = next;
  }
}

function pushOut(building: Building, id: ItemId): boolean {
  if (building.outCount >= 4) return false;
  if (building.outId && building.outId !== id) return false;
  building.outId = id;
  building.outCount += 1;
  return true;
}

function resolveRecipe(building: Building, state: State) {
  if (building.kind === "miner") {
    if (!building.resource) return undefined;
    const output = RESOURCE_YIELD[building.resource];
    return RECIPES.find((recipe) => recipe.machine === "miner" && recipe.output === output);
  }
  if (building.kind === "smelter") {
    if ((building.buf["iron-ore"] ?? 0) > 0) return recipeById("smelt-iron");
    if ((building.buf["copper-ore"] ?? 0) > 0) return recipeById("smelt-copper");
    return undefined;
  }
  if (building.kind === "foundry") {
    const recipe = recipeById("alloy");
    if (!recipe || state.tier < recipe.tier) return undefined;
    return recipe;
  }
  const recipe = recipeById(building.recipe);
  if (!recipe || recipe.machine !== building.kind) return undefined;
  if (state.tier < recipe.tier) return undefined;
  return recipe;
}

function produceMachine(building: Building, state: State) {
  if (!isMachine(building.kind)) return;
  if (building.pending) {
    if (pushOut(building, building.pending)) building.pending = null;
    return;
  }
  if (building.craft > 0) {
    building.craft -= 1;
    if (building.craft > 0) return;
    const out = building.craftOut;
    building.craftOut = null;
    if (!out || !pushOut(building, out)) {
      if (out) building.pending = out;
      return;
    }
  }
  const recipe = resolveRecipe(building, state);
  if (!recipe || !hasInputs(building, recipe.inputs)) return;
  consume(building, recipe.inputs);
  building.craft = recipe.ticks;
  building.craftOut = recipe.output;
}

export function machineAccepts(building: Building, id: ItemId, state: State): boolean {
  const have = building.buf[id] ?? 0;
  if (have >= 8) return false;
  if (building.kind === "miner") return false;
  if (building.kind === "smelter") {
    if (id !== "iron-ore" && id !== "copper-ore") return false;
    const other = id === "iron-ore" ? "copper-ore" : "iron-ore";
    return (building.buf[other] ?? 0) === 0;
  }
  if (building.kind === "foundry") return id === "iron-ingot" || id === "copper-ingot";
  const recipe = recipeById(building.recipe);
  if (!recipe || recipe.machine !== building.kind) return false;
  if (state.tier < recipe.tier) return false;
  return recipe.inputs.some((input) => input.id === id);
}

function addBuf(building: Building, id: ItemId) {
  building.buf[id] = (building.buf[id] ?? 0) + 1;
}

export function evaluateOrders(state: State) {
  for (let guard = 0; guard < 64; guard++) {
    const order = activeOrder(state.ordersDone);
    const ready = order.lines.every((line) => (state.hq[line.id] ?? 0) >= line.count);
    if (!ready) break;
    for (const line of order.lines) {
      state.hq[line.id] = (state.hq[line.id] ?? 0) - line.count;
    }
    state.ordersDone += 1;
    state.tier = state.ordersDone >= 4 ? 2 : 1;
    if (state.ordersDone >= 8) state.victory = true;
  }
}

function addHq(state: State, id: ItemId) {
  state.hq[id] = (state.hq[id] ?? 0) + 1;
  evaluateOrders(state);
}

function readyBeltEntering(state: State, mx: number, my: number, face: Dir): boolean {
  const nx = mx + DX[face];
  const ny = my + DY[face];
  if (!inBounds(nx, ny)) return false;
  const tile = state.buildings[idx(nx, ny)];
  if (!tile || !isBeltLike(tile.kind) || !tile.item) return false;
  if (tile.dir !== back(face)) return false;
  return tile.item.step >= tileThreshold(tile.kind);
}

function tryAccept(state: State, x: number, y: number, travel: Dir, id: ItemId, apply: boolean): boolean {
  if (!inBounds(x, y)) return false;
  const dst = state.buildings[idx(x, y)];
  if (!dst) return false;
  const face = back(travel);

  if (isBeltLike(dst.kind)) {
    if (dst.item) return false;
    if (dst.dir === face) return false;
    if (apply) dst.item = { id, step: 0 };
    return true;
  }
  if (dst.kind === "splitter" || dst.kind === "filter") {
    if (dst.hold) return false;
    if (dst.dir !== travel) return false;
    if (apply) dst.hold = id;
    return true;
  }
  if (dst.kind === "merger") {
    const backFace = back(dst.dir);
    const leftFace = left(dst.dir);
    const rightFace = right(dst.dir);
    const rank = face === backFace ? 0 : face === leftFace ? 1 : face === rightFace ? 2 : -1;
    if (rank < 0 || dst.hold) return false;
    const faces = [backFace, leftFace, rightFace];
    for (let r = 0; r < rank; r++) {
      if (readyBeltEntering(state, x, y, faces[r]!)) return false;
    }
    if (apply) dst.hold = id;
    return true;
  }
  if (isMachine(dst.kind)) {
    if (face === dst.dir) return false;
    if (!machineAccepts(dst, id, state)) return false;
    if (apply) addBuf(dst, id);
    return true;
  }
  if (dst.kind === "storage") {
    if (face === dst.dir) return false;
    if (dst.slots.length >= 50) return false;
    if (apply) dst.slots.push(id);
    return true;
  }
  if (dst.kind === "depot") {
    if (apply) addHq(state, id);
    return true;
  }
  return false;
}

function deliver(state: State, x: number, y: number, travel: Dir, id: ItemId): boolean {
  return tryAccept(state, x + DX[travel], y + DY[travel], travel, id, true);
}

export function canDeliver(state: State, x: number, y: number, travel: Dir, id: ItemId): boolean {
  return tryAccept(state, x + DX[travel], y + DY[travel], travel, id, false);
}

function ejectHold(state: State, x: number, y: number, dir: Dir, id: ItemId): boolean {
  return deliver(state, x, y, dir, id);
}

function ejectBuilding(state: State, x: number, y: number, building: Building) {
  if (isMachine(building.kind)) {
    if (building.outCount > 0 && building.outId && deliver(state, x, y, building.dir, building.outId)) {
      building.outCount -= 1;
      if (building.outCount === 0) building.outId = null;
    }
    return;
  }
  if (building.kind === "splitter" && building.hold) {
    const sides: Dir[] = [left(building.dir), building.dir, right(building.dir)];
    for (let k = 0; k < 3; k++) {
      const choice = ((building.rr + k) % 3) as 0 | 1 | 2;
      if (ejectHold(state, x, y, sides[choice]!, building.hold)) {
        building.hold = null;
        building.rr = (choice + 1) % 3;
        return;
      }
    }
    return;
  }
  if (building.kind === "merger" && building.hold) {
    if (ejectHold(state, x, y, building.dir, building.hold)) building.hold = null;
    return;
  }
  if (building.kind === "filter" && building.hold) {
    const side = building.filter && building.hold === building.filter ? right(building.dir) : building.dir;
    if (ejectHold(state, x, y, side, building.hold)) building.hold = null;
    return;
  }
  if (building.kind === "storage" && building.slots.length > 0) {
    const id = building.slots[0]!;
    if (deliver(state, x, y, building.dir, id)) building.slots.shift();
  }
}

function tryLeave(state: State, x: number, y: number, building: Building): boolean {
  if (!building.item || building.item.step < tileThreshold(building.kind)) return false;
  const id = building.item.id;
  if (building.kind === "tunnel-in") {
    const exit = findTunnelExit(state, x, y, building.dir);
    if (!exit) return false;
    const dest = state.buildings[idx(exit.x, exit.y)];
    if (!dest || dest.item) return false;
    dest.item = { id, step: 0 };
    building.item = null;
    return true;
  }
  const nx = x + DX[building.dir];
  const ny = y + DY[building.dir];
  if (!tryAccept(state, nx, ny, building.dir, id, true)) return false;
  building.item = null;
  return true;
}

export function tick(state: State) {
  const n = MAP_SIZE * MAP_SIZE;
  for (let i = 0; i < n; i++) {
    const building = state.buildings[i];
    if (building) produceMachine(building, state);
  }
  for (let i = 0; i < n; i++) {
    const building = state.buildings[i];
    if (!building) continue;
    ejectBuilding(state, i % MAP_SIZE, (i / MAP_SIZE) | 0, building);
  }
  for (let i = 0; i < n; i++) {
    const building = state.buildings[i];
    if (!building || !isBeltLike(building.kind) || !building.item) continue;
    if (building.item.step < tileThreshold(building.kind)) building.item.step += 1;
  }
  for (let guard = 0; guard < n; guard++) {
    let moved = false;
    for (let i = 0; i < n; i++) {
      const building = state.buildings[i];
      if (!building || !isBeltLike(building.kind)) continue;
      if (tryLeave(state, i % MAP_SIZE, (i / MAP_SIZE) | 0, building)) moved = true;
    }
    if (!moved) break;
  }
  state.tick += 1;
}

export type Fault = { level: "warn" | "info"; text: string };

export function buildingFault(state: State, x: number, y: number): Fault | null {
  const building = at(state, x, y);
  if (!building) return null;
  if (
    (building.kind === "constructor" || building.kind === "assembler" || building.kind === "assembler2") &&
    !building.recipe
  ) {
    return { level: "warn", text: "Needs a recipe" };
  }
  if (building.kind === "miner" && !building.resource) return { level: "warn", text: "Not on a patch" };
  if (
    building.outCount > 0 &&
    building.outId &&
    !canDeliver(state, x, y, building.dir, building.outId)
  ) {
    return { level: "warn", text: "Output blocked" };
  }
  if (
    isMachine(building.kind) &&
    building.craft === 0 &&
    !building.pending &&
    building.outCount === 0
  ) {
    const recipe = resolveRecipe(building, state);
    if (recipe) {
      const missing = recipe.inputs.find((input) => (building.buf[input.id] ?? 0) < input.n);
      if (missing) return { level: "warn", text: `Waiting on ${ITEM_NAME[missing.id]}` };
    }
  }
  if (building.kind === "tunnel-in" && !findTunnelExit(state, x, y, building.dir)) {
    return { level: "warn", text: "No exit in front" };
  }
  if (building.kind === "filter" && !building.filter) {
    return { level: "info", text: "Passing everything forward" };
  }
  return null;
}
