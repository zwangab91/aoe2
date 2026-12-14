import { test,expect,type Page } from '@playwright/test';
import { existsSync } from 'node:fs';
const step=async(page:Page,s:number)=>page.evaluate(s=>{for(let i=0;i<Math.round(s*10);i++)(window as any).__rts.game.tick(.1);},s);
async function clickEntity(page:Page,id:number){
 // Recentring after Continue can request a new atlas page. Choose an opaque
 // point only after that page has replaced the temporary fallback sprite.
 await page.evaluate(async()=>{const d=(window as any).__rts;await new Promise(requestAnimationFrame);await d.renderer.assets.settle();await new Promise(requestAnimationFrame);});
 const p=await page.evaluate(id=>{const d=(window as any).__rts,e=d.game.get(id),p=d.renderer.worldToScreen(e.x,e.y),canvas=document.querySelector('#world')!,box=canvas.getBoundingClientRect();
  for(let y=-180;y<=10;y+=5)for(let x=-100;x<=100;x+=5)if(document.elementFromPoint(box.x+p.x+x,box.y+p.y+y)===canvas&&d.renderer.hitTest(d.game,p.x+x,p.y+y)?.id===id)return{x:p.x+x,y:p.y+y};throw Error('Cannot hit sprite '+id);},id);
 const box=await page.locator('#world').boundingBox();if(!box)throw Error('Missing canvas');await page.mouse.click(box.x+p.x,box.y+p.y);
}
async function clickPoint(page:Page,x:number,y:number,button:'left'|'right'='left'){
 const p=await page.evaluate(p=>(window as any).__rts.renderer.worldToScreen(p.x,p.y),{x,y}),box=await page.locator('#world').boundingBox();if(!box)throw Error('Missing canvas');await page.mouse.click(box.x+p.x,box.y+p.y,{button});
}

test('Goths build palisade gates with Shift+Z, continue construction and use saved lock controls to cross',async({page})=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/?test=1');await page.getByRole('button',{name:/^Single Player/}).click();await page.locator('#civilization').selectOption('goths');await page.getByRole('button',{name:'Begin your reign'}).click();await page.keyboard.press('Space');
 const worker=await page.evaluate(()=>{const d=(window as any).__rts,g=d.game;g.state.ai.nextThink=g.state.ai.nextRaid=g.state.fogTimer=1e9;g.state.units=[];g.state.nodes=[];g.state.terrain.fill(2);
  for(let x=25;x<59;x++)for(let y=39;y<41;y++)g.state.terrain[y*g.state.size+x]=0;g.state.fog.fill(2);g.state.opponentView.fog.fill(2);g.state.players[1].resources={food:1000,wood:1000,gold:1000,stone:1000};
  const v=g.addUnit('villager',1,38.5,40.5);g.rebuildGrid();d.renderer.center({x:42,y:40});d.renderer.zoom=1;d.select([v.id]);return v.id;});
 const build=page.locator('[data-action="build"][data-kind="palisadeGate"]');await expect(build).toBeEnabled();await build.hover();await expect(page.locator('#command-tooltip')).toContainText('30s');
 if(existsSync('public/de-ui/pack.json'))await expect(build.locator('img.de-icon-image').first()).toHaveAttribute('src',/44\.png/);
 await expect(page.locator('[data-action="build"][data-kind="gate"]')).toBeDisabled();await page.keyboard.press('Shift+z');await expect(page.locator('#placement-hint')).toContainText(/palisade gate/i);await clickPoint(page,40,40);await step(page,15);
 const gate=await page.evaluate(()=>{const g=(window as any).__rts.game,b=g.buildings(1).find((b:any)=>b.kind==='palisadeGate');if(!b)throw Error('Missing placed gate');return{id:b.id,progress:b.progress,wood:g.state.players[1].resources.wood};});expect(gate.progress).toBeCloseTo(.5,2);expect(gate.wood).toBe(970);
 await page.keyboard.press('Control+s');await page.reload();await page.evaluate(()=>window.addEventListener('click',()=>window.dispatchEvent(new KeyboardEvent('keydown',{key:' '})),{once:true}));await page.getByRole('button',{name:'Continue saved game'}).click();await step(page,15.2);
 await page.evaluate(()=>{const d=(window as any).__rts;d.renderer.center({x:42,y:40});d.renderer.zoom=1;});await clickEntity(page,gate.id);await expect(page.locator('#selection-content h2')).toHaveText('Palisade Gate');await expect(page.locator('#selected-hp')).toHaveText('240 / 240');await page.getByRole('button',{name:'Lock gate',exact:true}).click();
 await page.keyboard.press('.');await clickPoint(page,44,40.5,'right');await step(page,8);expect(await page.evaluate(id=>(window as any).__rts.game.get(id).x,worker)).toBeLessThan(39);
 await page.keyboard.press('Control+s');await page.reload();await page.evaluate(()=>window.addEventListener('click',()=>window.dispatchEvent(new KeyboardEvent('keydown',{key:' '})),{once:true}));await page.getByRole('button',{name:'Continue saved game'}).click();await page.evaluate(()=>{const d=(window as any).__rts;d.renderer.center({x:42,y:40});d.renderer.zoom=1;});await clickEntity(page,gate.id);
 await page.getByRole('button',{name:'Unlock gate',exact:true}).click();await step(page,10);expect(await page.evaluate(id=>(window as any).__rts.game.get(id).x,worker)).toBeGreaterThan(41);
 await page.evaluate(()=>(window as any).__rts.game.completeResearch(1,'feudal'));await expect(page.locator('#selected-hp')).toHaveText('400 / 400');expect(errors).toEqual([]);
});

