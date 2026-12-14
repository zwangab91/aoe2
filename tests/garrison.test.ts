import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game } from '../src/game/engine';
import { GARRISON_PROFILES } from '../src/game/garrison-data';
import { buildingVolley, canGarrisonKind, garrisonHealRate, garrisonProfile } from '../src/game/rules';
import type { Building, BuildingKind, Unit, UnitKind } from '../src/game/types';

const ref = JSON.parse(readFileSync(new URL('./fixtures/de-garrison-reference.json', import.meta.url), 'utf8'));
const step = (g: Game, seconds: number) => { for (let i = 0; i < Math.round(seconds * 10); i++) g.tick(.1); };
function field() {
  const g = new Game(803); g.state.ai.nextThink = g.state.ai.nextRaid = 1e9;
  g.state.units = []; g.state.nodes = []; g.state.terrain.fill(0); g.state.fog.fill(2); g.rebuildGrid(); return g;
}
function fill(g: Game, b: Building, kind: UnitKind, count: number) {
  const units: Unit[] = [];
  for (let i = 0; i < count; i++) {
    const u = g.addUnit(kind, b.owner, b.x, b.y); u.garrisonedIn = b.id; u.stance = 'noAttack'; b.garrison.push(u.id); units.push(u);
  }
  return units;
}

test('garrison metadata keeps current reload/minimum-range data separate from older counts/healing evidence', () => {
  assert.equal(ref.primarySource.gameUpdate, 188329); assert.equal(ref.olderSource.gameUpdate, 147949);
  assert.equal(ref.mechanicsSource.documentDate, '2018-06-29');
  for (const [kind, profile] of Object.entries(GARRISON_PROFILES)) {
    const raw = ref.buildings[kind]; assert.equal(profile.reload, raw.ReloadTime); assert.equal(profile.minRange, raw.MinRange);
    assert.deepEqual([profile.base, profile.max], ref.counts[kind]); assert.equal(profile.heal, Number(raw.GarrisonHealRate));
  }
  assert.match(ref.primaryHelp.townCenter, /Ranged Soldiers and Villagers/); assert.match(ref.herbalMedicineHelp, /500%/);
});

test('Town Centers need contributing occupants; melee weapons and monks add no arrows', () => {
  const g = field(), tc = g.addBuilding('townCenter', 1, 40, 40), target = g.addUnit('villager', 2, 45, 40);
  target.stance = 'noAttack'; target.hp = target.maxHp = 1000;
  for (const kind of ['militia', 'spearman', 'monk', 'throwingAxeman'] as const) fill(g, tc, kind, 1);
  assert.equal(buildingVolley(tc, g.state), 0); step(g, 2); assert.equal(g.state.projectiles.length, 0); assert.equal(target.hp, 1000);
  const villager = fill(g, tc, 'villager', 1)[0]; assert.equal(buildingVolley(tc, g.state), 1);
  step(g, 1); assert.equal(target.hp, 995);
  villager.hp = 0; assert.equal(buildingVolley(tc, g.state), 0, 'dead occupants do not add arrows before cleanup');
  const castle = g.addBuilding('castle', 1, 30, 30); fill(g, castle, 'knight', 10); fill(g, castle, 'throwingAxeman', 5);
  assert.equal(buildingVolley(castle, g.state), 5);
});

test('DPS contributions sum before flooring, react to research, and respect documented caps', () => {
  const g = field(), tc = g.addBuilding('townCenter', 1, 40, 40);
  fill(g, tc, 'villager', 3); assert.equal(buildingVolley(tc, g.state), 3);
  g.completeResearch(1, 'fletching'); assert.equal(buildingVolley(tc, g.state), 2, 'fixed villager DPS divided by upgraded building DPS');
  g.ungarrison(tc.id); fill(g, tc, 'handCannoneer', 15); assert.equal(buildingVolley(tc, g.state), 10);
  const second = field(), town = second.addBuilding('townCenter', 1, 40, 40);
  fill(second, town, 'archer', 6); assert.equal(buildingVolley(town, second.state), 4);
  second.completeResearch(1, 'thumbRing'); assert.equal(buildingVolley(town, second.state), 5);
  const tower = second.addBuilding('tower', 1, 30, 30); fill(second, tower, 'villager', 5); assert.equal(buildingVolley(tower, second.state), 5);
  second.completeResearch(1, 'guardTower'); assert.equal(buildingVolley(tower, second.state), 4);
  second.completeResearch(1, 'keep'); assert.equal(buildingVolley(tower, second.state), 4);
  second.completeResearch(1, 'yeomen'); assert.equal(buildingVolley(tower, second.state), 3);
  const castle = second.addBuilding('castle', 1, 20, 20); fill(second, castle, 'handCannoneer', 20); assert.equal(buildingVolley(castle, second.state), 20);
});

test('Bombard Towers exclude ordinary garrison firepower and do not gain a cannonball from five hand cannons', () => {
  for (const kind of ['villager', 'archer', 'handCannoneer'] as const) {
    const g = field(), tower = g.addBuilding('bombardTower', 1, 40, 40); fill(g, tower, kind, 5);
    assert.equal(buildingVolley(tower, g.state), 1, kind);
  }
});

