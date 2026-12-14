import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game } from '../src/game/engine';
import { TECHS, UNITS } from '../src/game/data';
import { unitStats } from '../src/game/rules';
import type { Civilization, ResourceNode, Tech, Unit } from '../src/game/types';

const ref = JSON.parse(readFileSync(new URL('./fixtures/de-economy-reference.json', import.meta.url), 'utf8'));
const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-7, `${actual} != ${expected}`);
const step = (g: Game, seconds: number, dt = .1) => { for (let i = 0; i < Math.round(seconds / dt); i++) g.tick(dt); };
function field(civilization: Civilization = 'byzantines') {
  const g = new Game(803, 'standard', { civilization });
  g.state.units = []; g.state.nodes = []; g.state.buildings = []; g.state.terrain.fill(0);
  g.state.fog.fill(2); g.state.opponentView.fog.fill(2); g.state.fogTimer = 1e9;
  g.state.ai.nextThink = g.state.ai.nextRaid = 1e9;
  g.addBuilding('townCenter', 1, 5, 5); g.addBuilding('townCenter', 2, 90, 90);
  const p = g.state.players[1]; p.resources = { food: 10000, wood: 10000, gold: 10000, stone: 10000 };
  g.rebuildGrid(); return g;
}
function source(g: Game, kind: 'tree' | 'gold' | 'stone' | 'berries' | 'sheep') {
  const node: ResourceNode = { entity: 'resource', id: g.state.nextId++, kind, resource: kind === 'tree' ? 'wood' : kind === 'gold' || kind === 'stone' ? kind : 'food', x: 41, y: 40.5, amount: 1000, variant: 0 };
  g.state.nodes.push(node); g.rebuildGrid(); return node;
}

test('economic reference separates current prices/help from older multiply operators and worker records', () => {
  assert.equal(ref.primarySource.gameUpdate, 188329); assert.equal(ref.olderSource.gameUpdate, 147949);
  for (const [kind, record] of Object.entries(ref.techs) as [Tech, any][]) {
    const cost = Object.fromEntries(Object.entries(record.current.Cost).map(([k, v]) => [k.toLowerCase(), v]));
    assert.deepEqual(TECHS[kind].cost, cost); assert.equal(TECHS[kind].time, record.current.ResearchTime);
    const movement = kind === 'wheelbarrow' || kind === 'handCart';
    for (const c of record.selectedOlderCommands) { assert.equal(c.Type, 5); assert.equal(c.C, movement ? 5 : 13); assert.ok(Number(c.D) > 1); }
    assert.match(record.current.help, /faster/);
  }
  near(UNITS.villager.speed, Number(ref.olderWorkers['83'].Speed));
  assert.match(ref.limitations.join(' '), /carrying-capacity rounding are not validated/);
});

test('paid wood upgrades compound at completion, refund on cancellation, and affect delivered resources', () => {
  const g = field(), p = g.state.players[1], camp = g.addBuilding('lumberCamp', 1, 44, 40.5), node = source(g, 'tree');
  const u = g.addUnit('villager', 1, 40.5, 40.5); p.age = 4;
  assert.match(g.research(camp.id, 'bowSaw')!, /Double-Bit Axe/);
  assert.match(g.research(camp.id, 'twoManSaw')!, /Bow Saw/);
  for (const [tech, rate] of [[null, .39], ['doubleBitAxe', .468], ['bowSaw', .5616], ['twoManSaw', .61776]] as const) {
    if (tech) {
      const before = { ...p.resources };
      assert.equal(g.research(camp.id, tech), null); step(g, 3); assert.equal(p.techs.includes(tech), false);
      assert.equal(g.cancelProduction(camp.id, 0), true); assert.deepEqual(p.resources, before);
      assert.equal(g.research(camp.id, tech), null);
      for (const [r, cost] of Object.entries(TECHS[tech].cost)) near(p.resources[r as keyof typeof before], before[r as keyof typeof before] - cost);
      step(g, TECHS[tech].time - .1); assert.equal(p.techs.includes(tech), false); step(g, .1); assert.equal(p.techs.includes(tech), true);
    }
    g.setOrder(u, { type: 'gather', target: node.id });
    for (let i = 0; i < 200 && u.carrying === 0; i++) g.tick(.1);
    assert.ok(u.carrying > 0, 'worker reaches the tree'); const cargo = u.carrying, amount = node.amount;
    step(g, 10); near(u.carrying - cargo, rate * 10); near(amount - node.amount, rate * 10);
    const bank = p.resources.wood, load = u.carrying;
    g.setOrder(u, { type: 'return', target: camp.id, resume: node.id }); g.setOrder(u, { type: 'idle' }, true); step(g, 15);
    near(u.carrying, 0); near(p.resources.wood - bank, load); near(p.gathered.wood, 1000 - node.amount);
  }
});

