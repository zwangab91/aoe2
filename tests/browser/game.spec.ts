import { test, expect, type Page } from '@playwright/test';

async function begin(page: Page) {
  await page.goto('/?test=1');
  await page.getByRole('button', { name: 'Begin your reign' }).click();
  await expect(page.locator('#dialog')).not.toBeVisible();
}
async function screenPoint(page: Page, point: { x: number; y: number }, z = 0) {
  return page.evaluate(({ point, z }) => {
    const debug = (window as any).__rts, rect = document.querySelector('canvas')!.getBoundingClientRect();
    const p = debug.renderer.worldToScreen(point.x, point.y, z);
    return { x: p.x + rect.left, y: p.y + rect.top };
  }, { point, z });
}

test('starts with a rendered battlefield, trains units, and pauses without runtime errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await begin(page);
  await expect(page.locator('#selection-content h2')).toHaveText('Town center');
  await page.getByRole('button', { name: 'Train villager', exact: true }).click();
  await expect(page.locator('.queue-item')).toHaveCount(1);
  await expect(page.locator('#resource-food')).toHaveText('200');
  await page.evaluate(() => { const game = (window as any).__rts.game; for (let i = 0; i < 260; i++) game.tick(.05); });
  await expect(page.locator('#population')).toHaveText('10 / 20');
  await expect(page.locator('.queue-item')).toHaveCount(0);
  await page.keyboard.press('Space');
  await expect(page.locator('#paused-banner')).toBeVisible();
  const pausedAt = await page.evaluate(() => (window as any).__rts.game.state.time);
  await page.waitForTimeout(250);
  expect(await page.evaluate(() => (window as any).__rts.game.state.time)).toBe(pausedAt);
  await page.keyboard.press('Space');
  await expect(page.locator('#paused-banner')).not.toBeVisible();
  expect(errors).toEqual([]);
});

test('selects a villager on the map and gives a working resource order with right-click', async ({ page }) => {
  await begin(page);
  const data = await page.evaluate(() => {
    const game = (window as any).__rts.game;
    const unit = game.units(1).find((u: any) => u.kind === 'villager');
    const resource = game.state.nodes.find((n: any) => n.kind === 'berries' && n.x < 20);
    return { unit: { x: unit.x, y: unit.y, id: unit.id }, resource: { x: resource.x, y: resource.y, id: resource.id } };
  });
  const workerPoint = await screenPoint(page, data.unit, 18);
  await page.mouse.click(workerPoint.x, workerPoint.y);
  await expect(page.locator('#selection-content h2')).toHaveText('Villager');
  const berryPoint = await screenPoint(page, data.resource, 8);
  await page.mouse.click(berryPoint.x, berryPoint.y, { button: 'right' });
  await expect.poll(() => page.evaluate(id => (window as any).__rts.game.get(id).order.type, data.unit.id)).toBe('gather');
  await page.evaluate(() => { const game = (window as any).__rts.game; for (let i = 0; i < 1200; i++) game.tick(.05); });
  expect(await page.evaluate(() => (window as any).__rts.game.state.players[1].gathered.food)).toBeGreaterThanOrEqual(20);
});

