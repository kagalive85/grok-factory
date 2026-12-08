import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { captureSave, parseSave } from "./save.ts";
import {
  blankState,
  buildingFault,
  canPlace,
  createState,
  evaluateOrders,
  insertBuilding,
  place,
  removeBuilding,
  tick,
} from "./sim.ts";
import { CENTER, idx, type ItemId, type State } from "./types.ts";

function tally(state: State, id: ItemId): number {
  let n = state.hq[id] ?? 0;
  for (const building of state.buildings) {
    if (!building) continue;
    if (building.item?.id === id) n += 1;
    if (building.hold === id) n += 1;
    if (building.outId === id) n += building.outCount;
    if (building.pending === id) n += 1;
    n += building.buf[id] ?? 0;
    for (const slot of building.slots) if (slot === id) n += 1;
  }
  return n;
}

function run(state: State, n: number) {
  for (let i = 0; i < n; i++) tick(state);
}

describe("brightworks sim", () => {
  it("belt moves one tile after ten ticks and not before", () => {
    const state = blankState();
    const a = insertBuilding(state, 1, 1, "belt", 1);
    insertBuilding(state, 2, 1, "belt", 1);
    a.item = { id: "iron-ore", step: 0 };
    run(state, 9);
    assert.equal(state.buildings[idx(1, 1)]?.item?.id, "iron-ore");
    assert.equal(state.buildings[idx(2, 1)]?.item, null);
    tick(state);
    assert.equal(state.buildings[idx(1, 1)]?.item, null);
    assert.equal(state.buildings[idx(2, 1)]?.item?.id, "iron-ore");
    assert.equal(tally(state, "iron-ore"), 1);
  });

  it("saturated belt cascades in one tick once the front leaves", () => {
    const state = blankState();
    for (let x = 0; x < 3; x++) {
      const belt = insertBuilding(state, x, 0, "belt", 1);
      belt.item = { id: "iron-ore", step: 10 };
    }
    insertBuilding(state, 3, 0, "belt", 1);
    tick(state);
    assert.equal(state.buildings[idx(0, 0)]?.item, null);
    assert.equal(state.buildings[idx(1, 0)]?.item?.id, "iron-ore");
    assert.equal(state.buildings[idx(2, 0)]?.item?.id, "iron-ore");
    assert.equal(state.buildings[idx(3, 0)]?.item?.id, "iron-ore");
    assert.equal(tally(state, "iron-ore"), 3);
  });

  it("head-on belts do not swap or duplicate", () => {
    const state = blankState();
    const east = insertBuilding(state, 2, 2, "belt", 1);
    const west = insertBuilding(state, 3, 2, "belt", 3);
    east.item = { id: "iron-ore", step: 10 };
    west.item = { id: "copper-ore", step: 10 };
    run(state, 30);
    assert.equal(state.buildings[idx(2, 2)]?.item?.id, "iron-ore");
    assert.equal(state.buildings[idx(3, 2)]?.item?.id, "copper-ore");
    assert.equal(tally(state, "iron-ore"), 1);
    assert.equal(tally(state, "copper-ore"), 1);
  });

  it("miner on iron produces iron ore at one per second", () => {
    const state = blankState();
    state.ground[idx(1, 1)] = "iron";
    place(state, 1, 1, "miner", 1);
    insertBuilding(state, 2, 1, "belt", 1);
    run(state, 20);
    assert.equal(tally(state, "iron-ore"), 0);
    tick(state);
    assert.equal(tally(state, "iron-ore"), 1);
    run(state, 20);
    assert.equal(tally(state, "iron-ore"), 2);
  });

  it("smelter does not craft without ore and then yields an ingot", () => {
    const state = blankState();
    const smelter = insertBuilding(state, 2, 2, "smelter", 1);
    insertBuilding(state, 3, 2, "belt", 1);
    run(state, 80);
    assert.equal(tally(state, "iron-ingot"), 0);
    assert.equal(smelter.craft, 0);
    const feed = insertBuilding(state, 1, 2, "belt", 1);
    feed.item = { id: "iron-ore", step: 10 };
    tick(state);
    assert.equal(smelter.buf["iron-ore"], 1);
    run(state, 40);
    assert.equal(tally(state, "iron-ingot"), 0);
    tick(state);
    assert.equal(tally(state, "iron-ingot"), 1);
    assert.equal(smelter.buf["iron-ore"] ?? 0, 0);
  });

  it("constructor without a recipe does not consume", () => {
    const state = blankState();
    const machine = insertBuilding(state, 2, 2, "constructor", 1);
    machine.buf["iron-ingot"] = 4;
    run(state, 100);
    assert.equal(machine.buf["iron-ingot"], 4);
    assert.equal(machine.craft, 0);
    assert.equal(tally(state, "iron-plate"), 0);
    assert.equal(buildingFault(state, 2, 2)?.text, "Needs a recipe");
  });

  it("assembler waits for both inputs", () => {
    const state = blankState();
    const machine = insertBuilding(state, 2, 2, "assembler", 1);
    machine.recipe = "frame";
    machine.buf["iron-rod"] = 2;
    run(state, 50);
    assert.equal(machine.craft, 0);
    assert.equal(machine.buf["iron-rod"], 2);
    machine.buf["iron-plate"] = 1;
    tick(state);
    assert.equal(machine.craft, 40);
    assert.equal(machine.buf["iron-rod"], 1);
    assert.equal(machine.buf["iron-plate"] ?? 0, 0);
  });

  it("splitter alternates left, front, right", () => {
    const state = blankState();
    const splitter = insertBuilding(state, 2, 2, "splitter", 1);
    insertBuilding(state, 2, 1, "belt", 0);
    insertBuilding(state, 3, 2, "belt", 1);
    insertBuilding(state, 2, 3, "belt", 2);
    const order = [
      idx(2, 1),
      idx(3, 2),
      idx(2, 3),
    ];
    for (let n = 0; n < 6; n++) {
      splitter.hold = "iron-ore";
      tick(state);
      assert.equal(splitter.hold, null);
      assert.equal(state.buildings[order[n % 3]!]!.item?.id, "iron-ore");
      state.buildings[order[n % 3]!]!.item = null;
    }
  });

  it("filter sends the chosen item right and others forward", () => {
    const state = blankState();
    state.tier = 2;
    const filter = insertBuilding(state, 2, 2, "filter", 1);
    filter.filter = "iron-ore";
    insertBuilding(state, 3, 2, "belt", 1);
    insertBuilding(state, 2, 3, "belt", 2);
    filter.hold = "iron-ore";
    tick(state);
    assert.equal(state.buildings[idx(2, 3)]?.item?.id, "iron-ore");
    assert.equal(state.buildings[idx(3, 2)]?.item, null);
    state.buildings[idx(2, 3)]!.item = null;
    filter.hold = "copper-ore";
    tick(state);
    assert.equal(state.buildings[idx(3, 2)]?.item?.id, "copper-ore");
    assert.equal(state.buildings[idx(2, 3)]?.item, null);
    state.buildings[idx(3, 2)]!.item = null;
    state.buildings[idx(2, 3)] = null;
    filter.hold = "iron-ore";
    tick(state);
    assert.equal(filter.hold, "iron-ore");
    assert.equal(state.buildings[idx(3, 2)]?.item, null);
  });

  it("merger prefers the back face", () => {
    const state = blankState();
    const merger = insertBuilding(state, 2, 2, "merger", 1);
    const backBelt = insertBuilding(state, 1, 2, "belt", 1);
    const leftBelt = insertBuilding(state, 2, 1, "belt", 2);
    backBelt.item = { id: "copper-ore", step: 10 };
    leftBelt.item = { id: "iron-ore", step: 10 };
    tick(state);
    assert.equal(merger.hold, "copper-ore");
    assert.equal(backBelt.item, null);
    assert.equal(leftBelt.item?.id, "iron-ore");
  });

  it("depot completes an order and keeps surplus", () => {
    const state = blankState();
    state.hq["iron-plate"] = 20;
    evaluateOrders(state);
    assert.equal(state.ordersDone, 1);
    assert.equal(state.hq["iron-plate"], 4);

    const fed = blankState();
    insertBuilding(fed, 5, 5, "depot", 1);
    fed.hq["iron-plate"] = 15;
    const belt = insertBuilding(fed, 4, 5, "belt", 1);
    belt.item = { id: "iron-plate", step: 10 };
    tick(fed);
    assert.equal(fed.ordersDone, 1);
    assert.equal(fed.hq["iron-plate"], 0);
    assert.equal(tally(fed, "iron-plate"), 0);
  });

  it("fourth order raises tier", () => {
    const state = blankState();
    state.ordersDone = 3;
    state.hq.circuit = 8;
    evaluateOrders(state);
    assert.equal(state.ordersDone, 4);
    assert.equal(state.tier, 2);
    assert.equal(state.victory, false);
    assert.equal(canPlace(state, 1, 1, "fast"), true);
  });

  it("eighth order sets victory", () => {
    const state = blankState();
    state.ordersDone = 7;
    state.hq.relay = 4;
    evaluateOrders(state);
    assert.equal(state.ordersDone, 8);
    assert.equal(state.victory, true);
    assert.equal(state.tier, 2);
  });

  it("three miners stall a normal belt and not a fast belt", () => {
    function line(fast: boolean) {
      const state = blankState();
      insertBuilding(state, 5, 5, "merger", 1);
      insertBuilding(state, 4, 5, "belt", 1);
      insertBuilding(state, 5, 4, "belt", 2);
      insertBuilding(state, 5, 6, "belt", 0);
      insertBuilding(state, 6, 5, fast ? "fast" : "belt", 1);
      insertBuilding(state, 7, 5, "depot", 1);
      for (const [x, y, dir] of [
        [3, 5, 1],
        [5, 3, 2],
        [5, 7, 0],
      ] as const) {
        state.ground[idx(x, y)] = "iron";
        assert.equal(place(state, x, y, "miner", dir), true);
      }
      run(state, 400);
      const miners = [
        state.buildings[idx(3, 5)]!,
        state.buildings[idx(5, 3)]!,
        state.buildings[idx(5, 7)]!,
      ];
      const backed = miners.reduce((sum, miner) => sum + miner.outCount + (miner.pending ? 1 : 0), 0);
      return { hq: state.hq["iron-ore"] ?? 0, backed, total: tally(state, "iron-ore") };
    }
    const slow = line(false);
    const quick = line(true);
    assert.ok(slow.hq <= 45, `normal hq ${slow.hq}`);
    assert.ok(slow.backed >= 5, `normal backup ${slow.backed}`);
    assert.ok(quick.hq >= 50, `fast hq ${quick.hq}`);
    assert.ok(quick.backed === 0, `fast backup ${quick.backed}`);
  });

  it("save roundtrip keeps buffers and warehouse", () => {
    const state = createState(7);
    const machine = insertBuilding(state, 2, 2, "constructor", 1);
    machine.recipe = "plate";
    machine.buf["iron-ingot"] = 3;
    machine.outId = "iron-plate";
    machine.outCount = 2;
    const belt = insertBuilding(state, 4, 4, "belt", 1);
    belt.item = { id: "copper-ore", step: 4 };
    state.hq["iron-plate"] = 5;
    state.ordersDone = 1;
    state.tier = 1;
    const raw = JSON.stringify(captureSave(state, { x: 12, y: 18, zoom: 1.25 }, true, 3, false));
    const loaded = parseSave(raw);
    assert.ok(loaded);
    const next = loaded.state.buildings[idx(2, 2)];
    assert.equal(next?.recipe, "plate");
    assert.equal(next?.buf["iron-ingot"], 3);
    assert.equal(next?.outCount, 2);
    assert.equal(loaded.state.buildings[idx(4, 4)]?.item?.step, 4);
    assert.equal(loaded.state.hq["iron-plate"], 5);
    assert.equal(loaded.state.ordersDone, 1);
    assert.equal(loaded.camera.zoom, 1.25);
    assert.equal(loaded.mute, true);
    assert.equal(loaded.coach, 3);
    assert.equal(loaded.state.buildings[idx(CENTER, CENTER)]?.kind, "depot");
  });

  it("delete does not remove ground or the depot", () => {
    const state = createState(1);
    assert.equal(removeBuilding(state, CENTER, CENTER), false);
    assert.equal(state.buildings[idx(CENTER, CENTER)]?.kind, "depot");
    state.ground[idx(2, 2)] = "iron";
    assert.equal(place(state, 2, 2, "miner", 1), true);
    assert.equal(removeBuilding(state, 2, 2), true);
    assert.equal(state.ground[idx(2, 2)], "iron");
    assert.equal(state.buildings[idx(2, 2)], null);
    assert.equal(canPlace(state, CENTER, CENTER, "belt"), false);
  });
});
