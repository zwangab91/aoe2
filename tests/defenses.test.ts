import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game } from '../src/game/engine';
import { BUILDINGS, TECHS, UNITS } from '../src/game/data';
import { attackDamage, buildingName, buildingStats, canBoard, cargoCapacity, unitStats } from '../src/game/rules';
import type { BuildingKind, Tech, UnitKind } from '../src/game/types';
const step=(g:Game,s:number)=>{for(let i=0;i<s*10;i++)g.tick(.1);};
function field(){const g=new Game();g.state.ai.nextThink=1e9;g.state.nodes=[];g.state.terrain.fill(0);g.state.fog.fill(2);g.state.units=[];g.state.players[1].resources={food:10000,wood:10000,gold:10000,stone:10000};g.rebuildGrid();return g;}

test('shared defense numeric facts agree with the independently pinned HD snapshot (DE validation pending)',()=>{
 const fixture=JSON.parse(readFileSync(new URL('./fixtures/defense-reference.json',import.meta.url),'utf8'));
 for(const kind of ['ram','cappedRam','siegeRam','petard'] as UnitKind[]){const d=UNITS[kind],r=fixture.units[d.name];assert.equal(d.hp,r.HP);assert.equal(d.attack,r.Attack);assert.equal(d.armor,r.MeleeArmor);assert.equal(d.pierceArmor,r.PierceArmor);assert.equal(d.cargo??0,r.GarrisonCapacity);assert.deepEqual(d.cost,Object.fromEntries(Object.entries(r.Cost).map(([k,v])=>[k.toLowerCase(),v])));}
 for(const kind of ['outpost','bombardTower'] as BuildingKind[]){const d=BUILDINGS[kind],r=fixture.buildings[d.name];assert.equal(d.hp,r.HP);assert.equal(d.attack??0,r.Attack);assert.deepEqual(d.cost,Object.fromEntries(Object.entries(r.Cost).map(([k,v])=>[k.toLowerCase(),v])));}
 for(const kind of ['fortifiedWall','bombardTower','hoardings','heatedShot','sappers','treadmillCrane'] as Tech[])assert.deepEqual(TECHS[kind].cost,Object.fromEntries(Object.entries(fixture.techs[TECHS[kind].name].Cost).map(([k,v])=>[k.toLowerCase(),v])));
});

test('fortifications upgrade existing and future defenses without repairing damage; TC range stays six',()=>{
 const g=field(),p=g.state.players[1],w=g.addBuilding('wall',1,40.5,40.5),tower=g.addBuilding('tower',1,44.5,40.5);w.hp-=123;g.completeResearch(1,'fortifiedWall');assert.equal(w.maxHp,3000);assert.equal(w.hp,2877);assert.equal(g.addBuilding('wall',1,41.5,40.5).maxHp,3000);assert.equal(buildingName('wall',p),'Fortified Wall');
 g.completeResearch(1,'guardTower');assert.equal(tower.maxHp,1500);assert.equal(buildingStats('tower',p).attack,7);assert.equal(buildingStats('tower',p).pierceArmor,8);g.completeResearch(1,'keep');assert.equal(tower.maxHp,2250);assert.equal(buildingStats('tower',p).attack,8);assert.equal(buildingName('tower',p),'Keep');
 for(const t of ['fletching','bodkinArrow','bracer','masonry','architecture','hoardings'] as Tech[])g.completeResearch(1,t);assert.equal(buildingStats('townCenter',p).range,6);assert.equal(buildingStats('tower',p).range,11);assert.equal(w.maxHp,3000);assert.equal(buildingStats('castle',p).hp,7028);
 const d=buildingStats('outpost',p).vision;g.completeResearch(1,'feudal');assert.equal(buildingStats('outpost',p).vision,d+2);
});

test('Bombard Tower requires Chemistry, research and an eligible civilization; focus fire overrides proximity',()=>{
 const g=field(),p=g.state.players[1];p.age=4;p.civilization='byzantines';const uni=g.addBuilding('university',1,32,30);assert.match(g.research(uni.id,'bombardTower')!,/Chemistry/);assert.match(g.canPlace('bombardTower',40.5,30.5)!,/Bombard Tower/);g.completeResearch(1,'chemistry');assert.equal(g.research(uni.id,'bombardTower'),null);step(g,101);g.state.fog.fill(2);assert.equal(g.canPlace('bombardTower',40.5,30.5),null);
 const tower=g.addBuilding('bombardTower',1,40.5,30.5),near=g.addUnit('knight',2,43,30.5),far=g.addUnit('ram',2,46,30.5);near.stance=far.stance='noAttack';g.state.fog.fill(2);g.command([tower.id],far,far.id);step(g,.1);assert.equal(near.hp,near.maxHp);assert.equal(far.hp,far.maxHp-1);assert.equal(tower.cooldown,6.5);
 p.civilization='britons';assert.match(g.canPlace('bombardTower',50.5,30.5)!,/Unavailable/);
});

