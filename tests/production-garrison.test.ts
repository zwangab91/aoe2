import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game } from '../src/game/engine';
import { BUILDINGS } from '../src/game/data';
import { applyCommand } from '../src/game/commands';
import { canGarrisonKind, canHoldProduction, unitHasProducer } from '../src/game/rules';
import { playerView } from '../src/network/view';
import type { Building, BuildingKind, ResourceNode, Unit, UnitKind } from '../src/game/types';
const ref=JSON.parse(readFileSync(new URL('./fixtures/de-building-reference.json',import.meta.url),'utf8'));
const step=(g:Game,s:number)=>{for(let i=0;i<Math.ceil(s*10);i++)g.tick(.1);};
function field(){const g=new Game(803);g.aiEnabled=false;g.state.ai.nextThink=g.state.ai.nextRaid=g.state.fogTimer=1e9;g.state.units=[];g.state.nodes=[];g.state.terrain.fill(0);g.state.fog.fill(2);for(const owner of [1,2] as const){g.state.players[owner].age=4;g.state.players[owner].resources={food:10000,wood:10000,gold:10000,stone:10000};}g.addBuilding('castle',1,15,15);g.addBuilding('castle',2,80,80);g.rebuildGrid();return g;}
function hold(g:Game,b:Building){assert.equal(applyCommand(g,b.owner,{type:'command',ids:[b.id],point:{x:b.x,y:b.y},target:b.id}),null);}
function train(g:Game,b:Building,kind:UnitKind){const before=new Set(g.state.units.map(u=>u.id));assert.equal(g.train(b.id,kind),null);step(g,b.queue[0].duration+.1);const unit=g.state.units.find(u=>!before.has(u.id));assert.ok(unit);return unit;}
function perimeter(g:Game,b:Building,terrain:number){const half=BUILDINGS[b.kind].size/2;for(let y=Math.floor(b.y-half)-1;y<=b.y+half;y++)for(let x=Math.floor(b.x-half)-1;x<=b.x+half;x++)g.state.terrain[y*g.state.size+x]=terrain;g.rebuildGrid();}

test('production storage uses pinned DE capacities without admitting outside units to ordinary production buildings',()=>{
 const kinds:BuildingKind[]=['barracks','archery','stable','siegeWorkshop','market','monastery','dock','townCenter','castle'];
 for(const kind of kinds){assert.equal(BUILDINGS[kind].garrison,ref.buildings[kind].GarrisonCapacity,kind);assert.ok(canHoldProduction(kind));}
 for(const kind of ['barracks','archery','stable','siegeWorkshop','market','dock'] as const)for(const unit of ['villager','militia','knight','archer','monk','ram','fishingShip'] as const)assert.equal(canGarrisonKind(unit,kind),false,`${unit}/${kind}`);
 assert.equal(canGarrisonKind('knight','castle'),true);assert.equal(canGarrisonKind('militia','townCenter'),true);assert.equal(canHoldProduction('tower'),false);
});

test('paid recruits can stay inside all nine producers, including ships, siege and trade units, then leave into their own domain',()=>{
 for(const [kind,unit] of [['barracks','militia'],['archery','archer'],['stable','knight'],['siegeWorkshop','ram'],['market','tradeCart'],['monastery','monk'],['dock','fishingShip'],['townCenter','villager'],['castle','longbowman']] as [BuildingKind,UnitKind][]){
  const g=field(),b=g.addBuilding(kind,1,40,40);if(kind==='dock')perimeter(g,b,2);else g.rebuildGrid();hold(g,b);const before={...g.state.players[1].resources},cost=g.cost('unit',unit),u=train(g,b,unit);
  assert.equal(u.garrisonedIn,b.id,kind);assert.deepEqual(b.garrison,[u.id]);assert.equal(u.x,b.x);assert.equal(u.y,b.y);assert.equal(g.population(1),1);assert.equal(u.order.type,'idle');
  for(const [r,n] of Object.entries(cost))assert.equal(g.state.players[1].resources[r as keyof typeof cost],before[r as keyof typeof cost]-n!);
  g.ungarrison(b.id);assert.equal(u.garrisonedIn,null);assert.equal(b.garrison.length,0);assert.equal(u.order.type,'idle','self-rally must not send the released unit back inside');assert.equal(g.gridFor(u)[Math.floor(u.y)*g.state.size+Math.floor(u.x)],0);assert.equal(g.state.terrain[Math.floor(u.y)*g.state.size+Math.floor(u.x)],kind==='dock'?2:0);
 }
});

