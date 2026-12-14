import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game } from '../src/game/engine';
import { applyCommand } from '../src/game/commands';
import { CIVILIZATIONS, UNITS } from '../src/game/data';
import { UNIT_COMBAT } from '../src/game/combat-classes';
import { UNIT_RADII } from '../src/game/ranged-data';
import { attackDamage, canBoard, unitRequirement, unitStats } from '../src/game/rules';
import type { Unit, UnitKind } from '../src/game/types';

const ref = JSON.parse(readFileSync(new URL('./fixtures/de-siege-tower-reference.json',import.meta.url),'utf8'));
const step = (g: Game, seconds: number) => { for(let i=0;i<Math.round(seconds*10);i++) g.tick(.1); };
function field(corridor = false) {
  const g = new Game(803); g.aiEnabled = false;
  g.state.nodes=[]; g.state.units=[]; g.state.buildings=[]; g.state.terrain.fill(corridor ? 2 : 0);
  if(corridor) for(let x=25;x<56;x++) g.state.terrain[40*g.state.size+x]=0;
  g.state.fog.fill(2); g.state.opponentView.fog.fill(2); g.state.fogTimer=1e9;
  for(const owner of [1,2] as const) { g.state.players[owner].age=3; g.state.players[owner].resources={food:10000,wood:10000,gold:10000,stone:10000}; }
  g.addBuilding('townCenter',1,8,8); g.addBuilding('townCenter',2,g.state.size-8,g.state.size-8);
  g.rebuildGrid(); return g;
}
function load(g: Game, tower: Unit, kind: UnitKind = 'archer') {
  const u=g.addUnit(kind,tower.owner,tower.x-.2,tower.y); u.stance='noAttack';
  g.command([u.id],tower,tower.id,false,false,undefined,tower.owner); step(g,.1); assert.equal(u.garrisonedIn,tower.id); return u;
}

test('Siege Tower stats, Castle Workshop access, armor classes and art map retain current DE evidence',()=>{
  const d=UNITS.siegeTower,r=ref.unit; assert.equal(ref.primarySource.gameUpdate,188329);
  for(const [key,source] of [['hp','HP'],['speed','Speed'],['armor','MeleeArmor'],['pierceArmor','PierceArmor'],['trainTime','TrainTime'],['cargo','GarrisonCapacity'],['vision','LineOfSight']] as const) assert.equal(d[key],r[source]);
  assert.deepEqual(d.cost,{wood:r.Cost.Wood,gold:r.Cost.Gold}); assert.equal(d.attack,0);
  assert.deepEqual(UNIT_COMBAT.siegeTower,{attacks:{},armors:Object.fromEntries(r.Armours.map((a:any)=>[a.Class,a.Amount]))});
  assert.equal(UNIT_RADII.siegeTower,Number(ref.olderUnit.CollisionSize.x));
  const g=field(),p=g.state.players[1];
  for(const civ of Object.keys(CIVILIZATIONS) as (keyof typeof CIVILIZATIONS)[]) {
    p.civilization=civ; assert.equal(ref.civilizations[civ].available,true); const node=ref.civilizations[civ].treeNode;
    assert.equal(node.age_id,d.age); assert.equal(node.building_id,49); p.age=2; assert.match(unitRequirement('siegeTower',p)!,/Castle/);p.age=3;assert.equal(unitRequirement('siegeTower',p),null);
  }
  const source=JSON.parse(readFileSync('assets/de-source.json','utf8')),ui=JSON.parse(readFileSync('assets/de-ui-source.json','utf8'));
  assert.equal(source.units.siegeTower,1105);assert.equal(ui.icons['unit:siegeTower'],'img/Unit/212.png');
});

test('paid Tower production cancels fully and continues once through a save',()=>{
  const g=field(),p=g.state.players[1],workshop=g.addBuilding('siegeWorkshop',1,30,30);g.rebuildGrid();
  p.age=2;assert.match(g.train(workshop.id,'siegeTower')!,/Castle/);p.age=3;
  assert.equal(g.train(workshop.id,'siegeTower'),null);step(g,15);assert.equal(g.cancelProduction(workshop.id,0),true);assert.equal(p.resources.wood,10000);assert.equal(p.resources.gold,10000);
  assert.equal(g.train(workshop.id,'siegeTower'),null);step(g,35.9);assert.equal(g.units(1).length,0);
  const saved=Game.deserialize(g.serialize());saved.aiEnabled=false;step(saved,.2);const u=saved.units(1)[0];assert.equal(u.kind,'siegeTower');assert.equal(u.hp,175);assert.equal(u.cargo.length,0);
  assert.equal(saved.state.players[1].resources.wood,9900);assert.equal(saved.state.players[1].resources.gold,9880);step(saved,1);assert.equal(saved.units(1).length,1);
});

