import { test, expect } from '@playwright/test';

for (const [kind, name, speed] of [['woadRaider', 'Woad Raider', 1.17 * 1.15], ['hulk', 'Hulk', 1.42]] as const) {
  test(`${name} canvas movement retains its speed through waypoint crossings and Save/Continue`, async ({ page }) => {
    const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto('/?test=1'); await page.getByRole('button', { name: /^Single Player/ }).click();
    await page.locator('#civilization').selectOption('celts'); await page.getByRole('button', { name: 'Begin your reign' }).click();
    await page.keyboard.press('Space');
    const start = await page.evaluate(kind => {
      const d = (window as any).__rts, g = d.game;
      g.state.units = []; g.state.nodes = []; g.state.buildings = []; g.state.terrain.fill(kind === 'hulk' ? 2 : 0);
      g.state.ai.nextThink = g.state.ai.nextRaid = g.state.fogTimer = 1e9; g.state.fog.fill(2);
      g.addBuilding('townCenter', 1, 5, 5); g.addBuilding('townCenter', 2, 90, 90); g.completeResearch(1, 'castleAge'); g.rebuildGrid();
      const u = g.addUnit(kind, 1, 40.5, 40.5); u.stance = 'noAttack'; d.select([u.id]); d.renderer.center(u); d.renderer.zoom = 1;
      return { id: u.id, ...d.renderer.worldToScreen(54.5, 40.5) };
    }, kind);
    await expect(page.locator('#selection-content h2')).toHaveText(name);
    const box = await page.locator('#world').boundingBox(); if (!box) throw Error('Missing battlefield');
    await page.mouse.click(box.x + start.x, box.y + start.y, { button: 'right' });
    const atFive = await page.evaluate(id => {
      const g = (window as any).__rts.game; for (let i = 0; i < 100; i++) g.tick(.05);
      const u = g.get(id); return { x: u.x, y: u.y, order: u.order.type };
    }, start.id);
    expect(atFive.order).toBe('move'); expect(atFive.x).toBeCloseTo(40.5 + speed * 5, 6); expect(atFive.y).toBeCloseTo(40.5, 6);
    await page.keyboard.press('Control+s'); await page.reload();
    await page.evaluate(() => window.addEventListener('click', () => window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' })), { once: true }));
    await page.getByRole('button', { name: 'Continue saved game' }).click();
    const atNine = await page.evaluate(id => {
      const d = (window as any).__rts, g = d.game; for (let i = 0; i < 40; i++) g.tick(.1);
      const u = g.get(id); d.select([id]); d.renderer.center(u); return { x: u.x, y: u.y, order: u.order.type };
    }, start.id);
    expect(atNine.order).toBe('move'); expect(atNine.x).toBeCloseTo(40.5 + speed * 9, 6); expect(atNine.y).toBeCloseTo(40.5, 6);
    await expect(page.locator('#selection-content h2')).toHaveText(name); expect(errors).toEqual([]);
  });
}
