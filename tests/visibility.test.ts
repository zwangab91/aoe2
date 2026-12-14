import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/game/engine';
import { hiddenBuildings, pointVisible, rememberBuildings } from '../src/game/visibility';

function field() {
  const g = new Game(803);
  g.state.ai.nextThink = g.state.ai.nextRaid = g.state.fogTimer = 1e9;
  g.state.units = []; g.state.nodes = []; g.state.terrain.fill(0); g.state.fog.fill(0);
  g.rebuildGrid(); return g;
}

test('exploration alone never reveals enemy construction, but scouting leaves a building silhouette', () => {
  const g = field(), tower = g.addBuilding('tower', 2, 44.5, 40.5);
  g.state.fog.fill(1); rememberBuildings(g.state);
  assert.equal(g.isVisible(tower), false); assert.deepEqual(hiddenBuildings(g.state), []);
  const scout = g.addUnit('villager', 1, 43, 40); g.updateFog();
  assert.equal(g.isSelectable(tower), true); assert.deepEqual(hiddenBuildings(g.state), []);
  scout.x = 20; scout.y = 20; g.updateFog();
  assert.equal(g.isSelectable(tower), false);
  assert.deepEqual(hiddenBuildings(g.state).map(b => b.id), [tower.id]);
});

test('hidden research, construction, gate changes and damage do not change the last observed appearance', () => {
  const g = field(), scout = g.addUnit('villager', 1, 43, 40);
  const tower = g.addBuilding('tower', 2, 44.5, 40.5, false), gate = g.addBuilding('gate', 2, 42, 40);
  tower.progress = .35; gate.gateOpen = true; g.updateFog();
  scout.x = 20; scout.y = 20; g.updateFog();
  const before = structuredClone(hiddenBuildings(g.state));
  g.completeResearch(2, 'castleAge'); g.completeResearch(2, 'guardTower'); g.completeResearch(2, 'fortifiedWall');
  tower.progress = 1; tower.hp = 50; gate.gateOpen = false; rememberBuildings(g.state);
  assert.deepEqual(hiddenBuildings(g.state), before);
  assert.equal('hp' in before[0], false); assert.equal('queue' in before[0], false); assert.equal('garrison' in before[0], false);
  scout.x = 43; scout.y = 40; g.updateFog();
  const refreshed = g.state.rememberedBuildings.find(b => b.id === tower.id)!;
  assert.equal(refreshed.progress, 1); assert.equal(refreshed.level, 1); assert.equal(refreshed.age, 3);
  assert.equal(g.state.rememberedBuildings.find(b => b.id === gate.id)!.gateOpen, false);
});

test('destroyed buildings remain remembered until their site is revisited, including across save/load', () => {
  const g = field(), scout = g.addUnit('villager', 1, 43, 40), house = g.addBuilding('house', 2, 44, 40);
  g.updateFog(); scout.x = 20; scout.y = 20; g.updateFog();
  g.state.buildings = g.state.buildings.filter(b => b.id !== house.id);
  const replacement = g.addBuilding('barracks', 2, house.x, house.y); g.rebuildGrid(); g.updateFog();
  assert.deepEqual(hiddenBuildings(g.state).map(b => b.id), [house.id]);
  const loaded = Game.deserialize(g.serialize());
  assert.deepEqual(hiddenBuildings(loaded.state), hiddenBuildings(g.state));
  const loadedScout = loaded.units(1)[0]; loadedScout.x = 43; loadedScout.y = 40; loaded.updateFog();
  assert.equal(loaded.state.rememberedBuildings.some(b => b.id === house.id), false);
  assert.equal(loaded.state.rememberedBuildings.some(b => b.id === replacement.id), true);
  loaded.state.buildings = loaded.state.buildings.filter(b => b.id !== replacement.id); loaded.updateFog();
  assert.equal(loaded.state.rememberedBuildings.some(b => b.id === replacement.id), false);
});

test('observed conversion removes an obsolete enemy silhouette and walls retain their observed connection shape', () => {
  const g = field(); g.state.fog.fill(2);
  const wall = g.addBuilding('wall', 2, 44.5, 40.5);
  g.addBuilding('wall', 2, 43.5, 40.5); const neighbor = g.addBuilding('wall', 2, 45.5, 40.5);
  rememberBuildings(g.state); assert.equal(g.state.rememberedBuildings.find(b => b.id === wall.id)!.shape, 1);
  g.state.fog.fill(1); g.state.buildings = g.state.buildings.filter(b => b.id !== neighbor.id); rememberBuildings(g.state);
  assert.equal(hiddenBuildings(g.state).find(b => b.id === wall.id)!.shape, 1);
  wall.owner = 1; rememberBuildings(g.state);
  assert.equal(g.state.rememberedBuildings.some(b => b.id === wall.id), false);
});

