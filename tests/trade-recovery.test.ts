import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/game/engine';
import type { Building, Order, Owner, Unit } from '../src/game/types';

type Trader = 'tradeCart' | 'tradeCog';
type Route = Extract<Order, { type: 'trade' }>;
const kinds: Trader[] = ['tradeCart', 'tradeCog'];
function site(g: Game, kind: 'market' | 'dock', owner: Owner, x: number, y: number) {
  const offset = kind === 'dock' ? .5 : 0;
  return g.addBuilding(kind, owner, x + offset, y + offset);
}
function field(kind: Trader, owner: Owner = 1) {
  const g = new Game(803); g.aiEnabled = false;
  g.state.ai.nextThink = g.state.ai.nextRaid = g.state.fogTimer = 1e9;
  g.state.units = []; g.state.buildings = []; g.state.nodes = [];
  g.state.terrain.fill(kind === 'tradeCog' ? 2 : 0); g.state.fog.fill(2); g.state.opponentView.fog.fill(2);
  for (const seat of [1, 2] as const) { g.state.players[seat].resources.gold = 1000; g.state.players[seat].gathered.gold = 0; g.addBuilding('house', seat, seat === 1 ? 5 : 90, 5); }
  const building = kind === 'tradeCart' ? 'market' : 'dock', enemy: Owner = owner === 1 ? 2 : 1;
  const home = site(g, building, owner, 12, 32), partner = site(g, building, enemy, 72, 32);
  const unit = g.addUnit(kind, owner, 16.5, 32.5); unit.stance = 'noAttack'; g.rebuildGrid();
  g.command([unit.id], partner, partner.id, false, false, undefined, owner);
  assert.equal(unit.order.type, 'trade');
  return { g, unit, home, partner, owner, enemy, building };
}
function until(g: Game, check: () => boolean, seconds = 180) {
  for (let i = 0; i < seconds * 10 && !check(); i++) g.tick(.1);
  assert.ok(check(), `condition not reached after ${seconds} seconds`);
}
function collect(g: Game, unit: Unit) {
  until(g, () => unit.order.type === 'trade' && unit.order.returning && unit.order.loaded > 0);
  return (unit.order as Route).loaded;
}
function advance(g: Game, seconds: number) { for (let i = 0; i < seconds * 10; i++) g.tick(.1); }
const atHome = (unit: Unit, home: Building) => Math.hypot(unit.x - home.x, unit.y - home.y) < 5;

test('loaded carts and cogs deliver earned gold once after losing their partner, including saved returns for either owner', () => {
  for (const kind of kinds) for (const owner of [1, 2] as const) {
    const f = field(kind, owner), earned = collect(f.g, f.unit);
    site(f.g, f.building, f.enemy, 66, 45); // Another foreign producer is not a replacement partner.
    f.partner.hp = 0; advance(f.g, 2);
    assert.equal(f.g.state.players[owner].resources.gold, 1000);
    assert.equal((f.unit.order as Route).loaded, earned);
    const restored = Game.deserialize(f.g.serialize()), unit = restored.get(f.unit.id) as Unit;
    until(restored, () => unit.order.type === 'idle');
    assert.ok(atHome(unit, f.home)); assert.equal(restored.state.players[owner].resources.gold, 1000 + earned);
    assert.equal(restored.state.players[owner].gathered.gold, earned);
    advance(restored, 100); assert.equal(restored.state.players[owner].resources.gold, 1000 + earned);
  }
});

test('empty traders turn home when their partner disappears and do not create cargo on the abandoned trip', () => {
  for (const kind of kinds) {
    const f = field(kind); advance(f.g, 15); assert.ok(!((f.unit.order as Route).returning));
    f.partner.hp = 0; f.g.tick(.1); const order = f.unit.order as Route;
    assert.equal(order.type, 'trade'); assert.equal(order.returning, true); assert.equal(order.loaded, 0);
    const restored = Game.deserialize(f.g.serialize()), unit = restored.get(f.unit.id) as Unit;
    until(restored, () => unit.order.type === 'idle'); assert.ok(atHome(unit, f.home));
    assert.equal(restored.state.players[1].resources.gold, 1000); assert.equal(restored.state.players[1].gathered.gold, 0);
  }
});

test('a lost home redirects to the nearest completed reachable home from the trader, retaining the paid cargo across saving', () => {
  for (const kind of kinds) for (const owner of [1, 2] as const) {
    const f = field(kind, owner), earned = collect(f.g, f.unit);
    const near = site(f.g, f.building, owner, 60, 40);
    site(f.g, f.building, owner, 20, 40);
    const unfinished = site(f.g, f.building, owner, 69, 39); unfinished.progress = .5;
    site(f.g, f.building, f.enemy, 70, 25); f.home.hp = 0; f.g.rebuildGrid(); f.g.tick(.1);
    assert.equal((f.unit.order as Route).home, near.id); assert.equal((f.unit.order as Route).loaded, earned);
    const restored = Game.deserialize(f.g.serialize()), unit = restored.get(f.unit.id) as Unit;
    until(restored, () => restored.state.players[owner].resources.gold > 1000);
    assert.ok(atHome(unit, near)); assert.equal(restored.state.players[owner].resources.gold, 1000 + earned);
    assert.equal((unit.order as Route).home, near.id); assert.equal((unit.order as Route).returning, false);
    assert.equal((unit.order as Route).partner, f.partner.id);
  }
});

