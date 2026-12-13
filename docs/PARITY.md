# Functional parity workstream

The user's goal is functional parity with Age of Empires II, with visual fidelity secondary. The first Crown & Conquest release is a prototype, not completion of that goal.

## Reference and evidence

The provisional baseline is classic **Age of Empires II: The Conquerors**. A user-specified edition/build supersedes this assumption. Generic rules and numbers should be cross-checked against documented game data; modern Definitive Edition changes must not silently be described as classic parity. The public [Siege Engineers tech-tree project](https://github.com/SiegeEngineers/aoe2techtree) is a secondary reference, with its [HD 5.8 snapshot](https://github.com/SiegeEngineers/aoe2techtree/tree/b78805ea84d4728066ef4aaf49dc5071c11d24b4) useful for identifying pre-DE structures. It is not an authoritative Conquerors 1.0c fixture.

No proprietary game executable, artwork, sound, or campaign is included. Procedural art is temporary while functional systems are developed. Numerical and behavioral tests prove the behavior of this implementation; they do not by themselves prove equivalence to the original game.

## Coverage at the start of this workstream

| Area | Existing state | Required work |
| --- | --- | --- |
| Opening and economy | Prefabricated village; arbitrary costs and accelerated gathering | Standard start, correct prices/timings, livestock/hunting, finite farms, reseeding, drop-off rules |
| Ages and research | Three ages, five independent technologies | Four ages, building requirements, chained upgrades, unit-line upgrades, complete technology tree |
| Military | Six units with simplified damage | Infantry/cavalry/ranged/counter lines, separate melee/pierce armor, bonuses, siege behavior, projectiles |
| Orders | Move, gather, build, attack, attack-move, stop | Queued waypoints/tasks, patrol, guard/follow, stances, formations, repair, garrison/ungarrison, deletion |
| Construction | Twelve buildings | Walls/gates, wall drawing, market, monastery, siege workshop, university, docks, wonder, repair/cancellation |
| Civilizations | Two cosmetic factions | Classic civilization roster, bonuses, restrictions, unique units and technologies |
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