test('a full production garrison spawns outside, while a blocked paid queue resumes once without another charge',()=>{
 const g=field(),b=g.addBuilding('barracks',1,40.5,40.5);g.rebuildGrid();hold(g,b);
 for(let i=0;i<10;i++)train(g,b,'militia');assert.equal(b.garrison.length,10);
 const outside=train(g,b,'militia');assert.equal(outside.garrisonedIn,null);assert.equal(b.garrison.length,10);
 outside.x=20;outside.y=20;perimeter(g,b,2);assert.equal(g.train(b.id,'militia'),null);const food=g.state.players[1].resources.food;step(g,30);assert.equal(b.queue.length,1);assert.equal(b.queue[0].elapsed,b.queue[0].duration);assert.equal(g.population(1),11);
 const loaded=Game.deserialize(g.serialize()),saved=loaded.get(b.id) as Building;loaded.aiEnabled=false;perimeter(loaded,saved,0);step(loaded,.1);assert.equal(saved.queue.length,0);assert.equal(loaded.population(1),12);assert.equal(loaded.state.players[1].resources.food,food);step(loaded,1);assert.equal(loaded.population(1),12);
});

test('interior space allows training with blocked exits, but population still limits training and research continues inside',()=>{
 const g=field(),b=g.addBuilding('barracks',1,40.5,40.5);g.rebuildGrid();hold(g,b);perimeter(g,b,2);const u=train(g,b,'militia');assert.equal(u.garrisonedIn,b.id);
 assert.equal(g.train(b.id,'militia'),null);const pop=g.population(1),limit=g.state.options.populationLimit;g.state.options.populationLimit=pop;step(g,30);assert.equal(b.queue[0].elapsed,0);g.state.options.populationLimit=limit;
 assert.equal(g.research(b.id,'manAtArms'),null);step(g,80);assert.equal(b.garrison.length,2);assert.ok(g.units(1).every(u=>u.kind==='manAtArms'));assert.ok(g.state.players[1].techs.includes('manAtArms'));
});

test('ungarrison retains blocked units and releases separate positions as exits become available',()=>{
 const g=field(),b=g.addBuilding('barracks',1,40.5,40.5);g.rebuildGrid();hold(g,b);const units=[train(g,b,'militia'),train(g,b,'militia')];perimeter(g,b,2);g.ungarrison(b.id);assert.equal(b.garrison.length,2);
 g.state.terrain[39*g.state.size+38]=0;g.rebuildGrid();g.ungarrison(b.id);assert.equal(b.garrison.length,1);const first=units.find(u=>u.garrisonedIn===null)!;assert.ok(first);assert.deepEqual({x:first.x,y:first.y},{x:38.5,y:39.5});g.ungarrison(b.id);assert.equal(b.garrison.length,1);
 first.x=20.5;first.y=20.5;g.ungarrison(b.id);assert.equal(b.garrison.length,0);assert.ok(units.every(u=>u.garrisonedIn===null));
});

test('released recruits follow resource, defensive-building and trade rally targets instead of the old interior point',()=>{
 const g=field(),town=g.addBuilding('townCenter',1,40,40);g.rebuildGrid();hold(g,town);const worker=train(g,town,'villager'),tree:ResourceNode={entity:'resource',id:g.state.nextId++,kind:'tree',resource:'wood',amount:100,x:47.5,y:40.5,variant:0};g.state.nodes.push(tree);g.rebuildGrid();g.command([town.id],tree,tree.id);g.ungarrison(town.id);assert.deepEqual(worker.order,{type:'gather',target:tree.id,lastSeen:{x:tree.x,y:tree.y}});
 const barracks=g.addBuilding('barracks',1,30.5,40.5);g.rebuildGrid();hold(g,barracks);const soldier=train(g,barracks,'militia');g.command([barracks.id],town,town.id);g.ungarrison(barracks.id);assert.deepEqual(soldier.order,{type:'garrison',target:town.id});step(g,15);assert.equal(soldier.garrisonedIn,town.id);
 const market=g.addBuilding('market',1,30,60),partner=g.addBuilding('market',2,60,60);g.rebuildGrid();hold(g,market);const trader=train(g,market,'tradeCart');g.command([market.id],partner,partner.id);g.ungarrison(market.id);assert.equal(trader.order.type,'trade');
});

