import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game } from '../src/game/engine';
import { findPath } from '../src/game/pathfinding';
import { TECHS, UNITS } from '../src/game/data';
import { attackDamage, gatherRate, productionRate, unitRequirement, techRequirement, unitStats } from '../src/game/rules';
import type { Civilization, Tech, Unit, UnitKind } from '../src/game/types';

const ref = JSON.parse(readFileSync(new URL('./fixtures/de-land-reference.json', import.meta.url), 'utf8'));
const cost = (c: Record<string, number>) => Object.fromEntries(Object.entries(c).filter(([, v]) => v).map(([k, v]) => [k.toLowerCase(), v]));
const advance = (g: Game, seconds: number) => { for (let i = 0; i < seconds * 10; i++) g.tick(.1); };
function field(civilization: Civilization = 'britons') {
  const g = new Game(803, 'standard', { civilization });
  g.state.ai.nextThink = g.state.ai.nextRaid = 1e9;
  g.state.nodes = []; g.state.terrain.fill(0); g.state.fog.fill(2); g.state.units = [];
  g.state.players[1].resources = { food: 10000, wood: 10000, gold: 10000, stone: 10000 };
  g.addBuilding('house', 1, 25, 25); g.addBuilding('house', 1, 29, 25); g.rebuildGrid();
  return g;
}

test('71 ordinary land units match the pinned DE base statistics and 128 technologies match prices and times', () => {
  assert.equal(Object.keys(ref.units).length, 71); assert.equal(Object.keys(ref.techs).length, 128);
  for (const [kind, r] of Object.entries(ref.units) as [UnitKind, any][]) {
    const u = UNITS[kind];
    for (const [key, source] of Object.entries({ hp: 'HP', attack: 'Attack', armor: 'MeleeArmor', pierceArmor: 'PierceArmor', speed: 'Speed', trainTime: 'TrainTime', cooldown: 'ReloadTime', vision: 'LineOfSight' })) assert.equal((u as any)[key], r[source], `${kind}.${key}`);
    assert.deepEqual(u.cost, cost(r.Cost), kind);
    if (r.Range > 0) assert.equal(u.range, r.Range, kind);
    if (['ram', 'cappedRam', 'siegeRam'].includes(kind)) assert.equal(u.cargo, r.GarrisonCapacity, kind);
  }
  for (const [kind, r] of Object.entries(ref.techs) as [Tech, any][]) {
    assert.deepEqual(TECHS[kind].cost, cost(r.Cost), kind); assert.equal(TECHS[kind].time, r.ResearchTime, kind);
  }
  assert.deepEqual(UNITS.trebuchet.packedStats, { speed: ref.packedTrebuchet.Speed, armor: ref.packedTrebuchet.MeleeArmor, pierceArmor: ref.packedTrebuchet.PierceArmor });
});

test('implemented land availability matches eleven pinned trees and the separately sourced captured-Stable exception', () => {
  for (const civilization of ['britons', 'franks', 'byzantines', 'spanish', 'celts', 'goths', 'aztecs', 'japanese', 'teutons', 'huns', 'vikings'] as Civilization[]) {
    const g = field(civilization), p = g.state.players[1], c = ref.civilizations[civilization]; p.age = 4;
    p.techs = Object.keys(TECHS) as Tech[];
    for (const [kind, r] of Object.entries(ref.units) as [UnitKind, any][]) assert.equal(unitRequirement(kind, p) === null, (ref.specialAvailability?.[kind]?.civilizations.includes(civilization) ?? false) || c.Unit.includes(kind === 'trebuchet' ? ref.packedTrebuchet.ID : r.ID), `${civilization} ${kind}`);
    for (const [kind, r] of Object.entries(ref.techs) as [Tech, any][]) {
      const upgrade = TECHS[kind].upgradeTo;
      const available = upgrade ? c.Unit.includes(ref.units[upgrade].ID) : c.Tech.includes(r.ID);
      assert.equal(techRequirement(kind, 1, g.state) !== 'Unavailable to this civilization.', available, `${civilization} ${kind}`);
    }
  }
});

