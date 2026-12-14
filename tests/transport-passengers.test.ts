import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/game/engine';
import { applyCommand, validCommand } from '../src/game/commands';
import { playerView } from '../src/network/view';
import type { Owner, Unit } from '../src/game/types';

const step=(g:Game,seconds:number)=>{for(let i=0;i<seconds*10;i++)g.tick(.1);};
function coast(owner:Owner=1){
  const g=new Game(803);g.aiEnabled=false;g.state.units=[];g.state.nodes=[];g.state.terrain.fill(0);g.state.fog.fill(2);g.state.opponentView.fog.fill(2);g.state.fogTimer=g.state.ai.nextThink=g.state.ai.nextRaid=1e9;
  for(let y=0;y<g.state.size;y++)for(let x=40;x<56;x++)g.state.terrain[y*g.state.size+x]=2;
  const ship=g.addUnit('transportShip',owner,40.5,45.5),units=[0,1,2].map(i=>{const u=g.addUnit('militia',owner,ship.x,ship.y);u.hp=10+i*10;u.garrisonedIn=ship.id;ship.cargo.push(u.id);return u;});g.rebuildGrid();return{g,ship,units};
}

test('a selected passenger crosses to a reachable shore through saving while neighbors stay aboard and its queued land order resumes',()=>{
  for(const owner of [1,2] as const){const {g,ship,units}=coast(owner);units[1].orders=[{type:'move',x:61.5,y:45.5}];const resources={...g.state.players[owner].resources};
    assert.equal(applyCommand(g,owner,{type:'unloadUnit',id:ship.id,unitId:units[1].id,point:{x:62.5,y:45.5}}),null);step(g,2);
    assert.equal(ship.order.type,'unload');assert.ok(ship.x>40.5&&ship.x<55.5);const loaded=Game.deserialize(g.serialize());loaded.aiEnabled=false;step(loaded,35);
    const boat=loaded.get(ship.id) as Unit,chosen=loaded.get(units[1].id) as Unit;assert.deepEqual(boat.cargo,[units[0].id,units[2].id]);assert.equal(chosen.garrisonedIn,null);assert.equal(chosen.hp,20);assert.ok(chosen.x>61);assert.equal(loaded.state.terrain[Math.floor(chosen.y)*loaded.state.size+Math.floor(chosen.x)],0);assert.equal(boat.order.type,'idle');
    for(const id of boat.cargo)assert.equal((loaded.get(id) as Unit).garrisonedIn,boat.id);assert.deepEqual(loaded.state.players[owner].resources,resources);assert.equal(loaded.population(owner),4);
  }
});

test('an unreachable shore rejects the command; a blocked chosen landing retains everyone until it reopens',()=>{
  const {g,ship,units}=coast();assert.equal(g.unloadUnit(ship.id,units[2].id,{x:62.5,y:45.5}),null);const order=ship.order;if(order.type!=='unload')assert.fail('Missing unload order');
  const wall=g.addBuilding('palisade',1,order.land.x,order.land.y);g.rebuildGrid();step(g,30);assert.equal(ship.order.type,'unload');assert.deepEqual(ship.cargo,units.map(u=>u.id));assert.ok(units.every(u=>u.garrisonedIn===ship.id));
  wall.hp=0;g.rebuildGrid();step(g,1);assert.deepEqual(ship.cargo,[units[0].id,units[1].id]);assert.equal(units[2].garrisonedIn,null);
  g.state.terrain.fill(2);g.rebuildGrid();const before=g.serialize();assert.match(g.unloadUnit(ship.id,units[0].id,{x:62.5,y:45.5})!,/No reachable landing/);assert.equal(g.serialize(),before);
});

