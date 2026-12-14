import { test, expect, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';

const step = (page: Page, seconds: number) => page.evaluate(seconds => { for (let i = 0; i < Math.round(seconds * 10); i++) (window as any).__rts.game.tick(.1); }, seconds);
async function select(page: Page, id: number) { await page.evaluate(id => { const d = (window as any).__rts; d.select([id]); d.renderer.center(d.game.get(id)); }, id); }
async function restore(page: Page) {
  await page.keyboard.press('Control+s'); await page.reload();
  await page.evaluate(() => window.addEventListener('click', () => window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' })), { once: true }));
  await page.getByRole('button', { name: 'Continue saved game' }).click();
  await page.evaluate(() => { const g = (window as any).__rts.game; g.aiEnabled = false; g.state.fogTimer = 1e9; });
}
async function begin(page: Page) {
  await page.goto('/?test=1'); await page.getByRole('button', { name: /^Single Player/ }).click(); await page.locator('#civilization').selectOption('goths');
  await page.getByRole('button', { name: 'Begin your reign' }).click(); await page.keyboard.press('Space');
  return page.evaluate(() => {
    const d = (window as any).__rts, g = d.game; g.aiEnabled = false; g.state.ai.nextThink = g.state.ai.nextRaid = g.state.fogTimer = 1e9;
    g.state.units = []; g.state.buildings = []; g.state.nodes = []; g.state.terrain.fill(0); g.state.fog.fill(2); g.state.opponentView.fog.fill(2);
    for (let y = 32; y < 65; y++) for (let x = 35; x < 70; x++) g.state.terrain[y * g.state.size + x] = 2;
    g.state.players[1].age = 4; g.state.players[1].resources = { food: 10000, wood: 10000, gold: 10000, stone: 10000 };
    g.addBuilding('townCenter', 1, 18, 18); g.addBuilding('townCenter', 2, 85, 80);
    const university = g.addBuilding('university', 1, 30.5, 30.5), ship = g.addUnit('fireShip', 1, 40.5, 40.5), target = g.addUnit('fishingShip', 2, 42.5, 40.5);
    ship.stance = target.stance = 'noAttack'; g.rebuildGrid(); d.select([university.id]); d.renderer.center(university);
    return { university: university.id, ship: ship.id, target: target.id };
  });
}
async function attack(page: Page, id: number) {
  await page.evaluate(async () => { const d = (window as any).__rts; await new Promise(requestAnimationFrame); await d.renderer.assets.settle(); await new Promise(requestAnimationFrame); });
  const point = await page.evaluate(id => {
    const d = (window as any).__rts, u = d.game.get(id), p = d.renderer.worldToScreen(u.x, u.y);
    for (let y = -90; y <= 15; y += 4) for (let x = -70; x <= 70; x += 4) if (d.renderer.hitTest(d.game, p.x + x, p.y + y)?.id === id) return { x: p.x + x, y: p.y + y };
    throw Error('No visible target sprite');
  }, id);
  const box = await page.locator('#world').boundingBox(); if (!box) throw Error('Missing battlefield');
  await page.mouse.click(box.x + point.x, box.y + point.y, { button: 'right' });
}

test('paid Siphons survives a partial research save, displays charge and preserves a commanded explosive projectile through Continue', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message)); const f = await begin(page);
  await page.getByRole('button', { name: 'Research', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Incendiaries', exact: true })).toBeDisabled();
  const research = page.getByRole('button', { name: 'Siphons', exact: true });
  if (existsSync('public/de-ui/pack.json')) await expect(research.locator('[data-ui-icon="tech:siphons"]')).toHaveClass(/de-icon-ready/);
  await research.click(); await step(page, 20); await restore(page); await step(page, 25.1); await select(page, f.ship);
  await expect(page.locator('#selected-status')).toContainText('Charge ready');
  expect(await page.evaluate(() => (window as any).__rts.game.state.players[1].resources)).toEqual({ food: 9900, wood: 10000, gold: 9825, stone: 10000 });
  await attack(page, f.target); await step(page, .1); await page.keyboard.press('x');
  expect(await page.evaluate(() => (window as any).__rts.game.state.projectiles.length)).toBe(1);
  await expect(page.locator('#selected-status')).toContainText('Charge 0%'); await restore(page); await step(page, 1); await select(page, f.ship);
  expect(await page.evaluate(id => (window as any).__rts.game.get(id).hp, f.target)).toBe(47);
  await expect(page.locator('#selected-status')).toContainText('Charge 4%'); await step(page, 24.1);
  await expect(page.locator('#selected-status')).toContainText('Charge ready'); expect(errors).toEqual([]);
});

test('phone Incendiaries controls pay the prerequisite chain and a confirmed ship deletion damages enemies once through saving', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true }), page = await context.newPage();
  try {
    const errors: string[] = []; page.on('pageerror', e => errors.push(e.message)); const f = await begin(page);
    await page.getByRole('button', { name: 'Research', exact: true }).tap(); await page.getByRole('button', { name: 'Siphons', exact: true }).tap(); await step(page, 45.1);
    const inc = page.getByRole('button', { name: 'Incendiaries', exact: true });
    if (existsSync('public/de-ui/pack.json')) await expect(inc.locator('[data-ui-icon="tech:incendiaries"]')).toHaveClass(/de-icon-ready/);
    await inc.tap(); await step(page, 20); await restore(page); await step(page, 30.1); await select(page, f.ship);
    await expect(page.locator('#selected-status')).toContainText('Charge ready');
    const layout = await page.evaluate(() => { const panel = document.querySelector('#selection-content')!.getBoundingClientRect(), stats = document.querySelector('.combat-stats')!.getBoundingClientRect(); return { overflow: document.documentElement.scrollWidth > innerWidth, statsInside: stats.top >= panel.top && stats.bottom <= panel.bottom }; });
    expect(layout).toEqual({ overflow: false, statsInside: true }); await expect(page.locator('#minimap')).toBeVisible();
    await page.getByRole('button', { name: 'Delete selection', exact: true }).tap(); await page.locator('#dialog').getByRole('button', { name: 'Delete selection', exact: true }).tap(); await step(page, .1);
    expect(await page.evaluate(id => (window as any).__rts.game.get(id).hp, f.target)).toBe(41);
    await restore(page); await step(page, 1);
    expect(await page.evaluate(ids => { const g = (window as any).__rts.game; return { ship: !!g.get(ids.ship), target: g.get(ids.target).hp, resources: g.state.players[1].resources }; }, f)).toEqual({ ship: false, target: 41, resources: { food: 9700, wood: 10000, gold: 9500, stone: 10000 } });
    expect(errors).toEqual([]);
  } finally { await context.close(); }
});

test('phone technology trees connect Siphons to Incendiaries and show the civilization exclusions', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await begin(page); await page.getByRole('button', { name: 'Tech tree', exact: true }).click(); await page.locator('#tree-building').selectOption('university');
  const siphons = page.locator('[data-node="tech-siphons"]'), inc = page.locator('[data-node="tech-incendiaries"]');
  await expect(siphons).not.toHaveClass(/unavailable/); await expect(inc).not.toHaveClass(/unavailable/); await expect(inc).toHaveAttribute('data-parents', 'tech-siphons');
  await inc.click(); await expect(page.locator('#tree-info')).toContainText('Fire Ships explode');
  await page.locator('#tree-civilization').selectOption('teutons'); await expect(siphons).not.toHaveClass(/unavailable/); await expect(inc).toHaveClass(/unavailable/);
  await page.locator('#tree-civilization').selectOption('celts'); await expect(siphons).toHaveClass(/unavailable/); await expect(inc).toHaveClass(/unavailable/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
});