test('constructs a house from the villager palette and unlocks age-dependent buildings', async ({ page }) => {
  await begin(page);
  await page.getByRole('button', { name: /idle villagers/ }).click();
  await expect(page.locator('#selection-content h2')).toHaveText('Villager');
  await expect(page.getByRole('button', { name: 'Stable', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'House', exact: true }).click();
  await expect(page.locator('#placement-hint')).toContainText('Place house');
  const point = await screenPoint(page, { x: 16, y: 35 });
  await page.mouse.click(point.x, point.y);
  await expect(page.locator('#placement-hint')).not.toBeVisible();
  expect(await page.evaluate(() => (window as any).__rts.game.buildings(1).filter((b: any) => b.kind === 'house').length)).toBe(3);
  await page.evaluate(() => { const game = (window as any).__rts.game; for (let i = 0; i < 700; i++) game.tick(.05); });
  await expect(page.locator('#population')).toContainText('/ 25');
  await page.keyboard.press('h');
  await page.evaluate(() => { (window as any).__rts.game.state.players[1].resources.food = 1000; });
  await page.getByRole('button', { name: 'Feudal Age', exact: true }).click();
  await page.evaluate(() => { const game = (window as any).__rts.game; for (let i = 0; i < 740; i++) game.tick(.05); });
  await expect(page.locator('#age-name')).toHaveText('Feudal Age');
  await page.getByRole('button', { name: /idle villagers/ }).click();
  await expect(page.getByRole('button', { name: 'Stable', exact: true })).toBeEnabled();
});

test('camera controls, control groups, save, reload, and help remain functional', async ({ page }) => {
  await begin(page);
  const original = await page.evaluate(() => ({ ...(window as any).__rts.renderer.camera }));
  await page.keyboard.down('ArrowRight'); await page.waitForTimeout(180); await page.keyboard.up('ArrowRight');
  const moved = await page.evaluate(() => (window as any).__rts.renderer.camera.x);
  expect(moved).toBeGreaterThan(original.x);
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  await expect(page.locator('#zoom-label')).toHaveText('115%');
  const mini = await page.locator('#minimap').boundingBox();
  await page.mouse.click(mini!.x + mini!.width * .65, mini!.y + mini!.height * .5);
  expect(await page.evaluate(() => (window as any).__rts.renderer.camera.x)).toBeGreaterThan(30);
  await page.keyboard.press('h');
  await page.keyboard.press('Control+1');
  await page.keyboard.press('z');
  await expect(page.locator('#selection-content h2')).toHaveText('3 units selected');
  await page.keyboard.press('1');
  await expect(page.locator('#selection-content h2')).toHaveText('Town center');
  await page.keyboard.press('Control+s');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('crown-and-conquest:save:v1')!).players[1].resources.food);
  await page.reload();
  await page.getByRole('button', { name: 'Continue saved game' }).click();
  await expect(page.locator('#resource-food')).toHaveText(String(saved));
  await page.getByRole('button', { name: 'Open game menu' }).click();
  await page.getByRole('button', { name: 'Field guide Controls & strategy' }).click();
  await expect(page.getByRole('heading', { name: 'A field guide' })).toBeVisible();
  await page.getByRole('button', { name: 'Return to the battlefield' }).click();
  await expect(page.locator('#dialog')).not.toBeVisible();
});

test('the final victory screen appears and a fresh skirmish resets the match', async ({ page }) => {
  await begin(page);
  await page.evaluate(() => { const game = (window as any).__rts.game; for (const building of game.buildings(2)) if (['townCenter', 'castle'].includes(building.kind)) building.hp = 0; });
  await expect(page.getByRole('heading', { name: 'A kingdom, forged.' })).toBeVisible();
  await page.getByRole('button', { name: 'Begin a new chronicle' }).click();
  await page.locator('#difficulty').selectOption('relaxed');
  await page.getByRole('button', { name: 'Start a new skirmish' }).click();
  await expect(page.locator('#difficulty-label')).toHaveText('Relaxed skirmish');
  await expect(page.locator('#population')).toHaveText('9 / 20');
  expect(await page.evaluate(() => (window as any).__rts.game.state.status)).toBe('playing');
});

test('small screens retain usable controls without horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await begin(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await expect(page.getByRole('button', { name: 'Train villager', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Train villager', exact: true }).click();
  await expect(page.locator('.queue-item')).toHaveCount(1);
  await page.getByRole('button', { name: 'Open game menu' }).click();
  await expect(page.getByRole('heading', { name: 'The war council' })).toBeVisible();
  await page.getByRole('button', { name: 'Return to the battlefield' }).click();
  await page.screenshot({ path: 'test-results/mobile-battlefield.png' });
});
