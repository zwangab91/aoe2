import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game } from '../src/game/engine';
import { TECHS, UNITS } from '../src/game/data';
import { UNIT_VOLLEYS, UNIT_WEAPONS } from '../src/game/ranged-data';
import { attackDamage, buildingStats, combatStats, unitRequirement, unitStats } from '../src/game/rules';
import { updateAI } from '../src/game/opponent';
import type { Building, Civilization, Tech, Unit, UnitKind } from '../src/game/types';

const ref = JSON.parse(readFileSync(new URL('./fixtures/de-siege-unique-reference.json', import.meta.url), 'utf8'));
const step = (g: Game, seconds: number) => { for (let i = 0; i < Math.round(seconds * 10); i++) g.tick(.1); };
const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-7, `${actual} != ${expected}`);
function field(civilization: Civilization = 'byzantines', water = false) {
  const g = new Game(803, 'standard', { civilization });
  g.state.units = []; g.state.nodes = []; g.state.terrain.fill(water ? 2 : 0);
  g.state.fog.fill(2); g.state.opponentView.fog.fill(2); g.state.fogTimer = 1e9;
  g.state.ai.nextThink = g.state.ai.nextRaid = 1e9;
  g.state.players[1].resources = { food: 10000, wood: 10000, gold: 10000, stone: 10000 };
  g.state.players[1].age = 4; g.addBuilding('house', 1, 25, 25); g.rebuildGrid(); return g;
}
function stop(g: Game, u: Unit) { u.stance = 'noAttack'; g.setOrder(u, { type: 'idle' }); }
function target(g: Game, x: number, y: number, owner: 1 | 2 = 2, kind: UnitKind = 'galley') {
  const u = g.addUnit(kind, owner, x, y); u.stance = 'noAttack'; u.hp = u.maxHp = 1000; return u;
}

test('Warwolf, Greek Fire and Dromon retain current DE records separately from older effects and volley data', () => {
  assert.equal(ref.primarySource.gameUpdate, 188329); assert.equal(ref.olderSource.gameUpdate, 147949);
  for (const [kind, civ, id, age] of [['warwolf', 'britons', 461, 4], ['greekFire', 'byzantines', 464, 3]] as const) {
    const t = TECHS[kind], n = ref.treeNodes[civ].find((n: any) => n.node_id === id);
    assert.equal(t.age, age); assert.equal(t.age, n.age_id); assert.equal(t.civilization, civ); assert.equal(t.building, 'castle');
    assert.deepEqual(t.cost, Object.fromEntries(Object.entries(ref.techs[kind].Cost).map(([k, v]) => [k.toLowerCase(), v])));
    assert.equal(t.time, ref.techs[kind].ResearchTime);
  }
  assert.match(ref.technologyHelp.greekFire, /Dromons and Bombard Towers/);
  assert.equal(UNITS.dromon.speed, 1.15); assert.equal(UNITS.dromon.splash, ref.units.dromon.BlastWidth);
  assert.equal(UNIT_VOLLEYS.dromon!.count, ref.olderLaunchers[1795].Creatable.TotalProjectiles);
  assert.deepEqual(UNIT_VOLLEYS.dromon!.spawn, [1.5, 1.5]); assert.equal(UNIT_WEAPONS.dromon!.speed, 3.5);
  assert.deepEqual(ref.olderTechs[886].RequiredTechs.filter((n: number) => n >= 0), [103]);
  assert.ok(ref.olderEffects[540].EffectCommands.some((c: any) => c.A === 42 && c.C === 22 && Number(c.D) === .5));
  assert.ok(ref.olderEffects[518].EffectCommands.some((c: any) => c.A === 1795 && c.C === 22 && Number(c.D) === .2));
});

