import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/game/engine';
import { applyCommand, validCommand } from '../src/game/commands';
import type { Unit } from '../src/game/types';

function field() {
  const g = new Game(803); g.aiEnabled = false; g.state.units = []; g.state.nodes = []; g.state.terrain.fill(0);
  g.state.fog.fill(2); g.state.opponentView.fog.fill(2); g.state.fogTimer = 1e9;
  for (const owner of [1, 2] as const) g.state.players[owner].resources = { food: 10000, wood: 10000, gold: 10000, stone: 10000 };
  g.rebuildGrid(); return g;
}
const step = (g: Game, seconds: number) => { for (let i = 0; i < seconds * 10; i++) g.tick(.1); };

test('authenticated ownership rejects foreign or mixed selections before any mutation', () => {
  const g = field(), a = g.addUnit('villager', 1, 40, 40), b = g.addUnit('villager', 2, 42, 40), original = g.serialize();
  for (const action of [{ type: 'delete', ids: [b.id, a.id] }, { type: 'command', ids: [a.id], point: { x: 50, y: 50 }, owner: 1 }, { type: 'stance', ids: [a.id], stance: 'noAttack' }, { type: 'formation', ids: [a.id], formation: 'spread' }]) {
    assert.match(applyCommand(g, 2, action)!, /own living/); assert.equal(g.serialize(), original);
  }
  const town = g.buildings(1)[0];
  for (const action of [{ type: 'train', id: town.id, kind: 'villager' }, { type: 'research', id: town.id, kind: 'loom' }, { type: 'cancel', id: town.id, index: 0 }, { type: 'ungarrison', id: town.id }, { type: 'gate', id: town.id }]) assert.match(applyCommand(g, 2, action)!, /own living/);
  assert.equal(g.serialize(), original);
});

test('extra selection or entity fields cannot bypass command ownership or replace the actual target',()=>{
  const g=field(),owned=g.addUnit('militia',1,40,40),foreign=g.addUnit('militia',2,42,40),town=g.buildings(2)[0];
  const held=g.addUnit('villager',2,town.x,town.y);held.garrisonedIn=town.id;town.garrison.push(held.id);assert.equal(g.train(town.id,'villager'),null);const before=g.serialize();
  for(const ids of [[],[owned.id],null,'invalid',{}])for(const action of [{type:'train',id:town.id,kind:'villager'},{type:'research',id:town.id,kind:'loom'},{type:'cancel',id:town.id,index:0},{type:'ungarrison',id:town.id},{type:'ungarrison',id:town.id,unitId:held.id},{type:'gate',id:town.id}]){assert.match(applyCommand(g,1,{...action,ids})!,/own living/);assert.equal(g.serialize(),before);}
  for(const action of [{type:'delete',ids:[owned.id,foreign.id]},{type:'stop',ids:[foreign.id]},{type:'command',ids:[foreign.id],point:{x:45,y:45}},{type:'stance',ids:[foreign.id],stance:'noAttack'}]){assert.match(applyCommand(g,1,{...action,id:owned.id})!,/own living/);assert.equal(g.serialize(),before);}
});

test('both players can queue movement, gather, repair and attack using their own visibility', () => {
  const g = field(), v = g.addUnit('villager', 2, 40, 40), enemy = g.addUnit('militia', 1, 42, 40);
  const tree = { entity: 'resource' as const, id: g.state.nextId++, kind: 'tree' as const, resource: 'wood' as const, x: 42, y: 42, amount: 100, variant: 0 }; g.state.nodes.push(tree);
  assert.equal(applyCommand(g, 2, { type: 'command', ids: [v.id], point: tree, target: tree.id }), null); assert.equal(v.order.type, 'gather');
  assert.equal(applyCommand(g, 2, { type: 'command', ids: [v.id], point: { x: 45, y: 45 }, queued: true }), null); assert.equal(v.orders[0].type, 'move');
  const house = g.addBuilding('house', 2, 44, 40); house.hp -= 20;
  applyCommand(g, 2, { type: 'command', ids: [v.id], point: house, target: house.id }); assert.equal(v.order.type, 'repair');
  applyCommand(g, 2, { type: 'command', ids: [v.id], point: enemy, target: enemy.id }); assert.equal(v.order.type, 'attack');
  g.state.opponentView.fog.fill(0); applyCommand(g, 2, { type: 'command', ids: [v.id], point: { x: 50, y: 50 }, target: enemy.id });
  assert.equal(v.order.type, 'move', 'player one sight cannot reveal a target to player two');
  applyCommand(g, 2, { type: 'stance', ids: [v.id], stance: 'standGround' }); assert.equal(v.stance, 'standGround');
  applyCommand(g, 2, { type: 'formation', ids: [v.id], formation: 'spread' }); assert.equal(v.formation, 'spread');
  applyCommand(g, 2, { type: 'stop', ids: [v.id] }); assert.equal(v.order.type, 'idle'); assert.deepEqual(v.orders, []);
});

