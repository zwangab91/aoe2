# Crown & Conquest

A browser RTS being developed toward **functional parity with Age of Empires II: Definitive Edition**. The current land-and-sea build with selectable modes and an original campaign is a substantial expansion of the initial prototype; full parity remains unfinished. Track supported systems and specific differences in [PARITY.md](docs/PARITY.md).

The engine and interface use independently written TypeScript. An optional, separately downloaded pack now renders extracted **Definitive Edition buildings, units, terrain, resources, and interface icons**. These public exports are resized, so this is not pixel-identical or byte-identical to DE. The Git repository contains the importer, source pin, checksums, and original fallback art; Microsoft artwork is excluded from Git. See [asset provenance and coverage](docs/ASSETS.md). Audio remains synthesized; original DE campaigns remain absent. Two-player multiplayer is now available on the included game server.

![Standard opening with the original fallback artwork](docs/screenshots/standard-opening.png)

## Play

The main menu provides Single Player, Multiplayer, Historical Campaigns, Learn to Play, and a civilization technology tree. Single Player offers Random Map, Death Match (Imperial Age and large stockpiles), and Regicide (protect your King). Historical Campaigns contains three **original** Loire missions: escort, siege, and timed defense, with saved progression. These are not recreations of the DE campaign scripts. Multiplayer offers two-player rooms with a shared match, separate fog views, and reconnect support.

Choose **Single Player → Random Map** from the main menu to use the standard opening: a Town Center, three villagers, a scout, 200 food, 200 wood, 100 gold, and 200 stone. Huns instead start with 100 wood and need no houses; Aztecs start with 50 additional gold. Build houses where needed, gather from sheep/boar/deer/berries/trees/mines, and advance through Dark, Feudal, Castle, and Imperial Ages. Economic and military technologies have costs, research times, and prerequisites. Deer flee from nearby units and surviving hunting shots. Move a scout behind them to push them toward hunters; an undisturbed deer eventually returns to its original position. Routes survive saving, and carcasses remain stationary while food decays. Deer, boar and sheep switch to distinct carcass poses after hunting, with matching selection shapes and a remaining-food display. Sheep turn and walk using the imported directional frames, and stop animating when blocked or paused. Exact native flee timing, boar/deer movement animation and full death transitions are still incomplete.

Owned sheep have **Move/Stop controls**. Right-click to herd them, hold Shift while right-clicking additional destinations, or press X to clear the route. Sheep and pursuing boars navigate around land obstacles; owned sheep can use unlocked friendly gates. Ownership changes cancel old sheep orders, and routes/waypoints survive saving. Exact native animal steering, capture rules and boar aggression/return behavior remain incomplete.

Siege Workshops train **Siege Towers** in Castle Age for 100 wood and 120 gold. Foot units board by right-clicking a tower; select it and right-click a completed stone or palisade wall to unload across one clear wall tile. Press **U** and click clear ground to unload locally, or **X** to stop. Damaged towers accept villager repairs; **G** forces boarding instead. Gates, diagonal crossings, stacked walls and native cargo-speed behavior remain incomplete.

The setup offers Britons, Franks, Byzantines, Spanish, Celts, Goths, Aztecs, Japanese, Teutons, and Huns; seeded Arabia, Black Forest, Rivers, Coastal, Islands, and Nomad layouts; three AI difficulties; a configured population limit up to 200 (Goths gain ten more spaces in Imperial Age); and Conquest, Standard, or Strongholds victory. These are initial implementations of these civilizations and map families, with differences documented in the parity checklist.

Choose **Random Map → Nomad** in single-player or a multiplayer room to begin with three scattered villagers, no buildings and no military scout. Starting stockpiles include an extra 275 wood and 100 stone for the first Town Center: normally 200 food, 475 wood, 100 gold and 300 stone. Huns start with 375 wood; Aztecs retain their additional 50 gold. Explore and place a Town Center for 275 wood and 100 stone. Any player who loses all Town Centers may also rebuild before Castle Age; additional Town Centers still require Castle Age. Nomad uses an original coastal layout and supports Conquest or Standard victory. Native RMS generation, the starting treaty, Huns scouting Horse and Spanish initial-Town-Center construction exception remain unfinished.

