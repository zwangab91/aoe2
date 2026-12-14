import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game } from '../src/game/engine';
import { BUILDINGS, TECHS, UNITS } from '../src/game/data';
import { unitStats } from '../src/game/rules';
import { updateAI } from '../src/game/opponent';
import type { Building, BuildingKind, Civilization, ResourceNode, Unit, UnitKind } from '../src/game/types';

const ref = JSON.parse(readFileSync(new URL('./fixtures/de-spanish-reference.json', import.meta.url), 'utf8'));
const step = (g: Game, seconds: number) => { for (let i = 0; i < Math.round(seconds * 10); i++) g.tick(.1); };
const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-7, `${actual} != ${expected}`);
function field(civilization: Civilization = 'spanish') {
  const g = new Game(803, 'standard', { civilization });
  g.state.units = []; g.state.nodes = []; g.state.terrain.fill(0);
  g.state.fog.fill(2); g.state.opponentView.fog.fill(2); g.state.fogTimer = 1e9;
  g.state.ai.nextThink = g.state.ai.nextRaid = 1e9;
  g.state.players[1].resources = { food: 10000, wood: 10000, gold: 10000, stone: 10000 };
  g.addBuilding('house', 1, 25, 25); g.addBuilding('house', 1, 29, 25); g.rebuildGrid();
  return g;
}

test('Spanish definitions use current DE prices and relic rules, with older effect scope identified separately', () => {
  assert.equal(ref.primarySource.gameUpdate, 188329); assert.equal(ref.olderSource.gameUpdate, 147949);
  assert.match(ref.unitHelp.missionary, /Can collect Relics/);
  assert.deepEqual(UNITS.missionary.cost, { food: 30, gold: 100 });
  assert.deepEqual(UNITS.conquistador.cost, { food: 75, gold: 60 });
  assert.equal(UNITS.conquistador.trainTime, 26); assert.equal(UNITS.eliteConquistador.trainTime, 24);
  assert.deepEqual(TECHS.eliteConquistador.cost, { food: 900, gold: 600 });
  for (const [id, icon] of [[771, 106], [773, 489], [775, 107]]) {
    const n = ref.tree.units_techs.find((n: any) => n.node_id === id && n.use_type === 'Unit');
    assert.equal(n.picture_index, icon); assert.equal(n.node_status, 'ResearchedCompleted');
  }
  assert.match(ref.note, /older|147949/i);
});

test('Spanish construction progresses faster, keeps the Wonder exception, and refunds only unbuilt work after loading', () => {
  for (const kind of ['house', 'townCenter', 'wonder'] as BuildingKind[]) {
    const g = field(), p = g.state.players[1]; p.age = 4;
    const u = g.addUnit('villager', 1, 40 - BUILDINGS[kind].size / 2 - .5, 40);
    const before = { ...p.resources }, b = g.place(kind, 40, 40, [u.id]);
    if (typeof b === 'string') assert.fail(b);
    step(g, 10); near(b.progress, 10 * (kind === 'wonder' ? 1.2 : 1.3) / BUILDINGS[kind].buildTime);
    const loaded = Game.deserialize(g.serialize()), saved = loaded.get(b.id) as Building;
    near(saved.progress, b.progress); loaded.deleteEntity(b.id);
    for (const [resource, amount] of Object.entries(b.paidCost!)) near(loaded.state.players[1].resources[resource as keyof typeof p.resources], before[resource as keyof typeof p.resources] - amount * b.progress);
  }
  const g = field(); g.state.players[1].age = 2; g.state.terrain.fill(2);
  const boat = g.addUnit('fishingShip', 1, 40, 40), trap = g.addBuilding('fishTrap', 1, 40.5, 40.5, false);
  g.rebuildGrid(); g.setOrder(boat, { type: 'build', target: trap.id }); step(g, 10);
  near(trap.progress, 10 / BUILDINGS.fishTrap.buildTime);
});

