import { test, expect, type Page } from '@playwright/test';

async function begin(page: Page) {
  await page.goto('/?test=1');
  await page.getByRole('button', { name: 'Begin your reign' }).click();
  await expect(page.locator('#dialog')).not.toBeVisible();
}
async function screenPoint(page: Page, point: { x: number; y: number }, z = 0) {
  return page.evaluate(({ point, z }) => {
    const debug = (window as any).__rts, rect = document.querySelector('canvas')!.getBoundingClientRect();
    const p = debug.renderer.worldToScreen(point.x, point.y, z);
    return { x: p.x + rect.left, y: p.y + rect.top };
  }, { point, z });
}

test('starts with a rendered battlefield, trains units, and pauses without runtime errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await begin(page);
  await expect(page.locator('#selection-content h2')).toHaveText('Town Center');
  await page.getByRole('button', { name: 'Train villager', exact: true }).click();
  await expect(page.locator('.queue-item')).toHaveCount(1);
  await expect(page.locator('#resource-food')).toHaveText('150');
  await page.evaluate(() => { const game = (window as any).__rts.game; for (let i = 0; i < 520; i++) game.tick(.05); });
  await expect(page.locator('#population')).toHaveText('5 / 5');
  await expect(page.locator('.queue-item')).toHaveCount(0);
  await page.keyboard.press('Space');
  await expect(page.locator('#paused-banner')).toBeVisible();
  const pausedAt = await page.evaluate(() => (window as any).__rts.game.state.time);
  await page.waitForTimeout(250);
  expect(await page.evaluate(() => (window as any).__rts.game.state.time)).toBe(pausedAt);
  await page.keyboard.press('Space');
  await expect(page.locator('#paused-banner')).not.toBeVisible();
  expect(errors).toEqual([]);
});

test('selects a villager on the map and gives a working resource order with right-click', async ({ page }) => {
  await begin(page);
  const data = await page.evaluate(() => {
    const game = (window as any).__rts.game;
    const unit = game.units(1).find((u: any) => u.kind === 'villager');
    const resource = game.state.nodes.find((n: any) => n.kind === 'sheep' && n.x < 22 && n.y < 52);
    return { unit: { x: unit.x, y: unit.y, id: unit.id }, resource: { x: resource.x, y: resource.y, id: resource.id } };
  });
  const workerPoint = await screenPoint(page, data.unit, 18);
  await page.mouse.click(workerPoint.x, workerPoint.y);
  await expect(page.locator('#selection-content h2')).toHaveText('Villager');
  const berryPoint = await screenPoint(page, data.resource, 8);
  await page.mouse.click(berryPoint.x, berryPoint.y, { button: 'right' });
  await expect.poll(() => page.evaluate(id => (window as any).__rts.game.get(id).order.type, data.unit.id)).toBe('gather');
  await page.evaluate(() => { const game = (window as any).__rts.game; for (let i = 0; i < 1800; i++) game.tick(.05); });
  expect(await page.evaluate(() => (window as any).__rts.game.state.players[1].gathered.food)).toBeGreaterThanOrEqual(20);
});

