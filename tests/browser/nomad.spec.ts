import { test, expect, type Page } from '@playwright/test';

const step = (page: Page, seconds: number) => page.evaluate(seconds => { for (let i = 0; i < Math.round(seconds * 10); i++) (window as any).__rts.game.tick(.1); }, seconds);
async function restore(page: Page) {
  await page.keyboard.press('Control+s'); await page.reload();
  await page.evaluate(() => window.addEventListener('click', () => window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' })), { once: true }));
  await page.getByRole('button', { name: 'Continue saved game' }).click(); await page.evaluate(() => { (window as any).__rts.game.aiEnabled = false; });
}
async function worldClick(page: Page, point: { x: number; y: number }, button: 'left' | 'right' = 'left') {
  const p = await page.evaluate(point => (window as any).__rts.renderer.worldToScreen(point.x, point.y), point), box = await page.locator('#world').boundingBox();
  await page.mouse.click(box!.x + p.x, box!.y + p.y, { button });
}
async function start(page: Page, nomad = true, civilization = 'britons') {
  await page.goto('/?test=1'); await page.getByRole('button', { name: /^Single Player/ }).click(); if (nomad) await page.locator('#map-type').selectOption('nomad');
  await page.locator('#civilization').selectOption(civilization);
  await page.getByRole('button', { name: 'Begin your reign' }).click(); await page.keyboard.press('Space'); await page.evaluate(() => { const g = (window as any).__rts.game; g.aiEnabled = false; g.state.ai.nextThink = g.state.ai.nextRaid = 1e9; });
}

async function firstTown(page: Page) {
  const rally = await page.evaluate(() => { const d = (window as any).__rts, units = d.game.units(1), p = { x: units.reduce((n: number, u: any) => n + u.x, 0) / units.length, y: units.reduce((n: number, u: any) => n + u.y, 0) / units.length }; d.select(units.map((u: any) => u.id)); d.renderer.center(p); return p; });
  await worldClick(page, rally, 'right'); await step(page, 25);
  const site = await page.evaluate(() => { const d = (window as any).__rts, worker = d.game.units(1)[0]; for (let r = 3; r < 14; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const p = { x: Math.floor(worker.x) + dx, y: Math.floor(worker.y) + dy }; if (!d.game.canPlace('townCenter', p.x, p.y)) { d.renderer.center(p); return p; } } throw Error('No explored site'); });
  await page.getByRole('button', { name: 'Town Center', exact: true }).click(); await worldClick(page, site);
}

test('a phone completes a Hunnic Nomad town, selects and moves its non-attacking Horse and keeps it once through Continue', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await start(page, true, 'huns'); await firstTown(page); await step(page, 20);
  expect(await page.evaluate(() => (window as any).__rts.game.units(1).some((u: any) => u.kind === 'horse'))).toBe(false); await restore(page); await step(page, 140);
  const horse = await page.evaluate(() => { const d = (window as any).__rts, u = d.game.units(1).find((u: any) => u.kind === 'horse'); d.renderer.center(u); return { id: u.id, x: u.x, y: u.y }; });
  const p = await page.evaluate(() => { const d = (window as any).__rts, u = d.game.units(1).find((u: any) => u.kind === 'horse'), point = d.renderer.worldToScreen(u.x, u.y); return { x: point.x, y: point.y - 15 * d.renderer.zoom }; }), box = await page.locator('#world').boundingBox();
  await page.mouse.click(box!.x + p.x, box!.y + p.y); await expect(page.locator('#selection-content h2')).toHaveText('Horse'); await expect(page.getByRole('button', { name: 'Attack-move', exact: true })).toBeDisabled(); await expect(page.locator('#population')).toContainText('3');
  const target = await page.evaluate(({ x, y }) => (window as any).__rts.game.openPoint({ x: x + 4, y: y + 1 }, 1), horse); await worldClick(page, target, 'right'); await step(page, 12);
  expect(await page.evaluate(({ id, x, y }) => { const u = (window as any).__rts.game.get(id); return Math.hypot(u.x - x, u.y - y); }, horse)).toBeGreaterThan(2);
  await restore(page); expect(await page.evaluate(() => (window as any).__rts.game.units(1).filter((u: any) => u.kind === 'horse').length)).toBe(1); expect(await page.evaluate(() => (window as any).__rts.game.population(1))).toBe(3);
  await expect(page.locator('#minimap')).toBeVisible(); expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
});

test('Spanish Nomad construction tooltips and saved first-town progress apply the ordinary rate before enabling the later bonus', async ({ page }) => {
  await start(page, true, 'spanish'); await expect(page.getByRole('button', { name: 'Town Center', exact: true })).toHaveAttribute('aria-description', /Build time: 150s with one builder/);
  await expect(page.getByRole('button', { name: 'House', exact: true })).toHaveAttribute('aria-description', /Build time: 19.2s with one builder/);
  await firstTown(page); await step(page, 20); const before = await page.evaluate(() => (window as any).__rts.game.buildings(1)[0].progress); await restore(page);
  expect(await page.evaluate(() => (window as any).__rts.game.buildings(1)[0].progress)).toBe(before); expect(await page.evaluate(() => (window as any).__rts.game.state.players[1].nomadOpening.settled)).toBe(false);
  await step(page, 140); await page.evaluate(() => { const d = (window as any).__rts; d.select([d.game.units(1)[0].id]); });
  await expect(page.getByRole('button', { name: 'Town Center', exact: true })).toHaveAttribute('aria-description', /Build time: 115.4s with one builder/); expect(await page.evaluate(() => (window as any).__rts.game.units(1).some((u: any) => u.kind === 'horse'))).toBe(false);
});

test('Nomad villagers explore a real generated site, build a paid first town, continue construction and recruit before Castle Age', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message)); await start(page);
  await expect(page.locator('#selection-content h2')).toHaveText('Villager'); await expect(page.locator('#resource-wood')).toHaveText('475'); await expect(page.locator('#resource-stone')).toHaveText('300');
  const rally = await page.evaluate(() => { const d = (window as any).__rts, units = d.game.units(1), point = { x: units.reduce((n: number, u: any) => n + u.x, 0) / units.length, y: units.reduce((n: number, u: any) => n + u.y, 0) / units.length }; d.select(units.map((u: any) => u.id)); d.renderer.center(point); return point; });
  await worldClick(page, rally, 'right'); await step(page, 25);
  const site = await page.evaluate(() => { const d = (window as any).__rts, g = d.game, worker = g.units(1)[0]; d.select(g.units(1).map((u: any) => u.id)); for (let r = 3; r < 14; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const p = { x: Math.floor(worker.x) + dx, y: Math.floor(worker.y) + dy }; if (!g.canPlace('townCenter', p.x, p.y)) { d.renderer.center(p); return p; } } throw Error('No explored first-town site'); });
  await page.getByRole('button', { name: 'Town Center', exact: true }).click(); await worldClick(page, site); await expect(page.locator('#resource-wood')).toHaveText('200'); await expect(page.locator('#resource-stone')).toHaveText('200'); await step(page, 15);
  const before = await page.evaluate(() => (window as any).__rts.game.buildings(1)[0]); expect(before.progress).toBeGreaterThan(0); expect(before.progress).toBeLessThan(1); await restore(page);
  expect(await page.evaluate(() => (window as any).__rts.game.buildings(1)[0].progress)).toBe(before.progress); await step(page, 130); await page.keyboard.press('h'); await expect(page.locator('#selection-content h2')).toHaveText('Town Center');
  await page.getByRole('button', { name: 'Train villager', exact: true }).click(); await step(page, 25.1); await expect(page.locator('#population')).toContainText('4'); await expect(page.locator('#population')).toContainText('/ 5'); await expect(page.locator('#resource-food')).toHaveText('150');
  await page.evaluate(() => { const d = (window as any).__rts; d.select([d.game.units(1)[0].id]); }); await expect(page.getByRole('button', { name: 'Town Center', exact: true })).toBeDisabled(); expect(errors).toEqual([]);
});

