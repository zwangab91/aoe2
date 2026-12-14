import { test, expect, type Page } from '@playwright/test';

async function begin(page: Page, cavalry = false) {
  await page.goto('/?test=1'); await page.getByRole('button', {name:'Single Player'}).click();
  await page.locator('#enemy-civilization').selectOption(cavalry?'goths':'britons'); await page.getByRole('button',{name:'Begin your reign'}).click(); await page.keyboard.press('Space');
  return page.evaluate(cavalry=>{
    const d=(window as any).__rts,g=d.game;g.state.units=[];g.state.buildings=[];g.state.nodes=[];g.state.terrain.fill(0);g.state.fog.fill(0);g.state.opponentView.fog.fill(0);g.state.ai.nextThink=0;g.state.ai.nextRaid=1e9;g.state.ai.scout=null;g.state.fogTimer=0;
    for(const tech of ['feudal','castleAge','townWatch','townPatrol'])g.completeResearch(1,tech);g.completeResearch(2,'feudal');if(cavalry)for(const tech of ['castleAge','anarchy','pikeman'])g.completeResearch(2,tech);
    g.addBuilding('townCenter',1,10,10);g.addBuilding('outpost',1,70.5,42.5);g.addBuilding('townCenter',2,60,50);g.addBuilding('outpost',2,74.5,47.5);const producer=g.addBuilding(cavalry?'barracks':'archery',2,65,56),target=g.addUnit(cavalry?'knight':'archer',1,74.5,cavalry?35.5:50.5);target.stance='noAttack';g.state.players[2].resources={food:cavalry?26:25,wood:cavalry?18:35,gold:0,stone:0};g.rebuildGrid();g.updateFog();g.aiEnabled=true;d.renderer.center({x:70,y:50});d.select([]);return{producer:producer.id,target:target.id,ownStock:{...g.state.players[1].resources}};
  },cavalry);
}
const step=(page:Page,n:number)=>page.evaluate(n=>{for(let i=0;i<Math.round(n*10);i++)(window as any).__rts.game.tick(.1);},n);
async function restore(page:Page){await page.keyboard.press('Control+s');await page.reload();await page.evaluate(()=>window.addEventListener('click',()=>window.dispatchEvent(new KeyboardEvent('keydown',{key:' '})),{once:true}));await page.getByRole('button',{name:'Continue saved game'}).click();}
async function until(page:Page,f:{producer:number;target:number},phase:'paid'|'won'){
 return page.evaluate(({f,phase})=>{const g=(window as any).__rts.game;for(let i=0;i<1200;i++){g.tick(.1);if(phase==='paid'?g.get(f.producer).queue.length>0:!g.get(f.target))return{queue:g.get(f.producer).queue,stock:g.state.players[2].resources};}throw Error('Counter response did not reach '+phase);},{f,phase});
}

test('the rival pays for a ranged counter, continues its saved queue and defeats the observed archer without free resources',async({page})=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));const f=await begin(page);const paid=await until(page,f,'paid');expect(paid.queue[0].kind).toBe('skirmisher');expect(paid.stock).toEqual({food:0,wood:0,gold:0,stone:0});await step(page,10);const pending=await page.evaluate(id=>(window as any).__rts.game.get(id).queue,f.producer);await restore(page);expect(await page.evaluate(id=>(window as any).__rts.game.get(id).queue,f.producer)).toEqual(pending);await until(page,f,'won');
 const result=await page.evaluate(()=>{const d=(window as any).__rts,g=d.game,u=g.units(2).find((u:any)=>u.kind==='skirmisher');d.select([u.id]);d.renderer.center(u);return{stock:g.state.players[2].resources,own:g.state.players[1].resources,hp:u.hp,status:g.state.status};});expect(result).toEqual({stock:{food:0,wood:0,gold:0,stone:0},own:f.ownStock,hp:30,status:'playing'});await expect(page.locator('#selection-content h2')).toHaveText('Skirmisher');await expect(page.getByRole('button',{name:'Train villager',exact:true})).toHaveCount(0);expect(errors).toEqual([]);
});

test('a touch-ordered cavalry raid triggers paid Pikemen only after discovery and the counter response survives Continue',async({browser,baseURL})=>{
 const context=await browser.newContext({baseURL,viewport:{width:390,height:844},hasTouch:true}),page=await context.newPage();try{
  const f=await begin(page,true);await step(page,1);expect(await page.evaluate(id=>(window as any).__rts.game.get(id).queue.length,f.producer)).toBe(0);for(let i=0;i<4;i++)await page.getByRole('button',{name:'Zoom out',exact:true}).tap();await page.evaluate(id=>{const d=(window as any).__rts;d.select([id]);d.renderer.center({x:74.5,y:43});},f.target);
  const point=await page.evaluate(()=>(window as any).__rts.renderer.worldToScreen(74.5,50.5)),box=await page.locator('#world').boundingBox();await page.touchscreen.tap(box!.x+point.x,box!.y+point.y);expect(await page.evaluate(id=>(window as any).__rts.game.get(id).order.type,f.target)).toBe('move');const paid=await until(page,f,'paid');expect(paid.queue[0].kind).toBe('pikeman');expect(paid.queue[0].paidCost).toEqual({food:26,wood:18});expect(paid.stock).toEqual({food:0,wood:0,gold:0,stone:0});await restore(page);expect(await page.evaluate(id=>(window as any).__rts.game.get(id).queue,f.producer)).toEqual(paid.queue);await until(page,f,'won');
  const result=await page.evaluate(()=>{const d=(window as any).__rts,g=d.game,u=g.units(2).find((u:any)=>u.kind==='pikeman');d.select([u.id]);d.renderer.center(u);return{stock:g.state.players[2].resources,own:g.state.players[1].resources,units:g.units(2).map((u:any)=>u.kind)};});expect(result.stock).toEqual({food:0,wood:0,gold:0,stone:0});expect(result.own).toEqual(f.ownStock);expect(result.units).toEqual(['pikeman']);await expect(page.locator('#selection-content h2')).toHaveText('Pikeman');await expect(page.locator('#minimap')).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
 }finally{await context.close();}
});
