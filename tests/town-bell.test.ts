import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/game/engine';
import { applyCommand, validCommand } from '../src/game/commands';
import { playerView } from '../src/network/view';
import { garrisonCapacity } from '../src/game/rules';
import type { Building, Civilization, Owner, Unit } from '../src/game/types';

function field(owner: Owner = 1, civilization: Civilization = 'britons') {
  const g = new Game(803); g.aiEnabled = false; g.state.ai.nextThink = g.state.ai.nextRaid = g.state.fogTimer = 1e9;
  g.state.units = []; g.state.buildings = []; g.state.nodes = []; g.state.terrain.fill(0); g.state.fog.fill(2); g.state.opponentView.fog.fill(2);
  g.state.players[owner].civilization = civilization;
  g.state.players[owner].resources = { food: 1000, wood: 1000, gold: 1000, stone: 1000 };
  const bell = g.addBuilding('townCenter', owner, 40, 40); g.addBuilding('townCenter', owner === 1 ? 2 : 1, 85, 80); g.rebuildGrid();
  return { g, bell, owner };
}
function worker(g: Game, x: number, y: number, owner: Owner = 1) {
  const u = g.addUnit('villager', owner, x, y); u.stance = 'noAttack'; g.setOrder(u, { type: 'move', x: 60, y: 60 }); return u;
}
function fill(g: Game, b: Building, count = garrisonCapacity(b.kind, g.state.players[b.owner])) {
  for (let i = 0; i < count; i++) { const u = g.addUnit('militia', b.owner, b.x, b.y); u.stance = 'noAttack'; u.garrisonedIn = b.id; b.garrison.push(u.id); }
}
function until(g: Game, check: () => boolean, seconds = 120) {
  for (let i = 0; i < seconds * 10 && !check(); i++) g.tick(.1);
  assert.ok(check(), `condition not reached after ${seconds} seconds`);
}
function tree(g: Game, x = 50.5, y = 40.5) {
  const n = { entity: 'resource' as const, id: g.state.nextId++, kind: 'tree' as const, resource: 'wood' as const, x, y, amount: 1000, variant: 0 };
  g.state.nodes.push(n); g.rebuildGrid(); return n;
}

test('the bell recalls the nearest villagers only up to capacity and preserves workers outside the allocation for either seat', () => {
  for (const owner of [1, 2] as const) for (const [civilization, capacity] of [['britons', 15], ['teutons', 25]] as const) {
    const { g, bell } = field(owner, civilization), workers = Array.from({ length: capacity + 2 }, (_, i) => worker(g, 44.5 + (capacity + 1 - i) * .3, 40.5, owner));
    const before = structuredClone(workers.map(u => u.order)); assert.equal(g.townBell(bell.id, owner), null); assert.equal(bell.bellRinging, true);
    const called = workers.filter(u => u.shelter); assert.equal(called.length, capacity);
    assert.deepEqual(called.map(u => u.id), workers.slice(2).map(u => u.id));
    for (const u of called) { assert.equal(u.shelter!.target, bell.id); assert.equal(u.order.type, 'garrison'); }
    assert.deepEqual(workers.slice(0, 2).map(u => u.order), before.slice(0, 2));
    assert.equal(g.townBell(bell.id, owner), null); assert.equal(bell.bellRinging, false);
    assert.deepEqual(workers.map(u => u.order), before); assert.ok(workers.every(u => !u.shelter));
  }
});