test('old saves do not invent observation history from explored ground or the hidden authoritative state', () => {
  const g = field(), tower = g.addBuilding('tower', 2, 44, 40);
  const old = JSON.parse(g.serialize()); old.version = 10; old.fog.fill(1); delete old.rememberedBuildings;
  const loaded = Game.deserialize(JSON.stringify(old)); assert.equal(loaded.state.version, 12);
  assert.equal(loaded.state.rememberedBuildings.some(b => b.id === tower.id), false);
  loaded.addUnit('villager', 1, 43, 40); loaded.updateFog();
  assert.equal(loaded.state.rememberedBuildings.some(b => b.id === tower.id), true);
});

test('save validation rejects corrupt memories and pursuit positions while accepting memories of removed entities', () => {
  const g = field(), tower = g.addBuilding('tower', 2, 44, 40);
  g.state.fog.fill(2); rememberBuildings(g.state); g.state.fog.fill(1);
  g.state.buildings = g.state.buildings.filter(b => b.id !== tower.id);
  const unit = g.addUnit('militia', 1, 30, 40); g.setOrder(unit, { type: 'attack', target: tower.id, lastSeen: { x: 44, y: 40 } });
  assert.doesNotThrow(() => Game.deserialize(g.serialize()));
  const invalid = [
    (s: any) => { s.rememberedBuildings = null; },
    (s: any) => { s.rememberedBuildings.push(s.rememberedBuildings[0]); },
    (s: any) => { s.rememberedBuildings[0].kind = '__proto__'; },
    (s: any) => { s.rememberedBuildings[0].x = -1; },
    (s: any) => { s.rememberedBuildings[0].owner = 1; },
    (s: any) => { s.rememberedBuildings[0].age = 5; },
    (s: any) => { s.rememberedBuildings[0].level = 3; },
    (s: any) => { s.rememberedBuildings[0].shape = 6; },
    (s: any) => { s.rememberedBuildings[0].progress = 2; },
    (s: any) => { s.rememberedBuildings[0].id = s.nextId; },
    (s: any) => { s.units[0].order.lastSeen.x = s.size; },
    (s: any) => { s.units[0].order.lastSeen = null; },
  ];
  for (const mutate of invalid) { const raw = JSON.parse(g.serialize()); mutate(raw); assert.throws(() => Game.deserialize(JSON.stringify(raw)), /damaged/); }
});

test('attack and conversion pursue a saved last seen position without following a hidden unit or learning its death', () => {
  for (const kind of ['archer', 'monk'] as const) for (const removed of [false, true]) {
    const g = field(), unit = g.addUnit(kind, 1, 40, 40), target = g.addUnit('villager', 2, 44, 40);
    target.stance = 'noAttack'; g.state.fog.fill(2); g.command([unit.id], target, target.id);
    assert.deepEqual(unit.order, { type: kind === 'monk' ? 'convert' : 'attack', target: target.id, lastSeen: { x: 44, y: 40 } });
    target.x = 70; target.y = 60; g.state.fog.fill(1);
    if (removed) g.state.units = g.state.units.filter(u => u.id !== target.id);
    const raw = JSON.parse(g.serialize());
    // Unknown point properties in imported saves cannot replace the order type.
    raw.units.find((u: any) => u.id === unit.id).order.lastSeen.type = 'idle';
    const loaded = Game.deserialize(JSON.stringify(raw)); loaded.state.fog.fill(1); loaded.tick(.1);
    assert.deepEqual(loaded.get(unit.id)!.entity === 'unit' && (loaded.get(unit.id) as any).order, { type: 'attackMove', x: 44, y: 40 });
    assert.equal(loaded.state.projectiles.length, 0);
  }
});

test('human units and defensive buildings cannot acquire or focus a target outside current sight', () => {
  const g = field(), archer = g.addUnit('archer', 1, 40, 40), tower = g.addBuilding('tower', 1, 40, 41), enemy = g.addUnit('villager', 2, 43, 40);
  enemy.stance = 'noAttack'; tower.attackTarget = enemy.id; g.state.fog.fill(1);
  g.tick(.1); assert.equal(tower.attackTarget, null); assert.equal(archer.attackWindup, null); assert.equal(g.state.projectiles.length, 0);
  g.state.fog.fill(2); g.tick(.1);
  assert.ok(g.state.projectiles.some(p => p.sourceId === tower.id)); assert.ok(archer.attackWindup);
});

test('fog bounds cannot wrap into a visible row and garrisoned or dead units cannot remain selected', () => {
  const g = field(); g.state.fog.fill(2);
  for (const point of [{ x: -1, y: 1 }, { x: 96, y: 0 }, { x: 0, y: 96 }, { x: NaN, y: 0 }]) assert.equal(pointVisible(g.state, point), false);
  const unit = g.addUnit('villager', 1, 40, 40); assert.equal(g.isSelectable(unit), true);
  unit.garrisonedIn = g.buildings(1)[0].id; assert.equal(g.isSelectable(unit), false);
  unit.garrisonedIn = null; unit.hp = 0; assert.equal(g.isSelectable(unit), false);
});