test('unique research enforces civilization and age, charges the queue and finishes exactly once after loading', () => {
  for (const [civ, tech, age] of [['britons', 'warwolf', 4], ['byzantines', 'greekFire', 3]] as const) {
    const g = field(civ), p = g.state.players[1], castle = g.addBuilding('castle', 1, 30, 30);
    p.age = age - 1; assert.match(g.research(castle.id, tech)!, /Requires/);
    p.age = age; const before = { ...p.resources }; assert.equal(g.research(castle.id, tech), null); step(g, 10);
    assert.equal(g.cancelProduction(castle.id, 0), true); assert.deepEqual(p.resources, before);
    assert.equal(g.research(castle.id, tech), null); step(g, 20);
    const loaded = Game.deserialize(g.serialize()); step(loaded, 20.1);
    assert.equal(loaded.state.players[1].techs.filter(t => t === tech).length, 1);
    for (const [key, value] of Object.entries(TECHS[tech].cost)) near(loaded.state.players[1].resources[key as keyof typeof before], before[key as keyof typeof before] - value);
    assert.match(loaded.research(castle.id, tech)!, /researched/);
    loaded.state.players[1].civilization = 'spanish'; assert.match(loaded.research(castle.id, tech)!, /Unavailable/);
  }
});

test('Dromons train in Imperial Byzantine docks without Chemistry and respect water launch and cancellation', () => {
  const g = field('byzantines', true), p = g.state.players[1], dock = g.addBuilding('dock', 1, 40, 40); g.rebuildGrid();
  p.age = 3; assert.match(g.train(dock.id, 'dromon')!, /Imperial/); p.age = 4;
  for (const civ of ['britons', 'franks', 'spanish'] as Civilization[]) { p.civilization = civ; assert.match(unitRequirement('dromon', p)!, /Unavailable/); }
  p.civilization = 'byzantines'; const before = { ...p.resources };
  assert.equal(g.train(dock.id, 'dromon'), null); step(g, 12); g.cancelProduction(dock.id, 0); assert.deepEqual(p.resources, before);
  assert.equal(g.train(dock.id, 'dromon'), null); step(g, 64.9); assert.equal(g.units(1).length, 0);
  const loaded = Game.deserialize(g.serialize()); step(loaded, .2);
  const u = loaded.units(1)[0]; assert.equal(u.kind, 'dromon'); assert.equal(u.hp, 125); assert.ok(!p.techs.includes('chemistry'));
  assert.equal(loaded.waterBlocked[Math.floor(u.y) * loaded.state.size + Math.floor(u.x)], 0);
  assert.equal(p.resources.wood, before.wood - 175); assert.equal(p.resources.gold, before.gold - 150);
});

test('a Dromon launches five independent saved shots, dealing damage on arrival even after its source dies', () => {
  const g = field('byzantines', true), ship = g.addUnit('dromon', 1, 40.5, 40.5), enemy = target(g, 48.5, 40.5), ally = target(g, 48.5, 41.2, 1);
  g.setOrder(ship, { type: 'attack', target: enemy.id }); step(g, .1); stop(g, ship);
  const shots = g.state.projectiles; assert.equal(shots.length, 5); assert.equal(new Set(shots.map(s => s.id)).size, 5);
  assert.equal(new Set(shots.map(s => `${s.x}:${s.y}`)).size, 5); assert.ok(shots.every(s => s.volley === 1 && s.blastRadius === .8 && s.visual === 'fire'));
  assert.equal(enemy.hp, 1000); const damage = attackDamage(ship, enemy, g.state); ship.hp = 0;
  step(g, 2.1); assert.ok(g.state.projectiles.length > 0 && g.state.projectiles.length < 5, 'nearer shot arrives first');
  const loaded = Game.deserialize(g.serialize()); assert.deepEqual(loaded.state.projectiles, g.state.projectiles); step(loaded, 1);
  assert.equal((loaded.get(enemy.id) as Unit).hp, 1000 - damage * 5); assert.equal((loaded.get(ally.id) as Unit).hp, 1000);
  assert.equal(loaded.state.projectiles.length, 0); step(loaded, 4); assert.equal((loaded.get(enemy.id) as Unit).hp, 1000 - damage * 5);
});

