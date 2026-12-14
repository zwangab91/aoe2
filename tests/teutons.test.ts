import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game } from '../src/game/engine';
import { BUILDINGS, TECHS, UNITS } from '../src/game/data';
import { applyCommand } from '../src/game/commands';
import { conversionTime } from '../src/game/conversion';
import { updateAI } from '../src/game/opponent';
import { buildingStats, buildingVolley, combatStats, garrisonCapacity, garrisonHealRate, garrisonProfile, healingRange, techRequirement, unitRequirement, unitStats } from '../src/game/rules';
import type { Building, Owner, Tech, Unit, UnitKind } from '../src/game/types';

const ref=JSON.parse(readFileSync(new URL('./fixtures/de-teutons-reference.json',import.meta.url),'utf8'));
const step=(g:Game,s:number)=>{for(let i=0;i<Math.round(s*10);i++)g.tick(.1);};
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);
function field(owner:Owner=1){
  const g=new Game(803,'standard',{civilization:owner===1?'teutons':'britons',enemyCivilization:owner===2?'teutons':'britons'});
  g.aiEnabled=false;g.state.ai.nextThink=g.state.ai.nextRaid=g.state.fogTimer=1e9;
  g.state.units=[];g.state.buildings=[];g.state.nodes=[];g.state.terrain.fill(0);g.state.fog.fill(2);g.state.opponentView.fog.fill(2);
  for(const seat of [1,2] as const){g.addBuilding('townCenter',seat,seat===1?8:88,8);for(let i=0;i<8;i++)g.addBuilding('house',seat,8+i*3,seat===1?14:85);g.state.players[seat].resources={food:10000,wood:10000,gold:10000,stone:10000};}
  g.rebuildGrid();return g;
}
function hold(g:Game,b:Building,kind:UnitKind='villager'){
  const u=g.addUnit(kind,b.owner,b.x,b.y);u.garrisonedIn=b.id;b.garrison.push(u.id);return u;
}

test('Teuton unit records, research and complete implemented roster availability match the current pinned tree',()=>{
  assert.equal(ref.primarySource.gameUpdate,188329);assert.match(ref.civilizationHelp,/Infantry and Mounted Units/);assert.match(ref.civilizationHelp,/Towers \+5/);
  const g=field(),p=g.state.players[1];g.completeResearch(1,'imperialAge');
  for(const [kind,r] of Object.entries(ref.units) as [UnitKind,any][]){const d=UNITS[kind];assert.deepEqual([d.hp,d.attack,d.speed,d.armor,d.pierceArmor,d.cooldown,d.trainTime],[r.HP,r.Attack,r.Speed,r.MeleeArmor,r.PierceArmor,r.ReloadTime,r.TrainTime]);assert.deepEqual(d.cost,Object.fromEntries(Object.entries(r.Cost).map(([k,v])=>[k.toLowerCase(),v])));}
  for(const [kind,r] of Object.entries(ref.techs) as [Tech,any][]){assert.deepEqual(TECHS[kind].cost,Object.fromEntries(Object.entries(r.Cost).map(([k,v])=>[k.toLowerCase(),v])));assert.equal(TECHS[kind].time,r.ResearchTime);}
  p.techs=Object.keys(TECHS) as Tech[];
  for(const [kind,available] of Object.entries(ref.availability.units))assert.equal(unitRequirement(kind as UnitKind,p)===null,available,kind);
  for(const [kind,available] of Object.entries(ref.availability.techs))assert.equal(techRequirement(kind as Tech,1,g.state)!=='Unavailable to this civilization.',available,kind);
  assert.equal(Object.keys(ref.availability.units).length,Object.values(UNITS).filter(d=>!d.scenarioOnly).length);
  assert.equal(Object.keys(ref.availability.techs).length,Object.values(TECHS).filter(d=>!d.legacy).length);
  assert.equal(ref.olderEffects[404].EffectCommands[0].D,3);assert.equal(ref.olderEffects[461].EffectCommands[0].D,'-2.5');
});

