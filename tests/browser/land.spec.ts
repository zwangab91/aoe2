import { test, expect } from '@playwright/test';
import { existsSync } from 'node:fs';

test('Franks train mounted crossbowmen, research their upgrades, and show the correct civilization tree', async ({ page }) => {
  await page.goto('/?test=1');
  await page.getByRole('button', { name: /^Single Player/ }).click();
  await page.locator('#civilization').selectOption('franks');
  await page.getByRole('button', { name: 'Begin your reign' }).click();
  await page.keyboard.press('Space');
  const ids = await page.evaluate(() => {
    const d = (window as any).__rts, g = d.game;
    g.state.ai.nextThink = g.state.ai.nextRaid = 1e9; g.state.nodes = []; g.state.terrain.fill(0); g.state.fog.fill(2);
    g.state.players[1].resources = { food: 10000, wood: 10000, gold: 10000, stone: 10000 };
    g.completeResearch(1, 'feudal'); g.completeResearch(1, 'castleAge');
    g.addBuilding('house', 1, 30, 50);
    const range = g.addBuilding('archery', 1, 35, 40), castle = g.addBuilding('castle', 1, 43, 40);
    g.rebuildGrid(); d.select([range.id]); d.renderer.center(range);
    return { range: range.id, castle: castle.id };
  });
  await expect(page.getByRole('button', { name: 'Train cavalry archer', exact: true })).toHaveCount(0);
  const train = page.getByRole('button', { name: 'Train mounted crossbowman', exact: true });
  await train.hover(); await expect(page.locator('#command-tooltip')).toContainText('40s');
  if (existsSync('public/de-ui/pack.json')) await expect(train.locator('[data-ui-icon="unit:mountedCrossbowman"]')).toHaveClass(/de-icon-ready/);
  await train.click(); await expect(page.locator('.queue-item')).toHaveCount(1);
  await page.evaluate(() => { const g = (window as any).__rts.game; for (let i = 0; i < 401; i++) g.tick(.1); });
  expect(await page.evaluate(() => (window as any).__rts.game.units(1).some((u: any) => u.kind === 'mountedCrossbowman'))).toBe(true);
  await page.evaluate(id => (window as any).__rts.select([id]), ids.castle);
  await page.getByRole('button', { name: 'Research', exact: true }).click();
  await expect(page.getByRole('button', { name: /Bearded Axe/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Ordonnance Companies', exact: true }).click();
  await page.evaluate(() => { const g = (window as any).__rts.game; for (let i = 0; i < 401; i++) g.tick(.1); g.completeResearch(1, 'imperialAge'); });
  await page.evaluate(id => (window as any).__rts.select([id]), ids.range);
  await page.getByRole('button', { name: 'Research', exact: true }).click();
  await page.getByRole('button', { name: 'Heavy Mounted Crossbowman', exact: true }).click();
  await page.evaluate(() => { const g = (window as any).__rts.game; for (let i = 0; i < 501; i++) g.tick(.1); });
  await page.getByRole('button', { name: 'Cranequins', exact: true }).click();
  await page.keyboard.press('Control+s'); await page.reload();
  await page.getByRole('button', { name: 'Continue saved game' }).click();
  expect(await page.evaluate(id => {
    const g = (window as any).__rts.game;
    return { version: g.state.version, units: g.units(1).map((u: any) => u.kind), queue: g.get(id).queue, cost: g.cost('unit', 'mountedCrossbowman') };
  }, ids.range)).toMatchObject({ version: 11, units: expect.arrayContaining(['heavyMountedCrossbowman']), queue: [expect.objectContaining({ kind: 'cranequins', paidCost: { food: 300, gold: 200 } })], cost: { wood: 40, gold: 39 } });
  await page.getByRole('button', { name: 'Tech tree', exact: true }).click();
  await page.locator('#tree-building').selectOption('archery');
  await expect(page.locator('[data-node="tech-heavyMountedCrossbowman"]')).toHaveAttribute('data-parents', 'unit-mountedCrossbowman');
  await expect(page.locator('[data-node="unit-cavalryArcher"]')).toHaveClass(/unavailable/);
  await page.locator('#tree-civilization').selectOption('byzantines');
  await expect(page.locator('[data-node="unit-mountedCrossbowman"]')).toHaveClass(/unavailable/);
  await expect(page.locator('[data-node="tech-cranequins"]')).toHaveClass(/unavailable/);
});

test('trebuchet armor updates in the selection panel when packing and deploying', async ({ page }) => {
  await page.goto('/?test=1'); await page.getByRole('button', { name: /^Single Player/ }).click();
  await page.getByRole('button', { name: 'Begin your reign' }).click(); await page.keyboard.press('Space');
  await page.evaluate(() => {
    const d = (window as any).__rts, g = d.game; g.state.ai.nextThink = 1e9;
    const u = g.addUnit('trebuchet', 1, 30.5, 48.5); u.stance = 'noAttack'; d.select([u.id]); d.renderer.center(u);
  });
  await expect(page.locator('.combat-stats [title="Armor"]')).toContainText('2/8');
  await page.getByRole('button', { name: 'Deploy', exact: true }).click();
  await page.evaluate(() => { for (let i = 0; i < 51; i++) (window as any).__rts.game.tick(.1); });
  await expect(page.locator('.combat-stats [title="Armor"]')).toContainText('1/150');
  await page.getByRole('button', { name: 'Pack', exact: true }).click();
  await page.evaluate(() => { for (let i = 0; i < 51; i++) (window as any).__rts.game.tick(.1); });
  await expect(page.locator('.combat-stats [title="Armor"]')).toContainText('2/8');
});
