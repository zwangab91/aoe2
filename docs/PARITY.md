# Functional parity workstream

The user's goal is functional parity with Age of Empires II: Definitive Edition and assets matching DE exactly. The first Crown & Conquest release is a prototype, not completion of that goal.

## Reference and evidence

The user selected **Age of Empires II: Definitive Edition** on 2026-12-13. This supersedes the earlier provisional Conquerors baseline. The primary roster source is the secondary DE tech-tree snapshot pinned at [`e56728e76b7d08301fba7b18d5f16bc8554c109a`](https://github.com/SiegeEngineers/aoe2techtree/commit/e56728e76b7d08301fba7b18d5f16bc8554c109a). Its commit message identifies **DE update 188329**. This identifies the reference target; it does not establish that every mechanic in this implementation matches that build. Earlier HD/classic fixtures remain regression evidence, not DE parity evidence. Generic rules and numbers should be cross-checked against documented game data; edition differences must remain explicit. The public [Siege Engineers tech-tree project](https://github.com/SiegeEngineers/aoe2techtree) is a secondary reference, with its [HD 5.8 snapshot](https://github.com/SiegeEngineers/aoe2techtree/tree/b78805ea84d4728066ef4aaf49dc5071c11d24b4) useful for identifying pre-DE structures. It is not an authoritative Conquerors 1.0c fixture.

No proprietary executable, sound, or original campaign is included. A separately downloaded public DE sprite pack now supplies actual extracted artwork to the local build; resized exports do not meet exact-pixel fidelity. The importer, provenance, and hashes are committed; the Microsoft artwork itself is gitignored. See [ASSETS.md](ASSETS.md). Numerical and behavioral tests prove the behavior of this implementation; they do not by themselves prove equivalence to the original game.

## Coverage at the start of this workstream

| Area | Existing state | Required work |
| --- | --- | --- |
| Opening and economy | Prefabricated village; arbitrary costs and accelerated gathering | Standard start, correct prices/timings, livestock/hunting, finite farms, reseeding, drop-off rules |
| Ages and research | Three ages, five independent technologies | Four ages, building requirements, chained upgrades, unit-line upgrades, complete technology tree |
| Military | Six units with simplified damage | Infantry/cavalry/ranged/counter lines, separate melee/pierce armor, bonuses, siege behavior, projectiles |
| Orders | Move, gather, build, attack, attack-move, stop | Queued waypoints/tasks, patrol, guard/follow, stances, formations, repair, garrison/ungarrison, deletion |
| Construction | Twelve buildings | Walls/gates, wall drawing, market, monastery, siege workshop, university, docks, wonder, repair/cancellation |
| Civilizations | Two cosmetic factions | Full selected DE civilization roster, bonuses, restrictions, unique units and technologies |
| Monks and trade | Missing | Healing, conversion, relic transport/income/victory, market prices, trade routes |
| Maps and navy | One fixed river map | Seeded random-map layouts, water movement, naval units, transports, terrain/elevation |
| Victory | Destroy two special buildings | Conquest over surviving army/economy, standard wonder/relic victory, resign and other modes |
| AI | Small scripted economy and raids | Build orders, expansion, tech choices, scouting, counters, recovery, difficulty validation |
| Multiplayer | Missing | Lobby, deterministic commands, synchronization, disconnect/rejoin, authoritative validation |
| Campaign/editor | Missing | Scenario objectives/events, campaign content or user-supplied compatible scenarios, editor |
| Presentation | Original vector art, limited animation/audio | Unit readability, broader animation, terrain and building fidelity, sound feedback |

## Milestones and acceptance

1. **Land-skirmish foundations:** standard start and economy; all four ages and prerequisites; meaningful technology and unit upgrade chains; common land counters; construction and combat orders; clear UI for each supported system. Verify through economic and combat scenarios, persistence, and real browser interactions.
2. **Complete common systems:** monk/relic/market systems, walls/gates/garrisoning, siege handling, maps, naval transport and combat, standard victory modes, robust AI.
3. **Content and civilization coverage:** complete the chosen edition's unit/technology/civilization roster and validate bonuses and exclusions against a pinned reference.
4. **Multiplayer and scenarios:** synchronized matches, recovery, scenario/campaign support, full-match acceptance testing.
5. **Parity verification and visuals:** compare repeatable scenarios and reference captures; record numerical or behavioral differences individually. Completion requires evidence across the coverage table, not only a playable demonstration.

Keep this goal active while milestones remain. Record concrete implementation and test results below without asserting full parity.

## Implementation log

- Baseline: four prototype commits through `a0a8bce`; 11 simulation tests and 6 Chromium interaction tests pass. Those tests cover the prototype's rules, not AoE II equivalence.

### Land-skirmish expansion

Implemented the standard three-villager opening, four ages with building prerequisites, economic upgrade chains, 42 unit variants, 20 buildings, and 82 technologies. Existing units and future production upgrade together. Combat now distinguishes melee/pierce armor and counter classes. Included walls/gates, queued orders, patrol/guard/follow, stances, destination formations, repair, garrisoning, market prices, monks, conversion, relic gold, trebuchet deployment, siege splash, and conquest/Wonder/relic victory.

Britons, Franks, and Byzantines have initial bonuses/restrictions and unique units. The browser exposes civilization/map/victory/population settings, production/research tabs, a technology tree, expanded command palettes, and new procedural sprites. Saves migrate from schema 1 to 2.

Validation includes economic and combat scenarios, a real river-crossing siege victory, four-age prerequisites and timing, save round trips and malformed inputs, AI development from the standard start, and real Chromium interactions. Reference equivalence remains unverified.

### Specific differences still requiring implementation or reference validation

| System | Remaining difference |
| --- | --- |
| Data provenance | HP, base attack, armor, range and resource costs were cross-checked against `data/data.json` in the pinned HD 5.8 tree (blob `4a377701c833033cf0a4fb194ed58cb77e734790`). All 60 implemented ordinary unit variants (46 land, 14 naval) now have pinned DE base-stat fixtures; 106 active technology prices/times and availability within the three implemented civilizations are checked. Building data, work rates, age effects, the complete armor-class model and many special effects still need DE validation. |
| Roster | Only three civilizations; no eagles or civilization-specific ships. Petards, Outposts, Bombard Towers and fortified walls are implemented. Fishing, transports, trade and 14 ship variants are implemented; the current DE Hulk line, Dromon and other unique ships are missing. |
| Civilizations | Availability for the implemented land/technology roster now matches the three pinned civilization trees. The full roster and unique technologies (including Warwolf and Greek Fire) remain incomplete. |
| Combat | Pinned attack/armor classes cover 60 ordinary units and 24 buildings. Ranged preparation, projectile flight/impact, base accuracy, Ballistics prediction, persistent scatter and Scorpion piercing are implemented with the source boundaries below. Fire streams remain immediate. Exact scatter, general interception, Scorpion travel limits, splash, garrison volleys, elevation and original rounding/cargo interactions need comparison. |
| Monks | Deterministic 4–10-second conversion thresholds, doubled by Faith/building targets; not the original interval/probability algorithm. Relic income and transport are implemented. |
| Units/orders | Formations set destination offsets without full cohesion. Gates use owner-specific passability. Transport boarding/unloading is implemented. Infantry can board rams; full attack/defensive stance equivalence remains unverified. |
| Economy | Hunting/herding are simplified; no full deer fleeing or original animal pathfinding. Farm upgrades and reseeding work, but farm walking/gather-cycle timing needs reference comparison. |
| Maps/fog | Seeded layouts are not original RMS scripts. No elevation, map editor, or remembered enemy-building snapshots. |
| AI | Scripted economic priorities, research and raids; resource/objective knowledge is not constrained by a complete scouting model. Difficulty and recovery need wider seed/full-match testing. |
| Multiplayer/scenarios | No lobby, synchronized multiplayer, replay or diplomacy. Original DE scenarios remain absent. A campaign engine, three original Loire missions, saved progression, Death Match and Regicide are implemented. |
| Presentation | Actual DE sprite exports render the supported army, buildings, terrain and resources; original UI icons now populate a compact HUD, selection portraits and technology tree. Native resolution, missing heroes/King, construction/death animation, exact HUD frames/fonts/menu art and original sounds remain absent; no pixel/sound parity claim. |

The next milestones are the remaining common systems and broader civilization/data coverage, multiplayer/scenarios, and reference acceptance testing. Keep the goal active.


### Naval and trade expansion (historical HD/classic checkpoint)

The naval definitions and reference test described in this historical entry are superseded by the DE checkpoint below.

The roster now totals 55 unit variants, 22 buildings and 92 technologies. Added Docks, shore/deep fish, Fishing Ships, Fish Traps and reseeding, Transport Ships, Trade Cogs/Carts, Galley/War Galley/Galleon, Fire/Fast Fire Ships, Demolition/Heavy Demolition Ships, and Cannon/Elite Cannon Galleons. Added naval upgrades, Careening, Dry Dock, Shipwright and Caravan. Britons/Franks cannot research Elite Cannon Galleon; Franks lack Shipwright. The classic baseline deliberately omits later Fire Galley, Demolition Raft and Gillnets additions.

Islands has disconnected landmasses; Coastal retains a land route beside a sea. Land and water grids, shoreline placement, launch-blocking, transport capacity, queued passenger tasks, shore selection, sinking, ship repair and mechanical healing exclusions are active. Save schema 3 preserves cargo/trade/landing state and migrates schemas 1 and 2. The AI develops fishing and can transport an army between islands, using the same resource payments. A longer seeded standard-start run exposed and fixed military spending starving age buildings and transports.

`tests/fixtures/naval-reference.json` pins numeric HP/attack/armor/cost/range facts to the secondary HD 5.8 commit cited above; it remains archived evidence for the earlier checkpoint. The active naval simulation test now uses `de-naval-reference.json`. The fixture excludes later units and does not certify classic timings or mechanics. Behavioral scenarios cover dock placement/launch blocking, finite fishing/traps, trade round trips, capacity, unloading, sinking, save references, ship counters, bombardment, and AI crossings. Chromium tests exercise new-map setup, actual shoreline placement, fishing orders, persistence, boarding and unloading.

Remaining naval differences at this checkpoint included trade payout, movement, training/research times, gather rates, splash/bonus armor, transport conversion/death behavior and bridge passage. The later DE naval, combat-category and projectile checkpoints below supersede the old data and instant-hit galley/cannon attacks. Trade payout still uses `round(distance² × 0.01)` pending reference calibration; fishing/trade AI remains a basic policy without dedicated dock repair or coordinated multi-transport landings. These are partial implementations, not a parity claim.

### Defenses and siege checkpoint

Added Outposts, Bombard Towers, Petards, Fortified Wall, Hoardings, Heated Shot, Sappers and Treadmill Crane. Corrected tower upgrades and Town Center range. Infantry can board rams, increasing movement and building damage; rams unload survivors when destroyed. Added defensive-building focus fire, attack-ground, explicit trebuchet packing/deployment, upgraded defense names/art, and save schema 4. Eight new simulation scenarios and a Chromium interaction cover this checkpoint. The existing suite passed except two expected save-schema assertions, subsequently updated and rerun.

The defense fixture records shared numeric facts from the earlier HD snapshot. Bonuses, splash, timings, civilization exclusions, and tree cutting require DE revalidation. Graphics still use original procedural art.

### Revised priority from user examples

The user supplied the official [civilizations and game modes page](https://www.ageofempires.com/learn-to-play/civilizations-game-modes-aoe2/) and screenshots of battlefield art, branching technology trees, historical campaigns and the main menu. Treat mode navigation, playable campaign objectives/progression, different match rules and richer visual presentation as deliverables alongside simulation coverage. A visible menu entry alone is not implementation of a game mode. The provided web page could not be fetched from the restricted executor; the supplied images were available for visual reference.


### DE presentation and mode checkpoint

- Four main-menu destinations, three skirmish modes (Random Map, Death Match, Regicide), and three original campaign missions with explicit objectives, scripted ambush/waves, hero survival, and browser-local unlocks. Original DE campaigns are still missing.
- A connected technology tree with age columns, civilization exclusions, building filters, prerequisite lines, and card details. Only the three implemented civilizations and 98 technology definitions are represented.
- Optional real DE atlases from `sk8erlucas/aoe2-replays` at `88bcd1de957e319d152c08e5caa9065c77d9aa23`, with a reproducible importer, checksum receipt, anchored multipart buildings, age/civilization variants, masks for team colors, directional movement/attack/work animation, ship sail layers, terrain blending, and sprite portraits. See ASSETS.md for resolution and missing-content boundaries.
- Save schema 5 stores mission state and mode, including ambush flags and reinforcement timers. Version 1–4 migration is retained.
- Verification includes a real escort combat victory, regicide outcomes while armies survive, protected King conversion/training, campaign loss conditions, timer boundaries, save corruption rejection, browser progression, sprite rendering, hit testing and no-pack fallback. These tests establish implementation behavior, not parity with DE.


### DE naval rules checkpoint

Revalidated the 14 implemented ship variants and 12 current naval technologies against Siege Engineers’ DE snapshot `e56728e76b7d08301fba7b18d5f16bc8554c109a`. `tests/fixtures/de-naval-reference.json` retains the raw numeric records, relevant help strings, civilization availability and tree entries. Source Git blob hashes are recorded for `data/data.json` (`ef614bb8aecfda4705dcb0c04c2bc7d5d6d1058d`) and English strings (`c3db0331c195b389615f3353c76561f57556ec02`). The source commit has since been identified as DE update 188329; this remains a pinned secondary reference, not a claim about every DE release.

- Added Feudal Fire Galleys and Demolition Rafts, shared Warships/Heavy Warships upgrades for the galley and fire lines, and a separate Demolition Ship research chain. Existing and queued units upgrade without losing IDs, damage, cargo or orders.
- Corrected HP, attack, armor, range, speed, training time, vision and resource costs for the implemented ships. Fire attacks use melee armor. Ranged-ship and ram bonus classes replace the former blanket ship bonuses. Transports carry 20 passengers from the start.
- Added Fishing Lines/Gillnets (+10% fishing rate and +5 carrying each), Clinker Construction/Carvel Hull (+10% ship speed each), and moved naval armor/speed/Shipwright research to University. Careening and Dry Dock each add 1 pierce armor. Shipwright applies a 20% wood discount and 1.5 production-rate multiplier. Fishing base rates still need independent verification.
- Cannon Galleons require Chemistry without the obsolete unlock research. Byzantines cannot produce them in this snapshot; their Dromon replacement is not yet implemented. Britons/Franks still lack Elite Cannon Galleon, and Franks lack Shipwright.
- The Dock and University palettes and connected tree expose these rules. Shared research links both ship lines. The optional artwork packs include the two added ships and their technology icons. AI naval production and research use the same costs and prerequisites.
- Save schema 6 retains existing advanced units and paid queues. Queue refunds use the recorded paid price, even after a discount changes. Old queues migrate their former prices; completed legacy Fast Fire Ship research maps to the shared upgrades, and Heavy Demolition research retains its prerequisite. Existing v5 ships adopt the new stats while preserving damage. Obsolete Fast Fire Ship/Cannon Galleon research remains loadable but hidden from new research and Death Match initialization.

Current totals: 60 unit variants, 24 buildings, 101 active technology definitions plus two legacy definitions. Coverage includes a 20-passenger crossing with queued orders/save-load, actual upgraded fishing deposits, both shared upgrade lines, research location/prerequisites, cancellation refunds, malformed saved costs, old saves, and a standard-start AI invasion. Browser coverage exercises naval production, shared research, University research, saved queues and tree links.

Still missing: Hulk/War Hulk/Carrack multi-projectile attacks, Dromon volleys, Siphons/Incendiaries and marine gold sources. The later projectile checkpoint adds galley/cannon travel; fire streams remain immediate. Blast falloff/friendly-fire rules, exact contact ranges, base fishing work rates, trade payout and movement/landing behavior need reference validation. The partial combat implementation and roster do not establish DE naval parity. Land data, civilization coverage, multiplayer, original campaigns and visual fidelity remain part of the active goal.


### DE land rules and civilization checkpoint

`tests/fixtures/de-land-reference.json` records 46 ordinary land-unit base records, packed Trebuchet, 94 land research records, civilization availability, selected tree entries and help strings from the same DE commit and source blobs as the naval fixture above. Together the fixtures cover 60 ordinary units and the prices/times of all 106 active technologies; the King and original commander are outside this reference roster. A raw source field alone does not prove the complete in-game mechanic.

- Corrected infantry prices, movement, HP/attack/armor, ranged and siege statistics, research prices/times, and Throwing Axeman range/training. Battering Ram uses DE ID 1258. All three ram variants carry six infantry, and their melee/ram armor values differ. Packed Trebuchets use 2/8 armor and 0.8 speed; deployed Trebuchets use 1/150 armor and must pack before moving. The selection panel follows the actual packed state.
- Added Mounted and Heavy Mounted Crossbowmen for Britons/Franks, their upgrade, Cranequins, Ordonnance Companies and Chivalry. Added Arson and Gambesons. These have training, upgrade, range/counter, price, work-rate or armor effects, not only tree entries. Their actual sprites and portraits are curated from the existing pinned sources. The AI can train the new line and research its upgrades.
- Corrected supported civilization availability. Briton Ranges work 10% faster; Yeomen includes skirmisher range. Franks gain mounted HP from Feudal, faster foraging, free mill research and age-dependent castle discounts. Byzantines gain free Town Watch/Patrol and double monk healing. Sappers adds its ram bonus, accounting for ram armor. Conscription no longer accelerates Siege Workshops.
- Schema 7 preserves old land units and paid queue prices; v1–5 queues recover former land prices as well as naval prices. Obsolete queued Bearded Axe research refunds its payment; completed legacy research remains loadable without adding range to the improved base unit. Older cavalry archers are retained even where current production uses mounted crossbowmen. Construction records its paid price to preserve cancellation refunds across age changes; legacy Frankish foundations retain their former cost and repeated deletion cannot refund twice.
- Fixed movement to points near tile corners that were outside every tile center's arrival radius. The path reaches a walkable destination tile and then the actual point; blocked tiles and diagonal corner restrictions remain enforced.

Current totals: **62 unit variants, 24 buildings, 106 active technologies and three legacy definitions**. Node coverage checks base numbers, all three civilizations' implemented availability, real research/training and upgrading, counter effects, packed armor, movement, paid refunds and old-save migration. Browser coverage checks the new production/research path, technology-tree exclusions, saved queues and armor changes.

Remaining boundaries: this checkpoint follows the pinned secondary source, since identified as DE update 188329; exact original-game behavioral comparisons remain incomplete. Attack bonus classes are reduced to this engine's broader categories, and projectile travel/accuracy, blast falloff, trample, conversion and many age effects are approximate. Source tree layout links are not treated as proof of prerequisites. Scout-line sight advances by two per age as an explicit engine rule pending effect-data validation. Cost fractions use floor rounding; the original rounding needs confirmation. Production-rate changes apply when jobs are queued, not midway through existing jobs; Conscription's complete original building/research scope needs further validation. Building statistics, construction-cancellation progress/damage rules and existing legacy special-effect assumptions (such as Logistica's bonus) require separate audits. Camel source garrison-capacity fields do not enable unsupported camel passengers. Warwolf, Greek Fire, Varangian Guards, remaining civilizations, original campaigns and synchronized multiplayer remain unfinished. No functional or visual parity is claimed.


### DE buildings and age effects checkpoint

The 24 building definitions follow the primary DE snapshot for base HP, cost, melee/pierce armor and base sight. Construction times use its building records except the Town Center foundation correction below. Watch Towers cost 35 wood/125 stone, palisades cost 3 wood, Town Centers take 150 base work seconds, and Fish Traps have 250 HP, 1/1 armor and a 40-second build time. Bombard Tower cooldown is 6 seconds. This is not a claim that every building mechanic is validated.

The primary tech-tree data omits automatic age effects. A separately pinned [HSZemi/aoe2dat update 147949 extraction](https://github.com/HSZemi/aoe2dat/tree/c0cec9bacd7414a95d1b3ba465a53cb122158f8d) supplies those: compressed `data/full.json.xz`, Git blob `d0e9d3967c5c85b206f595396dd56c3183b017c3`. The compact fixture `tests/fixtures/de-building-reference.json` retains selected unit variants, target classes and effect commands, alongside the newer primary records and help. The full extraction is not vendored. **The age source is older than the primary roster reference:** its old Fish Trap, Dock and percentage-based Hoardings values are not substituted for newer facts. Age effects still need comparison against update 188329, the identified primary-source build.

Implemented and tested:

- Four-age HP/armor for Town Centers, houses, military/economic buildings and Docks. The automatic Siege Workshop switch to unit 150 and Imperial HP/armor bonuses are accounted for. Palisades gain HP in Feudal; stone walls and gates gain HP in Castle; Watch Towers receive their Castle Age HP bonus. Upgrades affect existing and future buildings, retaining damage and proportional foundation health.
- Fortified Wall upgrades gates to 4,000 base HP as well as walls to 3,000. Existing gate lock state survives research and save/load. Fortified Gate sprite 488 is included in the optional artwork pack.
- Masonry/Architecture target building classes 3 and 52, excluding farms, fish traps, walls and gates. Hoardings adds a flat 1,000 Castle HP from the newer help text. Outpost sight begins at six and grows by two each age; ranged defense sight receives arrow research. Town Center range remains six.
- Building attack, armor and range appear in the selection panel, including live updates when a selected enemy advances or researches. Schema 8 migrates building health while preserving damage where possible (living buildings retain at least one HP when the new maximum is lower), without reviving destroyed buildings, preserves paid construction and production queues, and recovers old tower/palisade refund prices. Farm/trap reseeding records a new payment and rebuilds from foundation health.

Remaining building gaps: newer Dock attack/garrison behavior, production-building garrison/hold rules, exact projectile/volley mechanics, source-accurate construction cancellation and damaged-foundation refunds, and original repair/reseed behavior. Base armor classes and building bonus armor are addressed in the combat checkpoint below. Hoardings is applied after percentage bonuses; original research-order interactions are unverified. Monastery garrisoning is still an engine convenience, not proven by the raw capacity field. The source `Repeatable` flag is not adopted as gameplay repeatability: many ordinary one-time technologies carry that flag. Original fractional/rounding behavior still requires validation. These limits, the limited civilization roster, campaigns, multiplayer and visual differences keep the parity goal open.


### DE defense effects and construction correction

The source history identifies the primary fixture commit as **update 188329**. Land, naval and building fixture metadata now record that target. Automatic age effects still come from update 147949; this difference remains explicit.

`tests/fixtures/de-defense-effects.json` combines raw building attack classes from the primary pin with selected commands from [`sk8erlucas/aoe2-replays` game-data.json](https://github.com/sk8erlucas/aoe2-replays/blob/88bcd1de957e319d152c08e5caa9065c77d9aa23/apps/web/public/sprites/game-data.json), blob `5d508a874bbb2feeb755dd66f8506fc1a10061d2`. This is the existing art-source commit. The export does not record its extraction build; matching base attack records and research prices/times corroborate the specific effects used, without establishing full-version equivalence.

- Watch Tower, Guard Tower, Keep and Bombard Tower gain their ship bonuses of 5, 7, 8 and 40. Arrow towers/Castles also apply their +2 spearman bonus; towers apply +1 against camels. These are separate from pierce attack and pierce armor.
- Heated Shot multiplies the tower ship bonus by 2.25 and adds 4 to the Castle ship bonus. It no longer multiplies total damage. Current integer conversion gives tower bonuses 11/15/18/90. Town Centers have no ship attack class and gain no bonus. The 14 implemented ship variants have zero ship-class armor; tests cover every variant, including Fishing Ships, Transport Ships and Trade Cogs, with a land-trader negative control. Exact original rounding and full armor-class behavior still need validation.
- Corrected the previous checkpoint's Town Center construction mistake: completed unit 109 has a `TrainTime` field of 100, but villagers construct foundation unit 621, whose time is 150. The older full-data extraction and replay export agree on 150. A real one-villager construction scenario checks midpoint and completion. Existing saved construction progress is preserved.
- Dock combat/garrison behavior remains unfinished. Its newer attack and capacity fields alone do not establish eligible occupants, firing conditions or volley rules. Official/wiki reference access was unavailable under the Cloud network policy; the requested narrow access change did not complete. This does not block the independent defense corrections above.

Simulation and browser checks exercise actual defense firing before/after research, University research through the UI, and persistence. These checks prove the implemented corrections, not complete defensive or visual parity.


### Production visibility and group-selection checkpoint

The HUD now keeps a global production queue above the battlefield while other units are selected. Each owned production building contributes its active job, progress and full queue count; clicking selects and centers the building. Population-blocked jobs and completed jobs waiting for an exit are identified. Enemy queues are excluded. Normal queue cancellation/refunds and save/reload retain their existing behavior.

Group selection shows every selected unit with its own portrait and live health bar. It no longer presents the first unit's HP as the group's status or hides all units after the first ten. The grid scrolls, remains usable in portrait layouts, follows upgrades and removes casualties. Clicking a portrait selects that individual.

Visual inspection exposed a minimap blank frame during responsive resizing. Preserving the fixed bitmap and forcing a next-frame refresh removes the gap. A regression test samples the real resize event before the next scheduled paint, rather than merely checking that the canvas element is visible.

These changes address concrete interface behavior gaps using the existing DE icon pack. Global queue grouping/order and all original input combinations still need reference comparison; the current representation is one active job per building. No original DE HUD frame set was verified during this curation pass: transparent mod panels were rejected as stock references, and a separate native-interface inventory keeps original pixels private. CSS frames, original menus/campaign art, fonts and sound remain gaps. No visual parity is claimed.

### DE attack and armor categories

`src/game/combat-classes.ts` projects every raw attack and armor category from the pinned update 188329 records for all 60 ordinary unit variants, 24 buildings, packed Trebuchet, Guard Tower, Keep and Fortified Wall. Regenerate it offline with `node scripts/update-combat-classes.mjs`. Zero and negative entries are retained: zero is an existing category, whereas an absent target category receives no bonus. Damage sums nonnegative differences for matching categories, with a one-damage minimum for the complete hit. Non-attacking entities have no attack entries. The King and original commander retain explicitly unvalidated scenario profiles.

The engine no longer reduces each target to one broad unit label. Archer and cavalry-archer counters can both apply; Spearmen also have infantry armor; Cataphract resistance applies specifically to cavalry-category damage. Scorpions retain their zero melee attack against negative ram armor. Packed Trebuchets lack the ram category that deployed Trebuchets have. Petards are not treated as armored siege simply because their gameplay role is siege. Walls, gates and Castles retain their distinct general-building armor and specific categories.

`tests/fixtures/de-combat-effects.json` adds the primary Fortified Wall record and scoped technology commands from the same pinned replay export used for defense effects. The export's extraction build remains unrecorded. Masonry/Architecture add 3 to general-building armor (class 11), without reducing infantry's standard-building bonus (class 21). Sappers adds 15 against buildings, another 15 against stone defenses (class 13), and 3 against rams. Arson and Cranequins modify classes 21 and 1 respectively. Siege Engineers multiplies general-building siege bonuses by 120%; Petard building/wall/Castle bonuses and demolition-ship building bonuses use 140%. It does not multiply physical attack. The older update 147949 extraction corroborates Logistica's +6 infantry-category attack; this is not validation of its full splash behavior.

Regression scenarios check hand-calculated counters, overlapping categories, zero/negative values, fortified defenses, actual villager wall attacks, research/upgrades, and save/load. Example: a villager inflicts 6 per hit against a stone wall, then 23 with Sappers; a Petard inflicts 609 against an unupgraded Castle and 1,401 against an unupgraded stone wall. These are primary-hit calculations without elevation or splash modifiers.

Still unvalidated: native game captures of the complete damage pipeline, integer multiplication/rounding details, ram cargo interaction with Siege Engineers, broader civilization-specific armor and research-order effects, exact projectile behavior, elevation, splash falloff and garrison volleys. Existing ram cargo adds 10 to the building category per infantry before Siege Engineers; its combination order is retained pending reference comparison. Older age-dependent physical building armor remains separate from the newer base-category data. Class-31 age variants are not revalidated; no currently implemented attacker has a positive attack in that category. Dock firing remains disabled pending its own rule audit. No complete combat or visual parity claim follows from this checkpoint.

### Ranged preparation, flight and accuracy

The ranged pipeline now separates preparation, release, travel and impact for 26 ordinary unit variants and four defensive-building types. Firing delays, accuracy percentages and unit minimum ranges follow the primary **DE 188329** records. `tests/fixtures/de-projectile-reference.json` separately pins projectile links/speeds/radii/arcs, dispersion, Ballistics effects and Thumb Ring effects from the older **DE 147949** full extraction; unit collision radii come from the previously pinned replay export with an unrecorded build. `node scripts/update-ranged-data.mjs` reproduces runtime metadata offline. Mounted/Heavy Mounted Crossbowmen postdate the full extraction and provisionally reuse cavalry-archer speed, dispersion and Ballistics eligibility; their current accuracy/delay/minimum range are independently sourced.

The hard-coded every-fourth-shot moving-target penalty is removed. Nominal accuracy determines whether a shot scatters, including against stationary targets. Thumb Ring raises archer/cavalry-archer/skirmisher accuracy to 100%; nominal reload multipliers are .85 for foot archers and .9 for mounted archers, with skirmisher reload unchanged. It does not improve Hand Cannoneers or ships. Ballistics predicts constant-velocity interception for eligible arrows/bolts and defensive projectiles. It neither makes inaccurate shots accurate nor redirects a projectile after launch. A moving target can dodge by turning or stopping. Trebuchets, cannon units and thrown axes retain their separately documented eligibility.

Damage occurs at the fixed destination after distance/speed travel time, using the attack categories captured on release and the target's armor at impact. Shots survive their source's death and do not gain later attack research; garrisoned targets are excluded. Direct and incidental hits use unit radii/building footprints. Ground attacks defer friendly damage and tree cutting until impact. Firing preparation can be cancelled before release, and its elapsed time is included in reload timing. Native unit attack animations now also display during preparation. The renderer draws arrows, bolts, axes, bullets, cannonballs and stones from the same persisted flight state; these small projectile glyphs remain independently drawn artwork.

Schema **9** saves retain preparation, active projectiles, attack snapshots and PRNG state. Versions 1–8 migrate with no incoming shots, since their damage had already been applied. Validation rejects malformed flight coordinates, timing, duplicate IDs, attack categories, visual types and random state. Loading in mid-preparation or mid-flight produces the same subsequent shots and damage sequence.

Limits at this checkpoint: the circular dispersion model is provisional, not the native random/scatter algorithm. Flight-path interception, Scorpion pierce-through, elevation, exact impact-height and native blast falloff were absent. The following checkpoint adds Scorpion piercing and revises the area damage multiplier. Garrison volley formulas remain approximate; fire streams and hunting arrows still use the earlier immediate pipeline. Mounted-crossbowman flight mapping, full current-build projectile parameters, native animation/release synchronization, fractional reload multipliers and research-order effects need further validation. No projectile, functional or visual parity is claimed.

### Scorpion piercing and siege area impacts

Scorpion and Heavy Scorpion bolts now test every segment of their flight against unit circles and building footprints. They can damage enemies before and behind the selected target, pass through allies without injury, and exclude garrisoned units. A saved hit list prevents repeat damage while a bolt overlaps a target across ticks or after reloading. Unit and rounded building-edge collision checks sweep the whole segment, avoiding gaps between simulation samples. The selected target receives full class-based damage; incidental targets receive half, subject to the existing one-HP minimum. Attacks and owner attribution remain captured at release.

The primary **DE 188329** help strings explicitly describe both units' pass-through attack. Speed and projectile radius still come from **DE 147949**. The full/half-target rule is supported by pinned [openage mechanics notes](https://github.com/SFTtech/openage/blob/1d5fa9e5d47a95a4d114f992b4aa80b0c733b413/doc/reverse_engineering/game_mechanics/accuracy.md), dated 2017, and zero-radius incidental-damage documentation in the [Advanced Genie Editor](https://github.com/Tapsa/AGE/blob/cc28cba8df925dccb071163482528872871167e0/AGE_Frame/Units.cpp). The older mechanics notes are not current-DE equivalence evidence. Projectile mode flags alone are not interpreted as an authoritative collision algorithm.

Bolts currently travel at least to their aim point, extending shorter shots to the launcher's attack range (including Siege Engineers). **Extra travel beyond that range remains unverified and is not added.** This provisional cap is recorded in the fixture. Moving-unit collision uses positions at each simulation tick; continuous relative-motion collision, terrain/elevation interception and native shape/origin differences remain unvalidated.

Mangonel, Onager, Siege Onager and Bombard Cannon blasts no longer apply an arbitrary half-damage multiplier to nearby units on targeted shots. New shots use the extracted positive `BlastDamage` multiplier of 1; primary and nearby eligible targets receive their individual armor-class calculation. The blast radii match the primary 188329 records; the multiplier comes from 147949, interpreted using the pinned editor documentation. Ground and targeted attacks now agree, including friendly damage. This is not validation of the native complete blast algorithm: falloff/edge rules, multi-projectile stone clusters, tree behavior and Trebuchet ground targeting still need comparison. Contact splash (rams, demolition units, Logistica) is unchanged.

Schema **10** persists piercing hit histories and validates their IDs, uniqueness and bounds. Schemas 1–8 still acquire no incoming shots. Already released schema-9 projectiles retain their original endpoint behavior and saved splash multiplier, preventing retroactive hits or changing damage already promised by the old save. Subsequent shots use the new rules. Current visual assets and UI frames are unchanged; exact UI/artwork and broader functional parity remain open.

Validation: 109 local simulation/asset checks and 34 Chromium cases pass, including both Scorpion variants, targets before/behind the primary, friend/off-path/garrison exclusions, rounded building edges, saved hit history, source death/upgrades, all four area siege variants and schema-9 impact migration. The browser commands a Scorpion and saves after its first contact, then verifies later damage without repeating the earlier hit. TypeScript and the production build pass; desktop and portrait production views render without application errors, failed assets, overflow or the development API.
