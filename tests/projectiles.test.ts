import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game } from '../src/game/engine';
import { BUILDING_WEAPONS, UNIT_RADII, UNIT_WEAPONS } from '../src/game/ranged-data';
import { interceptPoint, projectilePosition, segmentHitsBox, segmentHitsCircle } from '../src/game/projectiles';
import { unitStats } from '../src/game/rules';
import type { Unit, UnitKind } from '../src/game/types';

const ref = JSON.parse(readFileSync(new URL('./fixtures/de-projectile-reference.json', import.meta.url), 'utf8'));
const step = (g: Game, seconds: number) => { for (let i = 0; i < Math.round(seconds * 10); i++) g.tick(.1); };
function field() {
  const g = new Game(803); g.state.ai.nextThink = g.state.ai.nextRaid = 1e9;
  g.state.units = []; g.state.nodes = []; g.state.terrain.fill(0); g.state.fog.fill(2); g.rebuildGrid(); return g;
}
function duel(kind: UnitKind = 'archer', accurate = true) {
  const g = field(), archer = g.addUnit(kind, 1, 39.5, 40.5), target = g.addUnit('villager', 2, 43.5, 40.5);
  target.stance = 'noAttack'; target.hp = target.maxHp = 1000;
  if (accurate) g.completeResearch(1, 'thumbRing');
  g.setOrder(archer, { type: 'attack', target: target.id }); return { g, archer, target };
}
function stop(g: Game, archer: Unit) { archer.stance = 'noAttack'; g.setOrder(archer, { type: 'idle' }); }

test('ranged accuracy/delays match DE 188329 while flight metadata retains its explicitly older source', () => {
  assert.equal(Object.keys(UNIT_WEAPONS).length, 33); assert.equal(Object.keys(UNIT_RADII).length, 85); const player = field().state.players[1];
  for (const [kind, raw] of Object.entries(ref.rangedUnits) as [UnitKind, any][]) {
    const weapon = UNIT_WEAPONS[kind]!;
    assert.equal(weapon.accuracy, raw.AccuracyPercent, kind); assert.equal(weapon.delay, raw.AttackDelaySeconds, kind);
    assert.equal(unitStats(kind, player).minRange, raw.MinRange, kind);
    if (ref.provisionalWeapons?.[kind]) {
      assert.deepEqual(weapon, { accuracy: raw.AccuracyPercent, delay: raw.AttackDelaySeconds, minRange: raw.MinRange, ...ref.provisionalWeapons[kind] });
      continue; // Separately documented newer extraction and chosen geometry.
    }
    const launcher = ref.launchers[ref.provisionalFlight[kind] ?? kind], projectile = ref.projectiles[launcher.ProjectileUnitID];
    assert.equal(weapon.speed, Number(projectile.Speed), kind); assert.equal(weapon.dispersion, Number(launcher.AccuracyDispersion), kind);
    assert.equal(weapon.ballistics, ref.ballistics.EffectCommands.some((c: any) => c.Type === 0 && c.A === projectile.ID && c.C === 19 && c.D === 1), kind);
    assert.equal(weapon.piercing, Object.hasOwn(ref.piercingUnits, kind), kind);
    if (weapon.piercing) assert.match(ref.piercingUnits[kind].help, /pass through attack/);
    if (ref.blastUnits[kind]) {
      assert.equal(unitStats(kind, player).splash, ref.blastUnits[kind].BlastWidth, kind);
      assert.equal(weapon.blastScale, Number(ref.blastUnits[kind].BlastDamage), kind);
    }
  }
  assert.equal(BUILDING_WEAPONS.townCenter!.speed, Number(ref.projectiles[ref.launchers.townCenter.SecondaryProjectileUnit].Speed));
  for (const [kind, record] of Object.entries(ref.unitRadii) as [keyof typeof UNIT_RADII, any][]) assert.equal(UNIT_RADII[kind], record.radius);
  assert.equal(ref.flightSource.gameUpdate, 147949); assert.equal(ref.primarySource.gameUpdate, 188329);
});