Teutons train **Teutonic Knights** at Castles and can research Elite Teutonic Knight, Ironclad (+4 siege melee armor) and Crenellations (+3 Castle range and infantry garrison firepower). Their Farms cost 36 wood, Town Centers hold 25 units, towers hold ten, and Monks heal from twice the normal distance. Murder Holes and Herbal Medicine are free in Castle Age. Infantry and mounted units gain +1/+2 melee armor in Castle/Imperial Age. Conversion resistance and garrison arrow calculations retain explicitly provisional timing/formulas; see the parity ledger.

Huns train **Tarkans** at Castles and unlock Stable production with **Marauders** (300 wood, 200 gold). **Elite Tarkan** costs 1,000 food and 500 gold. Huns need no Houses, start with 100 less wood, train/research at Stables 20% faster, and receive cheaper Cavalry Archers in Castle/Imperial Age. **Atheism** (500 food, 300 wood) halves enemy relic income. Its victory-timer audience and stacking remain unverified against native DE. Nomad scouting Horses and allied team-bonus sharing remain absent.

Town Centers have **Ring Town Bell** and **Return villagers to work** controls. The bell calls nearby villagers into available defensive buildings within 25 tiles; ringing again restores their previous tasks and queued orders. Blocked exits wait for space. Saved games and multiplayer reconnects preserve these tasks. Manual commands override a recall. The radius and shelter rules use older reference notes; exact current-DE behavior, icon and sound remain unvalidated.

Conquest eliminates enemy units and non-wall economic/military buildings. Standard also permits holding a completed Wonder or all relics for 200 years (1,000 game seconds). Researching Hunnic Atheism currently extends that target to 300 years for both players, without stacking; this timer policy is provisional. Strongholds preserves the prototype's shorter victory condition. Losing a Town Center alone does not end Conquest.

The game includes **89 unit variants (including the King and campaign commander), 25 buildings, and 141 active technology definitions** (plus three legacy definitions for saved games). Civilization restrictions reduce the available roster. Production and Research tabs separate commands; the technology tree shows prerequisites, costs, completed upgrades, and unavailable technologies. The compact HUD places icon commands at bottom left, selection details beside them, and the minimap at bottom right. Hover or focus commands for costs, prerequisites and hotkeys; scroll to reach additional actions. On portrait screens the minimap stays visible and selection details move below the commands. Frame textures, fonts and menus still differ from DE.

Eligible Universities research **Siphons** in Castle Age (100 food, 175 gold, 45 seconds) to give Fire Galleys, Fire Ships and Fast Fire Ships a recharging explosive attack. Goths can follow it with Imperial **Incendiaries** (200 food, 325 gold, 50 seconds), causing destroyed fire ships to damage nearby enemies. The HUD displays charge, and research, charge and flying projectiles survive saving. Current prices, prerequisites and civilization restrictions are pinned to DE 188329; combat effects use separately scoped older technical reports and provisional policies. Exact native release, explosion behavior, graphics and sound remain unvalidated.

Completed Markets now offer a **Tribute** tab. Send 100 or 500 food, wood, gold or stone to the other player; the recipient receives the full amount. The sender pays an additional 30%, reduced to 20% by Castle-Age Coinage and removed by Imperial-Age Banking. Banking requires Coinage. Transfers work in single-player and synchronized two-player rooms, including reconnects. Current matches treat the other player as an opponent; teams, selectable diplomacy and the native DE tribute dialog remain unfinished.

Imperial Castles can research **Spies** for 200 gold per living enemy villager, including garrisoned villagers. The displayed price updates with the enemy workforce, and completed research shares enemy sight while leaving unseen ground unexplored. In Regicide, Castle **Treason** immediately spends 400 gold to show flashing King markers on the minimap, including Kings in carriers. Repeated uses refresh the saved timer. The current ten-second duration and blinking behavior are provisional; exact native timing remains unvalidated.

Production buildings can keep newly trained units inside. Use **Train inside**, or set a building’s rally point on itself. **Ungarrison** releases units through free land/water exits and follows the current rally point. Click an occupant’s portrait to release only that unit; its health bar updates while inside. Buildings, rams and Siege Towers show these portraits, with a scrolling row on phones. If all exits are blocked, occupants stay inside. When storage is full, new recruits deploy outside if space is available. Military production storage does not let outside units enter Barracks, Ranges, Stables, Workshops, Markets or Docks.

