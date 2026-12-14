import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game } from '../src/game/engine';
import { TECHS, UNITS } from '../src/game/data';
import { attackDamage, carryCapacity, cargoCapacity, gatherRate, isShip, resolvedUnit, techRequirement, unitRequirement, unitStats } from '../src/game/rules';
import { findPath } from '../src/game/pathfinding';
import { updateAI } from '../src/game/opponent';
import type { Civilization, Tech, UnitKind } from '../src/game/types';

function advance(g: Game, seconds: number) { for(let i=0;i<seconds*10;i++) g.tick(.1); }
function coast() {
  const g=new Game(803); g.state.ai.nextThink=1e9; g.state.ai.nextRaid=1e9;
  g.state.nodes=[];g.state.terrain.fill(0);g.state.fog.fill(2);
  for(let y=0;y<g.state.size;y++) for(let x=40;x<56;x++) g.state.terrain[y*g.state.size+x]=2;
  g.state.players[1].resources={food:10000,wood:10000,gold:10000,stone:10000};
  g.addBuilding('house',1,28,57);g.addBuilding('house',1,31,57);g.rebuildGrid();return g;
}
function fish(g:Game,kind:'shoreFish'|'deepFish',x:number,y:number) {
  const n={entity:'resource' as const,id:g.state.nextId++,kind,resource:'food' as const,x,y,amount:kind==='shoreFish'?200:225,variant:0};g.state.nodes.push(n);return n;
}

test('DE ships match the pinned numeric reference including movement and production',()=>{
  const ref=JSON.parse(readFileSync(new URL('./fixtures/de-naval-reference.json',import.meta.url),'utf8'));
  for(const [kind,d] of Object.entries(ref.units) as [UnitKind,any][]) {
    const u=UNITS[kind];assert.equal(u.hp,d.HP,kind);assert.equal(u.attack,d.Attack,kind);assert.equal(u.armor,d.MeleeArmor,kind);assert.equal(u.pierceArmor,d.PierceArmor,kind);
    assert.deepEqual(u.cost,Object.fromEntries(Object.entries(d.Cost).map(([k,v])=>[k.toLowerCase(),v])),kind);
    if(!u.suicide) assert.equal(u.range,d.Range,kind);
    assert.equal(u.speed,d.Speed,kind);assert.equal(u.trainTime,d.TrainTime,kind);assert.equal(u.cooldown,d.ReloadTime,kind);assert.equal(u.vision,d.LineOfSight,kind);
  }
  assert.equal(UNITS.transportShip.cargo,ref.units.transportShip.GarrisonCapacity);
});

test('seeded islands separate bases, retain five relics and permit naval crossings; coastal keeps land access',()=>{
  for(const seed of [1,53,803,999999]) {
    const g=new Game(seed,'standard',{map:'islands'}),scout=g.units(1).find(u=>u.kind==='scout')!,enemy=g.buildings(2)[0];
    assert.equal(g.state.nodes.filter(n=>n.kind==='relic').length,5);assert.ok(g.state.nodes.some(n=>n.kind==='deepFish'));
    assert.equal(findPath(g.state.size,g.blocked,scout,enemy,1,2).length,0);
    for(const u of g.state.units) assert.equal(g.blocked[Math.floor(u.y)*g.state.size+Math.floor(u.x)],0);
    const p=g.openPoint({x:48,y:48},1,'water'),ship=g.addUnit('transportShip',1,p.x,p.y);
    assert.ok(g.landingPoint(ship,enemy));assert.ok(g.landingPoint(ship,g.buildings(1)[0]));
    const c=new Game(seed,'standard',{map:'coastal'});
    assert.ok(findPath(c.state.size,c.blocked,c.units(1)[0],c.buildings(2)[0],1,2).length);
  }
});