test('gold and stone mining chains multiply actual work without applying the other mineral upgrade', () => {
  for (const kind of ['gold', 'stone'] as const) {
    const g = field(), p = g.state.players[1], camp = g.addBuilding('miningCamp', 1, 25, 25); p.age = 3;
    const chain: Tech[] = kind === 'gold' ? ['goldMining', 'goldShaftMining'] : ['stoneMining', 'stoneShaftMining'];
    assert.match(g.research(camp.id, chain[1])!, /Requires/);
    for (const tech of chain) { assert.equal(g.research(camp.id, tech), null); step(g, TECHS[tech].time); }
    const node = source(g, kind), u = g.addUnit('villager', 1, 40.5, 40.5);
    g.setOrder(u, { type: 'gather', target: node.id }); step(g, 10);
    near(u.carrying, kind === 'gold' ? 5.0255 : 4.761); near(node.amount + u.carrying, 1000);
    const other = source(g, kind === 'gold' ? 'stone' : 'gold'), v = g.addUnit('villager', 1, 40.5, 40.5);
    g.setOrder(v, { type: 'gather', target: other.id }); step(g, 5);
    near(v.carrying, kind === 'gold' ? 1.8 : 1.9);
  }
});

test('Wheelbarrow and Hand Cart compound villager travel after paid completion and survive a saved route', () => {
  const g = field(), p = g.state.players[1], town = g.buildings(1)[0]; p.age = 3;
  assert.match(g.research(town.id, 'handCart')!, /Wheelbarrow/);
  for (const tech of ['wheelbarrow', 'handCart'] as const) {
    assert.equal(g.research(town.id, tech), null); step(g, TECHS[tech].time - .1); assert.equal(p.techs.includes(tech), false);
    const u = g.addUnit('villager', 1, 30.5, 40.5); g.setOrder(u, { type: 'move', x: 75.5, y: 40.5 });
    step(g, .1); assert.equal(p.techs.includes(tech), true);
    const x = u.x; step(g, 5); near(u.x - x, (tech === 'wheelbarrow' ? .88 : .968) * 5);
    if (tech === 'handCart') {
      const loaded = Game.deserialize(g.serialize()), saved = loaded.get(u.id) as Unit; step(loaded, 5, .05);
      near(saved.x - u.x, 4.84); near(saved.y, 40.5); assert.equal(saved.order.type, 'move');
    }
  }
  near(unitStats('villager', g.state.players[2]).speed, .8);
  for (const kind of ['knight', 'tradeCart', 'fishingShip'] as const) near(unitStats(kind, p).speed, UNITS[kind].speed);
});

test('a gathering save resumes compound work across tick sizes and conserves a depleted deposit', () => {
  const g = field(); g.addBuilding('lumberCamp', 1, 44, 40.5);
  for (const tech of ['doubleBitAxe', 'bowSaw', 'twoManSaw'] as const) g.completeResearch(1, tech);
  const node = source(g, 'tree'); node.amount = 8; const u = g.addUnit('villager', 1, 40.5, 40.5);
  g.setOrder(u, { type: 'gather', target: node.id }); step(g, 5);
  const loaded = Game.deserialize(g.serialize()), saved = loaded.get(u.id) as Unit;
  step(g, 5); step(loaded, 5, .05); near(u.carrying, 6.1776); near(saved.carrying, u.carrying);
  for (const game of [g, loaded]) {
    step(game, 30); near(game.state.players[1].gathered.wood, 8); near(game.state.players[1].resources.wood, 10008);
    near((game.get(u.id) as Unit).carrying, 0); assert.ok(!game.get(node.id) || (game.get(node.id) as ResourceNode).amount === 0);
  }
});

test('Celt lumber bonuses multiply upgraded work and economic upgrades leave food work unchanged', () => {
  for (const [civilization, kind, expected] of [['celts', 'tree', 6.4584], ['franks', 'berries', 3.565], ['britons', 'sheep', 4.125]] as const) {
    const g = field(civilization); for (const tech of ['doubleBitAxe', 'bowSaw', 'goldMining', 'stoneMining', 'wheelbarrow', 'handCart'] as const) g.completeResearch(1, tech);
    const node = source(g, kind), u = g.addUnit('villager', 1, 40.5, 40.5);
    g.setOrder(u, { type: 'gather', target: node.id }); step(g, 10); near(u.carrying, expected);
    // Dead livestock also loses food to the existing decay simulation.
    near(node.amount + u.carrying, kind === 'sheep' ? 997.5 : 1000);
  }
});
