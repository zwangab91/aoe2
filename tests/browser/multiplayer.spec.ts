import { test, expect, type Browser, type Page } from '@playwright/test';

async function battle(browser: Browser, mode: 'randomMap' | 'deathMatch' | 'suddenDeath' = 'randomMap', fallback = false, civilization = 'franks', map = 'arabia') {
  const contexts = await Promise.all([browser.newContext(), browser.newContext()]);
  if (fallback) for (const context of contexts) {
    await context.route('**/de-assets/pack.json', route => route.fulfill({ status: 404, body: 'not installed' }));
    await context.route('**/de-ui/**', route => route.fulfill({ status: 404, body: 'not installed' }));
  }
  // LAN HTTP does not provide the secure-context-only randomUUID helper.
  await contexts[1].addInitScript(() => { Object.defineProperty(crypto, 'randomUUID', { value: undefined }); });
  const [host, guest] = await Promise.all(contexts.map(c => c.newPage()));
  const errors: string[] = []; for (const page of [host, guest]) page.on('pageerror', error => errors.push(error.message));
  await Promise.all([host, guest].map(page => page.goto('/?test=1')));
  await Promise.all([host, guest].map(page => page.getByRole('button', { name: /^Multiplayer/ }).click()));
  await host.locator('#room-name').fill('Blue commander'); await host.getByRole('button', { name: 'Create room', exact: true }).click();
  await expect(host.locator('#room-mode')).toBeEnabled();
  const code = (await host.locator('#dialog-title').textContent())!;
  await guest.locator('#room-name').fill('<Red commander>'); await guest.locator('#room-civilization').selectOption(civilization);
  await guest.locator('#room-code').fill(code.toLowerCase()); await guest.getByRole('button', { name: 'Join room', exact: true }).click();
  await expect(host.locator('[data-seat="2"] h3')).toHaveText('<Red commander>');
  await expect(guest.locator('#room-mode')).toBeDisabled();
  await expect(host.getByRole('button', { name: 'Start match', exact: true })).toBeDisabled();
  await host.locator('#room-population').selectOption('75'); await expect(guest.locator('#room-population')).toHaveValue('75');
  if (mode !== 'randomMap') { await host.locator('#room-mode').selectOption(mode); await expect(guest.locator('#room-mode')).toHaveValue(mode); }
  if (map !== 'arabia') { await host.locator('#room-map').selectOption(map); await expect(guest.locator('#room-map')).toHaveValue(map); }
  if (mode === 'suddenDeath') for (const page of [host, guest]) {
    await expect(page.locator('#room-victory option:checked')).toHaveText('Destroy the enemy Town Center');
    await expect(page.locator('#room-map option[value="nomad"]')).toHaveCount(0);
    await expect(page.locator('#room-mode-description')).toContainText('Additional Town Centers cannot be built');
  }
  await host.getByRole('button', { name: 'Mark ready', exact: true }).click();
  await guest.getByRole('button', { name: 'Mark ready', exact: true }).click();
  await expect(host.getByRole('button', { name: 'Start match', exact: true })).toBeEnabled();
  await host.getByRole('button', { name: 'Start match', exact: true }).click();
  await Promise.all([host, guest].map(page => expect(page.locator('#dialog')).not.toBeVisible()));
  return { host, guest, code, errors, close: () => Promise.all(contexts.map(c => c.close())) };
}
async function state(page: Page) { return page.evaluate(() => (window as any).__rts.game.state); }
async function worldClick(page: Page, point: { x: number; y: number }, button: 'left' | 'right' = 'left') {
  const p = await page.evaluate(point => (window as any).__rts.renderer.worldToScreen(point.x, point.y), point);
  const box = await page.locator('#world').boundingBox(); if (!box) throw Error('Battlefield is missing');
  await page.mouse.click(box.x + p.x, box.y + p.y, { button });
}

test('Sudden Death multiplayer keeps its rules through rejoin and ends for both humans when the guest deletes their Town Center', async ({ browser }) => {
  const f = await battle(browser, 'suddenDeath');
  try {
    await f.host.keyboard.press('Space'); await expect(f.guest.locator('#paused-banner')).toBeVisible();
    await f.guest.reload(); await f.guest.getByRole('button', { name: /^Multiplayer/ }).click();
    await f.guest.getByRole('button', { name: `Rejoin room ${f.code}`, exact: true }).click(); await expect(f.guest.locator('#dialog')).not.toBeVisible();
    for (const page of [f.host, f.guest]) {
      await expect(page.locator('.campaign-type')).toHaveText('Multiplayer · Sudden Death');
      await expect(page.locator('#objective-list')).toContainText('Destroy the enemy Town Center');
      expect((await state(page)).options.mode).toBe('suddenDeath'); expect((await state(page)).options.victory).toBe('conquest');
      await page.evaluate(() => { const d = (window as any).__rts; d.select([d.game.units(1).find((u: any) => u.kind === 'villager').id]); });
      await expect(page.getByRole('button', { name: 'Town Center', exact: true })).toBeDisabled();
      await expect(page.getByRole('button', { name: 'Town Center', exact: true })).toHaveAttribute('aria-description', /cannot be built in Sudden Death/);
    }
    await f.host.keyboard.press('Space'); await expect(f.guest.locator('#paused-banner')).not.toBeVisible();
    await f.guest.keyboard.press('h'); await f.guest.getByRole('button', { name: 'Delete building', exact: true }).click();
    await f.guest.getByRole('button', { name: 'Delete selection', exact: true }).click();
    await expect(f.host.locator('#dialog-title')).toHaveText('A kingdom, forged.'); await expect(f.guest.locator('#dialog-title')).toHaveText('A crown, unclaimed.');
    expect((await state(f.guest)).units.filter(u => u.owner === 1).length).toBe(4); expect(f.errors).toEqual([]);
  } finally { await f.close(); }
});

