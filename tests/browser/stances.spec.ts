import { test, expect, type Page } from '@playwright/test';

async function begin(page: Page, touch = false) {
  await page.goto('/?test=1'); await page.getByRole('button', { name: /^Single Player/ }).click();
  await page.getByRole('button', { name: 'Begin your reign' }).click(); await page.keyboard.press('Space');
  return page.evaluate(touch => {
    const d = (window as any).__rts, g = d.game; g.aiEnabled = false;
    g.state.units = []; g.state.buildings = []; g.state.nodes = []; g.state.terrain.fill(0);
    g.state.fog.fill(2); g.state.opponentView.fog.fill(2); g.state.fogTimer = g.state.ai.nextThink = g.state.ai.nextRaid = 1e9;
    g.addBuilding('townCenter', 1, 6, 6); g.addBuilding('townCenter', 2, 90, 90); g.rebuildGrid();
    const x = touch ? 40.5 : 30.5, enemyX = touch ? 54.5 : 43.5;
    const u = g.addUnit('knight', 1, x, 40.5), enemy = g.addUnit('militia', 2, enemyX, 40.5); enemy.stance = 'noAttack';
    d.renderer.center({ x: touch ? 50.5 : 42.5, y: 40.5 }); d.renderer.zoom = touch ? .55 : 1; d.select([]);
    return { unit: u.id, enemy: enemy.id, start: { x, y: 40.5 }, destination: { x: touch ? 59.5 : 52.5, y: 40.5 } };
  }, touch);
}
async function point(page: Page, world: { x: number; y: number }, touch = false, select = false) {
  const p = await page.evaluate(({ world, select }) => { const r = (window as any).__rts.renderer, p = r.worldToScreen(world.x, world.y); return { x: p.x, y: p.y - (select ? 17 * r.zoom : 0) }; }, { world, select });
  const box = (await page.locator('#world').boundingBox())!;
  if (touch) await page.touchscreen.tap(box.x + p.x, box.y + p.y); else await page.mouse.click(box.x + p.x, box.y + p.y);
}
async function saveDuringChase(page: Page, id: number) {
  const before = await page.evaluate(id => {
    const d = (window as any).__rts, g = d.game, u = g.get(id);
    for (let i = 0; i < 300; i++) { g.tick(.1); if (u.autoCombat && Math.hypot(u.x - u.anchor.x, u.y - u.anchor.y) >= 2) return { anchor: u.anchor, order: u.order, queued: u.orders, x: u.x, y: u.y }; }
    throw Error('The defensive unit did not engage along its route');
  }, id);
  await page.keyboard.press('Control+s'); await page.reload();
  await page.evaluate(() => window.addEventListener('click', () => window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' })), { once: true }));
  await page.getByRole('button', { name: 'Continue saved game' }).click();
  expect(await page.evaluate(id => { const u = (window as any).__rts.game.get(id); return { anchor: u.anchor, order: u.order, queued: u.orders, x: u.x, y: u.y }; }, id)).toEqual(before);
}

test('Defensive and Attack-move controls fight along a distant route and preserve queued movement through Continue', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message)); const f = await begin(page);
  await point(page, f.start, false, true); await expect(page.locator('#selection-content h2')).toHaveText('Knight');
  const defensive = page.getByRole('button', { name: 'Defensive', exact: true }); await defensive.hover();
  await expect(page.locator('#command-tooltip')).toContainText('pursue briefly'); await defensive.click();
  await page.getByRole('button', { name: 'Attack-move', exact: true }).click(); await point(page, f.destination);
  const queued = { x: f.destination.x, y: 45.5 };
  const screen = await page.evaluate(p => (window as any).__rts.renderer.worldToScreen(p.x, p.y), queued), box = (await page.locator('#world').boundingBox())!;
  await page.keyboard.down('Shift'); await page.mouse.click(box.x + screen.x, box.y + screen.y, { button: 'right' }); await page.keyboard.up('Shift');
  await saveDuringChase(page, f.unit);
  const result = await page.evaluate(f => { const d = (window as any).__rts, g = d.game; for (let i = 0; i < 500; i++) g.tick(.1); const u = g.get(f.unit); d.select([u.id]); d.renderer.center(u); return { enemy: !!g.get(f.enemy), x: u.x, y: u.y, order: u.order.type, queued: u.orders, stance: u.stance }; }, f);
  expect(result.enemy).toBe(false); expect(result.stance).toBe('defensive'); expect(result.order).toBe('idle'); expect(result.queued).toEqual([]); expect(Math.hypot(result.x - queued.x, result.y - queued.y)).toBeLessThanOrEqual(.55);
  await expect(page.getByRole('button', { name: 'Defensive ✓', exact: true })).toBeVisible(); expect(errors).toEqual([]);
});

test.describe('touch stance controls', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test('a defensive patrol engages away from its original post and keeps patrolling after Continue', async ({ page }) => {
    const errors: string[] = []; page.on('pageerror', e => errors.push(e.message)); const f = await begin(page, true);
    await point(page, f.start, true, true); await page.getByRole('button', { name: 'Defensive', exact: true }).tap();
    await page.getByRole('button', { name: 'Patrol', exact: true }).tap(); await point(page, f.destination, true);
    await saveDuringChase(page, f.unit);
    const result = await page.evaluate(f => { const d = (window as any).__rts, g = d.game, u = g.get(f.unit), legs = new Set(); for (let i = 0; i < 600; i++) { g.tick(.1); if (u.order.type === 'patrol') legs.add(u.order.returning); } d.select([u.id]); d.renderer.center(u); return { enemy: !!g.get(f.enemy), stance: u.stance, order: u.order.type, legs: legs.size }; }, f);
    expect(result).toEqual({ enemy: false, stance: 'defensive', order: 'patrol', legs: 2 });
    await expect(page.getByRole('button', { name: 'Defensive ✓', exact: true })).toBeVisible(); await expect(page.locator('#minimap')).toBeVisible(); expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false); expect(errors).toEqual([]);
  });
});
