# Brightworks — Master Game Design Document

Status: source of truth. If code and this document disagree, the document wins until both are updated in the same change.

Companion sources of truth (same rank, different scope):

- [sim-spec.md](sim-spec.md) — deterministic simulation, placement, save schema
- [content.md](content.md) — items, machines, recipes, orders, map, colors, rates

This file owns fantasy, pillars, scope, and the player-facing experience. It does not restate tick math.

## 1. Pitch

**Brightworks** is a top-down grid factory on a bright paper floor. Ore becomes parts on belts. A charter depot at the center of the map asks for those parts, one order at a time. Finishing the fourth order opens a second tier of machines. Finishing the eighth completes the charter. The floor stays open after that.

You never walk inside the factory. You look down, place machines, and fix the line.

## 2. Decisions from the brief

These were chosen by the player and are not up for silent revision:

| Question | Choice | Consequence |
| --- | --- | --- |
| What is the game? | Grid factory | Top-down tiles. Mine, smelt, assemble. No avatar. |
| What pushes the next build? | Escalating orders | The depot's order board is the only progression. No combat. |
| Look and feel | Bright geometry | Paper floor, ink lines, one cobalt accent, crisp glyphs. |
| How deep is v1? | Two tiers | About fourteen machines, a 48×48 map, a mid-game unlock. |
| Where does the save live? | This browser | `localStorage` only. No accounts, no shared world. |

## 3. Pillars

1. **The line is the puzzle.** Ratios, belt direction, and recipe locks matter more than resource scarcity.
2. **Orders teach, then escalate.** Each charter step needs one new idea. Tier 2 is a new idea, not a second game.
3. **Readable at a glance.** Item shape and hue are functional. A stalled machine must look stalled.
4. **Free buildings, expensive mistakes.** Machines are unlimited. The cost of a bad line is tearing it up.
5. **Calm.** No timers that fail the player, no enemies, no power brownouts.

## 4. In scope for v1

- One continuous map, seeded, with iron, copper, and quartz patches.
- Player-placed machines and logistics from [content.md](content.md).
- A pre-placed, indestructible **Charter Depot**.
- Eight story orders, then repeating bonus orders with rising counts.
- Tier 2 unlock when story order 4 completes.
- Victory when story order 8 completes, then sandbox.
- Drag-placed belts, rotate, delete, zoom, pan.
- Recipe lock on multi-recipe machines.
- Filter item choice on the filter machine.
- Local save and load, plus an explicit new floor (new seed).
- A codex that shows recipes and the canonical ratios.
- A short coach, mute, and pause.
- Pointer and touch.

## 5. Out of scope

Do not add these without changing this document first:

- Avatars, first-person, or isometric rendering
- Enemies, pollution, walls, turrets, health
- Power, fuels, fluids, trains, drones, logistics bots
- A science-pack or separate research screen (orders unlock blueprints)
- Building costs, inventory of machines, or a shop
- Timed orders, fail states, or lives
- Undo history
- Accounts, cloud saves, or multiplayer
- Inserters (machines and belts hand off directly — see sim spec)
- More than two tiers, or a third raw resource

## 6. Fantasy and tone

The floor is a drafting table that started producing real parts. Copy is short, dry, and a little proud. The depot is "the charter," not a corporation with lore paragraphs. No jokes in system warnings. No emoji in the interface.

Working title on screen: **Brightworks**. Subtitle on the title card only: "A charter on a bright floor."

## 7. Core loop

1. Read the current order.
2. Pull the right ore (or the right intermediate) onto a belt.
3. Route that belt into a machine that is facing a way out.
4. Lock the recipe when the machine can make more than one thing.
5. Deliver into the depot. Surplus is kept. The order subtracts only what it asked for.
6. The next order is harder. After four, the second-tier tools appear.
7. After eight, the charter is complete. Bonus orders keep the floor busy.

A first sitting should be able to finish the charter without looking anything up, because the codex and the coach are in the floor. An experienced player should still be able to knot the map into a satisfying spaghetti later. The map is large enough for that and small enough to cross without a train.

## 8. Progression

### Tier 1 — available immediately

Miner, conveyor, splitter, merger, smelter, constructor, assembler, storage.

Story orders 1–4 use only tier-1 recipes. Quartz is visible on the map but no tier-1 recipe eats it.

### Tier 2 — unlocks when story order 4 is turned in

Fast conveyor, underground pair, filter, foundry, assembler Mk2, plus the tier-2 recipes in the content doc.

The unlock is a single moment: a short announcement, the new tools leave their locked state, the next order appears. There is no tech tree UI.

### Victory

Story order 8 turns in. A charter-complete overlay offers "Keep the floor" (bonus orders, same save) and does not wipe the factory.

### Bonus orders

After the eight story orders, the same eight briefs repeat. Counts scale as specified in the content doc. The HUD shows the bonus index. Bonus orders do not lock or unlock machines.

## 9. Map

- 48×48 tiles. One depot tile at the center. A clear plaza around it so the first belts have somewhere to land.
- Iron and copper sit a short walk from the plaza. Quartz sits further out, still on the same map, not behind a gate.
- Patches are finite in shape and infinite in ore. Miners never deplete.
- Only a miner may occupy a resource tile. Nothing else may cover a patch. Deleting a miner reveals the patch again.
- The depot cannot be deleted, moved, or covered.
- New floor = new seed. Continue = same seed and same buildings.

## 10. How a machine is used

Facing is the output side. A notch on the machine shows it.

