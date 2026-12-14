import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/game/engine';
import { CIVILIZATIONS, TECHS } from '../src/game/data';
import { SCENARIOS, scenarioObjectives } from '../src/game/scenarios';
import type { Civilization, ScenarioId, Unit } from '../src/game/types';
const step=(g:Game,s:number)=>{for(let i=0;i<Math.ceil(s*10);i++)g.tick(.1);};
const mission=(scenario:ScenarioId)=>new Game(803,'relaxed',{mode:'campaign',scenario});

test('Death Match grants stockpiles and only civilization-eligible technologies to both players',()=>{
 for(const civilization of Object.keys(CIVILIZATIONS) as Civilization[]){
  const g=new Game(803,'standard',{mode:'deathMatch',start:'settlement',civilization,enemyCivilization:civilization});
  assert.equal(g.state.size,96);assert.equal(g.state.options.start,'standard');
  for(const owner of [1,2] as const){const p=g.state.players[owner];assert.equal(p.age,4);assert.deepEqual(p.resources,{food:20000,wood:civilization==='huns'?19900:20000,gold:civilization==='aztecs'?10050:10000,stone:5000});
   for(const t of p.techs){assert.ok(!CIVILIZATIONS[civilization].unavailable.includes(t));assert.ok(!TECHS[t].civilization||TECHS[t].civilization===civilization);}
   assert.ok(p.techs.includes('loom'));assert.equal(g.units(owner).filter(u=>u.kind==='villager').length,3);
  }
  assert.equal(Game.deserialize(g.serialize()).state.options.mode,'deathMatch');
 }
});

test('Regicide kings shelter, cannot be trained or converted, and determine victory while armies survive',()=>{
 const g=new Game(803,'standard',{mode:'regicide',victory:'standard'});g.state.ai.nextThink=1e9;
 const king=g.units(2).find(u=>u.kind==='king')!,castle=g.buildings(2).find(b=>b.kind==='castle')!;
 assert.equal(g.units(1).filter(u=>u.kind==='villager').length,10);assert.equal(g.population(1),11);
 assert.match(g.train(castle.id,'king')!,/cannot be trained/i);
 step(g,25);assert.equal(king.garrisonedIn,castle.id);assert.equal(g.state.status,'playing');
 const copy=Game.deserialize(g.serialize());assert.equal((copy.get(king.id) as Unit).garrisonedIn,castle.id);
 castle.hp=0;step(g,.1);assert.equal(king.garrisonedIn,null);assert.equal(g.state.status,'playing');
 const monk=g.addUnit('monk',1,king.x+.2,king.y);g.setOrder(monk,{type:'convert',target:king.id});step(g,20);assert.equal(king.owner,2);
 king.hp=0;step(g,.1);assert.equal(g.state.status,'victory');assert.ok(g.units(2).length>0&&g.buildings(2).length>0);
 const loss=new Game(803,'standard',{mode:'regicide'});loss.units(1).find(u=>u.kind==='king')!.hp=0;step(loss,.1);assert.equal(loss.state.status,'defeat');
});

test('the escort mission completes through movement and combat, and its ambush survives a save without repeating',()=>{
 const g=mission('orleansRoad');assert.ok(g.population(1)<=g.capacity(1));assert.equal(g.state.seed,SCENARIOS.orleansRoad.seed);
 const s=g.state.scenario!,hero=g.get(s.heroId) as Unit;
 // Follow the route with the actual escort; no teleportation or health changes.
 g.command(g.units(1).map(u=>u.id),{x:70,y:48},undefined,true);
 let checkpoint:Game|undefined;
 for(let i=0;i<3500&&g.state.status==='playing';i++){g.tick(.1);if(!checkpoint&&s.flags.includes('ambush'))checkpoint=Game.deserialize(g.serialize());}
 assert.ok(checkpoint,'escort triggered the ambush');assert.equal(s.flags.filter(f=>f==='ambush').length,1);
 const count=checkpoint!.state.units.length;step(checkpoint!,.1);assert.ok(checkpoint!.state.units.length<=count);
 assert.ok(hero.hp>0);assert.equal(g.state.status,'victory');assert.ok(scenarioObjectives(g).every(o=>o.done));
});

test('siege mission tracks all three forts and loses if the commander or city falls',()=>{
 const g=mission('orleansSiege'),s=g.state.scenario!;
 const rams=g.units(1).filter(u=>u.kind==='ram');assert.equal(rams.length,3);
 for(let i=0;i<2;i++){const fort=g.get(s.targets[i])!;if(fort.entity==='building')fort.hp=0;}
 step(g,.1);assert.equal(g.state.status,'playing');assert.equal(scenarioObjectives(g).filter(o=>o.text.startsWith('Destroy')&&o.done).length,2);
 const last=g.get(s.targets[2])!;if(last.entity==='building')last.hp=0;step(g,.1);assert.equal(g.state.status,'victory');
 for(const target of ['commander','townCenter'] as const){const loss=mission('orleansSiege'),entity=target==='commander'?loss.units(1).find(u=>u.kind===target)!:loss.buildings(1).find(b=>b.kind===target)!;entity.hp=0;step(loss,.1);assert.equal(loss.state.status,'defeat');}
});

test('relief mission emits timed waves, preserves its clock in saves, and requires nine game minutes',()=>{
 const g=mission('orleansRelief'),hero=g.get(g.state.scenario!.heroId) as Unit,castle=g.buildings(1).find(b=>b.kind==='castle')!;
 g.setOrder(hero,{type:'garrison',target:castle.id});step(g,60.1);assert.equal(g.state.scenario!.waves,1);assert.equal(hero.garrisonedIn,castle.id);
 const saved=Game.deserialize(g.serialize());assert.equal(saved.state.scenario!.nextWave,120);assert.equal(saved.state.scenario!.waves,1);
 // Isolate the timer and persistence boundary from combat balance.
 saved.state.units=saved.state.units.filter(u=>u.owner===1);saved.state.time=539.8;saved.state.scenario!.nextWave=600;step(saved,.1);assert.equal(saved.state.status,'playing');step(saved,.2);assert.equal(saved.state.status,'victory');
});

test('scenario saves reject invalid modes, missing heroes, target substitutions and duplicate progress',()=>{
 const g=mission('orleansSiege');assert.equal(Game.deserialize(g.serialize()).state.scenario!.id,'orleansSiege');
 for(const change of [(r:any)=>r.options.mode='unknown',(r:any)=>r.scenario.heroId=r.nextId+10,(r:any)=>r.units.find((u:any)=>u.id===r.scenario.heroId).kind='villager',(r:any)=>r.scenario.targets[1]=r.scenario.targets[0],(r:any)=>r.scenario.flags=['ambush','ambush']]){const raw=JSON.parse(g.serialize());change(raw);assert.throws(()=>Game.deserialize(JSON.stringify(raw)),/incompatible/);}
 const old=JSON.parse(new Game().serialize());old.version=4;delete old.scenario;delete old.options.mode;delete old.options.scenario;const migrated=Game.deserialize(JSON.stringify(old));assert.equal(migrated.state.version,12);assert.equal(migrated.state.options.mode,'randomMap');assert.equal(migrated.state.scenario,null);
});
