# Definitive Edition artwork

The optional local pack contains actual artwork extracted from Age of Empires II: Definitive Edition. It substantially improves the previous procedural battlefield. It does **not** establish pixel-identical fidelity: the main atlas sprites are cropped, scaled to 0.75 and encoded as WebP; terrain uses 32 texels per tile. The construction supplement uses separately cropped WebP exports. The original game executable, native SLD files, original audio and campaign scripts are not included.

## Source and reproducibility

Source: [AoE2 Replays](https://github.com/sk8erlucas/aoe2-replays/tree/88bcd1de957e319d152c08e5caa9065c77d9aa23), pinned commit `88bcd1de957e319d152c08e5caa9065c77d9aa23`, atlas generation `adae443c49fa`. Its [sprite extraction documentation](https://github.com/sk8erlucas/aoe2-replays/blob/88bcd1de957e319d152c08e5caa9065c77d9aa23/tools/sprites/README.md) describes extraction from the installed game. Its [credits](https://github.com/sk8erlucas/aoe2-replays/blob/88bcd1de957e319d152c08e5caa9065c77d9aa23/apps/web/public/images/CREDITS.md) distinguish game artwork from source code.

- `assets/de-source.json` records the source pin, entity-ID mapping, selected terrain, and missing categories.
- `scripts/curate-de-assets.mjs` checks generation compatibility, WebP signatures and SHA-256 integrity against `assets/de-assets.lock.json`. Its construction helper verifies a pinned static archive and extracts only the selected WebP slices; it never executes downloaded code.
- The main selection has **16,734 frames and 377 atlas pages**, with **24 additional construction stages in eight supplemental images**. Together these are **769 source files** including base/color-mask pages, terrain and manifests: **47,591,396 bytes** before the generated subset manifest.
- `public/de-assets/` is deliberately gitignored. Run `npm run assets:de` to reproduce it, then `npm run build`. No API key, game installation or paid generation service is needed.
- In this Cloud environment, Node 24 needs `NODE_USE_ENV_PROXY=1 npm run assets:de` to use the configured network proxy. Normal direct internet connections need no extra variable.
- Re-running verifies cached bytes. An importer/source selection change must deliberately run the affected `node scripts/curate-de-assets.mjs --update-lock` or `node scripts/curate-de-ui.mjs --update-lock` after review; unexpected source file hashes still fail.

Downloaded artwork is served locally from the same origin as the game. If the pack or an individual page is unavailable, the game retains its original fallback rendering. The normal CI workflow does not download Microsoft art; optional installed-pack tests run in the workspace where it is available.

## Coverage and rendering

| Category | Implemented | Remaining gap |
| --- | --- | --- |
| Buildings | The 24 sprite-based building types, plus farm terrain; age and architecture selection for all twelve supported civilizations; tower/wall upgrades; Town Center subparts; house variants; three native construction stages for nine types | Remaining construction/destruction sequences, native stage thresholds, gate opening animation, animated windmill/special effects |
| Units | All 95 ordinary roster types; packed/unpacked trebuchets; male/female villagers; available directional idle, walk and attack frames; worker task/carry animation | King and campaign commander; full animation timing, missing ship attack/movement sequences, death frames and projectile fidelity |
| Ships | Hulls and independently anchored, direction-dependent sail layers | Full wake, explosion and fire effects |
| Terrain/resources | Grass, dirt, beach, water, farm textures; trees/stumps, berries, mines, sheep, boar, deer, relics, fish | Native resolution, elevation, original terrain blending and all biomes |
| Interface | Original DE unit, building, technology, resource and age icons in a compact HUD and connected technology tree; menu scene composed from DE sprites | Original HUD frames, command/stance icons, original menus/campaign map art, fonts and exact layout |

The scene composition, UI and Loire campaign map remain independently drawn. The King and commander continue using explicit original fallback artwork; no unrelated DE sprite is silently relabeled as either character. Missing assets are recorded in the source manifest. The renderer also keeps original fallback art usable when the entire optional pack is absent.

## Interface artwork and HUD

The separate UI pack comes from [Siege Engineers’ AoE2 Tech Tree](https://github.com/SiegeEngineers/aoe2techtree/tree/e56728e76b7d08301fba7b18d5f16bc8554c109a), pinned to `e56728e76b7d08301fba7b18d5f16bc8554c109a`. `assets/de-ui-source.json` records 283 role mappings; `assets/de-ui.lock.json` pins 229 files (217 unique images and twelve civilization reference trees), totaling 1,932,529 bytes. `npm run assets:ui` imports only this pack; `npm run assets:de` imports both packs. Files remain in gitignored `public/de-ui/` and are served locally.

Image filenames use the source tree's **picture index**, not its game entity ID: Villager 83 uses `img/Unit/15.png`; Town Center 109 uses `img/Building/28.png`; Loom 22 uses `img/Tech/6.png`. The recorded node-to-picture mapping prevents accidentally displaying a different unit or technology. Unit upgrades use their upgraded unit portrait; shared Warships and Heavy Warships research uses its dedicated DE technology icon. Fire Galley, Demolition Raft, Fishing Lines, Gillnets, both hull technologies, Mounted/Heavy Mounted Crossbowmen and the added land research are mapped from the same pinned tree. Battering Ram uses entity 1258 in both the data and world-art source. The legacy Bearded Axe technology is absent from the pinned current DE tree and uses an explicitly documented generic unique-technology crown; Cannon Galleon's legacy unlock uses its unit portrait. King and the original commander retain fallback portraits. The paper texture is the source's `bg_aoe2_hd_paper.jpg`, not an assertion that the original DE HUD texture has been located.

The HUD uses a compact wood/food/gold/stone/population strip, commands at bottom left, parchment selection details, a right-hand minimap, collapsed objectives and a small player list. Narrow portrait screens keep the commands and minimap side by side, with selection below. Icon commands expose names, costs, prerequisites and hotkeys through hover/focus tooltips and accessible labels. Locked commands retain disabled behavior. Queue cancellation and scrolling to later commands remain available. Locally drawn stance/formation glyphs and CSS stone frames are still approximations; the main menu and technology-tree arrangement are not exact DE reproductions.

The global production queue and full group-selection grid reuse these same unit/technology icons. They add live progress, queue counts, population/exit-block indicators and individual health bars; no new image files or artwork receipts are required. Queue layout is currently one active job per building, without a claim that every DE grouping, ordering or input detail has been reproduced.

Further frame curation inspected [Fishy UI](https://github.com/RichardEpure/aoe2de-ui-mod/tree/38d8c2484596a5d45d9805f4669c3bb6e0b4dc93): its own metadata says it centers and makes the interface transparent. Its inspected panel PNGs are visibly modified, so they were not admitted as original DE frames. [AoeWorld's native-interface inventory](https://github.com/Anko59/AoeWorld/blob/1b64bbd7d1667cfbbf0e60ba68ac121e9f0ea1f1/docs/assets/interface.md) identifies original DE panel/action source paths, but keeps those pixels exclusively in private ignored packs; it does not provide a public frame archive. Native HUD frames, command icons, fonts and menu painting remain unresolved assets.

`src/ui/de-ui.ts` loads the optional manifest and falls back per image if any download is missing. Browser coverage checks portrait/landscape layouts, queues, tooltips, late palette entries, minimap camera input and a missing-pack run. Artwork integrity tests verify the full receipt. No screenshot comparison against a matching DE game capture has established pixel parity.

## Attribution and rights status

Age of Empires II: Definitive Edition artwork is © Microsoft Corporation. The upstream project's MIT license applies to its code, **not** to Microsoft's artwork. Upstream cites Microsoft's Game Content Usage Rules; its legal notes explicitly say they have not been independently verified. This project has not established a redistribution license for an independent clone. Public download availability is not a grant of rights.

For that reason, raw artwork is kept out of this repository. A local build containing the optional pack includes `de-assets/CREDITS.txt`, `de-ui/CREDITS.txt`, and a Credits screen identifying Microsoft and the upstream source, and stating that Microsoft does not endorse the project. These notices are attribution, not a claim that permission has been verified. A build distributed with the pack needs its own rights review.

## Verification boundary

Installed-pack tests verify every downloaded file against the lock, the generated manifest hash, and frame/page references. Chromium checks render the imported sprites, distinguish team-color outputs, select a Castle through its actual visible silhouette, and verify that missing assets preserve a working game. The battlefield was visually inspected at standard and Castle Age with the real pack. These checks prove integration, not artistic equivalence or original-game rule parity.

Fortified Gate (DE ID 488) is included alongside Gate 487. Fortified Wall research changes the in-world gate artwork; this adds four referenced frames using already curated atlas pages. The gate command portrait still uses the base Gate icon.

Spanish curation adds civilization 14 and units 771, 773 and 775 from the same atlas pin. The current Spanish technology tree confirms portrait indices 106 (Conquistador), 489 (Elite Conquistador), and 107 (Missionary); Inquisition/Supremacy use the source unique-technology crowns. Older installed packs that lack the Spanish subset keep their procedural fallback without crashing. Tests exercise that partial-pack case as well as installed hashes and normal rendering. On a Node 24 environment that requires an outbound proxy, run the importers with `node --use-env-proxy scripts/curate-de-assets.mjs` and `node --use-env-proxy scripts/curate-de-ui.mjs`.

Dromon curation adds entity 1795 from the same pinned atlas, with its directional idle/walk/attack frames. The Byzantine reference tree maps it to portrait 406; Warwolf and Greek Fire map to the Imperial/Castle unique-technology crowns (107/33). These additions use the existing optional packs and rights boundaries. Fire projectiles use an explicitly original procedural effect; native projectile art and firing sequence remain unresolved.


Hulk (2626), War Hulk (2627) and Carrack (2628) use the same pinned optional atlas source. Each has sixteen directional idle frames with separately anchored sail layers shared through the existing adapter; this export does not provide their native movement/attack/death sequences. Their current tree portrait indices are 566, 565 and 567. These are additional mappings and locked static files, not a newly claimed right to redistribute Microsoft art. World fallback hulls and flying bolt glyphs remain independently drawn; exact DE projectile/HUD appearance is still absent.

Celt architecture uses civilization 13 in the same pinned world atlas. Woad Raider (232) and Elite Woad Raider (534) have eight-direction idle, walk and attack entries; their tree portrait indices are 47 and 475. Stronghold and Furor Celtica use the pinned unique-technology crown icons. The added tree is `CELTS.json`; the importer receipts retain its source hash. These resized exports still lack native resolution and death/construction animation.


Goth curation adds civilization 3 and Huskarl/Elite Huskarl world sprites (41/555) from the same atlas pin. The current Goth tree supplies portraits 50/478 and Anarchy/Perfusion crown icons. Source and receipt files include the complete hashed Goth tree. The same unit portraits serve Castle and Barracks production; no separate artwork is needed for the alternate producer. Native resolution, complete animations and original HUD frame textures remain outside this pack.

Aztec curation adds civilization 15, the Eagle line (751/753/752), and Jaguars (725/726) from the same atlas generation. The current Aztec tree supplies portraits 109/148/149 and 110/486, plus the age-appropriate Atlatl/Garland Wars crowns. The tree file has Git blob `f9048708275919fb021ef3ddea880635f69b303b`; its SHA-256 is retained in the scoped gameplay fixture. The import reused 538 world source files and downloaded 53 additional files, then reused 190 UI files and downloaded six more. The Microsoft art remains outside Git; all receipts and mappings are committed.

Monastery research curation adds the pinned Devotion (picture 131) and Heresy (108) icons from the existing Aztec tree reference. The UI importer downloaded these two images and reused all 196 prior files; battlefield assets are unchanged.

Xolotl curation adds unit 1570 from the same pinned world atlas, including its idle, walk and attack frames for each supported civilization’s converted-unit rendering. The importer reused 591 files and downloaded six new page/mask files. The older DE record identifies portrait 351, but that image is absent from the pinned UI repository. Its HUD/tree portrait therefore renders the native world sprite through the existing portrait fallback, with original procedural art only when the optional atlas is unavailable. No other unit’s icon is substituted; the missing native portrait is recorded in the UI manifest. UI file and role counts are unchanged.


Catapult Galleon curation adds entity 2633 and current portrait 591 from the existing pins. The world export has sixteen directional idle hulls and separately anchored sail layers, reusing the ship adapter. Two page/mask files and one UI image were downloaded; 597 world and 198 UI files were reused. Native movement, firing/death sequences and projectile artwork are absent from this export. The moving stone effect and fallback siege hull remain independently drawn.


Japanese curation adds architecture civilization 5 and Samurai/Elite Samurai sprites 291/560 from the same pinned atlas generation, with directional idle, walk and attack frames. The pinned Japanese tree maps their portraits to 44/483 and Yasama/Kataparuto to the existing age-specific unique-technology crowns. The elite technology uses the elite portrait. The importer downloaded 35 world files and three UI files (two portraits and the tree), reusing the prior 599 world and 199 UI files. Native charged movement animation, original resolution and HUD/menu frame art remain outside this coverage.


Palisade Gate curation adds building 792 and picture-index 44 from the existing pins. Two additional frames provide native posts and a central panel across all eight supported architecture mappings. Existing atlas pages already contain both frames, so all 634 world files were reused; one UI portrait was downloaded. Open gates omit the central panel using the shared gate adapter. Native opening animation, rotation and multipart footprints remain unimplemented.


The animal-carcass extension uses the same source commit and atlas generation. DE 147949 unit associations identify deer 65 → carcass 43, boar 48 → carcass 356, and sheep 594 → carcass 595; the newer primary tech-tree source omits wildlife. The corresponding three atlas pages contain 48 static frames, adding four WebP files (including a sheep player-color mask) and 32,322 bytes. The existing importer admits only static JSON/WebP, checks previously locked bytes, validates resource/frame references, and records the added file hashes. Raw art remains gitignored.

The renderer selects living or carcass frames from HP, keeps their click masks consistent, omits exhausted carcasses and tints sheep by owner. The procedural fallback also has grounded carcass poses. These are static remains: original death transitions, walk/run cycles, decay-stage animation and native-resolution fidelity remain unfinished.


Sheep walking curation reads unit 594 from the pinned British civilization metadata (`civs/1.json`), with eight idle headings and three walking frames for each heading. The metadata is shared for sheep irrespective of the player's civilization. The existing Gaia entries alone supplied only static poses. Adding the walk subset imports 24 frames, one page and two WebP files (18,304 bytes), including the player-color mask. `tests/fixtures/de-sheep-animation-reference.json` records the source metadata hash, ordered frames and limitations. Previously locked bytes are unchanged; raw art remains gitignored.

Living sheep use their actual movement heading and game time to choose a pose. Stopped or blocked sheep retain an idle facing, and paused game time freezes their walk cycle. Selection uses the displayed frame; a bounded frame cache shares equivalent poses. Old packs without the new animation table retain their existing static artwork. Without the optional pack, original procedural sheep turn left/right and animate their legs. The eight-heading, three-frame export and chosen 0.11-second cadence do not establish native animation or pixel equivalence. Boar/deer walking and full death transitions remain absent.

Siege Tower artwork uses unit 1105 from the same pinned replay export for all eight supported civilizations. This adds 48 directional idle/walk/attack frames across three pages (six base/mask files, 370,766 bytes). The UI portrait is `img/Unit/212.png` (2,820 bytes) from the pinned DE tree. Native bridge deployment timing and loaded/crossing visual states remain unvalidated; the ordinary movement renderer and an original timber-tower fallback are used.

### Varangian Guard artwork

The existing pinned world source supplies unit IDs 2703/2704 for both Guard variants in all eight civilization atlases, including converted units. This extension adds 96 directional idle/walk/attack frames across six pages (12 image files, 159,898 bytes). The current technology-tree source maps unit portraits 902/903 and reuses the Elite portrait for its research button, adding two files and 4,667 bytes. Both receipts retain exact source revisions and hashes. Native animation timing remains unvalidated; the no-pack renderer uses a separate original axe-and-shield fallback.

Arrowslits and Parthian Tactics use current DE technology picture indices 119 and 111. Their two additional pinned UI files add 5,377 bytes; the world atlas is unchanged.

### Terrain composition

The grass atlas is projected as a continuous repeating ground layer. Other terrain and farm tiles sample neighboring texels into their borders instead of stretching each tile, avoiding black cracks between cached diamonds. Fog traces region boundaries, including holes and diagonal contacts, and composites each region once after the ground. These renderer changes require no new artwork or source receipts. Native terrain resolution, biome coverage, elevation and DE blending remain unfinished.

Coinage and Banking use technology IDs 23/17 and native picture indices 7/3 from the same DE 188329 UI source. The reviewed lock update adds two PNGs totaling 5,013 bytes; the UI subset now contains 254 roles, 210 files and 1,483,567 bytes. No world artwork or previously locked source bytes changed, and downloaded artwork remains outside Git.

Spies and the Regicide Treason command share native technology 408 / picture 19 from the same pinned UI tree. One new PNG adds 2,957 bytes and one role mapping; all previously locked file hashes are unchanged. The blinking minimap X is drawn by the browser, with provisional timing rather than imported native UI animation.

## Construction supplement

[Extra sprites for AoE2 Companion](https://github.com/robfulcher321-cloud/Extra-sprites-for-aoe2-companion/tree/e078f454818fad0dc7149b222f445652ad7ac927) supplies `packs/buildings.aoe2pack`, pinned to commit `e078f454818fad0dc7149b222f445652ad7ac927`. The 13,901,268-byte archive has SHA-256 `3e4c5f00efa943cbae4a0772950e5fcd37df4cfc56de732176dba0c23113867e`. Its public exporter describes extraction from an installed DE game, but does not record the game build. Its ownership notice attributes the artwork to Microsoft / World's Edge; permission for redistribution by this project remains unverified.

`assets/de-construction-source.json` records the archive/header hashes, source keys, unit IDs, slice offsets, image hashes and anchored frame rectangles. `scripts/curate-construction.mjs` verifies the archive before reading its JSON header and selecting nine construction mappings. It admits eight unchanged WebP images totaling 591,776 bytes. Tower tiers and Bombard Towers share one image. Only this subset is served from `public/de-assets/construction/`; the full archive is a temporary cache outside the served directory. Existing source-file hashes remain unchanged, and the lock records the supplement separately from the original atlas generation.

The renderer uses the source's 96-pixel tile scale and frame anchors. Progress selects three stages at one-third intervals, then the normal completed building; these thresholds are a browser policy pending native measurement. Stages are cached separately and also drive pixel selection. Remembered enemy foundations use their saved progress, so hidden completion does not reveal itself. A missing supplement, missing image, or older pack retains procedural scaffold rendering. Farms and fish traps keep their terrain/platform presentation. Town Centers, Houses, Blacksmiths, Monasteries, Wonders, Docks, walls and other unmapped types do not gain native construction art from this supplement. King and commander artwork remain unresolved.

## Teuton artwork

Teuton architecture uses civilization 4 in the same pinned replay atlas. Unit IDs 25/554 supply Teutonic Knight/Elite Teutonic Knight directional sprites, including when converted. The current DE tree maps their portraits to picture indices 45/477, Ironclad to 33 and Crenellations to 107; the Elite research reuses the Elite portrait. The reviewed world lock adds 98 selected frames and six pages, bringing the main subset to 15,818 frames and 333 pages. Construction retains its separately pinned nine-building supplement. All 679 source files total 43,374,479 bytes; the interface pack has 260 roles and 214 files totaling 1,593,294 bytes. Source commits remain unchanged. Original fallback art remains available; native resolution, complete animations and exact architectural construction stages are still not established.

## Fire technology icons

The same pinned current-DE tree supplies Siphons picture index 40 and Incendiaries picture index 143. The importer adds two UI roles and two image files; the current interface subset contains 262 roles, 216 files and 1,598,473 bytes, with pack SHA-256 `51316c5ea29a59d7ede5020705cc1986011a055f65524607d4d511d4c98e6f57`. World artwork and its receipts are unchanged. These are research icons only: the native charged projectile, sinking explosion and associated sounds are not imported. Downloaded artwork remains outside Git.


## Huns architecture and Tarkan portraits

Huns use civilization 17 in the existing pinned replay atlas; Tarkans and Elite Tarkans use unit IDs 755/757, with Stable aliases resolved to the same art. The current tree supplies portraits 105/487; Elite research reuses the Elite portrait, and Marauders/Atheism use technology pictures 33/107. The world importer verified its cached files and admitted 23 additional main-source files. At this checkpoint, including the unchanged eight construction images, the lock contained 702 files totaling 44,440,013 bytes, with 16,109 main frames and 344 pages. Its pack SHA-256 is `1d466571e0f5d2b689a21e21919be7706b361b8205f200e349ab7f904b57353b`.

The UI importer admitted two new portraits and the HUNS reference tree; the other research images were already present. Its 267 roles use 219 files (209 images and ten trees), totaling 1,705,720 bytes; pack SHA-256 is `f733f88c23c7262cf42e1becca64589a1490c4eb57f415badda47afb3b1ccaf9`. Source pins and optional-art boundaries are unchanged. The exported frames are resized; native-resolution rendering, complete animation sequences, HUD textures and sound remain incomplete. Downloaded artwork stays outside Git.


### Nomad scouting Horse artwork

The same pinned replay export supplies 16 static Horse poses under Gaia unit 1869 (the older generic Horse 814 shares those frames). `gaiaUnits` keeps this untrainable scouting unit separate from the 87 ordinary animated unit mappings. The importer includes those poses and their extra atlas page; the renderer also uses the world sprite for the selected Horse portrait. The source has no walking sequence for this Horse in its civilization-unit exports. Exact heading order and native animation timing remain unvalidated; the original procedural Horse remains the fallback.

The world lock now contains **703 files / 44,463,771 bytes**, with **16,125 main frames / 345 atlas pages** and the unchanged eight construction images. Pack SHA-256: `9aee050b7a70c026c7eca022d8fe4889e9ffee4f27515ee614610d64a403eb16`. The importer downloaded one additional image and verified the other main-source files. Unit icon 112 returns 404 at the pinned technology-tree export, so no replacement icon was claimed as native. The original Horse glyph remains in group/command fallbacks; UI receipts and their 267 roles / 219 files remain unchanged. `tests/fixtures/de-nomad-bonuses-reference.json` records the static frame IDs and manifest checksum separately from the older gameplay data. Raw artwork remains outside Git.


### Vikings architecture, Berserks and Longships

Vikings use civilization 11 in the existing replay export. Berserks/Elite Berserks map to units 692/694; Longships/Elite Longships map to 250/533. The imported civilization subset also covers the regional Varangian Guard and Catapult Galleon branches already present in the game. No replacement image is labeled as an original DE asset.

The world receipt contains **742 files / 46,755,953 bytes**, including the unchanged construction supplement, with **16,540 main frames / 364 atlas pages**. Pack SHA-256: `25a39b22a9e32954cf1022bbf3241c0479c406327cf9434d0850cfa2c3999c70`. This adds 39 source files to the previous selection; rerunning verifies the cached bytes.

The current technology-tree source provides Berserk portraits 38/485 and Longship portraits 40/474. Elite research reuses the Elite portraits; Chieftains/Bogsveigar use technology images 33/107. The UI receipt now maps **275 roles to 224 files**, totaling **1,820,640 bytes**, including the added VIKINGS tree. Pack SHA-256: `4afb6bbc061c51c220dd3b2121436cc48766c5387faf8ec185167a640668e66b`. Four new portraits and one tree were downloaded. All pins and raw-art exclusions remain unchanged; native resolution, complete animation/event timing, interface textures and original audio remain incomplete.


### Mongol architecture, Mangudai and Steppe Lancers

Mongols use civilization 12 in the existing pinned replay export. Mangudai/Elite Mangudai map to units 11/561; Steppe Lancers/Elite Steppe Lancers map to 1370/1372. Their idle, walk and attack references use the same optional atlas pipeline and source pin. The expanded receipt has **769 files / 47,591,396 bytes**, **16,734 main frames / 377 atlas pages**, and the unchanged construction supplement. Pack SHA-256: `61ddcea29f044cec64e5b43b0011a7fc74dfb7780da8693d02a3ed81f0fe96a3`.

The current technology-tree source supplies Mangudai portraits 42/484 and Steppe Lancer portraits 273/274. Elite research uses the corresponding Elite portrait; Nomads/Drill use research pictures 33/107. The importer adds four portraits and the MONGOLS tree, for **283 roles / 229 files / 1,932,529 bytes**. Pack SHA-256: `5606700b2e388f17d28bd410bb299b5126c8484e56ea2553645da04960a9cd08`. Old files remain hash-verified. The first world-import run correctly required an explicit selection-lock update; the reviewed mappings were then admitted with `--update-lock`. Resized export limits, absent native frame textures/audio and raw-art exclusions remain unchanged.
