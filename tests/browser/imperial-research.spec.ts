import { test,expect,type Page } from '@playwright/test';
import { existsSync } from 'node:fs';
const step=async(page:Page,s:number)=>page.evaluate(s=>{for(let i=0;i<Math.round(s*10);i++)(window as any).__rts.game.tick(.1);},s);
async function begin(page:Page){
  await page.goto('/?test=1');await page.getByRole('button',{name:/^Single Player/}).click();await page.locator('#civilization').selectOption('japanese');await page.getByRole('button',{name:'Begin your reign'}).click();await page.keyboard.press('Space');
  return page.evaluate(()=>{const d=(window as any).__rts,g=d.game;g.aiEnabled=false;g.state.ai.nextThink=g.state.ai.nextRaid=g.state.fogTimer=1e9;g.state.units=[];g.state.nodes=[];g.state.terrain.fill(0);g.state.fog.fill(2);g.state.opponentView.fog.fill(2);g.state.players[1].resources={food:10000,wood:10000,gold:10000,stone:10000};g.state.players[1].age=3;
    const university=g.addBuilding('university',1,32.5,32.5),range=g.addBuilding('archery',1,37.5,32.5),tower=g.addBuilding('tower',1,40.5,40.5);tower.cooldown=1e9;g.rebuildGrid();d.renderer.center(university);d.select([university.id]);return{university:university.id,range:range.id,tower:tower.id};});
}
async function select(page:Page,id:number){await page.evaluate(id=>{const d=(window as any).__rts;d.select([id]);d.renderer.center(d.game.get(id));},id);}
async function reloadSave(page:Page){await page.keyboard.press('Control+s');await page.reload();await page.evaluate(()=>window.addEventListener('click',()=>window.dispatchEvent(new KeyboardEvent('keydown',{key:' '})),{once:true}));await page.getByRole('button',{name:'Continue saved game'}).click();await page.evaluate(()=>{const g=(window as any).__rts.game;g.aiEnabled=false;g.state.fogTimer=1e9;});}

test('University Arrowslits is Imperial-only, completes a paid saved queue, and changes successive tower attack values',async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));const ids=await begin(page);await page.getByRole('button',{name:'Research',exact:true}).click();const button=page.getByRole('button',{name:'Arrowslits',exact:true});await expect(button).toBeDisabled();
  await page.evaluate(()=>(window as any).__rts.game.completeResearch(1,'imperialAge'));await expect(button).toBeEnabled();await button.hover();await expect(page.locator('#command-tooltip')).toContainText('Guard Towers gain 2');
  if(existsSync('public/de-ui/pack.json'))await expect(button.locator('[data-ui-icon="tech:arrowslits"]')).toHaveClass(/de-icon-ready/);
  await button.click();await step(page,12);await reloadSave(page);await step(page,13.1);await select(page,ids.tower);await expect(page.locator('[title="Attack"]').first()).toHaveText('6');
  await page.evaluate(()=>(window as any).__rts.game.completeResearch(1,'guardTower'));await expect(page.locator('#selection-content h2')).toHaveText('Guard Tower');await expect(page.locator('[title="Attack"]').first()).toHaveText('9');
  await page.evaluate(()=>(window as any).__rts.game.completeResearch(1,'keep'));await expect(page.locator('[title="Attack"]').first()).toHaveText('11');expect(await page.evaluate(()=>(window as any).__rts.game.state.players[1].resources)).toEqual({food:9750,wood:9750,gold:10000,stone:10000});expect(errors).toEqual([]);
});

test('Archery Range Parthian Tactics updates mounted armor and a commanded saved projectile gains the spear counter',async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));const ids=await begin(page);await select(page,ids.range);await page.getByRole('button',{name:'Research',exact:true}).click();const button=page.getByRole('button',{name:'Parthian Tactics',exact:true});await expect(button).toBeDisabled();
  await page.evaluate(()=>(window as any).__rts.game.completeResearch(1,'imperialAge'));await expect(button).toBeEnabled();if(existsSync('public/de-ui/pack.json'))await expect(button.locator('[data-ui-icon="tech:parthianTactics"]')).toHaveClass(/de-icon-ready/);await button.click();await step(page,30);await reloadSave(page);await step(page,35.1);
  const combat=await page.evaluate(()=>{const d=(window as any).__rts,g=d.game;g.completeResearch(1,'thumbRing');const u=g.addUnit('cavalryArcher',1,48.5,40.5),target=g.addUnit('halberdier',2,52.5,40.5);u.stance=target.stance='noAttack';g.updateFog();d.select([u.id]);d.renderer.center({x:50.5,y:40.5});d.renderer.zoom=1;return{u:u.id,target:target.id};});
  await expect(page.locator('[title="Armor"]').first()).toHaveText('1/2');
  await page.evaluate(async()=>{const d=(window as any).__rts;await new Promise(requestAnimationFrame);await d.renderer.assets.settle();await new Promise(requestAnimationFrame);});
  const p=await page.evaluate(id=>{const d=(window as any).__rts,e=d.game.get(id),p=d.renderer.worldToScreen(e.x,e.y);for(let y=-60;y<=10;y+=3)for(let x=-15;x<=15;x+=3)if(d.renderer.hitTest(d.game,p.x+x,p.y+y)?.id===id)return{x:p.x+x,y:p.y+y};throw Error('Missing enemy hit');},combat.target),box=await page.locator('#world').boundingBox();if(!box)throw Error('No canvas');await page.mouse.click(box.x+p.x,box.y+p.y,{button:'right'});await step(page,1);
  const shots=await page.evaluate(id=>(window as any).__rts.game.state.projectiles.filter((p:any)=>p.sourceId===id),combat.u);expect(shots).toHaveLength(1);expect(shots[0].attacks[27]).toBe(4);await reloadSave(page);await step(page,1);
  expect(await page.evaluate(id=>(window as any).__rts.game.get(id).hp,combat.target)).toBe(50);expect(await page.evaluate(()=>(window as any).__rts.game.state.players[1].resources.gold)).toBe(9750);expect(errors).toEqual([]);
});

test('phone technology trees show Japanese Imperial research, unavailable Goth Arrowslits and unavailable foreign Parthian Tactics',async({page})=>{
  await page.setViewportSize({width:390,height:844});await begin(page);await page.getByRole('button',{name:'Tech tree',exact:true}).click();await page.locator('#tree-building').selectOption('university');const arrows=page.locator('[data-node="tech-arrowslits"]');await expect(arrows).not.toHaveClass(/unavailable/);await expect(arrows).toHaveAttribute('data-parents','');await arrows.click();await expect(page.locator('#tree-info')).toContainText('Keeps gain 3');
  await page.locator('#tree-civilization').selectOption('goths');await expect(arrows).toHaveClass(/unavailable/);await page.locator('#tree-building').selectOption('archery');const parthian=page.locator('[data-node="tech-parthianTactics"]');await expect(parthian).toHaveClass(/unavailable/);await page.locator('#tree-civilization').selectOption('japanese');await expect(parthian).not.toHaveClass(/unavailable/);await parthian.click();await expect(page.locator('#tree-info')).toContainText('Does not affect mounted gunpowder');expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
});
