# Development progress

## Milestone 1 — Foundation

- Established a TypeScript/Vite application with a static-site build.
- Defined an original browser RTS rather than claiming proprietary binary or content parity.
- Planned a deterministic simulation, procedural isometric renderer, and accessible HTML game interface.

## Planned playable scope

- One seeded river-valley skirmish map; single-player opponent with three difficulties.
- Villager economy, four resources, construction, housing, production queues, age upgrades.
- Infantry, archers, scouts, cavalry, siege; combat and victory/defeat.
- Selection, contextual commands, minimap, fog of war, keyboard shortcuts, save/load.
- Automated simulation and real-browser checks, production build, documented controls.

## Milestone 2 — Simulation

- Added a seeded river map with three crossings and a deterministic fixed-step simulation.
- Implemented A* navigation with diagonal collision checks, fog of war, unit separation, resource hauling, and construction.
- Added six unit types, twelve building types, production queues, housing, three ages, and three technologies.
- Added resource-driven enemy production, difficulty-dependent raids, and victory/defeat.
- Added validated save serialization and nine passing simulation tests; TypeScript checks pass.

## Milestone 3 — Playable browser interface

- Added a procedural isometric world: timber buildings, stone defenses, animated windmills and crops, forests, resource deposits, cavalry, infantry, and siege.
- Added an original medieval interface, scenario briefing, contextual command cards, production queues, minimap, objectives, and result screens.
- Connected click/drag selection, contextual orders, construction previews, camera controls, control groups, hotkeys, synthesized cues, and touch controls.
- Added manual saves, autosaves, reload, difficulty selection, pause/speed controls, and an in-game field guide.
- Added browser integration tests and fixed resource targeting by checking visible sprite pixels in render order.
- Captured the actual game and briefing in `docs/screenshots/`.

## Milestone 4 — Verification and delivery

- All 11 simulation tests pass, including an actual combined-arms assault across the river that wins through combat and takes defensive losses.
- All 6 Chromium integration tests pass: training/pause, canvas gathering orders, construction/age unlocks, camera/control groups/save/load/help, victory/restart, and a 390-pixel viewport.
- Type checking and the optimized production build pass. The production JavaScript is approximately 96 KB (33 KB gzip); no external game assets are required.
- Added a GitHub Actions workflow for simulation, production-build, and browser checks.
- Documented local setup, controls, static hosting, save behavior, architecture, provenance, and known limitations.

## Milestone 5 — Functional parity workstream

The user clarified that functional parity is the required outcome. The original prototype was insufficient; its scope is no longer the completion criterion. The goal remains active under [PARITY.md](PARITY.md).

- Replaced the accelerated opening with three villagers, one scout, standard resources, slower gathering/training, finite farms, livestock/hunting, and four ages with building prerequisites.
- Added 42 unit variants, 20 buildings, and 82 technology definitions; chained upgrades modify existing units and future production. Added melee/pierce armor, counter bonuses, minimum range, siege splash, and trebuchet deployment.
- Added queued orders, stances, destination formations, patrol/guard/follow, repair, garrison/ungarrison, wall dragging, gates, markets, monks, conversions, relic income, Wonder/relic victory and resignation.
- Added Britons, Franks and Byzantines with initial bonuses and restrictions; seeded Arabia, Black Forest and Rivers layouts; configurable start, population and victory conditions.
- Added production/research tabs, a civilization technology tree, scrollable command palettes, expanded art, dynamic minimap dimensions, and version 1 save migration.
- Fixed workers stalling at interaction-range boundaries and AI construction blocking production access lanes.
- Expanded verification to 26 simulation scenarios and 9 Chromium interaction cases, including actual siege victory, four-age progression, standard-start AI, saves, market/garrison UI, wall dragging, queued commands, and portrait layout.
- Longer controlled AI matches reached Imperial Age without free resources. This is development validation, not proof of competitive AI or original-game equivalence.
- Corrected production so several units can be queued before houses finish; production pauses once the actual population reaches capacity. Cached terrain and animation phases after a 400-unit scene exposed a rendering bottleneck, and added a reproducible advisory benchmark.

Naval play, remaining civilizations, multiplayer, scenarios/campaigns, exact rules verification and visual fidelity remain outstanding. The goal has not been marked complete.


## Milestone 6 — Common naval systems and trade

- Added thirteen units, two buildings and ten technologies, bringing totals to 55 / 22 / 92. Added a pinned secondary numeric reference fixture for the common classic ship roster.
- Added separate water navigation, shoreline Docks, constrained launches, fishing/drop-off, finite traps/reseeding, ship counters, naval research, ship repair, trade carts/cogs and round-trip gold.
- Added transport boarding/capacity/unloading, queued passenger commands, sinking casualties, conversion ownership and schema 3 persistence with migrations from schemas 1 and 2.
- Added seeded Islands and Coastal layouts, fish shoals, naval sprites/portraits, ship commands, dock research, trade status and builder-specific palettes/hotkeys.
- Added a naval AI economy and island transport raids; reserved wood for infrastructure after sustained play exposed starvation caused by cheap-unit spending.
- Verification now covers 38 simulation scenarios and 11 Chromium interaction cases. New coverage includes ship reference data, map separation, docking, fishing, traps, transports, trade, ship repair/conversion, naval counters and both controlled/standard-start AI crossings. Browser cases exercise island fishing, persistence, boarding and landing. Type checking and the production build pass.

Full functional parity remains active work. Remaining civilizations, unique naval units, defensive/command gaps, multiplayer, diplomacy, scenarios/campaigns and exact reference behavior are not complete.

## Defense and siege checkpoint

Added 1 unit, 2 buildings and 6 technologies (56 / 24 / 98 totals). Implemented ram infantry cargo, siege ground attacks, trebuchet commands, defensive focus fire, fortification upgrades and schema 4 persistence. New tests cover numeric secondary-reference facts and actual combat/construction/cargo interactions, plus Chromium boarding/unloading and siege controls. User has now selected Definitive Edition; classic/HD evidence is retained with its limitations.


## Definitive Edition assets, modes and original campaign checkpoint

- Curated a pinned public DE export source without requiring a user-provided archive. Imported 12,641 frames across 220 atlas pages; mapped all 56 ordinary units and the 24 building types (farm terrain included) for the three implemented civilizations. The King and original campaign commander retain fallback art.
- Added a reproducible importer and SHA-256 lock for 441 source files (31,029,715 bytes). A second import verified all cached files without downloads and reproduced the manifest hash. Raw Microsoft artwork remains outside Git; provenance, source rights limitations and exact fidelity boundaries are recorded in ASSETS.md.
- Replaced battlefield graphics with anchored DE buildings, age/architecture variants, team masks, directional walk/attack/work sprites, hull/sail layers, resources and textured terrain when the pack is installed. Menu scenery and portraits also use the imported sprites. Missing-page/no-pack fallback remains playable.
- Added Random Map, Death Match and Regicide selection; a main menu; three original Loire missions with scripted objectives/ambushes/reinforcements, survival conditions and persistent progression; and a connected civilization technology tree. These missions are not the DE campaigns. Multiplayer remains in development.
- Added King/commander entities, Castle cavalry garrisoning, campaign objective markers, save schema 5, legacy migrations and validation of mission references. Totals: 58 units including two scenario-only entities, 24 buildings, 98 technologies.
- Local validation: 54 simulation/asset checks pass; all 17 Chromium cases pass after updating two stale test expectations for the new menu and civilization selection. Includes a real escort victory through combat and movement, campaign unlock/save/load, Regicide outcomes, DE masks/selection, asset integrity and fallback behavior. Production build passes. Screenshots of the imported battlefield were inspected. The advisory 400-unit benchmark measured 45 ms median / 70 ms p95 frame time and about 30 MiB decoded asset cache on this Cloud host; large-battle performance still falls short of a 60 FPS target.

Exact DE graphics remain incomplete: the public source is resized, and native-resolution files, original UI icons/menu art, King/commander sprites and several animation categories are absent. Full functional parity, the full DE content roster, original campaigns and multiplayer remain active work.

## Compact DE interface checkpoint

Replaced the oversized green battlefield HUD with a slim resource strip, icon command grid at bottom left, parchment selection panel, compact objectives/player list, and a persistent right-hand minimap. Portrait layouts retain both the command grid and minimap and put selection details below. Hover/focus tooltips expose costs, hotkeys and requirements; locked commands, scrolling, production queues and cancellation remain functional. Queue images persist between progress updates. Stance/formation glyphs now distinguish their different commands. Unexplored terrain is black, and the former green screen tint is removed.

Curated a separate pinned DE UI pack from Siege Engineers’ technology tree: 190 mappings to 160 unique images plus three reference manifests (874,114 bytes). Unit/building/research portraits, resource icons and age emblems now use this pack. Source picture indices are mapped explicitly rather than confused with entity IDs. Optional artwork remains outside Git, with hashes, source notes and per-image fallbacks. The original King/commander portraits, native HUD frames, original command icons, fonts and menus remain incomplete; this is not pixel-identical DE.

The production build was inspected at desktop and at the user's 516-pixel portrait width. This caught and fixed a minimap overflow and CSS-relative texture URL issue; minimap input now accounts for letterboxing and canvas borders. Local simulation/asset validation: 56 checks pass. The updated README screenshot intentionally uses only the original fallback artwork.

Final local checks: all 20 Chromium interaction cases pass, including the new HUD/asset-fallback cases; TypeScript and the production build pass. Production reports no application exceptions or failed asset requests at the checked viewports. CI intentionally uses fallback artwork and skips the three installed-pack-only checks (two Node checks and one browser case).

## Pinned DE naval rules checkpoint

Replaced the implemented ships’ old HD/classic numeric definitions with the pinned DE snapshot. Added Fire Galleys and Demolition Rafts, shared Warships/Heavy Warships upgrades, separate demolition research, Fishing Lines/Gillnets, and Clinker Construction/Carvel Hull. Corrected naval armor, speed, training, costs, ranged-ship/ram bonus classes, the 20-passenger transport, University research locations, Shipwright production, and Chemistry/Cannon Galleon availability. Totals: 60 units, 24 buildings and 101 active technology definitions, plus two legacy save definitions.

Shared research upgrades existing and queued units without discarding orders, cargo, damage or IDs. Schema 6 preserves older saves and paid queues; cancellations now refund the recorded price after later discounts. Old completed Fire/Demolition research retains its progression. Obsolete separate Fast Fire Ship and Cannon Galleon research is hidden from new research and Death Match. The AI uses the new naval production/research rules and still funds an island invasion from a standard opening.

Added a pinned DE numeric/help/tree/availability fixture with source blob hashes. Extended the optional sprite pack to 58 ordinary units (12,673 frames, 222 pages, 445 files, 31,142,443 source bytes) and the UI pack to 197 mappings (171 files, 895,251 bytes). All source selections remain pinned and hashed; Microsoft artwork stays outside Git.

Validation: 62 Node simulation/asset checks and all 21 Chromium interaction cases passed. The final tree adjustment, which displays both ship branches and their prerequisites, passed all three affected browser cases. TypeScript and the final production build pass. A production naval fixture was visually inspected at 1440×900 and 516×991; imported ships, Dock research, queue icons and the full Dock tree render with no application errors, failed HTTP assets or horizontal overflow. The production build does not expose the development inspection API.

Remaining naval gaps include the Hulk line, Dromon volleys, Siphons/Incendiaries, marine gold resources and exact projectile/blast/work-rate behavior. These are recorded in PARITY.md; the goal remains active and no functional or pixel parity is claimed.

### Menu-close input correction

The first GitHub run of the naval checkpoint exposed an intermittent camera-input failure. A deterministic browser regression reproduced it: `dialog.close()` queues a later `close` event, whose handler cleared a movement key pressed after the menu had already disappeared. The close handler now preserves fresh battlefield input and ignores an older close event if another dialog is open. Opening/canceling a dialog still clears held keys synchronously. The new regression fails before this correction and passes afterward; the original camera/control-group/save test passes as well.


## Pinned DE land rules checkpoint

Revalidated 46 ordinary land-unit base records and 94 land research prices/times against the same DE snapshot as the naval checkpoint. Corrected infantry, ranged, cavalry and siege values, six-passenger ram capacity and armor, Throwing Axeman range, and packed/deployed Trebuchet armor/movement. Added Mounted/Heavy Mounted Crossbowmen, their upgrade, Arson, Gambesons, Cranequins, Ordonnance Companies and Chivalry. The current build has 62 unit variants, 24 buildings and 106 active technologies plus three legacy save definitions.

