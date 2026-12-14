import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game } from '../src/game/engine';
import { applyCommand } from '../src/game/commands';
import { CIVILIZATIONS } from '../src/game/data';
import { buildingRequirement } from '../src/game/rules';
import type { Civilization, MapKind, Owner } from '../src/game/types';

const reference = JSON.parse(readFileSync(new URL('./fixtures/de-sudden-death-reference.json', import.meta.url), 'utf8'));
const step = (g: Game, seconds: number) => { for (let i = 0; i < Math.ceil(seconds * 10) && g.state.status === 'playing'; i++) g.tick(.1); };
const sudden = (options = {}) => { const g = new Game(803, 'standard', { mode: 'suddenDeath', ...options }); g.aiEnabled = false; return g; };

for (const map of reference.implementationScope.maps as MapKind[]) test(`Sudden Death on ${map} has one standard starting Town Center for each player`, () => {
  const g = sudden({ map, start: 'settlement', victory: 'standard' });
  assert.equal(g.state.options.start, 'standard'); assert.equal(g.state.options.victory, 'conquest'); assert.equal(g.state.options.map, map);
  assert.equal(g.state.size, 96); assert.equal(g.state.scenario, null);
  for (const owner of [1, 2] as Owner[]) {
    assert.equal(g.buildings(owner).filter(b => b.kind === 'townCenter').length, reference.rules.startingTownCenters);
    assert.equal(g.units(owner).filter(u => u.kind === 'villager').length, 3);
    assert.equal(g.units(owner).filter(u => u.kind === 'scout').length, 1);
    assert.equal(g.state.players[owner].age, 1);
  }
  step(g, 2); assert.equal(g.state.status, 'playing');
});

test('Sudden Death preserves each implemented civilization’s standard opening and bonuses', () => {
  for (const civilization of Object.keys(CIVILIZATIONS) as Civilization[]) {
    const settings = { civilization, enemyCivilization: civilization }, g = sudden(settings), normal = new Game(803, 'standard', settings);
    for (const owner of [1, 2] as Owner[]) {
      assert.deepEqual(g.state.players[owner].resources, normal.state.players[owner].resources);
      assert.deepEqual(g.state.players[owner].techs, normal.state.players[owner].techs);
      assert.deepEqual(g.units(owner).map(u => u.kind), normal.units(owner).map(u => u.kind));
      assert.equal(g.capacity(owner), normal.capacity(owner));
    }
  }
});

test('neither player can pay for extra or replacement Town Centers in any age, including before defeat is evaluated', () => {
  assert.equal(reference.rules.additionalTownCenters, false);
  for (const owner of [1, 2] as Owner[]) for (const age of [1, 2, 3, 4] as const) for (const existing of [true, false]) {
    const g = sudden(), p = g.state.players[owner]; p.age = age; p.resources = { food: 1000, wood: 1000, gold: 1000, stone: 1000 };
    if (!existing) g.buildings(owner).find(b => b.kind === 'townCenter')!.hp = 0;
    const before = structuredClone(p.resources), worker = g.units(owner).find(u => u.kind === 'villager')!;
    assert.match(buildingRequirement('townCenter', owner, g.state)!, /cannot be built in Sudden Death/);
    assert.match(applyCommand(g, owner, { type: 'place', kind: 'townCenter', point: { x: 45, y: 45 }, ids: [worker.id] })!, /cannot be built in Sudden Death/);
    assert.deepEqual(p.resources, before); assert.equal(g.buildings(owner).filter(b => b.kind === 'townCenter').length, Number(existing));
  }
});

test('Sudden Death still recruits villagers with paid, persistent Town Center queues', () => {
  const g = sudden(), town = g.buildings(1)[0]; assert.equal(g.train(town.id, 'villager'), null); step(g, 10);
  const copy = Game.deserialize(g.serialize()); copy.aiEnabled = false;
  assert.equal(copy.state.options.mode, 'suddenDeath'); assert.equal(copy.buildings(1)[0].queue.length, 1);
  step(copy, 16); assert.equal(copy.units(1).filter(u => u.kind === 'villager').length, 4); assert.equal(copy.state.players[1].resources.food, 150);
  assert.equal(copy.state.status, 'playing');
});

