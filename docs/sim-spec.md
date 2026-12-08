# Brightworks — Simulation Spec

Source of truth for anything that moves, accepts, or is saved. Content numbers live in [content.md](content.md). Fantasy and controls live in [master_gdd.md](master_gdd.md).

The simulation is deterministic, mutable, and independent of React and the canvas. Rendering may interpolate. It must not change rules.

## 1. Constants

| Name | Value |
| --- | --- |
| `SIM_HZ` | 20 |
| `MAP_SIZE` | 48 |
| `CENTER` | 23 (depot tile x and y) |
| Belt threshold | 10 ticks (2 items/second, one item per tile) |
| Fast-belt threshold | 5 ticks (4 items/second) |
| Input buffer cap | 8 per item id, per machine |
| Output buffer cap | 4 of a single item id |
| Storage cap | 50, mixed, FIFO |
| Underground span | 1 to 5 tiles ahead, inclusive (exit coordinate minus entrance) |
| Clear plaza | Chebyshev distance from center `<= 4` has no resources |

Directions are `0 N, 1 E, 2 S, 3 W`.

```
N (0, -1)   E (1, 0)   S (0, 1)   W (-1, 0)
left(d)  = (d + 3) % 4
right(d) = (d + 1) % 4
back(d)  = (d + 2) % 4
```

World origin is the top-left tile. +X is east. +Y is south. Screen-up pans toward −Y.

## 2. Layers

Each tile has:

- **Ground:** `null` or a resource id (`iron`, `copper`, `quartz`). Never removed.
- **Building:** `null` or one building record.

A miner stores the resource id it was placed on. The ground tile underneath stays.

## 3. Building record

Common fields:

| Field | Used by |
| --- | --- |
| `kind` | all |
| `dir` | all except depot. Depot's dir is ignored and stored as `1` (east). |
| `item` | belt, fast belt, tunnel-in, tunnel-out. `{ id, step }` or null. `step` is an integer. |
| `hold` | splitter, merger, filter. One item id or null. |
| `rr` | splitter only. Integer `0..2`. |
| `filter` | filter only. Item id or null (null means pass everything forward). |
| `slots` | storage only. Array of item ids, index 0 is the next to leave. |
| `buf` | machines. Map of item id → count. |
| `outId`, `outCount` | machines. Output buffer. `outCount` 0 implies `outId` null. |
| `craft` | machines. Ticks remaining before the current craft resolves. 0 means idle. |
| `pending` | machines. Item id of a finished craft that could not enter the output buffer, or null. |
| `recipe` | constructor, assembler, assembler Mk2. Recipe id or null. |
| `resource` | miner. The ground resource under it. |

Machines are: miner, smelter, constructor, assembler, foundry, assembler2.

Belt-like movers are: belt, fast, tunnel-in, tunnel-out.

## 4. Tick order

`tick(state)` runs the phases below exactly once, then increments `state.tick`. Pause means the caller does not call `tick`.

1. **Produce** — machines only.
2. **Eject** — machines, splitter, merger, filter, storage try to push one held item forward.
3. **Advance** — belt-like items that have reached their threshold try to leave. Repeat scans until a full scan moves nothing, or `MAP_SIZE²` scans have run.
4. Nothing else. Order completion is checked inside depot delivery, which happens during eject or advance.

Do not pull items in a separate phase. Leaving a belt onto a building *is* the pull.

### 4.1 Produce

For each machine, in row-major order:

1. If `pending` is set: try to push it into the output buffer (room remains, and the buffer is empty or already that id). On success clear `pending`. Do not start or advance a craft in the same produce call if `pending` was set at the start of the call.
2. Else if `craft > 0`: decrement `craft`. If it reaches 0, push the recipe output into the output buffer or set `pending` if the buffer cannot take it. The recipe is the one resolved when the craft started; store that output id on the craft by keeping `pending` only for the blocked case and applying the output immediately when `craft` hits 0. Implementation note: remember the output id in `pending` *only* when blocked; when the craft starts, store the output id in a field `craftOut`. When `craft` hits 0, output `craftOut`.
3. Else (idle, `craft === 0`, `pending` null): if a recipe resolves and inputs are present, subtract inputs and set `craft` to the recipe's tick count and `craftOut` to the output id. Do not decrement on the starting tick. The craft resolves on the Nth later produce phase.

