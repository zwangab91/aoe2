import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/game/engine';
import { updateAI } from '../src/game/opponent';
import type { Building, NodeKind, Resource } from '../src/game/types';

const step = (g: Game, seconds: number) => { for (let i = 0; i < Math.round(seconds * 10); i++) g.tick(.1); };
function recoveryField(camps = true) {
  const g = new Game(811, 'standard'); g.aiEnabled = false;
  g.state.units = []; g.state.buildings = []; g.state.nodes = []; g.state.terrain.fill(0);
  g.state.fog.fill(2); g.state.opponentView.fog.fill(2); g.state.fogTimer = 1e9;
  g.state.ai.nextThink = 0; g.state.ai.nextRaid = 1e9;
  g.addBuilding('townCenter', 1, 12, 12);
  const oldTown = g.addBuilding('townCenter', 2, 66, 50);
  g.addBuilding('house', 2, 60, 57); g.addBuilding('mill', 2, 66, 60);
  if (camps) { g.addBuilding('lumberCamp', 2, 60, 50); g.addBuilding('miningCamp', 2, 74, 50); }
  const villagers = [g.addUnit('villager', 2, 64.5, 54.5), g.addUnit('villager', 2, 65.5, 54.5), g.addUnit('villager', 2, 66.5, 54.5)];
  const add = (kind: NodeKind, resource: Resource, x: number, y: number) => {
    const n = { entity: 'resource' as const, id: g.state.nextId++, kind, resource, x, y, amount: 2000, variant: 0 };
    g.state.nodes.push(n); return n;
  };
  const tree = add('tree', 'wood', 55.5, 50.5), stone = add('stone', 'stone', 78.5, 50.5), berries = add('berries', 'food', 67.5, 63.5);
  g.state.players[2].resources = { food: 200, wood: camps ? 0 : 100, gold: 0, stone: 0 };
  g.rebuildGrid(); g.deleteEntity(oldTown.id, 2); step(g, .1);
  return { g, villagers, tree, stone, berries, oldTown };
}
function finishTown(g: Game, limit = 1400): Building {
  g.aiEnabled = true;
  for (let i = 0; i < limit * 10; i++) {
    g.tick(.1); const town = g.buildings(2).find(b => b.kind === 'townCenter' && b.progress === 1);
    if (town) return town;
  }
  assert.fail(`AI did not rebuild: ${JSON.stringify({ stock: g.state.players[2].resources, buildings: g.buildings(2).map(b => [b.kind, b.progress]), workers: g.units(2).map(u => u.order) })}`);
}

test('after losing a town, AI reallocates existing food workers to the missing wood and stone without receiving resources', () => {
  const { g, villagers, berries, tree, stone } = recoveryField();
  for (const v of villagers) g.setOrder(v, { type: 'gather', target: berries.id });
  const before = { ...g.state.players[2].resources }; updateAI(g);
  assert.deepEqual(g.state.players[2].resources, before);
  assert.ok(villagers.some(v => v.order.type === 'gather' && v.order.target === tree.id));
  assert.ok(villagers.some(v => v.order.type === 'gather' && v.order.target === stone.id));
  const town = finishTown(g); assert.equal(town.progress, 1);
  assert.ok(g.state.players[2].gathered.wood >= 275); assert.ok(g.state.players[2].gathered.stone >= 100);
  assert.equal(g.state.status, 'playing'); step(g, 35); assert.ok(g.units(2).filter(u => u.kind === 'villager').length > 3);
});

test('AI pays for missing resource camps before recovering enough wood and stone to rebuild its town', () => {
  const { g } = recoveryField(false); const town = finishTown(g);
  assert.ok(g.buildings(2).some(b => b.kind === 'lumberCamp' && b.progress === 1));
  assert.ok(g.buildings(2).some(b => b.kind === 'miningCamp' && b.progress === 1));
  assert.deepEqual(town.paidCost, { wood: 275, stone: 100 });
  assert.ok(g.state.players[2].gathered.wood >= 375); assert.ok(g.state.players[2].gathered.stone >= 100);
});

test('a discounted town budget still bootstraps lumber income before buying its missing Mining Camp', () => {
  const { g } = recoveryField(false); g.state.players[2].civilization = g.state.options.enemyCivilization = 'britons'; g.completeResearch(2, 'castleAge');
  const cost = g.cost('building', 'townCenter', 2); g.state.players[2].resources.wood = cost.wood!;
  const town = finishTown(g); assert.deepEqual(town.paidCost, cost);
  assert.ok(g.buildings(2).some(b => b.kind === 'lumberCamp' && b.progress === 1)); assert.ok(g.buildings(2).some(b => b.kind === 'miningCamp' && b.progress === 1));
  assert.ok(g.state.players[2].gathered.wood >= 200);
});

test('reassigned workers deposit their existing food loads and preserve recovery orders and resources through saving', () => {
  let { g, villagers, berries } = recoveryField();
  for (const v of villagers) { v.carryKind = 'food'; v.carrying = 6; g.setOrder(v, { type: 'gather', target: berries.id }); }
  updateAI(g); step(g, 1);
  assert.ok(villagers.every(v => v.order.type === 'return'));
  const orders = villagers.map(v => v.order), stock = { ...g.state.players[2].resources };
  g = Game.deserialize(g.serialize()); g.aiEnabled = false;
  assert.deepEqual(g.units(2).map(v => v.order), orders); assert.deepEqual(g.state.players[2].resources, stock);
  step(g, 45); assert.equal(g.state.players[2].gathered.food, 18);
  finishTown(g); assert.equal(g.buildings(2).filter(b => b.kind === 'townCenter').length, 1);
});