test('Arson, Gambesons, Sappers and ram armor affect their intended targets only', () => {
  const g = field(), p = g.state.players[1], militia = g.addUnit('militia', 1, 40, 40), spear = g.addUnit('spearman', 1, 40, 42), villager = g.addUnit('villager', 1, 40, 44);
  const house = g.addBuilding('house', 2, 45, 40), enemy = g.addUnit('militia', 2, 45, 44);
  const before = [attackDamage(militia, house, g.state), attackDamage(spear, house, g.state), attackDamage(militia, enemy, g.state)];
  const barracks = g.addBuilding('barracks', 1, 32, 30); g.completeResearch(1, 'feudal');
  assert.equal(g.research(barracks.id, 'arson'), null); advance(g, 25.1);
  assert.deepEqual([attackDamage(militia, house, g.state), attackDamage(spear, house, g.state), attackDamage(militia, enemy, g.state)], [before[0] + 2, before[1] + 2, before[2]]);
  g.completeResearch(1, 'castleAge'); assert.equal(g.research(barracks.id, 'gambesons'), null); advance(g, 25.1);
  assert.equal(unitStats('militia', p).pierceArmor, 2); assert.equal(unitStats('spearman', p).pierceArmor, 0);
  for (const kind of ['ram', 'cappedRam', 'siegeRam'] as UnitKind[]) {
    const ram = g.addUnit(kind, 2, 55, 40), damage = attackDamage(villager, ram, g.state);
    g.completeResearch(1, 'sappers');
    assert.equal(attackDamage(villager, ram, g.state) - damage, 3 - ['ram', 'cappedRam', 'siegeRam'].indexOf(kind));
    p.techs = p.techs.filter(t => t !== 'sappers');
  }
});

test('mounted crossbowmen train, upgrade existing and queued units, receive Cranequins, and refund their paid price', () => {
  const g = field('franks'), p = g.state.players[1], range = g.addBuilding('archery', 1, 34, 30), castle = g.addBuilding('castle', 1, 42, 30);
  g.completeResearch(1, 'castleAge'); assert.equal(g.train(range.id, 'cavalryArcher'), 'Unavailable to this civilization.');
  assert.equal(g.train(range.id, 'mountedCrossbowman'), null); advance(g, 40.1);
  const mounted = g.units(1).find(u => u.kind === 'mountedCrossbowman')!; assert.ok(mounted); assert.equal(mounted.maxHp, 54); mounted.hp -= 7;
  assert.equal(g.research(castle.id, 'ordonnanceCompanies'), null); advance(g, 40.1);
  assert.deepEqual(g.cost('unit', 'mountedCrossbowman'), { wood: 40, gold: 39 });
  assert.equal(g.train(range.id, 'mountedCrossbowman'), null); g.completeResearch(1, 'imperialAge');
  g.completeResearch(1, 'heavyMountedCrossbowman'); assert.equal(mounted.kind, 'heavyMountedCrossbowman'); assert.equal(mounted.hp, mounted.maxHp - 7);
  advance(g, 40.1); assert.equal(g.units(1).filter(u => u.kind === 'heavyMountedCrossbowman').length, 2);
  const infantry = g.addUnit('champion', 2, 70, 40), knight = g.addUnit('knight', 2, 70, 44);
  const damage = attackDamage(mounted, infantry, g.state), other = attackDamage(mounted, knight, g.state), previousRange = unitStats(mounted.kind, p).range;
  assert.equal(g.research(range.id, 'cranequins'), null); advance(g, 70.1);
  assert.equal(unitStats(mounted.kind, p).range, previousRange + 1); assert.equal(attackDamage(mounted, infantry, g.state), damage + 2); assert.equal(attackDamage(mounted, knight, g.state), other);
  const gold = p.resources.gold; assert.equal(g.train(range.id, 'mountedCrossbowman'), null); p.techs = p.techs.filter(t => t !== 'ordonnanceCompanies');
  assert.equal(g.cancelProduction(range.id, 0), true); assert.equal(p.resources.gold, gold);
});

