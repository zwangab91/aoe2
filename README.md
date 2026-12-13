# Crown & Conquest

An original medieval real-time strategy game for the browser, developed in the `aoe2` repository. Build a settlement, gather resources, advance through three ages, and defeat the rival kingdom across the river.

This project is **not a byte-identical recreation of Age of Empires II**. It uses independently written code, procedural art, and synthesized audio; it does not contain the original game's source, assets, campaigns, branding, or network protocols.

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

See [development progress](docs/PROGRESS.md) for incremental milestones.