test('Shift+G builds a stone gate while an unmodified G still enters the garrison command',async({page})=>{
 await page.goto('/?test=1');await page.getByRole('button',{name:/^Single Player/}).click();await page.locator('#civilization').selectOption('britons');await page.getByRole('button',{name:'Begin your reign'}).click();await page.keyboard.press('Space');
 await page.evaluate(()=>{const d=(window as any).__rts,g=d.game;g.completeResearch(1,'feudal');const v=g.units(1).find((u:any)=>u.kind==='villager');d.select([v.id]);});
 await page.keyboard.press('g');await expect(page.locator('#placement-hint')).toContainText('garrison');await page.keyboard.press('Escape');await page.keyboard.press('Shift+g');await expect(page.locator('#placement-hint')).toContainText('Place gate');
 await page.keyboard.press('Escape');await page.keyboard.press('Shift+z');await expect(page.locator('#placement-hint')).toContainText('Place palisade gate');
});

test('phone technology trees show palisade gate artwork and Goth stone-gate restrictions',async({page})=>{
 await page.setViewportSize({width:390,height:844});await page.goto('/');await page.getByRole('button',{name:/^Technology Tree/}).click();await page.locator('#tree-civilization').selectOption('goths');await page.locator('#tree-building').selectOption('palisadeGate');
 const gate=page.locator('[data-node="building-palisadeGate"]');await expect(gate).not.toHaveClass(/unavailable/);await expect(gate).toContainText('30 wood');await gate.click();await expect(page.locator('#tree-info')).toContainText('Available in Dark Age');await expect(page.locator('#tree-info')).toContainText('cannot be converted');
 if(existsSync('public/de-ui/pack.json'))await expect(gate.locator('img.de-icon-image')).toHaveAttribute('src',/44\.png/);
 await page.locator('#tree-building').selectOption('gate');const stone=page.locator('[data-node="building-gate"]');await expect(stone).toHaveClass(/unavailable/);await stone.click();await expect(page.locator('#tree-info')).toContainText('Unavailable to Goths');
 await page.locator('#tree-civilization').selectOption('britons');await expect(stone).not.toHaveClass(/unavailable/);await stone.click();await expect(page.locator('#tree-info')).toContainText('Available in Feudal Age');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