test('Briton range work, Chivalry and Conscription apply to the correct production queues', () => {
  const g = field(), p = g.state.players[1], range = g.addBuilding('archery', 1, 34, 30); g.completeResearch(1, 'castleAge');
  assert.equal(g.train(range.id, 'mountedCrossbowman'), null); assert.equal(range.queue[0].duration, 40 / 1.1); g.cancelProduction(range.id, 0);
  assert.equal(g.research(range.id, 'crossbowman'), null); assert.equal(range.queue[0].duration, 35 / 1.1); g.cancelProduction(range.id, 0);
  p.civilization = 'franks'; g.completeResearch(1, 'imperialAge'); g.completeResearch(1, 'chivalry'); g.completeResearch(1, 'conscription');
  const stable = g.addBuilding('stable', 1, 40, 30), siege = g.addBuilding('siegeWorkshop', 1, 47, 30);
  assert.equal(g.train(stable.id, 'knight'), null); assert.equal(stable.queue[0].duration, 30 / (1.4 * 1.33));
  assert.equal(g.research(stable.id, 'cavalier'), null); assert.equal(stable.queue[1].duration, 80 / 1.4);
  assert.equal(g.train(siege.id, 'ram'), null); assert.equal(siege.queue[0].duration, 36);
  assert.equal(productionRate('townCenter', p, 'unit', 'villager'), 1);
});

test('verified civilization bonuses grant free technologies and affect foraging, mounted HP, range and healing', () => {
  const f = field('franks'), p = f.state.players[1], scout = f.addUnit('scout', 1, 40, 40);
  assert.equal(scout.maxHp, 45); f.completeResearch(1, 'feudal'); assert.equal(scout.maxHp, 54); assert.ok(p.techs.includes('horseCollar'));
  f.completeResearch(1, 'castleAge'); assert.ok(p.techs.includes('heavyPlow')); assert.equal(f.cost('building', 'castle').stone, 552);
  f.completeResearch(1, 'imperialAge'); assert.ok(p.techs.includes('cropRotation')); assert.equal(f.cost('building', 'castle').stone, 487);
  const berries = { entity: 'resource' as const, id: 1, kind: 'berries' as const, resource: 'food' as const, amount: 125, x: 40, y: 40, variant: 0 };
  assert.equal(gatherRate(p, berries), .31 * 1.15);
  p.civilization = 'britons'; f.completeResearch(1, 'yeomen'); assert.equal(unitStats('eliteSkirmisher', p).range, 6); assert.equal(unitStats('archer', p).range, 7);
  const b = field('byzantines'), bp = b.state.players[1], monk = b.addUnit('monk', 1, 40, 40), ally = b.addUnit('militia', 1, 41, 40); ally.hp = 5; ally.stance = 'noAttack';
  b.completeResearch(1, 'feudal'); assert.ok(bp.techs.includes('townWatch')); b.completeResearch(1, 'castleAge'); assert.ok(bp.techs.includes('townPatrol'));
  b.setOrder(monk, { type: 'heal', target: ally.id }); advance(b, 1); assert.equal(ally.hp, 10);
});

test('trebuchet armor follows its actual packed state during combat and survives save/load', () => {
  const g = field(), p = g.state.players[1], treb = g.addUnit('trebuchet', 1, 40, 40), cannon = g.addUnit('handCannoneer', 2, 50, 40), sword = g.addUnit('champion', 2, 50, 44);
  treb.stance = cannon.stance = sword.stance = 'noAttack';
  assert.equal(unitStats('trebuchet', p, treb).speed, .8); assert.equal(attackDamage(cannon, treb, g.state), 9); assert.equal(attackDamage(sword, treb, g.state), 12);
  g.setOrder(treb, { type: 'unpack' }); advance(g, 5.1); assert.equal(treb.packed, false);
  assert.equal(unitStats('trebuchet', p, treb).speed, 0); assert.equal(attackDamage(cannon, treb, g.state), 2); assert.equal(attackDamage(sword, treb, g.state), 13);
  const loaded = Game.deserialize(g.serialize()); assert.equal((loaded.get(treb.id) as Unit).packed, false);
  g.setOrder(treb, { type: 'move', x: 45, y: 40 }); advance(g, 6); assert.equal(treb.packed, true); assert.ok(treb.x > 40);
});

test('movement reaches points near tile corners without walking through blocked destination tiles', () => {
  const grid = new Uint8Array(64), start = { x: 1.5, y: 1.5 }, target = { x: 5, y: 5 };
  const path = findPath(8, grid, start, target, .55); assert.deepEqual(path.at(-1), target);
  assert.deepEqual(findPath(8, grid, { x: 5.5, y: 5.5 }, target, .55), [target]);
  grid[5 * 8 + 5] = 1; assert.equal(findPath(8, grid, start, target, .55).length, 0);
  const g = field(), u = g.addUnit('villager', 1, 40.5, 40.5); g.setOrder(u, { type: 'move', x: 45, y: 40 }); advance(g, 8);
  assert.equal(u.order.type, 'idle'); assert.ok(Math.hypot(u.x - 45, u.y - 40) <= .55);
});