Construction now shows three native foundation/scaffolding stages for Barracks, Archery Ranges, Stables, Castles, Markets, Siege Workshops, towers, Bombard Towers and Mining Camps. Other structures use procedural scaffolding; farms and fish traps retain their terrain/platform presentation. The completed building appears when construction finishes. Scouted foundations retain their last observed stage under fog.

Spanish includes Conquistadors/Elite Conquistadors, Missionaries that heal, convert and collect relics, Inquisition, Supremacy, faster construction, gold-free Blacksmith research, completed-research gold and increased trade income. Base records and supported availability are checked against the pinned DE 188329 tree; precise effect details use an explicitly older extraction. Conversion probability, allied team-bonus sharing and native equivalence remain unfinished.

Celts adds Woad Raiders and Elite Woad Raiders, infantry speed that scales with age, faster lumberjacks, faster Siege Workshop production and siege attacks, and protection for owned livestock within unit sight. Stronghold accelerates Castle/Watch Tower fire and heals nearby infantry; Furor Celtica increases Siege Workshop unit HP. Current roster data and restrictions follow DE 188329. Precise effect scope uses an older extraction; healing geometry, livestock capture and native behavior remain under validation.

Goths adds Huskarls and Elite Huskarls, age-dependent infantry discounts and building attack, one-second paid Loom, hunting bonuses and ten extra Imperial population spaces. Anarchy unlocks Huskarl production at Barracks; Perfusion accelerates both Barracks training and research. Production-speed research also speeds up existing queues while preserving their completed fraction and paid price. The tree shows both Huskarl producers and their prerequisites. Goths have Dromons but no stone walls, gates or Cannon Galleons. Current roster/help and older effect details are distinguished in the parity log; exact native rounding, hunting decay and population transitions remain unvalidated.

Aztecs adds the Eagle Scout → Eagle Warrior → Elite Eagle Warrior line, Jaguar Warriors and their elite upgrade, Atlatl and Garland Wars. They start with an Eagle Scout and +50 gold, carry extra resources, train military units faster, strengthen Monks through Monastery research and earn more relic gold. Jaguar military kills add attack to that individual unit, capped at +4, and the HUD and saves retain it. Aztec architecture, sprites and portraits come from the same optional pinned art sources. This remains a partial tree: native conversion probabilities and resistance timing remain unvalidated. Numeric Jaguar stacks use pinned secondary documentation; exact native behavior still needs validation.

Aztecs can train Xolotl Warriors at captured Stables using the production button or Q shortcut. They still cannot construct Stables or research cavalry armor. The hidden unit’s availability uses an explicitly older DE effect reference.

Aztec Imperial Docks can train Catapult Galleons through the production button or C shortcut, without Chemistry. Heavy Warships is available to upgrade their Fire Ships and War Hulks; ordinary Galleons remain unavailable. Catapult stone shots have a minimum range and persist through saves. Chemistry, Siege Engineers, Careening, Clinker Construction and Shipwright affect the ship; the AI can build it and bombard reachable coastal buildings. Current stats/availability are pinned, while projectile geometry, collateral damage and Dock Conscription behavior still need native comparison.

Japanese includes Samurai/Elite Samurai with a rechargeable attack and approach-speed bonus, cheaper resource camps, faster infantry attacks, cavalry-archer counters, stronger/faster Fishing Ships and increased Galley sight. Yasama adds tower arrows; Kataparuto shortens trebuchet reload and deployment. Charge readiness and actual pack/unpack time appear in the HUD. Base records and availability use the current pin; precise effect operators and charge ranges use explicitly older data and secondary documentation. Native trigger details and complete civilization parity remain under validation.

Monasteries offer Devotion, Faith and civilization-eligible Heresy. Faith requires completed Devotion; Heresy makes your converted units die instead of changing sides. Scouts and Eagles have a longer conversion window, and all eleven Monastery technologies contribute to Aztec Monk HP. Conversion still uses a deterministic timing approximation, with source boundaries and remaining capture/cargo differences documented in the parity ledger.

