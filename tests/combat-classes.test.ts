import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game } from '../src/game/engine';
import { BUILDING_COMBAT, BUILDING_COMBAT_UPGRADES, PACKED_TREBUCHET, UNIT_COMBAT } from '../src/game/combat-classes';
import { attackDamage, combatStats } from '../src/game/rules';
import type { Building, BuildingKind, Unit, UnitKind } from '../src/game/types';

const fixture = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'));
const land = fixture('de-land-reference'), naval = fixture('de-naval-reference'), buildings = fixture('de-building-reference');
const defenses = fixture('de-defense-effects'), effects = fixture('de-combat-effects');
const rawClasses = (values: { Class: number; Amount: number }[]) => Object.fromEntries([...values].sort((a, b) => Number(a.Amount !== 0) - Number(b.Amount !== 0)).map(v => [v.Class, v.Amount]));
function field() {
  const g = new Game(803); g.state.ai.nextThink = g.state.ai.nextRaid = 1e9;
  g.state.nodes = []; g.state.units = []; g.state.terrain.fill(0); g.state.fog.fill(2);
  g.state.players[1].age = g.state.players[2].age = 3; g.rebuildGrid(); return g;
}

test('combat profiles retain every attack and armor class in the pinned DE roster, including zero and negative amounts', () => {
  assert.equal(Object.keys(UNIT_COMBAT).length, 91); assert.equal(Object.keys(BUILDING_COMBAT).length, 25);
  for (const [table, source] of [[UNIT_COMBAT, { ...land.units, ...naval.units, siegeTower: fixture('de-siege-tower-reference').unit, ...fixture('de-varangian-reference').units }], [BUILDING_COMBAT, buildings.buildings]] as const) {
    for (const [kind, raw] of Object.entries(source) as [string, any][]) {
      const actual = (table as any)[kind];
      assert.deepEqual(actual.attacks, rawClasses(raw.Attacks), `${kind} attacks`);
      assert.deepEqual(actual.armors, rawClasses(raw.Armours), `${kind} armors`);
    }
  }
  assert.deepEqual(PACKED_TREBUCHET.armors, rawClasses(land.packedTrebuchet.Armours));
  for (const [key, raw] of Object.entries({ guardTower: defenses.buildings[234], keep: defenses.buildings[235], fortifiedWall: effects.fortifiedWall })) {
    assert.deepEqual((BUILDING_COMBAT_UPGRADES as any)[key], { attacks: rawClasses(raw.Attacks), armors: rawClasses(raw.Armours) });
  }
});

test('scoped technology evidence identifies separate building, wall, Castle, infantry and ram classes', () => {
  const fx = (tech: string, type: number, unit: number, unitClass: number, attribute: number) => effects.technologies[tech].fx
    .filter((v: number[]) => v[0] === type && v[1] === unit && v[2] === unitClass && v[3] === attribute)
    .map((v: number[]) => [Math.floor(v[4] / 256), v[4] % 256]);
  assert.deepEqual(fx('sappers', 4, -1, 4, 9), [[11, 15], [13, 15], [17, 3]]);
  for (const tech of ['masonry', 'architecture']) for (const cls of [3, 52]) assert.deepEqual(fx(tech, 4, -1, cls, 8), [[4, 1], [3, 1], [11, 3]]);
  assert.deepEqual(fx('arson', 4, -1, 6, 9), [[21, 2]]);
  for (const id of [2700, 2701]) assert.deepEqual(fx('cranequins', 4, id, -1, 9), [[1, 2]]);
  for (const cls of [13, 54, 55, 51]) assert.deepEqual(fx('siegeEngineers', 5, -1, cls, 9), [[11, 120]]);
  assert.deepEqual(fx('siegeEngineers', 5, 440, -1, 9), [[11, 140], [22, 140], [26, 140]]);
  for (const id of [1104, 527, 528]) assert.deepEqual(fx('siegeEngineers', 5, id, -1, 9), [[11, 140]]);
  // The 147949 Logistica attack commands are obsolete in the current pin.
  assert.match(fixture('de-varangian-reference').techHelp.logistica, /Cataphracts and Varangian Guards deal trample damage/);
});

