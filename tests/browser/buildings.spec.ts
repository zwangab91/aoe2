import { test, expect } from '@playwright/test';

test('University Heated Shot research changes coastal defense damage and survives saving', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/?test=1'); await page.getByRole('button', { name: /^Single Player/ }).click();
  await page.getByRole('button', { name: 'Begin your reign' }).click(); await page.keyboard.press('Space');
  const ids = await page.evaluate(() => {
    const d = (window as any).__rts, g = d.game;
    g.state.ai.nextThink = g.state.ai.nextRaid = 1e9;
    g.state.units = []; g.state.buildings = []; g.state.nodes = []; g.state.terrain.fill(0);
    for (let y = 0; y < g.state.size; y++) for (let x = 40; x < 60; x++) g.state.terrain[y * g.state.size + x] = 2;
    g.state.players[1].resources = { food: 10000, wood: 10000, gold: 10000, stone: 10000 };
    g.completeResearch(1, 'castleAge');
    const uni = g.addBuilding('university', 1, 32, 40), tower = g.addBuilding('tower', 1, 37.5, 40.5), ship = g.addUnit('galley', 2, 42.5, 40.5);
    ship.stance = 'noAttack'; g.rebuildGrid(); g.state.fog.fill(2);
    g.command([tower.id], ship, ship.id); g.tick(.1); tower.cooldown = 1e9;
    for (let i = 0; i < 8; i++) g.tick(.1);
    d.select([uni.id]); return { tower: tower.id, ship: ship.id };
  });
  expect(await page.evaluate(id => (window as any).__rts.game.get(id).hp, ids.ship)).toBe(103);
  await page.getByRole('button', { name: 'Research', exact: true }).click();
  await page.getByRole('button', { name: 'Heated Shot', exact: true }).click();
  await page.evaluate(() => { const g = (window as any).__rts.game; for (let i = 0; i < 301; i++) g.tick(.1); });
  expect(await page.evaluate(() => (window as any).__rts.game.state.players[1].techs)).toContain('heatedShot');
  await page.evaluate(ids => {
    const d = (window as any).__rts, g = d.game; g.get(ids.tower).cooldown = 0; g.tick(.1);
    for (let i = 0; i < 8; i++) g.tick(.1); d.select([ids.ship]);
  }, ids);
  await expect(page.locator('#selected-hp')).toHaveText('90 / 110');
  await page.keyboard.press('Control+s'); await page.reload(); await page.getByRole('button', { name: 'Continue saved game' }).click();
  await page.keyboard.press('Space');
  await page.evaluate(ids => {
    const d = (window as any).__rts, g = d.game;
    g.get(ids.tower).cooldown = 0; g.tick(.1); for (let i = 0; i < 8; i++) g.tick(.1); g.state.fog.fill(2); d.select([ids.ship]);
  }, ids);
  await expect(page.locator('#selected-hp')).toHaveText('77 / 110');
  expect(errors).toEqual([]);
});

test('the selection panel follows building armor, age upgrades and the selected enemy owner', async ({ page }) => {
  await page.goto('/?test=1'); await page.getByRole('button', { name: /^Single Player/ }).click();
  await page.getByRole('button', { name: 'Begin your reign' }).click(); await page.keyboard.press('Space');
  const id = await page.evaluate(() => {
    const d = (window as any).__rts, g = d.game; g.state.ai.nextThink = g.state.ai.nextRaid = 1e9;
    const b = g.addBuilding('house', 1, 30, 48); b.hp -= 50; d.select([b.id]); return b.id;
  });
  await expect(page.locator('#selected-hp')).toHaveText('500 / 550');
  await expect(page.locator('.combat-stats [title="Armor"]')).toHaveText(' -2/7');
  await page.evaluate(() => (window as any).__rts.game.completeResearch(1, 'feudal'));
  await expect(page.locator('#selected-hp')).toHaveText('700 / 750');
  await expect(page.locator('.combat-stats [title="Armor"]')).toContainText('-1/8');
  await page.evaluate(() => (window as any).__rts.game.completeResearch(1, 'castleAge'));
  await expect(page.locator('#selected-hp')).toHaveText('850 / 900');
  await expect(page.locator('.combat-stats [title="Armor"]')).toContainText('1/9');
  await page.evaluate(() => {
    const d = (window as any).__rts, g = d.game, enemy = g.addBuilding('house', 2, 32, 48);
    g.state.fog.fill(2); d.select([enemy.id]);
  });
  await expect(page.locator('.combat-stats [title="Armor"]')).toContainText('-2/7');
  await page.evaluate(() => (window as any).__rts.game.completeResearch(2, 'imperialAge'));
  await expect(page.locator('.combat-stats [title="Armor"]')).toContainText('3/10');
  await page.keyboard.press('Control+s'); await page.reload(); await page.getByRole('button', { name: 'Continue saved game' }).click();
  await page.evaluate(id => (window as any).__rts.select([id]), id);
  await expect(page.locator('#selected-hp')).toHaveText('850 / 900');
});

test('Fortified Wall research upgrades the gate name, HP and saved lock state through the UI', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/?test=1'); await page.getByRole('button', { name: /^Single Player/ }).click();
  await page.getByRole('button', { name: 'Begin your reign' }).click(); await page.keyboard.press('Space');
  const id = await page.evaluate(() => {
    const d = (window as any).__rts, g = d.game; g.state.ai.nextThink = g.state.ai.nextRaid = 1e9;
    g.state.players[1].resources = { food: 10000, wood: 10000, gold: 10000, stone: 10000 }; g.completeResearch(1, 'castleAge');
    const uni = g.addBuilding('university', 1, 30, 48), gate = g.addBuilding('gate', 1, 33, 48);
    gate.hp -= 110; gate.gateLocked = true; d.select([uni.id]); return gate.id;
  });
  await page.getByRole('button', { name: 'Research', exact: true }).click();
  await page.getByRole('button', { name: 'Fortified Wall', exact: true }).click();
  await page.evaluate(id => {
    const d = (window as any).__rts; d.select([id]); for (let i = 0; i < 501; i++) d.game.tick(.1);
  }, id);
  await expect(page.locator('#selection-content h2')).toHaveText('Fortified Gate');
  await expect(page.locator('#selected-hp')).toHaveText('3890 / 4000');
  await expect(page.locator('.combat-stats [title="Armor"]')).toContainText('0/0');
  await expect(page.getByRole('button', { name: 'Unlock gate', exact: true })).toBeVisible();
  await page.keyboard.press('Control+s'); await page.reload(); await page.getByRole('button', { name: 'Continue saved game' }).click();
  await page.evaluate(id => (window as any).__rts.select([id]), id);
  await expect(page.locator('#selection-content h2')).toHaveText('Fortified Gate');
  await expect(page.locator('#selected-hp')).toHaveText('3890 / 4000');
  await expect(page.getByRole('button', { name: 'Unlock gate', exact: true })).toBeVisible();
  await page.setViewportSize({ width: 516, height: 991 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  await expect(page.locator('.combat-stats [title="Armor"]')).toBeVisible(); expect(errors).toEqual([]);
});
