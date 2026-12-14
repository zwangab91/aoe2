import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game } from '../src/game/engine';
import { BUILDINGS, CIVILIZATIONS } from '../src/game/data';
import { buildingRequirement } from '../src/game/rules';
import { NOMAD_RESOURCES } from '../src/game/nomad';
import { findPath } from '../src/game/pathfinding';
import { playerView } from '../src/network/view';
import { roomSettings } from '../server/rooms';
import { DEFAULT_ROOM_SETTINGS } from '../src/network/protocol';
import type { Building, Civilization, Owner } from '../src/game/types';

const ref = JSON.parse(readFileSync(new URL('./fixtures/de-nomad-reference.json', import.meta.url), 'utf8'));
const step = (g: Game, seconds: number) => { for (let i = 0; i < Math.round(seconds * 10); i++) g.tick(.1); };
function field(owner: Owner = 1) {
  const g = new Game(803, 'standard', { map: 'nomad' }); g.aiEnabled = false; g.state.ai.nextThink = g.state.ai.nextRaid = g.state.fogTimer = 1e9;
  g.state.nodes = []; g.state.terrain.fill(0); g.state.fog.fill(2); g.state.opponentView.fog.fill(2);
  for (const [i, u] of g.units(owner).entries()) { u.x = 41.5 + i; u.y = 46.5; }
  g.rebuildGrid(); return g;
}
function place(g: Game, owner: Owner = 1) { const b = g.place('townCenter', 44, 44, g.units(owner).map(u => u.id), owner); assert.notEqual(typeof b, 'string'); return b as Building; }

test('Nomad uses the scoped RMS starting allowance and deterministic scattered workers without a prefabricated town or military scout', () => {
  assert.deepEqual(NOMAD_RESOURCES, ref.opening.extraResources); assert.deepEqual(BUILDINGS.townCenter.cost, { stone: NOMAD_RESOURCES.stone, wood: NOMAD_RESOURCES.wood });
  for (const civilization of Object.keys(CIVILIZATIONS) as Civilization[]) {
    const g = new Game(803, 'standard', { map: 'nomad', civilization, enemyCivilization: civilization });
    for (const owner of [1, 2] as const) {
      assert.equal(g.buildings(owner).length, 0); assert.deepEqual(g.units(owner).map(u => u.kind), ['villager', 'villager', 'villager']);
      assert.deepEqual(g.state.players[owner].resources, { ...ref.opening.standardResources, wood: civilization === 'huns' ? 375 : 475, gold: civilization === 'aztecs' ? 150 : 100 });
      assert.equal(g.capacity(owner), civilization === 'huns' ? 200 : 0);
      for (const a of g.units(owner)) for (const b of g.units(owner)) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 8);
    }
    assert.deepEqual(Game.deserialize(g.serialize()).state.players, g.state.players);
  }
  for (const seed of [1, 53, 803, 999999]) {
    const a = new Game(seed, 'standard', { map: 'nomad' }), b = new Game(seed, 'standard', { map: 'nomad' }); assert.equal(a.serialize(), b.serialize());
    for (const u of a.state.units) { assert.equal(a.blocked[Math.floor(u.y) * a.state.size + Math.floor(u.x)], 0); assert.ok(findPath(a.state.size, a.blocked, u, a.units(u.owner === 1 ? 2 : 1)[0], 1).length > 0); }
    assert.ok(a.state.terrain.includes(2)); assert.ok(a.state.nodes.some(n => n.kind === 'deepFish')); assert.equal(a.state.nodes.filter(n => n.kind === 'relic').length, 5);
  }
  assert.notDeepEqual(new Game(1, 'standard', { map: 'nomad' }).state.terrain, new Game(53, 'standard', { map: 'nomad' }).state.terrain);
});

test('Nomad cannot be combined with settlement presets, Regicide, Death Match or immediate Strongholds defeat', () => {
  const g = new Game(803, 'standard', { map: 'nomad', start: 'settlement', victory: 'strongholds' }); assert.equal(g.state.options.start, 'standard'); assert.equal(g.state.options.victory, 'conquest'); step(g, 1); assert.equal(g.state.status, 'playing');
  for (const mode of ['deathMatch', 'regicide'] as const) { const copy = new Game(803, 'standard', { map: 'nomad', mode }); assert.equal(copy.state.options.map, 'arabia'); assert.ok(copy.buildings(1).some(b => b.kind === 'townCenter')); assert.throws(() => roomSettings({ ...DEFAULT_ROOM_SETTINGS, mode, map: 'nomad' }), /Nomad requires Random Map/); }
  assert.equal(roomSettings({ ...DEFAULT_ROOM_SETTINGS, map: 'nomad' }).map, 'nomad');
  for (const edit of [{ start: 'settlement' }, { mode: 'regicide' }, { mode: 'deathMatch' }, { victory: 'strongholds' }]) { const s = JSON.parse(g.serialize()); Object.assign(s.options, edit); assert.throws(() => Game.deserialize(JSON.stringify(s))); }
});

