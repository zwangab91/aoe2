import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/game/engine';
import { applyCommand } from '../src/game/commands';
import type { Owner, Unit } from '../src/game/types';

const step = (g: Game, seconds: number) => { for (let i = 0; i < Math.round(seconds * 10); i++) g.tick(.1); };
function field() {
  const g = new Game(803); g.aiEnabled = false;
  g.state.units = []; g.state.buildings = []; g.state.nodes = []; g.state.terrain.fill(0);
  g.state.fog.fill(2); g.state.opponentView.fog.fill(2); g.state.fogTimer = 1e9;
  g.addBuilding('townCenter', 1, 6, 6); g.addBuilding('townCenter', 2, 90, 90); g.rebuildGrid();
  return g;
}
function rival(g: Game, owner: Owner, x: number, y: number) {
  const u = g.addUnit('militia', owner === 1 ? 2 : 1, x, y); u.stance = 'noAttack'; return u;
}

test('defensive attack-move engages enemies along a distant route and resumes queued waypoints for either player', () => {
  for (const owner of [1, 2] as const) {
    const g = field(), u = g.addUnit('knight', owner, 20.5, 40.5), enemy = rival(g, owner, 40.5, 40.5); enemy.hp = 9;
    assert.equal(applyCommand(g, owner, { type: 'stance', ids: [u.id], stance: 'defensive' }), null);
    assert.equal(applyCommand(g, owner, { type: 'command', ids: [u.id], point: { x: 60.5, y: 40.5 }, attackMove: true }), null);
    assert.equal(applyCommand(g, owner, { type: 'command', ids: [u.id], point: { x: 60.5, y: 45.5 }, queued: true }), null);
    step(g, 20); assert.equal(g.get(enemy.id), undefined, 'an enemy beyond the original six-tile anchor is engaged en route');
    step(g, 30); assert.equal(u.order.type, 'idle'); assert.deepEqual(u.orders, []); assert.ok(Math.hypot(u.x - 60.5, u.y - 45.5) <= .55);
  }
});

test('a defensive patrol fights away from its original post and continues both legs after Save/Continue', () => {
  let g = field(); const u = g.addUnit('knight', 1, 20.5, 40.5), enemy = rival(g, 1, 40.5, 43.5); enemy.hp = 9;
  g.setStance([u.id], 'defensive'); g.command([u.id], { x: 60.5, y: 40.5 }, undefined, false, false, 'patrol');
  step(g, 25); assert.equal(g.get(enemy.id), undefined); assert.equal(u.order.type, 'patrol');
  g = Game.deserialize(g.serialize()); g.aiEnabled = false; const loaded = g.get(u.id) as Unit, legs = new Set<boolean>();
  for (let i = 0; i < 800; i++) { g.tick(.1); if (loaded.order.type === 'patrol') legs.add(loaded.order.returning); }
  assert.equal(loaded.order.type, 'patrol'); assert.equal(legs.size, 2); assert.deepEqual(loaded.orders, []);
});

test('a defensive guard protects a distant ally and resumes following after combat', () => {
  const g = field(), u = g.addUnit('knight', 1, 20.5, 40.5), ally = g.addUnit('villager', 1, 40.5, 40.5), enemy = rival(g, 1, 42.5, 43.5); enemy.hp = 9; ally.stance = 'noAttack';
  g.setStance([u.id], 'defensive'); g.command([u.id], ally, ally.id, false, false, 'guard');
  step(g, 25); assert.equal(g.get(enemy.id), undefined); assert.deepEqual(u.order, { type: 'guard', target: ally.id });
  g.command([ally.id], { x: 60.5, y: 40.5 }); step(g, 35);
  assert.ok(Math.hypot(u.x - ally.x, u.y - ally.y) <= 2.1); assert.equal(u.order.type, 'guard');
});

test('defensive ranged units use their full weapon range without leaving their post', () => {
  const g = field(), u = g.addUnit('trebuchet', 1, 40.5, 40.5), target = g.addBuilding('house', 2, 51, 41);
  u.packed = false; g.setStance([u.id], 'defensive'); g.rebuildGrid(); step(g, 2);
  assert.ok(g.state.projectiles.some(s => s.sourceId === u.id && s.target === target.id));
  assert.equal(u.x, 40.5); assert.equal(u.y, 40.5); assert.equal(u.order.type, 'idle');
});

test('an enemy outside the defensive pursuit boundary cannot mask an eligible nearby opponent', () => {
  const g = field(), u = g.addUnit('knight', 1, 45.5, 40.5), outside = rival(g, 1, 47, 40.5), inside = rival(g, 1, 43.5, 42.5);
  g.setStance([u.id], 'defensive'); u.anchor = { x: 40.5, y: 40.5 };
  step(g, .1); assert.ok(u.y > 40.5, 'pursue the eligible enemy instead of returning to the post');
  step(g, 4); assert.ok(inside.hp < inside.maxHp); assert.equal(outside.hp, outside.maxHp);
});