test('recovery skips nearer homes across an impassable boundary and uses the trader movement domain', () => {
  for (const kind of kinds) {
    const f = field(kind), earned = collect(f.g, f.unit);
    const isolated = site(f.g, f.building, 1, 72, 44), reachable = site(f.g, f.building, 1, 40, 32);
    for (let y = 38; y <= 50; y++) for (let x = 66; x <= 78; x++) {
      if (x < 68 || x > 76 || y < 40 || y > 48) f.g.state.terrain[y * f.g.state.size + x] = kind === 'tradeCog' ? 0 : 2;
    }
    f.home.hp = 0; f.g.rebuildGrid(); assert.equal(f.g.canReach(f.unit, isolated, .9, 1.5), false);
    f.g.tick(.1); assert.equal((f.unit.order as Route).home, reachable.id);
    until(f.g, () => f.g.state.players[1].resources.gold > 1000);
    assert.equal(f.g.state.players[1].resources.gold, 1000 + earned); assert.ok(atHome(f.unit, reachable));
  }
});

test('losing both route endpoints still delivers existing cargo to an alternate home and then stops', () => {
  for (const kind of kinds) {
    const f = field(kind), earned = collect(f.g, f.unit), replacement = site(f.g, f.building, 1, 48, 40);
    f.home.hp = f.partner.hp = 0; f.g.rebuildGrid(); until(f.g, () => f.unit.order.type === 'idle');
    assert.ok(atHome(f.unit, replacement)); assert.equal(f.g.state.players[1].resources.gold, 1000 + earned);
    assert.equal(f.g.state.players[1].gathered.gold, earned);
  }
});

test('without a usable home cargo is abandoned, even if a producer is built later', () => {
  for (const kind of kinds) {
    const f = field(kind); collect(f.g, f.unit); f.home.hp = 0; f.g.tick(.1);
    assert.equal(f.unit.order.type, 'idle'); assert.equal(f.g.state.players[1].resources.gold, 1000);
    site(f.g, f.building, 1, 48, 40); f.g.rebuildGrid(); advance(f.g, 120);
    assert.equal(f.unit.order.type, 'idle'); assert.equal(f.g.state.players[1].resources.gold, 1000);
    assert.equal(f.g.state.players[1].gathered.gold, 0); assert.doesNotThrow(() => Game.deserialize(f.g.serialize()));
  }
});

test('captured endpoints are treated as lost and cannot redirect earnings to the new building owner', () => {
  for (const kind of kinds) for (const capture of ['home', 'partner'] as const) {
    const f = field(kind), earned = collect(f.g, f.unit), replacement = site(f.g, f.building, 1, 48, 40);
    f[capture].owner = capture === 'home' ? 2 : 1; f.g.rebuildGrid();
    until(f.g, () => f.g.state.players[1].resources.gold > 1000);
    assert.equal(f.g.state.players[1].resources.gold, 1000 + earned); assert.equal(f.g.state.players[2].resources.gold, 1000);
    assert.ok(atHome(f.unit, capture === 'home' ? replacement : f.home));
    if (capture === 'partner') assert.equal(f.unit.order.type, 'idle');
  }
});

test('queued commands wait for the salvaged cargo to be delivered, while explicit cancellation prevents a later payout', () => {
  for (const kind of kinds) for (const cancel of [false, true]) {
    const f = field(kind), earned = collect(f.g, f.unit), destination = { x: 30, y: 44 };
    f.g.setOrder(f.unit, { type: 'move', ...destination }, !cancel); f.partner.hp = 0;
    until(f.g, () => f.unit.order.type === 'idle');
    assert.ok(Math.hypot(f.unit.x - destination.x, f.unit.y - destination.y) < 1);
    assert.equal(f.g.state.players[1].resources.gold, 1000 + (cancel ? 0 : earned));
    advance(f.g, 60); assert.equal(f.g.state.players[1].resources.gold, 1000 + (cancel ? 0 : earned));
  }
});

test('a blocked surviving home retains cargo until an exit opens instead of paying remotely', () => {
  for (const kind of kinds) {
    const f = field(kind), earned = collect(f.g, f.unit);
    for (let y = 0; y < f.g.state.size; y++) for (let x = 35; x <= 37; x++) f.g.state.terrain[y * f.g.state.size + x] = kind === 'tradeCog' ? 0 : 2;
    f.partner.hp = 0; f.g.rebuildGrid(); advance(f.g, 80);
    assert.equal(f.g.state.players[1].resources.gold, 1000); assert.equal((f.unit.order as Route).loaded, earned);
    const restored = Game.deserialize(f.g.serialize()), unit = restored.get(f.unit.id) as Unit;
    for (let y = 0; y < restored.state.size; y++) for (let x = 35; x <= 37; x++) restored.state.terrain[y * restored.state.size + x] = kind === 'tradeCog' ? 2 : 0;
    restored.rebuildGrid(); until(restored, () => unit.order.type === 'idle');
    assert.equal(restored.state.players[1].resources.gold, 1000 + earned); assert.ok(atHome(unit, f.home));
  }
});
