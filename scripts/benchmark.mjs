import { chromium } from '@playwright/test';
import { existsSync } from 'node:fs';

// Advisory rendering benchmark. Start the development server before running.
// Results depend on the browser/host; this is deliberately not a CI threshold.
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto((process.env.RTS_BENCH_URL || 'http://127.0.0.1:3000/') + '?test=1');
  await page.getByRole('button', { name: /^Single Player/ }).click();
  await page.getByRole('button', { name: 'Begin your reign' }).click();
  const result = await page.evaluate(async () => {
    const d = window.__rts;
    if (!d) throw new Error('The benchmark requires the development server with ?test=1.');
    const g = d.game;
    g.state.nodes = []; g.state.terrain.fill(0); g.state.fog.fill(2); g.state.units = []; g.state.ai.nextThink = 1e9; g.rebuildGrid();
    for (let owner = 1; owner <= 2; owner++) for (let i = 0; i < 200; i++) g.addUnit(i % 3 === 0 ? 'crossbowman' : 'pikeman', owner, 35 + owner * 6 + (i % 10) * .6, 40 + Math.floor(i / 10) * .6);
    d.renderer.center({ x: 45, y: 45 }); d.renderer.setZoom(.65);
    await d.renderer.assets.ready;
    for(let i=0;i<30;i++)await new Promise(requestAnimationFrame);
    await d.renderer.assets.settle();
    const gaps = []; let last = performance.now();
    for (let i = 0; i < 120; i++) { await new Promise(requestAnimationFrame); const now = performance.now(); gaps.push(now - last); last = now; }
    gaps.sort((a,b) => a-b);
    return { initialUnits: 400, survivingUnits: g.state.units.length, medianFrameMs: Math.round(gaps[60]), p95FrameMs: Math.round(gaps[114]), gameTime: Math.round(g.state.time), unitSpriteCount: d.renderer.unitSprites.size, assetMode:d.renderer.assets.status, decodedAssetMiB:Math.round(d.renderer.assets.cacheBytes/1024/1024) };
  });
  console.log(JSON.stringify(result));
} finally {
  await browser.close();
}
