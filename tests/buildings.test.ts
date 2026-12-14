import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game } from '../src/game/engine';
import { BUILDINGS } from '../src/game/data';
import { attackDamage, buildingLevel, buildingName, buildingStats } from '../src/game/rules';
import type { Building, BuildingKind, Civilization } from '../src/game/types';

const effects = JSON.parse(readFileSync(new URL('./fixtures/de-defense-effects.json', import.meta.url), 'utf8'));
const ref = JSON.parse(readFileSync(new URL('./fixtures/de-building-reference.json', import.meta.url), 'utf8'));
const step = (g: Game, seconds: number) => { for (let i = 0; i < seconds * 10; i++) g.tick(.1); };
function field(civilization: Civilization = 'britons') {
  const g = new Game(803, 'standard', { civilization });
  g.state.ai.nextThink = g.state.ai.nextRaid = 1e9;
  g.state.nodes = []; g.state.units = []; g.state.terrain.fill(0); g.state.fog.fill(2);
  g.state.players[1].resources = { food: 10000, wood: 10000, gold: 10000, stone: 10000 };
  g.rebuildGrid(); return g;
}

test('25 building definitions match pinned DE HP, costs, build times, armor and sight', () => {
  assert.equal(Object.keys(ref.buildings).length, 25);
  for (const [kind, r] of Object.entries(ref.buildings) as [BuildingKind, any][]) {
    const d = BUILDINGS[kind];
    for (const [key, source] of Object.entries({ hp: 'HP', meleeArmor: 'MeleeArmor', pierceArmor: 'PierceArmor', vision: 'LineOfSight' })) assert.equal((d as any)[key], r[source], `${kind}.${key}`);
    assert.equal(d.buildTime, kind === 'townCenter' ? effects.townCenterFoundation.TrainTime : r.TrainTime, `${kind}.buildTime`);
    assert.deepEqual(d.cost, Object.fromEntries(Object.entries(r.Cost).filter(([, v]) => v).map(([k, v]) => [k.toLowerCase(), v])), kind);
    // Newer Dock attack/garrison rules are tracked separately; capacity alone
    // does not establish which units may enter or when a building fires.
    if (kind !== 'dock') assert.equal(d.attack ?? 0, r.Attack, kind);
    if (d.attack) { assert.equal(d.range, r.Range, kind); assert.equal(d.cooldown ?? 2, r.ReloadTime, kind); }
  }
});

test('building age variants agree with the separately pinned DE 147949 extraction', () => {
  const g = field(), p = g.state.players[1];
  for (const [kind, ids] of Object.entries(ref.ageUnitIds) as [BuildingKind, number[]][]) for (let age = 1; age <= 4; age++) {
    p.age = age; const r = ref.ageUnits[ids[age - 1]], actual = buildingStats(kind, p);
    const multiplier = kind === 'siegeWorkshop' && age === 4 ? Number(ref.ageTechnologies[103].EffectCommands.find((c: any) => c.Type === 5 && c.A === 150 && c.C === 0).D) : 1;
    assert.equal(actual.hp, Math.round(r.HitPoints * multiplier), `${kind} age ${age}`);
    const imperialSiege = Number(kind === 'siegeWorkshop' && age === 4);
    assert.equal(actual.armor, r.Armours.find((a: any) => a.Class === 4).Amount + imperialSiege, `${kind} armor age ${age}`);
    assert.equal(actual.pierceArmor, r.Armours.find((a: any) => a.Class === 3).Amount + imperialSiege, `${kind} pierce armor age ${age}`);
  }
  for (let age = 1; age <= 4; age++) {
    p.age = age;
    for (const [kind, tech, threshold] of [['palisade', 72, 2], ['palisadeGate', 72, 2], ['wall', 71, 3], ['gate', 71, 3]] as [BuildingKind, number, number][]) {
      const raw = ref.buildings[kind], effect = ref.ageTechnologies[tech].EffectCommands.find((c: any) => c.A === raw.ID && c.C === 0);
      assert.equal(buildingStats(kind, p).hp, Math.round(raw.HP * (age >= threshold ? Number(effect.D) : 1)), `${kind} age ${age}`);
    }
    assert.equal(buildingStats('tower', p).hp, age < 3 ? 850 : 1020);
    assert.equal(buildingStats('outpost', p).vision, 6 + (age - 1) * 2);
  }
  assert.ok(ref.ageTechnologies[712].EffectCommands.some((c: any) => c.Type === 3 && c.A === 49 && c.B === 150));
});

