import { test, expect, type Page } from '@playwright/test';

async function begin(page: Page) {
  await page.goto('/?test=1'); await page.getByRole('button', { name: /^Single Player/ }).click();
  await page.locator('#enemy-civilization').selectOption('britons'); await page.getByRole('button', { name: 'Begin your reign', exact: true }).click(); await page.keyboard.press('Space');
  return page.evaluate(() => {
    const d = (window as any).__rts, g = d.game; g.state.units = []; g.state.buildings = []; g.state.nodes = []; g.state.terrain.fill(0); g.state.fog.fill(0); g.state.opponentView.fog.fill(0);
    g.state.ai.nextThink = 0; g.state.ai.nextRaid = 1e9; g.state.ai.scout = null; g.state.fogTimer = 0;
    for (const tech of ['feudal', 'castleAge', 'townWatch', 'townPatrol']) g.completeResearch(1, tech);
    g.addBuilding('townCenter', 1, 10, 10); g.addBuilding('outpost', 1, 70.5, 42.5);
    const town = g.addBuilding('townCenter', 2, 60, 50); g.addBuilding('lumberCamp', 2, 60, 44); g.addBuilding('outpost', 2, 74.5, 47.5); g.addBuilding('house', 2, 55, 57); g.addBuilding('house', 2, 60, 59);
    const tree = { entity: 'resource', id: g.state.nextId++, kind: 'tree', resource: 'wood', x: 70.5, y: 52.5, amount: 1000, variant: 0 }; g.state.nodes.push(tree);
    const workers = []; for (let i = 0; i < 3; i++) { const u = g.addUnit('villager', 2, 69.5 + i * .2, 50.5); u.stance = 'noAttack'; u.carrying = 3; u.carryKind = 'wood'; g.setOrder(u, { type: 'gather', target: tree.id }); workers.push(u.id); }
    const raider = g.addUnit('knight', 1, 74.5, 35.5); raider.stance = 'noAttack'; g.state.players[2].resources = { food: 0, wood: 0, gold: 0, stone: 0 };
    g.rebuildGrid(); g.updateFog(); g.aiEnabled = true; d.select([]); d.renderer.center({ x: 74.5, y: 43 });
    return { town: town.id, tree: tree.id, workers, raider: raider.id, own: { ...g.state.players[1].resources } };
  });
}
async function moveRaider(page: Page, id: number, y: number, touch: boolean) {
  const points = await page.evaluate(({ id, y }) => { const d = (window as any).__rts, u = d.game.get(id); d.renderer.center({ x: 74.5, y: 43 }); return { unit: d.renderer.worldToScreen(u.x, u.y, 17), target: d.renderer.worldToScreen(74.5, y) }; }, { id, y });
  const box = (await page.locator('#world').boundingBox())!;
  if (touch) { await page.touchscreen.tap(box.x + points.unit.x, box.y + points.unit.y); await page.touchscreen.tap(box.x + points.target.x, box.y + points.target.y); }
  else { await page.mouse.click(box.x + points.unit.x, box.y + points.unit.y); await page.mouse.click(box.x + points.target.x, box.y + points.target.y, { button: 'right' }); }
  expect(await page.evaluate(id => (window as any).__rts.game.get(id).order.type, id)).toBe('move');
}
async function advanceTo(page: Page, ids: number[], held: boolean) {
  return page.evaluate(({ ids, held }) => { const g = (window as any).__rts.game; for (let i = 0; i < 1200; i++) { g.tick(.1); if (ids.every(id => { const u = g.get(id); return held ? !!u.garrisonedIn : !u.garrisonedIn && !u.shelter; })) return g.state.time; } throw Error('AI shelter phase did not finish'); }, { ids, held });
}

for (const touch of [false, true]) test(`${touch ? 'touch' : 'desktop'} raids make the AI shelter workers, retain their saved jobs and return them to gathering`, async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, viewport: touch ? { width: 390, height: 844 } : { width: 1440, height: 900 }, hasTouch: touch }), page = await context.newPage();
  try {
    const errors: string[] = []; page.on('pageerror', e => errors.push(e.message)); const f = await begin(page);
    if (touch) for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Zoom out', exact: true }).tap();
    expect(await page.evaluate(id => (window as any).__rts.game.get(id).bellRinging, f.town)).toBeUndefined();
    await moveRaider(page, f.raider, 50.5, touch); await advanceTo(page, f.workers, true);
    await expect(page.locator('#enemy-score')).toHaveText('—');
    const pending = await page.evaluate(f => { const g = (window as any).__rts.game; return { alarms: g.state.ai.shelterUntil, jobs: f.workers.map(id => g.get(id).shelter), stock: { ...g.state.players[2].resources } }; }, f);
    expect(pending.jobs.every(j => j.order.type === 'gather' && j.order.target === f.tree)).toBe(true);
    await page.keyboard.press('Control+s'); await page.reload(); await page.evaluate(() => window.addEventListener('click', () => window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' })), { once: true })); await page.getByRole('button', { name: 'Continue saved game', exact: true }).click();
    expect(await page.evaluate(f => { const g = (window as any).__rts.game; return { alarms: g.state.ai.shelterUntil, jobs: f.workers.map(id => g.get(id).shelter), stock: { ...g.state.players[2].resources } }; }, f)).toEqual(pending);
    if (touch) for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Zoom out', exact: true }).tap();
    await moveRaider(page, f.raider, 34.5, touch); await advanceTo(page, f.workers, false);
    const result = await page.evaluate(f => { const d = (window as any).__rts, g = d.game; const released = f.workers.every(id => g.get(id).order.type === 'gather' && g.get(id).order.target === f.tree); for (let i = 0; i < 800; i++) g.tick(.1); d.select([f.town]); d.renderer.center(g.get(f.town)); return { released, alarm: g.state.ai.shelterUntil, ringing: g.get(f.town).bellRinging, own: g.state.players[1].resources, stock: g.state.players[2].resources, wood: g.get(f.tree).amount, carried: f.workers.reduce((sum, id) => sum + g.get(id).carrying, 0), sheltered: f.workers.some(id => !!g.get(id).shelter) }; }, f);
    expect(result.released).toBe(true); expect(result.alarm).toBeUndefined(); expect(result.ringing).toBe(false); expect(result.sheltered).toBe(false); expect(result.own).toEqual(f.own); expect(result.stock.wood).toBeGreaterThan(pending.stock.wood); expect(result.stock.food + result.stock.gold + result.stock.stone).toBe(0); expect(result.stock.wood + result.carried).toBeCloseTo(1000 - result.wood + 9, 6);
    await expect(page.locator('#selection-content h2')).toHaveText('Town Center'); await expect(page.locator('#enemy-score')).toHaveText('3 seen'); await expect(page.getByRole('button', { name: 'Ring Town Bell', exact: true })).toHaveCount(0); await expect(page.locator('#minimap')).toBeVisible(); expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false); expect(errors).toEqual([]);
  } finally { await context.close(); }
});
