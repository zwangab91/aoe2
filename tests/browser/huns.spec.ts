import { test, expect, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';

const step = (page: Page, seconds: number) => page.evaluate(seconds => { for (let i = 0; i < Math.round(seconds * 10); i++) (window as any).__rts.game.tick(.1); }, seconds);
const select = (page: Page, id: number) => page.evaluate(id => { const d = (window as any).__rts; d.select([id]); d.renderer.center(d.game.get(id)); }, id);
async function restore(page: Page) {
  await page.keyboard.press('Control+s'); await page.reload();
  await page.evaluate(() => window.addEventListener('click', () => window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' })), { once: true }));
  await page.getByRole('button', { name: 'Continue saved game' }).click();
  await page.evaluate(() => { const g = (window as any).__rts.game; g.aiEnabled = false; g.state.fogTimer = 1e9; });
}
async function begin(page: Page) {
  await page.goto('/?test=1'); await page.getByRole('button', { name: /^Single Player/ }).click(); await page.locator('#civilization').selectOption('huns');
  await page.getByRole('button', { name: 'Begin your reign' }).click(); await page.keyboard.press('Space');
  return page.evaluate(() => {
    const d = (window as any).__rts, g = d.game; g.aiEnabled = false; g.state.ai.nextThink = g.state.ai.nextRaid = g.state.fogTimer = 1e9;
    g.state.units = []; g.state.buildings = []; g.state.nodes = []; g.state.terrain.fill(0); g.state.fog.fill(2); g.state.opponentView.fog.fill(2);
    g.completeResearch(1, 'imperialAge'); g.state.players[1].resources = { food: 10000, wood: 10000, gold: 10000, stone: 10000 };
    g.addBuilding('townCenter', 1, 20, 20); g.addBuilding('townCenter', 2, 85, 80);
    const castle = g.addBuilding('castle', 1, 40, 40), stable = g.addBuilding('stable', 1, 46.5, 40.5), unit = g.addUnit('tarkan', 1, 39.5, 44.5); unit.hp = 75; unit.stance = 'noAttack';
    g.rebuildGrid(); d.select([castle.id]); d.renderer.center(castle); return { castle: castle.id, stable: stable.id, unit: unit.id };
  });
}

test('the Huns opening shows 100 wood, full configured housing and an unavailable House, preserving paid Villager production through Continue', async ({ page }) => {
  await page.goto('/?test=1'); await page.getByRole('button', { name: /^Single Player/ }).click(); await page.locator('#civilization').selectOption('huns'); await page.locator('#population-limit').selectOption('75');
  await page.getByRole('button', { name: 'Begin your reign' }).click(); await page.keyboard.press('Space');
  await page.evaluate(() => { const d = (window as any).__rts; d.game.aiEnabled = false; d.game.state.ai.nextThink = d.game.state.ai.nextRaid = 1e9; d.select([d.game.units(1).find((u: any) => u.kind === 'villager').id]); });
  await expect(page.locator('#resource-wood')).toHaveText('100'); await expect(page.locator('#population')).toContainText('/ 75'); await expect(page.getByRole('button', { name: 'House', exact: true })).toBeDisabled();
  await page.keyboard.press('h'); await page.getByRole('button', { name: 'Train villager', exact: true }).click(); await step(page, 12); await restore(page); await step(page, 13.1);
  await expect(page.locator('#population')).toContainText('5'); await expect(page.locator('#population')).toContainText('/ 75'); await expect(page.locator('#resource-wood')).toHaveText('100'); await expect(page.locator('#resource-food')).toHaveText('150');
  expect(await page.evaluate(() => (window as any).__rts.game.buildings(1).some((b: any) => b.kind === 'house'))).toBe(false);
});

test('paid Marauders unlocks a faster Stable queue and Elite research updates queued names, portraits and recruits through saves', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message)); const f = await begin(page);
  await select(page, f.stable); await expect(page.getByRole('button', { name: 'Train tarkan', exact: true })).toBeDisabled();
  await select(page, f.castle); await page.getByRole('button', { name: 'Research', exact: true }).click(); await page.getByRole('button', { name: 'Marauders', exact: true }).click(); await step(page, 20); await restore(page); await step(page, 20.1);
  await select(page, f.stable); await page.getByRole('button', { name: 'Train tarkan', exact: true }).click(); await expect(page.locator('#production-queue .queue-item')).toHaveAttribute('aria-label', /12s remaining/); await step(page, 12);
  await select(page, f.castle); await page.getByRole('button', { name: 'Research', exact: true }).click(); await page.getByRole('button', { name: 'Elite Tarkan', exact: true }).click(); await step(page, 40);
  await select(page, f.stable); await page.keyboard.press('e'); await step(page, 5.1);
  const localQueue = page.locator('#production-queue .queue-item'), globalQueue = page.locator(`#global-queue [data-kind="${f.stable}"]`);
  await expect(localQueue).toHaveAttribute('aria-label', /Cancel elite tarkan/); await expect(globalQueue).toHaveAttribute('aria-label', /Stable: Elite Tarkan/);
  if (existsSync('public/de-ui/pack.json')) { await expect(localQueue.locator('[data-ui-icon="unit:eliteTarkan"]')).toHaveClass(/de-icon-ready/); await expect(globalQueue.locator('[data-ui-icon="unit:eliteTarkan"]')).toHaveClass(/de-icon-ready/); }
  await restore(page); await select(page, f.stable); await expect(page.locator('#production-queue .queue-item')).toHaveAttribute('aria-label', /Cancel elite tarkan/); await step(page, 7);
  const result = await page.evaluate(f => { const g = (window as any).__rts.game; return { units: g.units(1).filter((u: any) => u.kind === 'eliteTarkan').length, resources: g.state.players[1].resources, hp: g.get(f.unit).hp }; }, f);
  expect(result).toEqual({ units: 3, resources: { food: 8880, wood: 9700, gold: 9180, stone: 10000 }, hp: 125 }); await select(page, f.unit); await expect(page.locator('#selection-content h2')).toHaveText('Elite Tarkan'); await expect(page.locator('#selection-content')).toContainText('125 / 150'); expect(errors).toEqual([]);
});

