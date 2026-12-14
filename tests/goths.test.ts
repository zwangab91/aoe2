import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game } from '../src/game/engine';
import { TECHS, UNITS } from '../src/game/data';
import { attackDamage, buildingRequirement, carryCapacity, combatStats, productionRate, unitRequirement } from '../src/game/rules';
import { updateAI } from '../src/game/opponent';
import type { Age, Civilization, Owner, ResourceNode, Unit } from '../src/game/types';

const ref = JSON.parse(readFileSync(new URL('./fixtures/de-goths-reference.json', import.meta.url), 'utf8'));
const step = (g: Game, seconds: number) => { for (let i = 0; i < Math.round(seconds * 10); i++) g.tick(.1); };
const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-7, `${actual} != ${expected}`);
function field(civilization: Civilization = 'goths') {
  const g = new Game(803, 'standard', { civilization });
  g.state.units = []; g.state.nodes = []; g.state.terrain.fill(0);
  g.state.fog.fill(2); g.state.opponentView.fog.fill(2); g.state.fogTimer = 1e9;
  g.state.ai.nextThink = g.state.ai.nextRaid = 1e9;
  for (const owner of [1, 2] as Owner[]) {
    g.state.players[owner].resources = { food: 10000, wood: 10000, gold: 10000, stone: 10000 };
    g.addBuilding('house', owner, 25, 25 + owner * 3); g.addBuilding('house', owner, 29, 25 + owner * 3);
  }
  g.rebuildGrid(); return g;
}

test('Goth evidence keeps current discounts and hunting longevity separate from older effect details', () => {
  assert.equal(ref.primarySource.gameUpdate, 188329); assert.equal(ref.olderSource.gameUpdate, 147949);
  assert.match(ref.civilizationHelp, /15\/20\/25\/30/); assert.match(ref.civilizationHelp, /20% longer/);
  assert.ok(ref.olderEffects['414'].EffectCommands.some((e: any) => e.A === 268 && Number(e.D) === 1.23));
  assert.deepEqual(ref.units.huskarl.Attacks.filter((a: any) => a.Class === 15).map((a: any) => a.Amount), [6, 0]);
  assert.equal(ref.alternateProducerUnits['759'].Attacks.find((a: any) => a.Class === 15).Amount, 6);
  for (const id of ['Unit_41_82', 'Unit_555_82', 'Unit_759_12', 'Unit_761_12']) assert.ok(ref.tree.units_techs.some((n: any) => n.id === id));
  assert.equal(ref.olderEffects['513'].EffectCommands[0].D, 2);
  assert.equal(Number(ref.olderEffects['405'].EffectCommands[0].D), 1.2);
});

test('both Goth owners buy age-discounted infantry and retain the price paid when cancelling after an age change', () => {
  for (const owner of [1, 2] as Owner[]) for (const age of [1, 2, 3, 4] as Age[]) {
    const g = field(), p = g.state.players[owner]; p.civilization = 'goths'; p.age = age;
    const b = g.addBuilding('barracks', owner, 40, 40), before = { ...p.resources };
    const food = [42, 40, 37, 35][age - 1], gold = [17, 16, 15, 14][age - 1];
    assert.deepEqual(g.cost('unit', 'militia', owner), { food, gold });
    assert.equal(g.train(b.id, 'militia'), null); assert.equal(p.resources.food, before.food - food); assert.equal(p.resources.gold, before.gold - gold);
    p.age = 4; assert.equal(g.cancelProduction(b.id, 0, owner), true); assert.deepEqual(p.resources, before);
    assert.deepEqual(g.cost('unit', 'knight', owner), UNITS.knight.cost);
    assert.deepEqual(g.cost('tech', 'anarchy', owner), TECHS.anarchy.cost);
  }
});

