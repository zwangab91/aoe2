import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game } from '../src/game/engine';
import type { NodeKind, Owner, ResourceNode, Unit } from '../src/game/types';

function field() {
  const g = new Game(803, 'veteran');
  g.state.units = []; g.state.nodes = []; g.state.terrain.fill(0); g.state.fog.fill(0); g.state.opponentView.fog.fill(0);
  g.state.ai.nextThink = g.state.ai.nextRaid = g.state.fogTimer = 1e9; g.rebuildGrid(); return g;
}
function node(g: Game, kind: NodeKind, x = 44.5, y = 40.5) {
  const n: ResourceNode = { entity: 'resource', id: g.state.nextId++, kind, x, y, amount: kind === 'relic' ? 1 : 100, resource: kind === 'tree' ? 'wood' : kind === 'gold' || kind === 'relic' ? 'gold' : kind === 'stone' ? 'stone' : 'food', variant: 0 };
  if (['sheep', 'boar', 'deer'].includes(kind)) { n.hp = kind === 'sheep' ? 7 : kind === 'boar' ? 75 : 5; n.owner = 0; }
  g.state.nodes.push(n); return n;
}
function reveal(g: Game, n: ResourceNode, owner: Owner = 1, value = 1) { (owner === 1 ? g.state.fog : g.state.opponentView.fog)[Math.floor(n.y) * g.state.size + Math.floor(n.x)] = value; }
const advance = (g: Game, seconds: number) => { for (let i = 0; i < seconds * 10; i++) g.tick(.1); };

test('older DE resource flags support explored-ground visibility without granting current sight of enemy units', () => {
  const ref = JSON.parse(readFileSync(new URL('./fixtures/de-resource-visibility-reference.json', import.meta.url), 'utf8'));
  assert.equal(ref.targetUpdate, 188329); assert.equal(ref.olderSource.gameUpdate, 147949);
  assert.match(ref.fieldDocumentation.tooltip, /1   Always visible/);
  const g = field();
  for (const [kind, record] of Object.entries(ref.resources)) {
    assert.equal((record as any).FogVisibility, 1);
    const n = node(g, kind as NodeKind); reveal(g, n, 1, 0); reveal(g, n, 2, 0); assert.equal(g.isVisible(n), false); assert.equal(g.isSelectable(n), false);
    reveal(g, n); assert.equal(g.isVisible(n), true); assert.equal(g.isPointVisible(n), false); assert.equal(g.isSelectable(n), true); assert.equal(g.isVisible(n, 2), false);
    reveal(g, n, 2); assert.equal(g.isVisible(n, 2), true);
    n.amount = 3; assert.equal(g.isSelectable(n), true); n.amount = 0; assert.equal(g.isSelectable(n), false);
  }
  for (const r of Object.values(ref.comparison)) assert.equal((r as any).FogVisibility, 0);
  const enemy = g.addUnit('militia', 2, 44.5, 40.5); assert.equal(g.isVisible(enemy), false);
  const outside = node(g, 'gold', -1, 41); g.state.fog[41 * g.state.size - 1] = 2; assert.equal(g.isVisible(outside), false);
});

test('gatherers pursue only the last explored animal position, regardless of hidden movement or death', () => {
  for (const owner of [1, 2] as Owner[]) {
    const g = field(), hunter = g.addUnit('villager', owner, 40.5, 40.5), prey = node(g, 'deer');
    reveal(g, prey, owner); g.setOrder(hunter, { type: 'gather', target: prey.id });
    const raw = g.serialize(), outcomes: unknown[] = [];
    for (const change of [{ x: 70.5, y: 65.5, amount: 100, hp: 5 }, { x: 10.5, y: 10.5, amount: 0, hp: 0 }]) {
      const a = Game.deserialize(raw), target = a.get(prey.id) as ResourceNode; Object.assign(target, change); a.state.fogTimer = 1e9;
      advance(a, 8); const u = a.get(hunter.id) as Unit;
      assert.equal(u.order.type, 'idle'); assert.ok(u.x <= 44.5 && u.x > 43); assert.equal(u.carrying, 0);
      outcomes.push({ x: u.x, y: u.y, order: u.order, carrying: u.carrying });
    }
    assert.deepEqual(outcomes[0], outcomes[1]);
  }
});

test('an animal rediscovered on explored ground can be hunted again during the original gather order', () => {
  const g = field(), hunter = g.addUnit('villager', 1, 40.5, 40.5), prey = node(g, 'deer'); reveal(g, prey);
  g.setOrder(hunter, { type: 'gather', target: prey.id }); prey.x = 47.5; advance(g, 2);
  assert.equal(prey.hp, 5); assert.equal(hunter.order.type, 'gather');
  reveal(g, prey); let lastSeen = { x: prey.x, y: prey.y };
  for (let i = 0; i < 30; i++) { if (g.isVisible(prey)) lastSeen = { x: prey.x, y: prey.y }; g.tick(.1); }
  assert.ok(prey.hp! < 5); assert.equal(hunter.order.type, 'gather');
  if (hunter.order.type === 'gather') assert.deepEqual(hunter.order.lastSeen, lastSeen);
  assert.ok(lastSeen.x > 47.5 && lastSeen.x < 48, 'the last seen point stays on explored ground as the deer flees');
  assert.ok(prey.x > lastSeen.x, 'the hidden continuation is not copied into the hunter order');
});