test('v5 and v6 land saves retain old paid costs and cavalry, refund obsolete research, and adopt updated health', () => {
  for (const version of [5, 6]) {
    const g = field('franks'), p = g.state.players[1]; p.age = 3;
    const castle = g.addBuilding('castle', 1, 40, 30), barracks = g.addBuilding('barracks', 1, 32, 30), range = g.addBuilding('archery', 1, 48, 30);
    const legacyCavalry = g.addUnit('cavalryArcher', 1, 50, 50); legacyCavalry.maxHp = 50; legacyCavalry.hp = 43;
    castle.queue = [{ type: 'tech', kind: 'beardedAxe', elapsed: 15, duration: 60 }];
    barracks.queue = [{ type: 'unit', kind: 'militia', elapsed: 5, duration: 21 }];
    range.queue = [{ type: 'tech', kind: 'crossbowman', elapsed: 10, duration: 35 }, { type: 'unit', kind: 'cavalryArcher', elapsed: 0, duration: 34, paidCost: { wood: 40, gold: 60 } }];
    const raw = JSON.parse(g.serialize()); raw.version = version; const loaded = Game.deserialize(JSON.stringify(raw)), lp = loaded.state.players[1];
    assert.equal(loaded.state.version, 12); assert.equal((loaded.get(castle.id) as any).queue.length, 0); assert.equal(lp.resources.food, p.resources.food + 400); assert.equal(lp.resources.gold, p.resources.gold + 400);
    const survivor = loaded.get(legacyCavalry.id) as Unit; assert.equal(survivor.kind, 'cavalryArcher'); assert.equal(survivor.maxHp - survivor.hp, 7);
    assert.deepEqual((loaded.get(range.id) as any).queue[1].paidCost, { wood: 40, gold: 60 });
    const before = { ...lp.resources }; loaded.cancelProduction(barracks.id, 0); loaded.cancelProduction(range.id, 0);
    assert.equal(lp.resources.food, before.food + 60 + 125); assert.equal(lp.resources.gold, before.gold + 20 + 75);
    assert.equal(lp.research.includes('beardedAxe'), false); assert.equal(unitStats('throwingAxeman', { ...lp, techs: ['beardedAxe'] }).range, 5);
    const savedAgain = Game.deserialize(loaded.serialize()); assert.deepEqual(savedAgain.state.players[1].resources, lp.resources);
  }
});

test('construction cancellation retains the paid castle price across ages and legacy saves and cannot refund twice', () => {
  const g = field('franks'), p = g.state.players[1]; g.completeResearch(1, 'castleAge');
  const worker = g.addUnit('villager', 1, 38, 40), before = p.resources.stone;
  const foundation = g.place('castle', 44, 40, [worker.id]); if (typeof foundation === 'string') assert.fail(foundation);
  assert.equal(p.resources.stone, before - 552); foundation.progress = .25;
  g.completeResearch(1, 'imperialAge'); const loaded = Game.deserialize(g.serialize()), lp = loaded.state.players[1];
  loaded.deleteEntity(foundation.id); assert.equal(lp.resources.stone, before - 552 + 552 * .75);
  loaded.deleteEntity(foundation.id); assert.equal(lp.resources.stone, before - 552 + 552 * .75);
  const raw = JSON.parse(g.serialize()); raw.version = 6; delete raw.buildings.find((b: any) => b.id === foundation.id).paidCost;
  const old = Game.deserialize(JSON.stringify(raw)), oldStone = old.state.players[1].resources.stone;
  old.deleteEntity(foundation.id); assert.equal(old.state.players[1].resources.stone, oldStone + 487 * .75);
  for (const invalid of [{ stone: -1 }, { food: '10' }, { coins: 10 }, []]) {
    const broken = JSON.parse(g.serialize()); broken.buildings[0].paidCost = invalid;
    assert.throws(() => Game.deserialize(JSON.stringify(broken)), /incompatible/);
  }
});
