import { test, expect, type Page } from '@playwright/test';

const step = async (page: Page, seconds: number) => page.evaluate(seconds => { for (let i = 0; i < Math.round(seconds * 10); i++) (window as any).__rts.game.tick(.1); }, seconds);
async function point(page: Page, x: number, y: number, button: 'left' | 'right' = 'right') {
  const p = await page.evaluate(p => (window as any).__rts.renderer.worldToScreen(p.x, p.y), { x, y });
  const box = await page.locator('#world').boundingBox(); if (!box) throw Error('Missing battlefield');
  await page.mouse.click(box.x + p.x, box.y + p.y, { button });
}
async function animal(page: Page, id: number, button: 'left' | 'right' = 'left') {
  const p = await page.evaluate(id => {
    const d = (window as any).__rts, n = d.game.get(id), p = d.renderer.worldToScreen(n.x, n.y);
    for (let y = -35; y <= 5; y += 3) for (let x = -20; x <= 20; x += 3) if (d.renderer.hitTest(d.game, p.x + x, p.y + y)?.id === id) return { x: p.x + x, y: p.y + y };
    throw Error('Animal is obscured');
  }, id);
  const box = await page.locator('#world').boundingBox(); if (!box) throw Error('Missing battlefield');
  await page.mouse.click(box.x + p.x, box.y + p.y, { button });
}
async function field(page: Page, hunter = false) {
  await page.goto('/?test=1'); await page.getByRole('button', { name: /^Single Player/ }).click();
  await page.getByRole('button', { name: 'Begin your reign' }).click(); await page.keyboard.press('Space');
  return page.evaluate(hunter => {
    const d = (window as any).__rts, g = d.game;
    g.state.units = []; g.state.nodes = []; g.state.buildings = []; g.state.terrain.fill(0); g.state.fog.fill(2); g.state.opponentView.fog.fill(2);
    g.state.ai.nextThink = g.state.ai.nextRaid = g.state.fogTimer = 1e9;
    g.addBuilding('townCenter', 1, 5, 5); g.addBuilding('townCenter', 2, 90, 90); g.addBuilding('mill', 1, 36, 44);
    const unit = g.addUnit(hunter ? 'villager' : 'scout', 1, hunter ? 37 : 36.5, 40.5); unit.stance = 'noAttack';
    const n = { entity: 'resource', id: g.state.nextId++, kind: 'deer', resource: 'food', hp: 5, amount: 140, x: 40.5, y: 40.5, variant: 0, owner: 0 };
    g.state.nodes.push(n); g.rebuildGrid(); d.select([unit.id]); d.renderer.center(n); d.renderer.zoom = .9;
    return { unit: unit.id, deer: n.id, bank: g.state.players[1].resources.food };
  }, hunter);
}
async function resume(page: Page) {
  await page.keyboard.press('Control+s'); await page.reload();
  await page.evaluate(() => window.addEventListener('click', () => window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' })), { once: true }));
  await page.getByRole('button', { name: 'Continue saved game' }).click();
}

test('a scout pushes deer with battlefield orders and a saved animal returns when left alone', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message)); const ids = await field(page);
  await point(page, 39.5, 40.5); await step(page, 8);
  expect(await page.evaluate(id => (window as any).__rts.game.get(id).x, ids.deer)).toBeCloseTo(44.5, 6);
  await point(page, 43.5, 40.5); await step(page, 6);
  const before = await page.evaluate(id => (window as any).__rts.game.get(id), ids.deer); expect(before.x).toBeGreaterThan(44.5); expect(before.hp).toBe(5); expect(before.amount).toBe(140);
  await resume(page);
  expect(await page.evaluate(id => (window as any).__rts.game.get(id).deer.home, ids.deer)).toEqual({ x: 40.5, y: 40.5 });
  await page.evaluate(id => { const d = (window as any).__rts; d.select([id]); d.renderer.center({ x: 42, y: 40 }); d.renderer.zoom = 1; }, ids.unit);
  await point(page, 32.5, 40.5); await step(page, 35);
  expect(await page.evaluate(id => (window as any).__rts.game.get(id).x, ids.deer)).toBeCloseTo(40.5, 6);
  await animal(page, ids.deer); await expect(page.locator('#selection-content h2')).toHaveText('Deer'); await expect(page.locator('.selection-description')).toContainText('Approach from behind'); expect(errors).toEqual([]);
});

test('phone hunting follows a fleeing deer, delivers food and continues through a saved game', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); const errors: string[] = []; page.on('pageerror', e => errors.push(e.message)); const ids = await field(page, true);
  await animal(page, ids.deer, 'right'); await step(page, 2);
  const fleeing = await page.evaluate(id => (window as any).__rts.game.get(id), ids.deer); expect(fleeing.hp).toBe(2); expect(fleeing.x).toBeGreaterThan(40.5);
  await resume(page); await step(page, 130);
  const result = await page.evaluate(ids => { const g = (window as any).__rts.game; return { node: g.get(ids.deer), bank: g.state.players[1].resources.food }; }, ids);
  expect(result.node.hp).toBeLessThanOrEqual(0); expect(result.node.destination).toBeNull(); expect(result.node.deer).toBeUndefined(); expect(result.bank).toBeGreaterThan(ids.bank);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true); expect(errors).toEqual([]);
});
