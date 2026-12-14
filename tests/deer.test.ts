import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game } from '../src/game/engine';
import { DEER, DEER_BEHAVIOR, animalLineClear } from '../src/game/deer';
import { playerView } from '../src/network/view';
import type { Owner, ResourceNode } from '../src/game/types';

const ref = JSON.parse(readFileSync(new URL('./fixtures/de-deer-reference.json', import.meta.url), 'utf8'));
const step = (g: Game, seconds: number, dt = .1) => { for (let i = 0; i < Math.round(seconds / dt); i++) g.tick(dt); };
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-7, `${a} != ${b}`);
function field() {
  const g = new Game(803); g.aiEnabled = false;
  g.state.units = []; g.state.nodes = []; g.state.buildings = []; g.state.terrain.fill(0);
  g.state.fog.fill(2); g.state.opponentView.fog.fill(2); g.state.fogTimer = 1e9;
  g.addBuilding('townCenter', 1, 5, 5); g.addBuilding('townCenter', 2, 90, 90);
  g.rebuildGrid(); return g;
}
function deer(g: Game, x = 40.5, y = 40.5) {
  const n: ResourceNode = { entity: 'resource', id: g.state.nextId++, kind: 'deer', resource: 'food', amount: DEER.food, hp: DEER.hp, x, y, variant: 0, owner: 0 };
  g.state.nodes.push(n); return n;
}

test('deer reference separates older intrinsic values from provisional flee policy', () => {
  assert.equal(ref.primarySource.gameUpdate, 188329); assert.equal(ref.olderSource.gameUpdate, 147949);
  assert.match(ref.primarySource.scope, /absent/);
  near(DEER.hp, ref.deer.HitPoints); near(DEER.food, ref.deer.ResourceStorages[0].Amount);
  near(DEER.speed, Number(ref.deer.Speed)); near(DEER.sight, ref.deer.LineOfSight); near(DEER.decay, Number(ref.deer.ResourceDecay));
  assert.equal(DEER_BEHAVIOR.returnDelay, ref.enginePolicy.returnDelay); assert.match(ref.limitations.join(' '), /not been validated against update 188329/);
  const g = new Game(); for (const n of g.state.nodes.filter(n => n.kind === 'deer')) { assert.equal(n.hp, DEER.hp); assert.equal(n.amount, DEER.food); }
});

test('either player can push a living deer repeatedly without damaging it or gaining ownership', () => {
  for (const owner of [1, 2] as Owner[]) {
    const g = field(), n = deer(g), scout = g.addUnit('scout', owner, 39, 40.5); scout.stance = 'noAttack';
    step(g, 2); near(n.x, 40.5 + DEER.speed * 2); near(n.y, 40.5); assert.equal(n.deer?.mode, 'flee');
    step(g, 4); near(n.x, 44.5); assert.equal(n.destination, null);
    scout.x = 43; step(g, 6); near(n.x, 48.5); assert.equal(n.amount, 140); assert.equal(n.hp, 5); assert.equal(n.owner, 0);
  }
});

test('deer ignore distant, dead, garrisoned and naval units, then return when a scout stops pushing', () => {
  const g = field(), n = deer(g), home = { x: n.x, y: n.y };
  g.addUnit('scout', 1, n.x - 3, n.y).stance = 'noAttack';
  const dead = g.addUnit('villager', 2, n.x, n.y); dead.hp = 0;
  g.addUnit('galley', 2, n.x, n.y).stance = 'noAttack';
  const housed = g.addUnit('villager', 1, n.x, n.y); housed.garrisonedIn = g.buildings(1)[0].id; g.buildings(1)[0].garrison.push(housed.id);
  step(g, 2); near(n.x, home.x); near(n.y, home.y);
  const scout = g.units(1).find(u => u.kind === 'scout')!; scout.x = n.x - 1.5;
  step(g, 6); near(n.x, home.x + 4); scout.x = 10; scout.y = 10;
  step(g, 8); near(n.x, home.x + 4);
  step(g, 12); near(n.x, home.x); near(n.y, home.y); assert.equal(n.deer?.mode, 'idle');
});

