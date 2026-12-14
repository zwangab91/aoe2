import { test, expect, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';

async function begin(page: Page, civilization: 'byzantines' | 'britons') {
  await page.goto('/?test=1'); await page.getByRole('button', { name: /^Single Player/ }).click();
  await page.locator('#civilization').selectOption(civilization);
  await page.getByRole('button', { name: 'Begin your reign' }).click(); await page.keyboard.press('Space');
  return page.evaluate(() => {
    const d = (window as any).__rts, g = d.game;
    g.state.ai.nextThink = g.state.ai.nextRaid = g.state.fogTimer = 1e9;
    g.state.nodes = []; g.state.units = []; g.state.terrain.fill(0); g.state.fog.fill(2);
    for (let y = 0; y < g.state.size; y++) for (let x = 40; x < 60; x++) g.state.terrain[y * g.state.size + x] = 2;
    g.state.players[1].resources = { food: 10000, wood: 10000, gold: 10000, stone: 10000 };
    g.completeResearch(1, 'castleAge');
    const castle = g.addBuilding('castle', 1, 34, 40), dock = g.addBuilding('dock', 1, 39.5, 47.5);
    g.rebuildGrid(); d.select([castle.id]); d.renderer.center(castle); d.renderer.zoom = 1;
    return { castle: castle.id, dock: dock.id };
  });
}
async function step(page: Page, seconds: number) {
  await page.evaluate(seconds => { const g = (window as any).__rts.game; for (let i = 0; i < Math.round(seconds * 10); i++) g.tick(.1); }, seconds);
}
async function clickEntity(page: Page, id: number, button: 'left' | 'right' = 'left') {
  const point = await page.evaluate(id => {
    const d = (window as any).__rts, e = d.game.get(id), p = d.renderer.worldToScreen(e.x, e.y);
    for (let y = -65; y <= 10; y += 5) for (let x = -15; x <= 15; x += 5) if (d.renderer.hitTest(d.game, p.x + x, p.y + y)?.id === id) return { x: p.x + x, y: p.y + y };
    throw Error('No sprite hit for ' + id);
  }, id);
  const box = await page.locator('#world').boundingBox(); if (!box) throw Error('Missing battlefield');
  await page.mouse.click(box.x + point.x, box.y + point.y, { button });
}

test('Greek Fire research and Dromon training produce five visible saved shots with civilization-specific tree availability', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message)); const ids = await begin(page, 'byzantines');
  await page.getByRole('button', { name: 'Research', exact: true }).click();
  const greek = page.getByRole('button', { name: 'Greek Fire', exact: true });
  await greek.hover(); await expect(page.locator('#command-tooltip')).toContainText('Dromons and Bombard Towers');
  await greek.click(); await step(page, 40.1);
  await page.evaluate(ids => { const d = (window as any).__rts; d.game.completeResearch(1, 'imperialAge'); d.select([ids.dock]); }, ids);
  const train = page.getByRole('button', { name: 'Train dromon', exact: true }); await expect(train).toBeEnabled();
  if (existsSync('public/de-ui/pack.json')) await expect(train.locator('[data-ui-icon="unit:dromon"]')).toHaveClass(/de-icon-ready/);
  await train.click(); await step(page, 65.1);
  const combat = await page.evaluate(() => {
    const d = (window as any).__rts, g = d.game, u = g.units(1).find((u: any) => u.kind === 'dromon');
    Object.assign(u, { x: 43.5, y: 40.5, stance: 'noAttack' });
    const e = g.addUnit('galley', 2, 51.5, 40.5); Object.assign(e, { hp: 1000, maxHp: 1000, stance: 'noAttack' });
    d.renderer.center({ x: 47, y: 40.5 }); return { ship: u.id, enemy: e.id, chemistry: g.state.players[1].techs.includes('chemistry') };
  });
  expect(combat.chemistry).toBe(false); await clickEntity(page, combat.ship); await expect(page.locator('#selection-content h2')).toHaveText('Dromon');
  await clickEntity(page, combat.enemy, 'right'); await step(page, .1);
  const shots = await page.evaluate(combat => {
    const g = (window as any).__rts.game; g.setOrder(g.get(combat.ship), { type: 'idle' });
    return g.state.projectiles.map((s: any) => ({ id: s.id, radius: s.blastRadius, visual: s.visual }));
  }, combat);
  expect(shots).toHaveLength(5); expect(shots.every((s: any) => s.radius === 1 && s.visual === 'fire')).toBe(true);
  await page.keyboard.press('Control+s'); await page.reload();
  await page.evaluate(() => window.addEventListener('click', () => window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' })), { once: true }));
  await page.getByRole('button', { name: 'Continue saved game' }).click();
  expect(await page.evaluate(() => (window as any).__rts.game.state.projectiles.map((s: any) => s.id))).toEqual(shots.map((s: any) => s.id));
  await step(page, 3); expect(await page.evaluate(combat => (window as any).__rts.game.get(combat.enemy).hp, combat)).toBe(960);
  if (existsSync('public/de-assets/pack.json')) {
    await expect.poll(() => page.evaluate(() => (window as any).__rts.renderer.assets.stats.unitDraws)).toBeGreaterThan(0);
    expect(await page.evaluate(() => (window as any).__rts.renderer.assets.failedCount)).toBe(0);
  }
  await page.getByRole('button', { name: 'Tech tree', exact: true }).click(); await page.locator('#tree-building').selectOption('dock');
  await expect(page.locator('[data-node="unit-dromon"]')).not.toHaveClass(/unavailable/);
  await page.locator('#tree-civilization').selectOption('britons'); await expect(page.locator('[data-node="unit-dromon"]')).toHaveClass(/unavailable/);
  await page.locator('#tree-building').selectOption('castle'); await expect(page.locator('[data-node="tech-warwolf"]')).toBeVisible();
  await expect(page.locator('[data-node="tech-greekFire"]')).toHaveCount(0); expect(errors).toEqual([]);
});