test('dock must straddle shore, is built by land villagers, and launches ships only into water',()=>{
  const g=coast(),v=g.units(1)[0];Object.assign(v,{x:36.5,y:40.5});
  assert.match(g.canPlace('dock',32.5,40.5)!,/shoreline/);assert.match(g.canPlace('dock',45.5,40.5)!,/shoreline/);
  const dock=g.place('dock',39.5,40.5,[v.id]);assert.notEqual(typeof dock,'string');if(typeof dock==='string')return;
  advance(g,42);assert.equal(dock.progress,1);assert.equal(g.train(dock.id,'fishingShip'),null);
  advance(g,40);const ship=g.units(1).find(u=>u.kind==='fishingShip')!;assert.ok(ship);assert.equal(g.waterBlocked[Math.floor(ship.y)*g.state.size+Math.floor(ship.x)],0);
  assert.equal(g.train(dock.id,'transportShip'),null);dock.queue[0].elapsed=dock.queue[0].duration;
  g.state.terrain.fill(0);g.rebuildGrid();advance(g,1);assert.equal(dock.queue.length,1);assert.equal(g.units(1).filter(u=>u.kind==='transportShip').length,0,'blocked launch waits instead of teleporting');
});

test('fishing ships deliver finite food to docks; villagers use shore fish but cannot harvest deep fish',()=>{
  const g=coast(),dock=g.addBuilding('dock',1,39.5,40.5),ship=g.addUnit('fishingShip',1,43.5,42.5),deep=fish(g,'deepFish',44.5,42.5);g.rebuildGrid();
  g.command([ship.id],deep,deep.id);advance(g,85);assert.ok(g.state.players[1].gathered.food>=30);assert.ok(deep.amount<190);assert.ok(ship.carrying<=15);
  const v=g.units(1)[0];Object.assign(v,{x:39.5,y:45.5});const shore=fish(g,'shoreFish',40.5,45.5);
  g.state.fog.fill(2);g.command([v.id],deep,deep.id);assert.notEqual(v.order.type,'gather');
  g.command([v.id],shore,shore.id);advance(g,10);assert.ok(v.carrying>3);assert.ok(shore.amount<200);
  dock.hp=0;advance(g,1);assert.ok(g.units(1).includes(ship));
});

test('fishing ships build, work and reseed traps with one worker per trap',()=>{
  const g=coast();g.completeResearch(1,'feudal');g.addBuilding('dock',1,39.5,40.5);
  const a=g.addUnit('fishingShip',1,43.5,45.5),b=g.addUnit('fishingShip',1,45.5,45.5);g.rebuildGrid();
  assert.match(g.place('fishTrap',44.5,45.5,[g.units(1)[0].id]) as string,/fishing ship/i);
  const trap=g.place('fishTrap',44.5,45.5,[a.id]);if(typeof trap==='string')assert.fail(trap);
  advance(g,20);assert.ok(Math.abs(trap.progress-.5)<.001);assert.equal(trap.maxHp,250);assert.ok(trap.hp<130);
  advance(g,20.2);assert.equal(trap.progress,1);assert.equal(a.order.type,'gather');advance(g,1);assert.ok(trap.amount<715);
  g.state.fog.fill(2);g.command([b.id],trap,trap.id);advance(g,2);assert.equal(b.order.type,'idle');
  trap.amount=0;a.carrying=0;g.setOrder(a,{type:'gather',target:trap.id});const before=g.state.players[1].resources.wood;
  advance(g,20);assert.ok(trap.progress<.501);assert.ok(trap.hp<130);assert.deepEqual(trap.paidCost,{wood:100});
  advance(g,20.3);assert.equal(trap.progress,1);assert.equal(g.state.players[1].resources.wood,before-100);assert.ok(trap.amount>710);
});

