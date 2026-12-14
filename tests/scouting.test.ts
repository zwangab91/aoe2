import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/game/engine';
import { updateAI } from '../src/game/opponent';
import { explorationLanding, explorationTarget, knownTargets, updateScout } from '../src/game/scouting';
import { rememberBuildings } from '../src/game/visibility';
import type { ResourceNode, Unit } from '../src/game/types';

function field() {
  const g = new Game(803, 'veteran');
  g.state.units = []; g.state.nodes = []; g.state.terrain.fill(0);
  g.state.ai.nextThink = g.state.ai.nextRaid = g.state.fogTimer = 1e9;
  g.state.players[2].resources = { food: 0, wood: 0, gold: 0, stone: 0 };
  g.state.fog.fill(0); g.state.opponentView.fog.fill(0); g.rebuildGrid(); g.updateFog(); return g;
}

test('each player reveals only its own sight and the opponent must explore resources and construction sites', () => {
  const g = field(), worker = g.addUnit('villager', 2, 42, 40);
  const gold: ResourceNode = { entity: 'resource', id: g.state.nextId++, kind: 'gold', resource: 'gold', amount: 800, variant: 0, x: 44.5, y: 40.5 };
  g.state.nodes.push(gold); g.rebuildGrid(); g.state.fog.fill(2);
  assert.equal(g.nearestResource(worker, 'gold'), undefined);
  g.state.players[2].resources.wood = 1000; assert.equal(g.canPlace('house', 45, 45, 2), 'Explore this area first.');
  g.state.fog.fill(0); g.updateFog();
  assert.equal(g.isExplored(gold, 1), false); assert.equal(g.isVisible(gold, 2), true); assert.equal(g.nearestResource(worker, 'gold')?.id, gold.id);
  worker.x = 45; worker.y = 45; g.updateFog(); worker.x = 60; worker.y = 60; g.updateFog();
  assert.equal(g.canPlace('house', 45, 45, 2), null);
});

test('opponent building observations survive hidden changes and saving without leaking into the human view', () => {
  const g = field(), scout = g.addUnit('scout', 2, 30, 40), house = g.addBuilding('house', 1, 32, 40);
  g.updateFog(); assert.ok(knownTargets(g).some(e => e.id === house.id));
  scout.x = 70; scout.y = 50; g.updateFog();
  const before = structuredClone(g.state.opponentView.buildings);
  g.state.buildings = g.state.buildings.filter(b => b.id !== house.id); g.completeResearch(1, 'castleAge'); g.updateFog();
  assert.deepEqual(g.state.opponentView.buildings, before);
  assert.equal(g.state.rememberedBuildings.some(b => b.id === house.id), false);
  const loaded = Game.deserialize(g.serialize()); assert.deepEqual(loaded.state.opponentView.buildings, before);
  const ls = loaded.get(scout.id) as Unit; ls.x = 30; ls.y = 40; loaded.updateFog();
  assert.equal(knownTargets(loaded).some(e => e.id === house.id), false);
});

test('scout destinations use explored frontiers and are unchanged by unseen enemy relocation', () => {
  const g = field(), scout = g.addUnit('scout', 2, 75, 50); g.updateFog();
  const first = explorationTarget(g, scout); assert.ok(first); assert.equal(g.isExplored(first, 2), true); assert.equal(g.canReach(scout, first), true);
  const town = g.buildings(1)[0]; town.x = 8; town.y = 12; g.addUnit('knight', 1, 12, 10); g.rebuildGrid();
  assert.deepEqual(explorationTarget(g, scout), first); assert.deepEqual(knownTargets(g), []);
  const discovered = g.state.opponentView.fog.filter(Boolean).length;
  for (let i = 0; i < 500; i++) { if (i % 30 === 0) updateScout(g); g.tick(.1); if (i % 4 === 0) g.updateFog(); }
  assert.ok(g.state.opponentView.fog.filter(Boolean).length > discovered + 100);
  assert.equal(g.state.ai.scout, scout.id);
});

test('land scouts open new territory on all five supported map families', () => {
  for (const map of ['arabia', 'blackForest', 'rivers', 'islands', 'coastal'] as const) {
    const g = new Game(53, 'standard', { map }); g.state.ai.nextThink = g.state.ai.nextRaid = 1e9;
    const before = g.state.opponentView.fog.filter(Boolean).length;
    for (let i = 0; i < 400; i++) { if (i % 30 === 0) updateScout(g); g.tick(.1); }
    assert.ok(g.state.opponentView.fog.filter(Boolean).length > before + 50, map);
  }
});

test('raids use a remembered location after hidden relocation and do not announce an unseen army', () => {
  const g = field(), town = g.buildings(1)[0], scout = g.addUnit('scout', 2, 42, 40);
  town.x = 40; town.y = 40; g.rebuildGrid(); g.updateFog();
  scout.x = 74; scout.y = 48; g.updateFog(); town.x = 10; town.y = 12; g.rebuildGrid();
  const soldiers = Array.from({ length: 6 }, (_, i) => g.addUnit('knight', 2, 70 + i % 3, 51 + Math.floor(i / 3)));
  g.updateFog(); g.state.ai.nextRaid = 0; updateAI(g);
  assert.equal(g.state.ai.raids, 1);
  for (const unit of soldiers) {
    assert.equal(unit.order.type, 'attackMove');
    if (unit.order.type === 'attackMove') { assert.ok(Math.abs(unit.order.x - 40) <= 3 && Math.abs(unit.order.y - 40) <= 3); assert.equal(g.canReach(unit, unit.order), true); }
  }
  assert.equal(g.state.events.some(e => e.text === 'An enemy war party is advancing.'), false);
});

