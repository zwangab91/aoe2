import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/game/engine';
import { BUILDINGS } from '../src/game/data';
import type { Building, Owner } from '../src/game/types';

const step = (g: Game, seconds: number) => { for (let i = 0; i < Math.round(seconds * 10); i++) g.tick(.1); };
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-7, `${a} != ${b}`);
function field(owner: Owner = 1) {
  const g = new Game(803, 'standard', { civilization: 'britons', enemyCivilization: 'britons', populationLimit: 50 });
  g.state.units = []; g.state.nodes = []; g.state.buildings = []; g.state.terrain.fill(0);
  g.state.fog.fill(2); g.state.opponentView.fog.fill(2); g.state.fogTimer = 1e9; g.state.ai.nextThink = g.state.ai.nextRaid = 1e9;
  const town = g.addBuilding('townCenter', owner, 10, 10); g.addBuilding('townCenter', owner === 1 ? 2 : 1, 90, 90);
  for (let i = 0; i < 5; i++) g.addUnit('villager', owner, 20.5 + i, 20.5);
  for (const p of Object.values(g.state.players)) p.resources = { food: 10000, wood: 10000, gold: 10000, stone: 10000 };
  g.rebuildGrid(); return { g, town, p: g.state.players[owner] };
}

test('both players can pay for and refund queued units while housed, then resume after actual house construction', () => {
  for (const owner of [1, 2] as const) {
    const { g, town, p } = field(owner); assert.equal(g.population(owner), g.capacity(owner));
    assert.equal(g.train(town.id, 'villager'), null); assert.equal(g.train(town.id, 'villager'), null); near(p.resources.food, 9900);
    step(g, 30); assert.equal(town.queue.length, 2); near(town.queue[0].elapsed, 0); assert.equal(g.population(owner), 5);
    assert.equal(g.cancelProduction(town.id, 1, owner), true); near(p.resources.food, 9950);
    const worker = g.units(owner)[0], house = g.place('house', 20, 23, [worker.id], owner);
    assert.notEqual(typeof house, 'string'); step(g, 5); assert.ok((house as Building).progress < 1); near(town.queue[0].elapsed, 0);
    step(g, BUILDINGS.house.buildTime + 30);
    assert.equal((house as Building).progress, 1); assert.equal(g.capacity(owner), 10); assert.equal(g.population(owner), 6);
    assert.equal(town.queue.length, 0); near(p.resources.food, 9950); near(g.state.players[owner === 1 ? 2 : 1].resources.food, 10000);
  }
});

test('losing housing freezes completed work in the queue and Save/Continue preserves the paid remainder', () => {
  const { g, town, p } = field(), house = g.addBuilding('house', 1, 30, 30);
  assert.equal(g.train(town.id, 'villager'), null); step(g, 10); near(town.queue[0].elapsed, 10);
  g.deleteEntity(house.id); step(g, 50); near(town.queue[0].elapsed, 10);
  const loaded = Game.deserialize(g.serialize());
  for (const game of [g, loaded]) {
    const savedTown = game.get(town.id) as Building; near(savedTown.queue[0].elapsed, 10); assert.deepEqual(savedTown.queue[0].paidCost, { food: 50 });
    game.addBuilding('house', 1, 30, 30); step(game, 14.9); assert.equal(game.population(1), 5);
    step(game, .1); assert.equal(game.population(1), 6); assert.equal(savedTown.queue.length, 0); near(game.state.players[1].resources.food, 9950);
  }
  near(p.resources.food, 9950);
});

test('queues at the match population limit remain paid and two production buildings cannot claim the same free slot', () => {
  const { g, town, p } = field(); const second = g.addBuilding('townCenter', 1, 35, 10);
  for (let i = 0; i < 8; i++) g.addBuilding('house', 1, 5 + i * 4, 40);
  for (let i = 0; i < 45; i++) g.addUnit('villager', 1, 45 + i % 9, 20 + Math.floor(i / 9));
  g.rebuildGrid(); assert.equal(g.population(1), 50); assert.equal(g.capacity(1), 50);
  assert.equal(g.train(town.id, 'villager'), null); assert.equal(g.train(second.id, 'villager'), null); near(p.resources.food, 9900);
  g.addBuilding('house', 1, 50, 40); step(g, 30); assert.equal(g.capacity(1), 50); near(town.queue[0].elapsed, 0); near(second.queue[0].elapsed, 0);
  g.units(1)[0].hp = 0; step(g, 25); assert.equal(g.population(1), 50); assert.equal(town.queue.length + second.queue.length, 1);
  const blocked = [town, second].find(b => b.queue.length)!; const elapsed = blocked.queue[0].elapsed;
  step(g, 20); near(blocked.queue[0].elapsed, elapsed); assert.equal(g.population(1), 50);
  g.units(1)[0].hp = 0; step(g, 1); assert.equal(g.population(1), 50); assert.equal(blocked.queue.length, 0); near(p.resources.food, 9900);
});

test('full housing still enforces affordability and queue length, while research can run at the front', () => {
  const { g, town, p } = field();
  for (let i = 0; i < 15; i++) assert.equal(g.train(town.id, 'villager'), null);
  near(p.resources.food, 9250); assert.match(g.train(town.id, 'villager')!, /queue is full/); near(p.resources.food, 9250);
  for (let i = 14; i >= 0; i--) assert.equal(g.cancelProduction(town.id, i), true);
  near(p.resources.food, 10000); p.resources.food = 49;
  assert.match(g.train(town.id, 'villager')!, /Not enough resources/); near(p.resources.food, 49); assert.equal(town.queue.length, 0);
  assert.equal(g.research(town.id, 'loom'), null); step(g, 25); assert.ok(p.techs.includes('loom')); assert.equal(g.population(1), 5);
});
