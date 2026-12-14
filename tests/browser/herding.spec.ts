import { test, expect, type Page } from '@playwright/test';

const step = (page: Page, seconds: number) => page.evaluate(seconds => { for (let i = 0; i < Math.round(seconds * 10); i++) (window as any).__rts.game.tick(.1); }, seconds);
async function field(page: Page) {
  await page.goto('/?test=1'); await page.getByRole('button', { name: /^Single Player/ }).click(); await page.getByRole('button', { name: 'Begin your reign' }).click(); await page.keyboard.press('Space');
  return page.evaluate(() => {
    const d = (window as any).__rts, g = d.game; g.state.units = []; g.state.nodes = []; g.state.buildings = []; g.state.terrain.fill(0); g.state.fog.fill(2); g.state.opponentView.fog.fill(2); g.state.ai.nextThink = g.state.ai.nextRaid = g.state.fogTimer = 1e9;
    g.addBuilding('townCenter', 1, 5, 5); g.addBuilding('townCenter', 2, 90, 90); g.addBuilding('house', 1, 43, 41);
    const n = { entity: 'resource', id: g.state.nextId++, kind: 'sheep', resource: 'food', hp: 7, amount: 100, x: 40.5, y: 40.5, owner: 1, variant: 0 };
    g.state.nodes.push(n); g.rebuildGrid(); d.renderer.center({ x: 43, y: 41 }); d.renderer.zoom = .75; return n.id;
  });
}
async function selectSheep(page: Page, id: number) {
  const p = await page.evaluate(async id => {
    const d = (window as any).__rts; await new Promise(requestAnimationFrame); await d.renderer.assets.settle(); await new Promise(requestAnimationFrame);
    const n = d.game.get(id), p = d.renderer.worldToScreen(n.x, n.y), canvas = document.querySelector('#world')!, box = canvas.getBoundingClientRect();
    for (let y = -35; y < 10; y += 2) for (let x = -30; x < 30; x += 2) if (document.elementFromPoint(box.x + p.x + x, box.y + p.y + y) === canvas && d.renderer.hitTest(d.game, p.x + x, p.y + y)?.id === id) return { x: box.x + p.x + x, y: box.y + p.y + y };
    throw Error('Sheep is obscured');
  }, id);
  await page.mouse.click(p.x, p.y); await expect(page.locator('#selection-content h2')).toHaveText('Sheep');
}
async function ground(page: Page, x: number, y: number, button: 'left' | 'right' = 'right') {
  const p = await page.evaluate(({ x, y }) => { const d = (window as any).__rts, p = d.renderer.worldToScreen(x, y), box = document.querySelector('#world')!.getBoundingClientRect(); return { x: box.x + p.x, y: box.y + p.y }; }, { x, y });
  await page.mouse.click(p.x, p.y, { button });
}

test('owned sheep expose move/stop controls and saved Shift waypoints route around a house', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message)); const id = await field(page); await selectSheep(page, id);
  await expect(page.locator('[data-action="move"]')).toBeVisible(); await expect(page.locator('[data-action="stop"]')).toBeVisible();
  await ground(page, 46.5, 40.5); await page.keyboard.down('Shift'); await ground(page, 46.5, 44.5); await page.keyboard.up('Shift'); await step(page, 2);
  await expect(page.locator('#selected-status')).toContainText('1 queued');
  expect(await page.evaluate(id => (window as any).__rts.game.get(id).y, id)).toBeLessThan(40);
  await page.keyboard.press('Control+s'); await page.reload(); await page.evaluate(() => window.addEventListener('click', () => window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' })), { once: true })); await page.getByRole('button', { name: 'Continue saved game' }).click();
  await page.evaluate(() => { const d = (window as any).__rts; d.renderer.center({ x: 43, y: 41 }); d.renderer.zoom = .75; }); await selectSheep(page, id); await step(page, 24);
  expect(await page.evaluate(id => { const n = (window as any).__rts.game.get(id); return Math.hypot(n.x - 46.5, n.y - 44.5); }, id)).toBeLessThan(.151); await expect(page.locator('#selected-status')).toContainText('Idle');
  await ground(page, 50.5, 44.5); await page.keyboard.down('Shift'); await ground(page, 52.5, 44.5); await page.keyboard.up('Shift'); await step(page, 1);
  await page.locator('[data-action="stop"]').click(); const before = await page.evaluate(id => (window as any).__rts.game.get(id), id); await step(page, 4);
  expect(await page.evaluate(id => (window as any).__rts.game.get(id), id)).toEqual(before); expect(before.herdQueue).toBeUndefined(); expect(errors).toEqual([]);
});

test('phone move controls herd sheep and disappear immediately when another player claims it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); const id = await field(page); await selectSheep(page, id);
  await page.locator('[data-action="move"]').click(); await ground(page, 44.5, 40.5, 'left'); await step(page, 2);
  expect(await page.evaluate(id => (window as any).__rts.game.get(id).y, id)).toBeLessThan(40); await expect(page.locator('#selected-status')).toContainText('Moving');
  await page.locator('[data-action="stop"]').click(); await expect(page.locator('#selected-status')).toContainText('Idle');
  await page.evaluate(id => { const g = (window as any).__rts.game, n = g.get(id); g.addUnit('scout', 2, n.x, n.y + 1).stance = 'noAttack'; g.tick(.1); }, id);
  await expect(page.locator('[data-action="move"]')).toHaveCount(0); await expect(page.locator('[data-action="stop"]')).toHaveCount(0); await expect(page.locator('.selection-description')).toContainText('claim this sheep');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