test('a phone Nomad setup prevents incompatible starts and retains Huns resource and housing rules', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto('/?test=1'); await page.getByRole('button', { name: /^Single Player/ }).click(); await page.locator('#map-type').selectOption('nomad');
  await expect(page.locator('#start-type')).toBeDisabled(); await expect(page.locator('#start-type')).toHaveValue('standard'); await expect(page.locator('#mode-description')).toContainText('three scattered villagers');
  await page.locator('#game-mode').selectOption('deathMatch'); await expect(page.locator('#map-type')).toHaveValue('arabia'); await expect(page.locator('#map-type option[value="nomad"]')).toBeDisabled();
  await page.locator('#game-mode').selectOption('randomMap'); await page.locator('#map-type').selectOption('nomad'); await page.locator('#civilization').selectOption('huns'); await page.locator('#population-limit').selectOption('75'); await page.getByRole('button', { name: 'Begin your reign' }).click(); await page.keyboard.press('Space');
  await expect(page.locator('#resource-wood')).toHaveText('375'); await expect(page.locator('#population')).toContainText('3'); await expect(page.locator('#population')).toContainText('/ 75'); await expect(page.getByRole('button', { name: 'House', exact: true })).toBeDisabled(); await expect(page.getByRole('button', { name: 'Town Center', exact: true })).toBeEnabled();
  await expect(page.locator('#minimap')).toBeVisible(); expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
});

test('losing an ordinary Dark-Age Town Center exposes a paid rebuild command and preserves the replacement through Continue', async ({ page }) => {
  await start(page, false); const point = await page.evaluate(() => { const d = (window as any).__rts, g = d.game; g.state.players[1].resources.wood = 500; const town = g.buildings(1)[0]; return { x: town.x, y: town.y }; });
  await page.getByRole('button', { name: 'Delete building', exact: true }).click(); await page.locator('#dialog').getByRole('button', { name: 'Delete selection', exact: true }).click(); await step(page, .1);
  await page.evaluate(point => { const d = (window as any).__rts; d.select(d.game.units(1).filter((u: any) => u.kind === 'villager').map((u: any) => u.id)); d.renderer.center(point); }, point);
  await page.getByRole('button', { name: 'Town Center', exact: true }).click(); await worldClick(page, point); await step(page, 15); await restore(page); await step(page, 140); await page.keyboard.press('h');
  await expect(page.locator('#selection-content h2')).toHaveText('Town Center'); await expect(page.locator('#age-name')).toHaveText('Dark Age'); await expect(page.locator('#resource-wood')).toHaveText('225'); await expect(page.locator('#resource-stone')).toHaveText('100');
});
