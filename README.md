# Crown & Conquest

An original medieval real-time strategy game for the browser, developed in the `aoe2` repository. Build a settlement, gather resources, advance through three ages, and defeat the rival kingdom across the river.

This project is **not a byte-identical recreation of Age of Empires II**. It uses independently written code, procedural art, and synthesized audio; it does not contain the original game's source, assets, campaigns, branding, or network protocols.

![The Borderlands battlefield](docs/screenshots/battlefield.png)

## Play

Select a villager, then right-click berries, trees, gold, or stone. Workers gather and deliver resources. Train villagers at your town center, build houses to grow your population, and advance to the Feudal and Castle Ages. Raise an army and destroy the rival town center **and** keep across the river. Losing all your town centers ends the match.

The opening menu offers Relaxed, Standard, and Veteran opponents. An in-game field guide explains the economy, construction, and combat. Saves and 30-second autosaves are stored in the current browser.

| Control | Action |
| --- | --- |
| Click / drag | Select one unit / a group |
| Shift-click / double-click | Add or remove a unit / select visible units of a type |
| Right-click | Move, gather, build, or attack contextually |
| WASD / arrow keys | Pan the camera |
| Mouse wheel / middle-drag | Zoom / pan |
| Minimap click / drag | Move the camera |
| H / . / Z | Town center / next idle villager / entire army |
| Q / X with units selected | Attack-move / stop |
| Ctrl+1…9 / 1…9 | Assign / recall control group; double-tap to center |
| Shift + building card letter | Place a building with a villager selected |
| Unit card letter | Train at the selected production building |
| Space / Escape / F10 | Pause / cancel a command / menu |
| Ctrl+S | Save the current match |

Touch: tap a unit to select it, then tap a target to command it. Drag the battlefield to pan and use the zoom buttons. Landscape orientation or a larger display is recommended.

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

The current release includes **6 unit types, 12 building types, 4 resources, 3 ages, and 3 military/economy technologies**. It is a single-player vertical slice, not a full commercial-game replacement. See [architecture and limitations](docs/ARCHITECTURE.md) and [incremental development progress](docs/PROGRESS.md).