test('Spanish blacksmith queues charge no gold, cancellation refunds the paid cost, and completed research pays gold once', () => {
  const g = field(), p = g.state.players[1], smith = g.addBuilding('blacksmith', 1, 35, 40);
  p.age = 2; p.resources.gold = 0;
  assert.deepEqual(g.cost('tech', 'fletching'), { food: 100, gold: 0 });
  assert.equal(g.research(smith.id, 'fletching'), null); assert.equal(p.resources.gold, 0);
  step(g, 5); assert.equal(g.cancelProduction(smith.id, 0), true);
  assert.equal(p.resources.food, 10000); assert.equal(p.resources.gold, 0);
  assert.equal(g.research(smith.id, 'fletching'), null); step(g, 29);
  const loaded = Game.deserialize(g.serialize()); step(loaded, 1.1);
  assert.equal(loaded.state.players[1].resources.gold, 20); assert.equal(loaded.state.players[1].gathered.gold, 0);
  assert.match(loaded.research(smith.id, 'fletching')!, /researched/i);
  step(loaded, 40); assert.equal(loaded.state.players[1].resources.gold, 20);
  loaded.completeResearch(1, 'loom'); assert.equal(loaded.state.players[1].resources.gold, 20, 'setup/free technologies do not award gold');
  const age = field(), ap = age.state.players[1], town = age.buildings(1).find(b => b.kind === 'townCenter')!;
  age.addBuilding('mill', 1, 30, 35); age.addBuilding('lumberCamp', 1, 30, 40);
  const gold = ap.resources.gold; assert.equal(age.research(town.id, 'feudal'), null); step(age, 131);
  assert.equal(ap.age, 2); assert.equal(ap.resources.gold, gold, 'age advancement has an explicit reward exclusion');
  const deathMatch = new Game(803, 'standard', { mode: 'deathMatch', civilization: 'spanish' });
  assert.equal(deathMatch.state.players[1].resources.gold, 10000);
});

test('Conquistadors train and upgrade existing and queued troops, with mounted and archer armor upgrades but no arrow bonuses', () => {
  const g = field(), p = g.state.players[1], castle = g.addBuilding('castle', 1, 40, 40); p.age = 3;
  assert.equal(g.train(castle.id, 'conquistador'), null); step(g, 26.1);
  const u = g.units(1).find(u => u.kind === 'conquistador')!; assert.ok(u); u.hp -= 10; u.stance = 'noAttack';
  for (const tech of ['bloodlines', 'husbandry', 'paddedArcherArmor', 'leatherArcherArmor', 'ringArcherArmor', 'fletching', 'bodkinArrow', 'bracer', 'chemistry', 'thumbRing'] as const) g.completeResearch(1, tech);
  const stats = unitStats(u.kind, p); assert.equal(stats.hp, 75); assert.equal(stats.attack, 16); assert.equal(stats.range, 6);
  assert.equal(stats.accuracy, 65); assert.equal(stats.cooldown, 2.9); near(stats.speed, 1.43); assert.equal(stats.armor, 5); assert.equal(stats.pierceArmor, 5);
  assert.equal(u.hp, 65); p.age = 4; assert.equal(g.research(castle.id, 'eliteConquistador'), null); assert.equal(g.train(castle.id, 'conquistador'), null);
  step(g, 60.1); assert.equal(u.kind, 'eliteConquistador'); assert.equal(u.maxHp, 90); assert.equal(u.hp, 80);
  const loaded = Game.deserialize(g.serialize()); step(loaded, 26.1);
  assert.equal(loaded.units(1).filter(u => u.kind === 'eliteConquistador').length, 2);
});

test('Supremacy increases existing villagers and their combat output without healing previous damage', () => {
  const g = field(), p = g.state.players[1], castle = g.addBuilding('castle', 1, 30, 30), u = g.addUnit('villager', 1, 40, 40);
  p.age = 4; g.completeResearch(1, 'loom'); u.hp -= 7;
  assert.equal(g.research(castle.id, 'supremacy'), null); step(g, 60.1);
  assert.equal(u.maxHp, 80); assert.equal(u.hp, 73);
  const stats = unitStats('villager', p); assert.equal(stats.attack, 9); assert.equal(stats.armor, 3); assert.equal(stats.pierceArmor, 4);
  const enemy = g.addUnit('militia', 2, 40.5, 40); enemy.stance = 'noAttack'; g.setOrder(u, { type: 'attack', target: enemy.id }); step(g, .1);
  assert.equal(enemy.hp, UNITS.militia.hp - 9);
  const loaded = Game.deserialize(g.serialize()); assert.equal((loaded.get(u.id) as Unit).hp, 73);
});

