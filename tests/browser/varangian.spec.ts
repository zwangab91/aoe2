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
  await page.goto('/?test=1');await page.getByRole('button',{name:/^Single Player/}).click();await page.locator('#civilization').selectOption('byzantines');await page.getByRole('button',{name:'Begin your reign'}).click();await page.keyboard.press('Space');
  return page.evaluate(()=>{const d=(window as any).__rts,g=d.game;g.aiEnabled=false;g.state.fogTimer=1e9;g.state.units=[];g.state.nodes=[];g.state.terrain.fill(0);g.state.fog.fill(2);g.state.opponentView.fog.fill(2);g.state.players[1].resources={food:10000,wood:10000,gold:10000,stone:10000};g.state.players[1].age=2;g.state.players[2].civilization='byzantines';
    const b=g.addBuilding('barracks',1,32.5,32.5);g.addBuilding('house',1,25,25);g.rebuildGrid();d.renderer.center(b);d.renderer.zoom=1;d.select([b.id]);return b.id;});
}
async function reloadSave(page:Page){
  await page.keyboard.press('Control+s');await page.reload();await page.evaluate(()=>window.addEventListener('click',()=>window.dispatchEvent(new KeyboardEvent('keydown',{key:' '})),{once:true}));await page.getByRole('button',{name:'Continue saved game'}).click();
  await page.evaluate(()=>{const g=(window as any).__rts.game;g.aiEnabled=false;g.state.fogTimer=1e9;});
}

test('Byzantine Barracks train Guards through paid buttons and hotkeys, save the queue and research Elite with native portraits',async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));const b=await begin(page),train=page.getByRole('button',{name:'Train varangian guard',exact:true});await expect(train).toBeDisabled();
  await page.evaluate(()=>(window as any).__rts.game.completeResearch(1,'castleAge'));await expect(train).toBeEnabled();
  if(existsSync('public/de-ui/pack.json'))await expect(train.locator('[data-ui-icon="unit:varangianGuard"]')).toHaveClass(/de-icon-ready/);
  await train.click();await page.keyboard.press('v');await step(page,30.1);await reloadSave(page);await step(page,30);
  expect(await page.evaluate(()=>(window as any).__rts.game.units(1).map((u:any)=>u.kind))).toEqual(['varangianGuard','varangianGuard']);
  await page.evaluate(id=>{const d=(window as any).__rts;d.renderer.center(d.game.get(id));d.select([id]);},b);
  await page.getByRole('button',{name:'Research',exact:true}).click();const elite=page.getByRole('button',{name:'Elite Varangian Guard',exact:true});await expect(elite).toBeDisabled();
  await page.evaluate(()=>(window as any).__rts.game.completeResearch(1,'imperialAge'));await elite.click();await step(page,50.1);
  const id=await page.evaluate(()=>{const d=(window as any).__rts,g=d.game;const u=g.units(1)[0];d.renderer.center(u);return u.id;});await clickEntity(page,id);await expect(page.locator('#selection-content h2')).toHaveText('Elite Varangian Guard');await expect(page.locator('#selected-hp')).toHaveText('80 / 80');
  expect(await page.evaluate(()=>(window as any).__rts.game.state.players[1].resources.gold)).toBe(9435);
  if(existsSync('public/de-ui/pack.json'))await expect(page.locator('#selection-content img.de-icon-image').first()).toHaveAttribute('src',/903\.png/);
  if(existsSync('public/de-assets/pack.json')){await expect.poll(()=>page.evaluate(()=>(window as any).__rts.renderer.assets.stats.unitDraws)).toBeGreaterThan(0);expect(await page.evaluate(()=>(window as any).__rts.renderer.assets.failedCount)).toBe(0);}
  expect(errors).toEqual([]);
});

test('canvas attacks earn provisional combat income and Logistica collateral across saves; Stop ends income',async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await begin(page);
  const ids=await page.evaluate(()=>{const d=(window as any).__rts,g=d.game;g.completeResearch(1,'castleAge');g.completeResearch(1,'logistica');
    const u=g.addUnit('varangianGuard',1,40,40),e=g.addUnit('knight',2,40.7,40),near=g.addUnit('knight',2,40.7,40.3);u.stance=e.stance=near.stance='noAttack';d.renderer.center({x:40,y:40});d.renderer.zoom=1.4;return{u:u.id,e:e.id,near:near.id};});
  await clickEntity(page,ids.u);await clickEntity(page,ids.e,'right');await step(page,1);
  const before=await page.evaluate(ids=>{const g=(window as any).__rts.game;return{gold:g.state.players[1].resources.gold,hp:g.get(ids.e).hp,near:g.get(ids.near).hp};},ids);
  expect(before.gold).toBeGreaterThan(10000);expect(before.hp).toBe(89);expect(before.near).toBe(95);
  await reloadSave(page);await step(page,1);
  const after=await page.evaluate(()=>(window as any).__rts.game.state.players[1].resources.gold);expect(after-10000).toBeCloseTo((before.gold-10000)*2,6);
  await page.evaluate(id=>{const d=(window as any).__rts;d.renderer.center(d.game.get(id));},ids.u);await clickEntity(page,ids.u);await page.getByRole('button',{name:'Stop',exact:true}).click();await step(page,1);
  expect(await page.evaluate(()=>(window as any).__rts.game.state.players[1].resources.gold)).toBe(after);expect(errors).toEqual([]);
});

test('portrait technology tree links the Byzantine Guard upgrade and exposes its revised research effects',async({page})=>{
  await page.setViewportSize({width:390,height:844});await begin(page);await page.getByRole('button',{name:'Tech tree',exact:true}).click();await page.locator('#tree-building').selectOption('barracks');
  const base=page.locator('[data-node="unit-varangianGuard"]'),elite=page.locator('[data-node="tech-eliteVarangianGuard"]');await expect(base).toBeVisible();await expect(elite).toHaveAttribute('data-parents','unit-varangianGuard');await base.click();await expect(page.locator('#tree-info')).toContainText('earns gold');
  await page.locator('[data-node="tech-gambesons"]').click();await expect(page.locator('#tree-info')).toContainText('Varangian Guards');
  await page.locator('#tree-building').selectOption('castle');await page.locator('[data-node="tech-logistica"]').click();await expect(page.locator('#tree-info')).toContainText('Cataphracts and Varangian Guards deal trample');
  await page.locator('#tree-civilization').selectOption('britons');await page.locator('#tree-building').selectOption('barracks');await expect(base).toHaveClass(/unavailable/);await expect(elite).toHaveClass(/unavailable/);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
});
