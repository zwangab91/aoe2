import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game } from '../src/game/engine';
import { UNITS } from '../src/game/data';
import { UNIT_COMBAT } from '../src/game/combat-classes';
import { UNIT_RADII, UNIT_VOLLEYS, UNIT_WEAPONS } from '../src/game/ranged-data';
import { attackDamage, productionRate, resolvedUnit, unitRequirement, unitStats } from '../src/game/rules';
import { updateAI } from '../src/game/opponent';
import type { Building, Civilization, Unit, UnitKind } from '../src/game/types';

const ref = JSON.parse(readFileSync(new URL('./fixtures/de-hulk-reference.json', import.meta.url), 'utf8'));
const kinds = ['hulk', 'warHulk', 'carrack'] as const;
const step = (g: Game, seconds: number) => { for (let i = 0; i < Math.round(seconds * 10); i++) g.tick(.1); };
function sea(civilization: Civilization = 'britons') {
  const g = new Game(803, 'standard', { civilization }); g.state.units = []; g.state.nodes = [];
  g.state.terrain.fill(2); g.state.fog.fill(2); g.state.opponentView.fog.fill(2);
  g.state.ai.nextThink = g.state.ai.nextRaid = g.state.fogTimer = 1e9;
  g.state.players[1].resources = { food: 10000, wood: 10000, gold: 10000, stone: 10000 };
  g.addBuilding('house', 1, 25, 25); g.rebuildGrid(); return g;
}
function stop(g: Game, u: Unit) { u.stance = 'noAttack'; g.setOrder(u, { type: 'idle' }); }

test('current Hulk stats and shared upgrades remain separate from older count/speed evidence and provisional geometry', () => {
  assert.equal(ref.primarySource.gameUpdate, 188329); assert.equal(ref.extractedSource.gameUpdate, null);
  assert.equal(ref.baseCountSource.gameUpdate, 185872);
  assert.deepEqual(kinds.map(k => UNITS[k].hp), [85, 110, 135]);
  assert.deepEqual(kinds.map(k => UNITS[k].armor), [3, 4, 6]);
  assert.equal(ref.sharedUpgrades.warHulk.ID, 34); assert.equal(ref.sharedUpgrades.carrack.ID, 35);
  for (const kind of kinds) {
    assert.equal(UNIT_VOLLEYS[kind]!.count, 3); assert.equal(UNIT_WEAPONS[kind]!.speed, 3); assert.equal(UNIT_RADII[kind], .5);
    assert.equal(UNIT_COMBAT[kind].attacks[21], -3, 'preserve the unresolved negative building category');
    assert.equal(UNIT_COMBAT[kind].attacks[41], 1, 'fire-ship bonus');
    assert.ok(!Object.hasOwn(UNIT_COMBAT[kind].armors, 60), 'Hulks lack the ranged-ship armor class');
  }
  for (const row of ref.extractedRows) {
    assert.equal(row.total_projectiles, 3); assert.equal(row.extra_projectiles, 2); assert.equal(row.projectile_speed, 3);
    // The primary row already includes its two extra shots; adding both rows would incorrectly yield five.
    assert.equal(row.projectile_rows[0].projectile_count, 3);
  }
  assert.equal(ref.extractedRows.find((r: any) => r.unit_name === 'War Hulk').base_hp, 115);
  assert.match(ref.help[28067], /Hulk-line/); assert.match(ref.help[28035], /Carrack/);
});

test('Hulks train in Feudal docks, refund paid queues and retain partial training across saves', () => {
  let g = sea(); const dock = g.addBuilding('dock', 1, 40, 40); g.rebuildGrid();
  assert.match(g.train(dock.id, 'hulk')!, /Feudal/); g.completeResearch(1, 'feudal'); const before = { ...g.state.players[1].resources };
  assert.equal(g.train(dock.id, 'hulk'), null); step(g, 12);
  g = Game.deserialize(g.serialize()); assert.equal(g.cancelProduction(dock.id, 0), true); assert.deepEqual(g.state.players[1].resources, before);
  assert.equal(g.train(dock.id, 'hulk'), null); step(g, 41.9); assert.equal(g.units(1).length, 0);
  g = Game.deserialize(g.serialize()); step(g, .2); const hulk = g.units(1)[0]; assert.equal(hulk.kind, 'hulk'); assert.equal(hulk.hp, 85);
  assert.equal(g.waterBlocked[Math.floor(hulk.y) * g.state.size + Math.floor(hulk.x)], 0);
  assert.equal(g.state.players[1].resources.wood, before.wood - 75); assert.equal(g.state.players[1].resources.gold, before.gold - 35);
});

