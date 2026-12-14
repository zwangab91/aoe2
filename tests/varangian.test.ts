import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game } from '../src/game/engine';
import { CIVILIZATIONS, TECHS, UNITS } from '../src/game/data';
import { UNIT_COMBAT } from '../src/game/combat-classes';
import { VARANGIAN_COMBAT_GOLD_RATE } from '../src/game/combat-income';
import { attackDamage, combatStats, techRequirement, unitRequirement, unitStats } from '../src/game/rules';
import { updateAI } from '../src/game/opponent';
import type { Civilization, Unit, UnitKind } from '../src/game/types';

const ref=JSON.parse(readFileSync(new URL('./fixtures/de-varangian-reference.json',import.meta.url),'utf8'));
const step=(g:Game,s:number)=>{for(let i=0;i<Math.round(s*10);i++)g.tick(.1);};
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);
function field() {
  const g=new Game(803,'standard',{civilization:'byzantines'});g.aiEnabled=false;
  g.state.nodes=[];g.state.units=[];g.state.buildings=[];g.state.terrain.fill(0);g.state.fog.fill(2);g.state.opponentView.fog.fill(2);g.state.fogTimer=1e9;
  for(const owner of [1,2] as const){g.state.players[owner].age=3;g.state.players[owner].civilization='byzantines';g.state.players[owner].resources={food:10000,wood:10000,gold:10000,stone:10000};}
  g.addBuilding('townCenter',1,8,8);g.addBuilding('townCenter',2,g.state.size-8,g.state.size-8);g.rebuildGrid();return g;
}
function opponent(g:Game,kind:UnitKind='knight',x=40.7,y=40){const e=g.addUnit(kind,2,x,y);e.stance='noAttack';return e;}

test('Guard base stats, Elite price, regional access and native artwork retain pinned DE evidence',()=>{
  assert.equal(ref.primarySource.gameUpdate,188329);
  for(const kind of ['varangianGuard','eliteVarangianGuard'] as const){
    const d=UNITS[kind],r=ref.units[kind];
    for(const [key,source] of [['hp','HP'],['attack','Attack'],['speed','Speed'],['armor','MeleeArmor'],['pierceArmor','PierceArmor'],['trainTime','TrainTime'],['cooldown','ReloadTime'],['vision','LineOfSight']] as const)assert.equal(d[key],r[source]);
    assert.deepEqual(d.cost,{food:r.Cost.Food,gold:r.Cost.Gold});
    assert.deepEqual(UNIT_COMBAT[kind],{attacks:Object.fromEntries(r.Attacks.map((a:any)=>[a.Class,a.Amount])),armors:Object.fromEntries(r.Armours.map((a:any)=>[a.Class,a.Amount]))});
    const node=ref.treeNodes.find((n:any)=>n.node_id===r.ID);assert.equal(node.building_id,12);assert.equal(node.age_id,d.age);
  }
  assert.deepEqual(TECHS.eliteVarangianGuard.cost,{food:ref.upgrade.Cost.Food,gold:ref.upgrade.Cost.Gold});assert.equal(TECHS.eliteVarangianGuard.time,ref.upgrade.ResearchTime);
  const g=field(),p=g.state.players[1];p.age=4;p.techs=['eliteVarangianGuard'];
  for(const civ of Object.keys(CIVILIZATIONS) as Civilization[]){p.civilization=civ;assert.equal(unitRequirement('varangianGuard',p)===null,ref.civilizations[civ].includes(2703));assert.equal(techRequirement('eliteVarangianGuard',1,g.state)==='Unavailable to this civilization.',!ref.civilizations[civ].includes(2704));}
  p.civilization='byzantines';p.age=2;assert.match(unitRequirement('varangianGuard',p)!,/Castle/);
  const source=JSON.parse(readFileSync('assets/de-source.json','utf8')),ui=JSON.parse(readFileSync('assets/de-ui-source.json','utf8'));
  assert.equal(source.units.varangianGuard,2703);assert.equal(source.units.eliteVarangianGuard,2704);assert.equal(ui.icons['unit:varangianGuard'],'img/Unit/902.png');assert.equal(ui.icons['tech:eliteVarangianGuard'],'img/Unit/903.png');
});

test('paid Guard training and Elite research cancel, resume through saves, and upgrade existing and queued units once',()=>{
  const g=field(),p=g.state.players[1],b=g.addBuilding('barracks',1,30.5,30.5);g.rebuildGrid();
  assert.equal(g.train(b.id,'varangianGuard'),null);step(g,10);assert.equal(g.cancelProduction(b.id,0),true);assert.equal(p.resources.food,10000);assert.equal(p.resources.gold,10000);
  assert.equal(g.train(b.id,'varangianGuard'),null);step(g,29.9);assert.equal(g.units(1).length,0);
  const s=Game.deserialize(g.serialize());s.aiEnabled=false;step(s,.2);const u=s.units(1)[0];assert.equal(u.kind,'varangianGuard');assert.equal(u.hp,70);
  assert.match(s.research(b.id,'eliteVarangianGuard')!,/Imperial/);s.completeResearch(1,'imperialAge');
  assert.equal(s.research(b.id,'eliteVarangianGuard'),null);step(s,12);assert.equal(s.cancelProduction(b.id,0),true);assert.equal(s.state.players[1].resources.gold,9955);
  assert.equal(s.research(b.id,'eliteVarangianGuard'),null);assert.equal(s.train(b.id,'varangianGuard'),null);step(s,49.9);
  const saved=Game.deserialize(s.serialize());saved.aiEnabled=false;step(saved,.2);assert.equal((saved.get(u.id) as Unit).kind,'eliteVarangianGuard');assert.equal((saved.get(u.id) as Unit).hp,80);
  step(saved,30);assert.equal(saved.units(1).filter(u=>u.kind==='eliteVarangianGuard').length,2);assert.equal(saved.state.players[1].resources.gold,9435);assert.equal(saved.state.players[1].techs.filter(t=>t==='eliteVarangianGuard').length,1);
});