test('a Huns guest builds a Stable without houses and rejoins a paid Elite Tarkan queue before both recruits emerge', async ({ browser }) => {
  test.setTimeout(120000); const f = await battle(browser, 'deathMatch', false, 'huns');
  try {
    const initial = await state(f.guest); expect(initial.players[1].resources.wood).toBe(19900); expect(initial.players[1].techs).toEqual(expect.arrayContaining(['marauders', 'eliteTarkan', 'atheism'])); await expect(f.guest.locator('#population')).toContainText('/ 75');
    for (const [kind, label] of [['barracks', 'Barracks'], ['stable', 'Stable']]) {
      const site = await f.guest.evaluate(kind => {
        const d = (window as any).__rts, g = d.game, town = g.buildings(1).find((b: any) => b.kind === 'townCenter'); d.select(g.units(1).filter((u: any) => u.kind === 'villager').map((u: any) => u.id));
        const errors = new Set();
        for (let r = 4; r < 10; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const p = { x: Math.floor(town.x) + dx + .5, y: Math.floor(town.y) + dy + .5 }, error = g.canPlace(kind, p.x, p.y); if (!error) { d.renderer.center(p); return p; } errors.add(error); } throw Error(`No ${kind} site: ${[...errors].join('; ')}`);
      }, kind);
      await expect(f.guest.getByRole('button', { name: 'House', exact: true })).toBeDisabled(); await f.guest.getByRole('button', { name: label, exact: true }).click(); await worldClick(f.guest, site);
      await expect.poll(async () => (await state(f.guest)).buildings.some((b: any) => b.kind === kind && b.progress === 1), { timeout: 55000 }).toBe(true);
    }
    const stable = await f.guest.evaluate(() => { const d = (window as any).__rts, b = d.game.buildings(1).find((b: any) => b.kind === 'stable'); d.select([b.id]); d.renderer.center(b); return b.id; });
    await f.guest.getByRole('button', { name: 'Train elite tarkan', exact: true }).click(); await f.guest.keyboard.press('e'); await expect.poll(async () => (await state(f.guest)).buildings.find((b: any) => b.id === stable)!.queue.length).toBe(2);
    await f.host.keyboard.press('Space'); await expect(f.guest.locator('#paused-banner')).toBeVisible(); const paid = (await state(f.guest)).players[1].resources; expect(paid).toEqual({ food: 19880, wood: 19550, gold: 9880, stone: 5000 });
    await f.guest.reload(); await f.guest.getByRole('button', { name: /^Multiplayer/ }).click(); await f.guest.getByRole('button', { name: `Rejoin room ${f.code}`, exact: true }).click(); await expect(f.guest.locator('#dialog')).not.toBeVisible();
    expect((await state(f.guest)).players[1].resources).toEqual(paid); expect((await state(f.guest)).buildings.find((b: any) => b.id === stable)!.queue).toHaveLength(2); await f.host.keyboard.press('Space');
    await expect.poll(async () => (await state(f.guest)).units.filter((u: any) => u.kind === 'eliteTarkan').length, { timeout: 25000 }).toBe(2); expect((await state(f.guest)).buildings.some((b: any) => b.owner === 1 && b.kind === 'house')).toBe(false); expect(f.errors).toEqual([]);
  } finally { await f.close(); }
});

