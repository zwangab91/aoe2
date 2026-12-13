# Architecture

The production game is a static TypeScript/Vite application. It needs no game server, API keys, remote assets, runtime packages, or account. Battlefield art is rendered locally with Canvas 2D; optional curated sprites and UI icons are served from the same origin and all audio cues are synthesized with Web Audio after user interaction.

## Simulation

- `src/game/engine.ts` owns version 7 match state, orders, movement, gathering, production, combat, conversion, relics, markets, garrisoning, repair, and victory. The browser advances fixed 50 ms ticks. Normal speed is 1.7 game seconds per real second; dialogs, hidden tabs, and manual pause suspend simulation.
- `data.ts`, `units.ts`, and `technologies.ts` define the supported roster. `rules.ts` computes effective stats, civilization costs, prerequisite checks, upgrades, gathering/carrying capacity, and damage from melee/pierce armor and class bonuses.
- `map.ts` creates seeded 96×96 land, coastal and island layouts with a standard opening and 60×60 established settlements for the earlier scenario. The map families are implementations inspired by their named styles, not the original random-map scripts.
- `pathfinding.ts` uses grid A* with diagonal corner checks. Each owner has a land grid so unlocked gates permit friendly passage; a separate water grid constrains ships. Bridge/shallows tiles admit both domains. Resource deposits and solid buildings obstruct movement; farms, fish traps, livestock and relics do not. Dock placement requires a mixed land/water footprint and production waits for an adjacent water launch tile. Units use local separation, not the original game's collision/formation algorithm.
- Orders can be queued. Automatic drop-off/resume transitions preserve queued commands. Farms admit one farmer, have finite food, and can spend wood to reseed. Multiple builders have diminishing returns.
- `opponent.ts` operates the same economy and command API. It trains workers, builds age prerequisites, farms, upgrades and military buildings, and launches raids. On water maps it adds docks and fishing, reserves wood for age prerequisites, and loads transports for island raids. It receives no periodic resource grants. Building spacing preserves production access lanes. Difficulty primarily changes raid timing and attack thresholds.
- Transports carry reciprocal passenger IDs; boarded units remain in population but leave collision, combat and vision. Loading enforces capacity, unloading uses a reachable water/land boundary, and sinking removes the cargo. Trade routes retain their home/partner and return payload through saves. The gold coefficient remains a documented approximation.
- Combat supports upgrade chains, counter bonuses, minimum ranges, armor classes, deployed trebuchets, siege splash, and defensive garrison fire. Hit timing, projectile accuracy and conversion probability are simplified deterministic approximations, explicitly tracked in PARITY.md.

## Rendering and interaction

- `src/render/de-assets.ts` adapts the pinned optional DE atlases. It preserves sprite anchors, Town Center subparts, architecture/age variants, team-color masks, directional unit/work animation and separately anchored sails. Images load on demand with a 192 MiB decoded-image budget and a 32 MiB tint-cache budget. Missing or failed pages fall back to original artwork.
- `src/render/art.ts` supplies the original geometric fallback and uses DE sprites for portraits when available.
- `src/game/scenarios.ts` initializes modes and original missions, evaluates objectives and fires persisted scripted events. Campaign games bypass the skirmish AI.
- `src/ui/chronicle.ts` composes menu scenery from available sprites and draws the original campaign map; `technology-tree.ts` renders age columns and prerequisite connectors.
- `src/render/renderer.ts` projects the world isometrically, sorts entities by depth, caches terrain variants and static sprites, draws fog and effects, and maintains the minimap. Unit movement/work animations use eight cached phases with a 512-sprite limit. Sprite alpha masks make building/resource selection follow visible artwork. Fish shoals have an elliptical selection area covering the school; explored resources remain commandable outside current vision.
- `src/main.ts` connects simulation, canvas input, DOM panels, dialogs, keyboard/touch controls, and persistence.
- `src/ui/de-ui.ts` loads the optional pinned UI icon pack with per-image fallbacks; `src/ui/hud.css` provides compact desktop and portrait HUD layouts.
- `src/ui/icons.ts` supplies fallback and command SVG icons; `src/ui/audio.ts` supplies optional synthesized cues.

