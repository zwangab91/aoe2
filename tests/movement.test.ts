import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/game/engine';
import { unitStats, isShip } from '../src/game/rules';
import type { Civilization, Unit, UnitKind } from '../src/game/types';

const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-7, `${actual} != ${expected}`);
const step = (g: Game, seconds: number, dt = .1) => { for (let i = 0; i < Math.round(seconds / dt); i++) g.tick(dt); };
function field(kind: UnitKind = 'villager', civilization: Civilization = 'britons') {
  const g = new Game(803, 'standard', { civilization });
  g.state.units = []; g.state.nodes = []; g.state.buildings = []; g.state.terrain.fill(isShip(kind) ? 2 : 0);
  g.state.fog.fill(2); g.state.opponentView.fog.fill(2); g.state.fogTimer = 1e9;
  g.state.ai.nextThink = g.state.ai.nextRaid = 1e9;
  g.addBuilding('townCenter', 1, 5, 5); g.addBuilding('townCenter', 2, 90, 90); g.rebuildGrid();
  const u = g.addUnit(kind, 1, 20.5, 20.5); u.stance = 'noAttack';
  return { g, u };
}

test('unobstructed land and naval travel consumes the defined speed across waypoints at different tick sizes', () => {
  for (const kind of ['villager', 'knight', 'woadRaider', 'missionary', 'ram', 'trebuchet', 'hulk', 'transportShip'] as UnitKind[]) {
    for (const dt of [.1, .05, 1 / 60]) for (const diagonal of [false, true]) {
      const { g, u } = field(kind, 'celts'); g.state.players[1].age = 4;
      const speed = unitStats(kind, g.state.players[1], u).speed;
      g.setOrder(u, { type: 'move', x: 80.5, y: diagonal ? 80.5 : 20.5 }); step(g, 20, dt);
      const axis = speed * 20 / (diagonal ? Math.SQRT2 : 1);
      near(u.x, 20.5 + axis); near(u.y, 20.5 + (diagonal ? axis : 0));
      assert.equal(u.order.type, 'move', kind);
    }
  }
});

test('age and movement upgrades change actual travel immediately without resetting a route', () => {
  const celt = field('militia', 'celts'), g = celt.g, u = celt.u;
  g.setOrder(u, { type: 'move', x: 80.5, y: 20.5 }); step(g, 5); near(u.x - 20.5, .9 * 1.05 * 5);
  g.completeResearch(1, 'feudal'); step(g, 5); near(u.x - 20.5, .9 * (1.05 + 1.1) * 5);
  const cavalry = field('knight'); cavalry.g.setOrder(cavalry.u, { type: 'move', x: 80.5, y: 20.5 }); step(cavalry.g, 5);
  cavalry.g.completeResearch(1, 'husbandry'); step(cavalry.g, 5); near(cavalry.u.x - 20.5, 1.35 * (1 + 1.1) * 5);
});

test('loaded rams use their passenger speed bonus throughout movement and save continuation', () => {
  const { g, u } = field('ram');
  for (let i = 0; i < 6; i++) { const passenger = g.addUnit('militia', 1, u.x, u.y); passenger.garrisonedIn = u.id; u.cargo.push(passenger.id); }
  g.setOrder(u, { type: 'move', x: 80.5, y: 20.5 }); step(g, 4.3);
  const loaded = Game.deserialize(g.serialize()), saved = loaded.get(u.id) as Unit;
  step(g, 5.7); step(loaded, 5.7, .05);
  near(u.x, 29.5); near(saved.x, u.x); near(saved.y, u.y);
  for (const id of saved.cargo) { const passenger = loaded.get(id) as Unit; near(passenger.x, saved.x); near(passenger.y, saved.y); assert.equal(passenger.garrisonedIn, saved.id); }
});

test('cached diagonal routes are invalidated when a side tile becomes blocked, on land and water', () => {
  for (const kind of ['knight', 'hulk'] as const) {
    const { g, u } = field(kind); g.setOrder(u, { type: 'move', x: 35.5, y: 35.5 }); step(g, .1);
    assert.ok(u.path.length > 1); const before = { x: u.x, y: u.y };
    if (kind === 'knight') g.addBuilding('wall', 2, 21.5, 20.5);
    else g.state.terrain[20 * g.state.size + 21] = 0;
    g.rebuildGrid(); step(g, .1);
    near(u.x, before.x); near(u.y, before.y); assert.equal(u.path.length, 0);
    for (let i = 0; i < 400; i++) { g.tick(.1); assert.equal(g.gridFor(u)[Math.floor(u.y) * g.state.size + Math.floor(u.x)], 0); }
    assert.equal(u.order.type, 'idle'); assert.ok(Math.hypot(u.x - 35.5, u.y - 35.5) <= .55);
  }
});

test('newly blocked next waypoints never consume movement through walls and routes recover after removal', () => {
  const { g, u } = field('knight'); g.setOrder(u, { type: 'move', x: 40.5, y: 20.5 }); step(g, .1);
  const wall = g.addBuilding('wall', 2, 21.5, 20.5); g.rebuildGrid(); const before = u.x;
  step(g, .1); near(u.x, before); assert.equal(u.path.length, 0);
  wall.hp = 0; step(g, 20);
  assert.equal(u.order.type, 'idle'); assert.ok(Math.hypot(u.x - 40.5, u.y - 20.5) <= .55);
});

test('queued turns still stop at their interaction radius and continue to the next destination', () => {
  const { g, u } = field('woadRaider', 'celts');
  g.setOrder(u, { type: 'move', x: 25.5, y: 20.5 }); g.setOrder(u, { type: 'move', x: 25.5, y: 25.5 }, true);
  for (let i = 0; i < 200; i++) { const before = { x: u.x, y: u.y }; g.tick(.1); assert.ok(Math.hypot(u.x - before.x, u.y - before.y) <= 1.17 * 1.05 * .1 + 1e-8); }
  assert.equal(u.orders.length, 0); assert.equal(u.order.type, 'idle'); assert.ok(Math.hypot(u.x - 25.5, u.y - 25.5) <= .55);
});