Availability for the implemented land/technology roster matches the three pinned civilization trees. Updated Briton Range work and Yeomen, Frankish mounted HP/foraging/castle discounts, free Byzantine sight research and healing, Sappers' ram bonus and Conscription's Siege Workshop exclusion. AI production includes the new mounted line. The source fixture records raw data, help text and tree entries; unspecified original effects are tracked separately in PARITY.md.

Schema 7 preserves old land units, health damage and paid queues; refunds obsolete queued Bearded Axe research; and recovers former land prices for older queues. Construction records its payment so age-based castle discounts do not reprice foundation refunds; repeated deletion before cleanup cannot refund twice. Legacy Frankish foundations retain their former 487-stone basis. A regression also exposed and fixed movement to points near tile corners without weakening blocked-tile or diagonal-corner rules.

Optional artwork covers all 60 ordinary roster variants: 12,913 frames, 228 pages, 457 source files and 31,401,599 source bytes. The UI pack has 205 mappings, 176 files and 906,551 bytes. New mounted crossbowmen have their own source sprites/portraits; Battering Ram is mapped to DE ID 1258. Microsoft artwork and inspection screenshots remain outside Git.

Validation: all 72 Node simulation/asset checks pass. All 24 Chromium cases passed; the final construction-payment change then passed both affected construction and save/reload browser cases. TypeScript and production build pass. The production mounted-unit/Archery Range fixture and tree were visually inspected at 1440×900 and 516×991, with no application exceptions, failed asset requests, horizontal overflow or development API exposure. Existing standard-start land and island AI scenarios still pass. CI uses fallback artwork and omits the three installed-pack-only checks.

This checkpoint does not complete DE parity. Building data, full armor-class/projectile/age effects, wider content and civilization coverage, original campaigns, multiplayer and exact visuals remain active work.


## Pinned DE building and age-effects checkpoint

Revalidated base HP, costs, construction times, melee/pierce armor and sight for all 24 building definitions against the existing DE tech-tree pin. Added a separately pinned update 147949 extraction for age variants and automatic effects, with its compressed source blob verified as `d0e9d3967c5c85b206f595396dd56c3183b017c3`. The compact fixture retains 63 selected age/unit records and nine relevant technology/effect records. The newer reference remains the source for Fish Traps, Docks and flat +1,000 HP Hoardings; cross-version limits are explicit in PARITY.md.

Buildings now gain the appropriate age HP/armor; this includes the automatic Siege Workshop variant, palisade/stone-wall/gate and Watch Tower age effects. Fortified Wall research upgrades gates and their artwork, retaining damage and lock state. Masonry/Architecture exclude farms, traps and walls/gates. Updated construction times, palisade/Watch Tower costs, Bombard Tower cooldown, Outpost sight and ranged-defense sight upgrades. The Town Center time in this checkpoint incorrectly used the completed-unit record; the correction below restores foundation timing. Building attack, armor and range appear in the selection panel, which also refreshes after a selected enemy advances or researches.

Schema 8 keeps existing damage where possible, preserves proportional foundation health, leaves at least one HP on living legacy buildings when the new maximum falls, and never revives destroyed buildings. Recorded payments and production queues are retained, while older tower/palisade foundations recover their former cost. Farm and trap reseeding records a new payment and starts at foundation health. Removed unused zero-cost resource entries from building definitions.

The optional artwork pack now references 12,917 frames across the same 228 pages and 457 source files (31,401,599 source bytes). Four additional frames provide Fortified Gate 488. Production desktop and portrait views at 1440×900 and 516×991 were inspected: the upgraded gate, its damaged HP, lock command, building stats and persistent minimap render without application errors, failed asset requests or horizontal overflow. The production build does not expose the test API.

Validation: 78 local Node checks and all 26 Chromium cases pass; the first full browser run was interrupted by a development reload during cost cleanup, and the subsequent stable run passed all cases. TypeScript and production build pass. Final cost normalization is covered again by the numeric/reference and construction/refund checks and the affected browser interactions. CI omits two installed-pack Node checks and one installed-pack browser case.

This checkpoint leaves Dock combat/garrison rules, detailed projectile/armor classes, original construction/repair/cancellation and research-order behavior, full civilizations/campaigns, synchronized multiplayer and exact visual fidelity unfinished. The goal remains active; PR #1 remains unmerged.


## DE defense bonuses and foundation timing checkpoint

Identified the primary Siege Engineers reference as **DE update 188329** from its source commit message and recorded that target in the land, naval and building fixtures. Verified the downloaded primary data and supplementary replay export against their recorded Git blob hashes. The supplementary export does not identify its exact extraction build; its scoped effect evidence and the older update 147949 age data remain explicitly distinguished from the primary pin.

Defensive buildings now use the source ship, spearman and camel attack bonuses separately from base pierce attack. Heated Shot multiplies tower ship bonuses by 2.25 and adds 4 to Castle ship bonuses, instead of multiplying total damage. Town Centers receive no ship bonus. Coverage includes all 14 implemented ship variants, land controls, blacksmith research, tower upgrades, Bombard Towers, actual coastal firing and save/load.

Corrected the preceding checkpoint's Town Center construction error. Completed unit 109's 100-second train-time field is not the villager construction time: foundation 621 takes 150 seconds, corroborated by both the full older extraction and the replay export. A real construction scenario verifies 75-second midpoint and 150-second completion. Existing saved construction progress is preserved, and the save schema remains 8.

Validation: **82 local Node checks and all 27 Chromium cases pass**. TypeScript and the production build pass. The new browser scenario researches Heated Shot through the University UI, verifies changed damage and repeats firing after save/reload. The existing campaign, naval, land, responsive HUD, installed-art and missing-art checks also pass. The production preview serves the updated build; CI continues to skip the three installed-pack-only checks.

Dock combat and garrisoning still require evidence for occupant eligibility, firing conditions and volleys. Official/wiki access remains unavailable under the current Cloud network policy; a narrow access-change confirmation did not complete. Independent corrections above were completed and validated. Full armor-class behavior, original rounding/projectiles, wider content, multiplayer and exact graphics remain open. The parity goal stays active; PR #1 remains unmerged.


## Global production queue and group-selection checkpoint

Added a persistent production queue above the battlefield. Each owned building shows its active unit/research icon, progress and queued count while other units are selected. Clicking selects and centers the producing building, where existing cancellation and paid-price refunds remain available. Population and blocked-exit indicators explain stalled jobs; enemy queues are excluded. Queues reconstruct after save/load, without new saved fields.

Replaced the first-unit summary and ten-portrait cutoff in group selection with a complete, scrollable portrait grid. Each unit has a live health bar and individual selection button. Damage, upgrades and casualties update the grid; portrait layouts retain it beside the group heading. The existing original DE icon catalog supplies the images, with local fallbacks when unavailable.

Desktop/portrait inspection exposed a blank minimap immediately after resizing. The renderer had been assigning the same canvas dimensions again, clearing its pixels until the five-frame redraw. It now preserves the bitmap and refreshes the viewport outline on the next frame. A real ResizeObserver pixel regression failed before this fix and passes afterward.

Validation: **82 Node checks and all 31 Chromium cases pass**; TypeScript and the production build pass. Browser coverage includes global-queue navigation, retained focus during progress updates, refunds, saved jobs, population-block recovery, portrait scrolling, group damage/upgrades/casualties and minimap pixels during resizing. Final production captures at 1440×900 and 390×844 show 24 selectable portraits and three production queues, without application errors, failed asset requests, horizontal overflow or development API exposure. CI omits the three installed-pack-only checks.

Asset curation found modified transparent HUD panels and a separate native-interface inventory whose original pixels are private. Neither was admitted as a stock DE frame source. The optional packs and their receipts are unchanged. Global-queue grouping and all original input combinations still need DE reference comparison; native frame textures, menus, fonts and wider functional coverage remain unfinished. The parity goal stays active; PR #1 remains unmerged.

## DE combat-category checkpoint

Replaced broad target-label bonus arithmetic with the pinned update 188329 attack and armor categories for all 60 ordinary units and 24 buildings. The offline generator retains zero and negative values, packed Trebuchet armor, and tower/fortified-wall variants. Removed the superseded flat counter fields from unit definitions. Scenario King/commander profiles remain explicitly unvalidated.

Corrected overlapping archer/cavalry-archer and infantry/spearman counters, ram armor, Cataphract resistance, Petard Castle/wall bonuses, and general-building versus standard-building armor. Masonry and Architecture now modify the general-building category; Sappers also changes the stone-defense category. Siege Engineers scales the specified bonus categories instead of total damage and includes the 40% Petard/demolition-ship effects. Arson, Cranequins and Logistica retain their specific targets. Hand Cannoneers now inflict the deployed Trebuchet's 2 ram-category damage while packed Trebuchets retain their distinct armor profile. No new save fields are needed.

The new effect fixture matches the pinned source downloads byte-for-byte at the record level; downloaded primary/replay files were checked against their Git blob hashes. Its supplementary replay export does not record an extraction build. Logistica's +6 infantry attack remains corroborated by the older update 147949 source, without claiming that its full effect is implemented.

Validation: **93 local Node checks and all 31 Chromium cases pass**; TypeScript and the production build pass. Eleven new checks cover source categories/effects, hand-calculated counter examples, zero/negative entries, specialized defenses, research/upgrades and saved combat. An actual villager attacks a wall for 6 damage, then 23 with Sappers, and keeps the corrected damage after reloading. Existing campaign victories, naval/land behavior, defense firing, responsive HUD, optional artwork and missing-art browser cases also pass. The production server serves the new built bundle. CI continues to omit the three installed-pack-only checks.

Remaining combat gaps include native projectile/accuracy/elevation behavior, splash, garrison volleys, exact rounding and ram-cargo/research interaction order. Age-dependent physical building armor still uses the older pinned extraction; class-31 age variants have not been revalidated. The broader content, multiplayer and exact UI/artwork goals remain open. The parity goal stays active; PR #1 remains unmerged.

## Ranged preparation, projectile flight and accuracy checkpoint

Replaced immediate ranged damage and the every-fourth-shot movement penalty with preparation, release, flight and impact. Twenty-six ordinary unit variants and four defensive-building types now launch persistent projectiles; their damage is applied only on arrival. Cancelled preparations produce no shot, while released shots survive their source's death and retain the attack/owner captured at release. Ground-attack damage and tree cutting also wait for impact. The renderer draws flight from simulation state and shows the unit attack animation during preparation.

Current DE 188329 records supply accuracy, firing delay and minimum range. Projectile links/speeds/radii/arcs, dispersion and relevant effect commands come from the separately pinned DE 147949 extraction. Unit collision radii come from the existing pinned replay export with an unrecorded build. All three source blobs and the new projected records were checked. The offline ranged-data generator is reproducible. Mounted crossbowmen use explicitly provisional cavalry-archer flight parameters because their units postdate the full extraction; their current accuracy and delay are independently sourced.

Thumb Ring now raises the applicable classes' base accuracy to 100%, with nominal reload multipliers of .85 for foot archers and .9 for mounted archers; skirmisher reload is unchanged. Ballistics predicts constant-velocity interception for eligible projectiles instead of granting guaranteed hits. A steady moving target is hit in the regression scenario, while a target that turns after release dodges the same shot. Inaccurate shots also scatter against stationary targets. Scatter uses a saved deterministic PRNG; it is not claimed to reproduce the native random algorithm.

Schema 9 preserves preparation, incoming projectiles, attack snapshots and random state. Versions 1–8 migrate with no incoming shots because the old engine had already applied their damage. New validation rejects malformed flight state and duplicate identities. Mid-preparation and mid-flight round trips reproduce subsequent projectiles and damage. Existing paid queues, research, building migration, cargo and campaign progression remain covered.

Validation: **103 local Node checks and all 33 Chromium cases pass**; TypeScript and the production build pass. The first full browser run passed 32 cases and exposed one stale assertion expecting schema 8; after updating it to 9, the affected dock/save/tree case passed separately. Ten new Node checks exercise source metadata, timing/cancellation/reload, accuracy and Ballistics, source death, research snapshots, saved randomness, ground impacts, garrison safety and corrupted saves. Two new browser cases issue actual battlefield commands, save an in-flight arrow, and research Ballistics through the University UI. Production views at 1440×900 and 390×844 were inspected with arrows/bolts/stone/cannon flight, without application errors, failed assets, horizontal overflow or debug API exposure. The existing optional artwork receipts are unchanged.

Remaining limits include native scatter distribution, flight-path interception, Scorpion pierce-through, elevation, precise blast/garrison formulas, fire streams, hunting-arrow timing and animation/release synchronization. The browser advances simulation in 50 ms steps; exact native timing has not been established. The older flight source and provisional new-unit mappings remain clear boundaries. Wider civilizations, original campaigns, synchronized multiplayer and exact UI/artwork remain unfinished. The parity goal stays active; PR #1 remains unmerged.