test('overlapping archer, cavalry-archer, infantry and spearman classes all contribute to a hit', () => {
  const g = field();
  const cases: [UnitKind, UnitKind, number][] = [
    ['skirmisher', 'cavalryArcher', 5], ['eliteSkirmisher', 'cavalryArcher', 9],
    ['eliteSkirmisher', 'mountedCrossbowman', 9], ['eliteSkirmisher', 'skirmisher', 4],
    ['handCannoneer', 'spearman', 28], ['handCannoneer', 'champion', 26],
    ['cataphract', 'spearman', 22], ['eliteCataphract', 'spearman', 30],
    ['scorpion', 'spearman', 12], ['heavyScorpion', 'spearman', 16],
  ];
  for (const [attacker, target, expected] of cases) assert.equal(attackDamage(g.addUnit(attacker, 1, 40, 40), g.addUnit(target, 2, 42, 40), g.state), expected, `${attacker} vs ${target}`);
});

test('Cataphract cavalry armor and negative class values do not reduce unrelated damage or create phantom bonuses', () => {
  const g = field();
  const cases: [UnitKind, UnitKind, number][] = [
    ['spearman', 'cataphract', 4], ['halberdier', 'eliteCataphract', 20],
    ['camel', 'cataphract', 4], ['heavyCamel', 'eliteCataphract', 7],
    ['knight', 'camel', 10], ['militia', 'camel', 4], ['cavalryArcher', 'camel', 6],
    ['knight', 'petard', 10], ['mangonel', 'petard', 40], ['mangonel', 'monk', 40],
  ];
  for (const [attacker, target, expected] of cases) assert.equal(attackDamage(g.addUnit(attacker, 1, 40, 40), g.addUnit(target, 2, 42, 40), g.state), expected, `${attacker} vs ${target}`);
});

test('zero melee attacks interact with ram armor; damage has a single minimum per hit', () => {
  const g = field();
  const cases: [UnitKind, UnitKind, number][] = [
    ['scorpion', 'ram', 4], ['scorpion', 'cappedRam', 2], ['scorpion', 'siegeRam', 1],
    ['heavyScorpion', 'ram', 5], ['archer', 'ram', 1], ['skirmisher', 'ram', 1],
    ['mangonel', 'siegeRam', 53], ['monk', 'ram', 0], ['tradeCart', 'ram', 0],
  ];
  for (const [attacker, target, expected] of cases) assert.equal(attackDamage(g.addUnit(attacker, 1, 40, 40), g.addUnit(target, 2, 42, 40), g.state), expected, `${attacker} vs ${target}`);
});

test('Sappers combines the building and stone-defense classes only where the target has both', () => {
  const g = field(), p = g.state.players[1], villager = g.addUnit('villager', 1, 40, 40);
  const cases: [BuildingKind, number, number][] = [['house', 5, 20], ['tower', 11, 41], ['wall', 6, 23], ['gate', 9, 24], ['castle', 1, 10]];
  for (const [kind, before, after] of cases) {
    const target = g.addBuilding(kind, 2, 50, 40); p.techs = [];
    assert.equal(attackDamage(villager, target, g.state), before, kind);
    g.completeResearch(1, 'sappers'); assert.equal(attackDamage(villager, target, g.state), after, `${kind} with Sappers`);
  }
  g.completeResearch(2, 'fortifiedWall'); const wall = g.addBuilding('wall', 2, 54.5, 40.5);
  assert.equal(attackDamage(villager, wall, g.state), 21);
});

test('Masonry protects general building armor without absorbing standard-building infantry bonuses', () => {
  const g = field(), champion = g.addUnit('champion', 1, 40, 40), ram = g.addUnit('ram', 1, 40, 42), castle = g.addBuilding('castle', 2, 50, 40);
  assert.equal(attackDamage(champion, castle, g.state), 10); assert.equal(attackDamage(ram, castle, g.state), 142);
  g.completeResearch(2, 'masonry');
  assert.equal(attackDamage(champion, castle, g.state), 9); assert.equal(attackDamage(ram, castle, g.state), 139);
  g.completeResearch(2, 'architecture');
  assert.equal(attackDamage(champion, castle, g.state), 8); assert.equal(attackDamage(ram, castle, g.state), 136);
  g.completeResearch(1, 'arson'); assert.equal(attackDamage(champion, castle, g.state), 10);
  const wall = g.addBuilding('wall', 2, 55.5, 40.5);
  assert.equal(attackDamage(champion, wall, g.state), 12, 'walls retain their class-11 armor but it does not block class 21');
});

