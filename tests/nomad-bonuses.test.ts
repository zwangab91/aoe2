import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game } from '../src/game/engine';
import { BUILDINGS, UNITS } from '../src/game/data';
import { attackDamage, canCarryKind, canGarrisonKind, constructionRate, unitRequirement, unitStats } from '../src/game/rules';
import { HORSE_COMBAT } from '../src/game/nomad';
import { unitRadius } from '../src/game/projectiles';
import { updateScout } from '../src/game/scouting';
import { playerView } from '../src/network/view';
import type { Building, Civilization, Owner, Unit } from '../src/game/types';

const ref = JSON.parse(readFileSync(new URL('./fixtures/de-nomad-bonuses-reference.json', import.meta.url), 'utf8'));
const step = (g: Game, seconds: number) => { for (let i = 0; i < Math.round(seconds * 10); i++) g.tick(.1); };
function field(civilization: Civilization = 'huns', owner: Owner = 1) {
  const g = new Game(803, 'standard', { map: 'nomad', civilization, enemyCivilization: civilization });
  g.aiEnabled = false; g.state.ai.nextThink = g.state.ai.nextRaid = g.state.fogTimer = 1e9;
  g.state.nodes = []; g.state.terrain.fill(0); g.state.fog.fill(2); g.state.opponentView.fog.fill(2);
  g.units(owner).forEach((u, i) => { u.x = 42.5 + i; u.y = 46.5; }); g.rebuildGrid(); return g;
}
function place(g: Game, owner: Owner = 1) {
  const town = g.place('townCenter', 44, 44, [g.units(owner).find(u => u.kind === 'villager')!.id], owner);
  assert.notEqual(typeof town, 'string'); return town as Building;
}

test('the scouting Horse keeps its separate older DE profile, population behavior and non-trainable role', () => {
  const d = UNITS.horse, u = ref.olderHorse;
  assert.match(ref.currentHunsHelp, /first Town Center spawns a scouting Horse/); assert.equal(u.ID, 1869); assert.equal(u.Class, 61);
  assert.equal(d.hp, u.HitPoints); assert.equal(d.vision, u.LineOfSight); assert.equal(d.speed, Number(u.Speed)); assert.equal(unitRadius('horse'), Number(u.CollisionSize.x));
  assert.equal(d.attack, 0); assert.equal(d.population, 0); assert.ok(u.ResourceStorages.every((r: any) => r.Type !== 4));
  assert.deepEqual(HORSE_COMBAT.attacks, {}); assert.deepEqual(HORSE_COMBAT.armors, Object.fromEntries(u.Type50.Armours.map((a: any) => [a.Class, a.Amount])));
  const g = field(), p = g.state.players[1]; assert.equal(unitRequirement('horse', p), 'This unit cannot be trained.');
  p.age = 4; p.techs.push('bloodlines', 'husbandry', 'plateBardingArmor', 'blastFurnace');
  assert.equal(unitStats('horse', p).hp, 50); assert.equal(unitStats('horse', p).speed, 1.05); assert.equal(unitStats('horse', p).armor, 0); assert.equal(unitStats('horse', p).attack, 0);
  assert.equal(canGarrisonKind('horse', 'townCenter'), false); assert.equal(canGarrisonKind('horse', 'castle'), false); assert.equal(canCarryKind('horse', 'siegeTower'), false); assert.equal(canCarryKind('horse', 'transportShip'), true);
});

