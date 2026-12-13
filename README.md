# Crown & Conquest

A browser RTS being developed toward **functional parity with classic Age of Empires II: The Conquerors**. The current land-and-sea skirmish build is a substantial expansion of the initial prototype; full parity remains unfinished. Track supported systems and specific differences in [PARITY.md](docs/PARITY.md).

The implementation uses independently written TypeScript, procedural Canvas art, and synthesized audio. It is not byte-identical or pixel-identical to the target game. No original executable, artwork, audio, campaign, or network protocol is bundled.

![Standard opening](docs/screenshots/standard-opening.png)

## Play

Start a **new skirmish** to use the standard opening: a Town Center, three villagers, a scout, 200 food, 200 wood, 100 gold, and 200 stone. Build houses, gather from sheep/boar/deer/berries/trees/mines, and advance through Dark, Feudal, Castle, and Imperial Ages. Economic and military technologies have costs, research times, and prerequisites.

The setup offers Britons, Franks, and Byzantines; seeded Arabia, Black Forest, Rivers, Coastal, and Islands layouts; three AI difficulties; a population limit up to 200; and Conquest, Standard, or Strongholds victory. These are initial implementations of these civilizations and map families, with differences documented in the parity checklist.

Conquest eliminates enemy units and non-wall economic/military buildings. Standard also permits holding a completed Wonder or all relics for 200 years (1,000 game seconds). Strongholds preserves the prototype's shorter victory condition. Losing a Town Center alone does not end Conquest.

The game includes **55 unit variants, 22 buildings, and 92 technology definitions**. Civilization restrictions reduce the available roster. Production and Research tabs separate commands; the technology tree shows prerequisites, costs, completed upgrades, and unavailable technologies. Scroll the command palette to reach additional actions.

| Control | Action |
| --- | --- |
| Click / drag | Select one unit / a group |
| Shift-click / double-click | Add/remove a unit / select visible units of a type |
| Right-click | Move, gather, build, repair, heal, convert, collect relics, or attack contextually |
| Shift + command | Queue movement, combat, or construction orders |
| G / P / U with units selected | Garrison / patrol / unload transport; then click the target |
| Orders tab | Guard, follow, stances, and formations |
| Drag with a wall tool | Place connected wall sections |
| WASD / arrow keys | Pan the camera |
| Mouse wheel / middle-drag | Zoom / pan |
| Minimap click / drag | Move the camera |
| H / . / Z | Town Center / idle villager / army |
| Q / X with units selected | Attack-move / stop and clear queued orders |
| Ctrl+1…9 / 1…9 | Assign / recall control group; double-tap to center |
| Shift + building letter | Place a building with the appropriate worker selected |
| Unit card letter | Train at the selected production building |
| Space / Escape / F10 | Pause / cancel a command / menu |
| Ctrl+S | Save the current match |

Garrisoned units heal and strengthen defensive fire. Town Centers require a garrison to fire. Villagers repair buildings and siege weapons. Monks heal, convert, and carry relics to Monasteries for gold. Markets buy/sell resources with shared fluctuating prices. Trebuchets deploy before firing and pack before moving; mangonel-line splash can hurt allies.

On water maps, build a **Dock across a shoreline**, then train Fishing Ships to gather fish and deliver food. Villagers can gather shore fish; Fishing Ships can also build finite Fish Traps in Feudal Age. Galleys, Fire Ships, Demolition Ships, and Cannon Galleons have distinct counters and upgrade lines. Fire Ships and Demolition Ships start in Castle Age, following the classic roster rather than the later Fire Galley/Demolition Raft additions.

To cross an island map, bring a Transport Ship to the shore, select land units and right-click the ship. Select the loaded transport and right-click land, or press **U** and click a landing destination. Units retain queued orders after disembarking. A sinking transport loses its passengers. Trade Carts and Trade Cogs travel to another player's Market/Dock and return gold to your own endpoint; the distance-based payout still needs exact reference validation.

![Naval skirmish](docs/screenshots/naval-skirmish.png)

Saves and 30-second autosaves share one browser-local slot. Version 1 and 2 saves migrate to version 3. Prototype saves retain the established settlement and Strongholds rules. Start a new match to experience the new standard opening. Touch supports contextual commands, panning, and zoom; mouse and keyboard provide the full control scheme.

## Development

Requires Node.js 22.12+ (or 20.19+) and npm.

```sh
npm install
npm run dev
```

The development server listens on port 3000. For production, run `npm run build` and serve `dist/` with any static HTTP server. The relative asset paths support subdirectory hosting.

```sh
npm test
npm run build
npm run test:browser
```

Browser tests use a system Chromium when available. Otherwise install Playwright's browser with `npx playwright install chromium`; `CHROMIUM_PATH` can specify a custom executable. CI runs simulation tests, type checking, a production build, and Chromium interaction tests on pushes and pull requests.

No external runtime assets are required. `npm run build` emits a self-contained static site in `dist/`; `npm run preview` serves that production build on port 3000. Open the HTTP URL printed by the server when running locally. In a managed Cloud workspace, use its configured HTTP preview or SSH forwarding.

See [architecture and limitations](docs/ARCHITECTURE.md), [incremental progress](docs/PROGRESS.md), and the [functional parity checklist](docs/PARITY.md). The remaining civilizations, unique naval units, multiplayer, campaigns, and reference-level behavioral verification remain active work.
