import { test, expect, type Page } from '@playwright/test';

async function begin(page: Page, water = false) {
  await page.goto('/?test=1'); await page.getByRole('button', { name: /^Single Player/ }).click();
  await page.getByRole('button', { name: 'Begin your reign' }).click(); await page.keyboard.press('Space');
  return page.evaluate(water => {
    const d = (window as any).__rts, g = d.game, offset = water ? .5 : 0, building = water ? 'dock' : 'market';
    g.aiEnabled = false; g.state.ai.nextThink = g.state.ai.nextRaid = g.state.fogTimer = 1e9;
    g.state.units = []; g.state.buildings = []; g.state.nodes = []; g.state.terrain.fill(water ? 2 : 0); g.state.fog.fill(2); g.state.opponentView.fog.fill(2);
    g.state.players[1].resources.gold = 1000; g.addBuilding('house', 1, 10, 10); g.addBuilding('house', 2, 80, 80);
    const home = g.addBuilding(building, 1, 40 + offset, 42 + offset), partner = g.addBuilding(building, 2, 58 + offset, 42 + offset);
    const replacement = water ? g.addBuilding(building, 1, 52.5, 50.5) : null;
    const u = g.addUnit(water ? 'tradeCog' : 'tradeCart', 1, 44.5, 42.5); u.stance = 'noAttack';
    g.rebuildGrid(); d.select([u.id]); d.renderer.center(partner);
    return { unit: u.id, home: home.id, partner: partner.id, replacement: replacement?.id ?? null };
  }, water);
}
async function choosePartner(page: Page, id: number, touch = false) {
  const point = await page.evaluate(id => {
    const d = (window as any).__rts, b = d.game.get(id); d.renderer.center(b);
    const p = d.renderer.worldToScreen(b.x, b.y); return { x: p.x + 35 * d.renderer.zoom, y: p.y + 20 * d.renderer.zoom };
  }, id);
  const box = await page.locator('#world').boundingBox(); if (!box) throw Error('No battlefield');
  if (touch) await page.touchscreen.tap(box.x + point.x, box.y + point.y);
  else await page.mouse.click(box.x + point.x, box.y + point.y, { button: 'right' });
}
const advance = (page: Page, seconds: number) => page.evaluate(seconds => {
  const g = (window as any).__rts.game; for (let i = 0; i < seconds * 10; i++) g.tick(.1);
}, seconds);
async function collect(page: Page, id: number) {
  return page.evaluate(id => {
    const g = (window as any).__rts.game, u = g.get(id);
    for (let i = 0; i < 900 && !(u.order.type === 'trade' && u.order.loaded > 0); i++) g.tick(.1);
    return u.order.type === 'trade' ? u.order.loaded : 0;
  }, id);
}
async function restore(page: Page, id: number) {
  await page.keyboard.press('Control+s'); await page.reload();
  await page.evaluate(() => window.addEventListener('click', () => window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' })), { once: true }));
  await page.getByRole('button', { name: 'Continue saved game' }).click();
  await page.evaluate(id => { const d = (window as any).__rts; d.select([id]); d.renderer.center(d.game.get(id)); }, id);
}

test('a cart keeps earned gold through partner destruction and Save/Continue, then delivers it once', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message)); const f = await begin(page);
  await choosePartner(page, f.partner); await expect(page.locator('#selected-status')).toHaveText('Traveling to trading partner');
  const earned = await collect(page, f.unit); expect(earned).toBeGreaterThan(0);
  await page.evaluate(id => { const g = (window as any).__rts.game; g.get(id).hp = 0; g.tick(.1); }, f.partner);
  await expect(page.locator('#selected-status')).toHaveText(`Returning with ${earned} gold`); await restore(page, f.unit);
  await expect(page.locator('#selected-status')).toHaveText(`Returning with ${earned} gold`);
  await advance(page, 60); await expect(page.locator('#selected-status')).toHaveText('Awaiting orders');
  expect(await page.evaluate(() => (window as any).__rts.game.state.players[1].resources.gold)).toBe(1000 + earned);
  await advance(page, 60); expect(await page.evaluate(() => (window as any).__rts.game.state.players[1].resources.gold)).toBe(1000 + earned);
  expect(errors).toEqual([]);
});

test('deleting the home Dock redirects a loaded cog to another Dock and preserves the new route through saving', async ({ page }) => {
  const f = await begin(page, true); await choosePartner(page, f.partner); const earned = await collect(page, f.unit); expect(earned).toBeGreaterThan(0);
  await page.evaluate(id => (window as any).__rts.select([id]), f.home);
  await page.getByRole('button', { name: 'Delete building', exact: true }).click();
  await page.getByRole('button', { name: 'Delete selection', exact: true }).click(); await advance(page, .1);
  expect(await page.evaluate(id => (window as any).__rts.game.get(id).order.home, f.unit)).toBe(f.replacement);
  await restore(page, f.unit); await expect(page.locator('#selected-status')).toHaveText(`Returning with ${earned} gold`);
  const deposited = await page.evaluate(id => {
    const g = (window as any).__rts.game; for (let i = 0; i < 900 && g.state.players[1].resources.gold === 1000; i++) g.tick(.1);
    return { gold: g.state.players[1].resources.gold, home: g.get(id).order.home, returning: g.get(id).order.returning };
  }, f.unit);
  expect(deposited).toEqual({ gold: 1000 + earned, home: f.replacement, returning: false });
});

test('phone touch trading shows an empty return after partner loss and restores it without phantom earnings', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true }), page = await context.newPage();
  try {
    const f = await begin(page); await choosePartner(page, f.partner, true); await advance(page, 4);
    await page.evaluate(id => { const g = (window as any).__rts.game; g.get(id).hp = 0; g.tick(.1); }, f.partner);
    await expect(page.locator('#selected-status')).toHaveText('Returning to home market'); await restore(page, f.unit);
    await expect(page.locator('#selected-status')).toHaveText('Returning to home market'); await expect(page.locator('#minimap')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
    await advance(page, 60); await expect(page.locator('#selected-status')).toHaveText('Awaiting orders');
    expect(await page.evaluate(() => (window as any).__rts.game.state.players[1].resources.gold)).toBe(1000);
  } finally { await context.close(); }
});
