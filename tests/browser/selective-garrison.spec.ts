import {test,expect,type Page} from '@playwright/test';

async function begin(page:Page){
  await page.goto('/?test=1');await page.getByRole('button',{name:/^Single Player/}).click();await page.getByRole('button',{name:'Begin your reign'}).click();await page.keyboard.press('Space');
  await page.evaluate(()=>{const g=(window as any).__rts.game;g.aiEnabled=false;g.state.ai.nextThink=g.state.ai.nextRaid=g.state.fogTimer=1e9;g.state.units=[];g.state.nodes=[];g.state.terrain.fill(0);g.state.fog.fill(2);g.state.players[1].age=4;g.state.players[1].resources={food:1000,wood:1000,gold:1000,stone:1000};g.rebuildGrid();});
}
async function populate(page:Page,count=3){return page.evaluate(count=>{
  const d=(window as any).__rts,g=d.game,b=g.addBuilding('castle',1,40,40),ids:number[]=[];
  for(let i=0;i<count;i++){const u=g.addUnit(i===1?'knight':'militia',1,b.x,b.y);u.garrisonedIn=b.id;u.hp=i===0?5:u.maxHp;b.garrison.push(u.id);ids.push(u.id);}
  g.rebuildGrid();d.select([b.id]);d.renderer.center(b);return{id:b.id,ids};
},count);}
const portrait=(page:Page,id:number)=>page.locator(`#garrison-units [data-unit-id="${id}"]`);

test('garrison portraits track live health and upgrades, reject blocked exits, and release only the clicked unit',async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await begin(page);const f=await populate(page);
  await expect(page.locator('.garrison-unit')).toHaveCount(3);await expect(portrait(page,f.ids[0])).toHaveAttribute('data-health','low');await expect(portrait(page,f.ids[0])).toHaveAccessibleName(/^Release Militia: 5 \/ /);
  await page.getByRole('button',{name:'Train longbowman',exact:true}).click();
  for(const viewport of [{width:1440,height:900},{width:640,height:900},{width:844,height:390}]){
    await page.setViewportSize(viewport);await expect.poll(()=>page.evaluate(()=>{const content=document.querySelector('#selection-content')!.getBoundingClientRect(),stats=document.querySelector('.combat-stats')!.getBoundingClientRect(),portraits=document.querySelector('#garrison-units')!.getBoundingClientRect();return stats.top>=content.top&&stats.bottom<=content.bottom&&portraits.top>=content.bottom;})).toBe(true);
  }
  await page.setViewportSize({width:1440,height:900});await page.locator('.queue-item').click();
  await page.evaluate(id=>{const g=(window as any).__rts.game;g.get(id).hp=32;g.completeResearch(1,'manAtArms');},f.ids[0]);
  await expect(portrait(page,f.ids[0])).toHaveAccessibleName(/^Release Man-at-Arms:/);await expect(portrait(page,f.ids[0])).toHaveAttribute('data-health','high');
  const hp=await page.evaluate(id=>(window as any).__rts.game.get(id).hp,f.ids[0]);await expect(portrait(page,f.ids[0]).getByRole('meter')).toHaveAttribute('aria-valuenow',String(Math.ceil(hp)));
  await page.evaluate(()=>{const g=(window as any).__rts.game;for(let y=37;y<=42;y++)for(let x=37;x<=42;x++)g.state.terrain[y*g.state.size+x]=2;g.rebuildGrid();});
  await portrait(page,f.ids[1]).click();await expect(page.locator('#toast')).toContainText('no clear exit');await expect(page.locator('.garrison-unit')).toHaveCount(3);
  await page.evaluate(()=>{const g=(window as any).__rts.game;g.state.terrain.fill(0);g.rebuildGrid();});await portrait(page,f.ids[1]).focus();await page.keyboard.press('Enter');
  await expect(page.locator('.garrison-unit')).toHaveCount(2);expect(await page.evaluate(f=>{const g=(window as any).__rts.game;return{held:g.get(f.id).garrison,inside:g.get(f.ids[1]).garrisonedIn,resources:g.state.players[1].resources};},f)).toEqual({held:[f.ids[0],f.ids[2]],inside:null,resources:{food:1000,wood:1000,gold:1000,stone:1000}});
  await page.getByRole('button',{name:'Ungarrison (2)',exact:true}).click();await expect(page.locator('#garrison-units')).toBeEmpty();expect(errors).toEqual([]);
});