test('Towers carry ten foot passengers and reject mounted, mechanical, hostile and nested cargo',()=>{
  const g=field(),t=g.addUnit('siegeTower',1,36.5,40.5);
  for(const kind of ['villager','militia','spearman','archer','skirmisher','handCannoneer','monk','king','petard','eagleScout'] as UnitKind[]) load(g,t,kind);
  assert.equal(t.cargo.length,10);const extra=g.addUnit('archer',1,t.x,t.y);g.command([extra.id],t,t.id);step(g,.1);assert.equal(extra.garrisonedIn,null);
  for(const kind of ['knight','cavalryArcher','missionary','tradeCart','ram','siegeTower','mangonel','galley'] as UnitKind[]) assert.equal(canBoard(g.addUnit(kind,1,30.5,30.5),t),false,kind);
  assert.equal(canBoard(g.addUnit('militia',2,35.5,40.5),t),false);assert.equal(canBoard(t,g.addUnit('transportShip',1,30.5,30.5)),false);
  const saved=Game.deserialize(g.serialize());assert.deepEqual((saved.get(t.id) as Unit).cargo,t.cargo);
  for(const corrupt of [(s:any)=>s.units.find((u:any)=>u.id===t.cargo[0]).kind='knight',(s:any)=>s.units.find((u:any)=>u.id===t.id).cargo.push(t.cargo[0]),(s:any)=>s.units.find((u:any)=>u.id===t.cargo[0]).owner=2]) { const s=JSON.parse(g.serialize());corrupt(s);assert.throws(()=>Game.deserialize(JSON.stringify(s)),/damaged/); }
});

test('Towers cross stone and palisade walls, stay outside, and preserve a queued exit order across saves',()=>{
  for(const kind of ['wall','palisade'] as const) {
    const g=field(true),t=g.addUnit('siegeTower',1,36.5,40.5),u=load(g,t),v=load(g,t,'spearman'),wall=g.addBuilding(kind,2,40.5,40.5);g.rebuildGrid();
    g.command([t.id],wall,wall.id,false,false,'patrol');assert.equal(t.order.type,'patrol');
    g.command([t.id],wall,wall.id);assert.equal(t.order.type,'unload');g.command([t.id],{x:33.5,y:40.5},undefined,false,true);step(g,1.5);
    const s=Game.deserialize(g.serialize());s.aiEnabled=false;step(s,10);
    for(const id of [u.id,v.id]) { const p=s.get(id) as Unit;assert.equal(p.garrisonedIn,null);assert.ok(p.x>41&&p.x<42);assert.equal(p.hp,UNITS[p.kind].hp); }
    const carrier=s.get(t.id) as Unit;assert.equal(carrier.cargo.length,0);assert.ok(carrier.x<35);assert.equal((s.get(wall.id) as any).hp,wall.hp);
  }
});

test('blocked far tiles and double walls cannot be crossed; removing a new obstruction resumes unloading',()=>{
  const g=field(true),t=g.addUnit('siegeTower',1,39.5,40.5),u=load(g,t),wall=g.addBuilding('wall',2,40.5,40.5);g.rebuildGrid();
  g.command([t.id],wall,wall.id);assert.equal(t.order.type,'unload');const second=g.addBuilding('palisade',2,41.5,40.5);g.rebuildGrid();step(g,2);assert.equal(u.garrisonedIn,t.id);
  g.setOrder(t,{type:'idle'});assert.equal(g.unloadAt(t,wall),false);second.hp=0;step(g,.1);assert.equal(g.unloadAt(t,wall),true);
  const blocker=g.addBuilding('outpost',2,41.5,40.5);g.rebuildGrid();step(g,1);assert.equal(u.garrisonedIn,t.id);blocker.hp=0;step(g,1);assert.equal(u.garrisonedIn,null);assert.ok(u.x>41);
});