test('transports enforce capacity, preserve passengers and queued orders through save, and unload across water',()=>{
  let g=coast();const boat=g.addUnit('transportShip',1,40.5,45.5),ids:number[]=[];
  for(let i=0;i<21;i++){const u=g.addUnit('militia',1,39.5,45.5+i*.02);ids.push(u.id);g.command([u.id],boat,boat.id);g.setOrder(u,{type:'move',x:61.5,y:40.5+i*.6},true);}
  advance(g,2);assert.equal(boat.cargo.length,20);assert.equal(g.units(1).filter(u=>u.garrisonedIn===boat.id).length,20);
  g=Game.deserialize(g.serialize());const loaded=g.get(boat.id)!;assert.equal(loaded.entity,'unit');if(loaded.entity!=='unit')return;
  assert.equal(g.unloadAt(loaded,{x:62.5,y:45.5}),true);advance(g,45);assert.equal(loaded.cargo.length,0);
  const landed=ids.map(id=>g.get(id)).filter(u=>u?.entity==='unit'&&u.x>=56);assert.equal(landed.length,20);
  for(const u of landed) if(u?.entity==='unit'){assert.equal(u.garrisonedIn,null);assert.equal(g.state.terrain[Math.floor(u.y)*g.state.size+Math.floor(u.x)],0);assert.ok(u.x>60,'queued land waypoint resumed');}
  g.completeResearch(1,'careening');g.completeResearch(1,'dryDock');assert.equal(cargoCapacity('transportShip',g.state.players[1]),20);
});

test('sinking a loaded transport removes passengers; saves reject inconsistent cargo and migrate v2',()=>{
  const g=coast(),ship=g.addUnit('transportShip',1,40.5,45.5),v=g.units(1)[0];Object.assign(v,{x:39.5,y:45.5});g.command([v.id],ship,ship.id);advance(g,1);assert.equal(ship.cargo.length,1);
  for(const change of [(raw:any)=>raw.units.find((u:any)=>u.id===ship.id).cargo.push(v.id),(raw:any)=>raw.units.find((u:any)=>u.id===v.id).owner=2]){const raw=JSON.parse(g.serialize());change(raw);assert.throws(()=>Game.deserialize(JSON.stringify(raw)),/damaged/);}
  ship.hp=0;advance(g,1);assert.equal(g.get(v.id),undefined);assert.equal(g.get(ship.id),undefined);
  const old=JSON.parse(new Game(803).serialize());old.version=2;for(const u of old.units)delete u.cargo;
  const migrated=Game.deserialize(JSON.stringify(old));assert.equal(migrated.state.version,12);assert.ok(migrated.state.units.every(u=>u.cargo.length===0));
});

test('naval counters, demolition blast, shore bombardment and technology effects work in simulation',()=>{
  const g=coast(),fire=g.addUnit('fireShip',1,44.5,40.5),galley=g.addUnit('galley',2,46.5,40.5);fire.stance='standGround';galley.stance='standGround';
  advance(g,15);assert.equal(g.get(galley.id),undefined);assert.ok(fire.hp>60);
  const demo=g.addUnit('heavyDemolitionShip',1,48.5,48.5),a=g.addUnit('fireGalley',2,49.2,48.5),b=g.addUnit('galley',2,49.8,49);a.stance='noAttack';b.stance='noAttack';
  g.setOrder(demo,{type:'attack',target:a.id});advance(g,1);assert.equal(g.get(demo.id),undefined);assert.equal(g.get(a.id),undefined);assert.equal(g.get(b.id),undefined);
  const cannon=g.addUnit('cannonGalleon',1,53.5,62.5),tower=g.addBuilding('tower',2,60.5,62.5);cannon.stance='standGround';const hp=tower.hp;advance(g,1);assert.equal(tower.hp,hp);advance(g,1.2);assert.ok(tower.hp<hp-200);
  const p=g.state.players[1],s=g.addUnit('galley',1,45.5,60.5);g.completeResearch(1,'warGalley');assert.equal(s.kind,'warGalley');g.completeResearch(1,'careening');assert.equal(unitStats(s.kind,p).pierceArmor,5);
  const before=unitStats(s.kind,p).speed;g.completeResearch(1,'dryDock');assert.equal(unitStats(s.kind,p).speed,before);assert.equal(unitStats(s.kind,p).pierceArmor,6);
  g.completeResearch(1,'clinkerConstruction');g.completeResearch(1,'carvelHull');assert.ok(Math.abs(unitStats(s.kind,p).speed-before*1.21)<1e-9);
  g.completeResearch(1,'shipwright');assert.equal(g.cost('unit','galley').wood,72);
});