test('one naval research upgrades all three families and paid Hulk queues while respecting Briton Carrack exclusion', () => {
  for (const civ of ['britons', 'franks', 'byzantines', 'spanish'] as Civilization[]) {
    const g = sea(civ), p = g.state.players[1], dock = g.addBuilding('dock', 1, 40, 40); g.rebuildGrid(); g.completeResearch(1, 'feudal');
    const ships = ['galley', 'fireGalley', 'hulk'].map((k, i) => g.addUnit(k as UnitKind, 1, 44, 42 + 3 * i));
    const hulk = ships[2]; stop(g, hulk); hulk.hp -= 17; g.setOrder(hulk, { type: 'move', x: 48, y: 60 }, true);
    const orders = structuredClone(hulk.orders); assert.equal(g.train(dock.id, 'hulk'), null); step(g, 10);
    g.completeResearch(1, 'castleAge'); g.completeResearch(1, 'warGalley');
    assert.deepEqual(ships.map(s => s.kind), ['warGalley', 'fireShip', 'warHulk']); assert.equal(hulk.maxHp - hulk.hp, 17); assert.deepEqual(hulk.orders, orders);
    assert.deepEqual(dock.queue[0].paidCost, { gold: 35, wood: 75 }); assert.equal(dock.queue[0].duration, 42);
    dock.queue[0].elapsed = dock.queue[0].duration; g.tick(.1); assert.equal(g.units(1).filter(u => u.kind === 'warHulk').length, 2);
    g.completeResearch(1, 'imperialAge'); g.completeResearch(1, 'galleon');
    const final = civ === 'britons' ? 'warHulk' : 'carrack';
    assert.deepEqual(ships.map(s => s.kind), ['galleon', 'fastFireShip', final]); assert.equal(hulk.maxHp - hulk.hp, 17);
    assert.equal(resolvedUnit('hulk', p), final); assert.equal(unitRequirement('carrack', p) === null, civ !== 'britons');
    assert.equal(g.train(dock.id, 'hulk'), null); assert.equal(dock.queue[0].kind, final); assert.equal(dock.queue[0].duration, 27);
    const converted = g.addUnit('carrack', 1, 50, 55); g.completeResearch(1, 'fishingLines'); assert.equal(converted.kind, 'carrack');
    const saved = Game.deserialize(g.serialize()); assert.equal((saved.get(converted.id) as Unit).kind, 'carrack');
    assert.equal((saved.get(dock.id) as Building).queue[0].kind, final);
  }
});

test('Hulks receive melee attack and naval upgrades without inheriting cavalry, archer or gunpowder bonuses', () => {
  const g = sea('spanish'), p = g.state.players[1]; p.age = 4;
  for (const t of ['forging', 'ironCasting', 'blastFurnace', 'fletching', 'bodkinArrow', 'bracer', 'thumbRing', 'chemistry', 'bloodlines', 'husbandry', 'plateMailArmor', 'plateBardingArmor', 'ringArcherArmor', 'greekFire', 'careening', 'dryDock', 'clinkerConstruction', 'carvelHull', 'shipwright'] as const) g.completeResearch(1, t);
  for (const k of kinds) {
    const s = unitStats(k, p); assert.equal(s.attack, 8); assert.equal(s.range, 1); assert.equal(s.accuracy, 100); assert.equal(s.hp, UNITS[k].hp);
    assert.equal(s.armor, UNITS[k].armor); assert.equal(s.pierceArmor, 3); assert.equal(s.cooldown, UNITS[k].cooldown);
    assert.ok(Math.abs(s.speed - UNITS[k].speed * 1.21) < 1e-9); assert.deepEqual(g.cost('unit', k), { gold: 35, wood: 60 });
    assert.equal(productionRate('dock', p, 'unit', k), 1.5);
  }
});