The renderer does not advance simulation. Rendering effects and notifications are not required for gameplay. No external fonts or audio are fetched. The optional DE pack is fetched from the same origin; browsers do not fetch artwork from GitHub. Without a pack, the original procedural renderer remains playable.

## Saves

`src/game/save.ts` validates and migrates saves. The browser stores one versioned JSON save in `localStorage`, using `crown-and-conquest:save:v1`. The storage key is retained for compatibility; the internal schema is now version 8. Version 1 saves migrate to established-settlement rules; version 2 units gain empty cargo lists, version 3 buildings gain focus-fire state, and version 4 games acquire Random Map defaults and null scenario progress. Campaign hero/target references and triggers are validated. Version 5 migrates naval rules to version 6 without downgrading existing ships or paid production. Version 6 migrates the land rules to version 7, preserving existing cavalry and queued prices, refreshing land-unit HP without removing damage, granting free civilization research and refunding obsolete queued Bearded Axe research. Completed Bearded Axe remains a legacy marker without an extra range bonus. Schema 8 refreshes old building maximum HP while retaining damage and proportional foundation health, clamping living buildings to at least one HP when the maximum decreases and never reviving destroyed buildings. Earlier foundations recover their former Watch Tower/palisade payments if absent; recorded payments and queue elapsed/duration are retained. Repeated loading of schema 8 is stable. Buildings also record their construction payment, retaining its refund basis across age-based discounts; old Frankish foundations recover the former 487-stone price. Queues record `paidCost`; older queues recover their former prices for cancellation. Legacy Fast Fire Ship completion maps to the shared upgrades; the old Cannon Galleon unlock remains loadable but is no longer offered. `upgradedUnit` follows every eligible branch of shared research from the actual unit; `resolvedUnit` starts from the production line’s root. Both preserve existing entity IDs/orders/cargo. Saves include match options, map, entities, economy, queued orders, upgrades, production, garrisons, transport passengers and landing orders, trade routes and cargo, relic locations, market prices, victory timers, fog, time, and AI schedule. Transient effects are discarded on load. Manual saves and autosaves share the same slot. Autosaves occur every 30 simulated seconds during active play.

The loader validates map dimensions, entity kinds, coordinates, queue contents, resource records, and other required fields before replacing the current game. Browser storage may be unavailable or cleared by privacy settings; manual save/load errors are shown in the interface. Saves are local to the current origin/browser, not synchronized to GitHub.

## Verification

`npm test` exercises simulation rules in Node. `npm run test:browser` checks actual DOM and canvas interactions in Chromium, including a narrow viewport. Browser tests opt into `?test=1` in the development server to inspect state and advance simulated time without long real-time sleeps. That inspection API is removed from the production build.

With the development server running, `node scripts/benchmark.mjs` measures a crowded 400-unit scene over 120 rendered frames. It reports median/p95 frame times and survivors; results depend on the host and are advisory rather than a CI threshold.

## Known limitations

- Functional parity is unfinished. The current build supports three civilizations and common land/naval systems. Unique naval units, the full civilization roster, diplomacy, multiplayer, the original DE campaigns, and an editor remain absent.
- No original-game binary/save/network compatibility. Active land/naval/base-building fixtures use the secondary DE update 188329 snapshot; inherited HD 5.8 fixtures are historical regression evidence. A complete DE build comparison is pending.
- AI knows resource locations and enemy objectives without a complete scouting model. It has no sophisticated counter selection or coordinated siege tactics.
- Terrain elevation, projectile travel/collision, exact accuracy/conversion distributions, formation cohesion, and original pathfinding behavior remain incomplete.
- Fog remembers terrain/resources; enemy structures are not yet remembered as last-seen snapshots. Herdable visibility and animal movement need further refinement.
- Maximum configured population is 200 per side. Local avoidance can still crowd narrow passages. Large-match performance remains a separate acceptance item.
- The optional pack supplies actual DE architectural and unit art. Missing animations, native-resolution exports, original HUD frames/menu art/fonts, King/commander sprites and sounds remain visual/audio gaps.
- Mouse/keyboard is primary. Portrait layouts retain the minimap and commands above selection details. Canvas play is not fully screen-reader accessible; HTML controls and dialogs are labeled.

