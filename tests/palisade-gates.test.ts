import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game } from '../src/game/engine';
import { BUILDINGS, CIVILIZATIONS } from '../src/game/data';
import { applyCommand } from '../src/game/commands';
import { attackDamage, buildingLevel, buildingName, buildingRequirement, buildingStats } from '../src/game/rules';
import type { Building, Civilization, Owner, Unit } from '../src/game/types';
const ref=JSON.parse(readFileSync(new URL('./fixtures/de-palisade-gate-reference.json',import.meta.url),'utf8'));
const step=(g:Game,s:number)=>{for(let i=0;i<Math.round(s*10);i++)g.tick(.1);};
function field(civilization:Civilization='goths'){
 const g=new Game(803,'standard',{civilization,enemyCivilization:civilization});g.aiEnabled=false;g.state.units=[];g.state.nodes=[];g.state.terrain.fill(0);g.state.fog.fill(2);g.state.opponentView.fog.fill(2);g.state.fogTimer=1e9;
 for(const p of Object.values(g.state.players))p.resources={food:1000,wood:1000,gold:1000,stone:1000};g.rebuildGrid();return g;
}

test('all eight supported civilizations have a Dark Age palisade gate under the current DE tree',()=>{
 assert.equal(ref.primarySource.gameUpdate,188329);assert.equal(ref.building.ID,792);assert.equal(ref.building.TrainTime,30);assert.equal(ref.feudalEffect.id,293);
 assert.match(ref.help,/Cannot be converted/);assert.match(ref.limitations.join(' '),/rotation/);
 for(const c of Object.keys(CIVILIZATIONS) as Civilization[]){const g=field(c),r=ref.trees[CIVILIZATIONS[c].name];assert.equal(r.available,true);assert.equal(r.node.age_id,1);assert.equal(r.node.picture_index,44);assert.equal(buildingRequirement('palisadeGate',1,g.state),null);}
 assert.deepEqual(BUILDINGS.palisadeGate.cost,{wood:30});assert.match(buildingRequirement('gate',1,field().state)!,/Unavailable/);
});

test('both owners construct, continue and cancel paid palisade gate foundations',()=>{
 for(const owner of [1,2] as Owner[]){const g=field(),v=g.addUnit('villager',owner,38.5,40.5),p=g.state.players[owner];
  const result=g.place('palisadeGate',40,40,[v.id],owner);if(typeof result==='string')assert.fail(result);const id=result.id;
  assert.equal(p.resources.wood,970);assert.deepEqual(result.paidCost,{wood:30});step(g,15);assert.ok(Math.abs(result.progress-.5)<.001);
  const copy=Game.deserialize(g.serialize());copy.aiEnabled=false;step(copy,15.1);const gate=copy.get(id) as Building;
  assert.equal(gate.progress,1);assert.equal(gate.hp,240);assert.equal(copy.state.players[owner].resources.wood,970);
  const extra=copy.place('palisadeGate',44,40,[v.id],owner);if(typeof extra==='string')assert.fail(extra);extra.progress=.25;
  copy.deleteEntity(extra.id,owner);copy.deleteEntity(extra.id,owner);assert.equal(copy.state.players[owner].resources.wood,962.5);
 }
});

test('palisade gates admit their owner, block enemies, retain locks in saves and reopen after unlocking',()=>{
 for(const owner of [1,2] as Owner[]){const g=field();g.state.buildings=[];g.state.terrain.fill(2);
  for(let x=5;x<40;x++)for(let y=20;y<22;y++)g.state.terrain[y*g.state.size+x]=0;
  const gate=g.addBuilding('palisadeGate',owner,20,21),friend=g.addUnit('villager',owner,17.5,20.5),enemy=g.addUnit('villager',owner===1?2:1,17.5,21.5);g.rebuildGrid();
  g.command([friend.id],{x:23.5,y:20.5},undefined,false,false,undefined,owner);g.command([enemy.id],{x:23.5,y:21.5},undefined,false,false,undefined,enemy.owner);step(g,12);
  assert.ok(friend.x>21);assert.ok(enemy.x<19);assert.match(applyCommand(g,enemy.owner,{type:'gate',id:gate.id})!,/own living/);
  assert.equal(applyCommand(g,owner,{type:'gate',id:gate.id}),null);assert.equal(gate.gateLocked,true);g.command([friend.id],{x:17.5,y:20.5},undefined,false,false,undefined,owner);step(g,8);assert.ok(friend.x>21);assert.equal(gate.gateOpen,false);
  const copy=Game.deserialize(g.serialize());copy.aiEnabled=false;assert.equal((copy.get(gate.id) as Building).gateLocked,true);copy.toggleGate(gate.id,owner);step(copy,12);assert.ok((copy.get(friend.id) as Unit).x<19);assert.ok((copy.get(enemy.id) as Unit).x<19);
 }
});

test('Feudal Age strengthens palisade gates without resetting damage, locks or construction fractions',()=>{
 const g=field('britons'),p=g.state.players[1],gate=g.addBuilding('palisadeGate',1,40,40),foundation=g.addBuilding('palisadeGate',1,44,40,false);
 gate.hp-=30;gate.gateLocked=true;foundation.progress=.5;foundation.hp=120;g.completeResearch(1,'feudal');
 assert.equal(gate.maxHp,400);assert.equal(gate.hp,370);assert.equal(gate.gateLocked,true);assert.equal(foundation.progress,.5);assert.equal(foundation.hp,200);
 for(const tech of ['castleAge','imperialAge','masonry','architecture','fortifiedWall'] as const)g.completeResearch(1,tech);
 assert.equal(buildingStats('palisadeGate',p).hp,400);assert.equal(buildingStats('palisadeGate',p).armor,0);assert.equal(buildingLevel('palisadeGate',p),0);assert.equal(buildingName('palisadeGate',p),'Palisade Gate');
 const b=field('byzantines');assert.equal(buildingStats('palisadeGate',b.state.players[1]).hp,264);b.completeResearch(1,'feudal');assert.equal(buildingStats('palisadeGate',b.state.players[1]).hp,480);
});

test('palisade gates take their siege-class damage and remain immune to Redemption conversion',()=>{
 const g=field(),gate=g.addBuilding('palisadeGate',2,40,40),ram=g.addUnit('ram',1,38.5,40.5),petard=g.addUnit('petard',1,35.5,40.5);ram.stance=petard.stance='noAttack';g.rebuildGrid();
 assert.equal(attackDamage(ram,gate,g.state),152);assert.equal(attackDamage(petard,gate,g.state),1425);g.command([ram.id],gate,gate.id);g.tick(.1);assert.equal(gate.hp,88);g.setOrder(ram,{type:'idle'});
 g.completeResearch(1,'redemption');const monk=g.addUnit('monk',1,43.5,40.5);g.command([monk.id],gate,gate.id);step(g,15);assert.equal(gate.owner,2);assert.equal(gate.hp,88);assert.equal(monk.faith,100);
});

test('a surviving palisade gate does not prevent conquest victory',()=>{
 const g=field();g.state.buildings=g.state.buildings.filter(b=>b.owner===1);g.addBuilding('palisadeGate',2,40,40);g.tick(.1);assert.equal(g.state.status,'victory');
});