for (const fallback of [false, true]) test(`a human guest rings the Town Bell, rejoins with sheltered work bookmarks, and resumes harvesting through the authority${fallback ? ' with fallback artwork' : ''}`, async ({ browser }) => {
  test.setTimeout(90000); const f = await battle(browser, 'randomMap', fallback);
  try {
    const target = await f.guest.evaluate(() => {
      const d = (window as any).__rts, g = d.game, u = g.units(1).find((u: any) => u.kind === 'villager');
      const node = g.state.nodes.filter((n: any) => n.kind === 'berries' && n.amount > 0 && g.isVisible(n)).sort((a: any, b: any) => Math.hypot(a.x-u.x,a.y-u.y)-Math.hypot(b.x-u.x,b.y-u.y)).find((n: any) => g.canReach(u,n,1.15));
      if (!node) throw Error('No reachable visible forage bush'); d.select([u.id]); d.renderer.center(node); return { id: node.id, unit: u.id, x: node.x, y: node.y };
    });
    await f.guest.evaluate(async () => { const d = (window as any).__rts; await new Promise(requestAnimationFrame); await d.renderer.assets.settle(); await new Promise(requestAnimationFrame); });
    const hit = await f.guest.evaluate(id => {
      const d = (window as any).__rts, n = d.game.get(id), p = d.renderer.worldToScreen(n.x, n.y);
      for (let y = -50; y <= 15; y += 3) for (let x = -35; x <= 35; x += 3) if (d.renderer.hitTest(d.game, p.x + x, p.y + y)?.id === id) return { x: p.x + x, y: p.y + y };
      throw Error('No visible forage-bush hit area');
    }, target.id);
    const box = await f.guest.locator('#world').boundingBox(); if (!box) throw Error('Missing battlefield');
    await f.guest.mouse.click(box.x + hit.x, box.y + hit.y, { button: 'right' });
    await expect.poll(async () => (await state(f.guest)).units.find((u: any) => u.id === target.unit).order.type).toBe('gather');
    await f.guest.keyboard.press('h'); const town = (await state(f.guest)).buildings.find((b: any) => b.owner === 1 && b.kind === 'townCenter');
    await f.guest.getByRole('button', { name: 'Ring Town Bell', exact: true }).click();
    await expect.poll(async () => (await state(f.guest)).buildings.find((b: any) => b.id === town.id).garrison.length, { timeout: 20000 }).toBe(3);
    await expect(f.guest.getByRole('button', { name: 'Return villagers to work', exact: true })).toBeVisible();
    await f.host.keyboard.press('Space'); await expect(f.guest.locator('#paused-banner')).toBeVisible(); const before = await state(f.guest);
    const bookmark = before.units.find((u: any) => u.id === target.unit).shelter; expect(bookmark.order.type).toBe('gather'); expect(bookmark.order.target).toBe(target.id);
    expect((await state(f.host)).players[2].resources.wood).toBe(0);
    await f.guest.reload(); await f.guest.getByRole('button', { name: /^Multiplayer/ }).click(); await f.guest.getByRole('button', { name: `Rejoin room ${f.code}`, exact: true }).click();
    await expect(f.guest.locator('#dialog')).not.toBeVisible(); const after = await state(f.guest);
    expect(after.units.find((u: any) => u.id === target.unit).shelter).toEqual(bookmark); expect(after.players[1].resources).toEqual(before.players[1].resources);
    await f.host.keyboard.press('Space'); await expect(f.guest.locator('#paused-banner')).not.toBeVisible(); await f.guest.keyboard.press('h');
    await f.guest.getByRole('button', { name: 'Return villagers to work', exact: true }).click();
    await expect.poll(async () => (await state(f.guest)).buildings.find((b: any) => b.id === town.id).garrison.length).toBe(0);
    await expect.poll(async () => (await state(f.guest)).units.find((u: any) => u.id === target.unit).order.type).toBe('gather');
    expect((await state(f.guest)).units.find((u: any) => u.id === target.unit).shelter).toBeUndefined();
    await expect.poll(async () => (await state(f.guest)).players[1].resources.food, { timeout: 45000 }).toBeGreaterThan(before.players[1].resources.food);
    expect(f.errors).toEqual([]);
  } finally { await f.close(); }
});

test('two browsers share human production and construction while keeping resources, fog and saves separate', async ({ browser }) => {
  test.setTimeout(80000); const f = await battle(browser);
  try {
    const a = await state(f.host), b = await state(f.guest);
    expect(a.options.populationLimit).toBe(75); expect(b.players[1].civilization).toBe('franks');
    expect(a.units.filter((u: any) => u.owner === 2)).toEqual([]); expect(b.buildings.filter((u: any) => u.owner === 2)).toEqual([]);
    expect(a.players[2].resources.food).toBe(0); expect(b.players[2].resources.food).toBe(0);
    expect(a.units[0].id).not.toBe(b.units[0].id);
    await f.guest.evaluate(() => localStorage.setItem('crown-and-conquest:save:v1', 'preserved-offline-save'));
    const food = b.players[1].resources.food;
    await f.guest.getByRole('button', { name: 'Train villager', exact: true }).click();
    await expect.poll(async () => (await state(f.guest)).players[1].resources.food).toBe(food - 50);
    const town = b.buildings.find((u: any) => u.kind === 'townCenter' && u.owner === 1);
    await expect.poll(async () => (await state(f.guest)).buildings.find((u: any) => u.id === town.id).queue.length).toBe(1);
    // Actual construction input is sent to the authority; no test code advances the match.
    const house = await f.host.evaluate(() => {
      const d = (window as any).__rts, g = d.game, v = g.units(1).find((u: any) => u.kind === 'villager'), town = g.buildings(1).find((b: any) => b.kind === 'townCenter');
      d.select([v.id]);
      for (let dy = 4; dy < 8; dy++) for (let dx = -4; dx < 5; dx++) { const p = { x: Math.floor(town.x) + dx, y: Math.floor(town.y) + dy }; if (!g.canPlace('house', p.x, p.y)) { d.renderer.center(p); return p; } }
      throw Error('No explored house site');
    });
    await f.host.getByRole('button', { name: 'House', exact: true }).click(); await worldClick(f.host, house);
    await expect.poll(async () => (await state(f.host)).buildings.some((b: any) => b.kind === 'house' && b.owner === 1)).toBe(true);
    await f.host.getByRole('button', { name: 'Open game menu', exact: true }).click();
    await expect(f.host.locator('#dialog-content')).toContainText('shared match continues');
    const time = (await state(f.host)).time;
    await expect.poll(async () => (await state(f.host)).time).toBeGreaterThan(time + .5);
    await expect.poll(async () => (await state(f.guest)).units.filter((u: any) => u.owner === 1 && u.kind === 'villager').length, { timeout: 25000 }).toBe(4);
    await expect.poll(async () => (await state(f.host)).buildings.some((b: any) => b.kind === 'house' && b.progress === 1), { timeout: 25000 }).toBe(true);
    expect(await f.guest.evaluate(() => localStorage.getItem('crown-and-conquest:save:v1'))).toBe('preserved-offline-save');
    const finalA = await state(f.host), finalB = await state(f.guest); expect(Math.abs(finalA.time - finalB.time)).toBeLessThan(.5);
    await f.host.getByRole('button', { name: 'Return to the battlefield', exact: true }).click();
    await f.guest.keyboard.press('Control+s'); await expect(f.guest.locator('#toast')).toContainText('shared match stays on the server');
    expect(f.errors).toEqual([]);
  } finally { await f.close(); }
});

