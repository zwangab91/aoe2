import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/game/engine';
import { playerView } from '../src/network/view';
import { rememberBuildings } from '../src/game/visibility';
import { unitStats } from '../src/game/rules';
import type { Projectile } from '../src/game/types';

function field() {
  const g = new Game(803); g.aiEnabled = false; g.state.units = []; g.state.nodes = [];
  g.state.terrain.fill(0); g.state.fog.fill(0); g.state.opponentView.fog.fill(0); g.state.fogTimer = 1e9; g.rebuildGrid(); return g;
}
const reveal = (fog: number[], size: number, x: number, y: number, value = 2) => { fog[Math.floor(y) * size + Math.floor(x)] = value; };

test('each seat receives itself as local owner one, its own fog and no unseen enemy entities', () => {
  const g = new Game(803), original = g.serialize(), first = playerView(g.state, 1), second = playerView(g.state, 2);
  assert.deepEqual(first.units.map(u => u.id), g.units(1).map(u => u.id)); assert.deepEqual(second.units.map(u => u.id), g.units(2).map(u => u.id));
  assert.ok(second.units.every(u => u.owner === 1)); assert.ok(second.buildings.every(b => b.owner === 1));
  assert.deepEqual(second.fog, g.state.opponentView.fog); assert.deepEqual(first.fog, g.state.fog);
  assert.equal(second.players[1].civilization, 'franks'); assert.equal(second.players[2].civilization, 'britons');
  assert.ok(second.opponentView.fog.every(v => v === 0)); assert.deepEqual(second.opponentView.buildings, []);
  second.units[0].x = 0; second.fog.fill(2); second.players[1].resources.gold = 999999; assert.equal(g.serialize(), original, 'projection does not share authority state');
});

test('hidden buildings retain only this viewer’s observed appearance through enemy upgrades or destruction', () => {
  const g = field(), tower = g.addBuilding('tower', 1, 40, 40); g.state.players[1].age = 3;
  reveal(g.state.opponentView.fog, g.state.size, 40, 40); rememberBuildings(g.state, 2);
  reveal(g.state.opponentView.fog, g.state.size, 40, 40, 1); g.completeResearch(1, 'imperialAge'); g.completeResearch(1, 'keep');
  const view = playerView(g.state, 2), memory = view.rememberedBuildings.find(m => m.id === tower.id)!;
  assert.equal(view.buildings.some(b => b.id === tower.id), false); assert.equal(memory.owner, 2); assert.equal(memory.age, 3); assert.equal(memory.level, 0);
  assert.ok(!view.players[2].techs.includes('keep')); tower.hp = 0; assert.deepEqual(playerView(g.state, 2).rememberedBuildings, view.rememberedBuildings);
});

test('visible enemy stats and architecture stay accurate while stockpiles, queues, cargo, research and routes are withheld', () => {
  const g = field(), soldier = g.addUnit('militia', 1, 40.5, 40.5), tower = g.addBuilding('tower', 1, 43, 40);
  g.completeResearch(1, 'forging'); g.completeResearch(1, 'keep'); g.completeResearch(1, 'loom'); g.completeResearch(1, 'wheelbarrow');
  soldier.path = [{ x: 41.5, y: 40.5 }, { x: 80, y: 80 }]; soldier.anchor = { x: 80, y: 80 }; soldier.orders = [{ type: 'move', x: 80, y: 80 }]; soldier.order = { type: 'move', x: 80, y: 80 }; soldier.autoCombat = true;
  tower.rally = { x: 80, y: 80 }; tower.queue.push({ type: 'tech', kind: 'guardTower', elapsed: 1, duration: 10, paidCost: { wood: 1 } }); g.state.players[1].research.push('guardTower');
  reveal(g.state.opponentView.fog, g.state.size, 40.5, 40.5); reveal(g.state.opponentView.fog, g.state.size, 43, 40);
  const view = playerView(g.state, 2), shown = view.units.find(u => u.id === soldier.id)!, shownTower = view.buildings.find(b => b.id === tower.id)!;
  assert.equal(shown.owner, 2); assert.equal(shown.observedCombat!.attack, unitStats('militia', g.state.players[1]).attack);
  assert.deepEqual(shown.orders, []); assert.deepEqual(shown.order, { type: 'idle' }); assert.deepEqual(shown.anchor, { x: 40.5, y: 40.5 });
  assert.equal(shown.path.length, 1); assert.ok(shown.path[0].x < 41); assert.equal(shown.attackWindup, null);
  assert.equal(shown.autoCombat, undefined); assert.equal(playerView(g.state, 1).units.find(u => u.id === soldier.id)!.autoCombat, true);
  assert.deepEqual(shownTower.queue, []); assert.equal(shownTower.rally, null); assert.equal(shownTower.paidCost, undefined);
  assert.deepEqual(view.players[2].resources, { food: 0, wood: 0, gold: 0, stone: 0 }); assert.deepEqual(view.players[2].research, []); assert.deepEqual(view.players[2].techs, ['keep']);
});

