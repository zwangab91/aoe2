import { test,expect,type Page } from '@playwright/test';
import { existsSync } from 'node:fs';
const step=async(page:Page,s:number)=>page.evaluate(s=>{for(let i=0;i<Math.round(s*10);i++)(window as any).__rts.game.tick(.1);},s);
async function clickEntity(page:Page,id:number,button:'left'|'right'='left'){
 const point=await page.evaluate(id=>{const d=(window as any).__rts,e=d.game.get(id),p=d.renderer.worldToScreen(e.x,e.y);
  for(let y=-65;y<=10;y+=5)for(let x=-15;x<=15;x+=5)if(d.renderer.hitTest(d.game,p.x+x,p.y+y)?.id===id)return{x:p.x+x,y:p.y+y};throw Error('No sprite hit for '+id);},id);
 const box=await page.locator('#world').boundingBox();if(!box)throw Error('Missing battlefield');await page.mouse.click(box.x+point.x,box.y+point.y,{button});
}
async function begin(page:Page){
 await page.goto('/?test=1');await page.getByRole('button',{name:/^Single Player/}).click();await page.locator('#civilization').selectOption('japanese');
 await page.getByRole('button',{name:'Begin your reign'}).click();await page.keyboard.press('Space');
 return page.evaluate(()=>{const d=(window as any).__rts,g=d.game;g.state.ai.nextThink=g.state.ai.nextRaid=g.state.fogTimer=1e9;g.state.units=[];g.state.nodes=[];g.state.terrain.fill(0);g.state.fog.fill(2);g.state.opponentView.fog.fill(2);
  g.state.players[1].resources={food:10000,wood:10000,gold:10000,stone:10000};g.completeResearch(1,'castleAge');const castle=g.addBuilding('castle',1,34,40);g.addBuilding('house',1,26,44);g.rebuildGrid();d.renderer.center({x:42,y:40});d.renderer.zoom=1;d.select([castle.id]);return castle.id;});
}

test('Japanese Samurai buttons, E shortcut, charged canvas approach, saved combat and elite research remain playable',async({page})=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));const castle=await begin(page);
 const train=page.getByRole('button',{name:'Train samurai',exact:true});await train.click();await page.keyboard.press('e');await step(page,18.1);
 const ids=await page.evaluate(()=>{const d=(window as any).__rts,g=d.game,units=g.units(1);for(const u of units)u.stance='noAttack';Object.assign(units[0],{x:40.5,y:40.5});Object.assign(units[1],{x:36,y:44});const target=g.addUnit('jaguarWarrior',2,45.5,40.5);target.stance='noAttack';g.addBuilding('outpost',1,44.5,35.5);g.rebuildGrid();g.updateFog();return{unit:units[0].id,target:target.id};});
 await clickEntity(page,ids.unit);await expect(page.locator('#selection-content h2')).toHaveText('Samurai');await expect(page.locator('#selected-status')).toContainText('Charge ready');
 if(existsSync('public/de-ui/pack.json'))await expect(page.locator('#selection-content img.de-icon-image').first()).toHaveAttribute('src',/44\.png/);
 await clickEntity(page,ids.target,'right');await step(page,2);expect(await page.evaluate(id=>(window as any).__rts.game.get(id).x,ids.unit)).toBeCloseTo(43,6);
 await page.keyboard.press('Control+s');await page.reload();await page.evaluate(()=>window.addEventListener('click',()=>window.dispatchEvent(new KeyboardEvent('keydown',{key:' '})),{once:true}));await page.getByRole('button',{name:'Continue saved game'}).click();await step(page,3);
 expect(await page.evaluate(id=>(window as any).__rts.game.get(id).hp,ids.target)).toBe(45);
 await page.evaluate(id=>{const d=(window as any).__rts,g=d.game,u=g.get(id);g.setOrder(u,{type:'idle'});d.renderer.center({x:42,y:40});},ids.unit);await clickEntity(page,ids.unit);
 await expect(page.locator('#selected-status')).toContainText(/Charge \d+%/);await step(page,30);await expect(page.locator('#selected-status')).toContainText('Charge ready');
 await clickEntity(page,castle);await page.getByRole('button',{name:'Research',exact:true}).click();const elite=page.getByRole('button',{name:'Elite Samurai',exact:true});await expect(elite).toBeDisabled();await page.evaluate(()=>(window as any).__rts.game.completeResearch(1,'imperialAge'));await elite.click();await step(page,60.1);
 expect(await page.evaluate(()=>(window as any).__rts.game.units(1).filter((u:any)=>u.kind==='eliteSamurai').length)).toBe(2);expect(await page.evaluate(()=>(window as any).__rts.game.state.players[1].resources)).toEqual({food:9160,wood:10000,gold:9290,stone:10000});
 await clickEntity(page,ids.unit);await expect(page.locator('#selection-content h2')).toHaveText('Elite Samurai');await expect(page.locator('#selected-hp')).toHaveText('80 / 80');
 if(existsSync('public/de-assets/pack.json')){await expect.poll(()=>page.evaluate(()=>(window as any).__rts.renderer.assets.stats.unitDraws)).toBeGreaterThan(0);expect(await page.evaluate(()=>(window as any).__rts.renderer.assets.failedCount)).toBe(0);}
 expect(errors).toEqual([]);
});