test('both Teuton seats pay the native Knight and Elite prices, refund once, and restore a damaged upgraded army and paid queue',()=>{
  for(const owner of [1,2] as const){const g=field(owner),p=g.state.players[owner];g.completeResearch(owner,'castleAge');const castle=g.addBuilding('castle',owner,42,42);
    assert.equal(g.train(castle.id,'teutonicKnight'),null);assert.equal(g.train(castle.id,'teutonicKnight'),null);assert.equal(g.cancelProduction(castle.id,1,owner),true);step(g,12);
    const u=g.units(owner)[0];assert.equal(u.kind,'teutonicKnight');u.hp-=15;u.stance='noAttack';
    assert.equal(g.research(castle.id,'eliteTeutonicKnight'),'Requires Imperial Age.');g.completeResearch(owner,'imperialAge');assert.equal(g.research(castle.id,'eliteTeutonicKnight'),null);step(g,20);
    assert.equal(g.train(castle.id,'teutonicKnight'),null);const loaded=Game.deserialize(g.serialize());loaded.aiEnabled=false;step(loaded,42);
    const upgraded=loaded.get(u.id) as Unit;assert.equal(upgraded.kind,'eliteTeutonicKnight');assert.equal(upgraded.hp,95);assert.equal(upgraded.maxHp,110);assert.equal(loaded.units(owner).filter(x=>x.kind==='eliteTeutonicKnight').length,2);
    assert.deepEqual(loaded.state.players[owner].resources,{food:8880,wood:10000,gold:9440,stone:10000});
    assert.match(loaded.train(loaded.addBuilding('castle',owner===1?2:1,60,42).id,'teutonicKnight')!,/Unavailable/);
  }
});

test('discounted farm construction and reseeding use 36 wood for either seat and preserve the paid state through saving',()=>{
  for(const owner of [1,2] as const){const g=field(owner),p=g.state.players[owner];g.addBuilding('mill',owner,32,40);const v=g.addUnit('villager',owner,40,40),result=g.place('farm',42,40,[v.id],owner);assert.notEqual(typeof result,'string');if(typeof result==='string')assert.fail(result);
    assert.deepEqual(result.paidCost,{wood:36});assert.equal(p.resources.wood,9964);result.progress=1;result.hp=result.maxHp;result.amount=0;g.setOrder(v,{type:'gather',target:result.id});p.resources.wood=35;step(g,2);assert.equal(result.amount,0);assert.equal(p.resources.wood,35);
    const loaded=Game.deserialize(g.serialize());loaded.aiEnabled=false;loaded.state.players[owner].resources.wood++;step(loaded,1);const farm=loaded.get(result.id) as Building;
    assert.equal(loaded.state.players[owner].resources.wood,0);assert.equal(farm.amount,175);assert.equal(farm.paidCost?.wood,36);step(loaded,20);assert.equal(farm.progress,1);assert.ok((loaded.get(v.id) as Unit).carrying>0);
    assert.equal(g.cost('building','fishTrap',owner).wood,100);assert.equal(g.cost('building','farm',owner===1?2:1).wood,60);
  }
});

test('Murder Holes and Herbal Medicine become free together in Castle Age without spending or duplicating research',()=>{
  const g=field(),p=g.state.players[1],resources={...p.resources};assert.ok(!p.techs.includes('murderHoles'));g.completeResearch(1,'feudal');assert.ok(!p.techs.includes('herbalMedicine'));g.completeResearch(1,'castleAge');
  assert.ok(p.techs.includes('murderHoles')&&p.techs.includes('herbalMedicine'));near(garrisonHealRate('castle',p),1.2);g.completeResearch(1,'imperialAge');
  const loaded=Game.deserialize(g.serialize());assert.equal(loaded.state.players[1].techs.filter(t=>t==='herbalMedicine').length,1);assert.deepEqual(p.resources,resources);
  const dm=new Game(803,'standard',{mode:'deathMatch',civilization:'teutons'});assert.ok(dm.state.players[1].techs.includes('murderHoles'));assert.ok(dm.state.players[1].techs.includes('herbalMedicine'));
});