test('actual siege damage to either Town Center ends Sudden Death despite surviving castles and armies, including after a mid-battle save', () => {
  assert.equal(reference.rules.lossOnTownCenterDestruction, true);
  for (const victim of [1, 2] as Owner[]) {
    let g = sudden(); g.state.nodes = []; g.state.terrain.fill(0); g.state.units = [];
    const town = g.buildings(victim)[0], attacker: Owner = victim === 1 ? 2 : 1;
    const castle = g.addBuilding('castle', victim, town.x + 15, town.y + 15), survivor = g.addUnit('knight', victim, town.x + 18, town.y + 15);
    survivor.stance = 'noAttack'; const ram = g.addUnit('siegeRam', attacker, town.x + 3, town.y);
    g.rebuildGrid(); g.updateFog(); g.setOrder(ram, { type: 'attack', target: town.id }); step(g, 5);
    assert.ok(town.hp > 0 && town.hp < town.maxHp); assert.equal(g.state.status, 'playing');
    g = Game.deserialize(g.serialize()); g.aiEnabled = false; step(g, 90);
    assert.equal(g.state.status, victim === 1 ? 'defeat' : 'victory'); assert.ok(g.get(castle.id)); assert.ok(g.get(survivor.id));
    assert.equal(g.buildings(victim).some(b => b.kind === 'townCenter'), false);
  }
});

test('Wonder/relic timers cannot bypass Town Center survival, and ordinary conquest is unchanged', () => {
  const g = sudden({ victory: 'standard' }); g.addBuilding('wonder', 1, 45, 45);
  g.state.victoryTimers[1] = { wonder: 1e6, relic: 1e6 }; step(g, .2); assert.equal(g.state.status, 'playing');
  g.buildings(1)[0].hp = 0; step(g, .1); assert.equal(g.state.status, 'defeat');
  const normal = new Game(); normal.aiEnabled = false; const town = normal.buildings(1)[0]; town.hp = 0; step(normal, .1);
  assert.equal(normal.state.status, 'playing'); assert.equal(buildingRequirement('townCenter', 1, normal.state), null);
});

test('deleting the AI Town Center cannot trigger a paid rebuild before Sudden Death defeat', () => {
  const g = sudden(); g.aiEnabled = true; g.state.ai.nextThink = 0; const p = g.state.players[2]; p.resources = { food: 0, wood: 1000, gold: 0, stone: 1000 };
  const before = structuredClone(p.resources), town = g.buildings(2)[0];
  assert.equal(applyCommand(g, 2, { type: 'delete', ids: [town.id] }), null); step(g, .1);
  assert.equal(g.state.status, 'victory'); assert.deepEqual(p.resources, before); assert.equal(g.buildings(2).some(b => b.kind === 'townCenter'), false);
});

test('Sudden Death saves retain the fixed rules and reject unsupported Nomad and settlement combinations', () => {
  const g = sudden({ map: 'nomad', victory: 'strongholds' }); assert.equal(g.state.options.map, 'arabia');
  assert.equal(Game.deserialize(g.serialize()).state.options.mode, 'suddenDeath');
  for (const change of [{ map: 'nomad' }, { start: 'settlement' }, { victory: 'standard' }, { victory: 'strongholds' }]) {
    const raw = JSON.parse(g.serialize()); Object.assign(raw.options, change); assert.throws(() => Game.deserialize(JSON.stringify(raw)), /incompatible/);
  }
  g.buildings(2)[0].hp = 0; const pending = Game.deserialize(g.serialize()); pending.aiEnabled = false; step(pending, .1);
  assert.equal(pending.state.status, 'victory'); assert.equal(Game.deserialize(pending.serialize()).state.status, 'victory');
});