test('Hulk volleys are three independent flights with separate arrivals and launch snapshots through save/load', () => {
  const g = sea(), ship = g.addUnit('hulk', 1, 40.5, 40.5), enemy = g.addUnit('galley', 2, 41.45, 40.5);
  stop(g, enemy); enemy.hp = enemy.maxHp = 1000; g.setOrder(ship, { type: 'attack', target: enemy.id }); step(g, .1); stop(g, ship);
  const shots = g.state.projectiles; assert.equal(shots.length, 3); assert.equal(new Set(shots.map(s => s.id)).size, 3);
  assert.equal(new Set(shots.map(s => `${s.x}:${s.y}`)).size, 3); assert.ok(shots.every(s => s.volley === 1 && s.visual === 'bolt' && s.blastRadius === 0));
  assert.equal(enemy.hp, 1000); const damage = attackDamage(ship, enemy, g.state); assert.equal(damage, 4);
  g.completeResearch(1, 'forging'); ship.hp = 0; step(g, .3); assert.equal(g.state.projectiles.length, 2); assert.equal(enemy.hp, 996);
  const saved = Game.deserialize(g.serialize()); assert.deepEqual(saved.state.projectiles, g.state.projectiles); step(saved, .3);
  assert.equal((saved.get(enemy.id) as Unit).hp, 988); assert.equal(saved.state.projectiles.length, 0); assert.equal(saved.get(ship.id), undefined);
});

test('Hulks respect their short range, can miss after a turn, and reload complete three-shot volleys', () => {
  const g = sea(), ship = g.addUnit('warHulk', 1, 40.5, 40.5), enemy = g.addUnit('galley', 2, 42.5, 40.5);
  ship.stance = 'standGround'; stop(g, enemy); enemy.hp = enemy.maxHp = 1000; step(g, 1); assert.equal(g.state.projectiles.length, 0);
  enemy.x = 41.45; g.setOrder(ship, { type: 'attack', target: enemy.id }); step(g, .1); assert.equal(g.state.projectiles.length, 3); stop(g, ship);
  enemy.y += 2; step(g, .5); assert.equal(enemy.hp, 1000, 'released bolts do not retarget');
  enemy.y -= 2; ship.cooldown = 0; g.setOrder(ship, { type: 'attack', target: enemy.id });
  const releases: number[] = []; let lastId = g.state.nextId;
  for (let i = 0; i < 34; i++) { g.tick(.1); if (g.state.nextId !== lastId) { assert.equal(g.state.nextId - lastId, 3); releases.push(g.state.time); lastId = g.state.nextId; } }
  assert.equal(releases.length, 3); for (let i = 1; i < releases.length; i++) assert.ok(Math.abs(releases[i] - releases[i - 1] - 1.5) < 1e-8);
});

test('close-range Hulks beat Fire Galleys while distant Galleys can fire beyond Hulk range', () => {
  const g = sea(), hulk = g.addUnit('hulk', 1, 40.5, 40.5), fire = g.addUnit('fireGalley', 2, 41.4, 40.5);
  hulk.stance = fire.stance = 'standGround'; step(g, 24); assert.equal(g.get(fire.id), undefined); assert.ok(hulk.hp > 0);
  const second = sea(), short = second.addUnit('hulk', 1, 40.5, 40.5), ranged = second.addUnit('galley', 2, 44.5, 40.5);
  short.stance = ranged.stance = 'standGround'; step(second, 8); assert.ok(short.hp < short.maxHp); assert.equal(ranged.hp, ranged.maxHp);
});

test('the AI includes the Hulk family and retains the civilization-specific final tier', () => {
  for (const civ of ['britons', 'franks'] as Civilization[]) {
    const g = sea(civ), p = g.state.players[2]; p.civilization = civ; p.age = 4;
    p.resources = { food: 10000, wood: 10000, gold: 10000, stone: 10000 }; g.state.ai.raids = 2;
    const dock = g.addBuilding('dock', 2, 60, 65); g.rebuildGrid();
    for (const t of ['fishingLines', 'warGalley', 'gillnets', 'galleon'] as const) g.completeResearch(2, t);
    updateAI(g); assert.equal(dock.queue[0]?.kind, civ === 'britons' ? 'warHulk' : 'carrack');
    step(g, 27.1); assert.ok(g.units(2).some(u => u.kind === (civ === 'britons' ? 'warHulk' : 'carrack')));
    assert.ok(p.resources.wood <= 10000 - 75 && p.resources.gold <= 10000 - 35);
  }
});
