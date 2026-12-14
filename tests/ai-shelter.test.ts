import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/game/engine';
import { updateAI } from '../src/game/opponent';
import { shelterEconomy } from '../src/game/ai-shelter';
import { visibleMilitary } from '../src/game/ai-counters';
import { playerView } from '../src/network/view';
import type { Building, Unit } from '../src/game/types';

function field() {
  const g = new Game(803); g.aiEnabled = false;
  g.state.units = []; g.state.buildings = []; g.state.nodes = []; g.state.terrain.fill(0); g.state.fog.fill(2); g.state.opponentView.fog.fill(2);
  g.state.ai.nextThink = g.state.ai.nextRaid = g.state.fogTimer = 1e9;
  g.state.players[2].resources = { food: 0, wood: 0, gold: 0, stone: 0 };
  const human = g.addBuilding('townCenter', 1, 8, 8), town = g.addBuilding('townCenter', 2, 60, 50);
  g.addBuilding('lumberCamp', 2, 60, 44);
  const tree = { entity: 'resource' as const, id: g.state.nextId++, kind: 'tree' as const, resource: 'wood' as const, x: 71.5, y: 50.5, amount: 1000, variant: 0 };
  g.state.nodes.push(tree);
  const worker = (x = 70.5, y = 50.5) => { const u = g.addUnit('villager', 2, x, y); u.stance = 'noAttack'; g.setOrder(u, { type: 'gather', target: tree.id }); return u; };
  const enemy = g.addUnit('knight', 1, 76.5, 50.5); enemy.stance = 'noAttack';
  g.rebuildGrid(); return { g, town, human, tree, worker, enemy };
}
const update = (g: Game) => shelterEconomy(g, visibleMilitary(g));
function until(g: Game, predicate: () => boolean, seconds = 120) {
  for (let i = 0; i < seconds * 10 && !predicate(); i++) g.tick(.1);
  assert.ok(predicate(), 'shelter state did not finish');
}

test('AI shelters only endangered nearby workers after observing the attacker, leaving safe work and human orders alone', () => {
  const { g, town, worker, enemy } = field(), near = worker(), safe = worker(53, 50), human = g.addUnit('villager', 1, 70, 51);
  const safeOrder = structuredClone(safe.order), humanBefore = structuredClone(human);
  g.state.opponentView.fog.fill(1); update(g); assert.equal(near.shelter, undefined); assert.equal(town.bellRinging, undefined);
  g.state.opponentView.fog[Math.floor(enemy.y) * g.state.size + Math.floor(enemy.x)] = 2; update(g);
  assert.equal(near.shelter?.bell, town.id); assert.equal(near.order.type, 'garrison'); assert.equal(safe.shelter, undefined); assert.deepEqual(safe.order, safeOrder); assert.deepEqual(human, humanBefore);
  assert.deepEqual(g.state.players[2].resources, { food: 0, wood: 0, gold: 0, stone: 0 });
});

test('ordinary AI construction and orphan recovery do not steal recalled villagers on their way to shelter', () => {
  const { g, town, worker } = field(), u = worker(), orphan = g.addBuilding('house', 2, 54, 54, false); orphan.progress = .2;
  g.state.players[2].resources.wood = 1000; g.state.buildings = g.state.buildings.filter(b => b.kind !== 'lumberCamp'); g.rebuildGrid();
  const count = g.buildings(2).length; updateAI(g);
  assert.equal(u.shelter?.bell, town.id); assert.deepEqual(u.order, { type: 'garrison', target: town.id }); assert.equal(g.buildings(2).length, count); assert.equal(orphan.progress, .2);
  until(g, () => u.garrisonedIn === town.id); updateAI(g); assert.equal(u.garrisonedIn, town.id); assert.equal(u.shelter?.returning, false);
});

