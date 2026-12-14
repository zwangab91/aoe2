import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/game/engine';
import { applyCommand, validCommand } from '../src/game/commands';
import { BUILDINGS } from '../src/game/data';
import type { Building, Unit, UnitKind } from '../src/game/types';

function field() {
  const g = new Game(803); g.aiEnabled = false; g.state.units = []; g.state.nodes = []; g.state.terrain.fill(0);
  g.state.fog.fill(2); g.state.opponentView.fog.fill(2); g.state.fogTimer = 1e9;
  for (const owner of [1, 2] as const) { g.state.players[owner].age = 4; g.state.players[owner].resources = {food:1000,wood:1000,gold:1000,stone:1000}; }
  return g;
}
function occupant(g: Game, host: Building | Unit, kind: UnitKind) {
  const u = g.addUnit(kind, host.owner, host.x, host.y); u.garrisonedIn = host.id;
  (host.entity === 'building' ? host.garrison : host.cargo).push(u.id); return u;
}
function perimeter(g: Game, b: Building, terrain: number) {
  const half = BUILDINGS[b.kind].size / 2;
  for (let y = Math.floor(b.y-half)-1; y <= b.y+half; y++) for (let x = Math.floor(b.x-half)-1; x <= b.x+half; x++) g.state.terrain[y*g.state.size+x] = terrain;
  g.rebuildGrid();
}

test('selective release identifies the requested occupant, follows the rally and leaves other occupants untouched', () => {
  const g = field(), b = g.addBuilding('castle', 1, 40, 40), units = [occupant(g,b,'archer'),occupant(g,b,'archer'),occupant(g,b,'knight')];
  units[1].hp = 7; b.rally = {x:50,y:45}; const before = [structuredClone(units[0]),structuredClone(units[2])], resources = {...g.state.players[1].resources}; g.rebuildGrid();
  assert.equal(applyCommand(g,1,{type:'ungarrison',id:b.id,unitId:units[1].id}),null);
  assert.equal(units[1].garrisonedIn,null); assert.equal(units[1].hp,7); assert.equal(units[1].order.type,'move');
  assert.deepEqual(b.garrison,[units[0].id,units[2].id]); assert.deepEqual([units[0],units[2]],before); assert.deepEqual(g.state.players[1].resources,resources); assert.equal(g.population(1),3);
  const after = g.serialize(); assert.match(applyCommand(g,1,{type:'ungarrison',id:b.id,unitId:units[1].id})!,/no longer garrisoned/); assert.equal(g.serialize(),after);
});

test('a blocked individual stays inside, then uses the only free exit without releasing its neighbor; Dock releases stay on water', () => {
  for (const naval of [false,true]) {
    const g=field(),b=g.addBuilding(naval?'dock':'barracks',1,40.5,40.5),one=occupant(g,b,naval?'fishingShip':'militia'),two=occupant(g,b,naval?'fishingShip':'militia');
    perimeter(g,b,naval?0:2); const before=g.serialize();
    assert.match(applyCommand(g,1,{type:'ungarrison',id:b.id,unitId:two.id,forced:true})!,/no clear exit/); assert.equal(g.serialize(),before);
    g.state.terrain[39*g.state.size+38]=naval?2:0;g.rebuildGrid();
    assert.equal(applyCommand(g,1,{type:'ungarrison',id:b.id,unitId:two.id}),null);assert.deepEqual(b.garrison,[one.id]);assert.equal(one.garrisonedIn,b.id);assert.deepEqual({x:two.x,y:two.y},{x:38.5,y:39.5});
    assert.match(applyCommand(g,1,{type:'ungarrison',id:b.id,unitId:one.id})!,/no clear exit/);assert.deepEqual(b.garrison,[one.id]);
  }
});

test('individual release survives upgrades and save/load alongside a paid partial queue and remaining occupants', () => {
  const g=field(),b=g.addBuilding('barracks',1,40.5,40.5),one=occupant(g,b,'militia'),two=occupant(g,b,'militia');g.rebuildGrid();g.command([b.id],b,b.id);
  assert.equal(g.train(b.id,'militia'),null);for(let i=0;i<40;i++)g.tick(.1);g.completeResearch(1,'manAtArms');
  const resources={...g.state.players[1].resources},queue=structuredClone(b.queue),loaded=Game.deserialize(g.serialize());loaded.aiEnabled=false;
  assert.equal(applyCommand(loaded,1,{type:'ungarrison',id:b.id,unitId:two.id}),null);assert.equal((loaded.get(two.id) as Unit).kind,'manAtArms');assert.equal((loaded.get(two.id) as Unit).order.type,'idle');
  assert.deepEqual((loaded.get(b.id) as Building).garrison,[one.id]);assert.deepEqual((loaded.get(b.id) as Building).queue,queue);
  const again=Game.deserialize(loaded.serialize());again.aiEnabled=false;for(let i=0;i<300;i++)again.tick(.1);
  assert.equal((again.get(b.id) as Building).garrison.length,2);assert.equal((again.get(two.id) as Unit).garrisonedIn,null);assert.deepEqual(again.state.players[1].resources,resources);assert.equal(again.population(1),3);
});

test('malformed, foreign, unrelated and stale occupant IDs fail atomically for either authenticated seat', () => {
  for(const owner of [1,2] as const){
    const g=field(),other=owner===1?2:1,b=g.addBuilding('castle',owner,40,40),neighbor=g.addBuilding('castle',owner,50,40),enemy=g.addBuilding('castle',other,60,40);
    const held=occupant(g,b,'militia'),elsewhere=occupant(g,neighbor,'militia'),foreign=occupant(g,enemy,'militia'),outside=g.addUnit('militia',owner,30,30);g.rebuildGrid();const before=g.serialize();
    for(const unitId of [null,0,-1,1.5,'1',[],{},NaN,Infinity,Number.MAX_SAFE_INTEGER+1]){const c={type:'ungarrison',id:b.id,unitId};assert.equal(validCommand(c,g.state.size),false);assert.equal(applyCommand(g,owner,c),'Invalid command.');assert.equal(g.serialize(),before);}
    for(const unitId of [elsewhere.id,foreign.id,outside.id,b.id,999999]){assert.match(applyCommand(g,owner,{type:'ungarrison',id:b.id,unitId})!,/no longer garrisoned/);assert.equal(g.serialize(),before);}
    assert.match(applyCommand(g,other,{type:'ungarrison',id:b.id,unitId:held.id,owner})!,/own living/);assert.equal(g.serialize(),before);
  }
});

test('rams and Siege Towers release one passenger and retain the rest; Transport Ships still require a shore unload', () => {
  for(const kind of ['ram','cappedRam','siegeRam','siegeTower'] as const){
    const g=field(),host=g.addUnit(kind,1,40.5,40.5),one=occupant(g,host,'militia'),two=occupant(g,host,'militia');two.orders=[{type:'move',x:45,y:45}];g.rebuildGrid();
    assert.equal(applyCommand(g,1,{type:'ungarrison',id:host.id,unitId:two.id}),null);assert.deepEqual(host.cargo,[one.id]);assert.equal(one.garrisonedIn,host.id);assert.equal(two.garrisonedIn,null);assert.equal(two.order.type,'move');assert.doesNotThrow(()=>Game.deserialize(g.serialize()));
  }
  const g=field(),ship=g.addUnit('transportShip',1,40.5,40.5),u=occupant(g,ship,'militia'),before=g.serialize();
  assert.match(applyCommand(g,1,{type:'ungarrison',id:ship.id,unitId:u.id})!,/no longer garrisoned/);assert.equal(g.serialize(),before);
});
