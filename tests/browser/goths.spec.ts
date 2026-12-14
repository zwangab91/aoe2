import { test, expect, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';

async function begin(page: Page) {
  await page.goto('/?test=1'); await page.getByRole('button', { name: /^Single Player/ }).click();
  await page.locator('#civilization').selectOption('goths'); await page.getByRole('button', { name: 'Begin your reign' }).click(); await page.keyboard.press('Space');
  return page.evaluate(() => {
    const d = (window as any).__rts, g = d.game;
    g.state.ai.nextThink = g.state.ai.nextRaid = g.state.fogTimer = 1e9;
    g.state.nodes = []; g.state.units = []; g.state.terrain.fill(0); g.state.fog.fill(2);
    g.state.players[1].resources = { food: 10000, wood: 10000, gold: 10000, stone: 10000 };
    g.completeResearch(1, 'castleAge');
    const castle = g.addBuilding('castle', 1, 38, 40), barracks = g.addBuilding('barracks', 1, 45.5, 40.5), worker = g.addUnit('villager', 1, 42, 46);
    g.addBuilding('house', 1, 30, 50); g.rebuildGrid(); d.select([castle.id]); d.renderer.center(castle); d.renderer.zoom = 1;
    return { castle: castle.id, barracks: barracks.id, worker: worker.id };
  });
}
async function step(page: Page, seconds: number) { await page.evaluate(s => { for (let i = 0; i < Math.round(s * 10); i++) (window as any).__rts.game.tick(.1); }, seconds); }
async function select(page: Page, id: number) { await page.evaluate(id => (window as any).__rts.select([id]), id); }

test('Goth Loom, Anarchy, Barracks shortcuts and paid elite production work through the HUD and Save/Continue', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message)); const ids = await begin(page);
  await page.keyboard.press('h'); await page.getByRole('button', { name: 'Loom', exact: true }).click(); await step(page, 1.1);
  expect(await page.evaluate(() => (window as any).__rts.game.state.players[1].techs)).toContain('loom');
  await select(page, ids.barracks); const train = page.getByRole('button', { name: 'Train huskarl', exact: true });
  await expect(train).toBeDisabled(); await expect(train).toHaveAttribute('aria-description', /Requires Anarchy/);
  await select(page, ids.castle); await page.getByRole('button', { name: 'Research', exact: true }).click();
  await page.getByRole('button', { name: 'Anarchy', exact: true }).click(); await step(page, 40.1);
  await select(page, ids.barracks); await expect(train).toBeEnabled(); await train.hover(); await expect(page.locator('#command-tooltip')).toContainText('10.8s');
  if (existsSync('public/de-ui/pack.json')) await expect(train.locator('[data-ui-icon="unit:huskarl"]')).toHaveClass(/de-icon-ready/);
  await train.click(); await page.keyboard.press('e');
  expect(await page.evaluate(id => (window as any).__rts.game.get(id).queue.map((q: any) => q.paidCost), ids.barracks)).toEqual([{ food: 56, gold: 26 }, { food: 56, gold: 26 }]);
  await page.evaluate(() => (window as any).__rts.game.completeResearch(1, 'imperialAge'));
  await select(page, ids.castle); await page.getByRole('button', { name: 'Research', exact: true }).click();
  await page.getByRole('button', { name: 'Elite Huskarl', exact: true }).click(); await page.getByRole('button', { name: 'Perfusion', exact: true }).click(); await step(page, 80.1);
  await select(page, ids.barracks); const elite = page.getByRole('button', { name: 'Train elite huskarl', exact: true });
  await elite.hover(); await expect(page.locator('#command-tooltip')).toContainText('5.4s'); await elite.click(); await step(page, 2);
  const queued = await page.evaluate(id => (window as any).__rts.game.get(id).queue[0], ids.barracks);
  expect(queued.paidCost).toEqual({ food: 52, gold: 24 });
  await page.keyboard.press('Control+s'); await page.reload();
  await page.evaluate(() => window.addEventListener('click', () => window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' })), { once: true }));
  await page.getByRole('button', { name: 'Continue saved game' }).click(); await select(page, ids.barracks);
  expect(await page.evaluate(id => (window as any).__rts.game.get(id).queue[0], ids.barracks)).toEqual(queued);
  await step(page, 4); expect(await page.evaluate(() => (window as any).__rts.game.units(1).filter((u: any) => u.kind === 'eliteHuskarl').length)).toBe(3);
  await page.keyboard.press('z'); await expect(page.locator('#selection-content h2')).toHaveText('3 units selected');
  if (existsSync('public/de-assets/pack.json')) expect(await page.evaluate(() => (window as any).__rts.renderer.assets.failedCount)).toBe(0);
  expect(errors).toEqual([]);
});

test('Goth phone technology trees show both Huskarl producers, prerequisites and forbidden stone defenses', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto('/');
  await page.getByRole('button', { name: /^Technology Tree/ }).click(); await page.locator('#tree-civilization').selectOption('goths');
  await page.locator('#tree-building').selectOption('barracks');
  const barracks = page.locator('[data-node="unit-huskarl-barracks"]'); await expect(barracks).toHaveAttribute('data-parents', 'tech-anarchy');
  await barracks.click(); await expect(page.locator('#tree-info')).toContainText('Barracks production requires Anarchy');
  await expect(page.locator('[data-node="unit-eliteHuskarl-barracks"]')).toHaveAttribute('data-parents', 'tech-eliteHuskarl tech-anarchy');
  await page.locator('#tree-building').selectOption('all');
  expect(await page.locator('[data-node]').evaluateAll(nodes => new Set(nodes.map(n => n.getAttribute('data-node'))).size === nodes.length)).toBe(true);
  await page.locator('#tree-building').selectOption('castle'); await expect(page.locator('[data-node="tech-eliteHuskarl"]')).toHaveAttribute('data-parents', 'unit-huskarl');
  await page.locator('#tree-building').selectOption('dock'); await expect(page.locator('[data-node="unit-dromon"]')).not.toHaveClass(/unavailable/);
  await expect(page.locator('[data-node="unit-cannonGalleon"]')).toHaveClass(/unavailable/);
  const ids = await begin(page); await select(page, ids.worker); await page.getByRole('button', { name: 'Build', exact: true }).click();
  for (const kind of ['wall', 'gate', 'bombardTower']) await expect(page.locator(`[data-action="build"][data-kind="${kind}"]`)).toBeDisabled();
  await expect(page.locator('[data-action="build"][data-kind="palisade"]')).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