test('Thumb Ring improves the intended accuracy classes and reload rates without changing gunpowder or ships', () => {
  const g = field(), p = g.state.players[1];
  assert.equal(unitStats('archer', p).accuracy, 80); assert.equal(unitStats('cavalryArcher', p).accuracy, 50);
  g.completeResearch(1, 'thumbRing');
  for (const kind of ['archer', 'cavalryArcher', 'skirmisher', 'longbowman', 'mountedCrossbowman'] as UnitKind[]) assert.equal(unitStats(kind, p).accuracy, 100, kind);
  assert.equal(unitStats('archer', p).cooldown, 1.7); assert.equal(unitStats('cavalryArcher', p).cooldown, 1.8); assert.equal(unitStats('skirmisher', p).cooldown, 3);
  assert.equal(unitStats('handCannoneer', p).accuracy, 75); assert.equal(unitStats('handCannoneer', p).cooldown, 3.45); assert.equal(unitStats('galley', p).cooldown, 3);
  for (const cls of [0, 36]) assert.ok(ref.thumbRing.EffectCommands.some((c: any) => c.Type === 0 && c.B === cls && c.C === 11 && c.D === 100));
});

test('arrows prepare, fly at their recorded speed, and damage only when they arrive', () => {
  const { g, archer, target } = duel(); step(g, .3);
  assert.equal(g.state.projectiles.length, 0); assert.equal(target.hp, 1000); assert.ok(archer.attackWindup);
  step(g, .1); assert.equal(g.state.projectiles.length, 1); assert.equal(target.hp, 1000);
  const arrow = g.state.projectiles[0]; assert.equal(arrow.duration, 4 / 7); assert.deepEqual(projectilePosition(arrow), { x: 39.5, y: 40.5 });
  stop(g, archer); step(g, .5); assert.equal(target.hp, 1000); assert.ok(projectilePosition(arrow).x > 42);
  step(g, .1); assert.equal(target.hp, 996); assert.equal(g.state.projectiles.length, 0);
});

test('firing delays are part of reload cycles, and moving before release cancels the shot', () => {
  const { g, archer, target } = duel(); step(g, .2); stop(g, archer); step(g, 1);
  assert.equal(g.state.projectiles.length, 0); assert.equal(target.hp, 1000);
  g.setOrder(archer, { type: 'attack', target: target.id });
  const releases: number[] = []; let last = g.state.nextId;
  for (let i = 0; i < 44; i++) { g.tick(.1); if (g.state.nextId !== last) { releases.push(g.state.time); last = g.state.nextId; } }
  assert.equal(releases.length, 3);
  for (let i = 1; i < releases.length; i++) assert.ok(Math.abs(releases[i] - releases[i - 1] - 1.7) < 1e-8);
});

test('Ballistics leads a steady moving target but the released arrow cannot follow a later turn', () => {
  function shoot(ballistics: boolean, reverse = false) {
    const { g, archer, target } = duel(); target.x = 42.5;
    if (ballistics) g.completeResearch(1, 'ballistics');
    g.setOrder(target, { type: 'move', x: 42.5, y: 55.5 }); step(g, .4);
    assert.equal(g.state.projectiles.length, 1); const aim = { x: g.state.projectiles[0].tx, y: g.state.projectiles[0].ty };
    stop(g, archer); if (reverse) g.setOrder(target, { type: 'move', x: 42.5, y: 30.5 });
    step(g, .6); return { hp: target.hp, aim };
  }
  const ordinary = shoot(false), lead = shoot(true), turned = shoot(true, true);
  assert.equal(ordinary.hp, 1000); assert.equal(lead.hp, 996); assert.equal(turned.hp, 1000);
  assert.ok(lead.aim.y > ordinary.aim.y); assert.deepEqual(turned.aim, lead.aim);
  const intercept = interceptPoint({ x: 0, y: 0 }, { x: 7, y: 0 }, { x: 0, y: 1 }, 7);
  assert.ok(Math.abs(Math.hypot(intercept.x, intercept.y) / 7 - intercept.y) < 1e-10);
});

