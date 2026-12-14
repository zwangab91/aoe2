import { test, expect } from '@playwright/test';

test('a veteran opponent discovers the player base and its raid actually arrives from a standard opening', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/?test=1'); await page.getByRole('button', { name: 'Single Player' }).click();
  await page.locator('#difficulty').selectOption('veteran'); await page.locator('#map-type').selectOption('rivers');
  await page.getByRole('button', { name: 'Begin your reign' }).click(); await page.keyboard.press('Space');
  const result = await page.evaluate(() => {
    const g = (window as any).__rts.game, town = g.buildings(1).find((b: any) => b.kind === 'townCenter');
    let arrived = false;
    for (let i = 0; i < 15000 && g.state.status === 'playing'; i++) {
      g.tick(.1);
      if (g.state.ai.raids > 0 && g.units(2).filter((u: any) => u.kind !== 'villager' && g.isVisible(u)).length >= 4) { arrived = true; break; }
    }
    return { arrived, known: g.state.opponentView.buildings.some((b: any) => b.id === town.id), food: g.state.players[2].gathered.food, wood: g.state.players[2].gathered.wood, status: g.state.status };
  });
  expect(result.arrived).toBe(true); expect(result.known).toBe(true); expect(result.food).toBeGreaterThan(1000); expect(result.wood).toBeGreaterThan(500);
  expect(result.status).toBe('playing'); await expect(page.locator('#enemy-score')).toContainText('seen'); expect(errors).toEqual([]);
});

test('the opponent has independent sight and retains its scout and discovered buildings through Continue', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/?test=1'); await page.getByRole('button', { name: 'Single Player' }).click();
  await page.getByRole('button', { name: 'Begin your reign' }).click(); await page.keyboard.press('Space');
  const ids = await page.evaluate(() => {
    const d = (window as any).__rts, g = d.game;
    g.state.units = []; g.state.nodes = []; g.state.terrain.fill(0); g.state.fog.fill(0); g.state.opponentView.fog.fill(0);
    g.state.ai.nextThink = g.state.ai.nextRaid = g.state.fogTimer = 1e9;
    const town = g.buildings(1).find((b: any) => b.kind === 'townCenter');
    const scout = g.addUnit('scout', 2, town.x + 6, town.y); scout.stance = 'noAttack'; g.state.ai.scout = scout.id;
    g.rebuildGrid(); g.updateFog(); d.renderer.center(town); d.select([scout.id]);
    return { town: town.id, scout: scout.id, humanSeesScout: g.isVisible(scout), opponentSeesTown: g.isVisible(town, 2), knowledge: g.state.opponentView.buildings.map((b: any) => b.id) };
  });
  expect(ids.humanSeesScout).toBe(true); expect(ids.opponentSeesTown).toBe(false); expect(ids.knowledge).not.toContain(ids.town);
  await expect(page.locator('#selection-content h2')).toHaveText('Scout Cavalry');
  await expect(page.locator('#selected-status')).toHaveText('Enemy unit');
  const observed = await page.evaluate(ids => {
    const d = (window as any).__rts, g = d.game, town = g.get(ids.town), scout = g.get(ids.scout);
    scout.x = town.x + 3; g.updateFog();
    const memory = structuredClone(g.state.opponentView.buildings.find((b: any) => b.id === town.id));
    scout.x = 74; scout.y = 48; g.updateFog();
    return { memory, humanFog: g.state.fog, opponentFog: g.state.opponentView.fog };
  }, ids);
  expect(observed.memory.kind).toBe('townCenter'); expect(observed.memory.owner).toBe(1);
  expect(observed.opponentFog).not.toEqual(observed.humanFog);
  await expect(page.locator('#selection-content h2')).toHaveText('No selection');
  await page.keyboard.press('Control+s'); await page.reload();
  await page.evaluate(() => window.addEventListener('click', () => window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' })), { once: true }));
  await page.getByRole('button', { name: 'Continue saved game' }).click();
  const loaded = await page.evaluate(ids => {
    const g = (window as any).__rts.game;
    return { version: g.state.version, scout: g.state.ai.scout, humanFog: g.state.fog, opponentFog: g.state.opponentView.fog, memory: g.state.opponentView.buildings.find((b: any) => b.id === ids.town), humanMemoryOwners: g.state.rememberedBuildings.map((b: any) => b.owner) };
  }, ids);
  expect(loaded.version).toBe(12); expect(loaded.scout).toBe(ids.scout); expect(loaded.memory).toEqual(observed.memory);
  expect(loaded.humanFog).toEqual(observed.humanFog); expect(loaded.opponentFog).toEqual(observed.opponentFog); expect(loaded.humanMemoryOwners).not.toContain(1);
  await page.setViewportSize({ width: 390, height: 844 }); await expect(page.locator('#minimap')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true); expect(errors).toEqual([]);
});