test('Yasama changes the visible tower volley and Kataparuto changes deployment controls and timing',async({page})=>{
 const castle=await begin(page);const ids=await page.evaluate(()=>{const d=(window as any).__rts,g=d.game,tower=g.addBuilding('tower',1,42.5,40.5),enemy=g.addUnit('knight',2,46.5,40.5),treb=g.addUnit('trebuchet',1,41.5,44.5);enemy.hp=enemy.maxHp=1000;enemy.stance='noAttack';treb.stance='noAttack';g.rebuildGrid();g.updateFog();return{tower:tower.id,treb:treb.id};});
 await page.getByRole('button',{name:'Research',exact:true}).click();await page.getByRole('button',{name:'Yasama',exact:true}).click();await step(page,40.1);
 await clickEntity(page,ids.tower);await expect(page.locator('#selected-projectiles')).toHaveText('3');
 await clickEntity(page,castle);await page.getByRole('button',{name:'Research',exact:true}).click();const kata=page.getByRole('button',{name:'Kataparuto',exact:true});await expect(kata).toBeDisabled();await page.evaluate(()=>(window as any).__rts.game.completeResearch(1,'imperialAge'));await kata.click();await step(page,60.1);
 await clickEntity(page,ids.treb);const deploy=page.getByRole('button',{name:'Deploy',exact:true});await deploy.hover();await expect(page.locator('#command-tooltip')).toContainText('1.25 seconds');await deploy.click();await step(page,.6);await expect(page.locator('#selected-status')).toContainText('48%');await step(page,.7);
 await expect(page.getByRole('button',{name:'Pack',exact:true})).toBeEnabled();expect(await page.evaluate(id=>(window as any).__rts.game.get(id).packed,ids.treb)).toBe(false);await page.getByRole('button',{name:'Pack',exact:true}).click();await step(page,1.3);await expect(deploy).toBeEnabled();
 expect(await page.evaluate(()=>(window as any).__rts.game.state.players[1].resources)).toEqual({food:9700,wood:9150,gold:9700,stone:10000});
});

test('the Japanese phone tree shows native Samurai portraits, unique research and current cavalry exclusions',async({page})=>{
 await page.setViewportSize({width:390,height:844});await page.goto('/');await page.getByRole('button',{name:/^Technology Tree/}).click();await page.locator('#tree-civilization').selectOption('japanese');await page.locator('#tree-building').selectOption('castle');
 const samurai=page.locator('[data-node="unit-samurai"]'),elite=page.locator('[data-node="tech-eliteSamurai"]');await expect(samurai).not.toHaveClass(/unavailable/);await expect(elite).toHaveAttribute('data-parents','unit-samurai');await samurai.click();await expect(page.locator('#tree-info')).toContainText('Recharges in 30 seconds');
 if(existsSync('public/de-ui/pack.json')){await expect(samurai.locator('img.de-icon-image')).toHaveAttribute('src',/44\.png/);await expect(elite.locator('img.de-icon-image')).toHaveAttribute('src',/483\.png/);}
 for(const tech of ['yasama','kataparuto'])await expect(page.locator(`[data-node="tech-${tech}"]`)).not.toHaveClass(/unavailable/);
 await page.locator('#tree-building').selectOption('stable');await expect(page.locator('[data-node="tech-paladin"]')).toHaveClass(/unavailable/);await expect(page.locator('[data-node="tech-hussar"]')).toHaveClass(/unavailable/);
 await page.locator('#tree-civilization').selectOption('britons');await page.locator('#tree-building').selectOption('castle');await expect(samurai).toHaveCount(0);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
