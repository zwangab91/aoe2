import { test, expect, type Page } from '@playwright/test';

async function begin(page: Page) {
  await page.goto('/?test=1'); await page.getByRole('button', { name: 'Single Player' }).click();
  await page.getByRole('button', { name: 'Begin your reign' }).click(); await page.keyboard.press('Space');
  return page.evaluate(() => {
    const d = (window as any).__rts, g = d.game;
    g.state.ai.nextThink = g.state.ai.nextRaid = g.state.fogTimer = 1e9;
    g.state.units = []; g.state.nodes = []; g.state.terrain.fill(0); g.state.fog.fill(0);
    for (let y = 37; y <= 44; y++) for (let x = 35; x <= 48; x++) g.state.fog[y * g.state.size + x] = 1;
    const hunter = g.addUnit('villager', 1, 40.5, 40.5);
    const prey = { entity: 'resource', id: g.state.nextId++, kind: 'deer', resource: 'food', x: 44.5, y: 40.5, amount: 100, hp: 5, owner: 0, variant: 0 };
    const gold = { entity: 'resource', id: g.state.nextId++, kind: 'gold', resource: 'gold', x: 42.5, y: 43.5, amount: 100, variant: 0 };
    g.state.nodes.push(prey, gold); g.rebuildGrid(); d.renderer.center(prey); d.renderer.zoom = 1;
    return { hunter: hunter.id, prey: prey.id, gold: gold.id };
  });
}

async function clickEntity(page: Page, id: number, button: 'left' | 'right' = 'left') {
  const point = await page.evaluate(id => {
    const d = (window as any).__rts, e = d.game.get(id), p = d.renderer.worldToScreen(e.x, e.y);
    for (let y = -65; y <= 10; y += 5) for (let x = -15; x <= 15; x += 5) {
      if (d.renderer.hitTest(d.game, p.x + x, p.y + y)?.id === id) return { x: p.x + x, y: p.y + y };
    }
    throw Error('No resource/unit sprite hit');
  }, id);
  const box = await page.locator('#world').boundingBox(); if (!box) throw Error('Missing battlefield');
  await page.mouse.click(box.x + point.x, box.y + point.y, { button });
}

test('explored resources keep live counts, while animals in unexplored ground leave no sprite, minimap dot or selection', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message)); const ids = await begin(page);
  await clickEntity(page, ids.gold); await expect(page.locator('#selected-status')).toContainText('100 gold remaining');
  await page.evaluate(id => (window as any).__rts.game.get(id).amount = 25, ids.gold);
  await expect(page.locator('#selected-status')).toContainText('25 gold remaining');
  await clickEntity(page, ids.prey); await expect(page.locator('#selection-content h2')).toHaveText('Deer');
  await page.evaluate(id => (window as any).__rts.game.get(id).x = 52.5, ids.prey);
  await expect(page.locator('#selection-content h2')).toHaveText('No selection');
  const pixels = await page.evaluate(async id => {
    const d = (window as any).__rts, g = d.game, r = d.renderer, n = g.get(id);
    const opts = { selected: new Set(), hover: null, showHealth: false, placement: null, drag: null, marker: null };
    await r.assets.ready; for (let i = 0; i < 3; i++) { r.draw(g, opts, 0); await r.assets.settle(); }
    const capture = () => { r.draw(g, opts, 0); r.drawMinimap(g); return [r.canvas.toDataURL(), r.minimap.toDataURL()]; };
    const hidden = capture(); g.state.nodes = g.state.nodes.filter((e: any) => e.id !== id); const absent = capture();
    g.state.nodes.push(n); const p = r.worldToScreen(n.x, n.y);
    const hit = r.hitTest(g, p.x, p.y - 10)?.id === id;
    g.state.fog[Math.floor(n.y) * g.state.size + Math.floor(n.x)] = 1; const explored = capture();
    g.state.nodes = g.state.nodes.filter((e: any) => e.id !== id); const exploredAbsent = capture(); g.state.nodes.push(n);
    return { hiddenSame: hidden.every((value, i) => value === absent[i]), hit, sprite: explored[0] !== exploredAbsent[0], dot: explored[1] !== exploredAbsent[1] };
  }, ids.prey);
  expect(pixels).toEqual({ hiddenSame: true, hit: false, sprite: true, dot: true });
  await page.setViewportSize({ width: 390, height: 844 }); await expect(page.locator('#minimap')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true); expect(errors).toEqual([]);
});

test('a real gather click saves its observed destination and stops hunting when prey escapes unexplored', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message)); const ids = await begin(page);
  await clickEntity(page, ids.hunter); await clickEntity(page, ids.prey, 'right');
  expect(await page.evaluate(id => (window as any).__rts.game.get(id).order, ids.hunter)).toEqual({ type: 'gather', target: ids.prey, lastSeen: { x: 44.5, y: 40.5 } });
  await page.evaluate(id => { const n = (window as any).__rts.game.get(id); n.x = n.y = 70.5; }, ids.prey);
  await page.keyboard.press('Control+s'); await page.reload();
  await page.evaluate(() => window.addEventListener('click', () => window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' })), { once: true }));
  await page.getByRole('button', { name: 'Continue saved game' }).click();
  const result = await page.evaluate(ids => {
    const d = (window as any).__rts, g = d.game, v = g.get(ids.hunter), n = g.get(ids.prey);
    const saved = structuredClone(v.order); g.state.fogTimer = 1e9;
    for (let i = 0; i < 80; i++) g.tick(.1); d.renderer.center(v); d.select([v.id]);
    return { saved, order: v.order.type, x: v.x, hp: n.hp, food: v.carrying, explored: g.isExplored(n) };
  }, ids);
  expect(result.saved).toEqual({ type: 'gather', target: ids.prey, lastSeen: { x: 44.5, y: 40.5 } });
  expect(result.order).toBe('idle'); expect(result.x).toBeGreaterThan(43); expect(result.x).toBeLessThanOrEqual(44.5);
  expect(result.hp).toBe(5); expect(result.food).toBe(0); expect(result.explored).toBe(false);
  await expect(page.locator('#selection-content h2')).toHaveText('Villager'); expect(errors).toEqual([]);
});
