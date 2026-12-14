import { test, expect, type Browser, type Page } from '@playwright/test';

async function battle(browser: Browser, mode: 'randomMap' | 'deathMatch' = 'randomMap') {
  const contexts = await Promise.all([browser.newContext(), browser.newContext()]);
  // LAN HTTP does not provide the secure-context-only randomUUID helper.
  await contexts[1].addInitScript(() => { Object.defineProperty(crypto, 'randomUUID', { value: undefined }); });
  const [host, guest] = await Promise.all(contexts.map(c => c.newPage()));
  const errors: string[] = []; for (const page of [host, guest]) page.on('pageerror', error => errors.push(error.message));
  await Promise.all([host, guest].map(page => page.goto('/?test=1')));
  await Promise.all([host, guest].map(page => page.getByRole('button', { name: /^Multiplayer/ }).click()));
  await host.locator('#room-name').fill('Blue commander'); await host.getByRole('button', { name: 'Create room', exact: true }).click();
  await expect(host.locator('#room-mode')).toBeEnabled();
  const code = (await host.locator('#dialog-title').textContent())!;
  await guest.locator('#room-name').fill('<Red commander>'); await guest.locator('#room-civilization').selectOption('franks');
  await guest.locator('#room-code').fill(code.toLowerCase()); await guest.getByRole('button', { name: 'Join room', exact: true }).click();
  await expect(host.locator('[data-seat="2"] h3')).toHaveText('<Red commander>');
  await expect(guest.locator('#room-mode')).toBeDisabled();
  await expect(host.getByRole('button', { name: 'Start match', exact: true })).toBeDisabled();
  await host.locator('#room-population').selectOption('75'); await expect(guest.locator('#room-population')).toHaveValue('75');
  if (mode !== 'randomMap') { await host.locator('#room-mode').selectOption(mode); await expect(guest.locator('#room-mode')).toHaveValue(mode); }
  await host.getByRole('button', { name: 'Mark ready', exact: true }).click();
  await guest.getByRole('button', { name: 'Mark ready', exact: true }).click();
  await expect(host.getByRole('button', { name: 'Start match', exact: true })).toBeEnabled();
  await host.getByRole('button', { name: 'Start match', exact: true }).click();
  await Promise.all([host, guest].map(page => expect(page.locator('#dialog')).not.toBeVisible()));
  return { host, guest, code, errors, close: () => Promise.all(contexts.map(c => c.close())) };
}
async function state(page: Page) { return page.evaluate(() => (window as any).__rts.game.state); }
async function worldClick(page: Page, point: { x: number; y: number }, button: 'left' | 'right' = 'left') {
  const p = await page.evaluate(point => (window as any).__rts.renderer.worldToScreen(point.x, point.y), point);
  const box = await page.locator('#world').boundingBox(); if (!box) throw Error('Battlefield is missing');
  await page.mouse.click(box.x + p.x, box.y + p.y, { button });
}

test('two browsers share human production and construction while keeping resources, fog and saves separate', async ({ browser }) => {
  test.setTimeout(80000); const f = await battle(browser);
  try {
    const a = await state(f.host), b = await state(f.guest);
    expect(a.options.populationLimit).toBe(75); expect(b.players[1].civilization).toBe('franks');
    expect(a.units.filter((u: any) => u.owner === 2)).toEqual([]); expect(b.buildings.filter((u: any) => u.owner === 2)).toEqual([]);
    expect(a.players[2].resources.food).toBe(0); expect(b.players[2].resources.food).toBe(0);
    expect(a.units[0].id).not.toBe(b.units[0].id);
    await f.guest.evaluate(() => localStorage.setItem('crown-and-conquest:save:v1', 'preserved-offline-save'));
    const food = b.players[1].resources.food;
    await f.guest.getByRole('button', { name: 'Train villager', exact: true }).click();
    await expect.poll(async () => (await state(f.guest)).players[1].resources.food).toBe(food - 50);
    const town = b.buildings.find((u: any) => u.kind === 'townCenter' && u.owner === 1);
    await expect.poll(async () => (await state(f.guest)).buildings.find((u: any) => u.id === town.id).queue.length).toBe(1);
    // Actual construction input is sent to the authority; no test code advances the match.
    const house = await f.host.evaluate(() => {
      const d = (window as any).__rts, g = d.game, v = g.units(1).find((u: any) => u.kind === 'villager'), town = g.buildings(1).find((b: any) => b.kind === 'townCenter');
      d.select([v.id]);
      for (let dy = 4; dy < 8; dy++) for (let dx = -4; dx < 5; dx++) { const p = { x: Math.floor(town.x) + dx, y: Math.floor(town.y) + dy }; if (!g.canPlace('house', p.x, p.y)) { d.renderer.center(p); return p; } }
      throw Error('No explored house site');
    });
    await f.host.getByRole('button', { name: 'House', exact: true }).click(); await worldClick(f.host, house);
    await expect.poll(async () => (await state(f.host)).buildings.some((b: any) => b.kind === 'house' && b.owner === 1)).toBe(true);
    await f.host.getByRole('button', { name: 'Open game menu', exact: true }).click();
    await expect(f.host.locator('#dialog-content')).toContainText('shared match continues');
    const time = (await state(f.host)).time;
    await expect.poll(async () => (await state(f.host)).time).toBeGreaterThan(time + .5);
    await expect.poll(async () => (await state(f.guest)).units.filter((u: any) => u.owner === 1 && u.kind === 'villager').length, { timeout: 25000 }).toBe(4);
    await expect.poll(async () => (await state(f.host)).buildings.some((b: any) => b.kind === 'house' && b.progress === 1), { timeout: 25000 }).toBe(true);
    expect(await f.guest.evaluate(() => localStorage.getItem('crown-and-conquest:save:v1'))).toBe('preserved-offline-save');
    const finalA = await state(f.host), finalB = await state(f.guest); expect(Math.abs(finalA.time - finalB.time)).toBeLessThan(.5);
    await f.host.getByRole('button', { name: 'Return to the battlefield', exact: true }).click();
    await f.guest.keyboard.press('Control+s'); await expect(f.guest.locator('#toast')).toContainText('shared match stays on the server');
    expect(f.errors).toEqual([]);
  } finally { await f.close(); }
});

