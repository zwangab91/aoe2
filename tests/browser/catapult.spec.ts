import { test, expect, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';

const step=async(page:Page,s:number)=>page.evaluate(s=>{for(let i=0;i<Math.round(s*10);i++)(window as any).__rts.game.tick(.1);},s);
async function clickEntity(page:Page,id:number,button:'left'|'right'='left'){
  const point=await page.evaluate(id=>{const d=(window as any).__rts,e=d.game.get(id),p=d.renderer.worldToScreen(e.x,e.y);
    for(let y=-65;y<=10;y+=5)for(let x=-15;x<=15;x+=5)if(d.renderer.hitTest(d.game,p.x+x,p.y+y)?.id===id)return{x:p.x+x,y:p.y+y};throw Error('No sprite hit for '+id);},id);
  const box=await page.locator('#world').boundingBox();if(!box)throw Error('Missing battlefield');await page.mouse.click(box.x+point.x,box.y+point.y,{button});
}
async function resumeSaved(page:Page){
  await page.keyboard.press('Control+s');await page.reload();
  await page.evaluate(()=>window.addEventListener('click',()=>window.dispatchEvent(new KeyboardEvent('keydown',{key:' '})),{once:true}));
  await page.getByRole('button',{name:'Continue saved game'}).click();
}

test('Aztec Dock research, Catapult button and C shortcut preserve paid queues and a real coastal attack across saves',async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/?test=1');await page.getByRole('button',{name:/^Single Player/}).click();await page.locator('#civilization').selectOption('aztecs');
  await page.getByRole('button',{name:'Begin your reign'}).click();await page.keyboard.press('Space');
  const dock=await page.evaluate(()=>{
    const d=(window as any).__rts,g=d.game;g.state.ai.nextThink=g.state.ai.nextRaid=g.state.fogTimer=1e9;
    g.state.units=[];g.state.nodes=[];g.state.terrain.fill(0);g.state.fog.fill(2);g.state.opponentView.fog.fill(2);
    for(let y=0;y<g.state.size;y++)for(let x=40;x<56;x++)g.state.terrain[y*g.state.size+x]=2;
    g.state.players[1].resources={food:10000,wood:10000,gold:10000,stone:10000};
    for(const tech of ['feudal','castleAge','warGalley','imperialAge'])g.completeResearch(1,tech);
    const dock=g.addBuilding('dock',1,39.5,40.5);g.addBuilding('house',1,32,40);g.addBuilding('house',1,32,45);
    for(const [kind,x,y] of [['fireShip',47,43],['warHulk',49,46],['warGalley',45,46]])g.addUnit(kind,1,x,y).stance='noAttack';
    g.rebuildGrid();d.select([dock.id]);d.renderer.center(dock);d.renderer.zoom=1;return dock.id;
  });
  await page.getByRole('button',{name:'Research',exact:true}).click();const heavy=page.getByRole('button',{name:'Heavy Warships',exact:true});await expect(heavy).toBeEnabled();await heavy.click();await step(page,65.1);
  expect(await page.evaluate(()=>(window as any).__rts.game.units(1).map((u:any)=>u.kind).sort())).toEqual(['carrack','fastFireShip','warGalley']);
  await page.getByRole('button',{name:'Production',exact:true}).click();const train=page.getByRole('button',{name:'Train catapult galleon',exact:true});await expect(train).toBeEnabled();await expect(train.locator('kbd')).toHaveText('C');
  await expect(page.getByRole('button',{name:'Train cannon galleon',exact:true})).toHaveCount(0);await train.click();await page.keyboard.press('c');
  expect(await page.evaluate(id=>(window as any).__rts.game.get(id).queue.map((q:any)=>q.kind),dock)).toEqual(['catapultGalleon','catapultGalleon']);
  await step(page,5);await resumeSaved(page);await step(page,91);
  expect(await page.evaluate(()=>(window as any).__rts.game.units(1).filter((u:any)=>u.kind==='catapultGalleon').length)).toBe(2);
  expect(await page.evaluate(()=>(window as any).__rts.game.state.players[1].resources)).toEqual({food:10000,wood:9150,gold:9485,stone:10000});
  const ids=await page.evaluate(()=>{const d=(window as any).__rts,g=d.game,u=g.units(1).find((u:any)=>u.kind==='catapultGalleon');
    for(const ship of g.units(1))ship.stance='noAttack';Object.assign(u,{x:48,y:40});const target=g.addBuilding('house',2,58,40);g.rebuildGrid();g.updateFog();d.renderer.center({x:53,y:40});
    return{ship:u.id,target:target.id,hp:target.hp};});
  await clickEntity(page,ids.ship);await expect(page.locator('#selection-content h2')).toHaveText('Catapult Galleon');
  if(existsSync('public/de-ui/pack.json'))await expect(page.locator('#selection-content img.de-icon-image').first()).toHaveAttribute('src',/591\.png/);
  await clickEntity(page,ids.target,'right');await step(page,.1);
  const shots=await page.evaluate(id=>{const g=(window as any).__rts.game;g.setOrder(g.get(id),{type:'idle'});return g.state.projectiles.map((p:any)=>({id:p.id,visual:p.visual}));},ids.ship);
  expect(shots).toHaveLength(1);expect(shots[0].visual).toBe('stone');await resumeSaved(page);
  expect(await page.evaluate(()=>(window as any).__rts.game.state.projectiles.map((p:any)=>p.id))).toEqual(shots.map(s=>s.id));
  await step(page,3);expect(await page.evaluate(id=>(window as any).__rts.game.get(id).hp,ids.target)).toBeLessThan(ids.hp);
  if(existsSync('public/de-assets/pack.json')){await expect.poll(()=>page.evaluate(()=>(window as any).__rts.renderer.assets.stats.unitDraws)).toBeGreaterThan(0);expect(await page.evaluate(()=>(window as any).__rts.renderer.assets.failedCount)).toBe(0);}
  expect(errors).toEqual([]);
});

test('the phone tree shows Aztec Catapults and Heavy Warships without inventing unit prerequisites or granting Galleons',async({page})=>{
  await page.setViewportSize({width:390,height:844});await page.goto('/');await page.getByRole('button',{name:/^Technology Tree/}).click();
  await page.locator('#tree-building').selectOption('dock');await page.locator('#tree-civilization').selectOption('aztecs');
  const node=page.locator('[data-node="unit-catapultGalleon"]');await expect(node).not.toHaveClass(/unavailable/);await expect(node).toHaveAttribute('data-parents','');
  await node.click();await expect(page.locator('#tree-info')).toContainText('Long-range siege warship');
  if(existsSync('public/de-ui/pack.json'))await expect(node.locator('img.de-icon-image')).toHaveAttribute('src',/591\.png/);
  await expect(page.locator('[data-node="tech-galleon"]')).not.toHaveClass(/unavailable/);
  for(const kind of ['fastFireShip','carrack']){const upgrade=page.locator(`[data-node="unit-${kind}"]`);await expect(upgrade).not.toHaveClass(/unavailable/);await expect(upgrade).toHaveAttribute('data-parents','tech-galleon');}
  await expect(page.locator('[data-node="unit-galleon"]')).toHaveClass(/unavailable/);
  for(const civ of ['britons','franks','byzantines','spanish','celts','goths']){await page.locator('#tree-civilization').selectOption(civ);await expect(node).toHaveClass(/unavailable/);}
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