test('released arrows retain their owner and attack strength after their archer dies or upgrades', () => {
  const { g, archer, target } = duel(); target.hp = 4; step(g, .4);
  const kills = g.state.players[1].kills; g.completeResearch(1, 'fletching'); archer.hp = 0;
  step(g, .6); assert.equal(g.get(archer.id), undefined); assert.equal(g.get(target.id), undefined);
  assert.equal(g.state.players[1].kills, kills + 1);
  const second = duel(); step(second.g, .4); second.g.completeResearch(1, 'fletching'); stop(second.g, second.archer); step(second.g, .6);
  assert.equal(second.target.hp, 996, 'research after launch does not rewrite the incoming attack');
});

test('stationary low-accuracy shots scatter, and save/load reproduces windups, flights and future randomness', () => {
  const { g, archer, target } = duel('cavalryArcher', false); target.x = 42.5;
  step(g, .3); const windup = Game.deserialize(g.serialize());
  step(g, .7); step(windup, .7); assert.deepEqual(windup.state.projectiles, g.state.projectiles);
  assert.deepEqual((windup.get(archer.id) as Unit).attackWindup, archer.attackWindup);
  const flying = Game.deserialize(g.serialize());
  const aims: string[] = []; let previousId = 0;
  for (let i = 0; i < 200; i++) {
    g.tick(.1); flying.tick(.1);
    const shot = g.state.projectiles.at(-1); if (shot && shot.id !== previousId) { aims.push(`${shot.tx},${shot.ty}`); previousId = shot.id; }
  }
  assert.ok(aims.includes(`${target.x},${target.y}`)); assert.ok(aims.some(a => a !== `${target.x},${target.y}`));
  assert.deepEqual(flying.state.units, g.state.units); assert.deepEqual(flying.state.projectiles, g.state.projectiles); assert.equal(flying.state.randomState, g.state.randomState);
});

test('siege ground damage and tree cutting wait for the projectile impact', () => {
  const g = field(), onager = g.addUnit('siegeOnager', 1, 39.5, 40.5), friend = g.addUnit('militia', 1, 44.5, 40.5);
  friend.stance = 'noAttack'; friend.hp = friend.maxHp = 1000;
  const tree = { entity: 'resource' as const, id: g.state.nextId++, kind: 'tree' as const, resource: 'wood' as const, amount: 100, x: 44.5, y: 41, variant: 0 };
  g.state.nodes.push(tree); g.rebuildGrid(); g.setOrder(onager, { type: 'attackGround', x: 44.5, y: 40.5 });
  g.tick(.1); assert.equal(g.state.projectiles.length, 1); assert.equal(friend.hp, 1000); assert.equal(tree.amount, 100);
  stop(g, onager); step(g, 1); assert.equal(friend.hp, 1000); assert.equal(tree.amount, 100);
  step(g, .5); assert.equal(friend.hp, 925); assert.equal(tree.amount, 0);
});

test('incoming arrows cannot damage a target that garrisons before impact', () => {
  const { g, archer, target } = duel(); step(g, .4); stop(g, archer);
  const house = g.addBuilding('townCenter', 2, 43.5, 40.5); target.garrisonedIn = house.id; house.garrison.push(target.id);
  step(g, .6); assert.equal(target.hp, 1000);
});

test('current schema validates projectile snapshots and firing state while older saves migrate without phantom shots', () => {
  const { g } = duel(); step(g, .4); const raw = JSON.parse(g.serialize());
  for (const change of [
    (s: any) => { s.randomState = -1; }, (s: any) => { s.randomState = 1.5; },
    (s: any) => { s.projectiles[0].id = s.units[0].id; }, (s: any) => { s.projectiles[0].sourceId = s.nextId; },
    (s: any) => { s.projectiles[0].duration = 0; }, (s: any) => { s.projectiles[0].elapsed = 99; },
    (s: any) => { s.projectiles[0].attacks = { bad: 4 }; }, (s: any) => { s.projectiles[0].attacks = []; },
    (s: any) => { s.projectiles[0].tx = 10000; }, (s: any) => { s.projectiles[0].volley = 1000; },
    (s: any) => { s.projectiles[0].visual = 'invalid'; }, (s: any) => { s.units[0].attackWindup = { target: null, point: { x: 1, y: 1 }, elapsed: -1 }; },
    (s: any) => { delete s.projectiles[0].hitIds; }, (s: any) => { s.projectiles[0].hitIds = {}; },
    (s: any) => { s.projectiles[0].hitIds = [s.projectiles[0].sourceId]; }, (s: any) => { s.projectiles[0].hitIds = [s.projectiles[0].id]; },
    (s: any) => { s.projectiles[0].hitIds = [s.units[1].id, s.units[1].id]; }, (s: any) => { s.projectiles[0].hitIds = [s.nextId]; },
    (s: any) => { s.projectiles[0].hitIds = [-1]; }, (s: any) => { s.projectiles[0].hitIds = [1.5]; },
  ]) { const broken = structuredClone(raw); change(broken); assert.throws(() => Game.deserialize(JSON.stringify(broken)), /incompatible/); }
  const old = structuredClone(raw); old.version = 8; delete old.randomState; delete old.projectiles; old.units.forEach((u: any) => delete u.attackWindup);
  const migrated = Game.deserialize(JSON.stringify(old)); assert.equal(migrated.state.version, 12); assert.deepEqual(migrated.state.projectiles, []);
  assert.ok(migrated.state.units.every(u => u.attackWindup === null)); assert.equal(migrated.state.randomState, (g.state.seed ^ 0x9e3779b9) >>> 0);
});

