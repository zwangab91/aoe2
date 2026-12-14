import { test, expect, type Page } from '@playwright/test';

async function begin(page: Page, count = 3, teutons = false) {
  await page.goto('/?test=1'); await page.getByRole('button', { name: /^Single Player/ }).click();
  if (teutons) await page.locator('#civilization').selectOption('teutons');
  await page.getByRole('button', { name: 'Begin your reign' }).click(); await page.keyboard.press('Space');
  return page.evaluate(({ count }) => {
    const d = (window as any).__rts, g = d.game; g.aiEnabled = false; g.state.ai.nextThink = g.state.ai.nextRaid = g.state.fogTimer = 1e9;
    g.state.units = []; g.state.buildings = []; g.state.nodes = []; g.state.terrain.fill(0); g.state.fog.fill(2); g.state.opponentView.fog.fill(2);
    g.state.players[1].resources = { food: 1000, wood: 1000, gold: 1000, stone: 1000 };
    const town = g.addBuilding('townCenter', 1, 40, 40); g.addBuilding('townCenter', 2, 85, 80);
    const tree = { entity: 'resource', id: g.state.nextId++, kind: 'tree', resource: 'wood', x: 52.5, y: 40.5, amount: 1000, variant: 0 }; g.state.nodes.push(tree);
    const workers = []; for (let i = 0; i < count; i++) { const u = g.addUnit('villager', 1, 44.5 + i * .12, 40.5); u.stance = 'noAttack'; u.carrying = 2; u.carryKind = 'wood'; g.setOrder(u, { type: 'gather', target: tree.id }); if (i === 0) g.setOrder(u, { type: 'move', x: 65, y: 55 }, true); workers.push(u.id); }
    g.rebuildGrid(); d.select([town.id]); d.renderer.center(town); return { town: town.id, tree: tree.id, workers };
  }, { count });
}
const advance = (page: Page, seconds: number) => page.evaluate(seconds => { const g = (window as any).__rts.game; for (let i = 0; i < seconds * 10; i++) g.tick(.1); }, seconds);
async function restore(page: Page, id: number) {
  await page.keyboard.press('Control+s'); await page.reload();
  await page.evaluate(() => window.addEventListener('click', () => window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' })), { once: true }));
  await page.getByRole('button', { name: 'Continue saved game' }).click();
  await page.evaluate(id => { const d = (window as any).__rts; d.select([id]); d.renderer.center(d.game.get(id)); }, id);
}

test('Town Bell controls recall working villagers, retain saved tasks and queues, and resume actual gathering', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message)); const f = await begin(page);
  await page.getByRole('button', { name: 'Ring Town Bell', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Return villagers to work', exact: true })).toBeVisible();
  await advance(page, 20); await expect(page.locator('.garrison-unit')).toHaveCount(3); await expect(page.locator('#selected-status')).toContainText('Town Bell ringing');
  expect(await page.evaluate(() => (window as any).__rts.game.state.players[1].resources.wood)).toBe(1006);
  await restore(page, f.town); await expect(page.getByRole('button', { name: 'Return villagers to work', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Return villagers to work', exact: true }).click(); await expect(page.locator('.garrison-unit')).toHaveCount(0);
  const workers = await page.evaluate(ids => ids.map(id => { const u = (window as any).__rts.game.get(id); return { order: u.order, orders: u.orders, shelter: u.shelter }; }), f.workers);
  expect(workers.every(u => u.order.type === 'gather' && u.order.target === f.tree && !u.shelter)).toBe(true);
  expect(workers[0].orders).toEqual([{ type: 'move', x: 65, y: 55 }]); await advance(page, 90);
  expect(await page.evaluate(() => (window as any).__rts.game.state.players[1].resources.wood)).toBeGreaterThan(1006);
  expect(await page.evaluate(id => (window as any).__rts.game.get(id).amount, f.tree)).toBeLessThan(1000); expect(errors).toEqual([]);
});

test('phone Town Bell controls fill a Teuton Town Center to 25, preserve the alert and release workers without clipping the HUD', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true }), page = await context.newPage();
  try {
    const f = await begin(page, 26, true); await page.getByRole('button', { name: 'Ring Town Bell', exact: true }).tap(); await advance(page, 25);
    await expect(page.locator('.garrison-unit')).toHaveCount(25); await expect(page.locator('.garrison-label')).toContainText('25 / 25');
    expect(await page.evaluate(id => (window as any).__rts.game.get(id).garrisonedIn, f.workers.at(-1)!)).toBeNull();
    await restore(page, f.town); await expect(page.locator('#selected-status')).toContainText('Town Bell ringing');
    const geometry = await page.evaluate(() => { const box = document.querySelector('#selection-content')!.getBoundingClientRect(), stats = document.querySelector('.combat-stats')!.getBoundingClientRect(); return { overflow: document.documentElement.scrollWidth > innerWidth, inside: stats.top >= box.top && stats.bottom <= box.bottom }; });
    expect(geometry).toEqual({ overflow: false, inside: true }); await expect(page.locator('#minimap')).toBeVisible();
    await page.getByRole('button', { name: 'Return villagers to work', exact: true }).tap(); await advance(page, 10); await expect(page.locator('.garrison-unit')).toHaveCount(0);
    expect(await page.evaluate(ids => ids.every(id => !(window as any).__rts.game.get(id).shelter), f.workers)).toBe(true);
  } finally { await context.close(); }
});

test('a blocked return-to-work request survives Continue and resumes when an exit opens', async ({ page }) => {
  const f = await begin(page, 1); await page.getByRole('button', { name: 'Ring Town Bell', exact: true }).click(); await advance(page, 10);
  await page.evaluate(() => { const g = (window as any).__rts.game; g.state.terrain.fill(2); g.rebuildGrid(); });
  await page.getByRole('button', { name: 'Return villagers to work', exact: true }).click(); await expect(page.locator('.garrison-unit')).toHaveCount(1);
  await restore(page, f.town); await expect(page.getByRole('button', { name: 'Ring Town Bell', exact: true })).toBeVisible();
  expect(await page.evaluate(id => (window as any).__rts.game.get(id).shelter.returning, f.workers[0])).toBe(true);
  await page.evaluate(() => { const g = (window as any).__rts.game; g.state.terrain.fill(0); g.rebuildGrid(); g.tick(.1); });
  await expect(page.locator('.garrison-unit')).toHaveCount(0);
  expect(await page.evaluate(id => { const u = (window as any).__rts.game.get(id); return { type: u.order.type, target: u.order.target, shelter: u.shelter }; }, f.workers[0])).toEqual({ type: 'gather', target: f.tree, shelter: undefined });
});