test('Missionaries heal, carry relics through saving, deliver them, and use mounted and Monastery upgrades', () => {
  const g = field(), p = g.state.players[1], u = g.addUnit('missionary', 1, 40, 40), ally = g.addUnit('militia', 1, 42, 40);
  ally.stance = 'noAttack'; ally.hp = 10; g.command([u.id], ally, ally.id); step(g, 2); near(ally.hp, 15);
  const monastery = g.addBuilding('monastery', 1, 47, 40);
  const relic: ResourceNode = { entity: 'resource', id: g.state.nextId++, kind: 'relic', x: 40.5, y: 40.5, amount: 1, resource: 'gold', variant: 0 };
  g.state.nodes.push(relic); g.rebuildGrid(); g.command([u.id], relic, relic.id); step(g, .1);
  assert.equal(u.relicId, relic.id); assert.equal(relic.amount, 0);
  const loaded = Game.deserialize(g.serialize()); assert.equal((loaded.get(u.id) as Unit).relicId, relic.id); step(loaded, 8);
  assert.deepEqual((loaded.get(monastery.id) as Building).relics, [relic.id]); assert.equal((loaded.get(u.id) as Unit).relicId, null);
  for (const tech of ['bloodlines', 'husbandry', 'scaleBardingArmor', 'chainBardingArmor', 'plateBardingArmor', 'sanctity', 'fervor', 'blockPrinting', 'inquisition'] as const) g.completeResearch(1, tech);
  const stats = unitStats('missionary', p); assert.equal(stats.hp, 65); assert.equal(stats.armor, 3); assert.equal(stats.pierceArmor, 4);
  near(stats.speed, 1.1 * 1.1 * 1.15); assert.equal(stats.range, 11); assert.equal(stats.vision, 10);
});

test('Inquisition speeds the existing conversion window for both monk types and requires Atonement against Missionaries', () => {
  const convertTime = (kind: 'monk' | 'missionary', inquisition: boolean, building = false) => {
    const g = field(), u = g.addUnit(kind, 1, 40, 40), target = building ? g.addBuilding('house', 2, 42, 40) : g.addUnit('knight', 2, 44, 40);
    if (target.entity === 'unit') target.stance = 'noAttack';
    g.completeResearch(1, 'redemption'); if (inquisition) g.completeResearch(1, 'inquisition');
    g.rebuildGrid(); g.setOrder(u, { type: 'convert', target: target.id });
    let ticks = 0; while (target.owner === 2 && ticks++ < 250) g.tick(.1);
    assert.equal(target.owner, 1); assert.equal(u.faith, 0); return ticks / 10;
  };
  for (const kind of ['monk', 'missionary'] as const) for (const building of [false, true]) {
    const reduction = convertTime(kind, false, building) - convertTime(kind, true, building);
    assert.ok(Math.abs(reduction - (building ? 5 : 1)) <= .1000001, `${kind}: ${reduction}s reduction within one simulation tick`);
  }
  const g = field(), u = g.addUnit('missionary', 1, 40, 40), enemy = g.addUnit('missionary', 2, 43, 40); enemy.stance = 'noAttack';
  g.command([u.id], enemy, enemy.id); step(g, 1); assert.equal(enemy.owner, 2); assert.equal(u.order.type, 'idle');
  g.completeResearch(1, 'atonement'); g.command([u.id], enemy, enemy.id); step(g, 11); assert.equal(enemy.owner, 1);
  u.faith = 0; step(g, 10); near(u.faith, 33); g.completeResearch(1, 'illumination'); step(g, 5); near(u.faith, 66);
});

test('Theocracy preserves an assisting Missionary’s faith and Missionaries can garrison and board transports', () => {
  for (const theocracy of [false, true]) {
    const g = field(), a = g.addUnit('monk', 1, 40, 40), b = g.addUnit('missionary', 1, 40, 42), enemy = g.addUnit('knight', 2, 44, 40);
    enemy.stance = 'noAttack'; if (theocracy) g.completeResearch(1, 'theocracy');
    g.setOrder(a, { type: 'convert', target: enemy.id }); g.setOrder(b, { type: 'convert', target: enemy.id });
    while (enemy.owner === 2 && g.state.time < 12) g.tick(.1);
    assert.equal(enemy.owner, 1); const faith = [a.faith, b.faith].sort((a, b) => a - b);
    assert.equal(faith[0], 0); assert.ok(theocracy ? faith[1] === 100 : faith[1] < 1);
  }
  const g = field(), u = g.addUnit('missionary', 1, 40, 40), monastery = g.addBuilding('monastery', 1, 42, 40); g.rebuildGrid();
  g.command([u.id], monastery, monastery.id, false, false, 'garrison'); step(g, 2); assert.equal(u.garrisonedIn, monastery.id);
  g.ungarrison(monastery.id); assert.equal(u.garrisonedIn, null);
  for (let y = 0; y < g.state.size; y++) for (let x = 50; x < g.state.size; x++) g.state.terrain[y * g.state.size + x] = 2;
  Object.assign(u, { x: 49.5, y: 50.5 }); const ship = g.addUnit('transportShip', 1, 50.5, 50.5); g.rebuildGrid();
  g.command([u.id], ship, ship.id); step(g, 3); assert.equal(u.garrisonedIn, ship.id); assert.deepEqual(ship.cargo, [u.id]);
  assert.equal((Game.deserialize(g.serialize()).get(u.id) as Unit).garrisonedIn, ship.id);
});

