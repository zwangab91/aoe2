import {test,expect,type Page} from '@playwright/test';
import {existsSync,readFileSync} from 'node:fs';

async function begin(page:Page){
 await page.goto('/?test=1');await page.getByRole('button',{name:/^Single Player/}).click();await page.getByRole('button',{name:'Begin your reign'}).click();await page.keyboard.press('Space');
 await page.evaluate(()=>{const d=(window as any).__rts,g=d.game;g.aiEnabled=false;g.state.ai.nextThink=g.state.ai.nextRaid=g.state.fogTimer=1e9;g.state.nodes=[];g.state.units=[];g.state.terrain.fill(0);g.state.players[1].age=4;g.state.players[1].resources={food:2000,wood:2000,gold:2000,stone:2000};g.state.fog.fill(2);g.rebuildGrid();d.renderer.center({x:30,y:30});});
}
async function choose(page:Page,id:number,touch=false){
 const point=await page.evaluate(async id=>{const d=(window as any).__rts,b=d.game.get(id),r=d.renderer;r.center(b);await r.assets.ready;r.buildingSprite(b,d.game);await r.assets.settle();await new Promise(requestAnimationFrame);const s=r.buildingSprite(b,d.game),bytes=s.getContext('2d').getImageData(0,0,512,512).data,p=r.worldToScreen(b.x,b.y);
  for(let y=200;y<450;y+=4)for(let x=100;x<410;x+=4)if(bytes[(y*512+x)*4+3]>100&&r.hitTest(d.game,p.x+x-256,p.y+y-384)?.id===id)return{x:p.x+x-256,y:p.y+y-384};throw Error('No selectable construction pixels');
 },id),box=await page.locator('#world').boundingBox();if(!box)throw Error('No battlefield');if(touch)await page.touchscreen.tap(box.x+point.x,box.y+point.y);else await page.mouse.click(box.x+point.x,box.y+point.y);
}
async function continueSave(page:Page){await page.keyboard.press('Control+s');await page.reload();await page.evaluate(()=>window.addEventListener('click',()=>window.dispatchEvent(new KeyboardEvent('keydown',{key:' '})),{once:true}));await page.getByRole('button',{name:'Continue saved game'}).click();await page.evaluate(()=>{const g=(window as any).__rts.game;g.aiEnabled=false;g.state.ai.nextThink=g.state.ai.nextRaid=g.state.fogTimer=1e9;});}

test('native construction stages match the pinned atlas, stay selectable, and replace their cache at completion',async({page})=>{
 test.skip(!existsSync('public/de-assets/pack.json'),'Optional local artwork is not installed');test.setTimeout(90_000);await begin(page);
 const kinds=['barracks','archery','stable','castle','market','siegeWorkshop','tower','bombardTower','miningCamp'];
 for(const kind of kinds){
  const id=await page.evaluate(kind=>{const d=(window as any).__rts;d.game.state.buildings=d.game.state.buildings.filter((b:any)=>b.kind==='townCenter');const b=d.game.addBuilding(kind,1,30,30);b.progress=.1;d.game.rebuildGrid();return b.id;},kind);
  const pictures:number[]=[];
  for(const [stage,progress] of [[0,.1],[1,.4],[2,.8]]){
   const result=await page.evaluate(async({id,stage,progress})=>{const d=(window as any).__rts,r=d.renderer,b=d.game.get(id);b.progress=progress;await r.assets.ready;r.buildingSprite(b,d.game);await r.assets.settle();await new Promise(requestAnimationFrame);const actual=r.buildingSprite(b,d.game),p=r.assets.pack.construction,entry=p.buildings[b.kind],image=new Image();image.src=r.assets.base+entry.image;await image.decode();const expected=document.createElement('canvas');expected.width=expected.height=512;const c=expected.getContext('2d')!,[x,y,w,h,ax,ay]=entry.frames[stage],k=64/p.tilePx;c.translate(256,384);c.drawImage(image,x,y,w,h,-ax*k,-ay*k,w*k,h*k);const a=actual.getContext('2d').getImageData(0,0,512,512).data,e=c.getImageData(0,0,512,512).data;return{same:a.every((v:number,i:number)=>v===e[i]),pixels:a.filter((_:number,i:number)=>i%4===3&&a[i]>0).length,differences:a.reduce((n:number,v:number,i:number)=>n+(v!==e[i]?1:0),0),maxDifference:a.reduce((n:number,v:number,i:number)=>Math.max(n,Math.abs(v-e[i])),0),picture:a.reduce((h:number,v:number)=>Math.imul(h^v,16777619),2166136261)>>>0};},{id,stage,progress});
   expect({same:result.same,differences:result.differences,maxDifference:result.maxDifference},`${kind} stage ${stage}`).toEqual({same:true,differences:0,maxDifference:0});expect(result.pixels).toBeGreaterThan(500);pictures.push(result.picture);await choose(page,id);await expect(page.locator('#selected-status')).toContainText('Constructing');
  }
  expect(new Set(pictures).size).toBe(3);
  const complete=await page.evaluate(async id=>{const d=(window as any).__rts,b=d.game.get(id);b.progress=1;d.renderer.buildingSprite(b,d.game);await d.renderer.assets.settle();await new Promise(requestAnimationFrame);return d.renderer.buildingSprite(b,d.game).getContext('2d').getImageData(0,0,512,512).data.reduce((h:number,v:number)=>Math.imul(h^v,16777619),2166136261)>>>0;},id);expect(pictures).not.toContain(complete);await choose(page,id);await expect(page.locator('#selected-status')).not.toContainText('Constructing');
 }
});