test('Heated Shot, Sappers and Treadmill Crane affect the intended jobs',()=>{
 const g=field(),p=g.state.players[1],tower=g.addBuilding('tower',1,35.5,30.5),ship=g.addUnit('galley',2,40,30),villager=g.addUnit('villager',1,49,50),house=g.addBuilding('house',2,55,50);
 const arrow=attackDamage(tower,ship,g.state),hammer=attackDamage(villager,house,g.state);g.completeResearch(1,'heatedShot');g.completeResearch(1,'sappers');assert.equal(attackDamage(tower,ship,g.state),arrow*2);assert.equal(attackDamage(villager,house,g.state),hammer+15);
 const building=g.addBuilding('house',1,50,50,false);g.rebuildGrid();g.completeResearch(1,'treadmillCrane');g.setOrder(villager,{type:'build',target:building.id});step(g,21);assert.equal(building.progress,1);assert.equal(p.resources.wood,10000);
});

test('rams carry infantry, gain speed and building damage, upgrade capacity and release queued troops',()=>{
 const g=field(),p=g.state.players[1],ram=g.addUnit('ram',1,40.5,40.5),wall=g.addBuilding('wall',2,45.5,40.5),men=Array.from({length:5},()=>g.addUnit('militia',1,40.5,40.5));ram.stance='noAttack';men.forEach(u=>{u.stance='noAttack';g.setOrder(u,{type:'board',target:ram.id});g.setOrder(u,{type:'move',x:39.5,y:39.5},true);});const base=attackDamage(ram,wall,g.state);step(g,.1);assert.equal(ram.cargo.length,4);assert.equal(unitStats('ram',p,ram).speed,.7);assert.equal(attackDamage(ram,wall,g.state),base+40);
 assert.equal(canBoard(g.addUnit('archer',1,40,40),ram),false);assert.equal(canBoard(ram,g.addUnit('transportShip',1,42,40)),false);g.completeResearch(1,'careening');assert.equal(cargoCapacity('ram',p),4);g.completeResearch(1,'cappedRam');assert.equal(cargoCapacity(ram.kind,p),5);g.setOrder(men[4],{type:'board',target:ram.id});step(g,.1);assert.equal(ram.cargo.length,5);
 const saved=Game.deserialize(g.serialize());assert.equal((saved.get(ram.id) as any).cargo.length,5);g.ungarrison(ram.id);assert.equal(ram.cargo.length,0);assert.ok(men.slice(0,4).every(u=>u.garrisonedIn===null&&u.order.type==='move'));
});

test('destroyed rams release infantry; corrupted ram passenger references are rejected',()=>{
 const g=field(),ram=g.addUnit('ram',1,40.5,40.5),u=g.addUnit('spearman',1,40.5,40.5);ram.stance=u.stance='noAttack';g.setOrder(u,{type:'board',target:ram.id});step(g,.1);const raw=JSON.parse(g.serialize());raw.units.find((e:any)=>e.id===u.id).kind='knight';assert.throws(()=>Game.deserialize(JSON.stringify(raw)),/incompatible/);ram.hp=0;step(g,.1);assert.ok(g.get(u.id));assert.equal(u.garrisonedIn,null);
 const legacy=JSON.parse(g.serialize());legacy.version=3;legacy.buildings.forEach((b:any)=>delete b.attackTarget);assert.equal(Game.deserialize(JSON.stringify(legacy)).state.version,5);
});

test('attack ground hits friendly units, clears siege-onager trees, and trebuchets explicitly pack and deploy',()=>{
 const g=field(),siege=g.addUnit('siegeOnager',1,40.5,40.5),friend=g.addUnit('militia',1,46.5,40.5),enemy=g.addUnit('militia',2,46.5,40.5);friend.stance=enemy.stance='noAttack';const tree={entity:'resource' as const,id:g.state.nextId++,kind:'tree' as const,resource:'wood' as const,x:46.5,y:41,amount:100,variant:0};g.state.nodes.push(tree);g.rebuildGrid();g.command([siege.id],{x:46.5,y:40.5},undefined,false,false,'attackGround');step(g,.1);assert.ok(friend.hp<=0&&enemy.hp<=0);assert.equal(tree.amount,0);assert.equal(g.state.players[1].kills,1);
 const treb=g.addUnit('trebuchet',1,50,50);treb.stance='noAttack';g.setOrder(treb,{type:'unpack'});step(g,4.9);assert.equal(treb.packed,true);step(g,.2);assert.equal(treb.packed,false);g.setOrder(treb,{type:'pack'});step(g,5.1);assert.equal(treb.packed,true);assert.doesNotThrow(()=>Game.deserialize(g.serialize()));
});

test('two Petards can breach a stone wall and sacrifice themselves without allied splash',()=>{
 const g=field(),wall=g.addBuilding('wall',2,40.5,40.5),friend=g.addUnit('militia',1,40,40.5);friend.stance='noAttack';for(let i=0;i<2;i++){const p=g.addUnit('petard',1,39.5,40.5);g.setOrder(p,{type:'attack',target:wall.id});}g.state.fog.fill(2);step(g,.1);assert.equal(g.get(wall.id),undefined);assert.equal(g.units(1).filter(u=>u.kind==='petard').length,0);assert.equal(friend.hp,friend.maxHp);
});