test('player two production, paid research and cancellation affect only that player and survive saving', () => {
  const g = field(), town = g.buildings(2)[0], before = { ...g.state.players[2].resources }, other = { ...g.state.players[1].resources };
  assert.equal(applyCommand(g, 2, { type: 'train', id: town.id, kind: 'villager' }), null);
  assert.equal(g.state.players[2].resources.food, before.food - 50);
  step(g, 25.1); assert.ok(g.units(2).some(u => u.kind === 'villager'));
  assert.equal(applyCommand(g, 2, { type: 'research', id: town.id, kind: 'loom' }), null); step(g, 5);
  const loaded = Game.deserialize(g.serialize()); loaded.aiEnabled = false;
  assert.equal(applyCommand(loaded, 2, { type: 'cancel', id: town.id, index: 0 }), null);
  assert.deepEqual(loaded.state.players[2].resources, { ...before, food: before.food - 50 }); assert.deepEqual(loaded.state.players[1].resources, other);
  assert.deepEqual(loaded.state.players[2].research, []);
});

test('player two walls and foundation refunds use its builders and stockpile', () => {
  const g = field(), v = g.addUnit('villager', 2, 40, 40), otherWood = g.state.players[1].resources.wood, wood = g.state.players[2].resources.wood;
  assert.equal(applyCommand(g, 2, { type: 'place', kind: 'house', point: { x: 44, y: 40 }, ids: [v.id] }), null);
  const house = g.buildings(2).find(b => b.kind === 'house')!; house.progress = .25;
  assert.equal(applyCommand(g, 2, { type: 'delete', ids: [house.id] }), null); assert.equal(g.state.players[2].resources.wood, wood - 25 * .25);
  assert.match(applyCommand(g, 2, { type: 'delete', ids: [house.id] })!, /living/); assert.equal(g.state.players[2].resources.wood, wood - 25 * .25);
  assert.equal(applyCommand(g, 2, { type: 'wall', kind: 'palisade', from: { x: 48.5, y: 40.5 }, to: { x: 50.5, y: 40.5 }, ids: [v.id] }), null);
  assert.equal(g.buildings(2).filter(b => b.kind === 'palisade').length, 3); assert.equal(g.state.players[1].resources.wood, otherWood);
});

test('player two can heal, garrison, unload, toggle gates and trade without controlling the other side', () => {
  const g = field(), monk = g.addUnit('monk', 2, 40, 40), v = g.addUnit('villager', 2, 40.5, 40.5), town = g.addBuilding('townCenter', 2, 43, 43);
  v.hp -= 10; applyCommand(g, 2, { type: 'command', ids: [monk.id], point: v, target: v.id }); assert.equal(monk.order.type, 'heal');
  applyCommand(g, 2, { type: 'command', ids: [v.id], point: town, target: town.id, mode: 'garrison' }); step(g, 5); assert.equal(v.garrisonedIn, town.id);
  applyCommand(g, 2, { type: 'ungarrison', id: town.id }); assert.equal(v.garrisonedIn, null);
  const gate = g.addBuilding('gate', 2, 50, 50); applyCommand(g, 2, { type: 'gate', id: gate.id }); assert.equal(gate.gateLocked, true);
  const farm = g.addBuilding('farm', 2, 54, 50); applyCommand(g, 2, { type: 'reseed', id: farm.id }); assert.equal(farm.autoReseed, false);
  g.addBuilding('market', 2, 55, 55); const gold = g.state.players[2].resources.gold, wood = g.state.players[2].resources.wood;
  applyCommand(g, 2, { type: 'trade', resource: 'wood', buy: true }); assert.equal(g.state.players[2].resources.wood, wood + 100); assert.ok(g.state.players[2].resources.gold < gold);
  const treb = g.addUnit('trebuchet', 2, 60, 60); applyCommand(g, 2, { type: 'unpack', ids: [treb.id] }); step(g, 5.1); assert.equal(treb.packed, false);
});

test('malformed intents cannot inject state, bypass bounds, refund arbitrary entries or control the AI', () => {
  const g = field(), v = g.addUnit('villager', 2, 40, 40), initial = g.serialize();
  for (const c of [null, [], { type: 'tick', dt: 100 }, { type: 'completeResearch', tech: 'imperialAge' }, { type: 'command', ids: [v.id], point: { x: Infinity, y: 1 } }, { type: 'command', ids: [v.id, v.id], point: { x: 1, y: 1 } }, { type: 'command', ids: [v.id], point: { x: 96, y: 1 } }, { type: 'train', id: v.id, kind: '__proto__' }, { type: 'cancel', id: v.id, index: -1 }, { type: 'stance', ids: [v.id], stance: 'cheat' }]) {
    assert.equal(validCommand(c, g.state.size), false); assert.equal(applyCommand(g, 2, c), 'Invalid command.'); assert.equal(g.serialize(), initial);
  }
  g.state.ai.nextThink = 0; step(g, 2); assert.equal(g.state.ai.nextThink, 0); assert.equal(g.units(2)[0].order.type, 'idle');
  assert.equal(Game.deserialize(g.serialize()).aiEnabled, true, 'ordinary saves keep their scripted opponent');
  applyCommand(g, 2, { type: 'resign' }); assert.equal(g.state.status, 'victory'); const ended = g.serialize();
  assert.equal(applyCommand(g, 2, { type: 'delete', ids: [v.id] }), 'The battle has ended.'); assert.equal(g.serialize(), ended);
});