test('sheltered workers deposit cargo once, save their jobs and queues, then resume real gathering after the raid leaves', () => {
  const { g, town, tree, worker, enemy } = field(), u = worker(); u.carrying = 3; u.carryKind = 'wood'; g.setOrder(u, { type: 'move', x: 64, y: 55 }, true);
  const ownStock = { ...g.state.players[1].resources }, jobs = { order: structuredClone(u.order), orders: structuredClone(u.orders), anchor: { ...u.anchor } };
  updateAI(g); until(g, () => u.garrisonedIn === town.id); assert.equal(g.state.players[2].resources.wood, 3);
  const r = Game.deserialize(g.serialize()); r.aiEnabled = true; r.state.ai.nextThink = 0; const w = r.get(u.id) as Unit, target = r.get(enemy.id) as Unit;
  assert.deepEqual(r.state.ai.shelterUntil, g.state.ai.shelterUntil); assert.deepEqual(w.shelter, u.shelter); target.x = 85; target.y = 80;
  until(r, () => !w.shelter); assert.equal(w.garrisonedIn, null); assert.deepEqual({ order: w.order, orders: w.orders, anchor: w.anchor }, jobs); assert.equal(r.state.ai.shelterUntil, undefined);
  until(r, () => r.state.players[2].resources.wood > 3); assert.ok((r.get(tree.id) as any).amount < 1000); assert.deepEqual(r.state.players[1].resources, ownStock);
});

test('the saved quiet interval prevents fog flicker from immediately releasing workers and visible danger renews it', () => {
  const { g, town, worker } = field(), u = worker(); update(g); assert.equal(g.state.ai.shelterUntil?.[town.id], 12);
  g.state.time = 9; update(g); assert.equal(g.state.ai.shelterUntil?.[town.id], 21);
  g.state.opponentView.fog.fill(1); g.state.time = 20.9; update(g); assert.equal(town.bellRinging, true); assert.ok(u.shelter);
  const r = Game.deserialize(g.serialize()); r.aiEnabled = false; r.state.opponentView.fog.fill(1); r.state.time = 21; update(r);
  assert.equal((r.get(town.id) as Building).bellRinging, false); assert.equal((r.get(u.id) as Unit).shelter, undefined); assert.equal(r.state.ai.shelterUntil, undefined);
});

test('a live attacker wounds a worker before the AI saves it, the town defeats the raid, and gathering resumes', () => {
  const { g, town, worker, enemy } = field(), u = worker(65.5, 50.5); u.stance = 'aggressive'; u.carrying = 4; u.carryKind = 'wood';
  enemy.x = 67.5; enemy.y = 50.5; g.setOrder(enemy, { type: 'attack', target: u.id }); g.aiEnabled = true; g.state.ai.nextThink = 0;
  until(g, () => u.garrisonedIn === town.id); assert.ok(u.hp > 0 && u.hp < u.maxHp); assert.equal(g.state.players[2].resources.wood, 4);
  until(g, () => !u.shelter); assert.equal(g.get(enemy.id), undefined); assert.equal(u.garrisonedIn, null); assert.equal(u.order.type, 'gather'); assert.equal(g.state.ai.shelterUntil, undefined);
  until(g, () => g.state.players[2].resources.wood > 4); assert.ok(u.hp > 0);
});

test('full or unreachable shelters preserve work and retry when an ordinary vacancy or path becomes available', () => {
  for (const blocked of [false, true]) {
    const { g, town, worker } = field(), u = worker(), original = structuredClone(u.order);
    if (blocked) for (let y = 0; y < g.state.size; y++) g.state.terrain[y * g.state.size + 68] = 2;
    else for (let i = 0; i < 15; i++) { const held = g.addUnit('militia', 2, town.x, town.y); held.garrisonedIn = town.id; held.stance = 'noAttack'; town.garrison.push(held.id); }
    g.rebuildGrid(); update(g); assert.equal(u.shelter, undefined); assert.deepEqual(u.order, original);
    if (blocked) { g.state.terrain.fill(0); g.rebuildGrid(); }
    else { const held = g.get(town.garrison.pop()!) as Unit; held.garrisonedIn = null; held.x = 45; held.y = 45; }
    update(g); assert.equal(u.shelter?.target, town.id); assert.equal(u.order.type, 'garrison');
  }
});

