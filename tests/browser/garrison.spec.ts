import { test, expect } from '@playwright/test';

test('garrison commands update volley size, launch separate shots, survive saving, and stop after ungarrisoning', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/?test=1'); await page.getByRole('button', { name: 'Single Player' }).click();
  await page.getByRole('button', { name: 'Begin your reign' }).click(); await page.keyboard.press('Space');
  const ids = await page.evaluate(() => {
    const d = (window as any).__rts, g = d.game;
    g.state.ai.nextThink = g.state.ai.nextRaid = g.state.fogTimer = 1e9;
    g.state.units = []; g.state.nodes = []; g.state.terrain.fill(0); g.state.fog.fill(2);
    const tc = g.addBuilding('townCenter', 1, 40, 40), enemy = g.addUnit('villager', 2, 45, 40);
    enemy.stance = 'noAttack'; enemy.hp = enemy.maxHp = 1000;
    const units = ['villager', 'villager', 'monk'].map((kind, i) => g.addUnit(kind, 1, 37, 40 + i));
    g.rebuildGrid(); d.renderer.camera = { x: 40, y: 40 }; d.select(units.map((u: any) => u.id));
    return { tc: tc.id, enemy: enemy.id, units: units.map((u: any) => u.id) };
  });
  await page.getByRole('button', { name: 'Orders', exact: true }).click();
  await page.getByRole('button', { name: 'Garrison', exact: true }).click();
  const point = await page.evaluate(id => { const d = (window as any).__rts, b = d.game.get(id); return d.renderer.worldToScreen(b.x, b.y, 30); }, ids.tc);
  const canvas = await page.locator('#world').boundingBox(); if (!canvas) throw new Error('Missing battlefield');
  await page.mouse.click(canvas.x + point.x, canvas.y + point.y);
  expect(await page.evaluate(ids => ids.units.map((id: number) => (window as any).__rts.game.get(id).order.type), ids)).toEqual(['garrison', 'garrison', 'garrison']);
  await page.evaluate(ids => {
    const d = (window as any).__rts, g = d.game; for (let i = 0; i < 80; i++) g.tick(.1);
    g.state.projectiles = []; g.get(ids.tc).cooldown = 0; g.get(ids.enemy).hp = 1000; d.select([ids.tc]);
  }, ids);
  await expect(page.getByRole('button', { name: 'Ungarrison (3)', exact: true })).toBeVisible();
  await expect(page.locator('#selected-projectiles')).toHaveText('2');
  const enemyPoint = await page.evaluate(id => { const d = (window as any).__rts, u = d.game.get(id); return d.renderer.worldToScreen(u.x, u.y, 12); }, ids.enemy);
  await page.mouse.click(canvas.x + enemyPoint.x, canvas.y + enemyPoint.y, { button: 'right' });
  const shotIds = await page.evaluate(ids => {
    const g = (window as any).__rts.game; g.tick(.1);
    return { target: g.get(ids.tc).attackTarget, shots: g.state.projectiles.map((p: any) => ({ id: p.id, volley: p.volley })) };
  }, ids);
  expect(shotIds.target).toBe(ids.enemy); expect(shotIds.shots).toHaveLength(2); expect(shotIds.shots.every(p => p.volley === 1)).toBe(true);
  await page.keyboard.press('Control+s'); await page.reload();
  await page.evaluate(() => window.addEventListener('click', () => window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' })), { once: true }));
  await page.getByRole('button', { name: 'Continue saved game' }).click();
  expect(await page.evaluate(() => (window as any).__rts.game.state.projectiles.map((p: any) => p.id))).toEqual(shotIds.shots.map(p => p.id));
  await page.evaluate(ids => { const d = (window as any).__rts; for (let i = 0; i < 10; i++) d.game.tick(.1); d.select([ids.enemy]); }, ids);
  await expect(page.locator('#selected-hp')).toHaveText('990 / 1000');
  await page.evaluate(id => (window as any).__rts.select([id]), ids.tc);
  await page.setViewportSize({ width: 390, height: 844 }); await expect(page.locator('#selected-projectiles')).toHaveText('2');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Ungarrison (3)', exact: true }).click();
  await expect(page.locator('#selected-projectiles')).toHaveText('0');
  expect(await page.evaluate(ids => ids.units.every((id: number) => (window as any).__rts.game.get(id).garrisonedIn === null), ids)).toBe(true);
  await page.evaluate(() => { const d = (window as any).__rts, b = d.game.addBuilding('castle', 1, 32, 40); d.select([b.id]); });
  await expect(page.locator('#selected-projectiles')).toHaveText('5'); expect(errors).toEqual([]);
});