test('both players pause, a reload rejoins the same paid queue, and resigning delivers opposite results', async ({ browser }) => {
  test.setTimeout(60000); const f = await battle(browser);
  try {
    await f.guest.getByRole('button', { name: 'Train villager', exact: true }).click();
    await expect.poll(async () => (await state(f.guest)).buildings.find((b: any) => b.kind === 'townCenter').queue.length).toBe(1);
    await f.guest.keyboard.press('Space');
    await expect(f.host.locator('#paused-banner')).toContainText('GAME PAUSED'); await expect(f.guest.locator('#paused-banner')).toBeVisible();
    const before = await state(f.guest), hostTime = (await state(f.host)).time;
    await f.host.getByRole('button', { name: 'Tech tree', exact: true }).click();
    expect((await state(f.host)).time).toBe(hostTime); await f.host.keyboard.press('Escape');
    await f.guest.reload(); await expect(f.host.locator('#paused-banner')).toContainText('WAITING FOR PLAYER');
    await f.guest.getByRole('button', { name: /^Multiplayer/ }).click();
    await f.guest.getByRole('button', { name: `Rejoin room ${f.code}`, exact: true }).click();
    await expect(f.guest.locator('#dialog')).not.toBeVisible();
    const after = await state(f.guest);
    expect(after.time).toBe(before.time); expect(after.players[1].resources).toEqual(before.players[1].resources);
    expect(after.buildings.find((b: any) => b.kind === 'townCenter').queue).toEqual(before.buildings.find((b: any) => b.kind === 'townCenter').queue);
    expect(after.units.map((u: any) => u.id)).toEqual(before.units.map((u: any) => u.id));
    await f.host.keyboard.press('Space'); await expect(f.guest.locator('#paused-banner')).not.toBeVisible();
    await expect.poll(async () => (await state(f.guest)).time).toBeGreaterThan(before.time);
    await f.guest.getByRole('button', { name: 'Open game menu', exact: true }).click(); await f.guest.getByRole('button', { name: 'Resign', exact: true }).click();
    await f.guest.getByRole('button', { name: 'Resign', exact: true }).click();
    await expect(f.host.locator('#dialog-title')).toHaveText('A kingdom, forged.'); await expect(f.guest.locator('#dialog-title')).toHaveText('A crown, unclaimed.');
    expect((await state(f.host)).status).toBe('victory'); expect((await state(f.guest)).status).toBe('defeat');
    await f.guest.getByRole('button', { name: /^Return to main menu/ }).click();
    await expect(f.guest.getByRole('button', { name: /^Multiplayer/ })).toBeVisible(); expect(f.errors).toEqual([]);
  } finally { await f.close(); }
});