test('queued individual landings retain identities and a repeated stale target cannot unload the next passenger',()=>{
  const {g,ship,units}=coast();g.setOrder(ship,{type:'move',x:44.5,y:43.5});
  for(const [unit,point] of [[units[0],{x:32.5,y:45.5}],[units[1],{x:62.5,y:45.5}],[units[0],{x:62.5,y:45.5}]] as const)assert.equal(applyCommand(g,1,{type:'unloadUnit',id:ship.id,unitId:unit.id,point,queued:true}),null);
  g.setOrder(ship,{type:'move',x:48.5,y:60.5},true);const loaded=Game.deserialize(g.serialize());loaded.aiEnabled=false;step(loaded,120);
  const boat=loaded.get(ship.id) as Unit;assert.deepEqual(boat.cargo,[units[2].id]);assert.ok((loaded.get(units[0].id) as Unit).x<40);assert.ok((loaded.get(units[1].id) as Unit).x>=56);assert.equal((loaded.get(units[2].id) as Unit).garrisonedIn,boat.id);assert.equal(boat.order.type,'idle');assert.ok(Math.hypot(boat.x-48.5,boat.y-60.5)<.5);assert.deepEqual(boat.orders,[]);
});

test('malformed, foreign, unrelated and stale passenger commands fail atomically and enemy views hide the selected passenger',()=>{
  const {g,ship,units}=coast(),enemy=g.addUnit('militia',2,39,45),outside=g.addUnit('militia',1,39,46),point={x:62.5,y:45.5},command={type:'unloadUnit',id:ship.id,unitId:units[1].id,point},before=g.serialize();
  for(const patch of [{unitId:0},{unitId:-1},{unitId:1.5},{unitId:'1'},{unitId:Infinity},{unitId:Number.MAX_SAFE_INTEGER+1},{point:{x:-1,y:45}},{point:{x:62,y:NaN}},{point:null},{queued:'yes'}]){const c={...command,...patch};assert.equal(validCommand(c,g.state.size),false);assert.equal(applyCommand(g,1,c),'Invalid command.');assert.equal(g.serialize(),before);}
  assert.match(applyCommand(g,2,{...command,owner:1})!,/own living/);assert.equal(g.serialize(),before);
  for(const unitId of [enemy.id,outside.id,ship.id,999999]){assert.match(applyCommand(g,1,{...command,unitId})!,/no longer aboard/);assert.equal(g.serialize(),before);}
  assert.equal(applyCommand(g,1,command),null);const own=playerView(g.state,1),other=playerView(g.state,2);assert.deepEqual(own.units.find(u=>u.id===ship.id)!.order,ship.order);assert.deepEqual(other.units.find(u=>u.id===ship.id)!.order,{type:'idle'});assert.deepEqual(other.units.find(u=>u.id===ship.id)!.cargo,[]);assert.ok(!other.units.some(u=>units.some(x=>x.id===u.id)));
  step(g,30);const after=g.serialize();assert.match(applyCommand(g,1,command)!,/no longer aboard/);assert.equal(g.serialize(),after);
});

test('saves validate passenger order IDs and carrier kinds; absent saved targets stop safely without substituting another unit',()=>{
  const {g,ship,units}=coast();assert.equal(g.unloadUnit(ship.id,units[1].id,{x:62.5,y:45.5}),null);
  for(const unitId of [0,-1,1.5,'1',null,Number.MAX_SAFE_INTEGER+1]){const raw=JSON.parse(g.serialize());raw.units.find((u:any)=>u.id===ship.id).order.unitId=unitId;assert.throws(()=>Game.deserialize(JSON.stringify(raw)),/damaged/);}
  const raw=JSON.parse(g.serialize()),boat=raw.units.find((u:any)=>u.id===ship.id);boat.order.unitId=999999;const loaded=Game.deserialize(JSON.stringify(raw));loaded.aiEnabled=false;step(loaded,1);assert.deepEqual((loaded.get(ship.id) as Unit).cargo,units.map(u=>u.id));assert.equal((loaded.get(ship.id) as Unit).order.type,'idle');
  const bad=JSON.parse(g.serialize());bad.units.find((u:any)=>u.id===ship.id).kind='ram';assert.throws(()=>Game.deserialize(JSON.stringify(bad)),/damaged/);
  ship.hp=0;step(g,.1);assert.ok(!g.get(ship.id));assert.ok(units.every(u=>!g.get(u.id)),'a pending individual landing does not save passengers from a sinking transport');
});