test('constructs a house from the villager palette and unlocks age-dependent buildings', async ({ page }) => {
  await begin(page);
  await page.getByRole('button', { name: /idle villagers/ }).click();
  await expect(page.locator('#selection-content h2')).toHaveText('Villager');
  await expect(page.getByRole('button', { name: 'Stable', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'House', exact: true }).click();
  await expect(page.locator('#placement-hint')).toContainText('Place house');
  const point = await screenPoint(page, { x: 27, y: 53 });
  await page.mouse.click(point.x, point.y);
  await expect(page.locator('#placement-hint')).not.toBeVisible();
  expect(await page.evaluate(() => (window as any).__rts.game.buildings(1).filter((b: any) => b.kind === 'house').length)).toBe(1);
  await page.evaluate(() => { const game = (window as any).__rts.game; for (let i = 0; i < 900; i++) game.tick(.05); });
  await expect(page.locator('#population')).toContainText('/ 10');
  await page.keyboard.press('h');
  await page.evaluate(() => { const game = (window as any).__rts.game; game.state.players[1].resources = {food:1000,wood:1000,gold:1000,stone:1000}; game.addBuilding('mill',1,15,40); game.addBuilding('lumberCamp',1,18,40); game.addBuilding('barracks',1,21.5,40.5); });
  await page.getByRole('button', { name: 'Feudal Age', exact: true }).click();
  await page.evaluate(() => { const game = (window as any).__rts.game; for (let i = 0; i < 2620; i++) game.tick(.05); });
  await expect(page.locator('#age-name')).toHaveText('Feudal Age');
  await page.getByRole('button', { name: /idle villagers/ }).click();
  await expect(page.getByRole('button', { name: 'Stable', exact: true })).toBeEnabled();
});

test('camera controls, control groups, save, reload, and help remain functional', async ({ page }) => {
  await begin(page);
  const original = await page.evaluate(() => ({ ...(window as any).__rts.renderer.camera }));
  await page.keyboard.down('ArrowRight'); await page.waitForTimeout(180); await page.keyboard.up('ArrowRight');
  const moved = await page.evaluate(() => (window as any).__rts.renderer.camera.x);
  expect(moved).toBeGreaterThan(original.x);
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  await expect(page.locator('#zoom-label')).toHaveText('115%');
  const mini = await page.locator('#minimap').boundingBox();
  await page.mouse.click(mini!.x + mini!.width * .65, mini!.y + mini!.height * .5);
  expect(await page.evaluate(() => (window as any).__rts.renderer.camera.x)).toBeGreaterThan(30);
  await page.keyboard.press('h');
  await page.keyboard.press('Control+1');
  await page.keyboard.press('z');
  await expect(page.locator('#selection-content h2')).toHaveText('Scout Cavalry');
  await page.keyboard.press('1');
  await expect(page.locator('#selection-content h2')).toHaveText('Town Center');
  await page.keyboard.press('Control+s');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('crown-and-conquest:save:v1')!).players[1].resources.food);
  await page.reload();
  await page.getByRole('button', { name: 'Continue saved game' }).click();
  await expect(page.locator('#resource-food')).toHaveText(String(saved));
  await page.getByRole('button', { name: 'Open game menu' }).click();
  await page.getByRole('button', { name: 'Field guide Controls & strategy' }).click();
  await expect(page.getByRole('heading', { name: 'A field guide' })).toBeVisible();
  await page.getByRole('button', { name: 'Return to the battlefield' }).click();
  await expect(page.locator('#dialog')).not.toBeVisible();
});

test('the final victory screen appears and a fresh skirmish resets the match', async ({ page }) => {
  await begin(page);
  await page.evaluate(() => { const game = (window as any).__rts.game; for (const entity of [...game.buildings(2),...game.units(2)]) entity.hp = 0; });
  await expect(page.getByRole('heading', { name: 'A kingdom, forged.' })).toBeVisible();
  await page.getByRole('button', { name: 'Begin a new chronicle' }).click();
  await page.locator('#difficulty').selectOption('relaxed');
  await page.getByRole('button', { name: 'Start a new skirmish' }).click();
  await expect(page.locator('#difficulty-label')).toHaveText('Relaxed skirmish');
  await expect(page.locator('#population')).toHaveText('4 / 5');
  expect(await page.evaluate(() => (window as any).__rts.game.state.status)).toBe('playing');
});

test('small screens retain usable controls without horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await begin(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await expect(page.getByRole('button', { name: 'Train villager', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Train villager', exact: true }).click();
  await expect(page.locator('.queue-item')).toHaveCount(1);
  await page.getByRole('button', { name: 'Open game menu' }).click();
  await expect(page.getByRole('heading', { name: 'The war council' })).toBeVisible();
  await page.getByRole('button', { name: 'Return to the battlefield' }).click();
  await page.screenshot({ path: 'test-results/mobile-battlefield.png' });
});