test('current Teuton armor includes unique infantry and mounted ranged units while Ironclad protects only siege and both Trebuchet states',()=>{
  const g=field(),p=g.state.players[1];
  for(const age of [1,2,3,4]){p.age=age;for(const kind of ['militia','spearman','teutonicKnight','knight','mountedCrossbowman','conquistador','missionary'] as const)assert.equal(unitStats(kind,p).armor,UNITS[kind].armor+Math.max(0,age-2),`${kind} ${age}`);for(const kind of ['villager','archer','monk','galley','ram'] as const)assert.equal(unitStats(kind,p).armor,UNITS[kind].armor);}
  g.completeResearch(1,'plateMailArmor');assert.equal(unitStats('eliteTeutonicKnight',p).armor,11);g.completeResearch(1,'ironclad');
  for(const kind of ['ram','siegeTower','mangonel','scorpion','bombardCannon','trebuchet'] as const)assert.equal(unitStats(kind,p).armor,UNITS[kind].armor+4,kind);
  const treb=g.addUnit('trebuchet',1,42,42);treb.packed=true;assert.equal(combatStats(treb,p).armors[4],UNITS.trebuchet.packedStats!.armor+4);
  for(const kind of ['dromon','catapultGalleon','cannonGalleon','tradeCart','petard'] as const)assert.equal(unitStats(kind,p).armor,UNITS[kind].armor);
  assert.equal(unitStats('ram',p).pierceArmor,UNITS.ram.pierceArmor);
});

test('Teuton Monks automatically heal at seven tiles without moving or extending conversion range',()=>{
  for(const owner of [1,2] as const){const g=field(owner),p=g.state.players[owner],monk=g.addUnit('monk',owner,40,40),hurt=g.addUnit('teutonicKnight',owner,47,40);hurt.hp=50;hurt.stance='noAttack';step(g,1);
    near(monk.x,40);near(hurt.hp,52.5);assert.equal(healingRange(p),8);assert.equal(unitStats('monk',p).range,9);assert.equal(healingRange(g.state.players[owner===1?2:1]),4);
    g.command([monk.id],hurt,hurt.id,false,false,undefined,owner);step(g,1);near(monk.x,40);near(hurt.hp,55);
  }
});

test('Teuton capacities accept 25 Town Center and ten tower occupants, persist safely, and reject foreign over-capacity saves',()=>{
  for(const owner of [1,2] as const)for(const kind of ['townCenter','tower','bombardTower'] as const){const g=field(owner),p=g.state.players[owner],b=g.addBuilding(kind,owner,42,42),capacity=kind==='townCenter'?25:10;
    assert.equal(garrisonCapacity(kind,p),capacity);for(let i=0;i<capacity;i++){const u=g.addUnit('villager',owner,b.x,b.y);g.setOrder(u,{type:'garrison',target:b.id});step(g,.1);assert.equal(u.garrisonedIn,b.id);}
    const outside=g.addUnit('villager',owner,b.x+3,b.y);g.setOrder(outside,{type:'garrison',target:b.id});step(g,.1);assert.equal(outside.garrisonedIn,null);assert.equal(b.garrison.length,capacity);
    const loaded=Game.deserialize(g.serialize());assert.equal((loaded.get(b.id) as Building).garrison.length,capacity);const bad=JSON.parse(g.serialize());bad.players[owner].civilization='britons';assert.throws(()=>Game.deserialize(JSON.stringify(bad)),/damaged/);
    const selected=b.garrison.at(-1)!;assert.equal(applyCommand(g,owner,{type:'ungarrison',id:b.id,unitId:selected}),null);assert.equal(b.garrison.length,capacity-1);assert.equal((g.get(selected) as Unit).garrisonedIn,null);
  }
});