test('paid Anarchy opens Barracks production; elite research upgrades both producers and saved damaged troops', () => {
  const g = field(), p = g.state.players[1]; p.age = 3;
  const castle = g.addBuilding('castle', 1, 40, 40), barracks = g.addBuilding('barracks', 1, 47, 40);
  assert.equal(g.train(barracks.id, 'huskarl'), 'Requires Anarchy.'); assert.equal(g.train(castle.id, 'huskarl'), null);
  assert.deepEqual(castle.queue[0].paidCost, { food: 56, gold: 26 }); step(g, 13);
  const u = g.units(1)[0]; u.hp -= 12; u.stance = 'noAttack'; g.setOrder(u, { type: 'move', x: 42, y: 46 });
  assert.equal(g.research(castle.id, 'anarchy'), null); step(g, 39.9);
  assert.equal(g.train(barracks.id, 'huskarl'), 'Requires Anarchy.'); step(g, .1);
  assert.equal(g.train(barracks.id, 'huskarl'), null); near(barracks.queue[0].duration, 13 / 1.2);
  p.age = 4; assert.equal(g.research(castle.id, 'eliteHuskarl'), null); step(g, 40);
  assert.equal(u.kind, 'eliteHuskarl'); assert.equal(u.hp, 58); assert.equal(u.maxHp, 70);
  assert.equal(g.train(castle.id, 'huskarl'), null); assert.equal(g.train(barracks.id, 'huskarl'), null);
  assert.deepEqual(castle.queue[0].paidCost, { food: 52, gold: 24 });
  const saved = Game.deserialize(g.serialize()); step(saved, 13.1);
  assert.equal(saved.units(1).filter(u => u.kind === 'eliteHuskarl').length, 4);
  assert.equal((saved.get(u.id) as Unit).hp, 58); assert.equal(saved.state.players[1].civilization, 'goths');
  assert.equal(unitRequirement('huskarl', saved.state.players[2], 'barracks'), 'Unavailable to this civilization.');
  assert.equal(g.train(g.addBuilding('stable', 1, 55, 40).id, 'huskarl'), 'Select the correct production building.');
});

test('Perfusion accelerates paid in-progress unit and research queues without resetting progress, payments or saves', () => {
  const g = field(), p = g.state.players[1]; p.age = 4;
  const castle = g.addBuilding('castle', 1, 40, 40), a = g.addBuilding('barracks', 1, 47, 40), b = g.addBuilding('barracks', 1, 54, 40);
  assert.equal(g.research(castle.id, 'perfusion'), null); step(g, 35);
  assert.equal(g.train(a.id, 'militia'), null); assert.equal(g.train(a.id, 'militia'), null); assert.equal(g.research(b.id, 'squires'), null);
  const originalDuration = a.queue[0].duration, researchDuration = b.queue[0].duration, paid = { ...a.queue[0].paidCost };
  step(g, 4.9); const fraction = a.queue[0].elapsed / a.queue[0].duration; step(g, .1);
  near(a.queue[0].duration, originalDuration / 2); near(b.queue[0].duration, researchDuration / 2);
  assert.ok(a.queue[0].elapsed / a.queue[0].duration >= fraction); assert.deepEqual(a.queue[0].paidCost, paid);
  const progress = a.queue[0].elapsed / a.queue[0].duration;
  g.completeResearch(1, 'conscription'); near(a.queue[0].duration, originalDuration / 2 / 1.33); near(a.queue[0].elapsed / a.queue[0].duration, progress);
  near(b.queue[0].duration, researchDuration / 2); near(productionRate('barracks', p, 'unit', 'huskarl'), 1.2 * 2 * 1.33);
  const saved = Game.deserialize(g.serialize()), savedA = saved.buildings(1).find(v => v.id === a.id)!;
  near(savedA.queue[0].duration, a.queue[0].duration); near(savedA.queue[0].elapsed, a.queue[0].elapsed);
  const food = p.resources.food; assert.equal(saved.cancelProduction(a.id, 1), true); assert.equal(saved.state.players[1].resources.food, food + paid.food!);
  step(saved, 20); assert.equal(saved.units(1).filter(u => u.kind === 'militia').length, 1); assert.ok(saved.state.players[1].techs.includes('squires'));
});

test('work-rate research also updates other civilizations’ existing queues while retaining completed fractions', () => {
  const g = field('franks'), p = g.state.players[1]; p.age = 3;
  const stable = g.addBuilding('stable', 1, 40, 40); assert.equal(g.train(stable.id, 'knight'), null); step(g, 5);
  const q = stable.queue[0], fraction = q.elapsed / q.duration, duration = q.duration;
  g.completeResearch(1, 'chivalry'); near(q.duration, duration / 1.4); near(q.elapsed / q.duration, fraction);
  g.completeResearch(1, 'chivalry'); near(q.duration, duration / 1.4);
  step(g, 30); assert.equal(g.units(1).filter(u => u.kind === 'knight').length, 1);
});