test('resource commands and worker choices reject unexplored targets while accepting explored fog', () => {
  const g = field(), v = g.addUnit('villager', 1, 40.5, 40.5), gold = node(g, 'gold');
  g.command([v.id], gold, gold.id); assert.equal(v.order.type, 'move'); assert.equal(g.nearestResource(v, 'gold'), undefined);
  reveal(g, gold); g.command([v.id], gold, gold.id); assert.equal(v.order.type, 'gather'); assert.equal(g.nearestResource(v, 'gold')?.id, gold.id);
  const town = g.buildings(1)[0]; reveal(g, gold, 1, 0); g.command([town.id], gold, gold.id); assert.equal(town.rallyTarget, null);
});

test('new workers follow the saved rally point instead of an animal that moved into unexplored terrain', () => {
  for (const explored of [false, true]) {
    const g = field(), town = g.buildings(1)[0], prey = node(g, 'deer', town.x + 5.5, town.y + 5.5); reveal(g, prey);
    g.command([town.id], prey, prey.id); const rally = { ...town.rally! }; prey.x = 65.5; prey.y = 65.5; if (explored) reveal(g, prey);
    assert.equal(g.train(town.id, 'villager'), null); town.queue[0].elapsed = town.queue[0].duration; g.tick(.1);
    const worker = g.units(1)[0]; assert.equal(worker.order.type, explored ? 'gather' : 'move');
    if (worker.order.type === 'move') assert.deepEqual({ x: worker.order.x, y: worker.order.y }, rally);
    if (worker.order.type === 'gather') assert.deepEqual(worker.order.lastSeen, { x: 65.5, y: 65.5 });
  }
});

test('returning workers deposit cargo and choose a known source instead of resuming a hidden animal', () => {
  const g = field(), town = g.buildings(1)[0], v = g.addUnit('villager', 1, town.x + 2.5, town.y), hidden = node(g, 'deer', 70.5, 70.5), known = node(g, 'berries', town.x + 5, town.y + 5);
  reveal(g, known); v.carrying = 10; v.carryKind = 'food'; g.setOrder(v, { type: 'return', target: town.id, resume: hidden.id });
  const before = g.state.players[1].resources.food; g.tick(.1);
  assert.equal(g.state.players[1].resources.food, before + 10); assert.equal(v.order.type, 'gather');
  if (v.order.type === 'gather') assert.equal(v.order.target, known.id);
});

test('lost resource searches preserve queued commands and return already carried resources', () => {
  for (const queued of [false, true]) {
    const g = field(), v = g.addUnit('villager', 1, 40.5, 40.5), prey = node(g, 'deer'); reveal(g, prey);
    g.setOrder(v, { type: 'gather', target: prey.id }); v.carrying = 5;
    if (queued) g.setOrder(v, { type: 'move', x: 35.5, y: 40.5 }, true);
    prey.x = 70.5; prey.y = 70.5; advance(g, 8);
    assert.equal(v.order.type, queued ? 'move' : 'return'); assert.equal(v.carrying, 5);
  }
});

test('resource pursuit and queued observations survive saving, reject corruption and tolerate older orders', () => {
  for (const kind of ['deer', 'relic'] as const) {
    const g = field(), u = g.addUnit(kind === 'relic' ? 'monk' : 'villager', 1, 40.5, 40.5), resource = node(g, kind); reveal(g, resource);
    g.setOrder(u, { type: kind === 'relic' ? 'relic' : 'gather', target: resource.id });
    g.setOrder(u, { type: kind === 'relic' ? 'relic' : 'gather', target: resource.id }, true);
    resource.x = 70.5; resource.y = 70.5; const saved = g.serialize(), loaded = Game.deserialize(saved), lu = loaded.get(u.id) as Unit;
    assert.deepEqual(lu.order, u.order); assert.deepEqual(lu.orders, u.orders); advance(loaded, 2); assert.ok(lu.x < 44.5);
    for (const queued of [false, true]) for (const point of [{ x: -1, y: 40 }, { x: 40, y: 96 }, { x: null, y: 40 }]) {
      const bad = JSON.parse(saved), unit = bad.units.find((v: Unit) => v.id === u.id); (queued ? unit.orders[0] : unit.order).lastSeen = point;
      assert.throws(() => Game.deserialize(JSON.stringify(bad)), /damaged/);
    }
    const old = JSON.parse(saved); delete old.units[0].order.lastSeen; old.units[0].orders = [];
    const migrated = Game.deserialize(JSON.stringify(old)); migrated.tick(.1); assert.equal((migrated.get(u.id) as Unit).order.type, 'idle');
  }
});