test('flee routes avoid water, buildings, corners and bounds and reconsider a blocked crossing', () => {
  const g = field(), n = deer(g, 94.5, 40.5), scout = g.addUnit('scout', 1, 93, 40.5); scout.stance = 'noAttack';
  for (let y = 38; y < 43; y++) g.state.terrain[y * g.state.size + 95] = 2;
  g.rebuildGrid(); const start = { x: n.x, y: n.y };
  for (let i = 0; i < 90; i++) { const before = { x: n.x, y: n.y }; g.tick(.1); assert.ok(animalLineClear(g.state.size, g.blocked, before, n)); assert.ok(n.x < 95); }
  assert.ok(Math.hypot(n.x - start.x, n.y - start.y) > 1, 'a deer can turn away from a blocked shoreline');
  const b = new Uint8Array(16); b[1] = 1; assert.equal(animalLineClear(4, b, { x: .5, y: .5 }, { x: 1.5, y: 1.5 }), false);
  assert.equal(animalLineClear(4, b, { x: .5, y: .5 }, { x: -.1, y: .5 }), false);
  const h = field(), d = deer(h), u = h.addUnit('scout', 1, 39, 40.5); u.stance = 'noAttack'; step(h, 1);
  h.addBuilding('wall', 2, 42.5, 40.5); h.rebuildGrid();
  for (let i = 0; i < 50; i++) { const before = { x: d.x, y: d.y }; h.tick(.1); assert.ok(animalLineClear(h.state.size, h.blocked, before, d)); }
});

test('a surviving hunting hit startles a distant deer, then a carcass stays still and loses exactly its decay', () => {
  const g = field(), n = deer(g), hunter = g.addUnit('villager', 1, 37, 40.5); hunter.stance = 'noAttack';
  g.command([hunter.id], n, n.id); step(g, .1); assert.equal(n.hp, 2); assert.ok(n.x > 40.5); assert.equal(n.deer?.mode, 'flee');
  for (let i = 0; i < 100 && n.hp! > 0; i++) g.tick(.1);
  assert.ok(n.hp! <= 0, 'the hunter reaches the moving animal and kills it');
  const point = { x: n.x, y: n.y }; g.setOrder(hunter, { type: 'idle' }); const amount = n.amount;
  step(g, 10); near(n.x, point.x); near(n.y, point.y); near(amount - n.amount, 2.5); assert.equal(n.destination, null); assert.equal(n.deer, undefined);
  const bank = g.state.players[1].resources.food; g.addBuilding('mill', 1, Math.round(n.x) + 3, Math.round(n.y) + 2); g.rebuildGrid();
  g.command([hunter.id], n, n.id); step(g, 120); assert.ok(g.state.players[1].resources.food > bank, 'hunted food is carried and deposited');
});

test('flee and return routes round-trip saves while older saves initialize a home safely', () => {
  const g = field(), n = deer(g), u = g.addUnit('scout', 1, 39, 40.5); u.stance = 'noAttack'; step(g, 2);
  const copy = Game.deserialize(g.serialize()); copy.aiEnabled = false;
  step(g, 25); step(copy, 25); assert.deepEqual(copy.get(n.id), g.get(n.id));
  const returning = field(), r = deer(returning), scout = returning.addUnit('scout', 1, 39, 40.5); scout.stance = 'noAttack';
  step(returning, 2); scout.x = 10; scout.y = 10; step(returning, 16); assert.equal(r.deer!.mode, 'return');
  const resume = Game.deserialize(returning.serialize()); resume.aiEnabled = false; step(returning, 10); step(resume, 10);
  assert.deepEqual(resume.get(r.id), returning.get(r.id)); near(r.x, 40.5);
  const legacy = JSON.parse(g.serialize()); delete legacy.nodes[0].deer; legacy.nodes[0].destination = null;
  const loaded = Game.deserialize(JSON.stringify(legacy)); loaded.aiEnabled = false; step(loaded, .1);
  assert.deepEqual((loaded.get(n.id) as ResourceNode).deer!.home, { x: n.x, y: n.y });
  const valid = JSON.parse(copy.serialize());
  for (const update of [{ home: { x: -1, y: 10 } }, { mode: 'attack' }, { rest: -1 }, { rest: 11 }, { retry: 2 }, { path: [{ x: 999, y: 0 }] }]) {
    const bad = structuredClone(valid); Object.assign(bad.nodes[0].deer, update); assert.throws(() => Game.deserialize(JSON.stringify(bad)));
  }
});

test('multiplayer wildlife snapshots share visible positions but never expose hidden homes, paths or attackers', () => {
  const g = field(), n = deer(g); g.addUnit('scout', 2, 39, 40.5).stance = 'noAttack'; step(g, 2);
  for (const owner of [1, 2] as Owner[]) {
    const shown = playerView(g.state, owner).nodes.find(r => r.id === n.id)!;
    near(shown.x, n.x); near(shown.y, n.y); assert.equal(shown.deer, undefined); assert.equal(shown.target, null); assert.equal(shown.destination, null);
    shown.x = 0; assert.notEqual(n.x, 0);
  }
  // Preserve the separately documented Gaia FogVisibility=1 behavior.
  g.state.fog.fill(1); assert.equal(playerView(g.state, 1).nodes.some(r => r.id === n.id), true);
  g.state.fog.fill(0); assert.equal(playerView(g.state, 1).nodes.some(r => r.id === n.id), false);
});
