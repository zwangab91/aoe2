# Architecture

The production game is a static TypeScript/Vite application. It needs no game server, API keys, remote assets, runtime packages, or account. All visual assets are drawn locally with Canvas 2D and all audio cues are synthesized with Web Audio after user interaction.

## Simulation

- `src/game/engine.ts` owns version 3 match state, orders, movement, gathering, production, combat, conversion, relics, markets, garrisoning, repair, and victory. The browser advances fixed 50 ms ticks. Normal speed is 1.7 game seconds per real second; dialogs, hidden tabs, and manual pause suspend simulation.
- `data.ts`, `units.ts`, and `technologies.ts` define the supported roster. `rules.ts` computes effective stats, civilization costs, prerequisite checks, upgrades, gathering/carrying capacity, and damage from melee/pierce armor and class bonuses.
- `map.ts` creates seeded 96×96 land, coastal and island layouts with a standard opening and 60×60 established settlements for the earlier scenario. The map families are implementations inspired by their named styles, not the original random-map scripts.
- `pathfinding.ts` uses grid A* with diagonal corner checks. Each owner has a land grid so unlocked gates permit friendly passage; a separate water grid constrains ships. Bridge/shallows tiles admit both domains. Resource deposits and solid buildings obstruct movement; farms, fish traps, livestock and relics do not. Dock placement requires a mixed land/water footprint and production waits for an adjacent water launch tile. Units use local separation, not the original game's collision/formation algorithm.
- Orders can be queued. Automatic drop-off/resume transitions preserve queued commands. Farms admit one farmer, have finite food, and can spend wood to reseed. Multiple builders have diminishing returns.
- `opponent.ts` operates the same economy and command API. It trains workers, builds age prerequisites, farms, upgrades and military buildings, and launches raids. On water maps it adds docks and fishing, reserves wood for age prerequisites, and loads transports for island raids. It receives no periodic resource grants. Building spacing preserves production access lanes. Difficulty primarily changes raid timing and attack thresholds.
- Transports carry reciprocal passenger IDs; boarded units remain in population but leave collision, combat and vision. Loading enforces capacity, unloading uses a reachable water/land boundary, and sinking removes the cargo. Trade routes retain their home/partner and return payload through saves. The gold coefficient remains a documented approximation.
- Combat supports upgrade chains, counter bonuses, minimum ranges, armor classes, deployed trebuchets, siege splash, and defensive garrison fire. Hit timing, projectile accuracy and conversion probability are simplified deterministic approximations, explicitly tracked in PARITY.md.

## Rendering and interaction

- `src/render/art.ts` creates original building, unit, resource, and portrait art from geometric primitives.
- `src/render/renderer.ts` projects the world isometrically, sorts entities by depth, caches terrain variants and static sprites, draws fog and effects, and maintains the minimap. Unit movement/work animations use eight cached phases with a 512-sprite limit. Sprite alpha masks make building/resource selection follow visible artwork. Fish shoals have an elliptical selection area covering the school; explored resources remain commandable outside current vision.
- `src/main.ts` connects simulation, canvas input, DOM panels, dialogs, keyboard/touch controls, and persistence.
- `src/ui/icons.ts` supplies inline SVG icons; `src/ui/audio.ts` supplies optional synthesized cues.

The renderer does not advance simulation. Rendering effects and notifications are not required for gameplay. No external fonts, images, or audio are fetched.

## Saves

`src/game/save.ts` validates and migrates saves. The browser stores one versioned JSON save in `localStorage`, using `crown-and-conquest:save:v1`. The storage key is retained for compatibility; the internal schema is now version 3. Version 1 saves migrate to established-settlement rules; version 2 units gain empty cargo lists. Saves include match options, map, entities, economy, queued orders, upgrades, production, garrisons, transport passengers and landing orders, trade routes and cargo, relic locations, market prices, victory timers, fog, time, and AI schedule. Transient effects are discarded on load. Manual saves and autosaves share the same slot. Autosaves occur every 30 simulated seconds during active play.

The loader validates map dimensions, entity kinds, coordinates, queue contents, resource records, and other required fields before replacing the current game. Browser storage may be unavailable or cleared by privacy settings; manual save/load errors are shown in the interface. Saves are local to the current origin/browser, not synchronized to GitHub.

## Verification

`npm test` exercises simulation rules in Node. `npm run test:browser` checks actual DOM and canvas interactions in Chromium, including a narrow viewport. Browser tests opt into `?test=1` in the development server to inspect state and advance simulated time without long real-time sleeps. That inspection API is removed from the production build.

With the development server running, `node scripts/benchmark.mjs` measures a crowded 400-unit scene over 120 rendered frames. It reports median/p95 frame times and survivors; results depend on the host and are advisory rather than a CI threshold.

## Known limitations

- Functional parity is unfinished. The current build supports three civilizations and common land/naval systems. Unique naval units, the full civilization roster, diplomacy, multiplayer, campaigns, and an editor remain absent.
- No original-game binary/save/network compatibility; the numeric secondary reference is HD 5.8 rather than an authoritative Conquerors 1.0c data fixture.
- AI knows resource locations and enemy objectives without a complete scouting model. It has no sophisticated counter selection or coordinated siege tactics.
- Terrain elevation, projectile travel/collision, exact accuracy/conversion distributions, siege garrisoning, formation cohesion, and original pathfinding behavior remain incomplete.
- Fog remembers terrain/resources; enemy structures are not yet remembered as last-seen snapshots. Herdable visibility and animal movement need further refinement.
- Maximum configured population is 200 per side. Local avoidance can still crowd narrow passages. Large-match performance remains a separate acceptance item.
- The shared procedural architectural style, animations, interface, and sounds remain visibly different from the target game.
- Mouse/keyboard is primary. The minimap is hidden on narrow portrait screens. Canvas play is not fully screen-reader accessible; HTML controls and dialogs are labeled.