test('saved partial production and held upgraded units retain one payment; invalid garrisons are rejected',()=>{
 const g=field(),b=g.addBuilding('barracks',1,40.5,40.5);g.rebuildGrid();hold(g,b);const one=train(g,b,'militia');assert.equal(g.train(b.id,'militia'),null);step(g,5);g.completeResearch(1,'manAtArms');const resources={...g.state.players[1].resources},loaded=Game.deserialize(g.serialize());loaded.aiEnabled=false;const saved=loaded.get(b.id) as Building;assert.equal(saved.rallyTarget,b.id);assert.equal((loaded.get(one.id) as Unit).kind,'manAtArms');step(loaded,30);assert.equal(saved.garrison.length,2);assert.deepEqual(loaded.state.players[1].resources,resources);assert.ok(saved.garrison.every(id=>(loaded.get(id) as Unit).kind==='manAtArms'));
 for(const mutate of [(raw:any)=>raw.buildings.find((x:any)=>x.id===b.id).kind='house',(raw:any)=>raw.units.find((u:any)=>u.id===one.id).kind='knight',(raw:any)=>raw.buildings.find((x:any)=>x.id===b.id).progress=.5]){const raw=JSON.parse(loaded.serialize());mutate(raw);assert.throws(()=>Game.deserialize(JSON.stringify(raw)),/damaged/);}
 const raw=JSON.parse(loaded.serialize()),building=raw.buildings.find((x:any)=>x.id===b.id);for(let i=0;i<9;i++){const u={...raw.units.find((u:any)=>u.id===one.id),id:raw.nextId++};raw.units.push(u);building.garrison.push(u.id);}assert.throws(()=>Game.deserialize(JSON.stringify(raw)),/damaged/);
});

test('outside units cannot re-enter production storage and a destroyed producer releases living occupants',()=>{
 const g=field(),b=g.addBuilding('stable',1,40.5,40.5);g.rebuildGrid();hold(g,b);const u=train(g,b,'knight');g.ungarrison(b.id);g.command([u.id],b,b.id,false,false,'garrison');step(g,1);assert.equal(u.garrisonedIn,null);assert.equal(b.garrison.length,0);
 const held=train(g,b,'knight');b.hp=0;step(g,.1);assert.equal(held.garrisonedIn,null);assert.equal(held.owner,1);assert.ok(held.hp>0);assert.equal(held.order.type,'idle');assert.doesNotThrow(()=>Game.deserialize(g.serialize()));
});

test('production occupants and self-rally stay private for either network seat and foreign release commands fail',()=>{
 for(const owner of [1,2] as const){const g=field(),other=owner===1?2:1,b=g.addBuilding('siegeWorkshop',owner,40,40);g.addBuilding('outpost',other,44.5,40.5);g.rebuildGrid();g.updateFog();hold(g,b);const u=train(g,b,'ram');assert.equal(u.garrisonedIn,b.id);assert.ok(unitHasProducer(u.kind,b.kind));
 const own=playerView(g.state,owner),enemy=playerView(g.state,other);assert.deepEqual(own.buildings.find(x=>x.id===b.id)!.garrison,[u.id]);assert.equal(own.buildings.find(x=>x.id===b.id)!.rallyTarget,b.id);assert.equal(own.units.find(x=>x.id===u.id)!.owner,1);assert.deepEqual(enemy.buildings.find(x=>x.id===b.id)!.garrison,[]);assert.equal(enemy.buildings.find(x=>x.id===b.id)!.rallyTarget,null);assert.ok(!enemy.units.some(x=>x.id===u.id));assert.match(applyCommand(g,other,{type:'ungarrison',id:b.id})!,/own living/);assert.equal(u.garrisonedIn,b.id);
 }
});

test('conversion releases production occupants under their original owner and clears the captured queue and self-rally',()=>{
 const g=field(),b=g.addBuilding('barracks',2,40.5,40.5);g.rebuildGrid();g.updateFog();hold(g,b);const u=train(g,b,'militia');assert.equal(g.train(b.id,'militia'),null);const monk=g.addUnit('monk',1,38,40.5);g.completeResearch(1,'redemption');g.updateFog();g.setOrder(monk,{type:'convert',target:b.id});step(g,30);
 assert.equal(b.owner,1);assert.equal(u.owner,2);assert.equal(u.garrisonedIn,null);assert.ok(u.hp>0);assert.equal(b.rally,null);assert.equal(b.rallyTarget,null);assert.equal(b.queue.length,0);assert.equal(b.garrison.length,0);assert.doesNotThrow(()=>Game.deserialize(g.serialize()));
});
