# Crown & Conquest

A browser RTS being developed toward **functional parity with Age of Empires II: Definitive Edition**. The current land-and-sea build with selectable modes and an original campaign is a substantial expansion of the initial prototype; full parity remains unfinished. Track supported systems and specific differences in [PARITY.md](docs/PARITY.md).

The engine and interface use independently written TypeScript. An optional, separately downloaded pack now renders extracted **Definitive Edition buildings, units, terrain, resources, and interface icons**. These public exports are resized, so this is not pixel-identical or byte-identical to DE. The Git repository contains the importer, source pin, checksums, and original fallback art; Microsoft artwork is excluded from Git. See [asset provenance and coverage](docs/ASSETS.md). Audio remains synthesized; original campaigns and multiplayer are not implemented.

![Standard opening with the original fallback artwork](docs/screenshots/standard-opening.png)

## Play

The main menu provides Single Player, Historical Campaigns, Learn to Play, and a civilization technology tree. Single Player offers Random Map, Death Match (Imperial Age and large stockpiles), and Regicide (protect your King). Historical Campaigns contains three **original** Loire missions: escort, siege, and timed defense, with saved progression. These are not recreations of the DE campaign scripts. Multiplayer is visibly marked as in development.

Choose **Single Player → Random Map** from the main menu to use the standard opening: a Town Center, three villagers, a scout, 200 food, 200 wood, 100 gold, and 200 stone. Build houses, gather from sheep/boar/deer/berries/trees/mines, and advance through Dark, Feudal, Castle, and Imperial Ages. Economic and military technologies have costs, research times, and prerequisites.

The setup offers Britons, Franks, Byzantines, and Spanish; seeded Arabia, Black Forest, Rivers, Coastal, and Islands layouts; three AI difficulties; a population limit up to 200; and Conquest, Standard, or Strongholds victory. These are initial implementations of these civilizations and map families, with differences documented in the parity checklist.

Conquest eliminates enemy units and non-wall economic/military buildings. Standard also permits holding a completed Wonder or all relics for 200 years (1,000 game seconds). Strongholds preserves the prototype's shorter victory condition. Losing a Town Center alone does not end Conquest.

The game includes **69 unit variants (including the King and campaign commander), 24 buildings, and 111 active technology definitions** (plus three legacy definitions for saved games). Civilization restrictions reduce the available roster. Production and Research tabs separate commands; the technology tree shows prerequisites, costs, completed upgrades, and unavailable technologies. The compact HUD places icon commands at bottom left, selection details beside them, and the minimap at bottom right. Hover or focus commands for costs, prerequisites and hotkeys; scroll to reach additional actions. On portrait screens the minimap stays visible and selection details move below the commands. Frame textures, fonts and menus still differ from DE.

Spanish includes Conquistadors/Elite Conquistadors, Missionaries that heal, convert and collect relics, Inquisition, Supremacy, faster construction, gold-free Blacksmith research, completed-research gold and increased trade income. Base records and supported availability are checked against the pinned DE 188329 tree; precise effect details use an explicitly older extraction. Conversion probability, allied team-bonus sharing and native equivalence remain unfinished.

Hulk → War Hulk → Carrack joins the shared Warships and Heavy Warships upgrades. All four implemented civilizations can train Hulks in Feudal Age; Britons stop at War Hulk. The line receives Forging, Iron Casting and Blast Furnace attack upgrades, plus ordinary ship armor/speed/production upgrades. The Dock shortcut is **Y**. Current base records follow DE 188329; precise projectile behavior remains under validation.

The global production queue stays visible while you command units. Each icon shows a building's active job, progress and queued count; click it to select and visit that building. Population and blocked-exit indicators explain stalled production. Group selection displays every selected unit with its own live health bar; scroll through the portraits and click one to select it.

Building HP and armor advance with the age. Fortified Wall upgrades gates as well as walls, Hoardings adds 1,000 Castle HP, and the selection panel shows building attack, armor and range. Towers and Castles apply their ship, spearman and camel counters; Heated Shot upgrades ship-specific bonus damage. Town Centers take 150 base construction seconds. Base building numbers follow the pinned DE update 188329 tech-tree data; age effects use a separately pinned update 147949 extraction. Sources and remaining differences are recorded in the parity checklist.

Britons can research Warwolf at an Imperial Age Castle to improve Trebuchet accuracy and add blast damage. New naval and siege effects use separately identified older extraction data; native firing geometry and edge cases still need comparison.

Damage uses the separate DE attack and armor categories for the implemented ordinary roster. This includes overlapping archer/cavalry-archer counters, ram and Cataphract armor, stone-defense bonuses, and Petard bonuses against Castles and walls. Masonry, Arson, Sappers and Siege Engineers affect their specified categories.

Arrows, bolts, thrown axes, gunfire and siege shots prepare, fly, and apply damage on impact. Scorpion bolts pierce enemies along their path; saved hit histories prevent repeated damage across ticks and reloads. Area siege impacts use the extracted damage multiplier for both targeted and ground attacks. Thumb Ring improves base accuracy; Ballistics predicts moving targets, which can still dodge by turning after launch. Saves preserve preparation, incoming projectiles and deterministic scatter. Accuracy/delay values use DE update 188329; flight parameters and blast multipliers use the older update 147949 extraction. The Hulk line uses three separate melee-projectile flights, with count/speed corroborated by newer secondary extractions. Its flight geometry, secondary-shot strength and negative building-attack arithmetic remain provisional. Mounted-crossbowman flight data and the Scorpion travel cap also remain provisional; incidental bolt damage has older mechanics evidence. Fire streams, exact scatter, general interception, elevation, native blast details and several upgrade interactions remain incomplete.