test('villagers repair ships from shore; monks exclude mechanical healing and convert loaded transports consistently',()=>{
  const g=coast(),v=g.units(1)[0],ship=g.addUnit('galley',1,40.5,45.5),monk=g.addUnit('monk',1,38.5,45.5);
  Object.assign(v,{x:39.5,y:45.5});ship.hp=50;ship.stance='noAttack';
  g.command([monk.id],ship,ship.id);advance(g,2);assert.equal(ship.hp,50);assert.equal(monk.order.type,'idle');
  const wood=g.state.players[1].resources.wood;g.command([v.id],ship,ship.id);advance(g,3);assert.ok(ship.hp>55);assert.ok(g.state.players[1].resources.wood<wood);
  g.setOrder(v,{type:'idle'});ship.hp=0;advance(g,1);
  g.completeResearch(2,'careening');const transport=g.addUnit('transportShip',2,40.5,45.5);
  for(let i=0;i<6;i++){const passenger=g.addUnit('militia',2,39.5,45.5);passenger.stance='noAttack';g.setOrder(passenger,{type:'board',target:transport.id});}
  advance(g,2);assert.equal(transport.cargo.length,6);g.state.fog.fill(2);g.command([monk.id],transport,transport.id);advance(g,12);
  assert.equal(transport.owner,1);for(const id of transport.cargo)assert.equal((g.get(id) as any).owner,1);
  assert.doesNotThrow(()=>Game.deserialize(g.serialize()),'converted passengers retain consistent ownership and save references');
});

test('trade carts and cogs pay gold only after a return journey and Caravan speeds both',()=>{
  for(const kind of ['tradeCart','tradeCog'] as const){
    const g=coast(),water=kind==='tradeCog',home=g.addBuilding(water?'dock':'market',1,water?39.5:20,water?30.5:30),partner=g.addBuilding(water?'dock':'market',2,water?55.5:34,water?65.5:30);
    const u=g.addUnit(kind,1,water?42.5:22.5,water?32.5:32.5);g.rebuildGrid();g.state.fog.fill(2);const start=g.state.players[1].resources.gold;
    g.command([u.id],partner,partner.id);assert.equal(u.order.type,'trade');advance(g,5);assert.equal(g.state.players[1].resources.gold,start);
    advance(g,95);assert.ok(g.state.players[1].resources.gold>start,kind);const speed=unitStats(kind,g.state.players[1]).speed;g.completeResearch(1,'caravan');assert.equal(unitStats(kind,g.state.players[1]).speed,speed*1.5);
    partner.hp=0;advance(g,100);assert.equal(u.order.type,'idle');assert.ok(home.hp>0);
  }
});

test('island AI boards an army, crosses to a scouted enemy base and attacks after disembarking',()=>{
  const g=new Game(53,'standard',{map:'islands'});g.state.ai.nextThink=1e9;g.state.ai.nextRaid=1e9;g.state.players[2].resources={food:0,wood:0,gold:0,stone:0};
  // This focused transport test starts after a scout has observed the destination.
  // The opening-to-invasion test below covers discovery without seeded knowledge.
  const scout=g.units(2).find(u=>u.kind==='scout')!,home={x:scout.x,y:scout.y},enemy=g.buildings(1)[0];
  scout.x=enemy.x+3;scout.y=enemy.y;g.updateFog();Object.assign(scout,home);g.updateFog();
  const p=g.openPoint({x:53.5,y:48.5},2,'water'),ship=g.addUnit('transportShip',2,p.x,p.y),landing=g.landingPoint(ship,g.buildings(2)[0])!;Object.assign(ship,landing.water);
  const d=g.addBuilding('dock',2,70.5,65.5);g.rebuildGrid();
  for(let i=0;i<5;i++)g.addUnit('knight',2,landing.land.x,landing.land.y);
  let loaded=false,landed=false;
  for(let t=0;t<1500;t++){if(t%30===0)updateAI(g);g.tick(.1);loaded ||= ship.cargo.length>0;landed ||= g.units(2).some(u=>u.kind==='knight'&&!u.garrisonedIn&&u.x<43);}
  assert.ok(d.hp>0);assert.ok(loaded,'army boarded');assert.ok(landed,'army reached the enemy island');
  assert.ok(g.units(2).some(u=>u.kind==='knight' && !isShip(u.kind) && u.x<43 && ['attack','attackMove'].includes(u.order.type)));
});