test('ending an automatic pursuit immediately discards its cached path before returning to the saved defensive post', () => {
  let g = field(); const u = g.addUnit('knight', 1, 40.5, 40.5), enemy = rival(g, 1, 45.5, 40.5);
  g.setStance([u.id], 'defensive'); step(g, 1); assert.ok(u.x > 40.5); assert.ok(u.path.length > 0);
  g = Game.deserialize(g.serialize()); g.aiEnabled = false;
  const loaded = g.get(u.id) as Unit, foe = g.get(enemy.id) as Unit; foe.x = 55.5;
  const before = loaded.x; step(g, .1); assert.ok(loaded.x < before, 'the first return step must not continue the stale chase');
  step(g, 5); assert.ok(Math.hypot(loaded.x - 40.5, loaded.y - 40.5) <= .7); assert.equal(loaded.order.type, 'idle');
});

test('stand-ground and no-attack stances preserve their automatic limits while explicit attacks work in every stance', () => {
  for (const stance of ['aggressive', 'defensive', 'standGround', 'noAttack'] as const) {
    const g = field(), u = g.addUnit('knight', 1, 40.5, 40.5), enemy = rival(g, 1, 44.5, 40.5);
    g.setStance([u.id], stance);
    if (stance === 'standGround' || stance === 'noAttack') { step(g, 4); assert.equal(u.x, 40.5); assert.equal(enemy.hp, enemy.maxHp); }
    assert.equal(applyCommand(g, 1, { type: 'command', ids: [u.id], point: enemy, target: enemy.id }), null);
    step(g, 4); assert.ok(enemy.hp < enemy.maxHp, stance); assert.ok(u.x > 40.5);
  }
  const g = field(), archer = g.addUnit('archer', 1, 40.5, 40.5), target = rival(g, 1, 43.5, 40.5);
  g.setStance([archer.id], 'standGround'); step(g, 6); assert.ok(target.hp < target.maxHp); assert.equal(archer.x, 40.5); assert.equal(archer.y, 40.5);
});

test('minimum range and fog still exclude automatic targets, and lost sight stops a defensive chase', () => {
  const g = field(), u = g.addUnit('mangonel', 1, 40.5, 40.5), enemy = rival(g, 1, 42, 40.5);
  g.setStance([u.id], 'defensive'); step(g, 2); assert.equal(g.state.projectiles.length, 0); assert.equal(enemy.hp, enemy.maxHp);
  enemy.x = 45.5; g.state.fog.fill(0); step(g, 2); assert.equal(g.state.projectiles.length, 0); assert.equal(u.x, 40.5);
  const knight = g.addUnit('knight', 1, 40.5, 45.5), target = rival(g, 1, 45.5, 45.5);
  g.state.fog.fill(2); g.setStance([knight.id], 'defensive'); step(g, 1); const before = knight.x;
  g.state.fog.fill(0); target.x = 50.5; step(g, .1); assert.ok(knight.x < before); assert.equal(target.hp, target.maxHp);
});

test('new movement and stop commands replace an interrupted automatic engagement and its old route', () => {
  const g = field(), u = g.addUnit('knight', 1, 40.5, 40.5); rival(g, 1, 45.5, 40.5);
  g.setStance([u.id], 'defensive'); g.command([u.id], { x: 65.5, y: 40.5 }, undefined, true); step(g, 1);
  g.command([u.id], { x: 35.5, y: 45.5 }); step(g, 10);
  assert.equal(u.order.type, 'idle'); assert.ok(Math.hypot(u.x - 35.5, u.y - 45.5) <= .55);
  g.command([u.id], { x: 60.5, y: 60.5 }, undefined, true); g.command([u.id], { x: 65.5, y: 65.5 }, undefined, false, true);
  step(g, 1); applyCommand(g, 1, { type: 'stop', ids: [u.id] }); const post = { x: u.x, y: u.y }; step(g, 1);
  assert.equal(u.order.type, 'idle'); assert.deepEqual(u.orders, []); assert.deepEqual({ x: u.x, y: u.y }, post);
});

test('saved engagement state rejects invalid values while older saves without the optional field still load', () => {
  const g = field(), u = g.addUnit('knight', 1, 40.5, 40.5); rival(g, 1, 45.5, 40.5); step(g, .1);
  const raw = JSON.parse(g.serialize()), saved = raw.units.find((v: Unit) => v.id === u.id); assert.equal(saved.autoCombat, true);
  for (const value of ['true', 1, {}, null]) { saved.autoCombat = value; assert.throws(() => Game.deserialize(JSON.stringify(raw))); }
  delete saved.autoCombat; const loaded = Game.deserialize(JSON.stringify(raw)); loaded.aiEnabled = false; step(loaded, 4);
  assert.ok((loaded.get(u.id) as Unit).x > 40.5);
});
