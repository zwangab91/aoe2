import { test, expect, type Page } from '@playwright/test';

async function begin(page: Page, camps: boolean) {
  await page.goto('/?test=1'); await page.getByRole('button', { name: 'Single Player' }).click();
  await page.locator('#enemy-civilization').selectOption('britons'); await page.getByRole('button', { name: 'Begin your reign' }).click(); await page.keyboard.press('Space');
  return page.evaluate(camps => {
    const d = (window as any).__rts, g = d.game; g.aiEnabled = false;
    g.state.units = []; g.state.buildings = []; g.state.nodes = []; g.state.terrain.fill(0);
    g.state.ai.nextThink = 0; g.state.ai.nextRaid = 1e9; g.state.fog.fill(2); g.state.opponentView.fog.fill(2); g.state.fogTimer = 1e9;
    g.addBuilding('townCenter', 1, 12, 12); const old = g.addBuilding('townCenter', 2, 66, 50);
    for (const tech of ['feudal', 'castleAge', 'townWatch', 'townPatrol']) g.completeResearch(1, tech);
    g.addBuilding('outpost', 1, 61.5, 41.5); g.addBuilding('outpost', 1, 75.5, 41.5);
    g.addBuilding('house', 2, 60, 57); g.addBuilding('mill', 2, 66, 60);
    if (camps) { g.addBuilding('lumberCamp', 2, 60, 50); g.addBuilding('miningCamp', 2, 74, 50); }
    for (const x of [64.5, 65.5, 66.5]) g.addUnit('villager', 2, x, 54.5);
    for (const [kind, resource, x, y] of [['tree', 'wood', 55.5, 50.5], ['stone', 'stone', 78.5, 50.5], ['berries', 'food', 67.5, 63.5]]) g.state.nodes.push({ entity: 'resource', id: g.state.nextId++, kind, resource, x, y, amount: 2000, variant: 0 });
    g.state.players[2].resources = { food: 200, wood: camps ? 0 : 100, gold: 0, stone: 0 };
    g.rebuildGrid(); g.deleteEntity(old.id, 2); g.tick(.1); g.aiEnabled = true; d.renderer.center({ x: 66, y: 53 }); d.select([]);
    return { old: old.id, ownStock: { ...g.state.players[1].resources } };
  }, camps);
}
async function restore(page: Page) {
  await page.keyboard.press('Control+s'); await page.reload();
  await page.evaluate(() => window.addEventListener('click', () => window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' })), { once: true }));
  await page.getByRole('button', { name: 'Continue saved game' }).click();
}
async function reachFoundation(page: Page, kind: string) {
  return page.evaluate(kind => {
    const d = (window as any).__rts, g = d.game;
    for (let i = 0; i < 14000; i++) {
      g.tick(.1); const b = g.buildings(2).find((b: any) => b.kind === kind && b.progress >= .2);
      if (b) { d.renderer.center(b); d.select([b.id]); return { id: b.id, progress: b.progress, paid: b.paidCost, stock: { ...g.state.players[2].resources } }; }
    }
    throw Error('AI did not reach the expected foundation');
  }, kind);
}

test('a rival rebuilds from gathered wood and stone, retains paid construction through Continue and resumes villager production', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message)); const f = await begin(page, true);
  const foundation = await reachFoundation(page, 'townCenter'); expect(foundation.id).not.toBe(f.old); expect(foundation.progress).toBeLessThan(1); expect(foundation.paid).toEqual({ wood: 275, stone: 100 });
  await expect(page.locator('#selection-content h2')).toHaveText('Town Center'); await expect(page.getByRole('button', { name: 'Train villager', exact: true })).toHaveCount(0);
  await restore(page); expect(await page.evaluate(id => { const g = (window as any).__rts.game; return { progress: g.get(id).progress, stock: g.state.players[2].resources }; }, foundation.id)).toEqual({ progress: foundation.progress, stock: foundation.stock });
  const result = await page.evaluate(id => {
    const g = (window as any).__rts.game; for (let i = 0; i < 2500 && g.units(2).filter((u: any) => u.kind === 'villager').length < 4; i++) g.tick(.1);
    return { progress: g.get(id).progress, count: g.units(2).filter((u: any) => u.kind === 'villager').length, gathered: g.state.players[2].gathered, ownStock: g.state.players[1].resources, status: g.state.status };
  }, foundation.id);
  expect(result.progress).toBe(1); expect(result.count).toBeGreaterThanOrEqual(4); expect(result.gathered.wood).toBeGreaterThanOrEqual(275); expect(result.gathered.stone).toBeGreaterThanOrEqual(100);
  expect(result.ownStock).toEqual(f.ownStock); expect(result.status).toBe('playing'); expect(errors).toEqual([]);
});

test('phone Continue preserves a paid replacement camp while the rival restores both income routes and its town', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await begin(page, false);
  const camp = await reachFoundation(page, 'lumberCamp'); expect(camp.paid).toEqual({ wood: 100 }); expect(camp.stock.wood).toBe(0); await restore(page);
  expect(await page.evaluate(id => (window as any).__rts.game.get(id).progress, camp.id)).toBe(camp.progress);
  const town = await reachFoundation(page, 'townCenter'); expect(town.paid).toEqual({ wood: 275, stone: 100 });
  const result = await page.evaluate(id => { const g = (window as any).__rts.game; return { campProgress: g.get(id).progress, camps: g.buildings(2).filter((b: any) => b.kind === 'lumberCamp').length, mine: g.buildings(2).some((b: any) => b.kind === 'miningCamp' && b.progress === 1), wood: g.state.players[2].gathered.wood }; }, camp.id);
  expect(result.campProgress).toBe(1); expect(result.camps).toBe(1); expect(result.mine).toBe(true); expect(result.wood).toBeGreaterThanOrEqual(375);
  await expect(page.locator('#selection-content h2')).toHaveText('Town Center'); await expect(page.locator('#minimap')).toBeVisible(); expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
});