test('the closest villagers get the nearest free defensive shelters, including owner-specific tower capacity', () => {
  for (const [civilization, capacity] of [['britons', 5], ['teutons', 10]] as const) {
    const { g, bell } = field(1, civilization); fill(g, bell);
    const tower = g.addBuilding('tower', 1, 55.5, 40.5), workers = Array.from({ length: capacity + 2 }, (_, i) => worker(g, 50.5 - i * .25, 40.5));
    g.rebuildGrid(); g.townBell(bell.id); assert.equal(workers.filter(u => u.shelter?.target === tower.id).length, capacity);
    assert.ok(workers.slice(capacity).every(u => !u.shelter));
  }
  const { g, bell } = field(); fill(g, bell, 14); const tower = g.addBuilding('tower', 1, 55.5, 40.5); fill(g, tower, 4);
  const middle = worker(g, 47, 40), nearTown = worker(g, 44.5, 40.5), nearTower = worker(g, 52.5, 40.5);
  g.rebuildGrid(); g.townBell(bell.id); assert.equal(nearTown.shelter!.target, bell.id); assert.equal(nearTower.shelter!.target, tower.id); assert.equal(middle.shelter, undefined);
});

test('the 25-tile ranges apply to workers, shelters and worker-to-shelter distance; unrelated units and manual garrisons stay unchanged', () => {
  const { g, bell } = field(); fill(g, bell);
  const inside = g.addBuilding('tower', 1, 40.5, 16.5); g.addBuilding('tower', 1, 66.5, 40.5);
  const near = worker(g, 40, 20), tooFarFromShelter = worker(g, 40, 63), outside = worker(g, 66, 40), nearOutsideTower = worker(g, 64, 40), enemy = worker(g, 41, 20, 2);
  const manual = worker(g, 41, 21); g.setOrder(manual, { type: 'garrison', target: inside.id });
  const scout = g.addUnit('scout', 1, 42, 21), trader = g.addUnit('tradeCart', 1, 43, 21);
  g.rebuildGrid(); g.townBell(bell.id); assert.equal(near.shelter?.target, inside.id);
  for (const u of [tooFarFromShelter, outside, nearOutsideTower, enemy, manual, scout, trader]) assert.equal(u.shelter, undefined, String(u.id));
});

test('unreachable shelters do not interrupt work and overlapping bells reserve space without taking over another recall', () => {
  const { g, bell } = field(); fill(g, bell); const tower = g.addBuilding('tower', 1, 55.5, 40.5), u = worker(g, 48, 40);
  for (let y = 36; y <= 45; y++) for (let x = 52; x <= 59; x++) if (x === 52 || x === 59 || y === 36 || y === 45) g.state.terrain[y * g.state.size + x] = 2;
  g.rebuildGrid(); g.townBell(bell.id); assert.equal(u.shelter, undefined);
  const f = field(); f.bell.x = 30; fill(f.g, f.bell); const second = f.g.addBuilding('townCenter', 1, 60, 40); fill(f.g, second);
  const shared = f.g.addBuilding('tower', 1, 45.5, 40.5), first = [0, 1, 2].map(i => worker(f.g, 41, 39 + i)), others = [0, 1, 2].map(i => worker(f.g, 56, 39 + i));
  f.g.rebuildGrid(); f.g.townBell(f.bell.id); assert.ok(first.every(u => u.shelter?.bell === f.bell.id)); assert.ok(others.every(u => !u.shelter));
  f.g.townBell(second.id); assert.equal([...first, ...others].filter(u => u.shelter?.target === shared.id).length, 5);
  assert.equal(others.filter(u => u.shelter?.bell === second.id).length, 2);
  f.g.townBell(second.id); assert.ok(others.every(u => !u.shelter)); assert.ok(first.every(u => u.shelter?.bell === f.bell.id));
});

