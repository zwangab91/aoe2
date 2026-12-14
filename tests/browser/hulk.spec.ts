import { test, expect, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';

async function begin(page: Page, civilization: 'britons' | 'franks') {
  await page.goto('/?test=1'); await page.getByRole('button', { name: /^Single Player/ }).click();
  await page.locator('#civilization').selectOption(civilization);
  await page.getByRole('button', { name: 'Begin your reign' }).click(); await page.keyboard.press('Space');
  return page.evaluate(() => {
    const d = (window as any).__rts, g = d.game;
    g.state.ai.nextThink = g.state.ai.nextRaid = g.state.fogTimer = 1e9;
    g.state.units = []; g.state.nodes = []; g.state.terrain.fill(0); g.state.fog.fill(2);
    for (let y = 0; y < g.state.size; y++) for (let x = 40; x < 60; x++) g.state.terrain[y * g.state.size + x] = 2;
    g.state.players[1].resources = { food: 10000, wood: 10000, gold: 10000, stone: 10000 };
    const dock = g.addBuilding('dock', 1, 39.5, 47.5); g.rebuildGrid(); d.select([dock.id]); d.renderer.center(dock); d.renderer.zoom = 1;
    return dock.id;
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

test('Dock buttons and distinct shortcuts train Hulks, shared research upgrades them, and the tree excludes Briton Carracks', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message)); const dock = await begin(page, 'britons');
  const train = page.getByRole('button', { name: 'Train hulk', exact: true }); await expect(train).toBeDisabled();
  await page.evaluate(() => (window as any).__rts.game.completeResearch(1, 'feudal'));
  await expect(train).toBeEnabled(); await expect(train.locator('kbd')).toHaveText('Y'); await train.click();
  for (const key of ['y', 'q', 'w', 'r']) await page.keyboard.press(key);
  expect(await page.evaluate(id => (window as any).__rts.game.get(id).queue.map((q: any) => q.kind), dock)).toEqual(['hulk', 'hulk', 'galley', 'fireGalley', 'tradeCog']);
  await step(page, 215);
  expect(await page.evaluate(() => (window as any).__rts.game.units(1).map((u: any) => u.kind).sort())).toEqual(['fireGalley', 'galley', 'hulk', 'hulk', 'tradeCog']);
  await page.getByRole('button', { name: 'Research', exact: true }).click();
  const warships = page.getByRole('button', { name: 'Warships', exact: true }); await expect(warships).toBeDisabled();
  await page.evaluate(() => (window as any).__rts.game.completeResearch(1, 'castleAge'));
  await warships.hover(); await expect(page.locator('#command-tooltip')).toContainText('War Hulks'); await warships.click(); await step(page, 50.1);
  expect(await page.evaluate(() => (window as any).__rts.game.units(1).map((u: any) => u.kind).sort())).toEqual(['fireShip', 'tradeCog', 'warGalley', 'warHulk', 'warHulk']);
  await page.evaluate(() => (window as any).__rts.game.completeResearch(1, 'imperialAge'));
  await page.getByRole('button', { name: 'Heavy Warships', exact: true }).click(); await step(page, 65.1);
  expect(await page.evaluate(() => (window as any).__rts.game.units(1).map((u: any) => u.kind).sort())).toEqual(['fastFireShip', 'galleon', 'tradeCog', 'warHulk', 'warHulk']);
  await page.getByRole('button', { name: 'Tech tree', exact: true }).click(); await page.locator('#tree-building').selectOption('dock');
  await expect(page.locator('[data-node="unit-warHulk"]')).toHaveAttribute('data-parents', 'tech-warGalley');
  await expect(page.locator('[data-node="unit-carrack"]')).toHaveAttribute('data-parents', 'tech-galleon');
  await expect(page.locator('[data-node="unit-carrack"]')).toHaveClass(/unavailable/);
  await page.locator('#tree-civilization').selectOption('franks'); await expect(page.locator('[data-node="unit-carrack"]')).not.toHaveClass(/unavailable/);
  await page.locator('[data-node="unit-carrack"]').click(); await expect(page.locator('#tree-info')).toContainText('Requires Heavy Warships');
  if (existsSync('public/de-ui/pack.json')) await expect(page.locator('[data-node="unit-carrack"] img.de-icon-image')).toHaveAttribute('src', /567\.png/);
  expect(errors).toEqual([]);
});

test('Carracks use visible native portraits and three saved projectile flights after a real attack command', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message)); const dock = await begin(page, 'franks');
  await page.evaluate(() => { const g = (window as any).__rts.game; for (const t of ['feudal', 'castleAge', 'warGalley', 'imperialAge', 'galleon']) g.completeResearch(1, t); });
  await page.keyboard.press('y'); expect(await page.evaluate(id => (window as any).__rts.game.get(id).queue[0].kind, dock)).toBe('carrack'); await step(page, 27.1);
  const ids = await page.evaluate(() => {
    const d = (window as any).__rts, g = d.game, u = g.units(1)[0]; Object.assign(u, { x: 44.5, y: 48.5, stance: 'noAttack' });
    const e = g.addUnit('fireGalley', 2, 45.45, 48.5); Object.assign(e, { hp: 1000, maxHp: 1000, stance: 'noAttack' });
    d.renderer.center({ x: 44.5, y: 48.5 }); return { ship: u.id, enemy: e.id };
  });
  await clickEntity(page, ids.ship); await expect(page.locator('#selection-content h2')).toHaveText('Carrack');
  if (existsSync('public/de-ui/pack.json')) await expect(page.locator('#selection-content img.de-icon-image').first()).toHaveAttribute('src', /567\.png/);
  await clickEntity(page, ids.enemy, 'right'); await step(page, .1);
  const shots = await page.evaluate(ids => {
    const g = (window as any).__rts.game; g.setOrder(g.get(ids.ship), { type: 'idle' });
    return g.state.projectiles.map((s: any) => ({ id: s.id, visual: s.visual, x: s.x, y: s.y }));
  }, ids);
  expect(shots).toHaveLength(3); expect(shots.every((s: any) => s.visual === 'bolt')).toBe(true); expect(new Set(shots.map((s: any) => `${s.x}:${s.y}`)).size).toBe(3);
  await page.keyboard.press('Control+s'); await page.reload();
  await page.evaluate(() => window.addEventListener('click', () => window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' })), { once: true }));
  await page.getByRole('button', { name: 'Continue saved game' }).click();
  expect(await page.evaluate(() => (window as any).__rts.game.state.projectiles.map((s: any) => s.id))).toEqual(shots.map((s: any) => s.id));
  await step(page, .6); expect(await page.evaluate(ids => (window as any).__rts.game.get(ids.enemy).hp, ids)).toBe(988);
  if (existsSync('public/de-assets/pack.json')) {
    await expect.poll(() => page.evaluate(() => (window as any).__rts.renderer.assets.stats.unitDraws)).toBeGreaterThan(0);
    expect(await page.evaluate(() => (window as any).__rts.renderer.assets.failedCount)).toBe(0);
  }
  expect(errors).toEqual([]);
});
