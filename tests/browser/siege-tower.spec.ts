import { test,expect,type Page } from '@playwright/test';
import { existsSync } from 'node:fs';
const step=async(page:Page,s:number)=>page.evaluate(s=>{for(let i=0;i<Math.round(s*10);i++)(window as any).__rts.game.tick(.1);},s);
async function clickEntity(page:Page,id:number,button:'left'|'right'='left'){
  await page.evaluate(async()=>{const d=(window as any).__rts;await new Promise(requestAnimationFrame);await d.renderer.assets.settle();await new Promise(requestAnimationFrame);});
  const p=await page.evaluate(id=>{const d=(window as any).__rts,e=d.game.get(id),p=d.renderer.worldToScreen(e.x,e.y),c=document.querySelector('#world')!,b=c.getBoundingClientRect();
    for(let y=-190;y<=10;y+=4)for(let x=-110;x<=110;x+=4)if(document.elementFromPoint(b.x+p.x+x,b.y+p.y+y)===c&&d.renderer.hitTest(d.game,p.x+x,p.y+y)?.id===id)return{x:p.x+x,y:p.y+y};throw Error('Cannot hit '+id);},id);
  const b=await page.locator('#world').boundingBox();if(!b)throw Error('Missing canvas');await page.mouse.click(b.x+p.x,b.y+p.y,{button});
}
async function begin(page:Page){
  await page.goto('/?test=1');await page.getByRole('button',{name:/^Single Player/}).click();await page.getByRole('button',{name:'Begin your reign'}).click();await page.keyboard.press('Space');
  return page.evaluate(()=>{const d=(window as any).__rts,g=d.game;g.state.ai.nextThink=g.state.ai.nextRaid=g.state.fogTimer=1e9;g.state.units=[];g.state.nodes=[];g.state.terrain.fill(0);g.state.fog.fill(2);g.state.opponentView.fog.fill(2);g.state.players[1].resources={food:10000,wood:10000,gold:10000,stone:10000};g.state.players[1].age=2;
    const b=g.addBuilding('siegeWorkshop',1,32,32);g.rebuildGrid();d.renderer.center(b);d.renderer.zoom=1;d.select([b.id]);return b.id;});
}
test('Siege Tower training uses Castle prerequisites, native portraits, paid queues and saved production',async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));const id=await begin(page),button=page.getByRole('button',{name:'Train siege tower',exact:true});await expect(button).toBeDisabled();
  await page.evaluate(()=>(window as any).__rts.game.completeResearch(1,'castleAge'));await expect(button).toBeEnabled();await button.hover();await expect(page.locator('#command-tooltip')).toContainText('36s');
  if(existsSync('public/de-ui/pack.json'))await expect(button.locator('img.de-icon-image').first()).toHaveAttribute('src',/212\.png/);
  await page.keyboard.press('t');await step(page,18);expect(await page.evaluate(id=>(window as any).__rts.game.get(id).queue[0].kind,id)).toBe('siegeTower');
  await page.keyboard.press('Control+s');await page.reload();await page.evaluate(()=>window.addEventListener('click',()=>window.dispatchEvent(new KeyboardEvent('keydown',{key:' '})),{once:true}));await page.getByRole('button',{name:'Continue saved game'}).click();await step(page,18.2);
  const tower=await page.evaluate(()=>{const d=(window as any).__rts,u=d.game.units(1).find((u:any)=>u.kind==='siegeTower');if(!u)throw Error('No trained tower');d.renderer.center(u);return u.id;});
  await clickEntity(page,tower);await expect(page.locator('#selection-content h2')).toHaveText('Siege Tower');await expect(page.locator('#selected-hp')).toHaveText('175 / 175');await expect(page.getByRole('button',{name:'Unload (0)',exact:true})).toBeVisible();expect(errors).toEqual([]);
});