- Belts carry one item each and only forward.
- A belt aimed at an input side of a machine will give up its item when the item reaches the end of that belt tile, if the machine wants it.
- A machine pushes finished parts onto the tile in front of it when that tile can accept them.
- Smelters and the foundry pick their craft from what they are holding. Constructors, assemblers, and assembler Mk2 do nothing until the player locks a recipe.
- Storage is a mixed queue. The depot accepts every item into a warehouse and never clogs.

The first-hour lesson, in order: aim a belt, lock a recipe, remember a normal belt carries two miners and not three, split a line, then (tier 2) cross with an underground and separate with a filter.

## 11. Controls

### Pointer

- Title card button starts the floor and unlocks sound.
- Left click places the armed tool, or selects a building when the hand tool is armed.
- Drag with the conveyor or fast conveyor armed to draw a path. Corners face the way the drag turned.
- Right click deletes the building under the cursor. The depot ignores this. A right-drag past a few pixels pans instead of deleting.
- Scroll wheel zooms toward the cursor.
- Middle button drag pans.

### Keys

| Input | Action |
| --- | --- |
| `A` `D` or `←` `→` | Pan the view left / right. `A` and `←` move the view toward −X (screen left). |
| `W` `S` or `↑` `↓` | Pan up / down. `W` and `↑` move the view toward −Y (screen up). |
| `R` | Rotate the ghost clockwise. If the hand is armed and a building is selected, rotate that building. |
| `X`, `Delete`, `Backspace` | Delete the selected building. |
| `Space` | Pause / resume. |
| `Esc` | Drop the armed tool back to the hand. Close the codex if it is open. |
| `1`–`9`, `0`, `-`, `=` | Arm the hotbar tools in the order listed in the content doc. Locked tools do not arm. |
| `F` | Open / close the codex. |
| `M` | Mute / unmute. |

### Touch

- A pan toggle in the toolbar. While it is on, one finger drags the view.
- While it is off, a tap places or selects. Conveyor drag still draws a belt.
- Pinch zooms.
- Rotate and delete are buttons on the inspector. Targets are at least 44px.
- No hover-only information.

## 12. Interface

Chrome is paper, ink, and cobalt. Item hues appear as small swatches because they encode the parts; they are not extra theme colors painted on buttons.

Regions:

- **Title card** before the first gesture: name, one sentence, Continue if a save exists, New floor, Open the floor.
- **Top bar:** order name, one progress row per requested part (swatch, name, have / need), pause, mute, codex, seed.
- **Bottom hotbar:** hand, then tier-1 tools, then tier-2 tools. Locked tools are visible and inert.
- **Inspector** when a building is selected: name, facing, recipe or filter choices, rotate, delete, and a one-line fault if it is stalled ("needs a recipe", "output blocked", "waiting on copper ingots").
- **Coach** until the first order completes: one line at a time, dismissible, never modal after the title card.
- **Codex:** machines, recipes with times, the ratio block from the content doc, controls.
- **Charter complete** overlay at story order 8.

The game canvas is the floor. DOM is only chrome. The floor uses the visual rules in the content doc.

Faults are visible on the tile as well as in the inspector: a missing recipe shows an empty diamond; a blocked output shows a full notch; a crafting machine shows a filling arc.

## 13. Coach lines

Show at most one. Advance when the condition is met or the player dismisses the current line.

1. "Iron is blue. Copper is orange. Put a miner on a patch." — advance when a miner exists.
2. "Stand the miner on the rim of a patch, notch aimed onto bare paper, then drag a belt that way. Belts cannot sit on ore, and they only move the way the chevron points." — advance when a belt exists.
3. "A smelter takes ore from a belt aimed into its side, and pushes ingots out the notched side." — advance when a smelter exists.
4. "Aim a belt into the depot at the center. It keeps everything, and spends it on the order." — advance when the warehouse is non-empty.
5. "Constructors can make more than one thing. Select one and lock the recipe." — advance when the first story order completes, then hide the coach.

## 14. Feel

- Placement and deletion make a short, quiet tick. The depot chime is throttled so a saturated line does not stutter the speakers.
- Order completion and the tier unlock each get a short three-note figure. Mute is remembered.
- Pause freezes the simulation and draws a dim paper sheet over the floor. Chrome stays usable.
- Reduced motion: no canvas particles on victory; the overlay still appears.

## 15. Save

One slot in this browser, key `brightworks.v1`, schema in the sim spec. Autosave on a short interval, on pause, on order completion, and when the page hides. A corrupt save must not crash: offer a new floor.

Buildings are free, so the save stores the floor, not a wallet.

## 16. Audio policy

Synthesized in the browser. No music bed. Sounds start only after the title-card gesture. If the browser blocks audio, the game still plays.

## 17. Acceptance

The build is faithful when:

- A new floor can complete story order 1 with miner → belt → smelter → belt → constructor (recipe: plate) → belt → depot, without any tier-2 tool.
- Story order 4 flips tier to 2 and reveals the five locked tools.
- Story order 8 shows the charter-complete overlay and leaves the buildings in place.
- Two miners merged onto one normal belt keep up. Three miners merged onto one normal belt stall. The same three miners onto a fast belt do not (rates in the content doc).
- A constructor with no recipe never consumes ingots.
- Deleting never removes the depot or a resource patch.
- Reload restores buildings, belt items, buffers, warehouse, order index, tier, camera, and mute.
- The simulation tests named in the sim spec pass.

## 18. Presentation name

Player-facing name: **Brightworks**. Internal save prefix: `brightworks`. Do not rename in the UI without updating this file and the share-card title together.