## Scorpion piercing and siege impact checkpoint

Scorpion and Heavy Scorpion bolts now sweep their path against unit circles and rounded building footprints, damaging enemies before and behind their selected target. The primary target takes full class-based damage and incidental enemies take half. Allies and garrisoned units are excluded. A per-shot hit history prevents repeat contact damage across simulation ticks and save/load. Released shots retain their attack and owner after source death or later research.

The primary DE 188329 help strings confirm pass-through attacks. Existing speed/radius records remain from DE 147949. The full/half rule uses separately pinned older openage mechanics notes and Advanced Genie Editor documentation; those notes are not current-DE equivalence evidence. The current travel cap extends shorter shots to attack range and never shortens the aim distance. Native extra reach beyond attack range has not been verified or added. Continuous moving-target collision, terrain/elevation interception and original launch geometry remain gaps.

Mangonel, Onager, Siege Onager and Bombard Cannon impacts use the extracted positive blast multiplier of 1. Targeted attacks no longer halve nearby damage while ground attacks apply full damage. Every affected target still uses its own attack/armor categories, including friendly splash. Radii match DE 188329; the multiplier is sourced from 147949 with its interpretation pinned to the editor documentation. Full native blast behavior, secondary stone clusters, edge/falloff rules and contact splash still need comparison.

Schema 10 preserves and validates piercing hit histories. Older saves keep entities, paid queues and other existing migration behavior. Incoming schema-9 projectiles retain their prior endpoint behavior and stored splash multiplier; new shots follow the revised rules. This avoids retroactive pass-through hits in old saves.

Validation: **109 local Node checks and all 34 Chromium cases pass**; TypeScript and the production build pass. Six new Node cases cover swept collision boundaries, both bolt variants and multiple targets, saved hit history with death/research, building footprints/garrison safety, four siege area attacks, and prior-version impact behavior. The existing projectile source/corruption checks now cover the new metadata and hit lists. A new real-browser attack/save/continue case verifies primary and incidental damage after the first contact. Its initial run exposed automation advancing real frames between Continue and Pause; the test now pauses in the load click event, and the complete browser suite passes. Production views at 1440×900 and 390×844 were inspected with revised bolt flight, without application errors, failed assets, horizontal overflow or development API exposure. The optional artwork pack and receipts are unchanged.

The exact UI/artwork, remaining combat rules, wider civilization roster, original campaigns and synchronized multiplayer goals remain open. The parity goal stays active; PR #1 remains unmerged.

## Defensive volleys and garrison healing checkpoint

Replaced the headcount-based damage multiplier with contribution-based projectile counts. Empty Castles fire five arrows; Town Centers require contributing villagers/ranged troops, and melee or monk occupants alone do not enable firing. Eligible ranged units contribute current pierce attack/reload DPS; villagers contribute a fixed 2.5 DPS. Contributions are summed before flooring against the building's own DPS and adding/capping its base volley. Research and tower upgrades can change the count. Bombard Towers retain the older gunpowder threshold rule, which five ordinary Hand Cannoneers cannot reach for an extra cannonball.

The source fixture separates current DE 188329 reload/minimum-range/help records, DE 147949 healing/spawning records, and the 2018 openage mechanics formula/count table. Current-DE garrison rounding and caps are not claimed validated. Projectile count fields from the raw extraction are retained without pretending that raw maxima directly establish the practical cap. Runtime data regenerates offline from the fixture.

Every new arrow is a separately saved projectile. The selection panel displays the same live count used by firing, and updates with occupants, upgrades and loading. Existing incoming aggregate shots retain their saved multiplier; schema 10 remains compatible. Shot snapshots survive later ungarrisoning and destruction. A small tolerance prevents floating-point residue from delaying the nominal two-second reload. Launch positions spread deterministically within the extracted spawning area; native distribution/height, spacing, target splitting and secondary-arrow damage categories remain unverified. Current arrows inherit the parent building's attack snapshot.

Garrison admission and firepower checks now share eligibility rules. Healing uses the host building's older extracted rate: 0.1 HP/s in Town Centers/towers, 0.2 in Castles and 1.5 in Monasteries, with Herbal Medicine multiplying by six. Healing remains capped at maximum HP. Existing Monastery admission is not newly validated by these healing fields.

Validation: **118 local Node checks and all 35 Chromium cases pass**; TypeScript and the production build pass. Nine added Node checks cover source metadata, exclusions, summed/floored contributions, research/caps, admission, separate Castle arrows/reload, saved and legacy incoming shots, source loss, healing and Murder Holes. The browser enters the Orders tab, commands two villagers and a monk to garrison, verifies a two-arrow volley and save/continue damage, then ungarrisons and checks the live counter at portrait size. It also checks the empty Castle's five-shot counter. Production captures at 1440×900 and 390×844 were inspected with seven separately simulated shots (two Town Center, five Castle), without application errors, failed assets, horizontal overflow or development API exposure. Optional asset receipts are unchanged.

Wider building/civilization exceptions, current-DE formula validation, native secondary projectiles, exact UI/artwork, original campaigns and synchronized multiplayer remain open. The parity goal stays active; PR #1 remains unmerged.

## Fog of war and remembered buildings checkpoint

Scouting leaves a saved enemy-building appearance on the battlefield and minimap. Construction progress, architecture/age, upgrades, wall connections and gate state remain as last observed while hidden. Hidden research, damage, demolition or replacement cannot refresh the silhouette; revisiting the site updates or removes it. Fog silhouettes contain no live health, queue, occupant or rally state and are not selectable. Enemy selections are cleared on loss of sight; even visible enemy selections no longer disclose production, orders, rally paths or calculated garrison volleys.

Human automatic targeting and defensive focus fire require current sight. Explicit attack/conversion orders save the last observed position and advance there after losing a target, without tracking hidden movement or learning hidden death. Projectiles and effects are rendered only at currently visible positions, and piercing-hit effects correctly use their impact coordinates. Schema 11 validates memories and pursuit points; older saves start without invented building history and learn only from current sight.

Validation: **127 local simulation/asset checks and all 37 Chromium cases pass**; TypeScript and the production build pass. Nine new Node checks exercise memory lifecycle, hidden changes, migration/corruption, pursuit and targeting. Two browser cases compare battlefield/minimap pixels across hidden changes, use actual selection, save/continue and portrait controls, and verify visible/hidden combat effects. The river battle explicitly advances toward the second stronghold rather than acquiring it outside sight; its combat-victory assertions remain. Three older browser save assertions were updated to schema 11 and passed on rerun. Production views at 1440×900 and 390×844 were inspected with a remembered demolished Castle and an unrefreshed Guard Tower after a hidden Keep upgrade, without application errors, failed assets, overflow or development API exposure. Asset receipts are unchanged.

This does not establish exact DE fog parity. Center-tile visibility, the existing 0.35-second sight refresh, native memory/selection/pursuit behavior, building-footprint sight, temporary vision from attacks, resource/animal visibility, team vision and AI scouting remain open. The pinned reference target remains DE update 188329; no native replay comparison validates this checkpoint's precise fog rules. Native HUD frames, fonts, menus, campaign art and original audio remain separate visual gaps.

## Opponent scouting and raid arrival checkpoint

The opponent now maintains independent exploration and building observations instead of receiving every resource location and the human Town Center directly. A designated scout explores frontiers; replacement scouts, idle armies and ships can continue discovery. Combat acquisition, defensive focus and attack/conversion pursuit use each acting owner's sight. Resource gathering and camp placement require explored deposits, construction requires explored footprints, and hidden advancing armies no longer announce themselves globally.

Transports can send scouting troops to an observed remote shore before the inland base is known. Passenger orders retain the landing mission; landed groups explore locally. The standard-opening island regression still gathers, ages up, produces ships and invades without granted resources or seeded enemy observations. The short transport test explicitly starts after scouting the enemy base. Farm spending also reserves wood for missing infrastructure so loss of omniscient food knowledge does not stall production.

Production validation exposed a separate raid bug: attack-move targeted the occupied building center, which could increment the raid counter without moving the army. Raids now choose reachable ground at the remembered footprint's edge. The standard economy regression and a new browser case require at least four enemy military units to reach human sight after a raid, together with discovery and actual resource gathering. A production match reached the player's base at approximately 22:27 game time.

Schema 12 saves each side's map/memories and the assigned scout. Earlier saves keep existing orders but acquire no fabricated observation history; loading seeds current sight only. Nine new Node checks cover exploration on all five map families, hidden relocation and demolition, observed targeting, resource/construction discovery, pursuit, landing knowledge and corrupted saves. Two browser cases cover actual raid arrival and independent sight through Save/Continue, including a scout that the human sees while it cannot yet see the human Town Center.

Validation: **136 local simulation/asset checks pass**; TypeScript and the production build pass. The full 38-case browser suite passed before the reachable-edge correction, followed by both scouting cases passing after it, bringing browser coverage to 39 cases. Production captures at 1440×900 and 390×844 were inspected during the arriving raid, with separate saved exploration, no application errors, failed assets, overflow or development API exposure. Existing optional artwork receipts are unchanged.

These are browser AI heuristics, not extracted or behaviorally matched DE 188329 AI rules. Explored resource depletion/animal positions and global collision/placement/landing information still consult shared live state. Native scouting routes, difficulty, retreat, counters and coordinated siege remain incomplete. Exact interface artwork, broader civilizations, original campaigns and synchronized multiplayer remain open. The parity goal stays active; PR #1 remains unmerged.

## Resource visibility and gathering pursuit checkpoint

Checked resource behavior before extending building-style fog memories. The pinned older DE 147949 extraction marks all ten supported Gaia resources with `FogVisibility=1`; pinned AGE editor documentation calls that value “Always visible.” This supports keeping resources available on explored ground, and corrects the previous blanket assumption that their live state was necessarily a parity gap. A source fixture records the distinction. Current DE 188329 timing, ownership exceptions and corpse/depletion graphics remain unvalidated, so no exact resource-fog parity is claimed.

Fixed gather/relic orders following animals or relocated relics into completely unexplored terrain. Orders now retain the last observed point, check it without following hidden changes, and resume only on rediscovery. Finishing a lost search respects queued commands and returns carried resources. Newly trained workers use the original fixed rally point when a resource moves out of known ground; returning workers choose known sources. Renderer, minimap, selection, explicit commands and AI gathering use the same resource visibility predicate. Explored resource counts still update.

The optional observation point extends schema 12 without invalidating existing saves. Active and queued positions are validated; older orders without an observation stop if their target is unknown. Eight new simulation cases and two browser cases cover discovery, source metadata, hidden relocation/death, reacquisition, rally production, cargo, queues, corruption, actual map clicks, Save/Continue and resource pixels.

Validation: **144 local simulation/asset checks pass**; TypeScript and the production build pass. The complete browser run passed 40 cases and exposed a previously intermittent projectile-test race between Continue and Pause. The test now pauses in the Continue click event and passed on rerun, retaining all flight/save/damage assertions and covering all 41 browser cases. Production views at 1440×900 and 390×844 were inspected after a hunter stopped at its last observed destination. The unknown prey retained its health, the worker gathered no hidden food, and saves retained the result. No application errors, failed assets, overflow or development API exposure were observed. Optional asset receipts are unchanged.

Current-build resource fog behavior, native sight geometry and collision information still need validation. Exact interface artwork, broader civilization coverage, original campaigns and synchronized multiplayer remain open. The parity goal stays active; PR #1 remains unmerged.

## Spanish civilization checkpoint

Spanish is now the fourth partial civilization, with Conquistador/Elite Conquistador, Missionary, Elite Conquistador research, Inquisition and Supremacy. Current base records, costs, training/research times, descriptive rules and supported technology availability use the pinned DE 188329 snapshot. Missionaries can collect relics in that reference. More precise builder, Wonder, Blacksmith, research-reward, trade, gunpowder and unique-technology effects are explicitly sourced from the older DE 147949 extraction; native current-build equivalence remains unvalidated.

Construction and tooltips share the civilization work rate. Actual queued research grants Spanish gold once, excludes ages/free setup, and retains zero-gold Blacksmith cancellation costs. Existing and queued Conquistadors upgrade together; mounted/armor upgrades apply without arrow upgrades or the cannon reload bonus. Missionary healing, conversions, faith, relics, garrisoning, transports and army selection integrate with the existing systems and saves. The AI can produce the unique units and research their technologies. One additional standard-start run with Spanish as the opponent reached Feudal Age and 32 villagers at 20 game minutes without granted resources; broader AI timing and tactical parity remain open.