test('Petards retain distinct Castle and wall bonuses, including fortified walls', () => {
  const g = field(), petard = g.addUnit('petard', 1, 40, 40), castle = g.addBuilding('castle', 2, 50, 40), wall = g.addBuilding('wall', 2, 55.5, 40.5), gate = g.addBuilding('gate', 2, 58, 40);
  assert.equal(attackDamage(petard, castle, g.state), 609);
  assert.equal(attackDamage(petard, wall, g.state), 1401); assert.equal(attackDamage(petard, gate, g.state), 1405);
  g.completeResearch(2, 'fortifiedWall'); assert.equal(attackDamage(petard, wall, g.state), 1389); assert.equal(attackDamage(petard, gate, g.state), 1405);
  g.completeResearch(1, 'siegeEngineers');
  assert.equal(attackDamage(petard, castle, g.state), 849); assert.equal(attackDamage(petard, wall, g.state), 1949);
});

test('Siege Engineers scales the specified bonus classes, not physical attack or stone-defense bonuses', () => {
  const g = field(), p = g.state.players[1], wall = g.addBuilding('wall', 2, 55.5, 40.5);
  const cases: [UnitKind, number, number][] = [['ram', 134, 164], ['bombardCannon', 256, 296], ['demolitionRaft', 231, 303], ['cannonGalleon', 226, 226]];
  for (const [kind, before, after] of cases) {
    const attacker = g.addUnit(kind, 1, 40, 40); p.techs = [];
    assert.equal(attackDamage(attacker, wall, g.state), before, kind);
    g.completeResearch(1, 'siegeEngineers'); assert.equal(attackDamage(attacker, wall, g.state), after, `${kind} upgraded`);
  }
  const scorpion = g.addUnit('scorpion', 1, 40, 40);
  assert.equal(combatStats(scorpion, p).attacks[11], 3, 'multiplication retains integer attack amounts');
  assert.equal(combatStats(scorpion, p).attacks[3], 11);
});

test('class-specific research, unit upgrades and packed states survive a save and reload', () => {
  const g = field(), mounted = g.addUnit('mountedCrossbowman', 1, 40, 40), cat = g.addUnit('cataphract', 1, 40, 42), spear = g.addUnit('spearman', 2, 50, 40);
  g.completeResearch(1, 'cranequins'); g.completeResearch(1, 'heavyMountedCrossbowman'); g.completeResearch(1, 'logistica'); g.completeResearch(1, 'eliteCataphract');
  assert.equal(attackDamage(mounted, spear, g.state), 11); assert.equal(attackDamage(cat, spear, g.state), 30);
  const cannon = g.addUnit('handCannoneer', 2, 50, 44), treb = g.addUnit('trebuchet', 1, 40, 44);
  assert.equal(attackDamage(cannon, treb, g.state), 9); treb.packed = false;
  assert.equal(attackDamage(cannon, treb, g.state), 2);
  const loaded = Game.deserialize(g.serialize());
  assert.equal(attackDamage(loaded.get(mounted.id) as Unit, loaded.get(spear.id) as Unit, loaded.state), 11);
  assert.equal(attackDamage(loaded.get(cat.id) as Unit, loaded.get(spear.id) as Unit, loaded.state), 30);
  assert.equal(attackDamage(loaded.get(cannon.id) as Unit, loaded.get(treb.id) as Unit, loaded.state), 2);
});

test('actual wall attacks use stone-defense bonuses before and after research and reload', () => {
  const g = field(), villager = g.addUnit('villager', 1, 39.5, 40.5), wall = g.addBuilding('wall', 2, 40.5, 40.5);
  g.rebuildGrid(); g.setOrder(villager, { type: 'attack', target: wall.id }); g.tick(.1);
  assert.equal(wall.hp, wall.maxHp - 6);
  g.completeResearch(1, 'sappers'); villager.cooldown = 0; g.tick(.1);
  assert.equal(wall.hp, wall.maxHp - 29);
  const loaded = Game.deserialize(g.serialize()); (loaded.get(villager.id) as Unit).cooldown = 0; loaded.tick(.1);
  assert.equal((loaded.get(wall.id) as Building).hp, wall.maxHp - 52);
});
