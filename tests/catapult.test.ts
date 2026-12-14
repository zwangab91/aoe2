import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game } from '../src/game/engine';
import { UNITS } from '../src/game/data';
import { UNIT_WEAPONS } from '../src/game/ranged-data';
import { attackDamage, combatStats, productionRate, unitRequirement, unitStats } from '../src/game/rules';
import { updateAI } from '../src/game/opponent';
import type { Building, Civilization, Owner, Unit } from '../src/game/types';

const ref=JSON.parse(readFileSync(new URL('./fixtures/de-catapult-reference.json',import.meta.url),'utf8'));
const step=(g:Game,s:number)=>{for(let i=0;i<Math.round(s*10);i++)g.tick(.1);};
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);
function coast(owner:Owner=1){
  const g=new Game(803,'standard',{map:'coastal',civilization:owner===1?'aztecs':'britons',enemyCivilization:owner===2?'aztecs':'britons'});
  g.aiEnabled=false;g.state.units=[];g.state.nodes=[];g.state.terrain.fill(0);
  for(let y=0;y<g.state.size;y++)for(let x=40;x<56;x++)g.state.terrain[y*g.state.size+x]=2;
  g.state.fog.fill(2);g.state.opponentView.fog.fill(2);g.state.fogTimer=1e9;
  for(const p of Object.values(g.state.players)){p.age=3;p.resources={food:10000,wood:10000,gold:10000,stone:10000};}
  g.addBuilding('house',owner,30,35);g.addBuilding('house',owner,30,40);g.addBuilding('house',owner,30,45);
  const dock=g.addBuilding('dock',owner,39.5,40.5);g.rebuildGrid();return {g,dock,owner};
}
const stop=(g:Game,u:Unit)=>{u.stance='noAttack';g.setOrder(u,{type:'idle'});};

test('Catapult evidence distinguishes current stats and Aztec availability from unrecorded flight/effect extraction',()=>{
  assert.equal(ref.primarySource.gameUpdate,188329);assert.equal(ref.extractedSource.gameUpdate,null);
  assert.equal(ref.unit.ID,2633);assert.equal(ref.tree.picture_index,591);assert.equal(ref.tree.age_id,4);
  assert.equal(ref.heavyWarships.aztecAvailable,true);assert.deepEqual(ref.heavyWarships.availableUnits,{fastFireShip:true,carrack:true,galleon:false});
  assert.equal(ref.extractedRows[0].projectile_speed,3.75);assert.equal(UNIT_WEAPONS.catapultGalleon?.speed,3.75);
  assert.ok(!ref.olderConscriptionEffect.EffectCommands.some((c:any)=>c.A===45));
  assert.ok(ref.limitations.some((s:string)=>s.includes('Conscription')));assert.ok(ref.limitations.some((s:string)=>s.includes('collateral')));
});

test('both Aztec seats train Catapult Galleons in Imperial without Chemistry, pay/refund once and continue a saved queue',()=>{
  for(const owner of [1,2] as Owner[]){
    const {g,dock}=coast(owner),p=g.state.players[owner];assert.equal(g.train(dock.id,'catapultGalleon'),'Requires Imperial Age.');
    g.completeResearch(owner,'imperialAge');assert.ok(!p.techs.includes('chemistry'));assert.equal(g.train(dock.id,'catapultGalleon'),null);
    near(dock.queue[0].duration,55/1.15);assert.deepEqual(dock.queue[0].paidCost,{wood:225,gold:100});
    g.train(dock.id,'catapultGalleon');assert.equal(g.cancelProduction(dock.id,1,owner),true);step(g,5);
    const loaded=Game.deserialize(g.serialize());loaded.aiEnabled=false;near((loaded.get(dock.id) as Building).queue[0].elapsed,5);step(loaded,43);
    const ship=loaded.units(owner).filter(u=>u.kind==='catapultGalleon');assert.equal(ship.length,1);assert.equal(ship[0].hp,140);
    assert.equal(loaded.state.terrain[Math.floor(ship[0].y)*loaded.state.size+Math.floor(ship[0].x)],2);
    assert.deepEqual(loaded.state.players[owner].resources,{food:10000,wood:9775,gold:9900,stone:10000});
    for(const civilization of ['britons','franks','byzantines','spanish','celts','goths'] as Civilization[])assert.equal(unitRequirement('catapultGalleon',{...p,civilization}),'Unavailable to this civilization.');
  }
});