test('both Hunnic seats earn one free Horse on completion, preserving partial construction, damage and the one-time reward after rebuilding', () => {
  for (const owner of [1, 2] as const) {
    let g = field('huns', owner); const town = place(g, owner); step(g, 25); assert.equal(g.units(owner).length, 3); assert.equal(g.state.players[owner].nomadOpening!.settled, false);
    const progress = town.progress; g = Game.deserialize(g.serialize()); g.aiEnabled = false; assert.equal((g.get(town.id) as Building).progress, progress);
    step(g, 140); const horse = g.units(owner).find(u => u.kind === 'horse')!; assert.ok(horse); assert.equal(g.population(owner), 3); assert.equal(g.state.players[owner].nomadOpening!.settled, true);
    assert.deepEqual(g.state.players[owner].resources, { food: 200, wood: 100, gold: 100, stone: 200 }); horse.hp = 37;
    g.deleteEntity(town.id, owner); step(g, .1); g.state.players[owner].resources.wood += 275; const next = place(g, owner); step(g, 170);
    assert.equal(next.progress, 1); assert.equal(g.units(owner).filter(u => u.kind === 'horse').length, 1);
    g = Game.deserialize(g.serialize()); g.aiEnabled = false; step(g, 1); assert.equal((g.get(horse.id) as Unit).hp, 37); assert.equal(g.units(owner).filter(u => u.kind === 'horse').length, 1);
  }
});

test('cancelling a first foundation keeps the Horse reward available, but deleting the earned Horse never renews it', () => {
  const g = field(), first = place(g); step(g, 10); g.deleteEntity(first.id); step(g, .1);
  assert.equal(g.state.players[1].nomadOpening!.settled, false); assert.equal(g.units(1).length, 3);
  const replacement = place(g); step(g, 170); const horse = g.units(1).find(u => u.kind === 'horse')!; assert.ok(horse);
  g.deleteEntity(horse.id); g.deleteEntity(replacement.id); step(g, .1); g.state.players[1].resources.wood += 275; g.state.players[1].resources.stone += 100; place(g); step(g, 170);
  assert.equal(g.units(1).filter(u => u.kind === 'horse').length, 0); assert.equal(g.state.players[1].nomadOpening!.settled, true);
});

test('a blocked Horse exit remains pending across a save and is emitted exactly once when space opens', () => {
  let g = field(); const town = place(g); town.progress = .9999;
  const blockers: number[] = [];
  for (let y = 41; y <= 46; y++) for (let x = 41; x <= 46; x++) {
    if (x >= 42 && x < 46 && y >= 42 && y < 46 || g.state.units.some(u => Math.hypot(u.x - x - .5, u.y - y - .5) < .4)) continue;
    blockers.push(g.addUnit('king', 1, x + .5, y + .5).id);
  }
  step(g, .1); assert.equal(town.progress, 1); assert.equal(g.units(1).filter(u => u.kind === 'horse').length, 0);
  assert.deepEqual(g.state.players[1].nomadOpening!.horsePending, { x: 44, y: 44 }); const resources = { ...g.state.players[1].resources };
  g = Game.deserialize(g.serialize()); g.aiEnabled = false; step(g, .5); assert.equal(g.units(1).filter(u => u.kind === 'horse').length, 0);
  g.deleteEntity(blockers[0]); step(g, 1); assert.equal(g.units(1).filter(u => u.kind === 'horse').length, 1); assert.equal(g.state.players[1].nomadOpening!.horsePending, null); assert.deepEqual(g.state.players[1].resources, resources);
  g = Game.deserialize(g.serialize()); g.aiEnabled = false; step(g, 1); assert.equal(g.units(1).filter(u => u.kind === 'horse').length, 1);
});

