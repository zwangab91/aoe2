import { test, expect, type Page } from '@playwright/test';

async function begin(page: Page) {
  await page.goto('/?test=1');
  await page.getByRole('button', { name: /^Single Player/ }).click();
  await page.getByRole('button', { name: 'Begin your reign' }).click();
  await page.keyboard.press('Space');
  await page.evaluate(() => {
    const g = (window as any).__rts.game;
    g.state.ai.nextThink = g.state.ai.nextRaid = g.state.fogTimer = 1e9;
    g.state.nodes = []; g.state.terrain.fill(0); g.state.fog.fill(2);
    g.state.players[1].resources = { food: 10000, wood: 10000, gold: 10000, stone: 10000 };
    g.rebuildGrid();
  });
}

test('global queue tracks separate production buildings, preserves focus, navigates, refunds and survives saves', async ({ page }) => {
  await begin(page);
  const ids = await page.evaluate(() => {
    const d = (window as any).__rts, g = d.game; g.completeResearch(1, 'feudal');
    g.addBuilding('house', 1, 20, 40); g.addBuilding('house', 1, 24, 40);
    const town = g.buildings(1).find((b: any) => b.kind === 'townCenter'), barracks = g.addBuilding('barracks', 1, 32, 40), smith = g.addBuilding('blacksmith', 1, 37, 40), enemy = g.addBuilding('barracks', 2, 65, 40);
    for (const result of [g.train(town.id, 'villager'), g.train(town.id, 'villager'), g.train(barracks.id, 'militia'), g.train(barracks.id, 'militia'), g.research(smith.id, 'fletching'), g.train(enemy.id, 'militia')]) if (result) throw new Error(result);
    d.select([]); return { town: town.id, barracks: barracks.id, smith: smith.id, enemy: enemy.id };
  });
  const queue = page.locator('#global-queue'), town = queue.locator(`[data-kind="${ids.town}"]`), barracks = queue.locator(`[data-kind="${ids.barracks}"]`);
  await expect(queue.locator('button')).toHaveCount(3);
  await expect(queue.locator(`[data-kind="${ids.enemy}"]`)).toHaveCount(0);
  await expect(town.locator('.global-queue-count')).toHaveText('2');
  await town.focus(); const node = await town.elementHandle();
  await page.evaluate(() => { for (let i = 0; i < 50; i++) (window as any).__rts.game.tick(.1); });
  await expect(town.getByRole('progressbar')).toHaveAttribute('aria-valuenow', /^(19|20)$/);
  expect(await node!.evaluate(e => e.isConnected)).toBe(true); await expect(town).toBeFocused();
  await barracks.click();
  await expect(page.locator('#selection-content h2')).toHaveText('Barracks');
  expect(await page.evaluate(() => (window as any).__rts.renderer.camera)).toMatchObject({ x: 32, y: 40 });
  const before = await page.evaluate(() => ({ ...(window as any).__rts.game.state.players[1].resources }));
  await page.locator('.queue-item').first().click();
  const after = await page.evaluate(() => (window as any).__rts.game.state.players[1].resources);
  expect(after.food - before.food).toBe(50); expect(after.gold - before.gold).toBe(20);
  await expect(barracks.locator('.global-queue-count')).toHaveText('1');
  await page.keyboard.press('Control+s'); await page.reload();
  await page.getByRole('button', { name: 'Continue saved game' }).click(); await page.keyboard.press('Space');
  await expect(queue.locator('button')).toHaveCount(3);
  await expect(barracks.locator('.global-queue-count')).toHaveText('1');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Objectives', exact: true }).click();
  const smith = queue.locator(`[data-kind="${ids.smith}"]`);
  await smith.scrollIntoViewIfNeeded(); await expect(smith).toBeInViewport(); await smith.click();
  await expect(page.locator('#selection-content h2')).toHaveText('Blacksmith');
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  await page.evaluate(() => { for (let i = 0; i < 701; i++) (window as any).__rts.game.tick(.1); });
  await expect(queue).toBeHidden();
  expect(await page.evaluate(() => (window as any).__rts.game.state.players[1].techs)).toContain('fletching');
});

