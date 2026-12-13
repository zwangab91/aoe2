# Definitive Edition artwork

The optional local pack contains actual artwork extracted from Age of Empires II: Definitive Edition. It substantially improves the previous procedural battlefield. It does **not** establish pixel-identical fidelity: the upstream sprites are cropped, scaled to 0.75 and encoded as WebP; terrain uses 32 texels per tile. The original game executable, native SLD files, original audio and campaign scripts are not included.

## Source and reproducibility

Source: [AoE2 Replays](https://github.com/sk8erlucas/aoe2-replays/tree/88bcd1de957e319d152c08e5caa9065c77d9aa23), pinned commit `88bcd1de957e319d152c08e5caa9065c77d9aa23`, atlas generation `adae443c49fa`. Its [sprite extraction documentation](https://github.com/sk8erlucas/aoe2-replays/blob/88bcd1de957e319d152c08e5caa9065c77d9aa23/tools/sprites/README.md) describes extraction from the installed game. Its [credits](https://github.com/sk8erlucas/aoe2-replays/blob/88bcd1de957e319d152c08e5caa9065c77d9aa23/apps/web/public/images/CREDITS.md) distinguish game artwork from source code.

- `assets/de-source.json` records the source pin, entity-ID mapping, selected terrain, and missing categories.
- `scripts/curate-de-assets.mjs` downloads static JSON/WebP only, checks generation compatibility and WebP signatures, extracts the referenced frame subset, and checks SHA-256 integrity against `assets/de-assets.lock.json`.
- The current selection has **12,641 frames, 220 atlas pages, and 441 source files** including base/color-mask pages, terrain and manifests: **31,029,715 bytes** before the generated subset manifest.
- `public/de-assets/` is deliberately gitignored. Run `npm run assets:de` to reproduce it, then `npm run build`. No API key, game installation or paid generation service is needed.
- In this Cloud environment, Node 24 needs `NODE_USE_ENV_PROXY=1 npm run assets:de` to use the configured network proxy. Normal direct internet connections need no extra variable.
- Re-running verifies cached bytes. An importer/source selection change must deliberately use `-- --update-lock` after review; unexpected source file hashes still fail.

Downloaded artwork is served locally from the same origin as the game. If the pack or an individual page is unavailable, the game retains its original fallback rendering. The normal CI workflow does not download Microsoft art; optional installed-pack tests run in the workspace where it is available.

## Coverage and rendering

| Category | Implemented | Remaining gap |
| --- | --- | --- |
| Buildings | The 23 sprite-based building types, plus farm terrain; age and architecture selection for Britons, Franks and Byzantines; tower/wall upgrades; Town Center subparts; house variants | Original construction/destruction sequences, gate opening animation, animated windmill/special effects |
| Units | All 56 ordinary roster types; packed/unpacked trebuchets; male/female villagers; directional idle, walk and attack frames; worker task/carry animation | King and campaign commander; full animation timing, death frames and projectile fidelity |
| Ships | Hulls and independently anchored, direction-dependent sail layers | Full wake, explosion and fire effects |
| Terrain/resources | Grass, dirt, beach, water, farm textures; trees/stumps, berries, mines, sheep, boar, deer, relics, fish | Native resolution, elevation, original terrain blending and all biomes |
| Interface | Portraits composed from real sprites; menu scene composed from DE buildings and troops; connected technology-tree layout | Original DE interface textures, portrait icons, menus, campaign map art and typography |

The scene composition, UI and Loire campaign map remain independently drawn. The King and commander continue using explicit original fallback artwork; no unrelated DE sprite is silently relabeled as either character. Missing assets are recorded in the source manifest. The renderer also keeps original fallback art usable when the entire optional pack is absent.

## Attribution and rights status

Age of Empires II: Definitive Edition artwork is © Microsoft Corporation. The upstream project's MIT license applies to its code, **not** to Microsoft's artwork. Upstream cites Microsoft's Game Content Usage Rules; its legal notes explicitly say they have not been independently verified. This project has not established a redistribution license for an independent clone. Public download availability is not a grant of rights.

For that reason, raw artwork is kept out of this repository. A local build containing the optional pack includes `de-assets/CREDITS.txt` and a Credits screen identifying Microsoft and the upstream source, and stating that Microsoft does not endorse the project. These notices are attribution, not a claim that permission has been verified. A build distributed with the pack needs its own rights review.

## Verification boundary

Installed-pack tests verify every downloaded file against the lock, the generated manifest hash, and frame/page references. Chromium checks render the imported sprites, distinguish team-color outputs, select a Castle through its actual visible silhouette, and verify that missing assets preserve a working game. The battlefield was visually inspected at standard and Castle Age with the real pack. These checks prove integration, not artistic equivalence or original-game rule parity.