Required extra field: `craftOut: ItemId | null`.

Recipe resolution:

- **Miner:** output is the ore for `resource` (`iron` → `iron-ore`, `copper` → `copper-ore`, `quartz` → `quartz`). No inputs. Time is the miner time. Always resolves.
- **Smelter:** if `buf` has `iron-ore`, the iron recipe; else if `buf` has `copper-ore`, the copper recipe; else idle. Never both (accept rule).
- **Foundry:** the single alloy recipe, if both inputs are present.
- **Constructor, assembler, assembler2:** the locked `recipe`, and only if that recipe's tier is unlocked (`state.tier >= recipe.tier`). No lock → idle.

Inputs are consumed one set at a time, from `buf`.

Output buffer push: if `outCount < 4` and (`outId` is null or equals the item), set `outId` and increment `outCount`. Otherwise the push fails.

### 4.2 Eject

Row-major. Each building gets one eject attempt.

**Machine:** if `outCount > 0`, try to deliver one `outId` to the front neighbor (the tile one step in `dir`). On success decrement `outCount` and clear `outId` if the count hits 0.

**Splitter:** if `hold` is set, try output sides in this order, starting at index `rr`, wrapping, three sides: index 0 = left of `dir`, 1 = front, 2 = right of `dir`. The first side that accepts gets the item. Then `rr = (chosenIndex + 1) % 3` and `hold` clears. If none accept, `rr` and `hold` stay.

**Merger:** if `hold` is set, try the front neighbor only.

**Filter:** if `hold` is set and `filter` is non-null and `hold === filter`, try the right neighbor only. Otherwise try the front neighbor only. Never spill to the other side.

**Storage:** if `slots` is non-empty, try to deliver `slots[0]` forward. On success `shift`.

**Everyone else:** no eject.

### 4.3 What "deliver forward" accepts

From building `src` toward its neighbor `dst` in a specific direction `travel`:

`dst` must be in bounds. Then:

| `dst` | Accepts when |
| --- | --- |
| belt, fast, tunnel-in, tunnel-out | `item` is null, and `dst.dir !== back(travel)`. The item is placed as `{ id, step: 0 }`. Head-on (destination facing back at the source) is refused. Straight and both sideloads are allowed. |
| splitter, filter | `hold` is null, and `dst.dir === travel` (source is on the back face). Set `hold`. |
| merger | `hold` is null, and the face being entered is back, left, or right of the merger — never the front. Face entered = `back(travel)`. |
| machine | The face entered is not the machine's front (`back(travel) !== dst.dir`), and `machineAccept` is true. Add 1 to `buf[id]`. |
| storage | Face entered is not the front, and `slots.length < 50`. Push id. |
| depot | Always. Add 1 to the warehouse and run order evaluation. |
| empty tile, or anything else | Refuse. |

A refused eject leaves the item where it was.

### 4.4 Advance

Belt-like tiles only (belt, fast, tunnel-in, tunnel-out).

**Step increment**, row-major, before any movement: if `item` exists and `item.step < threshold(kind)`, increment `item.step` by 1. Threshold is 5 for fast belts and for nothing else. Tunnel tiles use the normal threshold (10), including tunnel-out.

**Movement scans:** an item is ready when `item.step >= threshold`. A ready item attempts to leave. If it leaves, it is no longer on the source. If it cannot, it stays at `step === threshold` (do not let `step` grow past the threshold).

An item with `step` 0 is not ready, so an item that just arrived, or was just ejected, does not leave on the same tick.

