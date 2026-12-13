import { test, expect } from '@playwright/test';
import { existsSync } from 'node:fs';

test('main menu, mode setup, Death Match and Regicide use their actual match rules',async({page})=>{
 await page.goto('/?test=1');
 await page.getByRole('button',{name:/^Learn to Play/}).click();
 await page.getByRole('button',{name:'Close field guide'}).click();
 await expect(page.getByRole('navigation',{name:'Main menu'})).toBeVisible();
 await page.getByRole('button',{name:/^Single Player/}).click();await page.selectOption('#game-mode','deathMatch');
 await expect(page.locator('#start-type')).toBeDisabled();await expect(page.locator('#mode-description')).toContainText('20,000');
 await page.getByRole('button',{name:'Begin your reign'}).click();await expect(page.locator('#age-name')).toHaveText('Imperial Age');await expect(page.locator('#resource-food')).toHaveText('20,000');
 await page.getByRole('button',{name:'Open game menu'}).click();await page.getByRole('button',{name:/Main menu/}).click();await page.getByRole('button',{name:/^Single Player/}).click();await page.selectOption('#game-mode','regicide');await expect(page.locator('#victory-type')).toBeDisabled();
 await page.getByRole('button',{name:'Start a new skirmish'}).click();await expect(page.locator('#objective-body h1')).toHaveText('Protect the crown');
 await page.evaluate(()=>{const g=(window as any).__rts.game;g.units(2).find((u:any)=>u.kind==='king').hp=0;g.tick(.1);});
 await expect(page.locator('#dialog-title')).toHaveText('A kingdom, forged.');
});

test('campaign briefing launches an escort, combat victory unlocks the next mission, and saves resume it',async({page})=>{
 await page.goto('/?test=1');await page.getByRole('button',{name:/^Historical Campaigns/}).click();
 await page.getByRole('button',{name:/02 Breaking the Siege/}).click();await expect(page.getByRole('button',{name:'Mission locked'})).toBeDisabled();
 await page.getByRole('button',{name:/01 The Road to Orléans/}).click();await page.getByRole('button',{name:/Begin mission/}).click();await expect(page.locator('#objective-body h1')).toHaveText('The Road to Orléans');
 await page.evaluate(()=>{const g=(window as any).__rts.game;g.command(g.units(1).map((u:any)=>u.id),{x:70,y:48},undefined,true);for(let i=0;i<3500&&g.state.status==='playing';i++)g.tick(.1);});
 await expect(page.locator('#dialog-title')).toHaveText('A kingdom, forged.');await page.getByRole('button',{name:/Return to campaign map/}).click();await expect(page.locator('.mission-briefing h3')).toHaveText('Breaking the Siege');await expect(page.getByRole('button',{name:/Begin mission/})).toBeEnabled();
 await page.getByRole('button',{name:/Begin mission/}).click();await page.keyboard.press('Control+s');await page.reload();await page.getByRole('button',{name:'Continue saved game'}).click();await expect(page.locator('#objective-body h1')).toHaveText('Breaking the Siege');
 expect(await page.evaluate(()=>(window as any).__rts.game.state.scenario.targets.length)).toBe(3);
});

test('technology tree connects prerequisites and keeps civilization filtering and node detail interactive',async({page})=>{
 await page.goto('/?test=1');await page.getByRole('button',{name:/^Technology Tree/}).click();
 await page.selectOption('#tree-building','stable');await page.selectOption('#tree-civilization','byzantines');
 await expect(page.locator('[data-node="tech-bloodlines"]')).toHaveClass(/unavailable/);
 await page.locator('[data-node="unit-knight"]').click();await expect(page.locator('#tree-info')).toContainText('Knight');
 expect(await page.locator('.tree-connections path').count()).toBeGreaterThan(0);
 await page.getByRole('button',{name:'Close technology tree'}).click();await expect(page.getByRole('navigation',{name:'Main menu'})).toBeVisible();
});

test('missing optional assets preserve a playable fallback with no application exception',async({page})=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await page.route('**/de-assets/pack.json',r=>r.fulfill({status:404,body:'not installed'}));
 await page.goto('/?test=1');await page.getByRole('button',{name:/^Single Player/}).click();await page.getByRole('button',{name:'Begin your reign'}).click();
 await expect.poll(()=>page.evaluate(()=>(window as any).__rts.renderer.assets.status)).toBe('unavailable');
 await page.getByRole('button',{name:'Train villager',exact:true}).click();await expect(page.locator('.queue-item')).toHaveCount(1);expect(errors).toEqual([]);
});

test('curated DE atlases render buildings, animated units and terrain with correct player masks',async({page})=>{
 test.skip(!existsSync('public/de-assets/pack.json'),'Optional copyrighted art is installed separately with npm run assets:de.');
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/?test=1');await page.getByRole('button',{name:/^Single Player/}).click();await page.getByRole('button',{name:'Begin your reign'}).click();await page.keyboard.press('Space');
 await expect.poll(()=>page.evaluate(()=>(window as any).__rts.renderer.assets.stats.unitDraws)).toBeGreaterThan(0);
 const ids=await page.evaluate(()=>{const {game:g,renderer:r}=(window as any).__rts;g.state.players[1].age=3;const b=g.addBuilding('castle',1,31,48);g.state.fog.fill(2);r.center(b);return {castle:b.id};});
 await expect.poll(()=>page.evaluate(()=>{const a=(window as any).__rts.renderer.assets;return a.pendingCount;})).toBe(0);
 const result=await page.evaluate(async({castle})=>{
  const {game:g,renderer:r}=(window as any).__rts,a=r.assets,b=g.get(castle);let images:string[]=[];
  for(let pass=0;pass<2;pass++){images=[];for(const owner of [1,2]){const c=document.createElement('canvas');c.width=c.height=512;const ctx=c.getContext('2d')!;ctx.translate(256,384);a.drawBuilding(ctx,{...b,owner},'britons',3);images.push(c.toDataURL());}await a.settle();}
  const point=r.worldToScreen(b.x,b.y,110);return {different:images[0]!==images[1],hit:r.hitTest(g,point.x,point.y)?.id,stats:a.stats,failed:a.failedCount,bytes:a.cacheBytes};
 },ids);
 expect(result.different).toBe(true);expect(result.hit).toBe(ids.castle);expect(result.stats.buildingDraws).toBeGreaterThan(0);expect(result.stats.terrainDraws).toBeGreaterThan(0);expect(result.failed).toBe(0);expect(result.bytes).toBeLessThan(240*1024*1024);expect(errors).toEqual([]);
});