The optional artwork pack adds Spanish architecture and the three unit variants, reaching 13,256 frames across 241 pages. The UI pack has 211 mappings, with Spanish picture indices verified from its pinned tree. Missing Spanish art in an older installed pack uses the original fallback rather than throwing during rendering.

Validation: **155 local simulation/asset checks and all 44 Chromium cases pass**; TypeScript and the production build pass. Eleven new simulation cases cover source distinctions, actual construction/refunds, research transactions, training/upgrades, villager combat, mounted-monk healing/conversion/relics/cargo, trade completion, cannon flight and AI production. Three browser cases cover setup, training/research, native portraits, tree restrictions, canvas commands, army selection, partial-artwork compatibility, saved relic delivery and gold rewards. Production views at 1440×900 and 390×844 show the Spanish army, buildings and portraits with no application errors, failed assets, overflow or development API exposure.

Current totals are 65 unit variants, 24 buildings, 109 active technologies plus three legacy definitions, and four partial civilizations. Inquisition still uses the engine's simplified conversion window; native attempt probabilities/building chance, exact trade formula and allied team sharing remain unfinished. Exact HUD frames/fonts/menus, the wider civilization roster, original campaigns and synchronized multiplayer also remain open. The parity goal stays active; PR #1 remains unmerged.

## Warwolf, Greek Fire and Dromon checkpoint

Added Byzantine Dromons and the missing Briton/Byzantine unique technologies. The pinned DE 188329 records supply current base statistics, costs, times, descriptions and tree availability. Separately identified DE 147949 records supply Warwolf/Greek Fire effect magnitudes, Dromon volleys and flight, its Imperial unlock without Chemistry, and relevant upgrade interactions. Dromon uses the current speed of 1.15 rather than the older 1.2.

Each Dromon volley launches five independently saved projectiles. They arrive separately, can miss moving targets and retain their owner/attack state after source destruction. Warwolf improves Trebuchet accuracy and adds blast; Greek Fire increases all three Fire Ship ranges and Dromon/Bombard Tower impact areas. Bombard Tower collateral uses its extracted quarter-strength multiplier. Testing found and fixed a shared impact bug that reapplied the one-damage minimum after fractional splash/piercing scaling. Actual research queues, costs, refunds, training, upgrades and AI production integrate with existing saves. Dromons can destroy coastal buildings without leaving water.

The existing optional art sources provide Dromon directional sprites and its correct picture-index portrait, plus the unique-technology crowns. The current pack has 13,304 frames across 244 pages and 214 UI mappings. Native fire projectile sprites and release animation are still absent; the rendered fire glyph is original. Raw Microsoft art remains outside Git.

Validation: **165 local simulation/asset checks and all 46 Chromium cases pass**; TypeScript and the production build pass. Ten new simulation cases cover source boundaries, age/civilization restrictions, paid research/refunds, training without Chemistry, minimum range, moving-target dodging, independently arriving/saved volleys, fractional collateral, researched splash, naval/converted-unit upgrades, AI production and coastal destruction. Two browser cases use actual Castle/Dock controls, native portraits, canvas attack commands, Save/Continue and technology-tree filtering.

Current totals are 66 unit variants, 24 buildings, 111 active technologies plus three legacy definitions, and four partial civilizations. Exact release geometry/timing, spread and interception, Warwolf small-building accuracy exceptions, tree/friendly-fire behavior and in-flight research changes still need native comparison. The runtime currently uses enemy-only targeted splash for these new weapons and deterministic volley origins. Exact HUD frames/fonts/menus, broader civilization content, original campaigns and synchronized multiplayer remain open. The parity goal stays active; PR #1 remains unmerged.

Production views at 1440×900 and 390×844 were inspected with the Byzantine fleet, native Dromon sprites/portraits and a live volley. Both retain the minimap and five-unit group selection, with no application errors, failed asset responses, horizontal overflow or development API exposure. The Dock tree displays Dromon in Imperial Age with the correct portrait and civilization restriction.

A follow-up input review caught Dromon sharing the Trade Cog’s `R` shortcut. Dromon now uses `V`, leaving Trade Cog on `R` and Cannon Galleon on `C`. A browser regression checks pre-Imperial blocking, Byzantine production, and Briton Trade Cog/Cannon Galleon queues. All three siege browser cases and the production build pass after the fix; together with the preceding 46-case full run, browser coverage is now 47 cases.

## Hulk naval line checkpoint

Added Hulk, War Hulk and Carrack with current DE 188329 base statistics, complete attack/armor categories, costs, training times, Blacksmith eligibility and civilization-tree availability. Warships and Heavy Warships now upgrade three ship families together. Britons keep War Hulk while their Galleys and Fire Ships still reach their final tiers; the other three supported civilizations can train Carracks. Existing units, paid production, damage, orders and acquired advanced ships retain their state through upgrades and saves.

Three independent projectiles reuse the saved flight/impact system, including separate arrivals, source destruction, launch-time attack snapshots and misses after a target moves. AI fleet selection includes the Hulk family. Dock production uses Y without colliding with the existing naval shortcuts. Current descriptions, command buttons, native portraits and technology-tree connections expose the added ships.

The older DE 147949 flight extraction has no Hulk records. A newly pinned secondary SQLite database corroborates War Hulk/Carrack's three total projectiles and speed 3; a separately pinned extraction note corroborates the base Hulk count against an older 185872 manifest. The database's build is unrecorded and contains older base HP/armor, which are not used. The fixture retains selected rows, the exact source commit/blob and SHA-256. Native release geometry, secondary-shot attack inheritance and damage against buildings remain explicitly unfinished; class 21 attack −3 is preserved but the current damage calculation does not subtract it.

The optional sprite pack now has 13,352 frames across 247 pages; the UI pack has 217 mappings. It adds the three directional hulls and sail layers plus portraits 566/565/567. The available export lacks native Hulk movement/attack/death sequences, and the bolt glyph remains original. Raw artwork stays outside Git; source pins, mappings, integrity receipts and reproducible importers are committed.

Validation: **173 local simulation/asset checks and all 49 Chromium cases pass**; TypeScript and the production build pass. Added scenarios cover paid training/cancellation, all four civilization upgrade paths, queued and acquired units, modifier scope, separate impacts, missed shots, reload cycles, saves, counters and AI production. Browser checks use actual Dock buttons/hotkeys, shared research, native portraits, tree restrictions and canvas attacks saved before impact. The initial focused browser check exposed an ambiguous test image selector; it was corrected before the successful full run.

Curated production views at 1440×900 and 390×844 show the three ship variants and five native selection portraits, with no application errors, failed assets, horizontal overflow or development API exposure. The active personal preview remains on port 3001. The parity goal stays active, and PR #1 remains unmerged. Native Hulk building damage/volley geometry, broader civilization coverage, original campaigns, synchronized multiplayer and exact interface/asset fidelity remain incomplete.

## Multiplayer command and visibility foundation

Introduced a validated intent boundary with an authenticated actor supplied separately from the command payload. Commands now support either player for movement, contextual orders, construction/walls, production, paid cancellation/refunds, stances/formations, garrisoning, gates, trade and resignation. Mixed or foreign selections are rejected before mutations. Room authority can disable the scripted opponent without changing existing saved-game behavior.

A read-only player projection maps the controlled seat to the local view and omits unseen enemy units/buildings, the opponent's fog, stockpiles, queues, destinations and unrelated research. Observed combat stats and visible defensive-building tiers remain available for accurate selection/rendering. Each side receives its own building memories and result. Terrain/map seed and enemy age remain public metadata; enemy projectile flights with hidden endpoints are currently omitted. This is an initial network view, not a claim of competitive anti-cheat or native DE network equivalence.

Notifications now carry an optional recipient. The position argument copies only x/y, fixing an existing bug that copied whole entities into events and replaced the event ID with the unit/building ID. Existing offline saves remain readable; transient multiplayer display-stat overrides are discarded on offline load. Single-player UI ignores the other side's notifications.

Validation: all 186 local simulation/asset checks pass, including thirteen new command/projection scenarios; TypeScript passes. Transport, rooms, reconnect handling and the playable multiplayer UI are the next part of this active work. The production preview still serves the preceding playable Hulk checkpoint while that connection is built.

## Playable two-player rooms

Added a Node authority and real multiplayer lobby to the main menu. Hosts choose Random Map, Death Match or Regicide, map/seed, population and victory rules; both humans choose civilizations and mark ready. Battlefield commands now route through the ownership boundary for both offline and online play. The server owns the economy, production, research, construction, combat and victory state and disables the scripted opponent.

Authenticated compressed streams deliver separate player views. Commands are bounded and deduplicated, settings lock after start, either player can pause, and connection loss pauses both sides. Rejoin restores the same seat, fog and paid queues without fast-forwarding disconnected time. Replacing an old stream cannot disconnect the new tab. Leaving concedes, and each side receives its own result. Menus and background tabs continue the online match; the single-player save is preserved.

Room/API tests cover permissions, both openings, costs/refunds, foreign orders, duplicate delivery, hidden data, shared time, pause, reconnection, stream replacement, room expiry, input limits, gzip/plain streams and HTTP errors. All 193 local checks passed; the seven transport checks passed again after compression. Three focused browser cases passed using two independent contexts, real-time training/construction, reload/rejoin, results and portrait layouts. TypeScript and both production builds pass. The full 52-case browser regression suite and production visual inspection are in progress at this checkpoint.

The production Node server now serves port 3001 through the existing personal preview. Rooms are volatile, limited to two players and expire after ten disconnected minutes or ten minutes after a result. Native DE lockstep, larger teams/lobbies, spectators, ranked matchmaking, durable network saves/replays, original campaigns, broader civilization coverage and exact visual fidelity remain unfinished. Full DE parity is not claimed; the goal stays active.

The full local browser regression run passed all 52 cases. GitHub CI also passed for `4888812`: 193 Node cases (191 passed, two optional-art skips) and 52 browser cases (51 passed, one optional-art skip). A final compatibility review replaced secure-context-only command IDs so ordinary LAN HTTP works, added a visible room-code fallback where clipboard access is unavailable, and made static-only hosting report its missing multiplayer server. All four focused multiplayer/browser cases pass after those changes, including a browser without `crypto.randomUUID` and a static HTML response; TypeScript and both builds pass. The added static-host case brings browser coverage to 53 cases.

Production inspection at 1440×900 and 390×844 verified room creation/join, Death Match setup, human production, shared pause, reload/rejoin and leave/concede through the built server, with no application errors, failed requests or exposed development API. It exposed an existing narrow-screen issue: large Death Match stockpiles expanded the implicit grid and clipped the menu/minimap. The app now constrains that grid and abbreviates large resource totals on narrow screens while retaining exact accessible labels/tooltips. Eight focused HUD/multiplayer cases pass, including the large-stockpile bounds check; the production recheck puts the 390px minimap's right edge at 386px with all menu controls visible. The main menu, both lobby layouts and both battlefield sizes were visually inspected. The active personal preview remains on port 3001, and the parity goal remains active.

## Celts civilization checkpoint

Added Celts as the fifth selectable civilization, with Woad Raiders/Elite Woad Raiders, Elite Woad Raider research, Stronghold and Furor Celtica. Base records, prices/times, the age-scaled infantry speed description and availability for the supported land/naval roster follow the pinned DE 188329 tree. The separate older extraction retains detailed effect evidence; native equivalence and team sharing remain incomplete.

The economy, siege production and firing bonuses run in the simulation. Stronghold changes Castle/Watch Tower volleys and heals nearby infantry; Furor raises Workshop siege HP without erasing prior damage. Owned sheep cannot be stolen while a living ungarrisoned Celt unit sees them. AI production/research, multiplayer ownership validation, queues, saving and the technology-tree UI include the civilization. Current totals are 71 units, 24 buildings and 114 active technologies plus three legacy definitions.

The existing importers now curate Celt architecture, both Woad variants and their portraits. The world pack has 13,450 frames on 254 pages; the UI pack has 222 role mappings. Downloaded artwork remains outside Git. All 205 local simulation/data/asset checks and all 55 browser cases pass, as do TypeScript and both builds. Production inspection exposed empty earlier-age columns when a phone selected the Castle tree; filtered branches now scroll to their first populated age. Four affected browser cases pass after that fix, including the added phone regression, bringing coverage to 56 browser cases. The rebuilt production server was inspected at 1440×900 and 390×844 using prepared Celt saves and real-time HUD production. Native architecture, Woad portraits, commands, minimaps and the corrected tree remain visible, with no page errors, failed asset responses, horizontal overflow or exposed development API. Functional and visual parity remain unfinished.