test('a paid camp foundation survives its builder being killed and is completed after Continue without duplicate payment', () => {
  let { g } = recoveryField(false); updateAI(g);
  const camp = g.buildings(2).find(b => b.kind === 'lumberCamp')!; assert.ok(camp); assert.equal(camp.progress, 0);
  for (let i = 0; i < 600 && camp.progress < .25; i++) g.tick(.1);
  assert.ok(camp.progress >= .25 && camp.progress < 1);
  const builder = g.units(2).find(v => v.order.type === 'build' && v.order.target === camp.id)!;
  g.deleteEntity(builder.id, 2); step(g, .1); const progress = camp.progress, stock = { ...g.state.players[2].resources };
  g = Game.deserialize(g.serialize()); assert.equal((g.get(camp.id) as Building).progress, progress); assert.deepEqual(g.state.players[2].resources, stock);
  finishTown(g); assert.equal(g.buildings(2).filter(b => b.kind === 'lumberCamp').length, 1); assert.equal((g.get(camp.id) as Building).progress, 1);
  assert.deepEqual((g.get(camp.id) as Building).paidCost, { wood: 100 });
  assert.ok(g.state.players[2].gathered.wood >= 375);
});

test('an unreachable surviving Mining Camp does not prevent a paid local camp and town recovery', () => {
  const { g } = recoveryField(); g.state.players[2].resources.wood = 200;
  for (let y = 0; y < g.state.size; y++) for (const x of [70, 71]) g.state.terrain[y * g.state.size + x] = 2;
  const localStone = { entity: 'resource' as const, id: g.state.nextId++, kind: 'stone' as const, resource: 'stone' as const, x: 55.5, y: 58.5, amount: 1000, variant: 0 };
  g.state.nodes.push(localStone); g.rebuildGrid();
  const town = finishTown(g), camps = g.buildings(2).filter(b => b.kind === 'miningCamp');
  assert.equal(camps.length, 2); assert.ok(camps.some(b => b.x < 70 && b.progress === 1 && b.paidCost?.wood === 100)); assert.ok(town.x < 70);
});

test('recovery explores observed frontiers and cannot target an unseen stone deposit until it is revealed', () => {
  const { g, stone } = recoveryField(); g.state.players[2].resources.wood = 275; stone.x = 87.5; stone.y = 60.5;
  g.state.opponentView.fog.fill(0); g.updateFog(); g.state.fogTimer = 1e9; g.rebuildGrid(); assert.equal(g.isVisible(stone, 2), false);
  const stock = { ...g.state.players[2].resources }; updateAI(g);
  assert.ok(!g.units(2).some(v => v.order.type === 'gather' && v.order.target === stone.id));
  assert.ok(g.units(2).some(v => v.order.type === 'move')); assert.deepEqual(g.state.players[2].resources, stock);
  g.state.opponentView.fog[Math.floor(stone.y) * g.state.size + Math.floor(stone.x)] = 2; updateAI(g);
  assert.ok(g.units(2).some(v => v.order.type === 'gather' && v.order.target === stone.id));
});

test('recovery does not grant free resources or buildings when no usable camp or camp budget survives', () => {
  const { g } = recoveryField(false); g.state.players[2].resources.wood = 0; g.aiEnabled = true;
  const stock = { ...g.state.players[2].resources }, count = g.buildings(2).length; step(g, 120);
  assert.deepEqual(g.state.players[2].resources, stock); assert.equal(g.buildings(2).length, count);
  assert.equal(g.units(2).length, 3); assert.equal(g.state.status, 'playing');
});

test('generated openings recover from a lost initial town across five map families and different camp costs', () => {
  for (const [seed, civilization] of [[1, 'huns'], [803, 'japanese']] as const) for (const map of ['arabia', 'blackForest', 'rivers', 'coastal', 'islands'] as const) {
    const g = new Game(seed, 'standard', { map, enemyCivilization: civilization });
    const old = g.buildings(2).find(b => b.kind === 'townCenter')!, initialWood = g.state.players[2].resources.wood;
    g.deleteEntity(old.id, 2); const town = finishTown(g, 800);
    assert.notEqual(town.id, old.id, `${civilization} ${map}`); assert.deepEqual(town.paidCost, { wood: 275, stone: 100 });
    assert.ok(g.state.players[2].gathered.wood + initialWood + 1e-7 >= 275 + (g.cost('building', 'lumberCamp', 2).wood ?? 0));
    assert.ok(g.buildings(2).some(b => b.kind === 'lumberCamp' && b.progress === 1)); assert.equal(g.state.status, 'playing');
  }
});

test('recovered opponents resume age progression, armies and naval infrastructure without granted stockpiles', () => {
  for (const [seed, civilization, map] of [[1, 'huns', 'blackForest'], [803, 'japanese', 'islands']] as const) {
    const g = new Game(seed, 'standard', { map, enemyCivilization: civilization });
    g.deleteEntity(g.buildings(2).find(b => b.kind === 'townCenter')!.id, 2); step(g, 2000);
    const p = g.state.players[2]; assert.ok(p.age >= 2); assert.ok(p.gathered.food > 1500); assert.ok(p.gathered.wood > 2000);
    assert.ok(g.units(2).filter(u => u.kind === 'villager').length >= 22); assert.ok(g.state.ai.raids > 0);
    assert.ok(g.buildings(2).some(b => b.kind === 'archery' && b.progress === 1));
    if (map === 'blackForest') assert.equal(g.state.status, 'defeat', 'the recovered Hunnic opponent finishes conquest against the idle player');
    else { assert.ok(g.buildings(2).some(b => b.kind === 'dock' && b.progress === 1)); assert.ok(g.units(2).some(u => u.kind === 'transportShip')); }
  }
});
