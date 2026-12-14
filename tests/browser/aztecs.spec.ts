import { test, expect, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';

async function begin(page: Page) {
  await page.goto('/?test=1'); await page.getByRole('button', { name: /^Single Player/ }).click();
  await page.locator('#civilization').selectOption('aztecs'); await page.getByRole('button', { name: 'Begin your reign' }).click(); await page.keyboard.press('Space');
  return page.evaluate(() => {
    const d = (window as any).__rts, g = d.game;
    const opening = { gold: g.state.players[1].resources.gold, eagle: g.units(1).some((u: any) => u.kind === 'eagleScout') };
    g.state.ai.nextThink = g.state.ai.nextRaid = g.state.fogTimer = 1e9;
    g.state.nodes = []; g.state.units = []; g.state.terrain.fill(0); g.state.fog.fill(2); g.state.opponentView.fog.fill(2);
    g.state.players[1].resources = { food: 10000, wood: 10000, gold: 10000, stone: 10000 };
    g.completeResearch(1, 'castleAge');
    const castle = g.addBuilding('castle', 1, 38, 40), barracks = g.addBuilding('barracks', 1, 45.5, 40.5), worker = g.addUnit('villager', 1, 42, 46);
    g.addBuilding('house', 1, 30, 50); g.rebuildGrid(); d.select([castle.id]); d.renderer.center(castle); d.renderer.zoom = 1;
    return { castle: castle.id, barracks: barracks.id, worker: worker.id, opening };
  });
}
async function step(page: Page, seconds: number) { await page.evaluate(s => { for (let i = 0; i < Math.round(s * 10); i++) (window as any).__rts.game.tick(.1); }, seconds); }
async function select(page: Page, id: number) { await page.evaluate(id => (window as any).__rts.select([id]), id); }

test('Aztec setup, paid Eagle and Jaguar production, live kill damage and unique research survive Save/Continue', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message)); const ids = await begin(page);
  expect(ids.opening.eagle).toBe(true); expect(ids.opening.gold).toBe(150);
  const train = page.getByRole('button', { name: 'Train jaguar warrior', exact: true });
  await train.hover(); await expect(page.locator('#command-tooltip')).toContainText('10.4s');
  if (existsSync('public/de-ui/pack.json')) await expect(train.locator('[data-ui-icon="unit:jaguarWarrior"]')).toHaveClass(/de-icon-ready/);
  await train.click(); await step(page, 10.5);
  const jag = await page.evaluate(() => (window as any).__rts.game.units(1).find((u: any) => u.kind === 'jaguarWarrior').id);
  await select(page, jag); await expect(page.locator('.combat-stats [title="Attack"]')).toHaveText('15');
  await page.evaluate(id => {
    const g = (window as any).__rts.game, u = g.get(id), victim = g.addUnit('militia', 2, u.x + .4, u.y);
    victim.hp = 1; victim.stance = 'noAttack'; g.command([id], victim, victim.id);
  }, jag);
  await step(page, .1); await expect(page.locator('.combat-stats [title="Attack"]')).toHaveText('16');
  await select(page, ids.barracks); await page.getByRole('button', { name: 'Research', exact: true }).click();
  await page.getByRole('button', { name: 'Eagle Warrior', exact: true }).click(); await step(page, 50);
  await page.getByRole('button', { name: 'Production', exact: true }).click();
  await page.getByRole('button', { name: 'Train eagle warrior', exact: true }).click(); await page.keyboard.press('e'); await step(page, 61);
  expect(await page.evaluate(() => (window as any).__rts.game.units(1).filter((u: any) => u.kind === 'eagleWarrior').length)).toBe(2);
  await page.evaluate(() => (window as any).__rts.game.completeResearch(1, 'imperialAge'));
  await select(page, ids.castle); await page.getByRole('button', { name: 'Research', exact: true }).click();
  await page.getByRole('button', { name: 'Elite Jaguar Warrior', exact: true }).click();
  await page.getByRole('button', { name: 'Garland Wars', exact: true }).click(); await step(page, 105);
  await select(page, jag); await expect(page.locator('.combat-stats [title="Attack"]')).toHaveText('24');
  await page.keyboard.press('Control+s'); await page.reload();
  await page.evaluate(() => window.addEventListener('click', () => window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' })), { once: true }));
  await page.getByRole('button', { name: 'Continue saved game' }).click(); await select(page, jag);
  await expect(page.locator('#selection-content h2')).toHaveText('Elite Jaguar Warrior');
  await expect(page.locator('.combat-stats [title="Attack"]')).toHaveText('24');
  expect(await page.evaluate(id => (window as any).__rts.game.get(id).militaryKills, jag)).toBe(1);
  if (existsSync('public/de-assets/pack.json')) expect(await page.evaluate(() => (window as any).__rts.renderer.assets.failedCount)).toBe(0);
  expect(errors).toEqual([]);
});

test('Aztec phone technology tree connects Eagle upgrades, shows unique art and disables unavailable cavalry buildings', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto('/');
  await page.getByRole('button', { name: /^Technology Tree/ }).click(); await page.locator('#tree-civilization').selectOption('aztecs');
  await page.locator('#tree-building').selectOption('barracks');
  await expect(page.locator('[data-node="tech-eagleWarrior"]')).toHaveAttribute('data-parents', 'unit-eagleScout');
  await expect(page.locator('[data-node="tech-eliteEagleWarrior"]')).toHaveAttribute('data-parents', 'tech-eagleWarrior');
  await expect(page.locator('[data-node="tech-halberdier"]')).toHaveClass(/unavailable/);
  await page.locator('#tree-building').selectOption('castle');
  await page.locator('[data-node="tech-atlatl"]').click(); await expect(page.locator('#tree-info')).toContainText('Skirmishers');
  await expect(page.locator('[data-node="tech-eliteJaguarWarrior"]')).toHaveAttribute('data-parents', 'unit-jaguarWarrior');
  if (existsSync('public/de-ui/pack.json')) await expect(page.locator('[data-ui-icon="unit:jaguarWarrior"]')).toHaveClass(/de-icon-ready/);
  await page.locator('#tree-civilization').selectOption('britons'); await page.locator('#tree-building').selectOption('barracks');
  await expect(page.locator('[data-node="unit-eagleScout"]')).toHaveClass(/unavailable/);
  const ids = await begin(page); await select(page, ids.worker); await page.getByRole('button', { name: 'Build', exact: true }).click();
  await expect(page.locator('[data-action="build"][data-kind="stable"]')).toBeDisabled();
  await expect(page.locator('[data-action="build"][data-kind="barracks"]')).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