Land statistics and research costs/times are checked against `tests/fixtures/de-land-reference.json`, using the same source pin as the naval fixture. Packed trebuchet movement/armor is applied to the actual unit in movement, damage calculations and the selection panel. `productionRate` centralizes Briton range, Chivalry, Conscription and Shipwright modifiers; queue durations are fixed when enqueued, including across saves. `legacy-costs.ts` preserves former land prices for queues that predate recorded payments.

A* also handles destination points near tile corners: when no tile center is inside the interaction radius, it reaches the destination's walkable tile and appends the actual point. Blocked destination tiles and diagonal corner checks remain enforced.

### Building age rules

`src/game/building-ages.ts` holds HP and melee/pierce armor across all four ages, including automatic palisade/stone-wall/Watch-Tower effects and the Siege Workshop variant selected by technology 712. `buildingStats` applies tower/wall/gate upgrades, eligible Masonry/Architecture classes, civilization HP and sight bonuses. The newer Hoardings rule adds 1,000 HP after percentage modifiers; exact original research-order interaction remains unverified. Raw newer building HP/cost/time/armor/vision remains in `data.ts`. The selection panel refreshes against the selected entity’s owner, including enemy age/technology changes.

`tests/fixtures/de-building-reference.json` separates the newer Siege Engineers base records from HSZemi/aoe2dat update 147949 age records/effects. It deliberately does not replace newer Fish Trap/Dock data or Hoardings text with older conflicting rules. Dock attacks, production-garrison rules and exact building armor-class interactions are still incomplete.

`tests/fixtures/de-defense-effects.json` retains building attack classes from update 188329 and scoped effect commands from the existing pinned replay-art repository's `game-data.json` export. `buildingStats` supplies ship/spearman/camel bonuses separately from base pierce attack. Heated Shot changes the ship bonus (225% for towers, +4 for Castles); `attackDamage` subtracts pierce armor from base attack before adding the bonus. Town Centers have no ship attack class. The current 14 ship variants have zero ship-class armor; a general armor-class model and original integer rounding remain outstanding.

Town Center construction uses foundation unit 621's 150-second work time, corroborated by both the older full-data extraction and the replay export. The completed unit 109's 100-second `TrainTime` does not describe villager construction. Existing save progress is retained; no new saved fields or schema change are needed for these defense rules.

### Production and group-selection HUD

The global queue derives one active-job card from each living, completed player-owned production building. Its structure changes only when building/job identity or queue count changes; progress, accessible labels and blocked status update in place during the bounded HUD refresh. Clicking a card selects and centers its building, where existing queue cancellation retains recorded refunds. Enemy queues are never included. Population blocks are detected before work completes; a completed unit job waiting on an exit has a separate indicator. The queue reconstructs from ordinary saved building jobs, without new state or a schema change.

Multi-selection renders all selected unit portraits in a scrollable grid, replacing the former ten-portrait cutoff and first-unit-only statistics. Each health bar updates in place. Selection signatures include every member's kind and owner so upgrades/conversions refresh portraits, while dead members disappear with normal selection cleanup. Portrait layouts retain the grid alongside the group heading. Both features use the existing optional icon catalog and local SVG fallbacks.

Responsive resizing preserves the minimap's fixed 480×272 bitmap instead of clearing it by reassigning unchanged canvas dimensions. A dirty flag redraws the viewport outline on the next frame; ordinary minimap updates retain their five-frame cadence. The browser regression samples painted pixels in a real ResizeObserver callback, catching blank frames before the next scheduled paint.