test('enemy occupants are omitted while owned cargo and relic references remain intact', () => {
  const g = field(), enemyTown = g.addBuilding('townCenter', 1, 40, 40), enemy = g.addUnit('villager', 1, 40, 40), ownTown = g.addBuilding('monastery', 2, 60, 60), own = g.addUnit('monk', 2, 60, 60);
  enemyTown.garrison = [enemy.id]; enemy.garrisonedIn = enemyTown.id; ownTown.garrison = [own.id]; own.garrisonedIn = ownTown.id;
  const relic = { entity: 'resource' as const, id: g.state.nextId++, kind: 'relic' as const, resource: 'gold' as const, x: 20, y: 20, amount: 0, variant: 0 }; g.state.nodes.push(relic); ownTown.relics = [relic.id];
  reveal(g.state.opponentView.fog, g.state.size, 40, 40); const view = playerView(g.state, 2);
  assert.ok(!view.units.some(u => u.id === enemy.id)); assert.deepEqual(view.buildings.find(b => b.id === enemyTown.id)!.garrison, []);
  assert.deepEqual(view.buildings.find(b => b.id === ownTown.id)!.garrison, [own.id]); assert.equal(view.units.find(u => u.id === own.id)!.garrisonedIn, ownTown.id);
  assert.ok(view.nodes.some(n => n.id === relic.id));
});

test('events are owned, keep monotonic event IDs and contain no accidental entity state', () => {
  const g = field(), u = g.addUnit('villager', 2, 40, 40); g.state.events = []; const next = g.state.eventId;
  g.notify('Private training', 'success', u, 2); g.notify('Private research', 'success', undefined, 1);
  assert.equal(g.state.events[0].id, next); assert.equal(g.state.events[1].id, next + 1);
  assert.deepEqual(Object.keys(g.state.events[0]).sort(), ['id', 'owner', 'text', 'time', 'type', 'x', 'y']);
  assert.deepEqual(playerView(g.state, 2).events.map(e => e.text), ['Private training']); assert.equal(playerView(g.state, 2).events[0].owner, 1);
  assert.deepEqual(playerView(g.state, 1).events.map(e => e.text), ['Private research']);
  const legacy = JSON.parse(g.serialize()); delete legacy.events[0].owner; assert.doesNotThrow(() => Game.deserialize(JSON.stringify(legacy)));
  legacy.events[0].owner = 3; assert.throws(() => Game.deserialize(JSON.stringify(legacy)), /damaged/);
});

test('results are reversed for the second seat and offline saves discard display stat overrides', () => {
  const g = new Game(803); g.resign(1); assert.equal(playerView(g.state, 1).status, 'defeat'); assert.equal(playerView(g.state, 2).status, 'victory');
  assert.match(playerView(g.state, 2).events.at(-1)!.text, /Victory/);
  const raw = JSON.parse(new Game(803).serialize()); raw.units[0].observedCombat = { attack: '<b>999</b>' }; raw.buildings[0].observedCombat = { armor: 999 };
  const loaded = Game.deserialize(JSON.stringify(raw)); assert.equal(loaded.state.units[0].observedCombat, undefined); assert.equal(loaded.state.buildings[0].observedCombat, undefined);
});

test('hidden enemy flight endpoints and effects are not sent with visible world snapshots', () => {
  const g = field(); const shot: Projectile = { id: g.state.nextId++, owner: 1, sourceId: 1, target: null, x: 40, y: 40, tx: 45, ty: 40, duration: 1, elapsed: .3, attacks: { 3: 4 }, radius: .1, blastRadius: 0, splashAllies: false, splashScale: 1, ground: false, volley: 1, hitIds: null, visual: 'arrow', arc: .05 };
  g.state.projectiles.push(shot); g.state.effects.push({ kind: 'hit', x: 45, y: 40, life: .2, maxLife: .2, owner: 1 });
  reveal(g.state.opponentView.fog, g.state.size, 40, 40);
  assert.equal(playerView(g.state, 2).projectiles.length, 0); assert.equal(playerView(g.state, 2).effects.length, 0); assert.equal(playerView(g.state, 1).projectiles.length, 1);
  reveal(g.state.opponentView.fog, g.state.size, 45, 40); const view = playerView(g.state, 2); assert.equal(view.projectiles.length, 1); assert.equal(view.projectiles[0].owner, 2); assert.equal(view.effects.length, 1);
});