test('hidden walls, gates, water, removed walls and forged unload coordinates never teleport passengers',()=>{
  const g=field(true),t=g.addUnit('siegeTower',1,39.5,40.5),u=load(g,t),wall=g.addBuilding('wall',2,40.5,40.5);g.rebuildGrid();
  g.state.fog.fill(0);g.command([t.id],wall,wall.id);assert.equal(t.order.type,'move');assert.equal(u.garrisonedIn,t.id);
  g.state.fog.fill(2);g.command([t.id],wall,wall.id);const invalid=JSON.parse(g.serialize());invalid.units.find((v:any)=>v.id===t.id).order.land.x+=5;assert.throws(()=>Game.deserialize(JSON.stringify(invalid)),/damaged/);
  g.state.terrain[40*g.state.size+41]=2;g.rebuildGrid();step(g,1);assert.equal(u.garrisonedIn,t.id);
  wall.hp=0;step(g,.2);assert.equal(u.garrisonedIn,t.id);assert.equal(t.order.type,'idle');
  const gate=g.addBuilding('gate',2,41,40);g.rebuildGrid();g.command([t.id],gate,gate.id);step(g,2);assert.equal(u.garrisonedIn,t.id);assert.notEqual(t.order.type,'unload');
});

test('local unload, stop and carrier death release passengers safely on the same side',()=>{
  for(const action of ['unload','death','ungarrison'] as const) {
    const g=field(true),t=g.addUnit('siegeTower',1,39.5,40.5),u=load(g,t),wall=g.addBuilding('wall',2,40.5,40.5);g.rebuildGrid();
    g.command([t.id],wall,wall.id);applyCommand(g,1,{type:'stop',ids:[t.id]});step(g,1);assert.equal(u.garrisonedIn,t.id);
    if(action==='unload')g.unloadAt(t,{x:38.5,y:40.5});else if(action==='death')g.deleteEntity(t.id);else g.ungarrison(t.id);step(g,3);
    assert.equal(u.garrisonedIn,null);assert.ok(u.x<40);assert.ok(u.hp>0);assert.doesNotThrow(()=>Game.deserialize(g.serialize()));
  }
});

test('Towers resist arrows, take extra melee damage, cannot attack and accept villager repairs',()=>{
  const g=field(),t=g.addUnit('siegeTower',1,39.5,40.5),archer=g.addUnit('archer',2,45.5,40.5),sword=g.addUnit('militia',2,46.5,40.5);archer.stance=sword.stance='noAttack';
  assert.equal(attackDamage(archer,t,g.state),1);assert.equal(attackDamage(sword,t,g.state),6);
  g.command([t.id],sword,sword.id);step(g,2);assert.equal(sword.hp,40);assert.equal(g.state.projectiles.length,0);
  t.hp=100;const worker=g.addUnit('villager',1,39.5,41);g.command([worker.id],t,t.id);assert.equal(worker.order.type,'repair');step(g,2);assert.ok(t.hp>100);assert.ok(g.state.players[1].resources.wood<10000);
  g.command([worker.id],t,t.id,false,false,'follow');assert.equal(worker.order.type,'follow');
  g.command([worker.id],t,t.id,false,false,'guard');assert.equal(worker.order.type,'guard');
  g.command([worker.id],t,t.id,false,false,'garrison');step(g,.1);assert.equal(worker.garrisonedIn,t.id);
  g.state.players[1].civilization='celts';g.completeResearch(1,'furorCeltica');assert.equal(unitStats('siegeTower',g.state.players[1]).hp,245);
});

test('Monks must reach a Tower to convert it; passengers and save references transfer together',()=>{
  const g=field(true),t=g.addUnit('siegeTower',2,43.5,40.5),passenger=load(g,t),monk=g.addUnit('monk',1,36.5,40.5),wall=g.addBuilding('palisade',2,40.5,40.5);g.rebuildGrid();
  g.command([monk.id],t,t.id);step(g,15);assert.equal(t.owner,2);assert.equal(monk.work,0);assert.equal(monk.faith,100);
  wall.hp=0;step(g,25);assert.equal(t.owner,1);assert.equal(passenger.owner,1);assert.equal(passenger.garrisonedIn,t.id);assert.ok(monk.faith<100);assert.ok(!g.state.players[1].techs.includes('redemption'));
  const saved=Game.deserialize(g.serialize());assert.equal((saved.get(passenger.id) as Unit).owner,1);assert.deepEqual((saved.get(t.id) as Unit).cargo,[passenger.id]);
});