test('island AI funds a fishing economy, age prerequisites and transport invasion from the standard opening',()=>{
  const g=new Game(53,'standard',{map:'islands'});
  let fishingIncome=false,crossed=false;
  for(let i=0;i<27000;i++) {
    g.tick(.1);
    fishingIncome ||= g.units(2).some(u=>u.kind==='fishingShip' && u.order.type==='return' && u.carrying>0);
    crossed ||= g.units(2).some(u=>!isShip(u.kind) && u.kind!=='villager' && !u.garrisonedIn && u.x<43);
  }
  assert.ok(fishingIncome);assert.ok(g.state.players[2].age>=3);assert.ok(g.buildings(2).some(b=>b.kind==='dock'&&b.progress===1));
  assert.ok(g.units(2).some(u=>u.kind==='transportShip'));assert.ok(crossed,'transport delivered a land army');
  assert.ok(Object.values(g.state.players[2].resources).every(n=>n>=0),'AI pays the same costs');
});

test('DE naval research prices, times, ages and locations match the pinned tree',()=>{
  const ref=JSON.parse(readFileSync(new URL('./fixtures/de-naval-reference.json',import.meta.url),'utf8'));
  for(const [kind,r] of Object.entries(ref.techs) as [Tech,any][]){
    const d=TECHS[kind];assert.deepEqual(d.cost,Object.fromEntries(Object.entries(r.Cost).map(([k,v])=>[k.toLowerCase(),v])),kind);assert.equal(d.time,r.ResearchTime,kind);
    const node=ref.navalTrees.britons.find((n:any)=>n.node_type==='Research'&&n.node_id===r.ID)??ref.navalTrees.britons.find((n:any)=>n.node_type==='UnitUpgrade'&&n.node_id===ref.units[d.upgradeTo!]?.ID);
    assert.ok(node,kind);assert.equal(d.age,node.age_id,kind);assert.equal(d.building,node.building_id===45?'dock':'university',kind);
  }
  for(const [civilization,r] of Object.entries(ref.civilizations) as [Civilization,any][]){
    const g=coast(),p=g.state.players[1];p.civilization=civilization;p.age=4;p.techs=Object.keys(TECHS) as Tech[];
    for(const [kind,d] of Object.entries(ref.units) as [UnitKind,any][]) assert.equal(unitRequirement(kind,p)===null,r.Unit.includes(d.ID),civilization+':'+kind);
  }
  const g=coast(),dock=g.addBuilding('dock',1,39.5,40.5),uni=g.addBuilding('university',1,32,40);
  g.completeResearch(1,'feudal');g.completeResearch(1,'castleAge');
  assert.match(g.research(dock.id,'careening')!,/correct research building/);assert.equal(g.research(uni.id,'careening'),null);
  assert.match(techRequirement('gillnets',1,g.state)!,/Fishing Lines/);assert.match(techRequirement('fastFireShip',1,g.state)!,/older saved games/);
  g.state.players[1].civilization='byzantines';g.completeResearch(1,'imperialAge');g.completeResearch(1,'chemistry');assert.match(unitRequirement('cannonGalleon',g.state.players[1])!,/Unavailable/);
  g.state.players[1].civilization='britons';assert.equal(unitRequirement('cannonGalleon',g.state.players[1]),null);
});

