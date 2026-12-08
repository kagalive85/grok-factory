# Brightworks — Content

Source of truth for ids, rates, orders, map distances, and the floor's colors. Rules for how those numbers are applied live in [sim-spec.md](sim-spec.md).

Ids are stable. Do not rename them in code.

## 1. Clock

`SIM_HZ = 20`. One second is 20 ticks. Rates below are exact at that clock.

| Mover | Ticks per tile | Items / second |
| --- | --- | --- |
| Conveyor, tunnel-in, tunnel-out | 10 | 2 |
| Fast conveyor | 5 | 4 |

A tile holds one moving item.

## 2. Items

| Id | Name | Family | Glyph |
| --- | --- | --- | --- |
| `iron-ore` | Iron ore | iron | three dots |
| `iron-ingot` | Iron ingot | iron | bar |
| `iron-plate` | Iron plate | iron | flat square |
| `iron-rod` | Iron rod | iron | capsule |
| `copper-ore` | Copper ore | copper | three dots |
| `copper-ingot` | Copper ingot | copper | bar |
| `copper-wire` | Copper wire | copper | ring |
| `quartz` | Quartz | quartz | crystal |
| `lens` | Lens | quartz | ringed disc |
| `alloy-ingot` | Alloy ingot | alloy | split bar |
| `alloy-plate` | Alloy plate | alloy | split square |
| `frame` | Frame | built | square outline |
| `circuit` | Circuit | built | rounded tile, two pips |
| `engine` | Engine | built | hexagon |
| `sensor` | Sensor | built | diamond |
| `relay` | Relay | built | diamond on a bar |

Families are ink colors on the floor, not UI theme colors:

| Family | Hex |
| --- | --- |
| iron | `#2F5FD0` |
| copper | `#E07A2F` |
| quartz | `#14938F` |
| alloy | iron on the left half, copper on the right half |
| built | `#1C2430` with a `#2457F5` pip where the glyph needs a mark |

## 3. Resources on the ground

| Ground id | Yields | Patch color |
| --- | --- | --- |
| `iron` | `iron-ore` | `#2F5FD0` at 28% over paper |
| `copper` | `copper-ore` | `#E07A2F` at 28% over paper |
| `quartz` | `quartz` | `#14938F` at 28% over paper |

Patches do not deplete.

Generation (also specified procedurally in the sim spec):

| Resource | Patches | Radius | Distance from center |
| --- | --- | --- | --- |
| iron | 3 | 2 | 7–12 |
| copper | 3 | 2 | 8–14 |
| quartz | 2 | 2 | 16–21 |

## 4. Machines

Hotbar order, including the hand. Number keys follow this list. The depot is not in the hotbar.

| Key | Id | Name | Tier | Role |
| --- | --- | --- | --- | --- |
| `1` | `hand` | Hand | 1 | Select, then rotate or delete the selection. |
| `2` | `miner` | Miner | 1 | Sits on a patch. Outputs ore forward. |
| `3` | `belt` | Conveyor | 1 | One item, 2 / second. Drag to draw. |
| `4` | `splitter` | Splitter | 1 | Back in. Left, front, right out, round-robin. |
| `5` | `merger` | Merger | 1 | Back, then left, then right in. Front out. |
| `6` | `smelter` | Smelter | 1 | Ore to ingot. Auto, one ore type at a time. |
| `7` | `constructor` | Constructor | 1 | One input to one output. Recipe must be locked. |
| `8` | `assembler` | Assembler | 1 | Two inputs to one output. Recipe must be locked. |
| `9` | `storage` | Storage | 1 | FIFO buffer, 50. In from every side but the front. |
| `0` | `fast` | Fast conveyor | 2 | 4 / second. Drag to draw. |
| `-` | `tunnel` | Underground | 2 | First click entrance, second click exit, 1–5 ahead. |
| `=` | `filter` | Filter | 2 | Chosen item leaves to the right. Everything else goes forward. |
| (then the next two are clicked, not keyed) | `foundry` | Foundry | 2 | Iron ingot + copper ingot → alloy ingot. |
| | `assembler2` | Assembler Mk2 | 2 | Three inputs. Recipe must be locked. |

The fourteenth machine is the pre-placed **Charter Depot**, id `depot`. It has no hotbar slot.

Tier-2 rows are visible and locked until `tier === 2`.

### Times

| Machine | Ticks | Seconds | Per second | Inputs |
| --- | --- | --- | --- | --- |
| Miner | 20 | 1.0 | 1 | none |
| Smelter | 40 | 2.0 | 0.5 | 1 ore |
| Constructor | 20 | 1.0 | 1 | 1 |
| Assembler | 40 | 2.0 | 0.5 | 2 |
| Foundry | 40 | 2.0 | 0.5 | 2 |
| Assembler Mk2 | 40 | 2.0 | 0.5 | 3 |

### Canonical ratios

These are the numbers the codex prints. They assume saturated input and a free output.