test('match settings and the technology tree expose civilization-specific rules', async ({ page }) => {
  await page.goto('/?test=1');
  await page.locator('#civilization').selectOption('byzantines');
  await page.locator('#enemy-civilization').selectOption('britons');
  await page.locator('#map-type').selectOption('blackForest');
  await page.locator('#victory-type').selectOption('standard');
  await page.locator('#population-limit').selectOption('100');
  await page.getByRole('button', { name: 'Begin your reign' }).click();
  const options = await page.evaluate(() => (window as any).__rts.game.state.options);
  expect(options).toMatchObject({civilization:'byzantines',enemyCivilization:'britons',map:'blackForest',victory:'standard',populationLimit:100});
  await page.getByRole('button', {name:'Tech tree',exact:true}).click();
  await expect(page.getByRole('heading', {name:'Technology tree'})).toBeVisible();
  await expect(page.locator('.civilization-bonuses')).toContainText('25% less');
  await expect(page.locator('.tech-entry.unavailable').filter({hasText:'Bloodlines'})).toHaveCount(1);
  await expect(page.locator('.tech-entry').filter({hasText:'Logistica'})).toHaveCount(1);
  await page.getByRole('button',{name:'Close technology tree'}).click();
});

test('market transactions, research tabs, garrison controls, and stances work through the UI', async ({ page }) => {
  await begin(page);
  const ids = await page.evaluate(() => {
    const d=(window as any).__rts,g=d.game;
    g.state.ai.nextThink=1e9;g.state.players[1].resources={food:2000,wood:2000,gold:2000,stone:2000};
    g.completeResearch(1,'feudal');g.completeResearch(1,'castleAge');
    const market=g.addBuilding('market',1,18,48),blacksmith=g.addBuilding('blacksmith',1,30.5,48.5);
    d.select([market.id]);return {market:market.id,blacksmith:blacksmith.id,town:g.buildings(1)[0].id,worker:g.units(1)[0].id};
  });
  await page.getByRole('button',{name:'Buy 100 food',exact:true}).click();
  await expect(page.locator('#resource-gold')).toHaveText('1,870');
  await page.getByRole('button',{name:'Sell 100 wood',exact:true}).click();
  await expect(page.locator('#resource-gold')).toHaveText('1,940');
  await page.evaluate(id=>(window as any).__rts.select([id]),ids.blacksmith);
  await page.getByRole('button',{name:'Research',exact:true}).click();
  await page.getByRole('button',{name:'Forging',exact:true}).click();
  await expect(page.locator('.queue-item')).toHaveCount(1);
  await expect(page.getByRole('button',{name:'Iron Casting',exact:true})).toBeDisabled();
  await page.evaluate(({town,worker})=>{
    const d=(window as any).__rts,g=d.game;g.setOrder(g.get(worker),{type:'garrison',target:town});for(let i=0;i<150;i++)g.tick(.1);d.select([town]);
  },ids);
  await page.getByRole('button',{name:'Ungarrison (1)',exact:true}).click();
  expect(await page.evaluate(id=>(window as any).__rts.game.get(id).garrisonedIn,ids.worker)).toBeNull();
  await page.evaluate(id=>(window as any).__rts.select([id]),ids.worker);
  await page.getByRole('button',{name:'Orders',exact:true}).click();
  await page.getByRole('button',{name:'Stand ground',exact:true}).click();
  expect(await page.evaluate(id=>(window as any).__rts.game.get(id).stance,ids.worker)).toBe('standGround');
});

test('Shift queues map commands and dragging the wall tool places connected sections', async ({ page }) => {
  await begin(page);
  await page.getByRole('button',{name:/idle villagers/}).click();
  const worker = await page.evaluate(() => (window as any).__rts.game.units(1).find((u:any)=>u.kind==='villager').id);
  const a = await screenPoint(page,{x:26.5,y:54.5}), b = await screenPoint(page,{x:29.5,y:54.5});
  await page.mouse.click(a.x,a.y,{button:'right'});await page.keyboard.down('Shift');await page.mouse.click(b.x,b.y,{button:'right'});await page.keyboard.up('Shift');
  expect(await page.evaluate(id=>(window as any).__rts.game.get(id).orders.length,worker)).toBe(1);
  await page.getByRole('button',{name:'Palisade Wall',exact:true}).click();
  const start=await screenPoint(page,{x:20.5,y:53.5}),end=await screenPoint(page,{x:23.5,y:53.5});
  await page.mouse.move(start.x,start.y);await page.mouse.down();await page.mouse.move(end.x,end.y,{steps:10});await page.mouse.up();
  const sections=await page.evaluate(()=>(window as any).__rts.game.buildings(1).filter((v:any)=>v.kind==='palisade').length);
  expect(sections).toBeGreaterThanOrEqual(3);
});