test('Goth Loom costs gold, takes one game second and waits behind an existing production order', () => {
  for (const owner of [1, 2] as Owner[]) {
    const g = field(), p = g.state.players[owner]; p.civilization = 'goths';
    const town = g.buildings(owner).find(b => b.kind === 'townCenter')!;
    assert.equal(g.train(town.id, 'villager'), null); assert.equal(g.research(town.id, 'loom'), null);
    assert.equal(p.resources.gold, 9950); assert.equal(town.queue[1].duration, 1);
    step(g, 25); assert.ok(!p.techs.includes('loom')); step(g, .9); assert.ok(!p.techs.includes('loom')); step(g, .1);
    assert.ok(p.techs.includes('loom')); assert.equal(g.units(owner)[0].maxHp, 40);
    assert.match(g.research(town.id, 'loom')!, /Already researched/);
  }
  const g = field('britons'), town = g.buildings(1).find(b => b.kind === 'townCenter')!;
  assert.equal(g.research(town.id, 'loom'), null); assert.equal(town.queue[0].duration, 25);
});

test('Goth infantry building bonuses scale by age and Huskarl anti-archer damage preserves the nonzero source class', () => {
  for (const age of [1, 2, 3, 4] as Age[]) {
    const g = field(), p = g.state.players[1]; p.age = age;
    const infantry = g.addUnit('militia', 1, 40, 40), house = g.addBuilding('house', 2, 41, 40), archer = g.addUnit('archer', 2, 50, 40);
    assert.equal(combatStats(infantry, p).attacks[21], age - 1);
    assert.equal(attackDamage(infantry, archer, g.state), 4);
    g.setOrder(infantry, { type: 'attack', target: house.id }); step(g, .1);
    // Four melee plus the source's two damage against the building's class 29.
    near(house.maxHp - house.hp, 6 + age - 1);
  }
  for (const [kind, damage, pierce] of [['huskarl', 16, 6], ['eliteHuskarl', 22, 8]] as const) {
    const g = field(), u = g.addUnit(kind, 1, 40, 40), target = g.addUnit('archer', 2, 40.7, 40);
    target.stance = 'noAttack'; g.setOrder(u, { type: 'attack', target: target.id }); step(g, .1);
    assert.equal(target.maxHp - target.hp, damage); assert.equal(combatStats(u, g.state.players[1]).armors[3], pierce);
    assert.equal(attackDamage(target, u, g.state), 1);
  }
});

test('Imperial Goths receive ten population spaces beyond housing and the configured match limit', () => {
  const g = field(), p = g.state.players[1]; p.age = 3; g.state.options.populationLimit = 50;
  for (let i = 0; i < 10; i++) g.addBuilding('house', 1, 10 + i * 3, 10);
  for (let i = 0; i < 50; i++) g.addUnit('villager', 1, 55 + (i % 10) / 2, 50 + Math.floor(i / 10) / 2);
  const castle = g.addBuilding('castle', 1, 40, 40); assert.equal(g.capacity(1), 50);
  for (let i = 0; i < 11; i++) assert.equal(g.train(castle.id, 'huskarl'), null);
  step(g, 1); assert.equal(castle.queue[0].elapsed, 0);
  g.completeResearch(1, 'imperialAge'); assert.equal(g.capacity(1), 60); step(g, 143);
  assert.equal(g.population(1), 60); assert.equal(castle.queue.length, 1); assert.equal(castle.queue[0].elapsed, 0);
  const saved = Game.deserialize(g.serialize()); assert.equal(saved.capacity(1), 60); saved.units(1)[0].hp = 0; step(saved, 13.2);
  assert.equal(saved.population(1), 60); assert.equal(saved.buildings(1).find(b => b.id === castle.id)!.queue.length, 0);
  const small = field(); small.completeResearch(1, 'imperialAge'); assert.equal(small.capacity(1), 25); assert.equal(small.capacity(2), 15);
});