test('Warwolf is age-gated in the Castle and a commanded Trebuchet damages a nearby enemy after research', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message)); await begin(page, 'britons');
  await page.getByRole('button', { name: 'Research', exact: true }).click();
  const warwolf = page.getByRole('button', { name: 'Warwolf', exact: true }); await expect(warwolf).toBeDisabled();
  await page.evaluate(() => (window as any).__rts.game.completeResearch(1, 'imperialAge'));
  await expect(warwolf).toBeEnabled(); await warwolf.click(); await step(page, 40.1);
  const ids = await page.evaluate(() => {
    const d = (window as any).__rts, g = d.game; g.state.terrain.fill(0); g.rebuildGrid();
    const u = g.addUnit('trebuchet', 1, 40.5, 50.5); u.packed = false; u.stance = 'noAttack';
    const e = g.addUnit('militia', 2, 50.5, 50.5), near = g.addUnit('militia', 2, 50.5, 51.1);
    for (const enemy of [e, near]) Object.assign(enemy, { hp: 1000, maxHp: 1000, stance: 'noAttack' });
    d.renderer.center({ x: 45.5, y: 50.5 }); return { source: u.id, enemy: e.id, nearby: near.id };
  });
  await clickEntity(page, ids.source); await clickEntity(page, ids.enemy, 'right'); await step(page, .9);
  expect(await page.evaluate(() => (window as any).__rts.game.state.projectiles[0].blastRadius)).toBe(.5);
  await page.evaluate(ids => { const g = (window as any).__rts.game; g.setOrder(g.get(ids.source), { type: 'idle' }); }, ids); await step(page, 3);
  expect(await page.evaluate(ids => { const g = (window as any).__rts.game; return [g.get(ids.enemy).hp, g.get(ids.nearby).hp]; }, ids)).toEqual([801, 801]);
  expect(errors).toEqual([]);
});

test('Dock shortcuts keep Trade Cog and Cannon Galleon production separate from the Dromon', async ({ page }) => {
  const ids = await begin(page, 'byzantines');
  await page.evaluate(ids => (window as any).__rts.select([ids.dock]), ids);
  await page.keyboard.press('r');
  expect(await page.evaluate(ids => (window as any).__rts.game.get(ids.dock).queue.map((q: any) => q.kind), ids)).toEqual(['tradeCog']);
  await page.keyboard.press('v');
  expect(await page.evaluate(ids => (window as any).__rts.game.get(ids.dock).queue.map((q: any) => q.kind), ids)).toEqual(['tradeCog']);
  await page.evaluate(() => (window as any).__rts.game.completeResearch(1, 'imperialAge'));
  await page.keyboard.press('v');
  expect(await page.evaluate(ids => (window as any).__rts.game.get(ids.dock).queue.map((q: any) => q.kind), ids)).toEqual(['tradeCog', 'dromon']);
  await expect(page.getByRole('button', { name: 'Train dromon', exact: true }).locator('kbd')).toHaveText('V');
  await page.evaluate(ids => {
    const g = (window as any).__rts.game; while (g.get(ids.dock).queue.length) g.cancelProduction(ids.dock, 0);
    g.state.players[1].civilization = 'britons'; g.completeResearch(1, 'chemistry');
  }, ids);
  await page.keyboard.press('r'); await page.keyboard.press('c'); await page.keyboard.press('v');
  expect(await page.evaluate(ids => (window as any).__rts.game.get(ids.dock).queue.map((q: any) => q.kind), ids)).toEqual(['tradeCog', 'cannonGalleon']);
});