test('Dromon shots can be dodged, minimum range prevents firing, and stop orders prevent another volley', () => {
  const g = field('byzantines', true), ship = g.addUnit('dromon', 1, 40.5, 40.5), enemy = target(g, 42.5, 40.5);
  ship.stance = 'noAttack'; g.setOrder(ship, { type: 'attack', target: enemy.id }); step(g, 1); assert.equal(g.state.projectiles.length, 0);
  enemy.x = 50.5; step(g, .1); assert.equal(g.state.projectiles.length, 5); stop(g, ship);
  g.setOrder(enemy, { type: 'move', x: 50.5, y: 55.5 }); step(g, 11); assert.equal(enemy.hp, 1000); assert.equal(g.state.projectiles.length, 0);
});

test('Greek Fire expands all Fire Ship ranges and Dromon impacts; Chemistry adds damage without arrow upgrades', () => {
  function shot(greek: boolean) {
    const g = field('byzantines', true), p = g.state.players[1], ship = g.addUnit('dromon', 1, 40.5, 40.5);
    const enemy = target(g, 48.5, 40.5), nearby = target(g, 48.5, 41.85), far = target(g, 48.5, 42.5);
    if (greek) g.completeResearch(1, 'greekFire');
    g.setOrder(ship, { type: 'attack', target: enemy.id }); step(g, .1); stop(g, ship);
    assert.equal(g.state.projectiles[0].blastRadius, greek ? 1 : .8); step(g, 3);
    for (const kind of ['fireGalley', 'fireShip', 'fastFireShip'] as const) assert.equal(unitStats(kind, p).range, UNITS[kind].range + Number(greek));
    return { nearby: nearby.hp, far: far.hp };
  }
  assert.equal(shot(false).nearby, 1000); assert.equal(shot(true).nearby, 960); assert.equal(shot(true).far, 1000);
  const g = field(), p = g.state.players[1], ship = g.addUnit('dromon', 1, 40, 40);
  for (const tech of ['chemistry', 'fletching', 'bodkinArrow', 'bracer', 'thumbRing', 'careening', 'dryDock', 'clinkerConstruction', 'carvelHull'] as Tech[]) g.completeResearch(1, tech);
  const stats = unitStats('dromon', p); assert.equal(stats.attack, 9); assert.equal(stats.range, 12); assert.equal(stats.accuracy, 100); assert.equal(stats.cooldown, 8);
  assert.equal(stats.pierceArmor, 8); near(stats.speed, 1.15 * 1.21);
  // Byzantines lack Siege Engineers, but converted ships use their new owner's research.
  p.civilization = 'britons'; g.completeResearch(1, 'siegeEngineers'); assert.equal(unitStats('dromon', p).range, 13); assert.equal(unitStats('dromon', p).vision, 15);
  const attacks = combatStats(ship, p).attacks; assert.equal(attacks[11], 40); assert.equal(attacks[22], 18); assert.equal(attacks[26], 10); assert.equal(attacks[4], 9);
});

test('Greek Fire Bombard Towers retain full direct damage and quarter-strength collateral through saving', () => {
  for (const greek of [false, true]) {
    const g = field(), p = g.state.players[1], tower = g.addBuilding('bombardTower', 1, 40.5, 40.5);
    const enemy = target(g, 45.5, 40.5, 2, 'militia'), nearby = target(g, 45.5, 41.1, 2, 'militia'), far = target(g, 45.5, 41.5, 2, 'militia'), ally = target(g, 45.5, 40.8, 1, 'militia');
    const ram = target(g, 45.5, 40.1, 2, 'ram');
    if (greek) g.completeResearch(1, 'greekFire'); ally.hp = ally.maxHp = 1000; tower.attackTarget = enemy.id; step(g, .1);
    assert.equal(buildingStats('bombardTower', p).splash, greek ? .5 : 0); assert.equal(g.state.projectiles.length, 1);
    const shot = g.state.projectiles[0]; assert.equal(shot.splashScale, .25); assert.equal(shot.visual, greek ? 'fire' : 'cannon');
    const loaded = Game.deserialize(g.serialize()); (loaded.get(tower.id) as Building).cooldown = 1e9; step(loaded, 3);
    assert.equal((loaded.get(enemy.id) as Unit).hp, 881); assert.equal((loaded.get(nearby.id) as Unit).hp, greek ? 970.25 : 1000);
    assert.equal((loaded.get(ram.id) as Unit).hp, greek ? 999.75 : 1000, 'collateral scaling follows the minimum base hit');
    assert.equal((loaded.get(far.id) as Unit).hp, 1000); assert.equal((loaded.get(ally.id) as Unit).hp, 1000);
    const invalid = JSON.parse(g.serialize()); invalid.projectiles[0].splashScale = -.25; assert.throws(() => Game.deserialize(JSON.stringify(invalid)));
  }
});

