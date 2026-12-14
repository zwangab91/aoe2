import { test, expect, type Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';

async function begin(page: Page) {
  await page.goto('/?test=1'); await page.getByRole('button', { name: /^Single Player/ }).click();
  await page.locator('#civilization').selectOption('spanish');
  await page.getByRole('button', { name: 'Begin your reign' }).click(); await page.keyboard.press('Space');
  return page.evaluate(() => {
    const d = (window as any).__rts, g = d.game;
    g.state.ai.nextThink = g.state.ai.nextRaid = g.state.fogTimer = 1e9;
    g.state.nodes = []; g.state.units = []; g.state.terrain.fill(0); g.state.fog.fill(2);
    g.state.players[1].resources = { food: 10000, wood: 10000, gold: 10000, stone: 10000 };
    g.completeResearch(1, 'castleAge'); g.addBuilding('house', 1, 30, 50);
    const castle = g.addBuilding('castle', 1, 38, 40), monastery = g.addBuilding('monastery', 1, 45.5, 40.5), smith = g.addBuilding('blacksmith', 1, 34.5, 46.5);
    g.rebuildGrid(); d.select([castle.id]); d.renderer.center(castle); d.renderer.zoom = 1;
    return { castle: castle.id, monastery: monastery.id, smith: smith.id };
  });
}
async function step(page: Page, seconds: number) {
  await page.evaluate(seconds => { const g = (window as any).__rts.game; for (let i = 0; i < Math.round(seconds * 10); i++) g.tick(.1); }, seconds);
}
async function select(page: Page, id: number) { await page.evaluate(id => (window as any).__rts.select([id]), id); }
async function clickEntity(page: Page, id: number, button: 'left' | 'right' = 'left') {
  const point = await page.evaluate(id => {
    const d = (window as any).__rts, e = d.game.get(id), p = d.renderer.worldToScreen(e.x, e.y);
    for (let y = -65; y <= 10; y += 5) for (let x = -15; x <= 15; x += 5) if (d.renderer.hitTest(d.game, p.x + x, p.y + y)?.id === id) return { x: p.x + x, y: p.y + y };
    throw Error('No visible sprite hit for ' + id);
  }, id);
  const box = await page.locator('#world').boundingBox(); if (!box) throw Error('Missing battlefield');
  await page.mouse.click(box.x + point.x, box.y + point.y, { button });
}

test('Spanish setup, native portraits, training, upgrades and civilization-tree restrictions work together', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message)); const ids = await begin(page);
  const train = page.getByRole('button', { name: 'Train conquistador', exact: true });
  await train.hover(); await expect(page.locator('#command-tooltip')).toContainText('26s');
  if (existsSync('public/de-ui/pack.json')) await expect(train.locator('[data-ui-icon="unit:conquistador"]')).toHaveClass(/de-icon-ready/);
  await train.click(); await step(page, 26.1);
  await select(page, ids.monastery); await page.getByRole('button', { name: 'Train missionary', exact: true }).click(); await step(page, 51.1);
  expect(await page.evaluate(() => (window as any).__rts.game.units(1).map((u: any) => u.kind))).toEqual(expect.arrayContaining(['conquistador', 'missionary']));
  if (existsSync('public/de-assets/pack.json')) {
    await expect.poll(() => page.evaluate(() => (window as any).__rts.renderer.assets.stats.unitDraws)).toBeGreaterThan(0);
    expect(await page.evaluate(() => (window as any).__rts.renderer.assets.failedCount)).toBe(0);
  }
  await select(page, ids.castle); await page.getByRole('button', { name: 'Research', exact: true }).click();
  await page.getByRole('button', { name: 'Inquisition', exact: true }).click(); await step(page, 40.1);
  await page.evaluate(() => (window as any).__rts.game.completeResearch(1, 'imperialAge'));
  await page.getByRole('button', { name: 'Elite Conquistador', exact: true }).click(); await step(page, 60.1);
  await expect(page.getByRole('button', { name: 'Supremacy', exact: true })).toBeEnabled();
  expect(await page.evaluate(() => (window as any).__rts.game.units(1).map((u: any) => u.kind))).toContain('eliteConquistador');
  await page.getByRole('button', { name: 'Tech tree', exact: true }).click();
  await page.locator('#tree-building').selectOption('castle');
  await expect(page.locator('[data-node="tech-eliteConquistador"]')).toHaveAttribute('data-parents', 'unit-conquistador');
  await expect(page.locator('[data-node="tech-inquisition"]')).toHaveClass(/researched/);
  await page.locator('#tree-building').selectOption('archery');
  await expect(page.locator('[data-node="tech-crossbowman"]')).toHaveClass(/unavailable/);
  await expect(page.locator('[data-node="unit-cavalryArcher"]')).toHaveClass(/unavailable/);
  await expect(page.locator('[data-node="unit-mountedCrossbowman"]')).not.toHaveClass(/unavailable/);
  await page.locator('#tree-building').selectOption('monastery'); await expect(page.locator('[data-node="unit-missionary"]')).toBeVisible();
  await page.locator('#tree-civilization').selectOption('britons'); await expect(page.locator('[data-node="unit-missionary"]')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('Missionary canvas commands heal, convert and deliver a saved relic even with an older optional atlas', async ({ page }) => {
  // Old installations share this atlas generation but do not have the Spanish
  // subset. They must keep working using the original procedural fallback.
  if (existsSync('public/de-assets/pack.json')) {
    const old = JSON.parse(readFileSync('public/de-assets/pack.json', 'utf8')); delete old.civilizations.spanish;
    await page.route('**/de-assets/pack.json', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(old) }));
  }
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message)); const ids = await begin(page);
  const units = await page.evaluate(() => {
    const d = (window as any).__rts, g = d.game, missionary = g.addUnit('missionary', 1, 43, 46), ally = g.addUnit('militia', 1, 45, 46), enemy = g.addUnit('knight', 2, 47, 46);
    ally.hp = 10; ally.stance = enemy.stance = 'noAttack';
    const relic = { entity: 'resource', id: g.state.nextId++, kind: 'relic', resource: 'gold', x: 42.5, y: 47.5, amount: 1, variant: 0 };
    g.state.nodes.push(relic); g.rebuildGrid(); d.renderer.center(missionary);
    return { missionary: missionary.id, ally: ally.id, enemy: enemy.id, relic: relic.id };
  });
  await clickEntity(page, units.missionary); await expect(page.locator('#selection-content h2')).toHaveText('Missionary');
  await expect(page.locator('#selected-status')).toContainText('100% faith');
  await clickEntity(page, units.ally, 'right'); await step(page, 2);
  expect(await page.evaluate(id => (window as any).__rts.game.get(id).hp, units.ally)).toBe(15);
  await clickEntity(page, units.enemy, 'right'); await step(page, 11);
  expect(await page.evaluate(id => (window as any).__rts.game.get(id).owner, units.enemy)).toBe(1);
  await clickEntity(page, units.relic, 'right'); await step(page, 2);
  await expect(page.locator('#selected-status')).toContainText('Carrying relic');
  await page.keyboard.press('Control+s'); await page.reload();
  await page.evaluate(() => window.addEventListener('click', () => window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' })), { once: true }));
  await page.getByRole('button', { name: 'Continue saved game' }).click(); await step(page, 10);
  expect(await page.evaluate(id => (window as any).__rts.game.get(id).relics, ids.monastery)).toEqual([units.relic]);
  await page.keyboard.press('z');
  await expect(page.locator(`[data-unit-id="${units.missionary}"]`)).toBeVisible();
  expect(errors).toEqual([]);
});

test('Spanish UI shows actual construction time and zero-gold blacksmith costs, with one research reward after reload', async ({ page }) => {
  const ids = await begin(page);
  await page.evaluate(() => { const d = (window as any).__rts, g = d.game; g.state.players[1].resources.gold = 0; const v = g.addUnit('villager', 1, 31, 42); d.select([v.id]); });
  await page.getByRole('button', { name: 'House', exact: true }).hover();
  await expect(page.locator('#command-tooltip')).toContainText('19.2s with one builder');
  await select(page, ids.smith); await page.getByRole('button', { name: 'Research', exact: true }).click();
  const fletching = page.getByRole('button', { name: 'Fletching', exact: true }); await expect(fletching).toBeEnabled(); await fletching.click();
  await step(page, 20); await page.keyboard.press('Control+s'); await page.reload();
  await page.evaluate(() => window.addEventListener('click', () => window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' })), { once: true }));
  await page.getByRole('button', { name: 'Continue saved game' }).click(); await step(page, 10.1);
  expect(await page.evaluate(() => (window as any).__rts.game.state.players[1].resources.gold)).toBe(20);
  await select(page, ids.smith); await page.getByRole('button', { name: 'Research', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Fletching', exact: true })).toHaveCount(0);
});