test('Spanish trade carts and cogs bring home 25% more gold on the same completed route', () => {
  for (const kind of ['tradeCart', 'tradeCog'] as const) for (const civilization of ['spanish', 'britons'] as const) {
    const g = field(civilization), building = kind === 'tradeCart' ? 'market' : 'dock';
    if (kind === 'tradeCog') g.state.terrain.fill(2);
    const half = BUILDINGS[building].size / 2, home = g.addBuilding(building, 1, 25 + half, 40 + half), partner = g.addBuilding(building, 2, 65 + half, 40 + half), u = g.addUnit(kind, 1, 64.5, 40 + half);
    g.rebuildGrid(); const order = g.tradeRoute(u, partner); assert.ok(order, `${civilization} ${kind}`); assert.equal(order.home, home.id);
    g.setOrder(u, order); const gold = g.state.players[1].resources.gold; step(g, .1);
    const saved = Game.deserialize(g.serialize()); step(saved, 50);
    const reward = civilization === 'spanish' ? 20 : 16;
    assert.equal(saved.state.players[1].resources.gold - gold, reward); assert.equal(saved.state.players[1].gathered.gold, reward);
  }
});

test('Spanish cannon volleys use the older leading/speed effect and faster reload, excluding Conquistadors', () => {
  for (const civilization of ['spanish', 'britons'] as const) {
    const g = field(civilization), p = g.state.players[1]; g.state.terrain.fill(2); g.rebuildGrid();
    const cannon = g.addUnit('cannonGalleon', 1, 40, 40), target = g.addUnit('transportShip', 2, 49, 40);
    cannon.stance = 'noAttack'; target.stance = 'noAttack'; g.setOrder(target, { type: 'move', x: 49, y: 60 }); step(g, .5);
    cannon.stance = 'standGround'; g.setOrder(cannon, { type: 'attack', target: target.id });
    while (!g.state.projectiles.length && g.state.time < 3) g.tick(.1);
    const shot = g.state.projectiles[0]; assert.ok(shot);
    near(Math.hypot(shot.tx - shot.x, shot.ty - shot.y) / shot.duration, civilization === 'spanish' ? 7 : 3.5);
    assert.ok(civilization === 'spanish' ? shot.ty > target.y : shot.ty <= target.y);
    assert.equal(p.techs.includes('ballistics'), false);
    for (const kind of ['handCannoneer', 'bombardCannon', 'cannonGalleon', 'eliteCannonGalleon'] as UnitKind[]) near(unitStats(kind, p).cooldown, UNITS[kind].cooldown * (civilization === 'spanish' ? .85 : 1));
    assert.equal(unitStats('conquistador', p).cooldown, 2.9);
  }
});

test('a Spanish computer trains its unique units without depending on unavailable technologies', () => {
  const g = field(); g.state.players[2].civilization = 'spanish'; g.state.players[2].age = 3;
  g.state.players[2].resources = { food: 10000, wood: 10000, gold: 10000, stone: 10000 };
  const castle = g.addBuilding('castle', 2, 65, 30), monastery = g.addBuilding('monastery', 2, 70, 40); g.rebuildGrid();
  // Finish the available Castle-age unique tech, then let the ordinary AI choose production.
  g.completeResearch(2, 'inquisition'); updateAI(g);
  assert.equal(castle.queue[0]?.kind, 'conquistador'); assert.equal(monastery.queue[0]?.kind, 'missionary'); step(g, 52);
  assert.ok(g.units(2).some(u => u.kind === 'conquistador')); assert.ok(g.units(2).some(u => u.kind === 'missionary'));
});