test('shared Warships research upgrades both lines and queued units without resetting orders or damage',()=>{
  const g=coast(),p=g.state.players[1],dock=g.addBuilding('dock',1,39.5,40.5),researchDock=g.addBuilding('dock',1,39.5,60.5);
  g.completeResearch(1,'feudal');
  assert.equal(g.train(dock.id,'fireGalley'),null);assert.equal(g.train(dock.id,'demolitionRaft'),null);
  assert.equal(dock.queue[0].kind,'fireGalley');assert.equal(dock.queue[1].kind,'demolitionRaft');
  const galley=g.addUnit('galley',1,44,40),fire=g.addUnit('fireGalley',1,44,44),demo=g.addUnit('demolitionRaft',1,44,48);
  g.setOrder(fire,{type:'move',x:45,y:50});g.setOrder(fire,{type:'move',x:45,y:60},true);fire.hp-=17;
  const order=structuredClone(fire.order),orders=structuredClone(fire.orders);
  assert.match(g.research(researchDock.id,'warGalley')!,/Castle Age/);
  g.completeResearch(1,'castleAge');assert.equal(g.research(researchDock.id,'warGalley'),null);
  // Finish the shared research before the other dock's paid Fire Galley launches.
  researchDock.queue[0].elapsed=researchDock.queue[0].duration;g.tick(.1);
  assert.equal(galley.kind,'warGalley');assert.equal(fire.kind,'fireShip');assert.equal(demo.kind,'demolitionRaft');
  assert.equal(fire.maxHp-fire.hp,17);assert.deepEqual(fire.order,order);assert.deepEqual(fire.orders,orders);
  dock.queue[0].elapsed=dock.queue[0].duration;g.tick(.1);assert.equal(g.units(1).filter(u=>u.kind==='fireShip').length,2);
  g.completeResearch(1,'imperialAge');g.completeResearch(1,'galleon');assert.equal(fire.kind,'fastFireShip');assert.equal(galley.kind,'galleon');assert.equal(resolvedUnit('fireGalley',p),'fastFireShip');
  g.completeResearch(1,'demolitionShip');assert.equal(demo.kind,'demolitionShip');g.completeResearch(1,'heavyDemolitionShip');assert.equal(demo.kind,'heavyDemolitionShip');
  const advanced=g.addUnit('paladin',1,30,40);g.completeResearch(1,'fishingLines');assert.equal(advanced.kind,'paladin','an acquired advanced unit must not downgrade');
});

test('fishing research increases real harvesting and carrying without changing villager gathering',()=>{
  const g=coast(),p=g.state.players[1],dock=g.addBuilding('dock',1,39.5,40.5),ship=g.addUnit('fishingShip',1,43.5,42.5),deep=fish(g,'deepFish',44.5,42.5);
  g.rebuildGrid();g.completeResearch(1,'feudal');g.completeResearch(1,'castleAge');assert.equal(g.research(dock.id,'fishingLines'),null);advance(g,21);
  assert.equal(carryCapacity(p,deep,ship.kind),20);assert.ok(Math.abs(gatherRate(p,deep,ship.kind)-.539)<1e-9);
  assert.equal(g.research(dock.id,'gillnets'),null);advance(g,31);assert.equal(carryCapacity(p,deep,ship.kind),25);assert.ok(Math.abs(gatherRate(p,deep,ship.kind)-.5929)<1e-9);
  assert.equal(carryCapacity(p,deep),10);assert.equal(cargoCapacity('transportShip',p),20);
  g.command([ship.id],deep,deep.id);advance(g,100);assert.ok(p.gathered.food>=50);assert.ok(ship.carrying<=25);assert.ok(deep.amount<170);
});