test('paid Aztec Heavy Warships upgrades Fire Ships and War Hulks, including saved queues, while War Galleys stay unchanged',()=>{
  for(const owner of [1,2] as Owner[]){
    const {g,dock}=coast(owner),p=g.state.players[owner];g.completeResearch(owner,'imperialAge');g.completeResearch(owner,'warGalley');
    const researchDock=g.addBuilding('dock',owner,39.5,50.5),fire=g.addUnit('fireShip',owner,47,43),hulk=g.addUnit('warHulk',owner,49,46),galley=g.addUnit('warGalley',owner,45,46);
    fire.hp-=17;hulk.hp-=9;for(const u of [fire,hulk,galley])stop(g,u);
    for(const kind of ['hulk','fireGalley','galley'] as const)assert.equal(g.train(dock.id,kind),null);
    assert.equal(g.research(researchDock.id,'galleon'),null);assert.deepEqual(researchDock.queue[0].paidCost,{wood:400,gold:315});step(g,1);
    const loaded=Game.deserialize(g.serialize());loaded.aiEnabled=false;step(loaded,64);
    assert.equal((loaded.get(fire.id) as Unit).kind,'fastFireShip');assert.equal((loaded.get(fire.id) as Unit).hp,123);
    assert.equal((loaded.get(hulk.id) as Unit).kind,'carrack');assert.equal((loaded.get(hulk.id) as Unit).hp,126);
    assert.equal((loaded.get(galley.id) as Unit).kind,'warGalley');assert.equal((loaded.get(dock.id) as Building).queue[0].kind,'warGalley');
    assert.ok(loaded.units(owner).filter(u=>u.kind==='carrack').length>=2);assert.ok(!loaded.units(owner).some(u=>u.kind==='galleon'));
    assert.equal(unitRequirement('galleon',loaded.state.players[owner]),'Unavailable to this civilization.');
    assert.equal(p.resources.wood,9360);assert.equal(p.resources.gold,9575);
  }
});

test('Chemistry, Siege Engineers, armor, movement and Shipwright affect Catapults without applying infantry or arrow attack upgrades',()=>{
  const {g,dock}=coast(),p=g.state.players[1];g.completeResearch(1,'imperialAge');const ship=g.addUnit('catapultGalleon',1,48,40);ship.hp-=10;
  for(const tech of ['chemistry','siegeEngineers','careening','clinkerConstruction','shipwright','forging','ironCasting','blastFurnace','fletching','bodkinArrow','bracer','garlandWars'] as const)g.completeResearch(1,tech);
  const stats=unitStats('catapultGalleon',p),combat=combatStats(ship,p);assert.equal(stats.attack,31);assert.equal(stats.range,13);assert.equal(stats.vision,15);assert.equal(stats.pierceArmor,7);near(stats.speed,1.1);assert.equal(ship.hp,130);
  assert.equal(combat.attacks[11],156);assert.equal(combat.attacks[20],10);assert.deepEqual(g.cost('unit','catapultGalleon'),{wood:180,gold:100});
  assert.equal(g.train(dock.id,'catapultGalleon'),null);near(dock.queue[0].duration,55/1.15/1.5);
  const rate=productionRate('dock',p,'unit','catapultGalleon');g.completeResearch(1,'conscription');near(productionRate('dock',p,'unit','catapultGalleon'),rate);
  const university=g.addBuilding('university',1,32,40);assert.equal(g.research(university.id,'carvelHull'),'Unavailable to this civilization.');assert.equal(g.research(university.id,'dryDock'),'Unavailable to this civilization.');
});

