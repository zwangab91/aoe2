import { test, expect, type Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';

async function settle(page: Page) {
  await page.evaluate(async () => { const a = (window as any).__rts.renderer.assets; await new Promise(requestAnimationFrame); await a.settle(); await new Promise(requestAnimationFrame); });
}
async function advance(page: Page, dt = .12) { await page.evaluate(dt => (window as any).__rts.game.tick(dt), dt); await settle(page); }
async function sample(page: Page, id: number, owner?: number) {
  return page.evaluate(({ id, owner }) => {
    const d = (window as any).__rts, g = d.game, n = g.get(id), node = owner === undefined ? n : { ...n, owner }, sprite = d.renderer.resourceSprite(node, g.state.time);
    const hash = (data: Uint8ClampedArray) => { let value = 0; for (const byte of data) value = (Math.imul(value, 31) + byte) >>> 0; return value; };
    const p = d.renderer.worldToScreen(n.x, n.y);
    return { hash: hash(sprite.getContext('2d').getImageData(0, 0, sprite.width, sprite.height).data), screen: hash(d.renderer.ctx.getImageData(Math.floor(p.x - 25), Math.floor(p.y - 35), 50, 50).data), frame: d.renderer.assets.resourceFrame(node, g.state.time), moving: n.sheepMotion?.moving, facing: n.sheepMotion?.facing, time: g.state.time };
  }, { id, owner });
}
async function selectSheep(page: Page, id: number) {
  await settle(page);
  const p = await page.evaluate(id => {
    const d = (window as any).__rts, n = d.game.get(id), p = d.renderer.worldToScreen(n.x, n.y), canvas = document.querySelector('#world')!, box = canvas.getBoundingClientRect();
    for (let y = -35; y < 12; y += 2) for (let x = -30; x < 30; x += 2) if (document.elementFromPoint(box.x + p.x + x, box.y + p.y + y) === canvas && d.renderer.hitTest(d.game, p.x + x, p.y + y)?.id === id) return { x: box.x + p.x + x, y: box.y + p.y + y };
    throw Error('Moving sheep has no selectable pixel');
  }, id);
  await page.mouse.click(p.x, p.y); await expect(page.locator('#selection-content h2')).toHaveText('Sheep');
}
async function move(page: Page, x: number, y: number) {
  const p = await page.evaluate(({ x, y }) => { const d = (window as any).__rts, p = d.renderer.worldToScreen(x, y), box = document.querySelector('#world')!.getBoundingClientRect(); return { x: box.x + p.x, y: box.y + p.y }; }, { x, y });
  await page.mouse.click(p.x, p.y, { button: 'right' });
}

for (const native of [true, false]) test(`${native ? 'native' : 'fallback'} sheep turn, animate only while moving, pause on screen and keep selectable poses`, async ({ page }) => {
  test.skip(native && !existsSync('public/de-assets/pack.json'), 'Optional original artwork is installed separately.');
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  if (!native) await page.route('**/de-assets/pack.json', r => r.fulfill({ status: 404, body: 'Optional art unavailable' }));
  await page.goto('/?test=1'); await page.getByRole('button', { name: /^Single Player/ }).click(); await page.getByRole('button', { name: 'Begin your reign' }).click(); await page.keyboard.press('Space');
  const id = await page.evaluate(() => {
    const d = (window as any).__rts, g = d.game; g.state.units = []; g.state.nodes = []; g.state.buildings = []; g.state.terrain.fill(0); g.state.fog.fill(2); g.state.opponentView.fog.fill(2); g.state.ai.nextThink = g.state.ai.nextRaid = g.state.fogTimer = 1e9;
    g.addBuilding('townCenter', 1, 5, 5); g.addBuilding('townCenter', 2, 90, 90);
    const n = { entity: 'resource', id: g.state.nextId++, kind: 'sheep', resource: 'food', amount: 100, hp: 7, x: 40.5, y: 40.5, owner: 1, variant: 0 }; g.state.nodes.push(n); g.rebuildGrid(); d.renderer.center(n); d.renderer.zoom = 1; return n.id;
  });
  await selectSheep(page, id); await move(page, 45.5, 40.5);
  const hashes: number[] = [], frames: number[] = [];
  for (let i = 0; i < 5; i++) { await advance(page); const s = await sample(page, id); expect(s.moving).toBe(true); hashes.push(s.hash); if (s.frame !== undefined) frames.push(s.frame); }
  expect(new Set(hashes).size).toBeGreaterThan(1); if (native) expect(new Set(frames).size).toBe(3);
  expect((await sample(page, id, 1)).hash).not.toBe((await sample(page, id, 2)).hash);
  const paused = await sample(page, id); await page.waitForTimeout(350); expect(await sample(page, id)).toEqual(paused);
  const added = await page.evaluate(({ id, native }) => { const d = (window as any).__rts, n = d.game.get(id), before = d.renderer.sprites.size; for (let i=0;i<300;i++)d.renderer.resourceSprite({...n,variant:i%8},i*.11); return d.renderer.sprites.size-before; }, { id, native });
  expect(added).toBeLessThanOrEqual(native ? 3 : 32);
  await selectSheep(page, id); await page.keyboard.press('x'); await settle(page); expect((await sample(page, id)).moving).toBe(false);
  const idle = (await sample(page, id)).hash; await advance(page); expect((await sample(page, id)).hash).toBe(idle);
  await move(page, 35.5, 40.5); await advance(page); expect((await sample(page, id)).facing).toBeCloseTo(Math.PI, 6); await page.keyboard.press('x'); await settle(page); expect((await sample(page, id)).hash).not.toBe(idle);
  if (native) {
    const old = JSON.parse(readFileSync('public/de-assets/pack.json','utf8')); delete old.animals;
    await page.keyboard.press('Control+s'); await page.route('**/de-assets/pack.json', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify(old) })); await page.reload();
    await page.evaluate(() => window.addEventListener('click', () => window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' })), { once: true })); await page.getByRole('button', { name: 'Continue saved game' }).click();
    await page.evaluate(() => { const d=(window as any).__rts; d.renderer.center({x:40.5,y:40.5}); d.renderer.zoom=1; }); await selectSheep(page,id); await move(page,45.5,40.5); await advance(page);
    const legacy=(await sample(page,id)).hash; await advance(page); expect((await sample(page,id)).hash).toBe(legacy); await selectSheep(page,id);
  }
  expect(errors).toEqual([]);
});
