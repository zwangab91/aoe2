import { test, expect, type Page } from '@playwright/test';

async function begin(page: Page) {
  await page.goto('/?test=1'); await page.getByRole('button', { name: /^Single Player/ }).click();
  await page.getByRole('button', { name: 'Begin your reign' }).click(); await page.keyboard.press('Space');
  return page.evaluate(() => {
    const d = (window as any).__rts, g = d.game;
    g.state.ai.nextThink = g.state.ai.nextRaid = g.state.fogTimer = 1e9;
    g.state.units = []; g.state.nodes = []; g.state.terrain.fill(0); g.state.fog.fill(2);
    g.state.players[1].resources = { food: 10000, wood: 10000, gold: 10000, stone: 10000 };
    g.completeResearch(1, 'thumbRing');
    const archer = g.addUnit('archer', 1, 39.5, 40.5), target = g.addUnit('villager', 2, 43.5, 40.5);
    archer.stance = target.stance = 'noAttack'; target.hp = target.maxHp = 1000;
    g.rebuildGrid(); d.renderer.camera = { x: 41.5, y: 40.5 }; d.select([archer.id]);
    return { archer: archer.id, target: target.id };
  });
}
async function attack(page: Page, ids: { archer: number; target: number }) {
  const point = await page.evaluate(ids => {
    const d = (window as any).__rts, target = d.game.get(ids.target);
    d.select([ids.archer]); return d.renderer.worldToScreen(target.x, target.y, 12);
  }, ids);
  const canvas = await page.locator('#world').boundingBox(); if (!canvas) throw new Error('Missing battlefield canvas');
  await page.mouse.click(canvas.x + point.x, canvas.y + point.y, { button: 'right' });
  await expect.poll(() => page.evaluate(id => (window as any).__rts.game.get(id).order.type, ids.archer)).toBe('attack');
}

test('battlefield attack commands prepare and launch an arrow that survives saving before impact', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  const ids = await begin(page); await attack(page, ids);
  const prepared = await page.evaluate(ids => {
    const d = (window as any).__rts, g = d.game;
    for (let i = 0; i < 2; i++) g.tick(.1); d.select([ids.target]);
    return { elapsed: g.get(ids.archer).attackWindup.elapsed, shots: g.state.projectiles.length };
  }, ids);
  expect(prepared).toEqual({ elapsed: .2, shots: 0 }); await expect(page.locator('#selected-hp')).toHaveText('1000 / 1000');
  const shotId = await page.evaluate(ids => {
    const g = (window as any).__rts.game; g.tick(.1); g.tick(.1);
    g.setOrder(g.get(ids.archer), { type: 'idle' }); return g.state.projectiles[0].id;
  }, ids);
  await expect(page.locator('#selected-hp')).toHaveText('1000 / 1000');
  await page.keyboard.press('Control+s'); await page.reload();
  await page.getByRole('button', { name: 'Continue saved game' }).click(); await page.keyboard.press('Space');
  expect(await page.evaluate(() => (window as any).__rts.game.state.projectiles.map((p: any) => p.id))).toEqual([shotId]);
  await page.evaluate(ids => {
    const d = (window as any).__rts; for (let i = 0; i < 7; i++) d.game.tick(.1); d.select([ids.target]);
  }, ids);
  await expect(page.locator('#selected-hp')).toHaveText('996 / 1000');
  expect(await page.evaluate(() => (window as any).__rts.game.state.projectiles.length)).toBe(0);
  expect(errors).toEqual([]);
});

test('University Ballistics research changes projectile aim and moving-target damage through the UI', async ({ page }) => {
  const ids = await begin(page);
  const university = await page.evaluate(() => {
    const g = (window as any).__rts.game; g.completeResearch(1, 'castleAge'); return g.addBuilding('university', 1, 35, 35).id;
  });
  async function shoot() {
    await page.evaluate(ids => {
      const d = (window as any).__rts, g = d.game, archer = g.get(ids.archer), target = g.get(ids.target);
      Object.assign(archer, { x: 39.5, y: 40.5, cooldown: 0 }); Object.assign(target, { x: 42.5, y: 40.5 });
      g.setOrder(target, { type: 'move', x: 42.5, y: 55.5 }); d.renderer.camera = { x: 41, y: 41 };
    }, ids);
    await attack(page, ids);
    return page.evaluate(ids => {
      const d = (window as any).__rts, g = d.game;
      for (let i = 0; i < 4; i++) g.tick(.1);
      const aimY = g.state.projectiles[0].ty; g.setOrder(g.get(ids.archer), { type: 'idle' });
      for (let i = 0; i < 6; i++) g.tick(.1); g.setOrder(g.get(ids.target), { type: 'idle' }); d.select([ids.target]);
      return { hp: g.get(ids.target).hp, aimY };
    }, ids);
  }
  const before = await shoot(); expect(before.hp).toBe(1000);
  await page.evaluate(id => (window as any).__rts.select([id]), university);
  await page.getByRole('button', { name: 'Research', exact: true }).click();
  await page.getByRole('button', { name: 'Ballistics', exact: true }).click();
  await page.evaluate(() => { const g = (window as any).__rts.game; for (let i = 0; i < 601; i++) g.tick(.1); });
  expect(await page.evaluate(() => (window as any).__rts.game.state.players[1].techs)).toContain('ballistics');
  const after = await shoot(); expect(after.hp).toBe(996); expect(after.aimY).toBeGreaterThan(before.aimY);
  await expect(page.locator('#selected-hp')).toHaveText('996 / 1000');
});
