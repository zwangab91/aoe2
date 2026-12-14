import { test, expect, type Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';

async function begin(page: Page) {
  await page.goto('/?test=1'); await page.getByRole('button', { name: /^Single Player/ }).click();
  await page.locator('#civilization').selectOption('celts');
  await page.getByRole('button', { name: 'Begin your reign' }).click(); await page.keyboard.press('Space');
  return page.evaluate(() => {
    const d = (window as any).__rts, g = d.game;
    g.state.ai.nextThink = g.state.ai.nextRaid = g.state.fogTimer = 1e9;
    g.state.nodes = []; g.state.units = []; g.state.terrain.fill(0); g.state.fog.fill(2);
    g.state.players[1].resources = { food: 10000, wood: 10000, gold: 10000, stone: 10000 };
    g.completeResearch(1, 'castleAge');
    const castle = g.addBuilding('castle', 1, 38, 40), workshop = g.addBuilding('siegeWorkshop', 1, 45.5, 40.5);
    g.addBuilding('house', 1, 30, 50); g.rebuildGrid();
    d.select([castle.id]); d.renderer.center(castle); d.renderer.zoom = 1;
    return { castle: castle.id, workshop: workshop.id };
  });
}
async function step(page: Page, seconds: number) {
  await page.evaluate(seconds => { const g = (window as any).__rts.game; for (let i = 0; i < Math.round(seconds * 10); i++) g.tick(.1); }, seconds);
}
async function select(page: Page, id: number) { await page.evaluate(id => (window as any).__rts.select([id]), id); }

test('Celt setup, Woad portraits, paid training and unique research are playable through the HUD and tree', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message)); const ids = await begin(page);
  const train = page.getByRole('button', { name: 'Train woad raider', exact: true });
  await train.hover(); await expect(page.locator('#command-tooltip')).toContainText('10s');
  if (existsSync('public/de-ui/pack.json')) await expect(train.locator('[data-ui-icon="unit:woadRaider"]')).toHaveClass(/de-icon-ready/);
  await train.click(); await step(page, 10.1);
  const woad = await page.evaluate(() => {
    const g = (window as any).__rts.game, u = g.units(1).find((u: any) => u.kind === 'woadRaider');
    u.hp = 20; u.x = 41; u.y = 42; u.stance = 'noAttack'; return u.id;
  });
  await page.getByRole('button', { name: 'Research', exact: true }).click();
  await page.getByRole('button', { name: 'Stronghold', exact: true }).click(); await step(page, 40);
  expect(await page.evaluate(id => (window as any).__rts.game.get(id).hp, woad)).toBeCloseTo(25.05, 6);
  await page.evaluate(() => (window as any).__rts.game.completeResearch(1, 'imperialAge'));
  await page.getByRole('button', { name: 'Elite Woad Raider', exact: true }).click(); await step(page, 45.1);
  await page.getByRole('button', { name: 'Furor Celtica', exact: true }).click(); await step(page, 50.1);
  await select(page, ids.workshop); const ram = page.getByRole('button', { name: 'Train battering ram', exact: true });
  await ram.hover(); await expect(page.locator('#command-tooltip')).toContainText('30s'); await ram.click(); await step(page, 30.1);
  expect(await page.evaluate(() => (window as any).__rts.game.units(1).map((u: any) => [u.kind, u.maxHp]))).toEqual(expect.arrayContaining([['eliteWoadRaider', 85], ['ram', 245]]));
  if (existsSync('public/de-assets/pack.json')) {
    await expect.poll(() => page.evaluate(() => (window as any).__rts.renderer.assets.stats.unitDraws)).toBeGreaterThan(0);
    expect(await page.evaluate(() => (window as any).__rts.renderer.assets.failedCount)).toBe(0);
  }
  await page.getByRole('button', { name: 'Tech tree', exact: true }).click();
  await page.locator('#tree-building').selectOption('castle');
  await expect(page.locator('[data-node="tech-eliteWoadRaider"]')).toHaveAttribute('data-parents', 'unit-woadRaider');
  for (const tech of ['stronghold', 'furorCeltica']) await expect(page.locator(`[data-node="tech-${tech}"]`)).toHaveClass(/researched/);
  await page.locator('#tree-building').selectOption('barracks'); await expect(page.locator('[data-node="tech-squires"]')).toHaveClass(/unavailable/);
  await page.locator('#tree-building').selectOption('stable'); await expect(page.locator('[data-node="tech-paladin"]')).not.toHaveClass(/unavailable/);
  await page.locator('#tree-civilization').selectOption('britons'); await page.locator('#tree-building').selectOption('castle');
  await expect(page.locator('[data-node="unit-woadRaider"]')).toHaveCount(0); expect(errors).toEqual([]);
});

test('Celt saves and Woad selection remain playable when an older optional atlas lacks the civilization', async ({ page }) => {
  if (existsSync('public/de-assets/pack.json')) {
    const old = JSON.parse(readFileSync('public/de-assets/pack.json', 'utf8')); delete old.civilizations.celts;
    await page.route('**/de-assets/pack.json', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(old) }));
  }
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message)); await begin(page);
  await page.getByRole('button', { name: 'Train woad raider', exact: true }).click(); await step(page, 10.1);
  await page.keyboard.press('Control+s'); await page.reload();
  await page.evaluate(() => window.addEventListener('click', () => window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' })), { once: true }));
  await page.getByRole('button', { name: 'Continue saved game' }).click(); await page.keyboard.press('z');
  await expect(page.locator('#selection-content h2')).toHaveText('Woad Raider');
  expect(await page.evaluate(() => (window as any).__rts.game.state.players[1].civilization)).toBe('celts');
  expect(errors).toEqual([]);
});

test('phone technology filters open at populated ages and keep civilization changes in view', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/'); await page.getByRole('button', { name: /^Technology Tree/ }).click();
  await page.locator('#tree-civilization').selectOption('celts'); await page.locator('#tree-building').selectOption('castle');
  await expect(page.locator('[data-node="unit-woadRaider"]')).toBeInViewport({ ratio: .99 });
  expect(await page.locator('.tree-scroll').evaluate(e => e.scrollLeft)).toBeGreaterThan(200);
  await page.locator('#tree-civilization').selectOption('spanish');
  await expect(page.locator('[data-node="unit-conquistador"]')).toBeInViewport({ ratio: .99 });
  await page.locator('#tree-building').selectOption('barracks');
  await expect(page.locator('[data-node="unit-militia"]')).toBeInViewport({ ratio: .99 });
  expect(await page.locator('.tree-scroll').evaluate(e => e.scrollLeft)).toBe(0);
});