Scan row-major. If a scan moves at least one item, scan again, so a gap at the front of a saturated belt pulls the whole line forward in one tick. Cap at `MAP_SIZE²` scans. Each item moves at most once per tick because arrival resets `step` to 0.

**Leaving a normal belt, fast belt, or tunnel-out:** the destination is the spatial neighbor in `dir`. Use the accept table in §4.3. The travel direction is this belt's `dir`.

**Leaving a tunnel-in:** do not use the spatial neighbor. Find the exit (§5). If the exit exists and its `item` is null, move the item onto the exit as `{ id, step: 0 }`. If the exit is missing or occupied, the item waits. The exit is a tunnel-out; it does not need an extra accept check beyond an empty slot.

**Merger priority during advance:** if two ready belts would enter the same merger in one scan, the higher priority face wins and the other must not move in that attempt. Priority is back, then left, then right. Implement by refusing a lower face while a higher face still has a ready belt aimed at the merger. The later scan, or the later part of row-major if the higher face is checked first and the refuse rule is applied, then takes the winner. The refuse rule is mandatory so row-major order cannot invert priority.

Splitter and filter do not have input priority. They have one input face (the back).

### 4.5 machineAccept

- Miner: never.
- Smelter: item is `iron-ore` or `copper-ore`, that stack is under 8, and the other ore stack is 0.
- Foundry: item is `iron-ingot` or `copper-ingot`, and that stack is under 8. Both may be buffered together.
- Constructor, assembler, assembler2: a recipe is locked, its tier is unlocked, the item is one of that recipe's inputs, and that stack is under 8.

## 5. Underground link

Not stored. Computed.

From a tunnel-in at `(x, y)` facing `d`, look at tiles `(x, y) + d * k` for `k = 1..5`. The link is the first tile that is a tunnel-out facing `d`. Tiles in between may be anything, including other buildings. If none, there is no link.

Two entrances may legally see the same exit. Both can feed it; the exit holds one item, so the second waits. That is acceptable.

Placing:

- The tunnel tool's first click places a tunnel-in, if the tile is placeable, facing the ghost direction.
- The second click must be on the ray in front of that entrance, `k = 1..5`, on a placeable tile, and places a tunnel-out facing the **same** direction as the entrance (not toward it).
- A second click off the ray, or on an illegal tile, does nothing and does not cancel the pending entrance.
- Right click, Esc, or changing tool cancels the pending entrance placement only if the entrance was already placed — the entrance stays; the pending link is what cancels. The player may delete the entrance normally.
- Changing tool cancels the pending link state.

## 6. Placement

`canPlace(state, x, y, kind)`:

- In bounds.
- Not the depot tile.
- For a miner: ground is a resource, and the tile has no building.
- For anything else: ground is empty, and the tile has no building. Exception: placing a belt or fast belt on an existing belt or fast belt is allowed and only rewrites `kind` and `dir`, keeping the item and its `step`.
- Tier-2 kinds require `state.tier >= 2`: fast, tunnel-in, tunnel-out, filter, foundry, assembler2.

Delete:

- Removes the building.
- Does not change ground.
- Cannot delete the depot.
- Items on the tile vanish. Buffers vanish. This is not a refund because buildings are free.

Rotate:

- `(dir + 1) % 4`. Depot does not rotate.
- Buffers, items, holds, slots, recipe, filter, and `rr` are kept.
- A tunnel does not retarget itself; the link is recomputed from the new direction and may break.

Belt drag:

- Only belt and fast belt.
- As the pointer moves from the last committed cell to a new cell, walk a Manhattan path: if `|dx| >= |dy|`, step on X first, then Y; otherwise Y first, then X.
- When the path steps from cell A to cell B, if A is a belt or fast belt, set A's `dir` to the step direction. Then place the armed belt kind on B facing that same direction, if `canPlace` allows (including the belt-on-belt rewrite).
- If a step cannot be placed, stop the drag there. Later moves may continue from the last successful cell.
- Dragging does not delete non-belt buildings.

