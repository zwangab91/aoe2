import { test,expect,type Page } from '@playwright/test';
const step=async(page:Page,s:number)=>page.evaluate(s=>{for(let i=0;i<Math.round(s*10);i++)(window as any).__rts.game.tick(.1);},s);
async function clickEntity(page:Page,id:number,button:'left'|'right'='left'){
  const point=await page.evaluate(id=>{const d=(window as any).__rts,e=d.game.get(id),p=d.renderer.worldToScreen(e.x,e.y);
    for(let y=-65;y<=10;y+=5)for(let x=-15;x<=15;x+=5)if(d.renderer.hitTest(d.game,p.x+x,p.y+y)?.id===id)return{x:p.x+x,y:p.y+y};throw Error('No sprite hit for '+id);},id);
  const box=await page.locator('#world').boundingBox();if(!box)throw Error('Missing battlefield');await page.mouse.click(box.x+point.x,box.y+point.y,{button});
}

test('a canvas conversion unlocks captured-Stable Xolotl buttons and hotkeys, with paid production continued from a save',async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/?test=1');await page.getByRole('button',{name:/^Single Player/}).click();await page.locator('#civilization').selectOption('aztecs');
  await page.getByRole('button',{name:'Begin your reign'}).click();await page.keyboard.press('Space');
  const ids=await page.evaluate(()=>{const d=(window as any).__rts,g=d.game;g.state.ai.nextThink=g.state.ai.nextRaid=g.state.fogTimer=1e9;
    g.state.units=[];g.state.nodes=[];g.state.terrain.fill(0);g.state.fog.fill(2);g.state.opponentView.fog.fill(2);
    g.state.players[1].resources={food:10000,wood:10000,gold:10000,stone:10000};g.completeResearch(1,'castleAge');g.completeResearch(1,'redemption');
    const stable=g.addBuilding('stable',2,44.5,40.5),monk=g.addUnit('monk',1,40,40.5);g.addBuilding('house',1,36,35);g.rebuildGrid();d.renderer.center(stable);d.renderer.zoom=1;
    return{stable:stable.id,monk:monk.id};});
  await clickEntity(page,ids.monk);await clickEntity(page,ids.stable,'right');await step(page,25);
  expect(await page.evaluate(id=>(window as any).__rts.game.get(id).owner,ids.stable)).toBe(1);
  await clickEntity(page,ids.stable);const train=page.getByRole('button',{name:'Train xolotl warrior',exact:true});await expect(train).toBeEnabled();
  await expect(page.getByRole('button',{name:'Train knight',exact:true})).toHaveCount(0);
  await train.hover();await expect(page.locator('#command-tooltip')).toContainText('26.1s');await train.click();await page.keyboard.press('q');
  expect(await page.evaluate(id=>(window as any).__rts.game.get(id).queue.length,ids.stable)).toBe(2);
  await step(page,5);await page.keyboard.press('Control+s');await page.reload();
  await page.evaluate(()=>window.addEventListener('click',()=>window.dispatchEvent(new KeyboardEvent('keydown',{key:' '})),{once:true}));
  await page.getByRole('button',{name:'Continue saved game'}).click();await step(page,48);
  expect(await page.evaluate(()=>(window as any).__rts.game.units(1).filter((u:any)=>u.kind==='xolotlWarrior').length)).toBe(2);
  expect(await page.evaluate(()=>(window as any).__rts.game.state.players[1].resources)).toEqual({food:9880,wood:10000,gold:9850,stone:10000});
  await page.keyboard.press('z');const unit=await page.evaluate(()=>(window as any).__rts.game.units(1).find((u:any)=>u.kind==='xolotlWarrior').id);
  await page.locator(`[data-unit-id="${unit}"]`).click();await expect(page.locator('#selection-content h2')).toHaveText('Xolotl Warrior');await expect(page.locator('#selected-hp')).toHaveText('100 / 100');
  expect(errors).toEqual([]);
});

test('the phone tree explains the captured Stable condition and hides Xolotls from other civilizations',async({page})=>{
  await page.setViewportSize({width:390,height:844});await page.goto('/');await page.getByRole('button',{name:/^Technology Tree/}).click();
  await page.locator('#tree-building').selectOption('stable');await page.locator('#tree-civilization').selectOption('aztecs');
  const node=page.locator('[data-node="unit-xolotlWarrior"]');await expect(node).not.toHaveClass(/unavailable/);await expect(node).toContainText('Captured Stable');
  await node.click();await expect(page.locator('#tree-info')).toContainText('captured Stable');
  for(const civ of ['britons','franks','byzantines','spanish','celts','goths']){await page.locator('#tree-civilization').selectOption(civ);await expect(node).toHaveCount(0);}
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