The built-server two-context recheck also passed with a Celt guest: room setup, Death Match, production, shared pause, reload/rejoin and leave/concede, with separate results and no runtime/request errors. The personal preview continues on port 3001.

## Movement and island scouting checkpoint

Fixed discarded travel distance at path waypoints. Units now consume the remaining distance for the tick across subsequent nodes, and cached diagonal edges recheck obstacles before movement. Clear-ground travel matches the defined speeds across different simulation step sizes, including upgrades, loaded rams, ships and saved routes.

The wider regression run exposed a transport scouting loop in the island AI. A landed military party now marks its discovered land component as already covered for exploratory drop-offs; the transport searches other discovered shores instead of repeatedly filling the same small island. Known-enemy reinforcement objectives keep their existing priority. The original island-opening invasion test passes within its original budget.

All 213 local simulation/data/asset checks pass, including eight new movement/network/scouting cases. All 58 browser cases, TypeScript and both builds pass. In fresh production contexts, actual mouse commands moved a Woad Raider 7.198425 tiles in 5.35 game seconds and a Hulk 7.384 tiles in 5.2 game seconds, matching their defined speeds. The check used normal Save output, with no exposed development API, runtime errors or failed requests. The preview server now serves this build on port 3001. Original navigation, AI and functional/visual parity remain unfinished.

## Economic upgrade checkpoint

Corrected additive stacking in lumber/mining work rates and Wheelbarrow/Hand Cart movement. The three lumber technologies now give ×1.584 work, both mineral technologies give ×1.3225 work for their respective resource, and both villager movement upgrades give ×1.21 speed. Celt wood bonuses multiply the upgraded rate. The shared rules apply offline, in saved games and on the authoritative room server.

A new economic fixture distinguishes the current pinned DE 188329 prices/help from older DE 147949 effect operators and worker rates. Carrying limits, integer collection cycles, farm walking and Heavy Plow carry/existing-farm interactions remain explicitly open; this checkpoint does not establish complete economy parity.

All 219 local simulation/data/asset checks and all 59 browser cases pass, including six new economic cases and a HUD research/Save/Continue/canvas-command case. TypeScript and both builds pass. The refreshed production server passed normal-browser live gathering and movement checks against saved elapsed game time, without an exposed test API, runtime errors or failed requests. The personal preview continues on port 3001. The broader DE parity goal stays active.

## Reseeding wait checkpoint

Fixed an empty-delivery loop when an exhausted Farm or Fish Trap had auto-reseed enabled but insufficient wood. Workers now deliver any last food once and wait by the source. They rebuild once their own side can afford it, retain the order through saves, and remain responsive to manual orders, disabled auto-reseed and source destruction. The selected-worker status now explains the wood shortage. No save-schema change is needed.

All 222 local simulation/data/asset checks and all 61 browser cases pass, along with TypeScript and both builds. Three new simulation cases cover land/water workers and both players; two browser cases cover actual gather commands, Save/Continue, a Market wood purchase and resumed work. A fresh production browser also verified stationary waiting followed by a paid rebuild and gathering, without development APIs, application errors or failed requests. The live preview server is updated on port 3001.

The separate carrying/existing-farm audit remains unresolved. The older resource-237 effect belongs to Folwark collection; current farm-help strings describe a smaller addition to existing farms but do not specify its arithmetic. Reference leads and the unconfirmed network-access request are recorded in PARITY.md. The wider DE parity goal stays active.

## Production queues at full population

Removed the engine and HUD rejection of affordable training orders while housing is full. New orders now join the paid queue and wait under the existing population pause. Validity checks, resource costs and the 15-item queue limit still apply. The tooltip and accessible description explain the wait without disabling the train button; the global queue retains its population warning. Housing loss preserves partial work, research can proceed at the front, and simultaneous production cannot exceed the configured population limit.

All 227 local simulation/data/asset checks, all 61 browser cases, TypeScript and both builds pass. Five new simulation/authority cases cover housing, save continuation, hard limits, refunds and a multiplayer guest with duplicate command retries. The expanded browser case verifies actual train buttons, the warning, cancellation, Save/Continue and resumption. A normal production browser also bought orders at 5/5 population, cancelled one, built a House through the palette and received the remaining unit with exact charges and no errors. The preview server on port 3001 is updated. Native frame-level production equivalence and the broader DE parity work remain unfinished.

## Goths and alternate-production checkpoint

Added Goths as the sixth partial civilization, with Huskarls/Elite Huskarls, Anarchy, Perfusion, current infantry discounts and building attack, paid one-second Loom, hunting effects, Imperial population space, building restrictions and Dromon availability. Base data/help and tree nodes use pinned DE 188329; precise effect operators and collision radii use separately identified DE 147949 data. Native hunting/rounding, population transitions, allied bonus sharing and exact behavior remain unvalidated.

Anarchy exposes the same Huskarl line at Barracks and Castles in the engine, command palette, shortcut and connected tree. Elite upgrades preserve damage, orders and paid queues. Work-rate research now accelerates existing jobs while preserving their completed fraction and payments. Goth AI uses its unique research and both producers; corrected its housing ceiling and invalid Archery Range choice. New world sprites, architecture and portraits use the existing pinned importers and integrity receipts; raw artwork remains outside Git.

All **241 local Node checks**, TypeScript and both builds pass. The **63-case browser regression passed**, followed by all four affected Goth/scouting cases after final AI corrections. A normal production-browser run bought all three unique upgrades and trained two Elite Huskarls at the Barracks. The prepared six-Huskarl army became eight elites, with exact resource deductions and no development API, runtime or request errors. Inspected 1440×900 and 390×844 production captures retain selection, minimap, native portraits and connected technology nodes without horizontal overflow. The detailed sources, limits and acceptance results are recorded in PARITY.md. Full DE parity remains active work; PR #1 remains unmerged.

## Aztecs, Eagles and Jaguar combat checkpoint

Added Aztecs as the seventh partial civilization, with Eagle Scout/Warrior/Elite Warrior, Jaguar Warrior/Elite Jaguar, Atlatl and Garland Wars. Starting units/resources, extra carrying, military production, Monk HP, relic income, native artwork and implemented-tree restrictions are wired into both seats, modes, AI, saves and multiplayer. AI skips the unavailable Stable and advances its Eagle line. Current totals are 78 unit variants, 24 buildings and 122 active technologies plus three legacy definitions.

Jaguar military killing blows grant individual attack stacks, capped at four. The HUD updates that damage live, including enemy observations; elite research, saving and conversion retain the stacks. Older saves default the additive field to zero, and invalid stacks are rejected. Primary DE 188329 records/help, older DE 147949 effects, and pinned secondary numeric Jaguar evidence remain explicitly distinct in `de-aztecs-reference.json` and PARITY.md. Native Eagle resistance, two Monastery technologies, Xolotl Warriors and Catapult Galleons remain missing; this is not full Aztec or DE parity.

All **253 local Node checks and 65 browser cases** pass, along with TypeScript and both builds. In a normal production browser, paid research and training produced five Elite Eagles and three Elite Jaguars from the prepared six-unit army, with exact costs of 2,890 food and 2,400 gold. Saved Jaguar attack stacks remained visible. Inspected desktop and phone captures show the native Aztec architecture, troops, portraits and prerequisite tree without application errors, failed requests, horizontal overflow or a development API. Asset receipts include 14,866 frames across 293 pages, 591 world source files and 237 UI roles backed by 196 files. The production preview was refreshed; full parity remains active work and PR #1 remains unmerged.

## Monastery and conversion-resistance checkpoint

Added Devotion and Heresy, with Faith requiring completed Devotion and current civilization availability. The roster now has 124 active technologies plus three legacy definitions. Heresy consumes caster faith and kills the defender without changing its owner; normal cleanup handles relics, ram passengers and sunken transport cargo. Scout/Eagle resistance and Devotion/Faith/Inquisition now adjust the existing deterministic timing bounds using separately identified older effect operators. Native probabilities, interval duration, charge transfer and captured-stat/cargo differences remain explicitly unvalidated.

All eleven Monastery technologies contribute to Aztec Monk HP, including later recruits. The AI trains a healer before defensive research and respects unavailable technologies. Two pinned native UI portraits were added, bringing the UI pack to 239 roles and 198 files; battlefield assets are unchanged and all original artwork remains outside Git. Sources, current/older evidence boundaries and remaining gaps are recorded in PARITY.md and the conversion fixture.

All **266 local Node checks and 67 browser cases**, TypeScript and both production builds pass. Normal production-browser research and training spent exactly 650 food and 2,050 gold, produced two 45-HP Monks, and exercised a successful Heresy defense in a prepared scenario. Desktop and phone captures retain selection, minimap and the connected research tree without runtime errors, request failures, horizontal overflow or development hooks. The production client and server are updated. Full DE parity remains active work and PR #1 remains unmerged.

## Captured-Stable Xolotl checkpoint

Added Xolotl Warriors for Aztecs that capture a Stable. Current base stats and combat classes use DE 188329; the hidden unit’s Feudal enable, producer, collision radius and missing portrait index are separately sourced from DE 147949. The regular civilization tree exception is explicit in the fixture. Aztecs still cannot construct Stables or research cavalry armor/Bloodlines/Husbandry/Knight upgrades. The captured building can train the unit through its button, Q, paid/refundable queues, saves, AI and authoritative multiplayer. A shortcut conflict was fixed by excluding civilization-unavailable units from keyboard production, matching the displayed palette.

The roster now has **79 unit variants, 24 buildings and 124 active technologies**, with seven partial civilizations. Six new atlas page/mask files provide native Xolotl idle, walk and attack artwork. The original portrait is absent from the pinned UI source, so selection/tree portraits render the native world sprite through the existing fallback. Native captured-building statistics, architecture, queue/cargo policy and exact current enable effects still require comparison.

All **273 local Node checks and 69 browser cases**, TypeScript and both production builds pass. Normal production-browser play captured the Stable and trained two 100-HP Xolotls for exactly 120 food and 150 gold. Inspected desktop/phone captures show mounted units, selection/minimap and the captured-Stable tree condition without runtime errors, failed requests, horizontal overflow or development hooks. The preview client and server are updated; full DE parity remains active work and PR #1 remains unmerged.


## Catapult Galleon and shared naval research checkpoint

Added Catapult Galleons to Aztec Imperial Docks with paid/refundable production, the C shortcut, saved stone flights, minimum range, siege/ship counter classes and native optional hull/sail/portrait mappings. Chemistry, Siege Engineers and the available naval University upgrades apply. The AI can train the ship and target reachable known coastal buildings.

Corrected Aztec Heavy Warships availability against the pinned current tree: Fast Fire Ships and Carracks unlock, including existing units and queues, while Galleons remain excluded. The roster now has **80 variants, 24 buildings and 124 active technologies**, across seven partial civilizations. The world pack has 14,930 frames in 297 pages; its 599 source files total 38,924,666 bytes. The UI pack has 240 roles and 199 files totaling 1,357,728 bytes. Raw artwork remains outside Git.

Current DE 188329 base records and availability are separated from secondary projectile speed/effect evidence of unrecorded build. Projectile geometry, splash policy, collision radius and native firing remain provisional. Conflicting Conscription evidence is retained; Dock production continues to exclude it pending a current effect comparison. Full civilization and DE parity remain incomplete.

All 282 local Node checks, all 71 browser cases (6.8 minutes) and both production builds pass. New coverage includes real button/shortcut production, shared research, saved queues/flight, coastal bombardment, authoritative guest retry/ownership and the 390px technology tree. A normal production browser bought Heavy Warships and trained two additional Catapult Galleons through the button and C for exactly 850 wood/515 gold, completing in about 163 game seconds. Fast Fire Ships and Carracks appeared while War Galleys stayed unchanged. An actual right-click bombardment reduced a coastal house from 550 to 388 HP. Inspected 1440×900 and 390×844 captures show native ships/portraits, the compact HUD and the Aztec Dock tree without runtime/request errors, horizontal overflow or development hooks. The preview client and authoritative server were refreshed together; full parity remains active work and PR #1 remains unmerged.


## Japanese civilization checkpoint

Added Japanese as the eighth partial civilization, Samurai/Elite Samurai, Yasama and Kataparuto. The roster is now **82 unit variants, 24 buildings and 127 active technologies**. Current roster/research records and availability are separated from older effect/charge task evidence and pinned secondary documentation. The charge ability, discounted resource camps, infantry and cavalry-archer bonuses, fishing/Galley bonuses, tower volleys and faster trebuchet deployment are implemented. The HUD shows charge readiness and the researched deployment duration; saved games retain charge, while multiplayer hides it from the opposing player.