test('garrison admission and contributions share the same mounted/mechanical/monastery restrictions', () => {
  assert.equal(canGarrisonKind('cavalryArcher', 'castle'), true); assert.equal(canGarrisonKind('cavalryArcher', 'tower'), false);
  assert.equal(canGarrisonKind('scorpion', 'castle'), false); assert.equal(canGarrisonKind('tradeCart', 'townCenter'), false);
  assert.equal(canGarrisonKind('monk', 'monastery'), true); assert.equal(canGarrisonKind('villager', 'monastery'), false);
  const g = field(), tc = g.addBuilding('townCenter', 1, 40, 40), cavalry = g.addUnit('cavalryArcher', 1, 42.5, 40);
  g.setOrder(cavalry, { type: 'garrison', target: tc.id }); step(g, .2); assert.equal(cavalry.garrisonedIn, null);
  const villager = g.addUnit('villager', 1, 42.5, 40); g.setOrder(villager, { type: 'garrison', target: tc.id }); step(g, .2);
  assert.equal(villager.garrisonedIn, tc.id); assert.equal(buildingVolley(tc, g.state), 1);
  g.ungarrison(tc.id); assert.equal(buildingVolley(tc, g.state), 0);
});

test('Castles release five separately saved arrows, damage on arrival, and reload on the two-second interval', () => {
  const g = field(), castle = g.addBuilding('castle', 1, 40, 40), target = g.addUnit('villager', 2, 46, 40);
  target.stance = 'noAttack'; target.hp = target.maxHp = 1000; castle.attackTarget = target.id;
  step(g, .1); assert.equal(g.state.projectiles.length, 5); assert.equal(target.hp, 1000);
  assert.equal(new Set(g.state.projectiles.map(p => p.id)).size, 5); assert.ok(g.state.projectiles.every(p => p.volley === 1 && p.target === target.id));
  assert.ok(new Set(g.state.projectiles.map(p => `${p.x},${p.y}`)).size > 1, 'projectiles use distinct launch points');
  const loaded = Game.deserialize(g.serialize()); assert.deepEqual(loaded.state.projectiles, g.state.projectiles);
  step(g, 1); step(loaded, 1); assert.equal(target.hp, 945); assert.equal((loaded.get(target.id) as Unit).hp, 945);
  step(g, 1); assert.equal(g.state.projectiles.length, 5); assert.equal(g.state.time.toFixed(1), '2.1');
});

test('incoming defensive shots preserve their damage after ungarrisoning or destruction and retain legacy aggregate volleys', () => {
  const g = field(), tc = g.addBuilding('townCenter', 1, 40, 40), target = g.addUnit('villager', 2, 46, 40);
  target.stance = 'noAttack'; target.hp = target.maxHp = 1000; fill(g, tc, 'villager', 3);
  step(g, .1); assert.equal(g.state.projectiles.length, 3); g.ungarrison(tc.id); tc.hp = 0; step(g, 1); assert.equal(target.hp, 985);
  const second = field(), castle = second.addBuilding('castle', 1, 40, 40), enemy = second.addUnit('villager', 2, 46, 40);
  enemy.stance = 'noAttack'; enemy.hp = enemy.maxHp = 1000; step(second, .1);
  const raw = JSON.parse(second.serialize()); raw.projectiles = raw.projectiles.slice(0, 1); raw.projectiles[0].volley = 3;
  const legacy = Game.deserialize(JSON.stringify(raw)); step(legacy, 1); assert.equal((legacy.get(enemy.id) as Unit).hp, 967);
});

test('building-specific garrison healing and Herbal Medicine work without exceeding maximum health', () => {
  for (const [kind, rate, unit] of [['townCenter', .1, 'villager'], ['tower', .1, 'villager'], ['castle', .2, 'knight'], ['monastery', 1.5, 'monk']] as const) {
    const g = field(), b = g.addBuilding(kind, 1, 40, 40), occupant = fill(g, b, unit, 1)[0]; occupant.hp = 1;
    assert.equal(garrisonHealRate(kind, g.state.players[1]), rate); step(g, 2); assert.ok(Math.abs(occupant.hp - (1 + rate * 2)) < 1e-7, kind);
    g.completeResearch(1, 'herbalMedicine'); const before = occupant.hp; step(g, 2); assert.ok(Math.abs(occupant.hp - (before + rate * 12)) < 1e-7, kind);
    occupant.hp = occupant.maxHp - .01; step(g, .1); assert.ok(occupant.hp <= occupant.maxHp);
  }
});

test('unfinished defenses do not shoot and Murder Holes removes only their minimum range', () => {
  for (const kind of ['tower', 'castle', 'bombardTower'] as BuildingKind[]) {
    const g = field(), b = g.addBuilding(kind, 1, 40, 40), target = g.addUnit('villager', 2, 40.5, 40);
    target.stance = 'noAttack'; target.hp = target.maxHp = 1000; b.progress = .5;
    assert.equal(buildingVolley(b, g.state), 0); b.progress = 1; step(g, .1); assert.equal(g.state.projectiles.length, 0);
    assert.equal(garrisonProfile(kind, g.state.players[1])!.minRange, 1);
    g.completeResearch(1, 'murderHoles'); step(g, .1); assert.equal(g.state.projectiles.length, kind === 'castle' ? 5 : 1);
  }
});
