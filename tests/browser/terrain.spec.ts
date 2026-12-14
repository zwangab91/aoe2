import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
const source = JSON.parse(readFileSync('assets/de-source.json', 'utf8'));

// A constant texture makes transparent tile cracks and overlapping fog edges
// measurable without depending on the separately installed native artwork.
for (const dpr of [1, 2]) test(`terrain stays opaque and fog stays uniform at fractional zoom, DPR ${dpr}`, async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 960, height: 720 }, deviceScaleFactor: dpr });
  const page = await context.newPage(), errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const textures = Object.fromEntries(['g_grs', 'g_ds3', 'g_wtr', 'g_bch', 'g_fm1'].map(key => [key, ['terrain/constant.svg', 16, '#78a050']]));
  await page.route('**/de-assets/pack.json', route => route.fulfill({ json: {
    version: 1, generation: source.generation, tilePx: 128, pages: {}, frames: {},
    civilizations: Object.fromEntries(Object.keys(source.civilizations).map(civ => [civ, { units: {}, buildings: {} }])),
    gaia: {}, fish: {}, villagers: { male: {}, female: {} },
    terrain: { tilePx: 32, textures },
  } }));
  await page.route('**/terrain/constant.svg', route => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><path fill="#78a050" d="M0 0h512v512H0z"/></svg>' }));
  try {
    await page.goto('/?test=1');
    await page.getByRole('button', { name: /^Single Player/ }).click();
    await page.getByRole('button', { name: 'Begin your reign' }).click();
    await page.keyboard.press('Space');
    const result = await page.evaluate(async () => {
      const { game: g, renderer: r } = (window as any).__rts;
      g.state.units = []; g.state.buildings = []; g.state.nodes = []; g.state.rememberedBuildings = [];
      g.state.effects = []; g.state.projectiles = []; g.state.terrain.fill(0); g.state.fog.fill(2);
      r.center({ x: 48.125, y: 48.375 });
      const options = { selected: new Set(), hover: null, showHealth: false, placement: null, drag: null, marker: null };
      for (let i = 0; i < 3; i++) { r.draw(g, options, 0); await r.assets.settle(); }
      const ranges: { zoom: number; fog: number; min: number; max: number }[] = [];
      for (const zoom of [.55, .73, 1, 1.37, 1.65]) for (const fog of [2, 1, 0]) {
        r.zoom = zoom; g.state.fog.fill(fog); r.draw(g, options, 0);
        const pixels = r.ctx.getImageData(8, 8, r.canvas.width - 16, r.canvas.height - 16).data;
        let min = 255, max = 0;
        for (let i = 1; i < pixels.length; i += 4) { min = Math.min(min, pixels[i]); max = Math.max(max, pixels[i]); }
        ranges.push({ zoom, fog, min, max });
      }
      // A known neighbor's overlap must not expose the interior of an unseen tile.
      for (let y = 0; y < g.state.size; y++) for (let x = 0; x < g.state.size; x++) g.state.fog[y * g.state.size + x] = x < 48 ? 0 : x < 52 ? 1 : 2;
      r.zoom = 1; r.center({ x: 50, y: 48 }); r.draw(g, options, 0);
      const samples = [47.5, 49.5, 52.5].map(x => {
        const p = r.worldToScreen(x, 48.5), scale = r.canvas.width / r.width;
        return r.ctx.getImageData(Math.round(p.x * scale), Math.round(p.y * scale), 1, 1).data[1];
      });
      const incorrect: { pattern: string; x: number; y: number; actual: number; expected: number }[] = [];
      for (const pattern of ['holes', 'diagonals']) {
        for (let y = 0; y < g.state.size; y++) for (let x = 0; x < g.state.size; x++) g.state.fog[y * g.state.size + x] = pattern === 'diagonals' ? (x + y) % 3 : x === 50 && y === 48 ? 2 : x === 48 && y === 48 ? 0 : 1;
        r.draw(g, options, 0);
        for (let y = 46; y <= 50; y++) for (let x = 46; x <= 52; x++) {
          const p = r.worldToScreen(x + .5, y + .5), scale = r.canvas.width / r.width;
          const actual = r.ctx.getImageData(Math.round(p.x * scale), Math.round(p.y * scale), 1, 1).data[1];
          const expected = [0, 90, 160][g.state.fog[y * g.state.size + x]];
          if (actual !== expected) incorrect.push({ pattern, x, y, actual, expected });
        }
      }
      return { ranges, samples, incorrect, failed: r.assets.failedCount, sprites: r.sprites.size };
    });
    for (const range of result.ranges) {
      const expected = range.fog === 2 ? 160 : range.fog === 1 ? 90 : 0;
      expect(range.min, JSON.stringify(range)).toBeGreaterThanOrEqual(expected - 1);
      expect(range.max, JSON.stringify(range)).toBeLessThanOrEqual(expected + 1);
    }
    expect(result.samples).toEqual([0, 90, 160]);
    expect(result.incorrect).toEqual([]);
    expect(result.failed).toBe(0); expect(result.sprites).toBeLessThan(320); expect(errors).toEqual([]);
  } finally { await context.close(); }
});