Native Japanese architecture and Samurai idle/walk/attack sprites and portraits were added to the optional packs. World receipts total 15,502 frames, 314 pages, 634 files and 41,870,628 bytes; UI receipts total 245 roles, 202 files and 1,462,662 bytes. Raw art remains outside Git. Native charge trigger details and animations, full current effects and complete civilization parity remain open.

All **295 local Node checks and 74 browser cases**, TypeScript and both production builds pass. Review found and fixed a missing AI research-priority entry; an additional paid-research simulation and five repeated Japanese/scouting browser cases pass after that correction. Normal production-browser play trained two Samurai and researched Yasama, Kataparuto and the elite upgrade, finishing with three 80-HP Elite Samurai after about 179 game seconds. It spent exactly 1,140 food, 850 wood and 1,010 gold. An actual right-click charged attack reduced a Huskarl from 1,000 to 975 HP and spent the charge. The tower HUD showed three arrows; deployment displayed 1.25 seconds and completed before the unmodified five-second threshold (the UI polling sample observed completion by 3.7 game seconds; simulation checks cover the exact duration). Inspected 1440×900 and 390×844 captures retain native Samurai portraits, Japanese architecture, charge status, the minimap and the connected tree without runtime/request errors, horizontal overflow or development hooks. The production client and authoritative server were refreshed together. Full parity remains active work and PR #1 remains unmerged.


## Palisade gate checkpoint

Added Dark Age Palisade Gates for all eight supported civilizations, including Goths. The roster now has 25 buildings. Construction, paid cancellation, Feudal HP, combat classes, conversion immunity, owner passage, locking, saving, authoritative multiplayer and conquest exclusions share existing systems. Shift+Z selects wooden-gate construction; moving build shortcuts ahead of ordinary unit commands also restores Shift+G for stone gates. Selected nonproduction building branches now expose cards and civilization availability in the technology tree.

The optional packs add two native world frames and portrait 44. World totals are 15,504 frames, 314 pages and 634 reused files totaling 41,870,628 bytes. UI totals are 246 roles and 203 files totaling 1,465,690 bytes. Raw artwork remains outside Git. Native gate footprints, rotation, wall replacement and opening animations remain explicitly outside this checkpoint.

All **302 local Node checks and 77 browser cases** pass, along with TypeScript and both production builds. Normal production-browser play placed a gate through Shift+Z, spent exactly 30 wood, completed construction, locked the crossing, then unlocked it and moved the worker through. Paid Feudal Age research spent 500 food and raised the gate from 240 to 400 HP. Inspected 1440×900 and 390×844 captures show the native gate, its portrait and the defensive building tree card without runtime/request errors, horizontal overflow or development hooks. The production client and authoritative server were refreshed together. Full parity remains active work and PR #1 remains unmerged.


## Deer fleeing and hunting checkpoint

Added neutral deer fleeing, repeated scout pushing, surviving-hit reactions and return to the original position after being left alone. Clear retreat segments and cached return paths respect water, buildings, map edges and diagonal corners. Dead deer stay still; hunters pursue, gather and deposit food. Supplementary DE 147949 deer records now explicitly back HP, food, sight, speed and corrected 0.25/second decay, separately from the primary DE 188329 snapshot and provisional flee policy.

Home/routes/timers survive schema-12 saves, while multiplayer snapshots omit those internal fields. Older saves initialize a safe home; malformed wildlife state is rejected. Selection help explains pushing and hunting. The roster and optional art packs are unchanged. Exact native flee timing, running speed and animal animation remain open.

All **310 local Node checks**, TypeScript and both production builds pass. The 79-case browser run passed 78 cases and exposed a gate-test race: its click point could come from the temporary fallback before the native atlas finished loading. The helper now waits for the rendered artwork and selects an unobscured opaque point; all three gate cases passed three consecutive runs (nine passes). Both new deer cases passed in the full run, including phone hunting and saved flight/return behavior. Updated two older Node assertions to retain Goth food-productivity checks with the corrected deer decay and to verify the moving animal’s last observed position without following it into unexplored ground.

Normal production-browser play used actual scout movement to push a deer from x=40.5 to x=44.04 by 6.45 game seconds, with its 5 HP and 140 food unchanged. After the scout withdrew, the deer returned to x=40.5 by 23.15 game seconds. A villager then hunted it and delivered exactly 35 food by 130.6 game seconds. These samples demonstrate this engine’s behavior, not native timing equivalence. Inspected 1440×900 and 390×844 production captures had no runtime/request errors, horizontal overflow or development hooks. Animal sprites still use the existing standing pose, including carcasses; native movement/death poses remain a visible gap. The production client and authoritative server were refreshed together. Full parity remains active work and PR #1 remains unmerged.


## Animal carcass presentation checkpoint

Replaced living poses on dead deer, boar and sheep with static carcass frames from the existing pinned DE atlas. The importer adds 48 frames, three pages and four files (32,322 bytes); totals are 15,552 frames, 317 pages, 638 files and 41,902,950 bytes. Original artwork remains outside Git. The older unit-to-carcass associations and source boundaries are recorded in a dedicated fixture.

Sprite caching and pixel selection follow life state, sheep tint follows ownership, and exhausted carcasses disappear. Saved carcasses load with the correct pose; the selection panel identifies them and explains decay. Original fallback graphics have grounded carcass poses as well. Native death transitions, movement cycles and exact fidelity remain unfinished.

All **311 local Node checks and 81 browser cases** pass, along with TypeScript and both production builds. Native and fallback browser cases exercise actual hunting, carcass selection, sheep player tint, save/Continue and exhaustion. Asset checks verify every locked byte and resource/frame reference.

Normal production-browser play pushed the deer with its 5 HP and 140 food intact, let it return home, then hunted it and delivered exactly 35 food. Inspected 1440×900 and 390×844 captures show the new carcass poses, including player-colored sheep, without runtime/request errors, horizontal overflow or development hooks. The production client and authoritative server were refreshed together. The preceding deer-behavior commit also passed GitHub checks (308 Node and 78 browser passes, with two Node and one browser optional-art skips). Full parity remains active work and PR #1 remains unmerged.


## Sheep orders and animal navigation checkpoint

Sheep and pursuing boars now navigate around land obstacles with safe corner checks, cached routes and retries. Sheep use unlocked gates belonging to their owner; nearby sheep also open the visible gate panel. Rival/locked gates and water stay blocked. Boars need clear contact to bite and stop pursuing invalid or escaped targets.

Owned sheep have Move/Stop controls on desktop and phone, Shift-queued destinations, live movement/queue status and save/Continue support. Ownership changes cancel prior orders and refresh controls. Dead/exhausted animals clear movement state. Multiplayer withholds route internals and rival waypoints, validates ownership and preserves exactly-once queued commands through reconnects. Existing saves initialize missing route fields; malformed saved routes/queues are rejected. Native animal behavior and animation remain explicitly incomplete, with unchanged values and new routing policies documented in PARITY.md.

All **321 local Node checks and 83 browser cases** pass, along with TypeScript and both production builds. Focused checks cover saved sheep waypoints, stop/replacement, owner gates, dynamic obstacles, private multiplayer views/reconnects, boar pursuit/contact and malformed saves. Desktop/phone interaction cases verify the actual controls, saved routes and immediate removal of controls after ownership changes. GitHub passed the preceding carcass-art commit: 309 Node checks and 79 browser cases passed, with two Node and two browser optional-art skips.

Normal production play routed a sheep around a house, saved with one destination queued, continued through both destinations, then stopped a new route and cleared its queue. Its 7 HP and 100 food remained intact. A 390px phone view used the minimap to bring the sheep into view, then moved it through a real touch command. Inspected 1440×900 and 390×844 captures had no runtime/request errors, horizontal overflow or development hooks. The production client and authoritative server were refreshed together. Full parity remains active work and PR #1 remains unmerged.


## Sheep walking presentation checkpoint

Curated 24 sheep walk frames, one atlas page and two WebP files (18,304 bytes) from the existing pinned source. World totals are now 15,576 frames, 318 pages, 640 files and 41,921,254 bytes. A fixture records the eight-heading animation table and source metadata hash; no raw artwork is added to Git.

Sheep now face their actual movement, walk while moving, idle when blocked/stopped/arrived and freeze their walk cycle when game time is paused. Save/Continue and multiplayer retain visible motion metadata while private routes remain withheld. Rendering and pixel selection use the same frame, and the frame cache is bounded. Older packs retain static native poses; the original fallback has a two-facing leg cycle. Native frame cadence, boar/deer movement and full death transitions remain unfinished.

All **324 local Node checks and 85 browser cases** pass, along with TypeScript and both production builds. Native/fallback cases check changing walk frames, facing, pixel selection, pause, player tint, bounded caches and older-pack compatibility. The sheep animation mappings also match across all eight curated civilization metadata files. GitHub passed the preceding herding commit: 319 Node checks and 81 browser cases passed, with two Node and two browser optional-art skips.

Normal production play continued a saved sheep route and its queued destination, retained the facing, then issued and stopped another route. A crop of the walking sheep's canvas pixels remained identical across 350 milliseconds while paused; motion stopped immediately with Stop. Its 7 HP and 100 food remained intact. Real phone touch commands moved the sheep. Inspected 1440×900 walking and 390×844 phone captures had no runtime/request errors, horizontal overflow or development hooks. The production client and authoritative server were refreshed together. Full parity remains active work and PR #1 remains unmerged.


## Siege Tower transport checkpoint

Added the common Siege Tower with pinned DE 188329 stats: Castle-Age Siege Workshop production, 100 wood/120 gold, 36 base training seconds, 175 HP, 0.96 speed, -2 melee/100 pierce armor and ten passengers. All eight supported civilization trees provide it. Armor classes and a separately sourced older collision radius are retained in generated tables. The roster now has 83 variants (81 ordinary), 25 buildings and 127 active technologies.

Foot units can board; mounted, mechanical, hostile and nested loaded carriers are excluded. Right-clicking a completed visible stone/palisade wall or targeting it with Unload places passengers on the opposite clear cardinal tile while the Tower stays outside. Each release rechecks obstruction; water, foundations, resources, another wall and destroyed walls cannot produce a crossing. Local unloading, stop, queued movement, paid production/cancellation, saved cargo/crossings, villager repairs, collapse and contact conversion are supported. Explicit follow/guard/patrol intents retain their command behavior. Multiplayer preserves ownership, private cargo, command retry deduplication and reconnect state.

The source fixture distinguishes current stats/help from older raw tasks. Detailed passenger eligibility, cargo-speed changes, native unload/conversion/collapse timing and passenger behavior remain unvalidated. Gates, diagonal/multi-layer crossings, native bridge animation and transport AI tactics remain open. A roster audit also identifies current Byzantine Varangian Guards/Elite Varangian Guards as a remaining land-unit gap within the eight partial civilizations.

Curated 48 native directional Tower frames across three pages/six files, plus its UI portrait, using existing pinned sources. World totals are 15,624 frames, 321 pages, 646 source files and 42,292,020 bytes; UI totals are 247 role mappings, 204 files and 1,468,510 bytes. Receipts and original fallback Tower artwork are committed; raw Microsoft artwork remains outside Git.

All **334 local Node checks and 88 browser cases** pass, along with TypeScript and both production builds. New checks cover source data, age/producer restrictions, payments/refunds, ten-passenger capacity, invalid saves, wall crossings and blocked exits, saved orders, combat/repair/conversion and authoritative multiplayer. Browser controls verify training, boarding, stop, saved crossing, local unloading and all eight phone tree branches. GitHub passed the preceding sheep-animation commit: 322 Node checks and 82 browser cases passed, with two Node and three browser optional-art skips.

Normal production play on 1440×900 desktop and 390×844 phone issued a wall crossing, saved during approach, reloaded and unloaded four archers on the far side with all 30 HP intact. The Tower stayed outside with empty cargo. The phone used actual touch selection and a touch unload target. Inspected captures showed native Tower/portrait art, no runtime/request errors, no horizontal overflow and no development hooks. The preview client and authoritative server were refreshed together. Full parity remains active work and PR #1 remains unmerged.

## Byzantine regional infantry

Added Castle-Age Varangian Guards and their Imperial Elite upgrade at Byzantine Barracks, with pinned current numeric stats, shock-infantry counters, native artwork and technology-tree links. Gambesons and Logistica include the new line. Corrected the obsolete Logistica +6 infantry bonus, which was double-counted on top of current Cataphract profiles. The eight-civilization roster now includes 85 variants, 25 buildings and 128 active technologies.

