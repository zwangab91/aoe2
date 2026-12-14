import { test, expect } from '@playwright/test';

for (const [kind, price, time] of [['farm', 60, 15], ['fishTrap', 100, 40]] as const) {
  test(`${kind} workers show their reseed wait, retain it through Continue, and resume after buying wood`, async ({ page }) => {
    const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto('/?test=1'); await page.getByRole('button', { name: /^Single Player/ }).click();
    await page.getByRole('button', { name: 'Begin your reign' }).click(); await page.keyboard.press('Space');
    const ids = await page.evaluate(({ kind, price }) => {
      const d = (window as any).__rts, g = d.game;
      g.state.units = []; g.state.nodes = []; g.state.buildings = []; g.state.terrain.fill(kind === 'fishTrap' ? 2 : 0); g.state.fog.fill(2);
      g.state.ai.nextThink = g.state.ai.nextRaid = g.state.fogTimer = 1e9;
      g.state.players[1].resources = { food: 10000, wood: price - 1, gold: 10000, stone: 10000 };
      g.addBuilding('townCenter', 1, 5, 5); g.addBuilding('townCenter', 2, 90, 90);
      g.addBuilding(kind === 'farm' ? 'mill' : 'dock', 1, 32, 40.5);
      const market = g.addBuilding('market', 1, 25, 30), farm = g.addBuilding(kind, 1, 42, 40.5); farm.amount = 0; farm.autoReseed = true;
      const worker = g.addUnit(kind === 'farm' ? 'villager' : 'fishingShip', 1, 40.5, 40.5);
      g.rebuildGrid(); d.select([worker.id]); d.renderer.center(worker); d.renderer.zoom = 1;
      return { farm: farm.id, worker: worker.id, market: market.id, ...d.renderer.worldToScreen(farm.x, farm.y) };
    }, { kind, price });
    const box = await page.locator('#world').boundingBox(); if (!box) throw Error('Missing battlefield');
    await page.mouse.click(box.x + ids.x, box.y + ids.y, { button: 'right' });
    await page.evaluate(() => { for (let i = 0; i < 300; i++) (window as any).__rts.game.tick(.1); });
    await expect(page.locator('#selected-status')).toHaveText('Waiting for wood to reseed');
    const position = await page.evaluate(id => { const u = (window as any).__rts.game.get(id); return { x: u.x, y: u.y }; }, ids.worker);
    await page.keyboard.press('Control+s'); await page.reload();
    await page.evaluate(() => window.addEventListener('click', () => window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' })), { once: true }));
    await page.getByRole('button', { name: 'Continue saved game' }).click();
    const continued = await page.evaluate(id => {
      const d = (window as any).__rts; for (let i = 0; i < 200; i++) d.game.tick(.1); d.select([id]); d.renderer.center(d.game.get(id));
      const u = d.game.get(id); return { x: u.x, y: u.y, order: u.order.type, wood: d.game.state.players[1].resources.wood };
    }, ids.worker);
    expect(continued).toEqual({ ...position, order: 'gather', wood: price - 1 });
    await expect(page.locator('#selected-status')).toHaveText('Waiting for wood to reseed');
    await page.evaluate(id => (window as any).__rts.select([id]), ids.market);
    await page.getByRole('button', { name: 'Buy 100 wood', exact: true }).click();
    const reseed = await page.evaluate(ids => {
      const d = (window as any).__rts, g = d.game; g.tick(.1); d.select([ids.worker]);
      return { order: g.get(ids.worker).order.type, wood: g.state.players[1].resources.wood, amount: g.get(ids.farm).amount };
    }, ids);
    expect(reseed).toEqual({ order: 'build', wood: 99, amount: kind === 'farm' ? 175 : 715 });
    await expect(page.locator('#selected-status')).toHaveText('Constructing a building');
    await page.evaluate(time => { for (let i = 0; i < (time + 5) * 10; i++) (window as any).__rts.game.tick(.1); }, time);
    await expect(page.locator('#selected-status')).toContainText('Gathering food');
    expect(await page.evaluate(id => (window as any).__rts.game.get(id).carrying, ids.worker)).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });
}
