import { test, expect, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';

const step=async(page:Page,seconds:number)=>page.evaluate(seconds=>{for(let i=0;i<Math.round(seconds*10);i++)(window as any).__rts.game.tick(.1);},seconds);
async function begin(page:Page){
  await page.goto('/?test=1');await page.getByRole('button',{name:/^Single Player/}).click();await page.selectOption('#civilization','britons');await page.getByRole('button',{name:'Begin your reign'}).click();await page.keyboard.press('Space');
  return page.evaluate(()=>{const d=(window as any).__rts,g=d.game;g.aiEnabled=false;g.state.ai.nextThink=g.state.ai.nextRaid=g.state.fogTimer=1e9;g.state.units=[];g.state.nodes=[];g.state.terrain.fill(0);g.state.fog.fill(2);g.state.players[1].age=3;g.state.players[1].resources={food:2000,wood:2000,gold:2000,stone:2000};g.state.players[2].resources={food:1000,wood:1000,gold:1000,stone:1000};const market=g.addBuilding('market',1,32.5,32.5);g.rebuildGrid();d.renderer.center(market);d.select([market.id]);return market.id;});
}
async function select(page:Page,id:number){await page.evaluate(id=>{const d=(window as any).__rts;d.select([id]);d.renderer.center(d.game.get(id));},id);}
async function reloadSave(page:Page){await page.keyboard.press('Control+s');await page.reload();await page.evaluate(()=>window.addEventListener('click',()=>window.dispatchEvent(new KeyboardEvent('keydown',{key:' '})),{once:true}));await page.getByRole('button',{name:'Continue saved game'}).click();await page.evaluate(()=>{const g=(window as any).__rts.game;g.aiEnabled=false;g.state.fogTimer=1e9;});}
async function checkAmountControl(page:Page){
  const amount=page.getByLabel('Tribute amount');await expect(amount).toBeVisible();
  expect(await amount.evaluate(e=>{const r=e.getBoundingClientRect(),button=document.querySelector('[data-action="tribute"]')!.getBoundingClientRect();return r.bottom<=button.top&&document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===e;})).toBe(true);
}

test('Market tribute shows the full price, pays once and changes fees after paid saved Coinage and Banking research',async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));const market=await begin(page);
  await page.getByRole('button',{name:'Research',exact:true}).click();await expect(page.getByRole('button',{name:'Banking',exact:true})).toBeDisabled();
  const coinage=page.getByRole('button',{name:'Coinage',exact:true});if(existsSync('public/de-ui/pack.json'))await expect(coinage.locator('[data-ui-icon="tech:coinage"]')).toHaveClass(/de-icon-ready/);await coinage.click();
  await page.getByRole('button',{name:'Tribute',exact:true}).click();await expect(page.locator('.tribute-summary')).toContainText('Computer (Franks)');await expect(page.locator('.tribute-summary')).toContainText('30%');
  await checkAmountControl(page);await page.getByLabel('Tribute amount').click();await page.keyboard.press('Escape');
  const food=page.getByRole('button',{name:'Send 100 food',exact:true});await food.hover();await expect(page.locator('#command-tooltip')).toContainText('You pay 130 food');await food.click();
  await page.getByLabel('Tribute amount').selectOption('500');await page.getByRole('button',{name:'Send 500 wood',exact:true}).click();await step(page,35);await reloadSave(page);await step(page,35.1);await select(page,market);
  await page.getByRole('button',{name:'Tribute',exact:true}).click();await expect(page.locator('.tribute-summary')).toContainText('20%');await page.getByLabel('Tribute amount').selectOption('500');
  const gold=page.getByRole('button',{name:'Send 500 gold',exact:true});await gold.hover();await expect(page.locator('#command-tooltip')).toContainText('You pay 600 gold');await gold.click();
  await page.evaluate(()=>(window as any).__rts.game.completeResearch(1,'imperialAge'));await page.getByRole('button',{name:'Research',exact:true}).click();const banking=page.getByRole('button',{name:'Banking',exact:true});await expect(banking).toBeEnabled();if(existsSync('public/de-ui/pack.json'))await expect(banking.locator('[data-ui-icon="tech:banking"]')).toHaveClass(/de-icon-ready/);await banking.click();await step(page,70.1);
  await page.getByRole('button',{name:'Tribute',exact:true}).click();await expect(page.locator('.tribute-summary')).toContainText('0%');await page.getByRole('button',{name:'Send 500 stone',exact:true}).click();await reloadSave(page);
  const players=await page.evaluate(()=>(window as any).__rts.game.state.players);expect(players[1].resources).toEqual({food:1370,wood:1350,gold:1100,stone:1500});expect(players[2].resources).toEqual({food:1100,wood:1500,gold:1500,stone:1500});expect(players[1].techs).toEqual(expect.arrayContaining(['coinage','banking']));
  await select(page,market);await expect(page.getByRole('button',{name:'Buy 100 food',exact:true}).locator('.command-cost')).toContainText('130');expect(errors).toEqual([]);
});

test('phone tribute supports touch, affordability, native-icon fallbacks and the Banking prerequisite tree',async({browser})=>{
  const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true}),page=await context.newPage(),errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/de-ui/pack.json',route=>route.fulfill({status:404,body:'optional icons unavailable'}));
  try{
    await begin(page);await page.getByRole('button',{name:'Tribute',exact:true}).tap();await page.getByLabel('Tribute amount').selectOption('500');
    await checkAmountControl(page);await page.getByLabel('Tribute amount').tap();await page.keyboard.press('Escape');
    await page.evaluate(()=>{(window as any).__rts.game.state.players[1].resources.food=649.99;});await expect(page.getByRole('button',{name:'Send 500 food',exact:true})).toBeDisabled();
    await page.getByLabel('Tribute amount').selectOption('100');await page.evaluate(()=>{(window as any).__rts.game.state.players[1].resources.food=130;});await page.getByRole('button',{name:'Send 100 food',exact:true}).tap();await expect(page.getByRole('button',{name:'Send 100 food',exact:true})).toBeDisabled();
    await page.evaluate(()=>{const g=(window as any).__rts.game;g.completeResearch(1,'coinage');g.state.players[1].resources.wood=600;});await page.getByLabel('Tribute amount').selectOption('500');await expect(page.locator('.tribute-summary')).toContainText('20%');await page.getByRole('button',{name:'Send 500 wood',exact:true}).tap();
    expect(await page.evaluate(()=>(window as any).__rts.game.state.players[1].resources.wood)).toBe(0);expect(await page.evaluate(()=>(window as any).__rts.game.state.players[2].resources.wood)).toBe(1500);await expect(page.locator('#minimap')).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
    await page.getByRole('button',{name:'Tech tree',exact:true}).tap();await page.selectOption('#tree-building','market');await page.selectOption('#tree-civilization','goths');await page.locator('[data-node="tech-banking"]').tap();await expect(page.locator('#tree-info')).toContainText('Requires Coinage');await expect(page.locator('[data-node="tech-coinage"]')).not.toHaveClass(/unavailable/);expect(errors).toEqual([]);
  }finally{await context.close();}
});