test('recalled gatherers deposit carried resources once, save their work and queues, then resume and deliver new resources', () => {
  for (const owner of [1, 2] as const) {
    const { g, bell } = field(owner), n = tree(g), u = worker(g, 49.5, 40.5, owner);
    g.setOrder(u, { type: 'gather', target: n.id }); g.setOrder(u, { type: 'move', x: 65, y: 55 }, true);
    u.carrying = 4; u.carryKind = 'wood'; const order = structuredClone(u.order), orders = structuredClone(u.orders), anchor = { ...u.anchor };
    g.townBell(bell.id, owner); until(g, () => u.garrisonedIn === bell.id);
    assert.equal(g.state.players[owner].resources.wood, 1004); assert.equal(u.carrying, 0);
    const restored = Game.deserialize(g.serialize()), restoredWorker = restored.get(u.id) as Unit;
    assert.equal((restored.get(bell.id) as Building).bellRinging, true); assert.deepEqual(restoredWorker.shelter!.orders, orders);
    restored.townBell(bell.id, owner); assert.equal(restoredWorker.garrisonedIn, null); assert.equal(restoredWorker.shelter, undefined);
    assert.deepEqual(restoredWorker.order, order); assert.deepEqual(restoredWorker.orders, orders); assert.deepEqual(restoredWorker.anchor, anchor);
    until(restored, () => restored.state.players[owner].resources.wood >= 1014);
    assert.ok((restored.get(n.id) as any).amount < 1000); assert.deepEqual(restoredWorker.order, orders[0]); assert.deepEqual(restoredWorker.orders, []);
  }
});

test('blocked exits keep the work bookmark through saving and retries; a renewed alarm keeps those workers inside', () => {
  const { g, bell } = field(), u = worker(g, 44.5, 40.5), original = structuredClone(u.order);
  g.townBell(bell.id); until(g, () => u.garrisonedIn === bell.id); g.state.terrain.fill(2); g.rebuildGrid(); g.townBell(bell.id);
  assert.equal(u.garrisonedIn, bell.id); assert.equal(u.shelter?.returning, true);
  const restored = Game.deserialize(g.serialize()), inside = restored.get(u.id) as Unit;
  restored.tick(.1); assert.equal(inside.garrisonedIn, bell.id); restored.townBell(bell.id); assert.equal(inside.shelter?.returning, false);
  restored.state.terrain.fill(0); restored.rebuildGrid(); restored.tick(.1); assert.equal(inside.garrisonedIn, bell.id);
  restored.townBell(bell.id); assert.equal(inside.garrisonedIn, null); assert.equal(inside.shelter, undefined); assert.deepEqual(inside.order, original);
});

test('manual commands and manual release override a bell without restoring obsolete work later', () => {
  const { g, bell } = field(), outside = worker(g, 46, 40), held = worker(g, 44.5, 40.5);
  g.townBell(bell.id); g.setOrder(outside, { type: 'move', x: 62, y: 44 }); assert.equal(outside.shelter, undefined);
  until(g, () => held.garrisonedIn === bell.id); bell.rally = { x: 52, y: 48 };
  g.ungarrison(bell.id, false, held.id); assert.equal(held.shelter, undefined); assert.equal(held.order.type, 'move');
  const manual = structuredClone(outside.order), rally = structuredClone(held.order); g.townBell(bell.id);
  assert.deepEqual(outside.order, manual); assert.deepEqual(held.order, rally);
});

test('lost or filled destinations restore pending work; losing the bell cancels pending recalls but keeps already sheltered workers inside', () => {
  for (const lost of [false, true]) {
    const { g, bell } = field(); fill(g, bell); const tower = g.addBuilding('tower', 1, 55.5, 40.5), u = worker(g, 49, 40), original = structuredClone(u.order);
    g.rebuildGrid(); g.townBell(bell.id); assert.equal(u.shelter?.target, tower.id);
    if (lost) tower.hp = 0; else fill(g, tower); g.tick(.1);
    assert.equal(u.shelter, undefined); assert.deepEqual(u.order, original);
  }
  const { g, bell } = field(); fill(g, bell); const tower = g.addBuilding('tower', 1, 55.5, 40.5), inside = worker(g, 52.5, 40.5), pending = worker(g, 48, 40);
  g.rebuildGrid(); g.townBell(bell.id); until(g, () => inside.garrisonedIn === tower.id); assert.equal(pending.garrisonedIn, null);
  bell.hp = 0; g.tick(.1); assert.equal(inside.garrisonedIn, tower.id); assert.equal(inside.shelter, undefined);
  assert.equal(pending.shelter, undefined); assert.equal(pending.order.type, 'idle'); assert.doesNotThrow(() => Game.deserialize(g.serialize()));
});