test('a phone builds and resumes a paid Castle with usable original scaffolding when a legacy pack has no construction artwork',async({browser})=>{
 const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true}),page=await context.newPage(),errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/de-assets/pack.json',route=>{if(!existsSync('public/de-assets/pack.json'))return route.fulfill({status:404,body:'No optional pack'});const pack=JSON.parse(readFileSync('public/de-assets/pack.json','utf8'));delete pack.construction;return route.fulfill({json:pack});});
 try{
  await begin(page);await page.evaluate(()=>{const d=(window as any).__rts,w=d.game.addUnit('villager',1,33.5,30.5);d.select([w.id]);});await page.getByRole('button',{name:'Castle',exact:true}).tap();const p=await page.evaluate(()=>(window as any).__rts.renderer.worldToScreen(30,30)),box=await page.locator('#world').boundingBox();if(!box)throw Error('No battlefield');await page.touchscreen.tap(box.x+p.x,box.y+p.y);
  const id=await page.evaluate(()=>{const g=(window as any).__rts.game;for(let i=0;i<80;i++)g.tick(.1);return g.state.buildings.find((b:any)=>b.kind==='castle').id;});await choose(page,id,true);await expect(page.locator('#selection-content h2')).toHaveText('Castle');await expect(page.locator('#selected-status')).toContainText('Constructing');expect(await page.evaluate(()=>(window as any).__rts.game.state.players[1].resources.stone)).toBe(1350);
  const before=await page.evaluate(id=>(window as any).__rts.game.get(id).progress,id);expect(before).toBeGreaterThan(0);expect(before).toBeLessThan(1);await continueSave(page);expect(await page.evaluate(id=>(window as any).__rts.game.get(id).progress,id)).toBe(before);await choose(page,id,true);
  await page.evaluate(()=>{const g=(window as any).__rts.game;for(let i=0;i<2500;i++)g.tick(.1);});await expect(page.locator('#selected-status')).not.toContainText('Constructing');expect(await page.evaluate(id=>(window as any).__rts.game.get(id).progress,id)).toBe(1);expect(await page.evaluate(()=>(window as any).__rts.game.state.players[1].resources.stone)).toBe(1350);expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);expect(errors).toEqual([]);
 }finally{await context.close();}
});

test('fog remembers the observed construction stage through hidden completion and Save/Continue',async({page})=>{
 await begin(page);
 const ids=await page.evaluate(async()=>{const d=(window as any).__rts,g=d.game;g.state.fog.fill(0);const b=g.addBuilding('castle',2,70,70);b.progress=.4;const scout=g.addUnit('scout',1,66.5,70.5);g.rebuildGrid();g.updateFog();d.renderer.center(b);d.renderer.buildingSprite(b,g);await d.renderer.assets.settle();await new Promise(requestAnimationFrame);scout.x=scout.y=10.5;g.updateFog();return{building:b.id,scout:scout.id};});
 const snapshot=()=>page.evaluate(async id=>{const d=(window as any).__rts,m=d.game.state.rememberedBuildings.find((b:any)=>b.id===id);await d.renderer.assets.ready;d.renderer.buildingSprite(m,d.game);await d.renderer.assets.settle();await new Promise(requestAnimationFrame);return{progress:m.progress,picture:d.renderer.buildingSprite(m,d.game).getContext('2d').getImageData(0,0,512,512).data.reduce((h:number,v:number)=>Math.imul(h^v,16777619),2166136261)>>>0};},ids.building);
 const before=await snapshot();expect(before.progress).toBe(.4);await page.evaluate(id=>{const g=(window as any).__rts.game;g.get(id).progress=1;g.updateFog();},ids.building);expect(await snapshot()).toEqual(before);await continueSave(page);expect(await snapshot()).toEqual(before);
 await page.evaluate(({building,scout})=>{const d=(window as any).__rts,s=d.game.get(scout);s.x=66.5;s.y=70.5;d.game.updateFog();d.renderer.center(d.game.get(building));},ids);await choose(page,ids.building);await expect(page.locator('#selected-status')).not.toContainText('Constructing');expect((await snapshot()).progress).toBe(1);expect((await snapshot()).picture).not.toBe(before.picture);
});