A pinned DE 185872 raw task supports combat gold generation, but its exact native timing remains unresolved. The implementation uses a documented provisional per-combat-second rate; it awards nothing for idle/movement, building attacks, dead targets or secondary splash hits. This is useful playable behavior, not verified DE parity. The source fixture records the uncertainty and does not grant Varangian-only Gothikon or civilization bonuses.

Both Guard variants have native portraits and 96 directional world frames. Updated world totals: 15,720 frames, 327 pages, 658 source files and 42,451,918 bytes. UI totals: 250 role mappings, 206 files and 1,473,177 bytes. Training/upgrade queues, payment refunds, save continuity, AI research/recruitment and authoritative room commands have focused coverage.

The preceding Siege Tower commit passed GitHub CI: 332 Node checks and 85 browser cases passed; two Node and three browser checks for optional local art were skipped.

Validation: **342 local Node checks and all 91 browser cases passed**, with TypeScript and both production builds. The production UI bought Elite Varangian Guard, Gambesons and Logistica and trained one additional Guard: four Elite Guards remained, with exactly 1,665 food and 1,220 gold spent. Normal production desktop (1440×900) and phone (390×844) checks issued canvas/touch attacks, observed combat income, 15 primary damage plus five damage on each adjacent Knight, and stopped the selected Guard through the command button. Inspected captures show native sprites/portraits, the researched armor, usable commands and minimap, with no application/request errors, horizontal overflow or development API. The client and authoritative server were refreshed together. Exact native gold timing, contact geometry, full game content and pixel parity remain unverified.

## Imperial tower and cavalry research

Added Arrowslits and Parthian Tactics with pinned DE 188329 costs, times, age/producer requirements, native icons and civilization restrictions. Arrowslits scales correctly across Watch/Guard/Keep and remains independent of Yasama, ship bonus classes and other defenses. Parthian Tactics adds armor and spearman-counter damage to eligible mounted archers while excluding mounted gunpowder. The roster now has 130 active technologies.

Both research queues support exact refunds and saved continuation. Existing projectile profiles remain stable in flight; later shots use the research. AI purchases these technologies when it has relevant towers or mounted archers. Multiplayer guest commands charge once and survive reconnects. Current primary help is separated from supplementary native class/effect metadata.

The preceding Varangian Guard commit passed GitHub CI: 340 Node checks and 88 browser cases passed, with two Node and three browser optional-art checks skipped.

Validation: **351 local Node checks and all 94 browser cases passed**, with TypeScript and both production builds. The normal production UI purchased both technologies for exactly 450 food, 250 wood and 250 gold. Desktop (1440×900) and phone (390×844) checks confirmed a Keep's 11 attack and Cavalry Archer armor of 1 melee/2 pierce, then used canvas/touch commands to damage a Halberdier from 60 to 50 HP and stop the attacker. Inspected captures had no runtime/request errors, horizontal overflow or development hooks. The production client and authoritative server were refreshed together. Full DE behavior, native content and pixel fidelity remain unfinished.

## Continuous terrain and fog presentation

Removed the prominent terrain grid by projecting the existing grass atlas as a continuous layer. Other terrain and farm tiles now sample neighboring texels into their cached borders. Fog follows region outlines and holes instead of compositing separate diamonds, preventing internal seams and covering ground overlap at unexplored boundaries. The change uses existing artwork and preserves the simulation and saved-game format.

The reproducible constant-texture capture exposed dark seam pixels around 89–90 instead of the expected green-channel value 160. The completed renderer produces exactly 160 for visible ground, 90 for remembered ground and 0 for unexplored ground at five zoom levels on both tested pixel densities. Hole and diagonal-contact samples also retain the expected visibility. Fixed 1440×900 and 390×844 native-art captures visibly remove the grass grid; the desktop scene's sprite cache drops from 270 entries to 13. These are browser raster and cache observations, not native-DE parity or a hardware performance benchmark. The project has no game-dev capture adapter; evidence uses its existing Playwright renderer harness.

The preceding Imperial research checkpoint passed GitHub CI: 349 Node checks and 91 browser cases passed, with two Node and three browser optional-art checks skipped.

Validation: **351 local Node checks and all 96 browser cases passed**, with TypeScript and both production builds. Normal production desktop and touch combat retained paid research, native selection, attacks and Stop. Fresh Coastal and river-settlement matches used ordinary orders to move a Scout, reveal more terrain, stop and continue from a save. Inspected 1440×900 and 390×844 captures show continuous grass, dirt, sand, river water and the existing bridge fallback with usable selection and minimap. No runtime/request errors, horizontal overflow or development hooks were observed. The production client was refreshed and server health passed; full functional and visual parity remain open.

## Tribute, Coinage and Banking

Completed Markets now offer 100- and 500-resource tribute controls for food, wood, gold and stone. The receiver gets the full amount; the sender pays an additional 30%, reduced to 20% by Coinage and zero by Banking. The paid Castle/Imperial research path enforces Coinage before Banking, refunds cancellation, and resumes partial research from saves. A new pinned DE 188329 fixture records prices, times, current help and all eight supported civilization trees. The active technology count is now 132 plus three legacy definitions.

Single-player and authoritative two-player rooms share the same validated command. Authenticated ownership determines the sender, retries charge once, reconnects retain balances, and private opponent economies stay hidden. A live two-browser match builds a Mill and Market before sending tribute through the UI. The amount selector has its own content-sized grid row; desktop and phone checks verify it sits above the command icons and can receive clicks/taps. Coinage and Banking add two native UI icons, taking the optional UI pack to 254 roles, 210 files and 1,483,567 bytes; existing locked files and the world pack are unchanged.

Validation: **357 local Node checks and all 99 browser cases passed**. After the final amount-control layout adjustment, all **six affected HUD/tribute browser cases** passed again, along with TypeScript and both production builds. The remaining native diplomacy dialog, teams, multiple recipients, arbitrary/fractional amounts, post-Market-destruction permissions and exact native behavior remain outside this checkpoint.

Normal production verification loaded a prepared Imperial Market save, purchased both technologies through the UI, waited for actual research completion, and transferred all four resources at the 30%, 20% and zero-fee stages. Desktop balances ended at 1,370 food/1,350 wood/1,100 gold/1,500 stone for the sender and 1,100/1,500/1,500/1,500 for the recipient. Additional phone touch transfers of 100 wood and 500 gold produced sender balances 1,370/1,250/600/1,500 and recipient balances 1,100/1,600/2,000/1,500. Save/Continue retained both economies and one copy of each researched technology. Inspected 1440×900 and 390×844 captures show native artwork, usable amount controls and a visible minimap, with no horizontal overflow, runtime/request errors or development API. The production client and authoritative server were rebuilt/refreshed together and health checks passed.

## Spies and Regicide Treason

Imperial Castles can research Spies at 200 gold per living enemy villager, including garrisoned workers. The pinned DE 188329 fixture records the base price, one-second research time, Castle/age requirements, current help and all eight supported civilization trees. Paid queues retain the accepted price for exact refunds; partial research and completed sight survive saves. This brings the roster to 133 active technologies plus three legacy definitions.

Spies combines each side's direct sight after both have been computed, using the actual owner's vision upgrades. Newly observed terrain and units appear, while distant unexplored ground stays hidden. Multiplayer sends eligible players the dynamic price without sending hidden worker records. Enemy economy, research, queues and passenger cargo remain private after sight is shared. The AI considers the purchase after existing Castle research priorities, with at least six deployed military units and a 400-gold recruitment reserve.

Regicide instead offers repeatable Treason: 400 gold immediately buys temporary flashing King markers on the minimap. Markers follow living Kings or their carriers without changing fog or making hidden Kings selectable. Authenticated room commands, retry deduplication, pause, saved expiry and reconnect prevent duplicate charges or renewed timers. Treason grants no research bonuses. Its ten-second duration, half-second blink, live carrier tracking and refresh-on-repeat behavior are explicit provisional policies: current source help says only "a few seconds" and "flashing X." Exact native timing, availability details, caps/discounts, allied sight and mode-specific behavior remain unvalidated. The AI does not yet buy Treason.

The shared Spies/Treason eye icon adds one native PNG and one UI role. The optional UI pack now has 255 roles, 211 files and 1,486,524 bytes; previous file hashes and the world pack remain unchanged. Raw artwork stays outside Git.

The preceding tribute checkpoint passed GitHub CI: 355 Node checks and 96 browser cases passed, with two Node and three browser optional-art skips. The current full simulation run passed all 367 checks. It caught and prompted correction of an AI priority regression that could spend on Spies before rebuilding its army; the existing Celt and Japanese recruitment tests now pass unchanged.

Validation: **all 367 local Node checks and 103 browser cases passed**, along with TypeScript and both production builds. The live multiplayer case builds an Imperial Castle, receives a 600-gold quote for hidden workers, observes the price fall to 400 when one worker dies, pays once and retains shared sight after reconnecting. Room checks also verify Treason ownership, private signals, duplicate-command handling, shared pause and reconnect expiry. All 24 room checks passed again after adding an explicit twelve-second shared-pause assertion that preserves the active Treason signal and payment.

Normal production verification used prepared saves and the actual UI with no development API. Desktop Spies research paid 600 gold, completed in real time and survived Save/Continue with 400 gold remaining; the newly revealed enemy Scout could then be selected on the canvas. Desktop and phone Treason each spent 400 gold twice, preserved the original expiry through Save/Continue, refreshed it on the second paid use, and ended with 200 gold. The minimap signal appeared while enemy terrain stayed unexplored and disappeared on expiry. Inspected 1440×900 and 390×844 captures show native Castle/eye artwork and usable commands/minimaps, with no runtime/request errors or horizontal overflow. The production client and authoritative server were refreshed together and both health checks passed. Exact native behavior and full DE functional/visual parity remain unfinished.

## Native construction artwork

Unfinished buildings now show staged foundations and scaffolding, with native artwork for nine types and procedural fallback scaffolds for remaining structures. The completed architecture appears only at completion. Cache keys and pixel selection use the observed stage, including frozen enemy-building memories. Farms and fish traps retain their terrain/platform images. Construction economics, pathing, collision and saved-game rules are unchanged.

Curated a separately pinned DE construction export from `robfulcher321-cloud/Extra-sprites-for-aoe2-companion` at `e078f454818fad0dc7149b222f445652ad7ac927`. The importer verifies the complete archive and header hashes, expected frame/slice metadata and every admitted image. Eight unchanged WebP files add 24 distinct stages for nine building types, totaling 591,776 bytes. Existing receipts are unchanged; the combined world subset now has 666 files and 43,043,694 bytes. The source does not record its DE build, and native thresholds/architecture exceptions remain unvalidated. The three one-third intervals are provisional. King and commander art remain open gaps.

The preceding Spies/Treason commit passed 365 Node checks and both builds on GitHub, with two optional-art Node skips. Its workflow reached browser case 94 without a reported test failure, then hit the ten-minute job limit before the suite finished. The job budget is now twenty minutes; existing individual test timeouts are unchanged. The full 103-case suite had already passed locally for that commit.

Validation: **all 369 local Node checks and 27 affected browser cases passed**, along with TypeScript and both production builds. The browser checks compare all 27 logical native construction stages with their pinned atlas pixels, click each stage, verify the completed sprite, build a paid Castle with a legacy/missing supplement, and retain a scouted foundation through hidden completion and Save/Continue. The affected suite also covers existing house construction, building commands, fog, gates, HUD, modes and six live multiplayer cases. Reimporting without a lock update reproduced the exact receipts. The full expanded 106-case browser suite was not rerun locally for this presentation-only checkpoint; GitHub runs it with the increased job budget.

Normal production checks used prepared paid saves and the actual UI, without the development API. Inspected 1440×900 captures show all three Castle stages; 390×844 captures show the middle stage and completed Castle. Both layouts retained construction progress through Save/Continue, completed the building in real time, and kept 1,350 stone from the original 2,000 after the single 650-stone charge. The native artwork loaded, the minimap remained usable, and there were no application errors, failed requests or horizontal overflow. The production build and multiplayer health endpoint responded successfully. These checks establish the implemented presentation, not native-game equivalence.

## Production garrisons and release orders

The preceding construction checkpoint passed GitHub run 49321432403, including 367 Node checks and 102 browser cases, with two Node and four browser optional-art skips; both production builds passed. The twenty-minute job budget accommodates the full suite.

Added self-rally production storage to all nine supported producer kinds using their pinned DE 188329 capacities. New recruits can stay inside instead of always spawning outside. The desktop/phone command palette provides Train inside/Train outside, an occupant count and release controls. Paid queues, population limits, mid-queue upgrades and saved self-rally are retained. Production admission is separate from external garrison commands, so ordinary military/economic producers do not become general shelters.

