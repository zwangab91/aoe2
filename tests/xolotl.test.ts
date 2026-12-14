import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game } from '../src/game/engine';
import { UNITS } from '../src/game/data';
import { buildingRequirement, unitRequirement, unitStats } from '../src/game/rules';
import { updateAI } from '../src/game/opponent';
import type { Building, Civilization, Owner, Unit } from '../src/game/types';

const ref=JSON.parse(readFileSync(new URL('./fixtures/de-xolotl-reference.json',import.meta.url),'utf8'));
const step=(g:Game,s:number)=>{for(let i=0;i<Math.round(s*10);i++)g.tick(.1);};
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);
function field(owner:Owner=1) {
  const g=new Game(803,'standard',{civilization:owner===1?'aztecs':'britons',enemyCivilization:owner===2?'aztecs':'britons'});
  g.aiEnabled=false;g.state.units=[];g.state.nodes=[];g.state.terrain.fill(0);g.state.fog.fill(2);g.state.opponentView.fog.fill(2);g.state.fogTimer=1e9;
  for(const p of Object.values(g.state.players)){p.resources={food:10000,wood:10000,gold:10000,stone:10000};p.age=3;}
  g.addBuilding('house',owner,30,35);g.addBuilding('house',owner,30,40);
  const stable=g.addBuilding('stable',owner===1?2:1,44.5,40.5),monk=g.addUnit('monk',owner,40,40.5);
  g.rebuildGrid();return {g,stable,monk,owner};
}
function capture(f:ReturnType<typeof field>) {
  f.g.completeResearch(f.owner,'redemption');f.g.command([f.monk.id],f.stable,f.stable.id,false,false,undefined,f.owner);
  step(f.g,25);assert.equal(f.stable.owner,f.owner);assert.equal(f.monk.order.type,'idle');
}

test('Xolotl evidence separates current unit data from the older hidden Feudal enable and missing portrait',()=>{
  assert.equal(ref.primarySource.gameUpdate,188329);assert.equal(ref.olderSource.gameUpdate,147949);
  assert.equal(ref.unit.ID,1570);assert.equal(ref.olderUnit.Creatable.TrainLocationID,101);
  assert.equal(ref.enableTech.Civ,15);assert.deepEqual(ref.enableTech.RequiredTechs.slice(0,1),[102]);assert.equal(ref.ageTech.Name,'Feudal Age');
  assert.ok(ref.enableEffect.EffectCommands.some((c:any)=>c.Type===2&&c.A===1570&&c.B===1));
  assert.equal(ref.olderUnit.IconID,351);assert.match(ref.help,/Blacksmith/);assert.equal(UNITS.xolotlWarrior.age,2);
});

test('only Aztecs can train Xolotls from Feudal Age while their Stable construction remains forbidden',()=>{
  const {g}=field(),p=g.state.players[1],stable=g.addBuilding('stable',1,52.5,40.5);
  p.age=1;assert.equal(g.train(stable.id,'xolotlWarrior'),'Requires Feudal Age.');p.age=2;
  assert.equal(g.train(stable.id,'xolotlWarrior'),null);assert.deepEqual(stable.queue[0].paidCost,{food:60,gold:75});near(stable.queue[0].duration,30/1.15);
  assert.equal(buildingRequirement('stable',1,g.state),'Unavailable to this civilization.');assert.equal(unitRequirement('knight',{...p,age:3}),'Unavailable to this civilization.');
  assert.equal(g.train(g.addBuilding('barracks',1,60.5,40.5).id,'xolotlWarrior'),'Select the correct production building.');
  for(const civilization of ['britons','franks','byzantines','spanish','celts','goths'] as Civilization[])assert.equal(unitRequirement('xolotlWarrior',{...p,civilization}),'Unavailable to this civilization.');
});

