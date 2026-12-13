# Architecture

The production game is a static TypeScript/Vite application. It needs no game server, API keys, remote assets, runtime packages, or account. All visual assets are drawn locally with Canvas 2D and all audio cues are synthesized with Web Audio after user interaction.

## Simulation

- `src/game/engine.ts` owns match state and commands. The browser advances a fixed 50 ms tick and caps catch-up after stalls. A hidden tab, open dialog, or manual pause suspends simulation.
- `src/game/data.ts` defines costs, timings, statistics, age requirements, and production buildings.
- `src/game/map.ts` generates reproducible terrain and resource placement from a numeric seed. The authored valley has three river crossings; changing the seed varies vegetation and resource variants, not the river topology.
- `src/game/pathfinding.ts` implements grid A* with a binary heap and diagonal corner checks. Water, non-farm buildings, and resource nodes are obstacles. Units separate locally; they do not block the global pathfinding grid.
- Units carry explicit orders and paths. Villagers collect resources into a finite inventory, deliver to appropriate drop-off buildings, and resume work. Building completion changes housing capacity. Training reserves population before spawning.
- The opponent gathers resources, pays for buildings, research, and units, and sends timed attack parties. Difficulty changes raid timing and the worker target. Initial opponent infrastructure includes a keep to provide a clear final objective.
- Combat includes range, armor, cooldowns, spear bonuses against cavalry, siege bonuses against buildings, defensive fire, retaliation, and terminal victory/defeat.

## Rendering and interaction

- `src/render/art.ts` creates original building, unit, resource, and portrait art from geometric primitives.
- `src/render/renderer.ts` projects the world isometrically, sorts entities by depth, caches static sprites, draws fog and effects, and maintains the minimap. Sprite alpha masks make selection follow visible artwork rather than oversized rectangles.
- `src/main.ts` connects simulation, canvas input, DOM panels, dialogs, keyboard/touch controls, and persistence.
- `src/ui/icons.ts` supplies inline SVG icons; `src/ui/audio.ts` supplies optional synthesized cues.

The renderer does not advance simulation. Rendering effects and notifications are not required for gameplay. No external fonts, images, or audio are fetched.

## Saves

The browser stores one versioned JSON save in `localStorage`, using `crown-and-conquest:save:v1`. Saves include map, entities, player economy, orders, production/research queues, fog, time, and AI schedule. Transient effects are discarded on load. Manual saves and autosaves share the same slot. Autosaves occur every 30 simulated seconds during active play.

The loader validates map dimensions, entity kinds, coordinates, queue contents, resource records, and other required fields before replacing the current game. Browser storage may be unavailable or cleared by privacy settings; manual save/load errors are shown in the interface. Saves are local to the current origin/browser, not synchronized to GitHub.

## Verification

`npm test` exercises simulation rules in Node. `npm run test:browser` checks actual DOM and canvas interactions in Chromium, including a narrow viewport. Browser tests opt into `?test=1` in the development server to inspect state and advance simulated time without long real-time sleeps. That inspection API is removed from the production build.

## Known limitations

- One single-player scenario with three difficulty settings; no multiplayer or campaign.
- No historical civilization roster, diplomacy, trading, naval units, elevation, repair, or garrison commands.
- All buildings use a shared original architectural style; art and balance are intentionally independent of commercial games.
- Fog remembers explored terrain and resources; enemy units and structures are only displayed while visible.
- Maximum population is 100 per side. Unit avoidance is simple and can crowd narrow bridges.
- Mouse/keyboard is the primary control scheme. Touch supports selection, contextual commands, panning, and zoom buttons; the minimap is hidden on narrow portrait screens.
- Canvas gameplay is visual and is not fully screen-reader accessible. HTML commands, dialogs, and status messages are labeled and keyboard navigable.
- Saves are schema version 1 and are not compatible with other games.
