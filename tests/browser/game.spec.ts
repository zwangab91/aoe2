import { test, expect, type Page } from '@playwright/test';

async function begin(page: Page) {
  await page.goto('/?test=1');await page.getByRole('button',{name:/^Single Player/}).click();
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

test('island setup, shoreline dock construction, ship production, fishing and save/load work through the UI', async ({ page }) => {
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/?test=1');await page.getByRole('button',{name:/^Single Player/}).click();await page.locator('#map-type').selectOption('islands');await page.getByRole('button',{name:'Begin your reign'}).click();
  const site=await page.evaluate(()=>{
    const d=(window as any).__rts,g=d.game;g.state.ai.nextThink=1e9;g.state.fog.fill(2);g.state.players[1].resources={food:2000,wood:2000,gold:2000,stone:2000};
    const v=g.units(1)[0];let site:any;
    search:for(let y=38;y<62;y++)for(let x=35;x<47;x++)if(!g.canPlace('dock',x+.5,y+.5)){site={x:x+.5,y:y+.5};break search;}
    if(!site)throw Error('No shoreline dock site');Object.assign(v,g.openPoint({x:site.x-4,y:site.y},1));d.select([v.id]);d.renderer.center(site);return site;
  });
  await page.getByRole('button',{name:'Dock',exact:true}).click();const p=await screenPoint(page,site);await page.mouse.click(p.x,p.y);
  await page.evaluate(()=>{const g=(window as any).__rts.game;for(let i=0;i<850;i++)g.tick(.1);const dock=g.buildings(1).find((b:any)=>b.kind==='dock');if(!dock||dock.progress<1)throw Error('Dock did not finish');(window as any).__rts.select([dock.id]);});
  await expect(page.getByRole('button',{name:'Train fishing ship',exact:true})).toBeEnabled();
  await page.getByRole('button',{name:'Train fishing ship',exact:true}).click();
  await page.evaluate(()=>{const g=(window as any).__rts.game;for(let i=0;i<410;i++)g.tick(.1);});
  const target=await page.evaluate(()=>{const d=(window as any).__rts,g=d.game,s=g.units(1).find((u:any)=>u.kind==='fishingShip');if(!s||g.waterBlocked[Math.floor(s.y)*g.state.size+Math.floor(s.x)])throw Error('Ship spawned on land');g.state.fog.fill(2);const dock=g.buildings(1).find((b:any)=>b.kind==='dock');const f=g.state.nodes.filter((n:any)=>n.kind==='deepFish'&&Math.hypot(n.x-dock.x,n.y-dock.y)>6).sort((a:any,b:any)=>Math.hypot(s.x-a.x,s.y-a.y)-Math.hypot(s.x-b.x,s.y-b.y))[0];d.select([s.id]);d.renderer.center(f);return {x:f.x,y:f.y,id:f.id,ship:s.id};});
  await expect(page.getByRole('button',{name:'Fish Trap',exact:true})).toBeDisabled();
  await expect(page.getByRole('button',{name:'House',exact:true})).toHaveCount(0);
  const f=await screenPoint(page,target);await page.mouse.click(f.x,f.y,{button:'right'});
  await expect.poll(()=>page.evaluate(id=>(window as any).__rts.game.get(id).order.type,target.ship)).toBe('gather');
  await page.evaluate(()=>{const g=(window as any).__rts.game;for(let i=0;i<1800;i++)g.tick(.1);});
  expect(await page.evaluate(()=>(window as any).__rts.game.state.players[1].gathered.food)).toBeGreaterThan(15);
  await page.keyboard.press('Control+s');await page.reload();await page.getByRole('button',{name:'Continue saved game'}).click();
  expect(await page.evaluate(()=>(window as any).__rts.game.state.options.map)).toBe('islands');
  expect(await page.evaluate(id=>(window as any).__rts.game.get(id).kind,target.ship)).toBe('fishingShip');expect(errors).toEqual([]);
});

test('land units board a transport by right-click and the unload command lands them on the rival island', async ({page})=>{
  await page.goto('/?test=1');await page.getByRole('button',{name:/^Single Player/}).click();await page.locator('#map-type').selectOption('islands');await page.getByRole('button',{name:'Begin your reign'}).click();
  const setup=await page.evaluate(()=>{
    const d=(window as any).__rts,g=d.game;g.state.ai.nextThink=1e9;g.state.fog.fill(2);
    const sea=g.openPoint({x:48,y:48},1,'water'),ship=g.addUnit('transportShip',1,sea.x,sea.y),home=g.landingPoint(ship,g.buildings(1)[0]);Object.assign(ship,home.water);
    const soldiers=[0,1,2].map(()=>g.addUnit('militia',1,home.land.x,home.land.y));d.select(soldiers.map((u:any)=>u.id));d.renderer.center(ship);return {ship:ship.id,x:ship.x,y:ship.y,soldiers:soldiers.map((u:any)=>u.id)};
  });
  const boat=await screenPoint(page,setup,30);await page.mouse.click(boat.x,boat.y,{button:'right'});
  await page.evaluate(()=>{const g=(window as any).__rts.game;for(let i=0;i<30;i++)g.tick(.1);});
  expect(await page.evaluate(id=>(window as any).__rts.game.get(id).cargo.length,setup.ship)).toBe(3);
  const shore=await page.evaluate(id=>{const d=(window as any).__rts,g=d.game,ship=g.get(id),shore=g.landingPoint(ship,g.buildings(2)[0]).land;d.select([id]);d.renderer.center(shore);return shore;},setup.ship);
  await page.getByRole('button',{name:'Unload (3)',exact:true}).click();const landing=await screenPoint(page,shore);await page.mouse.click(landing.x,landing.y);
  await expect.poll(()=>page.evaluate(id=>(window as any).__rts.game.get(id).order.type,setup.ship)).toBe('unload');
  await page.evaluate(()=>{const g=(window as any).__rts.game;for(let i=0;i<1200;i++)g.tick(.1);});
  const landed=await page.evaluate(ids=>{const g=(window as any).__rts.game;return ids.map((id:number)=>g.get(id)).filter((u:any)=>u&&!u.garrisonedIn&&u.x>53&&g.state.terrain[Math.floor(u.y)*g.state.size+Math.floor(u.x)]!==2).length;},setup.soldiers);
  expect(landed).toBe(3);await expect(page.locator('#selected-status')).toContainText('0 / 20 passengers');
});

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
  await page.locator('#world').focus();
  await page.keyboard.down('ArrowRight');
  try { await expect.poll(() => page.evaluate(() => (window as any).__rts.renderer.camera.x)).toBeGreaterThan(original.x); }
  finally { await page.keyboard.up('ArrowRight'); }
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
  await page.getByRole('button', { name: 'Return to main menu' }).click();
  await page.getByRole('button', { name: /^Single Player/ }).click();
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
  await page.goto('/?test=1');await page.getByRole('button',{name:/^Single Player/}).click();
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

test('infantry board a ram, unload through its command card, and siege can target ground', async ({page})=>{
 await begin(page);
 const fixture=await page.evaluate(()=>{const d=(window as any).__rts,g=d.game;g.state.ai.nextThink=1e9;g.state.nodes=[];g.state.terrain.fill(0);g.state.fog.fill(2);g.rebuildGrid();const ram=g.addUnit('ram',1,40.5,40.5),u=g.addUnit('militia',1,39.5,40.5);ram.stance=u.stance='noAttack';d.select([u.id]);d.renderer.center(ram);return {id:ram.id,x:ram.x,y:ram.y,u:u.id};});
 const point=await screenPoint(page,fixture,15);await page.mouse.click(point.x,point.y,{button:'right'});
 await page.evaluate(()=>{for(let i=0;i<20;i++)(window as any).__rts.game.tick(.1);});
 expect(await page.evaluate(id=>(window as any).__rts.game.get(id).cargo.length,fixture.id)).toBe(1);
 await page.evaluate(id=>(window as any).__rts.select([id]),fixture.id);await page.getByRole('button',{name:'Unload (1)',exact:true}).click();const dest=await screenPoint(page,{x:42.5,y:40.5});await page.mouse.click(dest.x,dest.y);
 await page.evaluate(()=>{for(let i=0;i<150;i++)(window as any).__rts.game.tick(.1);});expect(await page.evaluate(id=>(window as any).__rts.game.get(id).garrisonedIn,fixture.u)).toBeNull();
 const target=await page.evaluate(()=>{const d=(window as any).__rts,g=d.game,u=g.addUnit('trebuchet',1,40.5,46.5);u.stance='noAttack';d.select([u.id]);d.renderer.center(u);return {id:u.id,x:46.5,y:46.5};});
 await page.getByRole('button',{name:'Deploy',exact:true}).click();await page.evaluate(()=>{for(let i=0;i<52;i++)(window as any).__rts.game.tick(.1);});await expect(page.getByRole('button',{name:'Pack',exact:true})).toBeVisible();await page.getByRole('button',{name:'Attack ground',exact:true}).click();const hit=await screenPoint(page,target);await page.mouse.click(hit.x,hit.y);await expect.poll(()=>page.evaluate(id=>(window as any).__rts.game.get(id).order.type,target.id)).toBe('attackGround');
});

test('DE dock research upgrades both ship lines, persists, and links the naval technology tree',async({page})=>{
  await begin(page);
  const ids=await page.evaluate(()=>{
    const d=(window as any).__rts,g=d.game;g.state.ai.nextThink=g.state.ai.nextRaid=1e9;g.state.nodes=[];g.state.terrain.fill(0);g.state.fog.fill(2);
    for(let y=0;y<g.state.size;y++)for(let x=40;x<56;x++)g.state.terrain[y*g.state.size+x]=2;
    g.state.players[1].resources={food:10000,wood:10000,gold:10000,stone:10000};g.addBuilding('house',1,30,50);g.addBuilding('house',1,33,50);
    const dock=g.addBuilding('dock',1,39.5,40.5),uni=g.addBuilding('university',1,32,40),galley=g.addUnit('galley',1,44,40);
    g.completeResearch(1,'feudal');g.rebuildGrid();d.select([dock.id]);d.renderer.center(dock);return {dock:dock.id,uni:uni.id,galley:galley.id};
  });
  await page.getByRole('button',{name:'Train fire galley',exact:true}).click();
  await page.getByRole('button',{name:'Train demolition raft',exact:true}).click();
  await expect(page.locator('.queue-item')).toHaveCount(2);
  await page.evaluate(()=>{const g=(window as any).__rts.game;for(let i=0;i<950;i++)g.tick(.1);});
  expect(await page.evaluate(()=>(window as any).__rts.game.units(1).filter((u:any)=>['fireGalley','demolitionRaft'].includes(u.kind)).length)).toBe(2);
  await page.getByRole('button',{name:'Research',exact:true}).click();
  await expect(page.getByRole('button',{name:'Warships',exact:true})).toBeDisabled();
  await expect(page.getByRole('button',{name:'Fast Fire Ship (legacy)',exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'Fishing Lines',exact:true}).click();
  await page.evaluate(()=>{const g=(window as any).__rts.game;for(let i=0;i<210;i++)g.tick(.1);g.completeResearch(1,'castleAge');});
  await page.getByRole('button',{name:'Warships',exact:true}).click();
  await page.evaluate(()=>{const g=(window as any).__rts.game;for(let i=0;i<510;i++)g.tick(.1);});
  expect(await page.evaluate(id=>(window as any).__rts.game.get(id).kind,ids.galley)).toBe('warGalley');
  expect(await page.evaluate(()=>(window as any).__rts.game.units(1).filter((u:any)=>u.kind==='fireShip').length)).toBe(1);
  await expect(page.getByRole('button',{name:'Gillnets',exact:true})).toBeEnabled();
  await expect(page.getByRole('button',{name:'Careening',exact:true})).toHaveCount(0);
  await page.evaluate(id=>(window as any).__rts.select([id]),ids.uni);
  await page.getByRole('button',{name:'Research',exact:true}).click();
  await page.getByRole('button',{name:'Clinker Construction',exact:true}).click();
  await expect(page.locator('.queue-item')).toHaveCount(1);
  await page.keyboard.press('Control+s');await page.reload();await page.getByRole('button',{name:'Continue saved game'}).click();
  const saved=await page.evaluate(id=>{const g=(window as any).__rts.game;return {version:g.state.version,queue:g.get(id).queue,techs:g.state.players[1].techs};},ids.uni);
  expect(saved.version).toBe(10);expect(saved.queue[0].kind).toBe('clinkerConstruction');expect(saved.queue[0].paidCost).toEqual({food:150,wood:100});expect(saved.techs).toContain('warGalley');
  await page.getByRole('button',{name:'Tech tree',exact:true}).click();await page.locator('#tree-building').selectOption('dock');
  await expect(page.locator('[data-node="unit-warGalley"]')).toHaveAttribute('data-parents','tech-warGalley');
  await expect(page.locator('[data-node="unit-galleon"]')).toHaveAttribute('data-parents','tech-galleon');
  await expect(page.locator('[data-node="unit-fireShip"]')).toHaveAttribute('data-parents','tech-warGalley');
  await expect(page.locator('[data-node="unit-fastFireShip"]')).toHaveAttribute('data-parents','tech-galleon');
  await expect(page.locator('[data-node="tech-gillnets"]')).toHaveAttribute('data-parents','tech-fishingLines');
  await expect(page.locator('[data-node="tech-fastFireShip"]')).toHaveCount(0);
  await expect(page.locator('[data-node="tech-warGalley"]')).toHaveClass(/researched/);
  await page.locator('[data-node="unit-fireShip"]').click();await expect(page.locator('#tree-info')).toContainText('Requires Warships');
});

test('camera input pressed immediately after closing a menu survives the delayed close event',async({page})=>{
  await begin(page);await page.getByRole('button',{name:'Open game menu'}).click();
  const afterClose=await page.evaluate(()=>new Promise<number>(resolve=>{
    const dialog=document.querySelector<HTMLDialogElement>('#dialog')!,world=document.querySelector<HTMLCanvasElement>('#world')!;
    dialog.addEventListener('close',()=>requestAnimationFrame(()=>resolve((window as any).__rts.renderer.camera.x)),{once:true});
    // HTMLDialogElement.close() queues its close event. Press the key in that gap.
    dialog.querySelector<HTMLButtonElement>('[data-action="close"]')!.click();world.focus();
    world.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
  }));
  try{await expect.poll(()=>page.evaluate(()=>(window as any).__rts.renderer.camera.x)).toBeGreaterThan(afterClose);}
  finally{await page.evaluate(()=>window.dispatchEvent(new KeyboardEvent('keyup',{key:'ArrowRight',bubbles:true})));}
});