Hulk → War Hulk → Carrack joins the shared Warships and Heavy Warships upgrades. All eight implemented civilizations can train Hulks in Feudal Age; Britons stop at War Hulk. The line receives Forging, Iron Casting and Blast Furnace attack upgrades, plus ordinary ship armor/speed/production upgrades. The Dock shortcut is **Y**. Current base records follow DE 188329; precise projectile behavior remains under validation.

The global production queue stays visible while you command units. Each icon shows a building's active job, progress and queued count; click it to select and visit that building. Population and blocked-exit indicators explain stalled production. Group selection displays every selected unit with its own live health bar; scroll through the portraits and click one to select it.

Palisade Gates are available to every supported civilization, including Goths, from the Dark Age. They cost 30 wood, take 30 base seconds to build and increase from 240 to 400 HP in Feudal Age. Use Shift+Z with a villager on the Build tab; select a completed gate to lock or unlock friendly passage. Shift+G selects a stone gate where available. Saves and multiplayer retain gate ownership and locks. Nonproduction buildings have their own cards when selected in the technology-tree building filter. Gate footprints and opening animations still use the simplified engine behavior.

Building HP and armor advance with the age. Fortified Wall upgrades stone gates and stone walls, Hoardings adds 1,000 Castle HP, and the selection panel shows building attack, armor and range. Towers and Castles apply their ship, spearman and camel counters; Heated Shot upgrades ship-specific bonus damage. Town Centers take 150 base construction seconds. Base building numbers follow the pinned DE update 188329 tech-tree data; age effects use a separately pinned update 147949 extraction. Sources and remaining differences are recorded in the parity checklist.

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

On water maps, build a **Dock across a shoreline**, then train Fishing Ships to gather fish and deliver food. Villagers can gather shore fish; Fishing Ships can also build finite Fish Traps in Feudal Age. Galleys, Fire Galleys and Demolition Rafts start in Feudal Age. Warships and Heavy Warships upgrade both the galley and fire lines; demolition ships have their own research chain. Fishing Lines and Gillnets improve fishing speed and carrying. Careening/Dry Dock add ship armor, Clinker Construction/Carvel Hull add speed, and Shipwright reduces wood cost and training time; these ship technologies are researched at the University. The implemented naval values follow the pinned DE snapshot. Byzantines can train Dromons in Imperial Age without Chemistry; each fires five separate projectiles. Greek Fire increases Fire Ship range and Dromon/Bombard Tower blast radius. Other regional and unique ships, native flight geometry, and several special naval behaviors remain incomplete.

To cross an island map, bring a Transport Ship (20 passengers) to the shore, select land units and right-click the ship. Select the loaded transport and right-click land, or press **U** and click a landing destination. To unload one passenger, select its portrait and then click a reachable shore; **Shift** queues that landing and **Esc** cancels target selection. The ship sails there and unloads only the chosen unit. Units retain queued orders after disembarking. A sinking transport loses its passengers. Trade Carts and Trade Cogs travel to another player's Market/Dock and return gold to your own endpoint; the distance-based payout still needs exact reference validation.

![Naval skirmish](docs/screenshots/naval-skirmish.png)

If a trading partner disappears, carts and cogs return home, deliver any gold already collected, and stop. If their home Market/Dock is lost, they use the nearest reachable completed home instead. Without a usable home, the cargo is lost. Saving and reconnecting preserve the returning cargo; blocked surviving homes wait for a route to reopen. These recovery rules use an explicitly older reference and still need current-DE comparison.

Single-player saves and 30-second autosaves share one browser-local slot. Versions 1–11 migrate to schema 12, retaining units, paid queues, mode, mission, objectives, cargo and previous upgrade state. Scouted enemy buildings retain their last observed appearance under fog and across saves; hidden changes become visible only when revisited. Older saves have no building observation history, so only current sight seeds those memories. The opponent keeps its own explored map and building observations, sends scouts to discover targets, and can land scouting parties on discovered shores. Incoming schema-9 shots retain their original impact rules; new shots use the revised piercing and area damage rules. Older queues keep their former cancellation prices, and legacy research definitions remain loadable. Campaign unlocks are stored separately in this browser. Prototype saves retain the established settlement and Strongholds rules. Start a new match to experience the new standard opening. Touch supports contextual commands, panning, and zoom; mouse and keyboard provide the full control scheme.

