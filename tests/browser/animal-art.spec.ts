import { test, expect, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';

const step = (page: Page, seconds: number) => page.evaluate(seconds => { for (let i = 0; i < Math.round(seconds * 10); i++) (window as any).__rts.game.tick(.1); }, seconds);
async function settle(page: Page) {
  await page.evaluate(async () => { const a = (window as any).__rts.renderer.assets; await new Promise(requestAnimationFrame); await a.settle(); await new Promise(requestAnimationFrame); });
}
async function sprite(page: Page, id: number, owner?: number) {
  return page.evaluate(({ id, owner }) => {
    const d = (window as any).__rts, n = d.game.get(id), image = d.renderer.resourceSprite(owner === undefined ? n : { ...n, owner });
    const data = image.getContext('2d').getImageData(0, 0, image.width, image.height).data;
    let minY = image.height, maxY = -1, count = 0, hash = 0;
    for (let i = 0; i < data.length; i++) hash = (Math.imul(hash, 31) + data[i]) >>> 0;
    for (let y = 0; y < image.height; y++) for (let x = 0; x < image.width; x++) if (data[(y * image.width + x) * 4 + 3] > 70) { minY = Math.min(minY, y); maxY = Math.max(maxY, y); count++; }
    return { minY, maxY, count, hash };
  }, { id, owner });
}
async function clickAnimal(page: Page, id: number, button: 'left' | 'right') {
  await settle(page);
  const p = await page.evaluate(id => {
    const d = (window as any).__rts, n = d.game.get(id), p = d.renderer.worldToScreen(n.x, n.y), canvas = document.querySelector('#world')!, box = canvas.getBoundingClientRect();
    for (let y = -40; y < 24; y += 2) for (let x = -45; x < 45; x += 2) if (document.elementFromPoint(box.x + p.x + x, box.y + p.y + y) === canvas && d.renderer.hitTest(d.game, p.x + x, p.y + y)?.id === id) return { x: box.x + p.x + x, y: box.y + p.y + y };
    throw Error('No visible animal hit point');
  }, id);
  await page.mouse.click(p.x, p.y, { button });
}

for (const native of [true, false]) test(`${native ? 'native' : 'fallback'} animal art changes to selectable carcasses after hunting and survives Continue`, async ({ page }) => {
  test.skip(native && !existsSync('public/de-assets/pack.json'), 'Optional original artwork is installed separately.');
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  if (!native) await page.route('**/de-assets/pack.json', r => r.fulfill({ status: 404, body: 'Optional artwork unavailable' }));
  await page.goto('/?test=1'); await page.getByRole('button', { name: /^Single Player/ }).click(); await page.getByRole('button', { name: 'Begin your reign' }).click(); await page.keyboard.press('Space');
  const animals = await page.evaluate(() => {
    const d = (window as any).__rts, g = d.game; g.state.units = []; g.state.nodes = []; g.state.buildings = []; g.state.terrain.fill(0); g.state.fog.fill(2); g.state.opponentView.fog.fill(2); g.state.ai.nextThink = g.state.ai.nextRaid = g.state.fogTimer = 1e9;
    g.addBuilding('townCenter', 1, 5, 5); g.addBuilding('townCenter', 2, 90, 90);
    const animals = ['deer', 'boar', 'sheep'].map((kind, i) => {
      const x = 35.5 + i * 5, n = { entity: 'resource', id: g.state.nextId++, kind, resource: 'food', x, y: 40.5, amount: 50, hp: 1, variant: 0, owner: kind === 'sheep' ? 1 : 0 };
      const worker = g.addUnit('villager', 1, x - 1.5, 40.5); worker.stance = 'noAttack'; g.state.nodes.push(n); return { id: n.id, kind, worker: worker.id };
    });
    g.rebuildGrid(); d.renderer.center({ x: 40.5, y: 40.5 }); d.renderer.zoom = 1; return animals;
  });
  await settle(page); const living = await Promise.all(animals.map(a => sprite(page, a.id)));
  for (const [i, a] of animals.entries()) {
    await page.evaluate(id => (window as any).__rts.select([id]), a.worker); await clickAnimal(page, a.id, 'right'); await step(page, 2.5); await settle(page);
    expect(await page.evaluate(id => (window as any).__rts.game.get(id).hp, a.id)).toBeLessThanOrEqual(0);
    const dead = await sprite(page, a.id); expect(dead.hash).not.toBe(living[i].hash); expect(dead.minY).toBeGreaterThan(living[i].minY); expect(dead.count).toBeGreaterThan(0);
    await clickAnimal(page, a.id, 'left'); await expect(page.locator('.resource-detail strong')).toHaveText('Carcass'); await expect(page.locator('.selection-description')).toContainText('before it decays');
  }
  const sheep = animals[2]; expect((await sprite(page, sheep.id, 1)).hash).not.toBe((await sprite(page, sheep.id, 2)).hash);
  await page.keyboard.press('Control+s'); await page.reload(); await page.evaluate(() => window.addEventListener('click', () => window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' })), { once: true })); await page.getByRole('button', { name: 'Continue saved game' }).click();
  await page.evaluate(() => { const d = (window as any).__rts; d.renderer.center({ x: 40.5, y: 40.5 }); d.renderer.zoom = 1; }); await settle(page); await clickAnimal(page, sheep.id, 'left'); await expect(page.locator('.resource-detail strong')).toHaveText('Carcass');
  await page.evaluate(() => { const g = (window as any).__rts.game; for (const n of g.state.nodes) n.amount = 0; });
  for (const a of animals) { expect((await sprite(page, a.id)).count).toBe(0); expect(await page.evaluate(id => { const d = (window as any).__rts, n = d.game.get(id), p = d.renderer.worldToScreen(n.x, n.y); return d.game.isSelectable(n) || d.renderer.hitTest(d.game, p.x, p.y)?.id === id; }, a.id)).toBe(false); }
  expect(errors).toEqual([]);
});