test('phone paid Atheism restores partial research and displays delayed objective years and the private-view relic income rate', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true }), page = await context.newPage();
  try {
    const errors: string[] = []; page.on('pageerror', e => errors.push(e.message)); const f = await begin(page);
    const monastery = await page.evaluate(() => {
      const g = (window as any).__rts.game; g.state.options.victory = 'standard'; g.addBuilding('wonder', 1, 30, 30); g.addBuilding('wonder', 2, 65, 65); const m = g.addBuilding('monastery', 2, 60.5, 60.5), id = g.state.nextId++;
      g.state.nodes.push({ entity: 'resource', id, kind: 'relic', resource: 'gold', x: m.x, y: m.y, amount: 0, variant: 0 }); m.relics.push(id); g.rebuildGrid(); return m.id;
    });
    await page.getByRole('button', { name: 'Research', exact: true }).tap(); await page.getByRole('button', { name: 'Atheism', exact: true }).tap(); await step(page, 30); await page.getByRole('button', { name: 'Objectives', exact: true }).tap(); await expect(page.locator('#objective-list')).toContainText('Your Wonder victory: 194 years remaining');
    await restore(page); await step(page, 30.1); await page.getByRole('button', { name: 'Objectives', exact: true }).tap(); await expect(page.locator('#objective-list')).toContainText('Your Wonder victory: 288 years remaining'); await expect(page.locator('#objective-list')).toContainText('Opponent’s relic victory: 288 years remaining');
    expect(await page.evaluate(() => (window as any).__rts.game.state.players[1].resources)).toEqual({ food: 9500, wood: 9700, gold: 10000, stone: 10000 });
    const observed = await page.evaluate(async () => { const { playerView } = await import('/src/network/view.ts' as string), d = (window as any).__rts; d.game.state = playerView(d.game.state, 2); d.select([]); return { duration: d.game.state.observedVictoryDuration, rate: d.game.state.observedRelicGoldRate, enemyTechs: d.game.state.players[2].techs }; });
    expect(observed).toEqual({ duration: 1500, rate: .25, enemyTechs: [] }); await expect(page.locator('#objective-list')).toContainText('Your relic victory: 288 years remaining'); await select(page, monastery); await expect(page.locator('#selected-status')).toContainText('0.25 gold per game second');
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false); await expect(page.locator('#minimap')).toBeVisible(); expect(errors).toEqual([]);
  } finally { await context.close(); }
});

test('the phone Huns technology tree links both Tarkan producers and marks Houses and unavailable upgrades', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto('/'); await page.getByRole('button', { name: /^Technology Tree/ }).click(); await page.locator('#tree-civilization').selectOption('huns'); await expect(page.locator('.civilization-bonuses')).toContainText('Do not need houses');
  await page.locator('#tree-building').selectOption('stable'); const tarkan = page.locator('[data-node="unit-tarkan-stable"]'), elite = page.locator('[data-node="unit-eliteTarkan-stable"]'); await expect(tarkan).toBeAttached(); await expect(tarkan).toHaveAttribute('data-parents', 'tech-marauders'); await expect(elite).toHaveAttribute('data-parents', /tech-eliteTarkan.*tech-marauders/);
  await page.locator('#tree-building').selectOption('house'); await expect(page.locator('[data-node="building-house"]')).toHaveClass(/unavailable/); await page.locator('#tree-building').selectOption('university'); await expect(page.locator('[data-node="tech-siphons"]')).toHaveClass(/unavailable/);
  await page.locator('#tree-building').selectOption('castle'); await expect(page.locator('[data-node="tech-marauders"]')).toBeAttached(); await expect(page.locator('[data-node="tech-atheism"]')).toBeAttached(); expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
});