test('an army without enemy intelligence scouts instead of receiving the hidden Town Center coordinates', () => {
  const g = field(); const soldiers = Array.from({ length: 7 }, (_, i) => g.addUnit('knight', 2, 70 + i % 3, 51 + Math.floor(i / 3)));
  g.updateFog(); const town = g.buildings(1)[0]; g.state.ai.nextRaid = 0; updateAI(g);
  assert.equal(g.state.ai.raids, 0); assert.deepEqual(knownTargets(g), []);
  assert.ok(soldiers.some(u => u.order.type === 'attackMove'));
  for (const u of soldiers) if (u.order.type === 'attackMove' || u.order.type === 'move') {
    assert.notDeepEqual({ x: u.order.x, y: u.order.y }, { x: town.x, y: town.y });
    assert.equal(g.isExplored(u.order, 2), true);
  }
});

test('opponent combat loses a target at its last observed position and never acquires unseen enemies', () => {
  const g = field(), archer = g.addUnit('archer', 2, 40, 40), target = g.addUnit('villager', 1, 43, 40), tower = g.addBuilding('tower', 2, 40, 41);
  target.stance = 'noAttack'; g.state.opponentView.fog.fill(0); tower.attackTarget = target.id;
  g.tick(.1); assert.equal(archer.attackWindup, null); assert.equal(tower.attackTarget, null); assert.equal(g.state.projectiles.length, 0);
  g.updateFog(); g.setOrder(archer, { type: 'attack', target: target.id });
  target.x = 10; target.y = 10; g.state.opponentView.fog.fill(1); g.tick(.1);
  assert.deepEqual(archer.order, { type: 'attackMove', x: 43, y: 40 });
});

test('scouting landings require a discovered shore and do not read a hidden enemy base', () => {
  const g = new Game(53, 'standard', { map: 'islands' });
  const home = g.buildings(2)[0], point = g.openPoint({ x: 52, y: 48 }, 2, 'water'), ship = g.addUnit('transportShip', 2, point.x, point.y);
  g.updateFog(); assert.equal(explorationLanding(g, ship, home), null);
  // The ship discovers a shore, without needing to see the inland Town Center.
  const coast = g.landingPoint(ship, g.buildings(1)[0])!; Object.assign(ship, coast.water); g.updateFog();
  const destination = explorationLanding(g, ship, home); assert.ok(destination); assert.equal(g.isExplored(destination, 2), true);
  const town = g.buildings(1)[0]; town.x = 10; town.y = 10; g.rebuildGrid();
  assert.deepEqual(explorationLanding(g, ship, home), destination);
});

test('transport scouting skips islands already covered by a landed party and continues to an unserved discovered shore', () => {
  const g = field(); g.state.buildings = []; g.state.terrain.fill(2); g.state.opponentView.fog.fill(2);
  for (const [left, top, width] of [[70, 70, 15], [45, 20, 6], [15, 20, 6]]) for (let y = top; y < top + width; y++) for (let x = left; x < left + width; x++) g.state.terrain[y * g.state.size + x] = 0;
  g.rebuildGrid(); const home = { x: 76.5, y: 76.5 }, ship = g.addUnit('transportShip', 2, 50.5, 26.5);
  const first = explorationLanding(g, ship, home)!; assert.ok(first.x >= 45 && first.x <= 51);
  const scout = g.addUnit('scout', 2, first.x, first.y);
  const next = explorationLanding(g, ship, home)!; assert.ok(next.x >= 15 && next.x <= 21, 'the next party explores the other discovered island');
  scout.garrisonedIn = ship.id; ship.cargo = [scout.id]; assert.deepEqual(explorationLanding(g, ship, home), first, 'passengers cannot scout land');
  scout.garrisonedIn = null; ship.cargo = []; scout.hp = 0;
  g.addUnit('knight', 1, first.x, first.y); g.addUnit('villager', 2, first.x, first.y);
  assert.deepEqual(explorationLanding(g, ship, home), first, 'dead scouts, workers and enemy units do not cover a scouting destination');
  scout.hp = scout.maxHp;
  for (let y = 20; y < 26; y++) for (let x = 15; x < 21; x++) g.state.opponentView.fog[y * g.state.size + x] = 0;
  assert.equal(explorationLanding(g, ship, home), null, 'an undiscovered island is not a landing objective');
});

test('schema 12 migrates AI knowledge conservatively and validates its independent map, memories and scout', () => {
  const g = field(); const raw = JSON.parse(g.serialize()); raw.version = 11; delete raw.opponentView; delete raw.ai.scout;
  const old = Game.deserialize(JSON.stringify(raw)); assert.equal(old.state.version, 12); assert.deepEqual(knownTargets(old), []); assert.equal(old.state.ai.scout, null);
  g.state.opponentView.fog.fill(2); rememberBuildings(g.state, 2);
  for (const change of [
    (s: any) => { s.opponentView.fog.pop(); },
    (s: any) => { s.opponentView.fog[0] = 3; },
    (s: any) => { s.opponentView.buildings[0].owner = 2; },
    (s: any) => { s.opponentView.buildings.push(s.opponentView.buildings[0]); },
    (s: any) => { s.ai.scout = s.nextId; },
    (s: any) => { s.ai.scout = -1; },
  ]) { const bad = JSON.parse(g.serialize()); change(bad); assert.throws(() => Game.deserialize(JSON.stringify(bad)), /damaged/); }
});