test('age research upgrades existing, future and unfinished buildings while preserving damage', () => {
  const g = field(), p = g.state.players[1], house = g.addBuilding('house', 1, 30, 30), foundation = g.addBuilding('house', 1, 34, 30, false);
  house.hp -= 100; foundation.progress = .5; foundation.hp = 200;
  const attacker = g.addUnit('knight', 2, 50, 50); attacker.stance = 'noAttack';
  assert.equal(attackDamage(attacker, house, g.state), 12, 'negative Dark Age house armor increases melee damage');
  g.completeResearch(1, 'feudal');
  assert.equal(house.maxHp, 750); assert.equal(house.hp, 650); assert.equal(foundation.maxHp, 750); assert.equal(foundation.hp, 300);
  assert.equal(g.addBuilding('house', 1, 38, 30).maxHp, 750); assert.equal(attackDamage(attacker, house, g.state), 11);
  g.completeResearch(1, 'castleAge'); assert.equal(house.hp, 800); assert.equal(house.maxHp, 900); assert.equal(foundation.hp, 375);
  g.completeResearch(1, 'imperialAge'); assert.equal(house.hp, 800); assert.equal(buildingStats('house', p).armor, 3); assert.equal(attackDamage(attacker, house, g.state), 7);
  assert.equal(g.addBuilding('barracks', 1, 44, 30).maxHp, 2100);
});

test('Masonry and Architecture affect the source building classes; Hoardings adds a flat 1000 HP', () => {
  const g = field(), p = g.state.players[1]; g.completeResearch(1, 'imperialAge');
  const castle = g.addBuilding('castle', 1, 40, 40); castle.hp -= 150;
  for (const tech of ['masonry', 'architecture'] as const) g.completeResearch(1, tech);
  for (const kind of Object.keys(BUILDINGS) as BuildingKind[]) {
    const cls = ref.ageUnits[ref.buildings[kind].ID].Class, receives = [3, 52].includes(cls);
    const plain = buildingStats(kind, { ...p, techs: [] }), upgraded = buildingStats(kind, p);
    assert.equal(upgraded.hp, Math.round(plain.hp * (receives ? 1.21 : 1)), kind);
    assert.equal(upgraded.armor, plain.armor + (receives ? 2 : 0), kind);
  }
  const before = castle.maxHp; g.completeResearch(1, 'hoardings');
  assert.match(ref.technologyHelp[379], /1,000 HP/); assert.equal(castle.maxHp, before + 1000); assert.equal(castle.hp, castle.maxHp - 150);
  assert.equal(g.addBuilding('castle', 1, 48, 40).maxHp, 6808);
  const b = field('byzantines'); b.completeResearch(1, 'imperialAge'); b.completeResearch(1, 'hoardings');
  assert.equal(buildingStats('castle', b.state.players[1]).hp, 7720); assert.equal(buildingStats('house', b.state.players[1]).hp, 1260);
  assert.equal(buildingStats('farm', b.state.players[1]).hp, 672);
});

test('Fortified Wall upgrades gates without repairing damage, changing lock state or losing them in saves', () => {
  const g = field(), p = g.state.players[1]; g.completeResearch(1, 'castleAge');
  const gate = g.addBuilding('gate', 1, 40, 40); gate.hp -= 230; gate.gateLocked = true;
  g.completeResearch(1, 'fortifiedWall');
  assert.ok(ref.ageTechnologies[194].EffectCommands.some((c: any) => c.Type === 3 && c.A === 487 && c.B === 488));
  assert.equal(gate.maxHp, ref.ageUnits[488].HitPoints); assert.equal(gate.hp, 3770);
  assert.equal(buildingName('gate', p), 'Fortified Gate'); assert.equal(buildingLevel('gate', p), 1);
  assert.equal(g.addBuilding('gate', 1, 44, 40).maxHp, 4000);
  const loaded = Game.deserialize(g.serialize()), restored = loaded.get(gate.id) as Building;
  assert.equal(restored.hp, 3770); assert.equal(restored.gateLocked, true); assert.equal(restored.maxHp, 4000);
});