test('naval attack classes distinguish fire ships from ranged ships and rams',()=>{
  const g=coast(),galley=g.addUnit('galley',1,44,40),fire=g.addUnit('fireGalley',1,44,42),enemyGalley=g.addUnit('galley',2,46,40),enemyFire=g.addUnit('fireShip',2,46,42),ram=g.addUnit('ram',2,38,40);
  assert.equal(attackDamage(galley,enemyGalley,g.state),8);assert.equal(attackDamage(galley,enemyFire,g.state),2);assert.equal(attackDamage(galley,ram,g.state),3);
  assert.equal(attackDamage(fire,enemyGalley,g.state),3);assert.equal(attackDamage(fire,enemyFire,g.state),1);
  g.state.players[1].civilization='byzantines';assert.equal(unitStats('fireGalley',g.state.players[1]).cooldown,.2);
});

test('Shipwright changes new ship prices and production while cancellations refund the paid amount',()=>{
  let g=coast();const dock=g.addBuilding('dock',1,39.5,40.5);g.completeResearch(1,'feudal');
  const wood=g.state.players[1].resources.wood;assert.equal(g.train(dock.id,'galley'),null);assert.equal(dock.queue[0].duration,45);
  g.completeResearch(1,'shipwright');g=Game.deserialize(g.serialize());assert.equal(g.cancelProduction(dock.id,0),true);assert.equal(g.state.players[1].resources.wood,wood);
  assert.equal(g.train(dock.id,'galley'),null);const reloaded=g.get(dock.id)!;assert.equal(reloaded.entity,'building');if(reloaded.entity!=='building')return;
  assert.equal(reloaded.queue[0].duration,30);assert.deepEqual(reloaded.queue[0].paidCost,{wood:72,gold:30});
  for(const paidCost of [{wood:-1},{food:'100'},[],{gold:null},{unknown:10}]){const raw=JSON.parse(g.serialize());raw.buildings.find((b:any)=>b.id===dock.id).queue[0].paidCost=paidCost;assert.throws(()=>Game.deserialize(JSON.stringify(raw)),/damaged/);}
});

test('v5 naval saves retain paid queues, advanced ships, cargo and completed upgrade progress',()=>{
  const old=coast(),dock=old.addBuilding('dock',1,39.5,40.5),fire=old.addUnit('fireShip',1,44,42);
  old.completeResearch(1,'feudal');old.completeResearch(1,'castleAge');const raw=JSON.parse(old.serialize());raw.version=5;
  raw.buildings.find((b:any)=>b.id===dock.id).queue=[{type:'tech',kind:'warGalley',duration:50,elapsed:10},{type:'unit',kind:'demolitionShip',duration:31,elapsed:0}];
  const g=Game.deserialize(JSON.stringify(raw));assert.equal(g.state.version,12);const migrated=g.get(dock.id)!;assert.equal(migrated.entity,'building');if(migrated.entity!=='building')return;
  assert.deepEqual(migrated.queue[0].paidCost,{food:230,gold:100});assert.deepEqual(migrated.queue[1].paidCost,{wood:70,gold:50});assert.equal((g.get(fire.id) as any).kind,'fireShip');
  const before={...g.state.players[1].resources};g.cancelProduction(dock.id,0);assert.equal(g.state.players[1].resources.food,before.food+230);
  migrated.queue[0].elapsed=migrated.queue[0].duration;g.tick(.1);assert.ok(g.units(1).some(u=>u.kind==='demolitionShip'),'legacy advanced production never downgrades');
  raw.players[1].techs.push('fastFireShip','heavyDemolitionShip');const upgraded=Game.deserialize(JSON.stringify(raw));
  assert.ok(upgraded.state.players[1].techs.includes('galleon'));assert.ok(upgraded.state.players[1].techs.includes('demolitionShip'));assert.equal((upgraded.get(fire.id) as any).kind,'fastFireShip');
  assert.doesNotThrow(()=>Game.deserialize(upgraded.serialize()));
});