test('both owners can pay for an initial Town Center, preserve partial construction and recruit in Dark Age without unlocking extra Town Centers', () => {
  for (const owner of [1, 2] as const) {
    let g = field(owner); const b = place(g, owner); assert.deepEqual(g.state.players[owner].resources, { food: 200, wood: 200, gold: 100, stone: 200 });
    assert.equal(g.capacity(owner), 0); assert.match(buildingRequirement('townCenter', owner, g.state)!, /Castle Age/); step(g, 20); assert.ok(b.progress > 0 && b.progress < 1);
    const progress = b.progress, orders = g.units(owner).map(u => u.order); g = Game.deserialize(g.serialize()); g.aiEnabled = false; assert.equal((g.get(b.id) as Building).progress, progress); assert.deepEqual(g.units(owner).map(u => u.order), orders);
    step(g, 120); const town = g.get(b.id) as Building; assert.equal(town.progress, 1); assert.equal(g.capacity(owner), 5); assert.equal(g.train(town.id, 'villager', owner), null); step(g, 26); assert.equal(g.population(owner), 4); assert.equal(g.state.players[owner].resources.food, 150);
    g.completeResearch(owner, 'castleAge'); assert.equal(buildingRequirement('townCenter', owner, g.state), null);
  }
});

test('cancelling a first foundation refunds only remaining work and permits one replacement, including after saving', () => {
  let g = field(); const b = place(g); step(g, 10); const refund = 1 - b.progress, before = { ...g.state.players[1].resources }; g.deleteEntity(b.id);
  assert.ok(Math.abs(g.state.players[1].resources.wood - before.wood - 275 * refund) < 1e-7); assert.ok(Math.abs(g.state.players[1].resources.stone - before.stone - 100 * refund) < 1e-7);
  step(g, .1); g = Game.deserialize(g.serialize()); g.aiEnabled = false; assert.equal(buildingRequirement('townCenter', 1, g.state), null); const replacement = place(g); assert.notEqual(replacement.id, b.id); assert.match(buildingRequirement('townCenter', 1, g.state)!, /Castle Age/);
});

test('a destroyed Town Center can be rebuilt before Castle Age on ordinary maps while another living foundation still blocks extra centers', () => {
  for (const age of [1, 2] as const) for (const owner of [1, 2] as const) {
    const g = field(owner); g.state.options.map = 'arabia'; g.state.players[owner].age = age; const old = g.addBuilding('townCenter', owner, 20, 20); g.rebuildGrid(); assert.match(buildingRequirement('townCenter', owner, g.state)!, /Castle Age/);
    old.hp = 0; step(g, .1); assert.equal(buildingRequirement('townCenter', owner, g.state), null); const rebuilt = place(g, owner); assert.match(buildingRequirement('townCenter', owner, g.state)!, /Castle Age/); assert.equal(rebuilt.progress, 0);
  }
});

test('an early Town Center still requires explored clear land, sufficient resources and the acting player’s visibility', () => {
  const g = field(); const stock = { ...g.state.players[1].resources }; g.state.fog.fill(0); assert.equal(g.place('townCenter', 44, 44, g.units(1).map(u => u.id)), 'Explore this area first.'); assert.deepEqual(g.state.players[1].resources, stock);
  g.state.fog.fill(2); g.state.players[1].resources.wood = 274; assert.equal(g.canPlace('townCenter', 44, 44), 'Not enough resources.'); g.state.players[1].resources.wood = 475;
  g.state.terrain[44 * g.state.size + 44] = 2; g.rebuildGrid(); assert.equal(g.canPlace('townCenter', 44, 44), 'This site is obstructed.');
  const view = playerView(new Game(803, 'standard', { map: 'nomad' }).state, 2); assert.deepEqual(view.buildings, []); assert.equal(view.units.length, 3); assert.equal(view.players[2].resources.wood, 0); assert.ok(view.fog.some(t => t === 0));
});

test('AI explores and assembles scattered workers, finishes a paid Nomad town and grows its workforce across seeds and housing rules', () => {
  for (const [seed, civilization] of [[1, 'britons'], [53, 'huns'], [803, 'franks'], [999999, 'aztecs']] as const) {
    const g = new Game(seed, 'standard', { map: 'nomad', enemyCivilization: civilization });
    for (let i = 0; i < 2500 && !g.buildings(2).some(b => b.kind === 'townCenter' && b.progress === 1); i++) g.tick(.1);
    assert.ok(g.buildings(2).some(b => b.kind === 'townCenter' && b.progress === 1), `${seed} ${civilization}`); assert.equal(g.state.players[2].age, 1); step(g, 80); assert.ok(g.units(2).filter(u => u.kind === 'villager').length > 3, `${seed} population grows`); assert.equal(g.state.status, 'playing');
  }
});