test('one villager builds a Town Center foundation in 150 work seconds and cancellations use the paid price', () => {
  const g = field(); g.completeResearch(1, 'castleAge'); const p = g.state.players[1], worker = g.addUnit('villager', 1, 37.5, 40);
  const before = { ...p.resources }, b = g.place('townCenter', 40, 40, [worker.id]); if (typeof b === 'string') assert.fail(b);
  assert.deepEqual(b.paidCost, { wood: 137, stone: 100 }); step(g, 75); assert.ok(Math.abs(b.progress - .5) < .002);
  step(g, 74); assert.ok(b.progress < 1); step(g, 1.1); assert.equal(b.progress, 1); assert.equal(b.hp, b.maxHp);
  assert.equal(p.resources.wood, before.wood - 137); assert.equal(p.resources.stone, before.stone - 100);
  const tower = g.place('tower', 44.5, 40.5, [worker.id]); if (typeof tower === 'string') assert.fail(tower);
  assert.deepEqual(tower.paidCost, { wood: 35, stone: 125 }); tower.progress = .25;
  const wood = p.resources.wood; g.deleteEntity(tower.id); g.deleteEntity(tower.id); assert.equal(p.resources.wood, wood + 35 * .75);
});

test('schema 2–7 building migration preserves damage, foundation payments, queues and dead buildings exactly once', () => {
  const g = field(); g.completeResearch(1, 'castleAge');
  const house = g.addBuilding('house', 1, 30, 30), tower = g.addBuilding('tower', 1, 34.5, 30.5, false), dead = g.addBuilding('house', 1, 38, 30);
  const tc = g.buildings(1).find(b => b.kind === 'townCenter')!; g.train(tc.id, 'villager'); tc.queue[0].elapsed = 7;
  for (const version of [2, 3, 4, 5, 6, 7]) {
    const raw = JSON.parse(g.serialize()); raw.version = version;
    Object.assign(raw.buildings.find((b: Building) => b.id === house.id), { hp: 450, maxHp: 550 });
    Object.assign(raw.buildings.find((b: Building) => b.id === tower.id), { hp: 205, maxHp: 1020, progress: .25 });
    raw.buildings.find((b: Building) => b.id === dead.id).hp = 0;
    const loaded = Game.deserialize(JSON.stringify(raw)), lp = loaded.state.players[1], h = loaded.get(house.id) as Building, t = loaded.get(tower.id) as Building;
    assert.equal(loaded.state.version, 12); assert.equal(h.hp, 800); assert.equal(h.maxHp, 900); assert.equal(t.hp, 205);
    assert.deepEqual(t.paidCost, { wood: 50, stone: 125 }); assert.equal(loaded.get(dead.id)?.hp, 0);
    assert.deepEqual((loaded.get(tc.id) as Building).queue, tc.queue);
    const again = Game.deserialize(loaded.serialize()); assert.deepEqual(again.get(house.id), h); assert.deepEqual(again.get(tower.id), t);
    const wood = lp.resources.wood; loaded.deleteEntity(t.id); assert.equal(lp.resources.wood, wood + 37.5);
  }
  const raw = JSON.parse(g.serialize()); raw.version = 7;
  Object.assign(raw.buildings.find((b: Building) => b.id === tower.id), { progress: .5, paidCost: { wood: 17, stone: 100 } });
  assert.deepEqual((Game.deserialize(JSON.stringify(raw)).get(tower.id) as Building).paidCost, { wood: 17, stone: 100 });
  const feudal = field(); feudal.completeResearch(1, 'feudal'); const damaged = feudal.addBuilding('tower', 1, 40.5, 40.5);
  const older = JSON.parse(feudal.serialize()); older.version = 7; Object.assign(older.buildings.find((b: Building) => b.id === damaged.id), { hp: 20, maxHp: 1020 });
  const kept = Game.deserialize(JSON.stringify(older)).get(damaged.id) as Building;
  assert.equal(kept.maxHp, 850); assert.equal(kept.hp, 1, 'lowering the maximum does not kill a living legacy building');
});