| Control | Action |
| --- | --- |
| Click / drag | Select one unit / a group |
| Shift-click / double-click | Add/remove a unit / select visible units of a type |
| Right-click | Move, gather, build, repair, heal, convert, collect relics, or attack contextually |
| Shift + command | Queue movement, combat, or construction orders |
| G / P / U with units selected | Garrison / patrol / unload transport or ram; then click the target |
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

Garrisoned units heal at their host building's rate. Villagers and ranged troops contribute to defensive volleys; melee troops and monks do not enable Town Center firing. Castles fire five base arrows, with more from eligible occupants. The selection panel shows the current projectile count, and each arrow flies independently. Contribution rounding/caps use an explicitly older mechanics reference and still need current-DE comparison. Villagers repair buildings and siege weapons. Monks heal, convert, and carry relics to Monasteries for gold. Markets buy/sell resources with shared fluctuating prices. Trebuchets deploy before firing and pack before moving; mangonel-line splash can hurt allies.

On water maps, build a **Dock across a shoreline**, then train Fishing Ships to gather fish and deliver food. Villagers can gather shore fish; Fishing Ships can also build finite Fish Traps in Feudal Age. Galleys, Fire Galleys and Demolition Rafts start in Feudal Age. Warships and Heavy Warships upgrade both the galley and fire lines; demolition ships have their own research chain. Fishing Lines and Gillnets improve fishing speed and carrying. Careening/Dry Dock add ship armor, Clinker Construction/Carvel Hull add speed, and Shipwright reduces wood cost and training time; these ship technologies are researched at the University. The implemented naval values follow the pinned DE snapshot. Byzantines can train Dromons in Imperial Age without Chemistry; each fires five separate projectiles. Greek Fire increases Fire Ship range and Dromon/Bombard Tower blast radius. Hulk-line ships and other special naval attacks remain missing.

To cross an island map, bring a Transport Ship (20 passengers) to the shore, select land units and right-click the ship. Select the loaded transport and right-click land, or press **U** and click a landing destination. Units retain queued orders after disembarking. A sinking transport loses its passengers. Trade Carts and Trade Cogs travel to another player's Market/Dock and return gold to your own endpoint; the distance-based payout still needs exact reference validation.

![Naval skirmish](docs/screenshots/naval-skirmish.png)

Saves and 30-second autosaves share one browser-local slot. Versions 1–11 migrate to schema 12, retaining units, paid queues, mode, mission, objectives, cargo and previous upgrade state. Scouted enemy buildings retain their last observed appearance under fog and across saves; hidden changes become visible only when revisited. Older saves have no building observation history, so only current sight seeds those memories. The opponent keeps its own explored map and building observations, sends scouts to discover targets, and can land scouting parties on discovered shores. Incoming schema-9 shots retain their original impact rules; new shots use the revised piercing and area damage rules. Older queues keep their former cancellation prices, and legacy research definitions remain loadable. Campaign unlocks are stored separately in this browser. Prototype saves retain the established settlement and Strongholds rules. Start a new match to experience the new standard opening. Touch supports contextual commands, panning, and zoom; mouse and keyboard provide the full control scheme.

Explored resources remain visible under fog. Gatherers and monks remember a resource's last observed position; if it moves into unexplored ground, they check that position instead of tracking its hidden movement. New workers use the saved rally point when the original resource is no longer known.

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

The fallback build requires no external assets. For the optional DE sprite and interface packs, run `npm run assets:de` before building. The importers download pinned public sources and verify every file against the committed SHA-256 receipt. With Node 24 behind an environment HTTP proxy, use `NODE_USE_ENV_PROXY=1 npm run assets:de`. Downloaded files remain in gitignored `public/de-assets/` and `public/de-ui/` and are copied into `dist/` by Vite. Review [provenance, rights status, and fidelity limits](docs/ASSETS.md) before redistributing a build containing this artwork. No game installation or paid service is used.

 `npm run build` emits a self-contained static site in `dist/`; `npm run preview` serves that production build on port 3000. Open the HTTP URL printed by the server when running locally. In a managed Cloud workspace, use its configured HTTP preview or SSH forwarding.

See [architecture and limitations](docs/ARCHITECTURE.md), [incremental progress](docs/PROGRESS.md), and the [functional parity checklist](docs/PARITY.md). The remaining civilizations, unique naval units, multiplayer, the original DE campaigns, and reference-level behavioral verification remain active work.

The implemented ordinary land roster now uses a pinned DE data snapshot: corrected infantry and siege statistics, six-passenger rams, packed/deployed trebuchet armor, and Mounted/Heavy Mounted Crossbowmen for Britons and Franks. Arson, Gambesons, Cranequins, Ordonnance Companies and Chivalry have gameplay effects. Civilization availability, costs and research times are checked against the same snapshot. Older saves retain their units and paid queues. See [the parity ledger](docs/PARITY.md) for the remaining mechanics and content gaps.