Manual release finds distinct free perimeter positions in the correct movement domain, retains blocked units, and follows the current gather/trade/defensive-garrison/ground rally. A full building deploys further recruits outside when possible; a blocked full building preserves its completed paid queue. Conversion/destruction evacuates occupants through the existing policy. Save validation now checks capacity and eligible occupant kinds. Existing authenticated commands and private views cover the feature without new protocol or save fields. Native overflow/admission/release and Dock combat/garrison details remain unvalidated.

Validation: **all 380 local Node checks and all 109 browser cases passed**, along with TypeScript and both production builds. Ten new simulation/data/save cases and one room case cover every producer, payments, population, full/blocked storage, valid land/water release, research/upgrades, rally orders, conversion/destruction, corrupted saves and both private player views. Three new browser cases exercise self-rally by right-click, paid saved production, Train inside/Train outside, phone ship storage/release, and real-time multiplayer production through shared pause/rejoin. The server correctly rejects release commands while the shared match is paused; the live flow resumes before releasing its saved recruit. No payment is repeated.

Normal production verification used prepared starting saves and actual controls without the development API. Desktop Barracks play trained three paid militia inside, retained one occupant plus two partial jobs through Save/Continue, finished and released the three, then trained a fourth outside. Food/gold ended at 800/920 from 1,000 each. Phone Dock play repeated this with three held Fishing Ships, released all into water, then trained a fourth outside; wood ended at 700 from 1,000. Inspected 1440×900 and 390×844 captures show native buildings, units and portraits, saved queue icons and the correct occupancy counters. Both layouts had usable controls/minimaps, no horizontal overflow, runtime/request errors or development API exposure. The production client and authority were rebuilt/refreshed together and health checks passed. Full functional/visual parity remains unfinished.

## Individual garrison portraits and release

The production-garrison checkpoint passed GitHub run 49327595602: 378 Node checks and 105 browser cases passed, with two Node and four browser optional-art skips. Both production builds passed.

Added individual occupant portraits and live health meters to owned buildings, rams and Siege Towers. Clicking, tapping or keyboard-activating a portrait releases that entity alone. Other occupants and paid production remain intact. Building releases use the existing domain-aware free exits and current rally; blocked units stay inside. The phone selection area gains a scrolling row while retaining production and the minimap. Native unit icons are reused when present, with ordinary icon fallbacks when absent.

The release command accepts an optional occupant ID, validated against the authenticated owner, living unit/host and reciprocal garrison relation. Invalid, unrelated, foreign or stale IDs cannot substitute another occupant. Existing retry deduplication, save state and private multiplayer views remain in force. Transport Ships retain destination-based unloading; individual ship passenger controls and native modifier-key/group-release behavior remain gaps. This is functional command-interface work, not a claim of visual or native behavior parity.

Validation: **all 386 local Node checks and 23 affected browser cases passed**, with TypeScript and both production builds. Five new command/save/simulation cases and one room case cover identity, ownership, stale IDs, blocked land/water exits, upgrades, paid queues, land carriers and reconnect/retry privacy. Three new browser cases cover live health and upgrades, keyboard input, full phone garrisons beside a queue, Save/Continue, enemy privacy and missing-art fallback. The live guest case trains two recruits, builds a House for the required population space, reconnects and releases one portrait before releasing the rest. The initial browser run found two test setup errors: missing housing and a fallback route pointed at the wrong asset prefix. Both corrected cases passed separately; application code was unchanged. The full 112-case browser suite was not rerun locally for this checkpoint.

Production inspection found building statistics clipped when the desktop selection panel contained both occupants and production. Occupied panels now use a smaller portrait and suppress the redundant status line while production is queued. Low-height landscape panels place the heading beside the statistics. Added geometry checks at 1440×900, 640×900 and 844×390; the affected layout cases passed after the correction. Client and server builds were refreshed together.

Final normal-production checks passed at 1440×900, 390×844 and 844×390 without the development API. Each started with 20 Castle occupants and one paid partial Longbowman queue, released the last portrait, restored the remaining 19 plus the same queue through Save/Continue, and then released those 19. Resources stayed at 1,000 food, 965 wood, 960 gold and 1,000 stone, retaining the single queue payment. Inspected native-art captures show the complete building statistics, occupant health bars, queue and minimap. All three layouts had no horizontal overflow, runtime errors or failed requests. Full functional and visual DE parity remains unfinished.

## Individual Transport Ship landings

The preceding individual-garrison checkpoint passed GitHub run 49332293645: 384 Node checks and 108 browser cases passed, with two Node and four browser optional-art skips. Both production builds passed.

Transport Ships now expose every passenger as a portrait with health. Select one and choose a reachable shore to unload only that entity. Shift queues individual shore orders; Escape, another command, selection changes and ownership loss cancel target selection. Saved sailing and queued landings retain the passenger ID. At arrival, only that cargo entry is removed, its queued land orders resume, and the ship proceeds to its next order. Blocked shores retain passengers; stale targets cannot unload a replacement; ordinary unload-all and sinking behavior remain intact.

Authenticated commands validate the owned living ship/passenger and their reciprocal cargo relation. Opponent snapshots hide the passenger ID and destination. The shared ownership guard now chooses `id`/`ids` from the command type, fixing a bypass where unrelated extra fields could replace the checked entities. Invalid point checks return a strict boolean. Regression checks cover extra-field attacks, retries, reconnects and private views. Existing saved unload orders without an individual ID retain unload-all behavior.

Validation: all 393 local Node checks passed, including both owners, individual and queued crossings, save restoration, blocked shores, stale targets, sinking, private snapshots, retries, reconnects and injected ownership fields. All 16 affected browser cases passed: 15 transport, garrison, carrier and HUD cases plus the existing live two-browser guest production/rejoin/selective-garrison case. The new individual ship command is covered by the authoritative room tests; it was not exercised through a new two-browser ship UI scenario. TypeScript, client/server production builds and diff checks passed. The full expanded 115-case browser suite was not rerun locally.

Normal production checks passed at 1440×900, 390×844 and 844×390 with live fog of war and no development API. Each selected the last of 20 passenger portraits, sailed toward a shore, restored the same individual order and cargo through Save/Continue, landed that passenger with unchanged health, retained the other 19, and then unloaded the rest. Food, wood, gold and stone remained at 1,000 each. Inspected native-art captures show the ship, shore, selected passenger, retained portraits and minimap. The portraits scroll within their panel; statistics and minimap stay in bounds, with no horizontal overflow, runtime errors or failed requests. The preview serves the refreshed client/server build. Native-DE interaction/timing details and full functional/visual parity remain unvalidated.

## Teuton civilization checkpoint

The preceding individual-transport checkpoint passed GitHub run 49336733130: 391 Node checks and 111 browser cases passed, with two Node and four browser optional-art skips. Both production builds passed. Continued the roster milestone by adding Teutons, their unique Knight line and three Castle technologies, current tree restrictions and native artwork mappings. The implementation now has nine partial civilizations, 87 unit variants and 136 active technologies plus three legacy definitions.

Current DE 188329 help broadens the old Teuton armor list to all infantry and mounted units. Added discounted farms/reseeding, owner-specific Town Center/tower capacity, longer healing range, free Castle-Age research, Ironclad, Crenellations and unit conversion-resistance offsets. Shared capacity and free-research helpers keep normal production, UI, saves and both player seats consistent. Siphons and native garrison/conversion timing remain documented gaps. AI, authenticated purchases, retry deduplication and reconnects include the new content.

Extended existing reference fixtures with pinned Teuton nodes and updated roster-count assertions. The first full Node run exposed those missing ninth-civilization fixtures and old expected counts; after updating their source coverage, all 405 Node checks passed. The three new browser cases pass for paid research/save restoration, phone garrison capacity/release and technology-tree availability. Full browser and normal production verification follow below.

The full local browser suite passed: **118 cases in 13.8 minutes**, with no skips. All 405 Node checks, TypeScript and both production builds pass. Both server and client were refreshed at the existing preview address.

Normal production checks passed at 1440×900, 390×844 and 844×390 with live fog and no development API. Real UI purchases, partial-research Save/Continue and one additional recruit produced five Elite Teutonic Knights, deducting exactly 1,635 food, 400 wood, 880 gold and 400 stone. The damaged upgraded Knight retained 90/110 HP and showed 10/2 armor. Farm auto-reseed showed the discounted 36-wood cost. Each layout displayed the full 25-place Town Center garrison and released the last portrait, retaining exactly the first 24 units. Native-art captures were inspected on desktop and phones: statistics, scrolling portraits and minimap remain inside their panels, with no horizontal overflow, runtime errors or failed requests. The prepared scene's farm click was moved clear of an adjacent Mill roof before the final run; no application change was needed. Full DE functional and visual parity remains unfinished.

## Trade route recovery checkpoint

The preceding Teuton checkpoint passed GitHub run 49344884177: 403 Node checks and 114 browser cases passed, with two Node and four browser optional-art skips. Both production builds passed.

Fixed loss of earned cargo when a trade endpoint disappears. Carts and cogs now return home after losing the partner, choose a reachable alternate home when their own producer is lost, and pay only on arrival. No usable home abandons the cargo; a blocked surviving home waits. Queued orders, cancellation, saved returns, both player seats and authenticated reconnects retain the intended route lifecycle. Empty return trips have a clear status in the HUD. The source is explicitly pre-DE; dock recovery and remaining native details are documented implementation policies, and the gold formula remains provisional.

The focused scenarios initially used integer Dock coordinates instead of the game's half-tile alignment; the browser deletion check initially stopped at its confirmation dialog. Correcting those preparations required no gameplay change. All 415 local Node checks pass. All 19 affected browser cases pass: 17 game/trade cases plus two existing live two-browser production, privacy, pause and reconnect scenarios. The new trade-specific guest scenario has authoritative room coverage; a separate two-browser trade UI scenario was not added. TypeScript, both production builds and diff checks pass. The full expanded 121-case browser suite was not rerun locally.

Normal production checks passed for both carts and cogs at 1440×900, 390×844 and 844×390, with live fog and no development API. Real canvas commands start the route. An Archer destroys the cart's trading partner in combat; the Dock deletion controls remove the cog's original home. Save/Continue retains the earned three gold. Each cart delivers once and stops; each cog delivers to its alternate Dock and is then stopped through the normal controls. Final resources are exactly 1,000 food/wood/stone and 1,003 gold, with three gold recorded as gathered. Native-art captures show the returning payload and completed delivery with statistics/minimap inside their panels, no horizontal overflow, runtime errors or failed requests. The normal native Dock click was adjusted to its visible roof after the initial click missed; no application change was needed. The existing preview serves the refreshed client and authoritative server.


## Town Bell checkpoint

The preceding trade recovery checkpoint passed GitHub run 49348606388: 413 Node checks and 117 browser cases passed, with two Node and four browser optional-art skips. Both production builds passed.

Added Town Center alarm/return controls, capacity-aware nearby defensive shelter allocation, saved work/queue bookmarks, blocked-exit retry and manual overrides. Saves, both owners, private network views and authenticated reconnects retain the behavior. The reference fixture distinguishes older Town Bell notes from implemented policies and unresolved current-DE details.

The live guest browser check exposed stale optional fields in client snapshot reconciliation: the server restored gathering, but the browser retained the removed shelter bookmark. Snapshots now clear omitted fields while preserving unit identity and movement interpolation. A wire-snapshot regression check and the live two-browser recall/rejoin/return/harvest scenario cover the fix. The initial multiplayer test was also corrected to use a visible starting forage bush instead of assuming a tree was in sight.

Validation: all **428 local Node checks and 35 affected browser cases pass**, along with TypeScript, both production builds and diff checks. Coverage includes both owners, shelter allocation and capacity, saved tasks/queues, real resource deposits and resumed gathering, blocked exits, manual overrides, lost targets, malformed saves, authenticated retries/reconnects, private views and cleared client snapshots. The live two-browser guest scenario recalls, reconnects and resumes actual harvesting through the authority. The full expanded 125-case browser suite was not rerun locally.

Normal production checks passed at 1440×900, 390×844 and 844×390 with live fog and no development API. Each used the real Town Center controls to recall 25 Teuton villagers, deposit exactly 50 carried wood once, preserve all work bookmarks and the first worker's queued command through Save/Continue, release all 25 and gather additional wood. Food, gold and stone stayed at 1,000 each. Inspected native-art captures show the full garrison and resumed work; statistics, scrolling portraits and minimap remain in their panels without horizontal overflow, runtime errors or failed requests. The initial prepared scene assigned an unexplored tree; moving the starting workers into sight of it corrected the fixture without changing the application. The existing preview serves the refreshed client and authoritative server.