test('shock-infantry counters, Gambesons, Squires, Arson and Blacksmith upgrades apply to both Guard variants',()=>{
  const g=field(),p=g.state.players[1],guard=g.addUnit('varangianGuard',1,40,40),militia=opponent(g,'champion'),knight=opponent(g),house=g.addBuilding('house',2,45,45);
  const militiaDamage=attackDamage(militia,guard,g.state);assert.equal(militiaDamage,21);assert.equal(attackDamage(knight,guard,g.state),8);assert.equal(combatStats(guard,p).armors[29],0);
  assert.equal(combatStats(guard,p).armors[19],undefined,'regional infantry is not a unique-unit armor class');
  const buildingDamage=attackDamage(guard,house,g.state);
  for(const t of ['gambesons','squires','arson','forging','scaleMailArmor'] as const)g.completeResearch(1,t);
  assert.equal(unitStats('varangianGuard',p).pierceArmor,3);assert.equal(unitStats('eliteVarangianGuard',p).pierceArmor,4);near(unitStats('varangianGuard',p).speed,1.155);assert.equal(attackDamage(guard,house,g.state),buildingDamage+3);
  assert.equal(attackDamage(knight,guard,g.state),7);assert.equal(unitStats('spearman',p).pierceArmor,1);
});

test('provisional combat income uses the recorded task multiplier, and does not reward travel, idle or building attacks',()=>{
  near(VARANGIAN_COMBAT_GOLD_RATE,ref.goldTask.work_value_1*ref.resources[ref.goldTask.resource_multiplier]);
  const g=field(),p=g.state.players[1],u=g.addUnit('varangianGuard',1,40,40),e=opponent(g);u.stance='noAttack';const gold=p.resources.gold,gathered=p.gathered.gold;
  step(g,1);near(p.resources.gold,gold);g.command([u.id],{x:43,y:40});step(g,.1);near(p.resources.gold,gold);g.setOrder(u,{type:'idle'});Object.assign(u,{x:40,y:40});
  g.command([u.id],e,e.id);step(g,1);near(p.resources.gold-gold,VARANGIAN_COMBAT_GOLD_RATE);near(p.gathered.gold-gathered,VARANGIAN_COMBAT_GOLD_RATE);
  g.setOrder(u,{type:'idle'});step(g,1);near(p.resources.gold-gold,VARANGIAN_COMBAT_GOLD_RATE);
  const house=g.addBuilding('house',2,44,40);g.rebuildGrid();g.command([u.id],house,house.id);step(g,6);near(p.resources.gold-gold,VARANGIAN_COMBAT_GOLD_RATE);
});

test('combat income is conserved across a mid-fight save and cannot multiply with trample targets or dead victims',()=>{
  const g=field(),p=g.state.players[1],u=g.addUnit('varangianGuard',1,40,40),e=opponent(g);u.stance='noAttack';const bystander=opponent(g,'knight',40.7,40.3);g.completeResearch(1,'logistica');g.command([u.id],e,e.id);step(g,.7);
  const loaded=Game.deserialize(g.serialize());loaded.aiEnabled=false;step(g,1.2);step(loaded,1.2);
  near(p.resources.gold,loaded.state.players[1].resources.gold);near(p.resources.gold-10000,VARANGIAN_COMBAT_GOLD_RATE*1.9);assert.ok(bystander.hp<100);
  e.hp=0;g.setOrder(u,{type:'attack',target:e.id});const before=p.resources.gold;step(g,.1);near(p.resources.gold,before);
});

test('current Logistica adds five nearby trample damage to Guards and Cataphracts without repeating the retired infantry bonus',()=>{
  for(const kind of ['varangianGuard','eliteVarangianGuard','cataphract','eliteCataphract'] as const){
    const g=field(),p=g.state.players[1],u=g.addUnit(kind,1,40,40),e=opponent(g),nearby=opponent(g,'knight',40.7,40.3),far=opponent(g,'knight',40.7,42),ally=g.addUnit('knight',1,40.7,40.4);u.stance=ally.stance='noAttack';
    const before=combatStats(u,p).attacks[1];g.command([u.id],e,e.id);step(g,.1);assert.equal(nearby.hp,100);
    g.completeResearch(1,'logistica');assert.equal(combatStats(u,p).attacks[1],before);assert.equal(unitStats(kind,p).splash,ref.researchedBlast.width_tiles);
    u.cooldown=0;step(g,.1);assert.equal(nearby.hp,95);assert.equal(far.hp,100);assert.equal(ally.hp,100);
    if(kind==='cataphract')assert.equal(before,13);if(kind==='eliteCataphract')assert.equal(before,18);
  }
});

test('Byzantine AI researches and trains the regional Barracks line in Castle and Imperial ages',()=>{
  const g=field(),p=g.state.players[2];p.civilization='byzantines';const barracks=g.addBuilding('barracks',2,30.5,30.5);g.rebuildGrid();
  p.techs=['arson','gambesons','pikeman'];g.state.ai.nextThink=0;updateAI(g);assert.equal(barracks.queue[0]?.kind,'varangianGuard');
  barracks.queue=[];p.age=4;g.state.ai.nextThink=0;updateAI(g);assert.equal(barracks.queue[0]?.kind,'eliteVarangianGuard');assert.equal(barracks.queue[0]?.type,'tech');
});
