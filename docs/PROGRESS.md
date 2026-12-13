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