Explored resources remain visible under fog. Gatherers and monks remember a resource's last observed position; if it moves into unexplored ground, they check that position instead of tracking its hidden movement. New workers use the saved rally point when the original resource is no longer known.

## Multiplayer

Choose **Multiplayer → Create room**, then share the six-character code with the other player using the **same server address**. The host chooses Random Map, Death Match, or Regicide, one of the five map families, seed, victory rule, and population limit. Each player chooses a civilization and marks ready; the host starts the match. A personal Cloud preview link is local to its owner's computer and is not a public invitation URL.

Both players control their own economy, construction, production and army. The server validates orders and advances one shared simulation at 1.7× speed. **Space pauses or resumes for both players. Menus and background tabs do not pause an online match.** If a connection drops, the match pauses until that player reconnects. Reload the same tab, choose Multiplayer, and use **Rejoin room** to recover the same seat, fog, resources and queues. Opening the same saved seat in another tab replaces its old connection. Leaving a running match concedes to the opponent.

Rooms are held in server memory. They expire after both players disconnect for ten minutes, or ten minutes after the result, and are lost when the server restarts. Rejoin credentials are kept in that tab's session storage; clearing it loses the seat. Multiplayer does not overwrite the single-player save. There are two seats per room and a limit of 32 rooms; there is no ranked matchmaking, spectator mode, teams/diplomacy, replay, durable network save, native DE protocol compatibility, or claim of competitive anti-cheat equivalence.

## Development

Requires Node.js 22.12+ (or 20.19+) and npm.

```sh
npm install
npm run dev
```

The development server listens on port 3000 and includes the multiplayer API. For production, run `npm run build` followed by `npm start`; the Node server serves the client and rooms together on port 3001. Set `AOE_PORT` to choose a different port. HTTPS is recommended for access beyond localhost. A reverse proxy must preserve the incoming Host header and allow unbuffered streaming requests.

```sh
npm test
npm run build
npm run test:browser
```

Browser tests use a system Chromium when available. Otherwise install Playwright's browser with `npx playwright install chromium`; `CHROMIUM_PATH` can specify a custom executable. CI runs simulation tests, type checking, a production build, and Chromium interaction tests on pushes and pull requests.

The fallback build requires no external assets. For the optional DE sprite and interface packs, run `npm run assets:de` before building. The importers download pinned public sources and verify every file against the committed SHA-256 receipt. With Node 24 behind an environment HTTP proxy, use `NODE_USE_ENV_PROXY=1 npm run assets:de`. Downloaded files remain in gitignored `public/de-assets/` and `public/de-ui/` and are copied into `dist/` by Vite. Review [provenance, rights status, and fidelity limits](docs/ASSETS.md) before redistributing a build containing this artwork. No game installation or paid service is used.

`npm run build` emits the client in `dist/` and a server using Node built-ins in `dist-server/`. `npm run preview` serves only the static client on port 3000; use `npm start` for multiplayer. Static hosting still supports single-player and relative asset paths, but cannot host rooms. Open the HTTP URL printed by the server when running locally. In a managed Cloud workspace, use its configured HTTP preview or SSH forwarding.

See [architecture and limitations](docs/ARCHITECTURE.md), [incremental progress](docs/PROGRESS.md), and the [functional parity checklist](docs/PARITY.md). The remaining civilizations, unique naval units, larger multiplayer matches and teams, the original DE campaigns, and reference-level behavioral verification remain active work.

The implemented ordinary land roster now uses a pinned DE data snapshot: corrected infantry and siege statistics, six-passenger rams, packed/deployed trebuchet armor, and Mounted/Heavy Mounted Crossbowmen for Britons and Franks. Arson, Gambesons, Cranequins, Ordonnance Companies and Chivalry have gameplay effects. Civilization availability, costs and research times are checked against the same snapshot. Older saves retain their units and paid queues. See [the parity ledger](docs/PARITY.md) for the remaining mechanics and content gaps.