test('both seats capture an enemy Stable, pay for cavalry once, refund a cancellation and resume its queue from a save',()=>{
  for(const owner of [1,2] as Owner[]){
    const f=field(owner),{g,stable,monk}=f,p=g.state.players[owner];
    g.command([monk.id],stable,stable.id,false,false,undefined,owner);step(g,2);assert.notEqual(stable.owner,owner);
    capture(f);assert.equal(g.train(stable.id,'xolotlWarrior'),null);assert.equal(g.train(stable.id,'xolotlWarrior'),null);
    g.cancelProduction(stable.id,1,owner);assert.equal(stable.queue.length,1);assert.equal(p.resources.food,9940);assert.equal(p.resources.gold,9925);
    step(g,5);const loaded=Game.deserialize(g.serialize());loaded.aiEnabled=false;
    const b=loaded.get(stable.id) as Building;near(b.queue[0].elapsed,5);step(loaded,22);
    const cavalry=loaded.units(owner).filter(u=>u.kind==='xolotlWarrior');assert.equal(cavalry.length,1);assert.equal(cavalry[0].hp,100);assert.equal(b.queue.length,0);
    assert.deepEqual(loaded.state.players[owner].resources,{food:9940,wood:10000,gold:9925,stone:10000});
    assert.equal(Game.deserialize(loaded.serialize()).units(owner).find(u=>u.kind==='xolotlWarrior')?.hp,100);
  }
});

test('Xolotls receive melee attack research, retain cavalry armor and take the spear counter in actual combat',()=>{
  const {g}=field(),p=g.state.players[1],unit=g.addUnit('xolotlWarrior',1,40,45),spear=g.addUnit('spearman',2,40.5,45);
  unit.stance='noAttack';g.setOrder(spear,{type:'attack',target:unit.id});step(g,.1);assert.equal(unit.hp,84);
  for(const tech of ['forging','ironCasting','blastFurnace','garlandWars','squires','scaleMailArmor','chainMailArmor','plateMailArmor'] as const)g.completeResearch(1,tech);
  const stats=unitStats('xolotlWarrior',p);assert.equal(stats.attack,14);assert.equal(stats.armor,2);assert.equal(stats.pierceArmor,2);assert.equal(stats.speed,1.35);assert.equal(unit.hp,84);
  const smith=g.addBuilding('blacksmith',1,52.5,48.5),stable=g.addBuilding('stable',1,58.5,48.5);p.age=4;
  for(const tech of ['scaleBardingArmor','chainBardingArmor','plateBardingArmor'] as const)assert.equal(g.research(smith.id,tech),'Unavailable to this civilization.');
  for(const tech of ['bloodlines','husbandry','cavalier','paladin'] as const)assert.equal(g.research(stable.id,tech),'Unavailable to this civilization.');
});

test('a newly trained Xolotl keeps its queued movement and damaged health through saved continuation',()=>{
  const f=field();capture(f);f.g.train(f.stable.id,'xolotlWarrior');step(f.g,27);
  const u=f.g.units(1).find(u=>u.kind==='xolotlWarrior')!;u.hp=73;
  f.g.command([u.id],{x:39,y:48});f.g.command([u.id],{x:36,y:49},undefined,false,true);step(f.g,1);
  const savedHp=u.hp,loaded=Game.deserialize(f.g.serialize());loaded.aiEnabled=false;const cavalry=loaded.get(u.id) as Unit;
  assert.equal(cavalry.kind,'xolotlWarrior');assert.equal(cavalry.hp,savedHp);assert.equal(cavalry.orders.length,1);
  step(loaded,20);assert.equal(cavalry.order.type,'idle');assert.ok(Math.hypot(cavalry.x-36.5,cavalry.y-49.5)<=.55);
});

test('Aztec AI uses a captured Stable for Xolotls instead of repeatedly requesting unavailable Knights',()=>{
  const f=field(2);capture(f);updateAI(f.g);
  assert.equal(f.stable.queue[0]?.kind,'xolotlWarrior');assert.deepEqual(f.stable.queue[0]?.paidCost,{food:60,gold:75});
  step(f.g,27);assert.equal(f.g.units(2).filter(u=>u.kind==='xolotlWarrior').length,1);
});