test('Goth hunters carry extra food and preserve more of a carcass without increasing collection speed', () => {
  for (const kind of ['boar', 'deer'] as const) for (const owner of [1, 2] as Owner[]) {
    const g = field(), p = g.state.players[owner]; p.civilization = 'goths';
    g.state.players[owner === 1 ? 2 : 1].civilization = 'britons';
    const u = g.addUnit('villager', owner, 40, 40), source: ResourceNode = { entity: 'resource', id: g.state.nextId++, kind, resource: 'food', x: 40.5, y: 40, hp: 0, amount: 1000, variant: 0 };
    g.state.nodes.push(source); g.command([u.id], source, source.id, false, false, undefined, owner); step(g, 10);
    const decay = kind === 'deer' ? 2.5 : 4;
    near(u.carrying, 4.0799993472); near(source.amount, 1000 - 3.31707264 - decay); assert.equal(carryCapacity(p, source), 50);
    const saved = Game.deserialize(g.serialize()); step(saved, 10);
    near((saved.get(u.id) as Unit).carrying, 8.1599986944); near((saved.get(source.id) as ResourceNode).amount, 1000 - 6.63414528 - decay * 2);
    assert.equal(carryCapacity(g.state.players[owner === 1 ? 2 : 1], source), 35);
  }
  for (const [kind, damage] of [['boar', 8], ['deer', 3], ['sheep', 7]] as const) {
    const g = field(), u = g.addUnit('villager', 1, 40, 40), source: ResourceNode = { entity: 'resource', id: g.state.nextId++, kind, resource: 'food', x: 40.5, y: 40, hp: 100, amount: 1000, variant: 0 };
    g.state.nodes.push(source); g.command([u.id], source, source.id); step(g, .1); near(source.hp!, 100 - damage);
  }
});

test('Goth construction and naval availability match the pinned tree, including Dromons and no stone defenses', () => {
  const g = field(), p = g.state.players[1]; p.age = 4;
  const worker = g.addUnit('villager', 1, 40, 40);
  for (const kind of ['wall', 'gate', 'bombardTower'] as const) {
    assert.equal(buildingRequirement(kind, 1, g.state), 'Unavailable to this civilization.');
    assert.equal(g.place(kind, 45, 45, [worker.id]), 'Unavailable to this civilization.');
  }
  assert.equal(buildingRequirement('palisade', 1, g.state), null); assert.equal(unitRequirement('dromon', p), null);
  assert.equal(unitRequirement('cannonGalleon', p), 'Unavailable to this civilization.');
});

test('a Goth computer researches Anarchy, elite Huskarls and Perfusion and trains at both producers', () => {
  const g = field(), p = g.state.players[2]; p.civilization = 'goths'; p.age = 3;
  const castle = g.addBuilding('castle', 2, 65, 30); g.rebuildGrid(); updateAI(g);
  assert.equal(castle.queue[0]?.kind, 'anarchy'); step(g, 40); updateAI(g); assert.equal(castle.queue[0]?.kind, 'huskarl'); step(g, 13);
  p.age = 4; g.completeResearch(2, 'conscription'); updateAI(g); assert.equal(castle.queue[0]?.kind, 'eliteHuskarl'); step(g, 40);
  updateAI(g); assert.equal(castle.queue[0]?.kind, 'perfusion'); step(g, 40);
  g.completeResearch(2, 'pikeman'); g.completeResearch(2, 'halberdier');
  const barracks = g.addBuilding('barracks', 2, 65, 38); updateAI(g);
  assert.equal(barracks.queue[0]?.kind, 'eliteHuskarl'); near(barracks.queue[0].duration, 13 / (1.2 * 2 * 1.33));
});

test('the Goth computer keeps building houses until its additional Imperial population is supported', () => {
  const g = field(), p = g.state.players[2]; p.civilization = 'goths'; p.age = 4; g.state.options.populationLimit = 50;
  for (let i = 0; i < 5; i++) g.addBuilding('house', 2, 10 + i * 3, 10);
  for (let i = 0; i < 48; i++) g.addUnit(i < 24 ? 'villager' : 'huskarl', 2, 65 + i % 8, 65 + Math.floor(i / 8));
  g.rebuildGrid(); assert.equal(g.capacity(2), 50); assert.equal(g.population(2), 48);
  updateAI(g); assert.ok(g.buildings(2).some(b => b.kind === 'house' && b.progress < 1));
});

test('the Goth Archery Range falls back to an available unit when mounted crossbowmen are unavailable', () => {
  const g = field(), p = g.state.players[2]; p.civilization = 'goths'; p.age = 4; g.state.ai.raids = 1;
  g.completeResearch(2, 'crossbowman'); g.completeResearch(2, 'eliteSkirmisher');
  const archery = g.addBuilding('archery', 2, 40, 40); g.rebuildGrid(); updateAI(g);
  assert.equal(archery.queue[0]?.type, 'unit'); assert.equal(archery.queue[0]?.kind, 'crossbowman');
});