test('train buttons accept housed orders, explain the wait, refund, save and resume when housing is available', async ({ page }) => {
  await begin(page);
  const id = await page.evaluate(() => {
    const d = (window as any).__rts, g = d.game;
    g.state.units = g.state.units.filter((u: any) => u.owner !== 1);
    const town = g.buildings(1).find((b: any) => b.kind === 'townCenter');
    g.state.buildings = g.state.buildings.filter((b: any) => b.owner !== 1 || b.id === town.id);
    for (let i = 0; i < 5; i++) g.addUnit('villager', 1, 20 + i, 40);
    g.rebuildGrid(); d.select([town.id]); return town.id;
  });
  const train = page.getByRole('button', { name: 'Train villager', exact: true });
  await expect(train).toBeEnabled(); await train.hover();
  await expect(page.locator('#command-tooltip')).toContainText('Queued units wait for population space.');
  await expect(train).toHaveAttribute('aria-description', /wait for population space/);
  await train.click(); await train.click();
  expect(await page.evaluate(() => (window as any).__rts.game.state.players[1].resources.food)).toBe(9900);
  const job = page.locator(`#global-queue [data-kind="${id}"]`);
  await expect(job).toHaveAccessibleName(/Population limit/);
  await expect(job).toHaveClass(/queue-blocked/);
  await expect(job.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
  await page.evaluate(() => { for (let i = 0; i < 100; i++) (window as any).__rts.game.tick(.1); });
  await expect(job.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
  await page.locator('.queue-item').last().click();
  expect(await page.evaluate(() => (window as any).__rts.game.state.players[1].resources.food)).toBe(9950);
  await page.keyboard.press('Control+s'); await page.reload();
  await page.evaluate(() => window.addEventListener('click', () => window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' })), { once: true }));
  await page.getByRole('button', { name: 'Continue saved game' }).click();
  await expect(job).toHaveAccessibleName(/Population limit/);
  expect(await page.evaluate(id => (window as any).__rts.game.get(id).queue, id)).toMatchObject([{ kind: 'villager', elapsed: 0, paidCost: { food: 50 } }]);
  await page.evaluate(id => (window as any).__rts.select([id]), id); await train.hover();
  await expect(page.locator('#command-tooltip')).toContainText('Queued units wait for population space.');
  await page.evaluate(() => {
    const g = (window as any).__rts.game; g.addBuilding('house', 1, 30, 40);
    for (let i = 0; i < 251; i++) g.tick(.1);
  });
  await expect(page.locator('#global-queue')).toBeHidden();
  expect(await page.evaluate(() => (window as any).__rts.game.population(1))).toBe(6);
  await train.hover(); await expect(page.locator('#command-tooltip')).not.toContainText('wait for population space');
  await expect(train).toBeEnabled();
});

test('group portraits include every unit, show live damage and upgrades, and work in portrait layout', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message)); await begin(page);
  const ids = await page.evaluate(() => {
    const d = (window as any).__rts, g = d.game;
    const units = Array.from({ length: 24 }, (_, i) => g.addUnit(i < 18 ? 'militia' : 'spearman', 1, 32 + i % 6, 40 + Math.floor(i / 6)));
    units.forEach((u: any) => u.stance = 'noAttack'); units[0].hp = 5; d.select(units.map((u: any) => u.id)); return units.map((u: any) => u.id);
  });
  const group = page.locator('.group-units'), injured = group.locator(`[data-unit-id="${ids[0]}"]`);
  await expect(group.locator('button')).toHaveCount(24); await expect(injured).toHaveAttribute('data-health', 'low');
  await expect(injured.locator('.group-health')).toHaveAttribute('aria-valuenow', '5');
  await page.evaluate(() => (window as any).__rts.game.completeResearch(1, 'manAtArms'));
  await expect(injured).toHaveAccessibleName(/Man-at-Arms: 10 \/ 45 HP/);
  await page.evaluate(id => { const g = (window as any).__rts.game; g.get(id).hp = 0; g.tick(.1); }, ids[3]);
  await expect(group.locator('button')).toHaveCount(23);
  await expect(page.locator('#selection-content h2')).toHaveText('23 units selected');
  await page.setViewportSize({ width: 390, height: 844 });
  const last = group.locator(`[data-unit-id="${ids[23]}"]`); await last.scrollIntoViewIfNeeded(); await expect(last).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  await last.click(); await expect(page.locator('#selection-content h2')).toHaveText('Spearman');
  await expect(group).toHaveCount(0); expect(errors).toEqual([]);
});