test('new endangered workers join an active alarm without restarting earlier routes or commandeering manual boarding', () => {
  const { g, town, worker } = field(), first = worker(); update(g); const bookmark = structuredClone(first.shelter);
  const later = worker(70, 51), manual = worker(70, 52), boarding = worker(70, 53); g.setOrder(manual, { type: 'garrison', target: town.id }); g.setOrder(boarding, { type: 'board', target: 1 });
  const manualOrder = structuredClone(manual.order), boardOrder = structuredClone(boarding.order); update(g);
  assert.equal(later.shelter?.bell, town.id); assert.deepEqual(first.shelter, bookmark); assert.equal(manual.shelter, undefined); assert.deepEqual(manual.order, manualOrder); assert.equal(boarding.shelter, undefined); assert.deepEqual(boarding.order, boardOrder);
});

test('separate towns keep independent alarms and do not release another town when only one raid leaves', () => {
  const { g, town, worker, enemy } = field(); town.x = town.y = 25; const a = worker(29, 25); enemy.x = 34; enemy.y = 25;
  const other = g.addBuilding('townCenter', 2, 75, 75), b = worker(79, 75), second = g.addUnit('knight', 1, 84, 75); second.stance = 'noAttack'; g.rebuildGrid(); update(g);
  assert.equal(a.shelter?.bell, town.id); assert.equal(b.shelter?.bell, other.id); enemy.x = enemy.y = 5; g.state.time = 13; update(g);
  assert.equal(town.bellRinging, false); assert.equal(a.shelter, undefined); assert.equal(other.bellRinging, true); assert.equal(b.shelter?.bell, other.id); assert.deepEqual(Object.keys(g.state.ai.shelterUntil!), [String(other.id)]);
});

test('a blocked return survives saving and a renewed raid keeps those workers inside until another quiet interval', () => {
  const { g, town, worker, enemy } = field(), u = worker(); update(g); until(g, () => u.garrisonedIn === town.id);
  g.state.terrain.fill(2); g.rebuildGrid(); enemy.x = enemy.y = 5; g.state.time += 13; update(g);
  assert.equal(town.bellRinging, false); assert.equal(u.shelter?.returning, true); assert.ok(g.state.ai.shelterUntil);
  const r = Game.deserialize(g.serialize()); r.aiEnabled = false; r.state.opponentView.fog.fill(2); const w = r.get(u.id) as Unit, threat = r.get(enemy.id) as Unit; threat.x = 76.5; threat.y = 50.5; update(r);
  assert.equal((r.get(town.id) as Building).bellRinging, true); assert.equal(w.shelter?.returning, false);
  r.state.terrain.fill(0); r.rebuildGrid(); r.tick(.1); assert.equal(w.garrisonedIn, town.id);
  threat.x = threat.y = 5; r.state.time += 13; update(r); assert.equal(w.garrisonedIn, null); assert.equal(w.shelter, undefined); assert.equal(r.state.ai.shelterUntil, undefined);
});

test('AI alarms remain private, absent fields load, and malformed alarm records are rejected', () => {
  const { g, town, worker } = field(); worker(); assert.equal(Game.deserialize(g.serialize()).state.ai.shelterUntil, undefined); update(g);
  for (const viewer of [1, 2] as const) assert.equal(playerView(g.state, viewer).ai.shelterUntil, undefined);
  const raw = JSON.parse(g.serialize());
  for (const value of [null, [], 'alarm', { '-1': 4 }, { '1.5': 4 }, { [town.id]: -1 }, { [town.id]: '12' }, { [g.state.nextId]: 12 }, Object.fromEntries(Array.from({ length: 513 }, (_, i) => [i + 1, 12]))]) {
    const saved = structuredClone(raw); saved.ai.shelterUntil = value; assert.throws(() => Game.deserialize(JSON.stringify(saved)), /damaged/);
  }
});

test('manual bells and unrelated towns remain under their original control, and lost-town alarms are discarded', () => {
  const { g, town, human, worker } = field(), u = worker(); g.townBell(town.id, 2); update(g);
  assert.equal(town.bellRinging, true); assert.equal(g.state.ai.shelterUntil, undefined); assert.ok(u.shelter);
  g.state.ai.shelterUntil = { [human.id]: 0 }; human.bellRinging = true; update(g); assert.equal(human.bellRinging, true); assert.equal(g.state.ai.shelterUntil, undefined);
  g.state.ai.shelterUntil = { [town.id]: 12 }; town.hp = 0; update(g); assert.equal(g.state.ai.shelterUntil, undefined);
});
