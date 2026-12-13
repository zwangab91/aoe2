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

## Explicit limits

This is a compact original RTS. Multiplayer, historical campaigns, multiple civilizations, mod support, and compatibility with Age of Empires II saves or assets are outside this initial implementation.