test('a commanded Catapult fires one saved stone flight, applies its melee impact and the explicitly provisional collateral policy',()=>{
  const {g}=coast(),ship=g.addUnit('catapultGalleon',1,48,40),target=g.addUnit('knight',2,58,40),nearby=g.addUnit('knight',2,58.4,40.1),ally=g.addUnit('knight',1,58.2,40.15);
  for(const u of [target,nearby,ally])stop(g,u);g.command([ship.id],target,target.id);step(g,.1);
  assert.equal(g.state.projectiles.length,1);const shot=g.state.projectiles[0];assert.equal(shot.visual,'stone');near(shot.duration,10/3.75);near(shot.blastRadius,.3);assert.equal(shot.attacks[4],30);stop(g,ship);
  const loaded=Game.deserialize(g.serialize());loaded.aiEnabled=false;near(loaded.state.projectiles[0].elapsed,shot.elapsed);step(loaded,3);
  assert.equal((loaded.get(target.id) as Unit).hp,72);assert.equal((loaded.get(nearby.id) as Unit).hp,72);assert.equal((loaded.get(ally.id) as Unit).hp,100);assert.equal(loaded.state.projectiles.length,0);
});

test('minimum range prevents close shots until the player moves the Catapult to a legal water firing position',()=>{
  const {g}=coast(),ship=g.addUnit('catapultGalleon',1,48,40),enemy=g.addUnit('galley',2,50,40);stop(g,enemy);
  g.command([ship.id],enemy,enemy.id);step(g,2);assert.equal(g.state.projectiles.length,0);assert.equal(enemy.hp,UNITS.galley.hp);
  g.command([ship.id],{x:44,y:40});step(g,6);g.command([ship.id],enemy,enemy.id);
  let shot;for(let i=0;i<50&&!shot;i++){g.tick(.1);shot=g.state.projectiles.find(p=>p.sourceId===ship.id);}
  assert.ok(shot);assert.ok(Math.hypot(shot.x-enemy.x,shot.y-enemy.y)>=3-1e-7);assert.equal(g.state.terrain[Math.floor(ship.y)*g.state.size+Math.floor(ship.x)],2);
});

test('Catapults retain siege-weapon bonus damage and the ranged-ship armor class in actual Galley combat',()=>{
  const {g}=coast(),ship=g.addUnit('catapultGalleon',1,50,40),galley=g.addUnit('galley',2,46,40),ram=g.addUnit('ram',2,58,44);stop(g,ship);stop(g,ram);
  assert.equal(attackDamage(ship,ram,g.state),43);assert.equal(attackDamage(galley,ship,g.state),5);
  g.command([galley.id],ship,ship.id,false,false,undefined,2);step(g,2);assert.equal(ship.hp,135);
});

test('Aztec AI researches Siege Engineers, produces a siege ship and attacks a reachable coastal building',()=>{
  const {g,dock}=coast(2);g.completeResearch(2,'imperialAge');
  for(const tech of ['fishingLines','warGalley','gillnets','galleon','careening','clinkerConstruction','shipwright'] as const)g.completeResearch(2,tech);
  const university=g.addBuilding('university',2,64,40);for(let i=0;i<6;i++)g.addUnit('fishingShip',2,44+i,54);
  const siege=g.addUnit('catapultGalleon',2,50,44),target=g.addBuilding('house',1,58,44);g.rebuildGrid();g.updateFog();
  updateAI(g);assert.equal(university.queue[0]?.kind,'siegeEngineers');assert.equal(dock.queue[0]?.kind,'catapultGalleon');assert.equal(siege.order.type,'attack');if(siege.order.type==='attack')assert.equal(siege.order.target,target.id);
  step(g,36);assert.equal(g.get(target.id),undefined);assert.equal(g.units(2).filter(u=>u.kind==='catapultGalleon').length,2);
});
