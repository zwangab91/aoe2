import { test, expect } from '@playwright/test';

test('economic research controls preserve a queued upgrade through Continue and apply compound work and movement', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/?test=1'); await page.getByRole('button', { name: /^Single Player/ }).click();
  await page.getByRole('button', { name: 'Begin your reign' }).click(); await page.keyboard.press('Space');
  const ids = await page.evaluate(() => {
    const d = (window as any).__rts, g = d.game;
    g.state.units = []; g.state.nodes = []; g.state.buildings = []; g.state.terrain.fill(0); g.state.fog.fill(2);
    g.state.ai.nextThink = g.state.ai.nextRaid = g.state.fogTimer = 1e9;
    g.state.players[1].resources = { food: 10000, wood: 10000, gold: 10000, stone: 10000 };
    g.completeResearch(1, 'castleAge');
    const town = g.addBuilding('townCenter', 1, 5, 5), camp = g.addBuilding('lumberCamp', 1, 35, 40);
    g.addBuilding('townCenter', 2, 90, 90);
    const worker = g.addUnit('villager', 1, 40.5, 40.5);
    const tree = { entity: 'resource', id: g.state.nextId++, kind: 'tree', resource: 'wood', x: 41.5, y: 40.5, amount: 1000, variant: 0 };
    g.state.nodes.push(tree); g.rebuildGrid(); d.select([camp.id]); d.renderer.center(camp);
    return { town: town.id, camp: camp.id, worker: worker.id, tree: tree.id };
  });
  await page.getByRole('button', { name: 'Research', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Bow Saw', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Double-Bit Axe', exact: true }).click();
  await page.evaluate(() => { for (let i = 0; i < 250; i++) (window as any).__rts.game.tick(.1); });
  await page.getByRole('button', { name: 'Bow Saw', exact: true }).click();
  await page.keyboard.press('Control+s'); await page.reload();
  await page.evaluate(() => window.addEventListener('click', () => window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' })), { once: true }));
  await page.getByRole('button', { name: 'Continue saved game' }).click();
  expect(await page.evaluate(id => (window as any).__rts.game.get(id).queue, ids.camp)).toMatchObject([{ kind: 'bowSaw', paidCost: { food: 150, wood: 100 } }]);
  const point = await page.evaluate(ids => {
    const d = (window as any).__rts, g = d.game; for (let i = 0; i < 500; i++) g.tick(.1);
    d.select([ids.worker]); d.renderer.center(g.get(ids.worker)); d.renderer.zoom = 1;
    const tree = g.get(ids.tree); return d.renderer.worldToScreen(tree.x, tree.y);
  }, ids);
  const box = await page.locator('#world').boundingBox(); if (!box) throw Error('Missing battlefield');
  await page.mouse.click(box.x + point.x, box.y + point.y, { button: 'right' });
  const cargo = await page.evaluate(id => {
    const g = (window as any).__rts.game; for (let i = 0; i < 100; i++) g.tick(.1); return g.get(id).carrying;
  }, ids.worker);
  expect(cargo).toBeCloseTo(5.616, 6);
  await page.evaluate(id => (window as any).__rts.select([id]), ids.town);
  await page.getByRole('button', { name: 'Research', exact: true }).click();
  await page.getByRole('button', { name: 'Wheelbarrow', exact: true }).click();
  await page.evaluate(() => { for (let i = 0; i < 750; i++) (window as any).__rts.game.tick(.1); });
  await page.getByRole('button', { name: 'Hand Cart', exact: true }).click();
  const move = await page.evaluate(() => {
    const d = (window as any).__rts, g = d.game; for (let i = 0; i < 550; i++) g.tick(.1);
    const u = g.addUnit('villager', 1, 40.5, 45.5); d.select([u.id]); d.renderer.center(u);
    return { id: u.id, ...d.renderer.worldToScreen(55.5, 45.5) };
  });
  await page.mouse.click(box.x + move.x, box.y + move.y, { button: 'right' });
  const position = await page.evaluate(id => {
    const g = (window as any).__rts.game; for (let i = 0; i < 100; i++) g.tick(.1); return { x: g.get(id).x, y: g.get(id).y };
  }, move.id);
  expect(position.x).toBeCloseTo(50.18, 6); expect(position.y).toBeCloseTo(45.5, 6);
  expect(errors).toEqual([]);
});
