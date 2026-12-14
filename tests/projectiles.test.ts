import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game } from '../src/game/engine';
import { BUILDING_WEAPONS, UNIT_RADII, UNIT_WEAPONS } from '../src/game/ranged-data';
import { interceptPoint, projectilePosition } from '../src/game/projectiles';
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
  assert.equal(Object.keys(UNIT_WEAPONS).length, 26); assert.equal(Object.keys(UNIT_RADII).length, 60); const player = field().state.players[1];
  for (const [kind, raw] of Object.entries(ref.rangedUnits) as [UnitKind, any][]) {
    const weapon = UNIT_WEAPONS[kind]!;
    assert.equal(weapon.accuracy, raw.AccuracyPercent, kind); assert.equal(weapon.delay, raw.AttackDelaySeconds, kind);
    assert.equal(unitStats(kind, player).minRange, raw.MinRange, kind);
    const launcher = ref.launchers[ref.provisionalFlight[kind] ?? kind], projectile = ref.projectiles[launcher.ProjectileUnitID];
    assert.equal(weapon.speed, Number(projectile.Speed), kind); assert.equal(weapon.dispersion, Number(launcher.AccuracyDispersion), kind);
    assert.equal(weapon.ballistics, ref.ballistics.EffectCommands.some((c: any) => c.Type === 0 && c.A === projectile.ID && c.C === 19 && c.D === 1), kind);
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

test('schema 9 validates projectile snapshots and firing state while older saves migrate without phantom shots', () => {
  const { g } = duel(); step(g, .4); const raw = JSON.parse(g.serialize());
  for (const change of [
    (s: any) => { s.randomState = -1; }, (s: any) => { s.randomState = 1.5; },
    (s: any) => { s.projectiles[0].id = s.units[0].id; }, (s: any) => { s.projectiles[0].sourceId = s.nextId; },
    (s: any) => { s.projectiles[0].duration = 0; }, (s: any) => { s.projectiles[0].elapsed = 99; },
    (s: any) => { s.projectiles[0].attacks = { bad: 4 }; }, (s: any) => { s.projectiles[0].attacks = []; },
    (s: any) => { s.projectiles[0].tx = 10000; }, (s: any) => { s.projectiles[0].volley = 1000; },
    (s: any) => { s.projectiles[0].visual = 'invalid'; }, (s: any) => { s.units[0].attackWindup = { target: null, point: { x: 1, y: 1 }, elapsed: -1 }; },
  ]) { const broken = structuredClone(raw); change(broken); assert.throws(() => Game.deserialize(JSON.stringify(broken)), /incompatible/); }
  const old = structuredClone(raw); old.version = 8; delete old.randomState; delete old.projectiles; old.units.forEach((u: any) => delete u.attackWindup);
  const migrated = Game.deserialize(JSON.stringify(old)); assert.equal(migrated.state.version, 9); assert.deepEqual(migrated.state.projectiles, []);
  assert.ok(migrated.state.units.every(u => u.attackWindup === null)); assert.equal(migrated.state.randomState, (g.state.seed ^ 0x9e3779b9) >>> 0);
});