test('Town Bell commands authenticate the actual completed Town Center and never use injected selection fields', () => {
  const { g, bell } = field(), enemy = g.buildings(2)[0], house = g.addBuilding('house', 1, 30, 30), u = worker(g, 45, 40);
  assert.equal(validCommand({ type: 'townBell', id: bell.id }, g.state.size), true);
  for (const id of [NaN, -1, 0, 1.5, '1']) assert.equal(validCommand({ type: 'townBell', id }, g.state.size), false);
  assert.match(applyCommand(g, 1, { type: 'townBell', id: enemy.id, ids: [bell.id] })!, /own living/);
  assert.match(applyCommand(g, 1, { type: 'townBell', id: house.id })!, /completed Town Center/);
  bell.progress = .5; assert.match(applyCommand(g, 1, { type: 'townBell', id: bell.id })!, /completed Town Center/); bell.progress = 1;
  assert.equal(applyCommand(g, 1, { type: 'townBell', id: bell.id, ids: [enemy.id] }), null); assert.ok(u.shelter);
  assert.deepEqual(g.state.players[1].resources, { food: 1000, wood: 1000, gold: 1000, stone: 1000 });
});

test('private projections hide the enemy bell and work bookmarks while retaining the owning player state', () => {
  for (const owner of [1, 2] as const) {
    const { g, bell } = field(owner), n = tree(g), u = worker(g, 49.5, 40.5, owner); g.setOrder(u, { type: 'gather', target: n.id }); g.townBell(bell.id, owner);
    const own = playerView(g.state, owner), enemy = playerView(g.state, owner === 1 ? 2 : 1);
    assert.equal(own.buildings.find(b => b.id === bell.id)!.bellRinging, true); assert.deepEqual(own.units.find(v => v.id === u.id)!.shelter, u.shelter);
    assert.equal(enemy.buildings.find(b => b.id === bell.id)!.bellRinging, undefined); assert.equal(enemy.units.find(v => v.id === u.id)!.shelter, undefined);
    own.units.find(v => v.id === u.id)!.shelter!.orders.push({ type: 'idle' }); assert.equal(u.shelter!.orders.length, 0);
  }
});

test('save validation rejects malformed or mismatched bell bookmarks and old schema-12 saves need no new fields', () => {
  const { g, bell } = field(), u = worker(g, 45, 40); const old = Game.deserialize(g.serialize()); assert.equal((old.get(bell.id) as Building).bellRinging, undefined);
  g.townBell(bell.id); const raw = JSON.parse(g.serialize());
  const corrupt = (mutate: (s: any) => void) => { const s = structuredClone(raw); mutate(s); assert.throws(() => Game.deserialize(JSON.stringify(s)), /damaged/); };
  const unit = (s: any) => s.units.find((v: any) => v.id === u.id);
  corrupt(s => unit(s).shelter = null); corrupt(s => unit(s).shelter.returning = 'yes'); corrupt(s => unit(s).shelter.bell = s.nextId);
  corrupt(s => unit(s).shelter.target = -1); corrupt(s => unit(s).shelter.anchor.x = NaN); corrupt(s => unit(s).shelter.orders = Array(101).fill({ type: 'idle' }));
  corrupt(s => unit(s).shelter.order = { type: 'invent-gold' }); corrupt(s => unit(s).order = { type: 'idle' }); corrupt(s => unit(s).kind = 'militia');
  corrupt(s => s.buildings.find((b: any) => b.id === bell.id).bellRinging = 1);
  const house = g.addBuilding('house', 1, 20, 20); (house as any).bellRinging = true; assert.throws(() => Game.deserialize(g.serialize()), /damaged/);
});