test('Warwolf removes scatter and adds target splash while retaining the launched upgrade after save and ownership changes', () => {
  const g = field('britons'), p = g.state.players[1], treb = g.addUnit('trebuchet', 1, 35.5, 40.5); treb.packed = false;
  assert.equal(unitStats('trebuchet', p).accuracy, 15); assert.equal(unitStats('trebuchet', p).splash, undefined);
  const castle = g.addBuilding('castle', 1, 20, 20); assert.equal(g.research(castle.id, 'warwolf'), null); step(g, 40.1);
  const enemy = target(g, 45.5, 40.5, 2, 'militia'), nearby = target(g, 45.5, 41.1, 2, 'militia'), far = target(g, 45.5, 41.6, 2, 'militia');
  assert.equal(unitStats('trebuchet', p).accuracy, 100); g.setOrder(treb, { type: 'attack', target: enemy.id }); step(g, .9); stop(g, treb);
  assert.equal(g.state.projectiles.length, 1); const shot = g.state.projectiles[0]; assert.equal(shot.tx, enemy.x); assert.equal(shot.ty, enemy.y); assert.equal(shot.blastRadius, .5);
  treb.owner = 2; const loaded = Game.deserialize(g.serialize()); step(loaded, 4);
  assert.equal((loaded.get(enemy.id) as Unit).hp, 801); assert.equal((loaded.get(nearby.id) as Unit).hp, 801); assert.equal((loaded.get(far.id) as Unit).hp, 1000);
});

test('the opponent researches its siege unique technology and Byzantine docks produce a limited Dromon escort', () => {
  for (const [civ, tech] of [['britons', 'warwolf'], ['byzantines', 'greekFire']] as const) {
    const g = field(civ, true), p = g.state.players[2]; p.civilization = civ; p.age = 4;
    p.resources = { food: 10000, wood: 10000, gold: 10000, stone: 10000 };
    const castle = g.addBuilding('castle', 2, 75, 65), dock = g.addBuilding('dock', 2, 60, 65);
    for (const t of ['fishingLines', 'warGalley', 'gillnets', 'galleon'] as const) g.completeResearch(2, t);
    g.rebuildGrid(); updateAI(g); assert.equal(castle.queue[0].kind, tech);
    if (civ === 'byzantines') {
      assert.equal(dock.queue[0].kind, 'dromon'); step(g, 65.1); assert.equal(g.units(2).filter(u => u.kind === 'dromon').length, 1);
      updateAI(g); step(g, 65.1); assert.equal(g.units(2).filter(u => u.kind === 'dromon').length, 2);
      updateAI(g); assert.notEqual(dock.queue[0]?.kind, 'dromon');
    }
  }
});

test('a Dromon destroys a coastal building from water over repeated volleys', () => {
  const g = field('byzantines', true);
  for (let y = 0; y < g.state.size; y++) for (let x = 51; x < g.state.size; x++) g.state.terrain[y * g.state.size + x] = 0;
  const ship = g.addUnit('dromon', 1, 42.5, 40.5), house = g.addBuilding('house', 2, 52, 40); g.rebuildGrid();
  g.command([ship.id], house, house.id); step(g, 20);
  assert.ok(house.hp <= 0); assert.equal(g.state.players[2].lost, 1);
  assert.equal(g.state.terrain[Math.floor(ship.y) * g.state.size + Math.floor(ship.x)], 2);
  assert.equal(ship.hp, 125); assert.equal(ship.x, 42.5);
});