test('phone portraits scroll through a full Castle beside paid production, preserve partial release on reload and hide enemy occupants',async({browser})=>{
  const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true}),page=await context.newPage(),errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  try{await begin(page);const f=await populate(page,20);await page.getByRole('button',{name:'Train longbowman',exact:true}).tap();
    await expect(page.locator('.garrison-unit')).toHaveCount(20);await expect(page.locator('.queue-item')).toHaveCount(1);await expect(page.locator('#minimap')).toBeVisible();
    const layout=await page.evaluate(()=>{const row=document.querySelector('.garrison-portraits')!,panel=document.querySelector('.selection-panel')!.getBoundingClientRect(),queue=document.querySelector('.queue-item')!.getBoundingClientRect(),last=row.lastElementChild!.getBoundingClientRect();return{scrolls:row.scrollWidth>row.clientWidth,overflow:document.documentElement.scrollWidth>innerWidth,queueInside:queue.top>=panel.top&&queue.bottom<=panel.bottom,rowInside:last.top>=panel.top&&last.bottom<=panel.bottom};});expect(layout).toEqual({scrolls:true,overflow:false,queueInside:true,rowInside:true});
    const last=f.ids.at(-1)!;await portrait(page,last).scrollIntoViewIfNeeded();await portrait(page,last).tap();await expect(page.locator('.garrison-unit')).toHaveCount(19);
    const before=await page.evaluate(id=>{const g=(window as any).__rts.game;return{held:g.get(id).garrison,queue:g.get(id).queue,resources:g.state.players[1].resources};},f.id);
    await page.keyboard.press('Control+s');await page.reload();await page.evaluate(()=>window.addEventListener('click',()=>window.dispatchEvent(new KeyboardEvent('keydown',{key:' '})),{once:true}));await page.getByRole('button',{name:'Continue saved game'}).click();await page.evaluate(id=>{const d=(window as any).__rts;d.select([id]);d.renderer.center(d.game.get(id));},f.id);
    await expect(page.locator('.garrison-unit')).toHaveCount(19);expect(await page.evaluate(id=>{const g=(window as any).__rts.game;return{held:g.get(id).garrison,queue:g.get(id).queue,resources:g.state.players[1].resources};},f.id)).toEqual(before);expect(await page.evaluate(id=>(window as any).__rts.game.get(id).garrisonedIn,last)).toBeNull();
    await page.evaluate(()=>{const d=(window as any).__rts,g=d.game,b=g.addBuilding('castle',2,50,40),u=g.addUnit('militia',2,50,40);u.garrisonedIn=b.id;b.garrison.push(u.id);g.state.fog.fill(2);d.select([b.id]);});await expect(page.locator('#garrison-units')).toBeEmpty();expect(errors).toEqual([]);
  }finally{await context.close();}
});

test('land carrier portraits work with fallback artwork and preserve other passengers and their health',async({page})=>{
  await page.route('**/de-ui/**',route=>route.fulfill({status:404,body:''}));await begin(page);
  const f=await page.evaluate(()=>{const d=(window as any).__rts,g=d.game,ram=g.addUnit('ram',1,40.5,40.5),ids:number[]=[];for(let i=0;i<3;i++){const u=g.addUnit('militia',1,ram.x,ram.y);u.garrisonedIn=ram.id;u.hp=10+i*10;ram.cargo.push(u.id);ids.push(u.id);}d.select([ram.id]);d.renderer.center(ram);return{id:ram.id,ids};});
  await expect(page.locator('.garrison-unit')).toHaveCount(3);await expect(portrait(page,f.ids[1]).locator('svg')).toBeVisible();await portrait(page,f.ids[1]).click();await expect(page.locator('.garrison-unit')).toHaveCount(2);
  expect(await page.evaluate(f=>{const g=(window as any).__rts.game;return{cargo:g.get(f.id).cargo,health:f.ids.map(id=>g.get(id).hp),inside:g.get(f.ids[1]).garrisonedIn};},f)).toEqual({cargo:[f.ids[0],f.ids[2]],health:[10,20,30],inside:null});
});
