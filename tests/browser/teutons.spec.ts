import {test,expect,type Page} from '@playwright/test';

async function begin(page:Page){
 await page.goto('/?test=1');await page.getByRole('button',{name:/^Single Player/}).click();await page.locator('#civilization').selectOption('teutons');await page.getByRole('button',{name:'Begin your reign'}).click();await page.keyboard.press('Space');
 return page.evaluate(()=>{const d=(window as any).__rts,g=d.game;g.aiEnabled=false;g.state.ai.nextThink=g.state.ai.nextRaid=g.state.fogTimer=1e9;g.state.units=[];g.state.nodes=[];g.state.terrain.fill(0);g.state.fog.fill(2);g.state.opponentView.fog.fill(2);g.completeResearch(1,'imperialAge');g.state.players[1].resources={food:10000,wood:10000,gold:10000,stone:10000};
  const castle=g.addBuilding('castle',1,42,42),town=g.addBuilding('townCenter',1,50,42),ram=g.addUnit('ram',1,44,46);for(let i=0;i<6;i++)g.addBuilding('house',1,20+i*3,20);const unit=g.addUnit('teutonicKnight',1,45,44);unit.hp=70;unit.stance='noAttack';g.rebuildGrid();d.select([castle.id]);d.renderer.center(castle);return{castle:castle.id,town:town.id,ram:ram.id,unit:unit.id};
 });
}
const advance=(page:Page,seconds:number)=>page.evaluate(seconds=>{const g=(window as any).__rts.game;for(let i=0;i<Math.round(seconds*10);i++)g.tick(.1);},seconds);

test('Teuton Castle controls charge for native production and unique research, restore a queue, and expose the upgraded statistics',async({page})=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));const f=await begin(page);
 await page.getByRole('button',{name:'Train teutonic knight',exact:true}).click();await advance(page,12);await page.getByRole('button',{name:'Research',exact:true}).click();await page.getByRole('button',{name:'Elite Teutonic Knight',exact:true}).click();await advance(page,20);await page.keyboard.press('Control+s');await page.reload();
 await page.evaluate(()=>window.addEventListener('click',()=>window.dispatchEvent(new KeyboardEvent('keydown',{key:' '})),{once:true}));await page.getByRole('button',{name:'Continue saved game'}).click();await advance(page,30);
 await page.evaluate(id=>{const d=(window as any).__rts;d.select([id]);d.renderer.center(d.game.get(id));},f.castle);await page.getByRole('button',{name:'Research',exact:true}).click();await page.getByRole('button',{name:'Ironclad',exact:true}).click();await advance(page,60);await page.getByRole('button',{name:'Crenellations',exact:true}).click();await advance(page,60);
 const state=await page.evaluate(f=>{const g=(window as any).__rts.game;return{techs:g.state.players[1].techs,resources:g.state.players[1].resources,army:g.units(1).filter((u:any)=>u.kind==='eliteTeutonicKnight').length,hp:g.get(f.unit).hp};},f);expect(state.techs).toEqual(expect.arrayContaining(['eliteTeutonicKnight','ironclad','crenellations','murderHoles','herbalMedicine']));expect(state.resources).toEqual({food:8365,wood:9600,gold:9120,stone:9600});expect(state.army).toBe(2);expect(state.hp).toBe(90);
 await page.evaluate(id=>(window as any).__rts.select([id]),f.unit);await expect(page.locator('#selection-content h2')).toHaveText('Elite Teutonic Knight');await expect(page.locator('.combat-stats')).toContainText('10/2');await expect(page.locator('#selection-content')).toContainText('90 / 110');
 await page.evaluate(id=>(window as any).__rts.select([id]),f.ram);await expect(page.locator('.combat-stats')).toContainText('1/180');expect(errors).toEqual([]);
});

test('a phone Teuton Town Center shows all 25 portraits, its true production capacity and saved selective release',async({browser})=>{
 const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true}),page=await context.newPage();try{const f=await begin(page);const ids=await page.evaluate(id=>{const d=(window as any).__rts,g=d.game,b=g.get(id),ids=[];for(let i=0;i<25;i++){const u=g.addUnit('villager',1,b.x,b.y);u.hp=20;u.garrisonedIn=b.id;b.garrison.push(u.id);ids.push(u.id);}d.select([id]);return ids;},f.town);
 await expect(page.locator('.garrison-unit')).toHaveCount(25);await expect(page.locator('.garrison-label')).toContainText('25 / 25');await page.getByRole('button',{name:'Production',exact:true}).click();await expect(page.getByRole('button',{name:'Train inside',exact:true})).toHaveAttribute('data-description',/25 units/);
 const last=page.locator(`#garrison-units [data-unit-id="${ids.at(-1)}"]`);await last.scrollIntoViewIfNeeded();await last.tap();await expect(page.locator('.garrison-unit')).toHaveCount(24);await page.keyboard.press('Control+s');await page.reload();await page.getByRole('button',{name:'Continue saved game'}).click();await page.keyboard.press('Space');await page.evaluate(id=>(window as any).__rts.select([id]),f.town);await expect(page.locator('.garrison-label')).toContainText('24 / 25');await expect(page.locator('#minimap')).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
 }finally{await context.close();}
});

test('the phone technology tree offers Teutons with native unique branches and unavailable cavalry upgrades',async({page})=>{
 await page.setViewportSize({width:390,height:844});await page.goto('/');await page.getByRole('button',{name:/^Technology Tree/}).click();await page.locator('#tree-civilization').selectOption('teutons');await expect(page.locator('.civilization-bonuses')).toContainText('40% less');await page.locator('#tree-building').selectOption('castle');
 await expect(page.getByRole('button',{name:/^Teutonic Knight/})).toBeVisible();await expect(page.getByRole('button',{name:/^Ironclad/})).toBeAttached();await expect(page.getByRole('button',{name:/^Crenellations/})).toBeAttached();await page.locator('#tree-building').selectOption('stable');
 const light=page.getByRole('button',{name:/^Light Cavalry/});await expect(light).toHaveClass(/unavailable/);expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
});