test('canvas boarding, wall unload, stop, saved crossing and local unload operate through real controls',async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await begin(page);
  const ids=await page.evaluate(()=>{const d=(window as any).__rts,g=d.game;g.state.terrain.fill(2);for(let x=25;x<56;x++)g.state.terrain[40*g.state.size+x]=0;
    const t=g.addUnit('siegeTower',1,36.5,40.5),u=g.addUnit('archer',1,35.5,40.5),w=g.addBuilding('palisade',2,40.5,40.5);u.stance='noAttack';g.rebuildGrid();d.renderer.center({x:39,y:40.5});d.renderer.zoom=1;return{tower:t.id,passenger:u.id,wall:w.id};});
  await clickEntity(page,ids.passenger);await clickEntity(page,ids.tower,'right');await step(page,1);await clickEntity(page,ids.tower);await expect(page.getByRole('button',{name:'Unload (1)',exact:true})).toBeVisible();
  await clickEntity(page,ids.wall,'right');await step(page,1);await page.keyboard.press('x');expect(await page.evaluate(id=>(window as any).__rts.game.get(id).order.type,ids.tower)).toBe('idle');
  await page.keyboard.press('u');await clickEntity(page,ids.wall);await step(page,.5);await page.keyboard.press('Control+s');await page.reload();await page.evaluate(()=>window.addEventListener('click',()=>window.dispatchEvent(new KeyboardEvent('keydown',{key:' '})),{once:true}));await page.getByRole('button',{name:'Continue saved game'}).click();await step(page,5);
  const result=await page.evaluate(ids=>{const d=(window as any).__rts,g=d.game,t=g.get(ids.tower),u=g.get(ids.passenger);d.renderer.center({x:39,y:40.5});return{cargo:t.cargo,x:t.x,passengerX:u.x,aboard:u.garrisonedIn};},ids);
  expect(result.cargo).toEqual([]);expect(result.x).toBeLessThan(40);expect(result.passengerX).toBeGreaterThan(41);expect(result.aboard).toBeNull();
  await clickEntity(page,ids.tower);await expect(page.getByRole('button',{name:'Unload (0)',exact:true})).toBeVisible();
  const p=await page.evaluate(id=>{const d=(window as any).__rts,t=d.game.get(id),u=d.game.addUnit('spearman',1,t.x-1,t.y);u.stance='noAttack';return u.id;},ids.tower);
  await clickEntity(page,p);await clickEntity(page,ids.tower,'right');await step(page,.2);await clickEntity(page,ids.tower);await page.getByRole('button',{name:'Unload (1)',exact:true}).click();
  const q=await page.evaluate(()=>(window as any).__rts.renderer.worldToScreen(37.5,40.5)),b=await page.locator('#world').boundingBox();await page.mouse.click(b!.x+q.x,b!.y+q.y);await step(page,3);expect(await page.evaluate(id=>(window as any).__rts.game.get(id).garrisonedIn,p)).toBeNull();expect(errors).toEqual([]);
});

test('phone technology trees expose Siege Towers to all eight supported civilizations',async({page})=>{
  await page.setViewportSize({width:390,height:844});await page.goto('/');await page.getByRole('button',{name:/^Technology Tree/}).click();await page.locator('#tree-building').selectOption('siegeWorkshop');
  for(const civ of ['britons','franks','byzantines','spanish','celts','goths','aztecs','japanese']) { await page.locator('#tree-civilization').selectOption(civ);const node=page.locator('[data-node="unit-siegeTower"]');await expect(node).not.toHaveClass(/unavailable/);await node.click();await expect(page.locator('#tree-info')).toContainText('Carries 10 foot units');await expect(node).toContainText('100 wood');expect(await node.evaluate(e=>Array.from(e.parentElement!.parentElement!.children).indexOf(e.parentElement!))).toBe(2); }
  if(existsSync('public/de-ui/pack.json'))await expect(page.locator('[data-node="unit-siegeTower"] img.de-icon-image')).toHaveAttribute('src',/212\.png/);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