- **1 miner : 2 smelters.** One miner produces 1 ore/s. Each smelter consumes 0.5/s.
- **2 smelters : 1 constructor.** Smelters produce 1 ingot/s together. A constructor consumes 1/s.
- **Doubled line:** 2 miners → one normal belt (exactly 2/s) → 4 smelters → one normal belt of ingots (exactly 2/s) → 2 constructors.
- **Three miners onto one normal belt stall.** A normal belt moves 2 items/s. Merger priority keeps the back and left miners moving and fills the right miner's output buffer (4 items plus one pending craft) within 20 seconds, while the depot is cleared so the belt is the constraint. A fast belt moves 4/s, so the same three miners keep empty output buffers. The sim test `three miners stall a normal belt and not a fast belt` asserts that.
- **One plate constructor and one rod constructor feed two frame assemblers**, or one assembler with surplus.
- **One iron smelter and one copper smelter feed two foundries**, or one foundry with surplus.

## 5. Recipes

Tier is the tier required to lock or auto-run the recipe.

### Smelter (auto)

| Recipe id | In | Out | Tier |
| --- | --- | --- | --- |
| `smelt-iron` | 1 `iron-ore` | `iron-ingot` | 1 |
| `smelt-copper` | 1 `copper-ore` | `copper-ingot` | 1 |

### Constructor (locked)

| Recipe id | In | Out | Tier |
| --- | --- | --- | --- |
| `plate` | 1 `iron-ingot` | `iron-plate` | 1 |
| `rod` | 1 `iron-ingot` | `iron-rod` | 1 |
| `wire` | 1 `copper-ingot` | `copper-wire` | 1 |
| `alloy-plate` | 1 `alloy-ingot` | `alloy-plate` | 2 |
| `lens` | 1 `quartz` | `lens` | 2 |

### Assembler (locked)

| Recipe id | In | Out | Tier |
| --- | --- | --- | --- |
| `frame` | 1 `iron-rod` + 1 `iron-plate` | `frame` | 1 |
| `circuit` | 1 `copper-wire` + 1 `iron-plate` | `circuit` | 1 |
| `engine` | 1 `frame` + 1 `circuit` | `engine` | 2 |

### Foundry (auto, single recipe)

| Recipe id | In | Out | Tier |
| --- | --- | --- | --- |
| `alloy` | 1 `iron-ingot` + 1 `copper-ingot` | `alloy-ingot` | 2 |

### Assembler Mk2 (locked)

| Recipe id | In | Out | Tier |
| --- | --- | --- | --- |
| `sensor` | 1 `lens` + 1 `circuit` + 1 `alloy-plate` | `sensor` | 2 |
| `relay` | 1 `engine` + 1 `sensor` + 1 `alloy-plate` | `relay` | 2 |

### Miner (auto)

| Recipe id | In | Out | Tier |
| --- | --- | --- | --- |
| `mine-iron` | — | `iron-ore` | 1 |
| `mine-copper` | — | `copper-ore` | 1 |
| `mine-quartz` | — | `quartz` | 1 |

## 6. Story orders

The warehouse must contain the lines. On completion those counts are subtracted. Anything above the count remains.

| # | Order id | Name | Lines | On complete |
| --- | --- | --- | --- | --- |
| 1 | `plates` | First plates | 16 `iron-plate` | next order |
| 2 | `spool` | Spool | 16 `copper-wire` | next order |
| 3 | `skeleton` | Skeleton | 8 `frame` | next order |
| 4 | `spark` | Spark | 8 `circuit` | tier → 2 |
| 5 | `bright-stock` | Bright stock | 12 `alloy-plate` | next order |
| 6 | `drive` | Drive | 6 `engine` | next order |
| 7 | `sight` | Sight | 6 `sensor` | next order |
| 8 | `charter` | Charter relay | 4 `relay` | victory |

## 7. Bonus orders

Let `b = ordersDone - 8` once `ordersDone >= 8`.

- Base order = story order `b % 8`.
- Multiplier = `2 + floor(b / 8)`.
- Each line count = base count × multiplier.
- Display name = base name + " reprise".

Example: the first bonus order is 32 iron plates, named "First plates reprise".

## 8. Floor colors

UI chrome is not this list. Chrome tokens:

| Token | Hex | Use |
| --- | --- | --- |
| paper | `#F4F0E6` | page, panels, floor background |
| paper-2 | `#E7E1D4` | inset tracks, hotbar well |
| ink | `#1C2430` | text, icons, primary strokes |
| muted | `#5C6B7A` | secondary text |
| cobalt | `#2457F5` | the one accent: selection, primary button, belt chevron, output notch |
| line | `#D9D3C7` | hairline borders |

Canvas-only, in addition to item families:

- Floor grid line: ink at 7% opacity.
- Valid ghost: the machine color at 45% opacity.
- Invalid ghost: `#9A3B2F` at 35% fill, ink stroke.
- Selection: 2px cobalt outline.
- Depot: paper fill, cobalt diamond, ink wordmark "HQ" in the tile, not as DOM text.

No gradients as decoration on panels. No emoji. No extra accent colors on buttons.

## 9. Type

- Display: Fraunces.
- UI: Outfit.
- Numerals that change (order progress, counts) use tabular figures.

## 10. Fault strings

One line, used by the inspector and only when true:

| Condition | String |
| --- | --- |
| Constructor, assembler, or Mk2 with no recipe | Needs a recipe |
| Output buffer full and the front tile refuses | Output blocked |
| Idle, recipe set, missing an input | Waiting on {name} |
| Miner somehow off a patch | Not on a patch |
| Filter with no item chosen | Passing everything forward |
| Tunnel-in with no exit in range | No exit in front |

"Passing everything forward" is informational, not a stall. Style it as muted, not as an error.