test('swept bolt geometry includes crossed small hitboxes and rounded building edges', () => {
  assert.equal(segmentHitsCircle({ x: 0, y: 0 }, { x: .6, y: 0 }, { x: .3, y: 0 }, .1), true);
  assert.equal(segmentHitsCircle({ x: 0, y: 0 }, { x: .6, y: 0 }, { x: .3, y: .11 }, .1), false);
  assert.equal(segmentHitsCircle({ x: .3, y: 0 }, { x: .3, y: 0 }, { x: .3, y: 0 }, .1), true);
  const center = { x: 0, y: 0 };
  assert.equal(segmentHitsBox({ x: -3, y: 0 }, { x: 3, y: 0 }, center, 1, .1), true);
  assert.equal(segmentHitsBox({ x: -3, y: 1.11 }, { x: 3, y: 1.11 }, center, 1, .1), false);
  assert.equal(segmentHitsBox({ x: 1.08, y: 1.08 }, { x: 1.09, y: 1.08 }, center, 1, .1), false, 'expanded square corners are outside the round projectile');
  assert.equal(segmentHitsBox({ x: 1.06, y: 1.06 }, { x: 1.07, y: 1.06 }, center, 1, .1), true);
});

function boltField(kind: UnitKind = 'scorpion') {
  const g = field(), source = g.addUnit(kind, 1, 39.5, 40.5);
  const person = (x: number, y = 40.5, owner: 1 | 2 = 2) => {
    const unit = g.addUnit('villager', owner, x, y); unit.stance = 'noAttack'; unit.hp = unit.maxHp = 1000; return unit;
  };
  const front = person(42.5), target = person(43.5), behind = person(45.5), outside = person(48.5), side = person(43.5, 41.5), friend = person(44.5, 40.5, 1);
  g.setOrder(source, { type: 'attack', target: target.id }); step(g, .2); stop(g, source);
  return { g, source, front, target, behind, outside, side, friend };
}

test('both Scorpion bolts pierce units before and behind their target once, excluding allies and off-path units', () => {
  for (const [kind, damage] of [['scorpion', 11], ['heavyScorpion', 14]] as const) {
    const { g, front, target, behind, outside, side, friend } = boltField(kind);
    assert.equal(g.state.projectiles.length, 1); const shot = g.state.projectiles[0];
    assert.deepEqual(shot.hitIds, []); assert.equal(shot.tx, 46.5); assert.equal(shot.duration, 7 / 6);
    step(g, .5); assert.equal(front.hp, 1000 - damage / 2); assert.equal(target.hp, 1000); assert.equal(behind.hp, 1000);
    step(g, .2); assert.equal(target.hp, 1000 - damage); assert.equal(front.hp, 1000 - damage / 2);
    step(g, .5); assert.equal(behind.hp, 1000 - damage / 2); assert.equal(g.state.projectiles.length, 0);
    assert.equal(outside.hp, 1000); assert.equal(side.hp, 1000); assert.equal(friend.hp, 1000);
  }
});