test('both players pause, a reload rejoins the same paid queue, and resigning delivers opposite results', async ({ browser }) => {
  test.setTimeout(60000); const f = await battle(browser);
  try {
    await f.guest.getByRole('button', { name: 'Train villager', exact: true }).click();
    await expect.poll(async () => (await state(f.guest)).buildings.find((b: any) => b.kind === 'townCenter').queue.length).toBe(1);
    await f.guest.keyboard.press('Space');
    await expect(f.host.locator('#paused-banner')).toContainText('GAME PAUSED'); await expect(f.guest.locator('#paused-banner')).toBeVisible();
    const before = await state(f.guest), hostTime = (await state(f.host)).time;
    await f.host.getByRole('button', { name: 'Tech tree', exact: true }).click();
    expect((await state(f.host)).time).toBe(hostTime); await f.host.keyboard.press('Escape');
    await f.guest.reload(); await expect(f.host.locator('#paused-banner')).toContainText('WAITING FOR PLAYER');
    await f.guest.getByRole('button', { name: /^Multiplayer/ }).click();
    await f.guest.getByRole('button', { name: `Rejoin room ${f.code}`, exact: true }).click();
    await expect(f.guest.locator('#dialog')).not.toBeVisible();
    const after = await state(f.guest);
    expect(after.time).toBe(before.time); expect(after.players[1].resources).toEqual(before.players[1].resources);
    expect(after.buildings.find((b: any) => b.kind === 'townCenter').queue).toEqual(before.buildings.find((b: any) => b.kind === 'townCenter').queue);
    expect(after.units.map((u: any) => u.id)).toEqual(before.units.map((u: any) => u.id));
    await f.host.keyboard.press('Space'); await expect(f.guest.locator('#paused-banner')).not.toBeVisible();
    await expect.poll(async () => (await state(f.guest)).time).toBeGreaterThan(before.time);
    await f.guest.getByRole('button', { name: 'Open game menu', exact: true }).click(); await f.guest.getByRole('button', { name: 'Resign', exact: true }).click();
    await f.guest.getByRole('button', { name: 'Resign', exact: true }).click();
    await expect(f.host.locator('#dialog-title')).toHaveText('A kingdom, forged.'); await expect(f.guest.locator('#dialog-title')).toHaveText('A crown, unclaimed.');
    expect((await state(f.host)).status).toBe('victory'); expect((await state(f.guest)).status).toBe('defeat');
    await f.guest.getByRole('button', { name: /^Return to main menu/ }).click();
    await expect(f.guest.getByRole('button', { name: /^Multiplayer/ })).toBeVisible(); expect(f.errors).toEqual([]);
  } finally { await f.close(); }
});

test('portrait lobbies keep both seats and controls usable and leaving a live match concedes', async ({ browser }) => {
  test.setTimeout(45000); const f = await battle(browser, 'deathMatch');
  try {
    await f.guest.setViewportSize({ width: 390, height: 844 });
    await expect(f.guest.locator('#minimap')).toBeVisible();
    await expect(f.guest.locator('#resource-food')).toHaveText('20K');
    await expect(f.guest.locator('#resource-food')).toHaveAttribute('aria-label', 'Food: 20,000');
    for (const selector of ['#minimap', '.menu-button', '#battlefield']) expect(await f.guest.locator(selector).evaluate(e => e.getBoundingClientRect().right)).toBeLessThanOrEqual(390);
    expect(await f.guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await f.guest.getByRole('button', { name: 'Open game menu', exact: true }).click(); await f.guest.getByRole('button', { name: 'Leave room', exact: true }).click();
    await expect(f.guest.locator('#dialog-title')).toHaveText('Leave this multiplayer match?');
    await f.guest.getByRole('button', { name: 'Leave and concede', exact: true }).click();
    await expect(f.host.locator('#dialog-title')).toHaveText('A kingdom, forged.');
    await f.guest.getByRole('button', { name: /^Multiplayer/ }).click(); await f.guest.getByRole('button', { name: 'Create room', exact: true }).click();
    await expect(f.guest.locator('#room-own-civ')).toBeVisible(); await expect(f.guest.getByRole('button', { name: 'Mark ready', exact: true })).toBeEnabled();
    expect(await f.guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await f.guest.getByRole('button', { name: 'Leave room', exact: true }).click();
    await expect(f.guest.getByRole('button', { name: /^Single Player/ })).toBeVisible(); expect(f.errors).toEqual([]);
  } finally { await f.close(); }
});

test('static-only hosting explains unavailable multiplayer without trapping the player', async ({ page }) => {
  await page.route('**/api/rooms', route => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Static site</title>' }));
  await page.goto('/'); await page.getByRole('button', { name: /^Multiplayer/ }).click();
  await page.getByRole('button', { name: 'Create room', exact: true }).click();
  await expect(page.locator('#toast')).toContainText('does not have a multiplayer server');
  await page.getByRole('button', { name: 'Main menu', exact: false }).click();
  await expect(page.getByRole('button', { name: /^Single Player/ })).toBeVisible();
});