test('Spanish initial Nomad Town Centers use ordinary construction speed, with the bonus retained for houses and later towns', () => {
  assert.ok(ref.olderTechs[159].RequiredTechs.includes(307)); assert.ok(ref.olderEffects[168].EffectCommands.some((c: any) => c.A === 621 && Number(c.D) < 1));
  for (const owner of [1, 2] as const) {
    let g = field('spanish', owner); const p = g.state.players[owner], town = place(g, owner);
    assert.equal(constructionRate('townCenter', p), 1); assert.equal(constructionRate('house', p), 1.3);
    step(g, 20); assert.ok(Math.abs(town.progress - 20 / BUILDINGS.townCenter.buildTime) < 1e-8);
    g = Game.deserialize(g.serialize()); g.aiEnabled = false; assert.equal(constructionRate('townCenter', g.state.players[owner]), 1); step(g, 140);
    assert.equal(constructionRate('townCenter', g.state.players[owner]), 1.3); assert.equal(g.units(owner).some(u => u.kind === 'horse'), false);
    g.deleteEntity(town.id, owner); step(g, .1); g.state.players[owner].resources.wood += 275; const rebuilt = place(g, owner); step(g, 20);
    assert.ok(Math.abs(rebuilt.progress - 20 * 1.3 / BUILDINGS.townCenter.buildTime) < 1e-8);
  }
  assert.equal(constructionRate('townCenter', new Game(803, 'standard', { civilization: 'spanish' }).state.players[1]), 1.3);
});

test('legacy opening history is conservative, malformed bonuses are rejected, and enemy pending locations stay private', () => {
  const fresh = field(), raw = JSON.parse(fresh.serialize()); delete raw.players[1].nomadOpening; delete raw.players[2].nomadOpening;
  const old = Game.deserialize(JSON.stringify(raw)); old.aiEnabled = false; assert.deepEqual(old.state.players[1].nomadOpening, { settled: true, horsePending: null }); place(old); step(old, 170); assert.equal(old.units(1).some(u => u.kind === 'horse'), false);
  for (const bad of [null, [], { settled: 'yes', horsePending: null }, { settled: false, horsePending: { x: 44, y: 44 } }, { settled: true }, { settled: true, horsePending: { x: 96, y: 44 } }]) {
    const s = JSON.parse(fresh.serialize()); s.players[1].nomadOpening = bad; assert.throws(() => Game.deserialize(JSON.stringify(s)));
  }
  const nonHuns = JSON.parse(field('spanish').serialize()); nonHuns.players[1].nomadOpening = { settled: true, horsePending: { x: 44, y: 44 } }; assert.throws(() => Game.deserialize(JSON.stringify(nonHuns)));
  fresh.state.players[2].nomadOpening = { settled: true, horsePending: { x: 44, y: 44 } };
  assert.equal(playerView(fresh.state, 1).players[2].nomadOpening, undefined); assert.deepEqual(playerView(fresh.state, 2).players[1].nomadOpening, fresh.state.players[2].nomadOpening);
});

test('the Horse scouts and moves without attacking, remains vulnerable to cavalry counters, and the AI retreats from a visible pursuer', () => {
  const g = field(), horse = g.addUnit('horse', 2, 35.5, 35.5), enemy = g.addUnit('spearman', 1, 36.5, 35.5);
  assert.equal(attackDamage(enemy, horse, g.state), 18); const before = enemy.hp;
  g.setOrder(horse, { type: 'attack', target: enemy.id }); step(g, 4); assert.equal(enemy.hp, before);
  g.setOrder(horse, { type: 'idle' }); horse.lastHit = g.state.time; updateScout(g); assert.equal(g.state.ai.scout, horse.id); assert.equal(horse.order.type, 'move');
  const x = horse.x; step(g, 2); assert.ok(horse.x < x); assert.equal(g.population(2), 3);
  const live = new Game(803, 'standard', { map: 'nomad', enemyCivilization: 'huns' });
  for (let i = 0; i < 2500 && !live.units(2).some(u => u.kind === 'horse'); i++) live.tick(.1);
  const scout = live.units(2).find(u => u.kind === 'horse')!; assert.ok(scout); const initial = { x: scout.x, y: scout.y }, explored = live.state.opponentView.fog.filter(n => n > 0).length;
  step(live, 35); assert.equal(live.state.ai.scout, scout.id); assert.ok(Math.hypot(scout.x - initial.x, scout.y - initial.y) > 2); assert.ok(live.state.opponentView.fog.filter(n => n > 0).length > explored);
});