test('a partially spent bolt retains hit history across saving, source death and a later upgrade', () => {
  const { g, source, front, target, behind } = boltField(); step(g, .5);
  const loaded = Game.deserialize(g.serialize()); assert.deepEqual(loaded.state.projectiles[0].hitIds, [front.id]);
  for (const game of [g, loaded]) { game.get(source.id)!.hp = 0; game.completeResearch(1, 'heavyScorpion'); step(game, .7); }
  assert.equal(front.hp, 994.5); assert.equal(target.hp, 989); assert.equal(behind.hp, 994.5);
  assert.deepEqual(loaded.state.units, g.state.units); assert.deepEqual(loaded.state.projectiles, g.state.projectiles);
});

test('piercing contacts account for building footprints and do not hit garrisoned units', () => {
  const { g, front, target, behind } = boltField();
  const house = g.addBuilding('house', 2, 45.5, 41.4); house.hp = house.maxHp = 1000;
  target.garrisonedIn = house.id; house.garrison.push(target.id);
  step(g, 1.2);
  assert.equal(front.hp, 994.5); assert.equal(behind.hp, 994.5); assert.equal(target.hp, 1000);
  // House pierce armor 7 plus building-category armor -2: (11-7 + 3-(-2))/2.
  assert.equal(house.hp, 995.5);
});

test('area siege impacts use their extracted multiplier equally for targeted and ground attacks', () => {
  for (const [kind, damage] of [['mangonel', 40], ['onager', 55], ['siegeOnager', 75], ['bombardCannon', 40]] as const) {
    for (const ground of [false, true]) {
      const g = field(), source = g.addUnit(kind, 1, 39.5, 40.5);
      const person = (owner: 1 | 2, x: number, y: number) => {
        const u = g.addUnit('villager', owner, x, y); u.stance = 'noAttack'; u.hp = u.maxHp = 1000; return u;
      };
      const target = person(2, 45.5, 40.5), nearby = person(2, 45.5, 40.95), ally = person(1, 45.05, 40.5), outside = person(2, 45.5, 43.5);
      g.setOrder(source, ground ? { type: 'attackGround', x: target.x, y: target.y } : { type: 'attack', target: target.id });
      step(g, .3); stop(g, source); assert.equal(target.hp, 1000); assert.equal(nearby.hp, 1000);
      step(g, 2); assert.equal(target.hp, 1000 - damage, `${kind}, ground=${ground}`); assert.equal(nearby.hp, target.hp); assert.equal(ally.hp, target.hp); assert.equal(outside.hp, 1000);
    }
  }
});

test('schema 9 keeps already launched bolts and siege splash on their prior impact rules', () => {
  const { g, target, front, behind } = boltField(), raw = JSON.parse(g.serialize());
  raw.version = 9; delete raw.projectiles[0].hitIds;
  raw.projectiles[0].tx = target.x; raw.projectiles[0].duration = 4 / 6;
  const migrated = Game.deserialize(JSON.stringify(raw)); assert.equal(migrated.state.version, 12); assert.equal(migrated.state.projectiles[0].hitIds, null);
  step(migrated, .5); assert.equal((migrated.get(front.id) as Unit).hp, 1000);
  step(migrated, .2); assert.equal((migrated.get(target.id) as Unit).hp, 989); assert.equal((migrated.get(behind.id) as Unit).hp, 1000);
  const siege = field(), source = siege.addUnit('mangonel', 1, 39.5, 40.5), primary = siege.addUnit('villager', 2, 45.5, 40.5), secondary = siege.addUnit('villager', 2, 45.5, 41.2);
  for (const u of [primary, secondary]) { u.hp = u.maxHp = 1000; u.stance = 'noAttack'; }
  siege.setOrder(source, { type: 'attack', target: primary.id }); step(siege, .1); stop(siege, source);
  const old = JSON.parse(siege.serialize()); old.version = 9; delete old.projectiles[0].hitIds; old.projectiles[0].splashScale = .5;
  const loaded = Game.deserialize(JSON.stringify(old)); step(loaded, 2);
  assert.equal((loaded.get(primary.id) as Unit).hp, 960); assert.equal((loaded.get(secondary.id) as Unit).hp, 980);
});