test('portrait lobbies keep both seats and controls usable and leaving a live match concedes', async ({ browser }) => {
  test.setTimeout(45000); const f = await battle(browser, 'deathMatch');
  try {
    await f.guest.setViewportSize({ width: 390, height: 844 });
    await expect(f.guest.locator('#minimap')).toBeVisible();
    await expect(f.guest.locator('#resource-food')).toHaveText('20K');
    await expect(f.guest.locator('#resource-food')).toHaveAttribute('aria-label', 'Food: 20,000');
    for (const selector of ['#minimap', '.menu-button', '#battlefield']) expect(await f.guest.locator(selector).evaluate(e => e.getBoundingClientRect().right)).toBeLessThanOrEqual(390);
    expect(await f.guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await f.guest.getByRole('button', { name: 'Open game menu', exact: true }).click(); await f.guest.getByRole('button', { name: 'Leave room', exact: true }).click();
    await expect(f.guest.locator('#dialog-title')).toHaveText('Leave this multiplayer match?');
    await f.guest.getByRole('button', { name: 'Leave and concede', exact: true }).click();
    await expect(f.host.locator('#dialog-title')).toHaveText('A kingdom, forged.');
    await f.guest.getByRole('button', { name: /^Multiplayer/ }).click(); await f.guest.getByRole('button', { name: 'Create room', exact: true }).click();
    await expect(f.guest.locator('#room-own-civ')).toBeVisible(); await expect(f.guest.getByRole('button', { name: 'Mark ready', exact: true })).toBeEnabled();
    expect(await f.guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await f.guest.getByRole('button', { name: 'Leave room', exact: true }).click();
    await expect(f.guest.getByRole('button', { name: /^Single Player/ })).toBeVisible(); expect(f.errors).toEqual([]);
  } finally { await f.close(); }
});

test('a human guest builds a Castle, sees a changing private Spies quote and reconnects with shared enemy sight',async({browser})=>{
 test.setTimeout(150000);const f=await battle(browser,'deathMatch');
 try{
  expect((await state(f.guest)).players[1].techs).not.toContain('spies');
  const site=await f.guest.evaluate(()=>{const d=(window as any).__rts,g=d.game,town=g.buildings(1).find((b:any)=>b.kind==='townCenter');d.select(g.units(1).filter((u:any)=>u.kind==='villager').map((u:any)=>u.id));
   for(let radius=4;radius<10;radius++)for(let dy=-radius;dy<=radius;dy++)for(let dx=-radius;dx<=radius;dx++){if(Math.max(Math.abs(dx),Math.abs(dy))!==radius)continue;const p={x:Math.floor(town.x)+dx,y:Math.floor(town.y)+dy};if(!g.canPlace('castle',p.x,p.y)){d.renderer.center(p);return p;}}throw Error('No explored Castle site');});
  await f.guest.getByRole('button',{name:'Castle',exact:true}).click();await worldClick(f.guest,site);await expect.poll(async()=>(await state(f.guest)).buildings.some((b:any)=>b.kind==='castle'&&b.progress===1),{timeout:100000}).toBe(true);
  await f.guest.evaluate(()=>{const d=(window as any).__rts,b=d.game.buildings(1).find((b:any)=>b.kind==='castle');d.select([b.id]);d.renderer.center(b);});await f.guest.getByRole('button',{name:'Research',exact:true}).click();const spies=f.guest.getByRole('button',{name:'Spies',exact:true});await expect(spies.locator('.command-cost')).toContainText('600');expect((await state(f.guest)).units.some((u:any)=>u.owner===2)).toBe(false);
  await f.host.evaluate(()=>{const d=(window as any).__rts;d.select([d.game.units(1).find((u:any)=>u.kind==='villager').id]);});await f.host.keyboard.press('Delete');await f.host.locator('#dialog').getByRole('button',{name:'Delete selection',exact:true}).click();await expect(spies.locator('.command-cost')).toContainText('400');await spies.hover();await expect(f.guest.locator('#command-tooltip')).toContainText('400');
  const gold=(await state(f.guest)).players[1].resources.gold;await spies.click();await expect.poll(async()=>(await state(f.guest)).players[1].techs.includes('spies')).toBe(true);const seen=await state(f.guest);expect(seen.players[1].resources.gold).toBe(gold-400);expect(seen.units.some((u:any)=>u.owner===2)).toBe(true);expect(seen.buildings.some((b:any)=>b.owner===2&&b.kind==='townCenter')).toBe(true);expect(seen.players[2].resources).toEqual({food:0,wood:0,gold:0,stone:0});expect(seen.players[2].research).toEqual([]);
  await f.host.keyboard.press('Space');await expect(f.guest.locator('#paused-banner')).toBeVisible();await f.guest.reload();await f.guest.getByRole('button',{name:/^Multiplayer/}).click();await f.guest.getByRole('button',{name:`Rejoin room ${f.code}`,exact:true}).click();await expect(f.guest.locator('#dialog')).not.toBeVisible();const restored=await state(f.guest);expect(restored.players[1].resources.gold).toBe(gold-400);expect(restored.players[1].techs).toContain('spies');expect(restored.units.some((u:any)=>u.owner===2)).toBe(true);expect(f.errors).toEqual([]);
 }finally{await f.close();}
});

test('a human guest constructs a Market and sends full tribute to the named host without revealing either rival economy',async({browser})=>{
  test.setTimeout(110000);const f=await battle(browser,'deathMatch');
  try{
    // The ordinary Market prerequisite still applies in Death Match: first build a Mill.
    for(const [kind,label] of [['mill','Mill'],['market','Market']] as const){
      const site=await f.guest.evaluate(kind=>{
        const d=(window as any).__rts,g=d.game,town=g.buildings(1).find((b:any)=>b.kind==='townCenter');d.select(g.units(1).filter((u:any)=>u.kind==='villager').map((u:any)=>u.id));
        const errors=new Set<string>();
        for(let radius=4;radius<9;radius++)for(let dy=-radius;dy<=radius;dy++)for(let dx=-radius;dx<=radius;dx++){
          if(Math.max(Math.abs(dx),Math.abs(dy))!==radius)continue;
          const p={x:Math.floor(town.x)+dx,y:Math.floor(town.y)+dy},error=g.canPlace(kind,p.x,p.y);
          if(!error){d.renderer.center(p);return p;}errors.add(error);
        }
        throw Error(`No explored ${kind} site: ${[...errors].join('; ')}`);
      },kind);
      await f.guest.getByRole('button',{name:label,exact:true}).click();await worldClick(f.guest,site);
      await expect.poll(async()=>(await state(f.guest)).buildings.some((b:any)=>b.kind===kind&&b.progress===1),{timeout:45000}).toBe(true);
    }
    await f.guest.evaluate(()=>{const d=(window as any).__rts,b=d.game.buildings(1).find((b:any)=>b.kind==='market');d.select([b.id]);d.renderer.center(b);});
    const beforeGuest=await state(f.guest),beforeHost=await state(f.host);expect(beforeGuest.players[1].techs).toContain('banking');
    await f.guest.getByRole('button',{name:'Tribute',exact:true}).click();await expect(f.guest.locator('.tribute-summary')).toContainText('Blue commander');await expect(f.guest.locator('.tribute-summary')).toContainText('0%');await f.guest.getByLabel('Tribute amount').selectOption('500');await f.guest.getByRole('button',{name:'Send 500 food',exact:true}).click();
    await expect.poll(async()=>(await state(f.guest)).players[1].resources.food).toBe(beforeGuest.players[1].resources.food-500);await expect.poll(async()=>(await state(f.host)).players[1].resources.food).toBe(beforeHost.players[1].resources.food+500);
    for(const page of [f.host,f.guest])expect((await state(page)).players[2].resources).toEqual({food:0,wood:0,gold:0,stone:0});
    await f.host.keyboard.press('Space');await expect(f.guest.locator('#paused-banner')).toBeVisible();await f.guest.reload();await f.guest.getByRole('button',{name:/^Multiplayer/}).click();await f.guest.getByRole('button',{name:`Rejoin room ${f.code}`,exact:true}).click();await expect(f.guest.locator('#dialog')).not.toBeVisible();
    expect((await state(f.guest)).players[1].resources.food).toBe(beforeGuest.players[1].resources.food-500);expect((await state(f.host)).players[1].resources.food).toBe(beforeHost.players[1].resources.food+500);expect(f.errors).toEqual([]);
  }finally{await f.close();}
});

test('static-only hosting explains unavailable multiplayer without trapping the player', async ({ page }) => {
  await page.route('**/api/rooms', route => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Static site</title>' }));
  await page.goto('/'); await page.getByRole('button', { name: /^Multiplayer/ }).click();
  await page.getByRole('button', { name: 'Create room', exact: true }).click();
  await expect(page.locator('#toast')).toContainText('does not have a multiplayer server');
  await page.getByRole('button', { name: 'Main menu', exact: false }).click();
  await expect(page.getByRole('button', { name: /^Single Player/ })).toBeVisible();
});

test('a guest rejoins with two paid villagers, releases one portrait and keeps the other inside until ordered out',async({browser})=>{
 test.setTimeout(85000);const f=await battle(browser);
 try{const start=await state(f.guest),town=start.buildings.find((b:any)=>b.owner===1&&b.kind==='townCenter');await f.guest.getByRole('button',{name:'Train inside',exact:true}).click();await expect(f.guest.getByRole('button',{name:'Train outside',exact:true})).toBeVisible();await f.guest.getByRole('button',{name:'Train villager',exact:true}).click();await f.guest.getByRole('button',{name:'Train villager',exact:true}).click();
 // The standard start houses only five units. Build real housing for the second recruit.
 const house=await f.guest.evaluate(()=>{const d=(window as any).__rts,g=d.game,town=g.buildings(1).find((b:any)=>b.kind==='townCenter');d.select([g.units(1).find((u:any)=>u.kind==='villager').id]);for(let radius=4;radius<9;radius++)for(let dy=-radius;dy<=radius;dy++)for(let dx=-radius;dx<=radius;dx++){const p={x:Math.floor(town.x)+dx,y:Math.floor(town.y)+dy};if(!g.canPlace('house',p.x,p.y)){d.renderer.center(p);return p;}}throw Error('No explored house site');});
 await f.guest.getByRole('button',{name:'House',exact:true}).click();await worldClick(f.guest,house);await expect.poll(async()=>(await state(f.guest)).buildings.some((b:any)=>b.kind==='house'&&b.owner===1)).toBe(true);await expect.poll(async()=>(await state(f.guest)).buildings.find((b:any)=>b.id===town.id).garrison.length,{timeout:45000}).toBe(2);
 await f.guest.keyboard.press('Space');await expect(f.host.locator('#paused-banner')).toBeVisible();const before=await state(f.guest),ids=before.buildings.find((b:any)=>b.id===town.id).garrison;expect(before.players[1].resources.food).toBe(start.players[1].resources.food-100);for(const id of ids){expect(before.units.find((u:any)=>u.id===id).garrisonedIn).toBe(town.id);expect((await state(f.host)).units.some((u:any)=>u.id===id)).toBe(false);}
 await f.guest.reload();await f.guest.getByRole('button',{name:/^Multiplayer/}).click();await f.guest.getByRole('button',{name:`Rejoin room ${f.code}`,exact:true}).click();await expect(f.guest.locator('#dialog')).not.toBeVisible();await f.guest.evaluate(id=>(window as any).__rts.select([id]),town.id);await expect(f.guest.getByRole('button',{name:'Ungarrison (2)',exact:true})).toBeVisible();await expect(f.guest.locator('.garrison-unit')).toHaveCount(2);await expect(f.guest.getByRole('button',{name:'Train outside',exact:true})).toBeVisible();expect((await state(f.guest)).players[1].resources).toEqual(before.players[1].resources);
 await f.host.keyboard.press('Space');await expect(f.guest.locator('#paused-banner')).not.toBeVisible();await f.guest.locator(`#garrison-units [data-unit-id="${ids[1]}"]`).click();await expect.poll(async()=>(await state(f.guest)).units.find((u:any)=>u.id===ids[1]).garrisonedIn).toBeNull();await expect(f.guest.locator('.garrison-unit')).toHaveCount(1);expect((await state(f.guest)).buildings.find((b:any)=>b.id===town.id).garrison).toEqual([ids[0]]);
 await f.guest.getByRole('button',{name:'Ungarrison (1)',exact:true}).click();await expect.poll(async()=>(await state(f.guest)).units.find((u:any)=>u.id===ids[0]).garrisonedIn).toBeNull();expect((await state(f.guest)).units.filter((u:any)=>u.owner===1&&u.kind==='villager').length).toBe(5);expect((await state(f.guest)).players[1].resources.food).toBe(before.players[1].resources.food);expect(f.errors).toEqual([]);
 }finally{await f.close();}
});


test('a Nomad guest settles a generated coast, reconnects during paid construction and recruits while the host retains a private scattered start', async ({ browser }) => {
  test.setTimeout(150000); const f = await battle(browser, 'randomMap', false, 'huns', 'nomad');
  try {
    const initial = await state(f.guest); expect(initial.buildings).toHaveLength(0); expect(initial.units).toHaveLength(3); expect(initial.players[1].resources.wood).toBe(375);
    const rally = await f.guest.evaluate(() => { const d = (window as any).__rts, units = d.game.units(1), point = { x: units.reduce((sum: number, u: any) => sum + u.x, 0) / units.length, y: units.reduce((sum: number, u: any) => sum + u.y, 0) / units.length }; d.select(units.map((u: any) => u.id)); d.renderer.center(point); return point; });
    await worldClick(f.guest, rally, 'right'); await expect.poll(async () => (await state(f.guest)).units.every((u: any) => u.order.type === 'idle'), { timeout: 25000 }).toBe(true);
    const site = await f.guest.evaluate(() => { const d = (window as any).__rts, g = d.game, worker = g.units(1)[0]; d.select(g.units(1).map((u: any) => u.id)); for (let r = 3; r < 14; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const p = { x: Math.floor(worker.x) + dx, y: Math.floor(worker.y) + dy }; if (!g.canPlace('townCenter', p.x, p.y)) { d.renderer.center(p); return p; } } throw Error('No explored Nomad foundation site'); });
    await f.guest.getByRole('button', { name: 'Town Center', exact: true }).click(); await worldClick(f.guest, site);
    await expect.poll(async () => (await state(f.guest)).buildings.find((b: any) => b.owner === 1 && b.kind === 'townCenter')?.progress ?? 0, { timeout: 30000 }).toBeGreaterThan(.15);
    await f.host.keyboard.press('Space'); await expect(f.guest.locator('#paused-banner')).toBeVisible(); const before = await state(f.guest), town = before.buildings.find((b: any) => b.owner === 1 && b.kind === 'townCenter'); expect(town.progress).toBeLessThan(1); expect(before.players[1].resources).toEqual({ food: 200, wood: 100, gold: 100, stone: 200 });
    await f.guest.reload(); await f.guest.getByRole('button', { name: /^Multiplayer/ }).click(); await f.guest.getByRole('button', { name: `Rejoin room ${f.code}`, exact: true }).click(); await expect(f.guest.locator('#dialog')).not.toBeVisible(); expect((await state(f.guest)).buildings.find((b: any) => b.id === town.id).progress).toBe(town.progress);
    await f.host.keyboard.press('Space'); await expect.poll(async () => (await state(f.guest)).buildings.find((b: any) => b.id === town.id).progress, { timeout: 90000 }).toBe(1);
    expect((await state(f.guest)).units.filter((u: any) => u.kind === 'horse' && u.owner === 1)).toHaveLength(1); expect((await state(f.guest)).players[1].nomadOpening).toEqual({ settled: true, horsePending: null });
    await f.guest.keyboard.press('h'); await f.guest.getByRole('button', { name: 'Train villager', exact: true }).click(); await expect.poll(async () => (await state(f.guest)).units.filter((u: any) => u.owner === 1 && u.kind === 'villager').length, { timeout: 25000 }).toBe(4);
    const host = await state(f.host), guest = await state(f.guest); expect(host.players[1].resources.wood).toBe(475); expect(host.players[2].resources.wood).toBe(0); expect(guest.players[1].resources).toEqual({ food: 150, wood: 100, gold: 100, stone: 200 }); expect(host.players[2].nomadOpening).toBeUndefined(); expect(guest.units.filter((u: any) => u.kind === 'horse' && u.owner === 1)).toHaveLength(1); expect(f.errors).toEqual([]);
  } finally { await f.close(); }
});

test('a Viking guest builds a Barracks and rejoins paid regional Guards with the infantry HP bonus and free economy upgrades',async({browser})=>{
 test.setTimeout(100000);const f=await battle(browser,'deathMatch',false,'vikings');
 try{
  const initial=await state(f.guest);expect(initial.players[1].techs).toEqual(expect.arrayContaining(['wheelbarrow','handCart','eliteVarangianGuard','chieftains']));
  for(const [kind,label] of [['house','House'],['barracks','Barracks']]){
  const site=await f.guest.evaluate(kind=>{const d=(window as any).__rts,g=d.game,town=g.buildings(1).find((b:any)=>b.kind==='townCenter');d.select(g.units(1).filter((u:any)=>u.kind==='villager').map((u:any)=>u.id));for(let r=4;r<11;r++)for(let y=-r;y<=r;y++)for(let x=-r;x<=r;x++){const p={x:Math.floor(town.x)+x+.5,y:Math.floor(town.y)+y+.5};if(!g.canPlace(kind,p.x,p.y)){d.renderer.center(p);return p;}}throw Error('No '+kind+' site');},kind);
  await f.guest.getByRole('button',{name:label,exact:true}).click();await worldClick(f.guest,site);await expect.poll(async()=>(await state(f.guest)).buildings.some((b:any)=>b.owner===1&&b.kind===kind&&b.progress===1),{timeout:40000}).toBe(true);
  }
  const id=await f.guest.evaluate(()=>{const d=(window as any).__rts,b=d.game.buildings(1).find((b:any)=>b.kind==='barracks');d.select([b.id]);d.renderer.center(b);return b.id;});await f.guest.getByRole('button',{name:'Train elite varangian guard',exact:true}).click();await f.guest.getByRole('button',{name:'Train elite varangian guard',exact:true}).click();await expect.poll(async()=>(await state(f.guest)).buildings.find((b:any)=>b.id===id).queue.length).toBe(2);await f.host.keyboard.press('Space');await expect(f.guest.locator('#paused-banner')).toBeVisible();const before=(await state(f.guest)).buildings.find((b:any)=>b.id===id).queue;
  await f.guest.reload();await f.guest.getByRole('button',{name:/^Multiplayer/}).click();await f.guest.getByRole('button',{name:`Rejoin room ${f.code}`,exact:true}).click();await expect(f.guest.locator('#dialog')).not.toBeVisible();expect((await state(f.guest)).buildings.find((b:any)=>b.id===id).queue).toEqual(before);await f.host.keyboard.press('Space');
  await expect.poll(async()=>(await state(f.guest)).units.filter((u:any)=>u.owner===1&&u.kind==='eliteVarangianGuard').length,{timeout:40000}).toBe(2);const guest=await state(f.guest),host=await state(f.host);expect(guest.units.filter((u:any)=>u.owner===1&&u.kind==='eliteVarangianGuard').every((u:any)=>u.hp===96&&u.maxHp===96)).toBe(true);expect(guest.players[1].resources).toEqual({food:19870,wood:19800,gold:9910,stone:5000});expect(host.players[1].resources.wood).toBe(20000);expect(host.players[2].resources.wood).toBe(0);expect(f.errors).toEqual([]);
 }finally{await f.close();}
});

test('a Mongol guest retains lost housing and rejoins paid Elite Lancers with the Imperial HP bonus',async({browser})=>{
 test.setTimeout(150000);const f=await battle(browser,'deathMatch',false,'mongols');
 try{
  expect((await state(f.guest)).players[1].techs).toEqual(expect.arrayContaining(['nomads','drill','eliteSteppeLancer','bloodlines']));
  for(const [kind,label] of [['house','House'],['barracks','Barracks'],['stable','Stable']]){
   const site=await f.guest.evaluate(kind=>{const d=(window as any).__rts,g=d.game,town=g.buildings(1).find((b:any)=>b.kind==='townCenter');d.select(g.units(1).filter((u:any)=>u.kind==='villager').map((u:any)=>u.id));for(let r=4;r<11;r++)for(let y=-r;y<=r;y++)for(let x=-r;x<=r;x++){const p={x:Math.floor(town.x)+x+.5,y:Math.floor(town.y)+y+.5};if(!g.canPlace(kind,p.x,p.y)){d.renderer.center(p);return p;}}throw Error('No '+kind+' site');},kind);
   await f.guest.getByRole('button',{name:label,exact:true}).click();await worldClick(f.guest,site);await expect.poll(async()=>(await state(f.guest)).buildings.some((b:any)=>b.owner===1&&b.kind===kind&&b.progress===1),{timeout:45000}).toBe(true);
  }
  const house=await f.guest.evaluate(()=>{const d=(window as any).__rts,b=d.game.buildings(1).find((b:any)=>b.kind==='house');d.select([b.id]);return b.id;});await f.guest.keyboard.press('Delete');await f.guest.getByRole('button',{name:'Delete selection',exact:true}).click();await expect.poll(async()=>(await state(f.guest)).buildings.some((b:any)=>b.id===house)).toBe(false);await expect(f.guest.locator('#population')).toContainText('/ 10');expect((await state(f.guest)).players[1].nomadsHousing).toBe(5);
  const stable=await f.guest.evaluate(()=>{const d=(window as any).__rts,b=d.game.buildings(1).find((b:any)=>b.kind==='stable');d.select([b.id]);d.renderer.center(b);return b.id;});await f.guest.getByRole('button',{name:'Train elite steppe lancer',exact:true}).click();await f.guest.getByRole('button',{name:'Train elite steppe lancer',exact:true}).click();await expect.poll(async()=>(await state(f.guest)).buildings.find((b:any)=>b.id===stable).queue.length).toBe(2);await f.host.keyboard.press('Space');await expect(f.guest.locator('#paused-banner')).toBeVisible();const before=(await state(f.guest)).buildings.find((b:any)=>b.id===stable).queue;
  await f.guest.reload();await f.guest.getByRole('button',{name:/^Multiplayer/}).click();await f.guest.getByRole('button',{name:`Rejoin room ${f.code}`,exact:true}).click();await expect(f.guest.locator('#dialog')).not.toBeVisible();expect((await state(f.guest)).buildings.find((b:any)=>b.id===stable).queue).toEqual(before);expect((await state(f.guest)).players[1].nomadsHousing).toBe(5);await f.host.keyboard.press('Space');
  await expect.poll(async()=>(await state(f.guest)).units.filter((u:any)=>u.owner===1&&u.kind==='eliteSteppeLancer').length,{timeout:40000}).toBe(2);const guest=await state(f.guest),host=await state(f.host);expect(guest.units.filter((u:any)=>u.owner===1&&u.kind==='eliteSteppeLancer').every((u:any)=>u.hp===124&&u.maxHp===124)).toBe(true);expect(guest.players[1].resources).toEqual({food:19860,wood:19625,gold:9920,stone:5000});expect(host.players[2].nomadsHousing).toBeUndefined();expect(host.players[2].resources.wood).toBe(0);expect(f.errors).toEqual([]);
 }finally{await f.close();}
});