Hand tool:

- Click selects the building (or clears selection on empty ground).
- Does not place.

## 7. Warehouse and orders

`state.hq` is a map of item id → integer, missing keys mean 0.

Depot delivery increments the matching key by 1, then calls evaluation.

Evaluation loops:

- Let `order` be the active order (§ content doc, including bonus scaling).
- If every line has `hq[id] >= count`, subtract each `count` from `hq` and increment `ordersDone` by 1.
- Repeat, so a fat warehouse can clear more than one order on the same delivery. That is allowed.

Derived:

- `tier` is `2` when `ordersDone >= 4`, else `1`. Store `tier` on the state and update it during evaluation so a save does not depend on recomputation, but recomputation must agree.
- `victory` is true when `ordersDone >= 8`. It stays true. Bonus orders still evaluate after that.

Do not remove items from the warehouse except when an order completes.

## 8. Save schema `brightworks.v1`

```json
{
  "v": 1,
  "seed": 1,
  "tick": 0,
  "tier": 1,
  "ordersDone": 0,
  "victory": false,
  "hq": { "iron-plate": 3 },
  "ground": "encoded",
  "buildings": [],
  "camera": { "x": 0, "y": 0, "zoom": 1 },
  "mute": false,
  "coach": 0,
  "dismissedCoach": false
}
```

`ground` is a string of length `48*48`, characters `. i c q` for empty, iron, copper, quartz.

`buildings` is a sparse array of `{ x, y, ...fields }`. Omit nulls. Item and buffers are included. Do not store underground links.

On load:

- Reject if `v !== 1` or dimensions implied by `ground` are not `48*48`.
- Rebuild links by rule, not by stored pointers.
- Recompute nothing about orders except by trusting `ordersDone` and `hq`.
- If JSON throws or validation fails, ignore the slot.

Persist the camera, mute, and coach progress beside the sim state. They are not part of `tick`.

Autosave interval: 5 seconds of wall time while playing, plus the events in the GDD.

## 9. Map generation

`mulberry32` from the seed. The generator is part of the sim module so tests can lock it.

Procedure, using the rng in this order only:

1. Fill ground with empty.
2. Place iron: 3 patches, radius 2, distance from center 7 to 12 inclusive.
3. Place copper: 3 patches, radius 2, distance 8 to 14 inclusive.
4. Place quartz: 2 patches, radius 2, distance 16 to 21 inclusive.

A patch attempt:

- Pick a distance uniformly in range, then an angle from `rng()` as a full turn, quantized only by rounding the resulting center cell.
- Stamp a filled circle of the given radius (Euclidean `<= radius`) where every cell is in bounds, not in the clear plaza, and currently empty. Cells that fail are skipped rather than failing the whole stamp; but if the stamp places fewer than 6 tiles, the attempt fails and the successful cells from that attempt are reverted.
- Up to 40 attempts per patch. If a patch cannot be placed, leave it missing rather than throwing. Tests use seeds that succeed; the game must still boot on a thin seed.

After generation, place the depot building at `(23, 23)`. Ground there is empty.

The starting camera looks at the center of that tile.

## 10. Tests that must exist

File: `src/game/sim.test.ts`. Names:

- `belt moves one tile after ten ticks and not before`
- `saturated belt cascades in one tick once the front leaves`
- `head-on belts do not swap or duplicate`
- `miner on iron produces iron ore at one per second`
- `smelter does not craft without ore and then yields an ingot`
- `constructor without a recipe does not consume`
- `assembler waits for both inputs`
- `splitter alternates left, front, right`
- `filter sends the chosen item right and others forward`
- `merger prefers the back face`
- `depot completes an order and keeps surplus`
- `fourth order raises tier`
- `eighth order sets victory`
- `three miners stall a normal belt and not a fast belt`
- `save roundtrip keeps buffers and warehouse`
- `delete does not remove ground or the depot`

These tests are the executable copy of this spec. A rule change updates both.
