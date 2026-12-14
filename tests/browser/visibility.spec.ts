import { test, expect, type Page } from '@playwright/test';

async function begin(page: Page) {
  await page.goto('/?test=1'); await page.getByRole('button', { name: 'Single Player' }).click();
  await page.getByRole('button', { name: 'Begin your reign' }).click(); await page.keyboard.press('Space');
  await page.evaluate(() => {
    const d = (window as any).__rts, g = d.game;
    g.state.ai.nextThink = g.state.ai.nextRaid = g.state.fogTimer = 1e9;
    g.state.units = []; g.state.nodes = []; g.state.terrain.fill(0); g.state.fog.fill(0);
    d.renderer.camera = { x: 44.5, y: 40.5 }; d.renderer.zoom = 1; g.rebuildGrid();
  });
}

async function clickEntity(page: Page, id: number) {
  const point = await page.evaluate(id => {
    const d = (window as any).__rts, e = d.game.get(id), p = d.renderer.worldToScreen(e.x, e.y);
    for (let y = -70; y <= 0; y += 5) for (let x = -15; x <= 15; x += 5) {
      if (d.renderer.hitTest(d.game, p.x + x, p.y + y)?.id === id) return { x: p.x + x, y: p.y + y };
    }
    throw Error('No visible sprite hit');
  }, id);
  const box = await page.locator('#world').boundingBox(); if (!box) throw Error('Missing battlefield');
  await page.mouse.click(box.x + point.x, box.y + point.y);
}

test('scouted buildings retain frozen battlefield/minimap silhouettes through hidden changes and saving', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message)); await begin(page);
  const ids = await page.evaluate(async () => {
    const d = (window as any).__rts, g = d.game, r = d.renderer;
    const scout = g.addUnit('villager', 1, 42.5, 40.5), tower = g.addBuilding('tower', 2, 44.5, 40.5);
    g.updateFog(); g.rebuildGrid();
    await r.assets.ready;
    const opts = { selected: new Set([tower.id]), hover: null, showHealth: false, placement: null, drag: null, marker: null };
    for (let i = 0; i < 3; i++) { r.draw(g, opts, 0); await r.assets.settle(); }
    r.draw(g, opts, 0); const before = r.canvas.toDataURL();
    tower.rally = { x: 49, y: 39 }; tower.queue = [{ kind: 'guardTower', type: 'tech', elapsed: 0, duration: 30 }];
    r.draw(g, opts, 0);
    return { scout: scout.id, tower: tower.id, rallyHidden: before === r.canvas.toDataURL() };
  });
  expect(ids.rallyHidden).toBe(true);
  await clickEntity(page, ids.tower);
  await expect(page.locator('#selected-status')).toHaveText('Enemy building');
  await expect(page.locator('#selected-projectiles')).toHaveCount(0);
  await expect(page.locator('#production-queue')).toBeEmpty();
  await page.evaluate(ids => {
    const g = (window as any).__rts.game, scout = g.get(ids.scout); scout.x = scout.y = 20; g.updateFog();
  }, ids);
  await expect(page.locator('#selection-content h2')).toHaveText('No selection');
  const observed = await page.evaluate(ids => {
    const d = (window as any).__rts, g = d.game, r = d.renderer;
    const opts = { selected: new Set(), hover: null, showHealth: true, placement: null, drag: null, marker: null };
    const capture = () => { r.draw(g, opts, 0); r.drawMinimap(g); return [r.canvas.toDataURL(), r.minimap.toDataURL()]; };
    const before = capture(), memory = structuredClone(g.state.rememberedBuildings.find((b: any) => b.id === ids.tower));
    const memories = g.state.rememberedBuildings; g.state.rememberedBuildings = []; const absent = capture(); g.state.rememberedBuildings = memories;
    g.completeResearch(2, 'castleAge'); g.completeResearch(2, 'guardTower');
    g.get(ids.tower).hp = 1; g.get(ids.tower).progress = .7; g.updateFog();
    const changed = capture();
    g.state.buildings = g.state.buildings.filter((b: any) => b.id !== ids.tower);
    const replacement = g.addBuilding('castle', 2, 44.5, 40.5); g.rebuildGrid(); g.updateFog();
    const destroyed = capture();
    const point = r.worldToScreen(44.5, 40.5, 40);
    return {
      memory, replacement: replacement.id,
      silhouetteDrawn: before[0] !== absent[0], minimapDrawn: before[1] !== absent[1],
      unchanged: before.every((value, i) => value === changed[i] && value === destroyed[i]),
      hit: r.hitTest(g, point.x, point.y)?.id ?? null,
    };
  }, ids);
  expect(observed.silhouetteDrawn).toBe(true); expect(observed.minimapDrawn).toBe(true); expect(observed.unchanged).toBe(true); expect(observed.hit).toBeNull();
  await page.keyboard.press('Control+s'); await page.reload();
  await page.evaluate(() => window.addEventListener('click', () => window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' })), { once: true }));
  await page.getByRole('button', { name: 'Continue saved game' }).click();
  expect(await page.evaluate(id => (window as any).__rts.game.state.rememberedBuildings.find((b: any) => b.id === id), ids.tower)).toEqual(observed.memory);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('#minimap')).toBeVisible(); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.evaluate(ids => {
    const d = (window as any).__rts, scout = d.game.get(ids.scout); scout.x = 42.5; scout.y = 40.5;
    d.game.updateFog(); d.renderer.center({ x: 44.5, y: 40.5 });
  }, ids);
  expect(await page.evaluate(id => (window as any).__rts.game.state.rememberedBuildings.some((b: any) => b.id === id), ids.tower)).toBe(false);
  await clickEntity(page, observed.replacement);
  await expect(page.locator('#selection-content h2')).toHaveText('Castle'); expect(errors).toEqual([]);
});