test('Town Center self-rally uses the bonus capacity and then produces outside without losing a paid recruit',()=>{
  const g=field(),b=g.addBuilding('townCenter',1,42,42);for(let i=0;i<24;i++)hold(g,b);b.rallyTarget=b.id;b.rally={x:b.x,y:b.y};
  assert.equal(g.train(b.id,'villager'),null);assert.equal(g.train(b.id,'villager'),null);step(g,25);assert.equal(b.garrison.length,25);const loaded=Game.deserialize(g.serialize());loaded.aiEnabled=false;step(loaded,25);
  const town=loaded.get(b.id) as Building;assert.equal(town.garrison.length,25);assert.equal(town.queue.length,0);assert.equal(loaded.units(1).filter(u=>!u.garrisonedIn).length,1);assert.equal(loaded.state.players[1].resources.food,9900);
});

test('paid Crenellations survives saving, extends Castle range/sight and makes infantry contribute without changing tower or cavalry firepower',()=>{
  const g=field(),p=g.state.players[1];g.completeResearch(1,'imperialAge');const b=g.addBuilding('castle',1,42,42),tower=g.addBuilding('tower',1,52,42);for(let i=0;i<20;i++)hold(g,b,'teutonicKnight');hold(g,tower,'militia');
  const before=buildingStats('castle',p);assert.equal(buildingVolley(b,g.state),5);assert.equal(g.research(b.id,'crenellations'),null);step(g,25);const loaded=Game.deserialize(g.serialize());loaded.aiEnabled=false;step(loaded,35);
  const castle=loaded.get(b.id) as Building,player=loaded.state.players[1],stats=buildingStats('castle',player);assert.equal(stats.range,before.range+3);assert.equal(stats.vision,before.vision+3);assert.equal(stats.attack,before.attack);assert.equal(buildingVolley(castle,loaded.state),14);assert.equal(buildingVolley(loaded.get(tower.id) as Building,loaded.state),1);
  loaded.completeResearch(1,'blastFurnace');assert.equal(buildingVolley(castle,loaded.state),14);for(const id of castle.garrison)(loaded.get(id) as Unit).kind='knight';assert.equal(buildingVolley(castle,loaded.state),5);
  assert.deepEqual(player.resources,{food:9400,wood:10000,gold:10000,stone:9600});assert.equal(garrisonProfile('townCenter',player)!.max,15);assert.equal(garrisonProfile('tower',player)!.max,9);
});

test('Teuton resistance stacks with Devotion and Faith only for units in the existing bounded conversion model',()=>{
  const g=field(2),p=g.state.players[2],caster=g.addUnit('monk',1,40,40),unit=g.addUnit('militia',2,42,40),building=g.addBuilding('house',2,48,40);
  p.civilization='britons';const normal=conversionTime(caster,unit,g.state),house=conversionTime(caster,building,g.state);p.civilization='teutons';const resistant=conversionTime(caster,unit,g.state);assert.ok(resistant-normal>=1&&resistant-normal<=3);assert.equal(conversionTime(caster,building,g.state),house);
  g.completeResearch(2,'devotion');g.completeResearch(2,'faith');near(conversionTime(caster,unit,g.state),resistant+5);unit.stance='noAttack';g.command([caster.id],unit,unit.id);step(g,resistant+4.8);assert.equal(unit.owner,2);step(g,.3);assert.equal(unit.owner,1);
});

test('Teuton AI researches its unique upgrades and resumes unique-unit production after two Trebuchets',()=>{
  const g=field(2),p=g.state.players[2];g.completeResearch(2,'imperialAge');g.completeResearch(2,'conscription');const b=g.addBuilding('castle',2,42,42);g.rebuildGrid();
  for(const tech of ['eliteTeutonicKnight','ironclad','crenellations'] as const){updateAI(g);assert.equal(b.queue[0]?.kind,tech);step(g,TECHS[tech].time);}
  g.addUnit('trebuchet',2,45,45);g.addUnit('trebuchet',2,46,45);updateAI(g);assert.equal(b.queue[0]?.kind,'eliteTeutonicKnight');assert.equal(b.queue[0]?.type,'unit');
});