test('hidden units lose selection and combat animations draw only in current sight', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message)); await begin(page);
  const enemy = await page.evaluate(() => {
    const d = (window as any).__rts, g = d.game;
    const u = g.addUnit('militia', 2, 44.5, 40.5); g.state.fog.fill(2); d.select([u.id]); return u.id;
  });
  await expect(page.locator('#selected-status')).toHaveText('Enemy unit');
  await page.evaluate(() => (window as any).__rts.game.state.fog.fill(1));
  await expect(page.locator('#selection-content h2')).toHaveText('No selection');
  const results = await page.evaluate(async id => {
    const d = (window as any).__rts, g = d.game, r = d.renderer;
    d.select([id]); const rejected = !document.querySelector('#selected-hp');
    const opts = { selected: new Set(), hover: null, showHealth: false, placement: null, drag: null, marker: null };
    await r.assets.ready; for (let i = 0; i < 3; i++) { r.draw(g, opts, 0); await r.assets.settle(); }
    const capture = () => { r.draw(g, opts, 0); return r.canvas.toDataURL(); };
    const before = capture();
    const shot = { id: g.state.nextId++, owner: 2, sourceId: id, target: null, x: 42.5, y: 40.5, tx: 46.5, ty: 40.5, elapsed: .5, duration: 1, attacks: { 3: 5 }, radius: .1, blastRadius: 0, splashAllies: false, splashScale: 1, ground: false, volley: 1, hitIds: null, visual: 'arrow', arc: .1 };
    const hit = { x: 44.5, y: 40.5, kind: 'hit', life: .2, maxLife: .4 };
    g.state.projectiles = [shot]; g.state.effects = [hit]; const hidden = capture();
    g.state.fog.fill(2); g.state.projectiles = []; g.state.effects = []; const clear = capture();
    g.state.projectiles = [shot]; const arrow = capture();
    g.state.projectiles = []; g.state.effects = [hit]; const impact = capture();
    return { rejected, hiddenSame: before === hidden, arrowDrawn: arrow !== clear, impactDrawn: impact !== clear };
  }, enemy);
  expect(results).toEqual({ rejected: true, hiddenSame: true, arrowDrawn: true, impactDrawn: true }); expect(errors).toEqual([]);
});
