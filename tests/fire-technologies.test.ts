import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game } from '../src/game/engine';
import { CIVILIZATIONS, TECHS } from '../src/game/data';
import { attackDamage, classDamage, combatStats, techRequirement, unitStats } from '../src/game/rules';
import { isFireShip, SIPHON_BURST, SINKING_BLAST, unitCharge } from '../src/game/naval-fire';
import { playerView } from '../src/network/view';
import { updateAI } from '../src/game/opponent';
import type { Civilization, Owner, Tech, Unit, UnitKind } from '../src/game/types';

const reference = JSON.parse(readFileSync(new URL('./fixtures/de-fire-technology-reference.json', import.meta.url), 'utf8'));
const step = (g: Game, seconds: number) => { for (let i = 0; i < Math.round(seconds * 10); i++) g.tick(.1); };
function field(owner: Owner = 1, civilization: Civilization = 'goths') {
  const g = new Game(803, 'standard', { map: 'islands' }); g.aiEnabled = false;
  g.state.units = []; g.state.buildings = []; g.state.nodes = []; g.state.terrain.fill(2); g.state.fog.fill(2); g.state.opponentView.fog.fill(2);
  g.state.fogTimer = g.state.ai.nextThink = g.state.ai.nextRaid = 1e9;
  for (const seat of [1, 2] as const) { g.state.players[seat].age = 4; g.state.players[seat].resources = { food: 10000, wood: 10000, gold: 10000, stone: 10000 }; }
  g.state.players[owner].civilization = civilization;
  g.addBuilding('townCenter', 1, 10, 10); g.addBuilding('townCenter', 2, 85, 85);
  const university = g.addBuilding('university', owner, 18, 18); g.rebuildGrid();
  return { g, owner, p: g.state.players[owner], university };
}
function unit(g: Game, kind: UnitKind, owner: Owner, x: number, y: number) {
  const u = g.addUnit(kind, owner, x, y); u.stance = 'noAttack'; return u;
}
function until(g: Game, predicate: () => boolean, seconds = 60) {
  for (let i = 0; i < seconds * 10 && !predicate(); i++) g.tick(.1);
  assert.ok(predicate(), 'expected combat or research outcome');
}

test('both research records and all nine civilization restrictions match the pinned current tree', () => {
  for (const civilization of Object.keys(CIVILIZATIONS) as Civilization[]) {
    const { g, p } = field(1, civilization);
    for (const kind of ['siphons', 'incendiaries'] as const) {
      const r = reference.techs[kind], node = reference.trees[civilization].nodes.find((n: any) => n.node_id === r.ID), d = TECHS[kind];
      assert.deepEqual(d.cost, Object.fromEntries(Object.entries(r.Cost).map(([k, v]) => [k.toLowerCase(), v])));
      assert.equal(d.time, r.ResearchTime); assert.equal(d.age, node.age_id); assert.equal(node.building_id, 209); assert.equal(d.building, 'university');
      p.techs = kind === 'incendiaries' ? ['siphons'] : [];
      assert.equal(techRequirement(kind, 1, g.state) === 'Unavailable to this civilization.', node.node_status === 'NotAvailable', `${civilization}/${kind}`);
    }
  }
  assert.deepEqual(TECHS.incendiaries.requires, ['siphons']);
  assert.deepEqual(SIPHON_BURST.attacks, reference.reportedEffects.siphons.projectile.attacks);
  assert.equal(SIPHON_BURST.rechargeTime, 1 / reference.fireShips['529'].RechargeRate);
  assert.deepEqual(SINKING_BLAST.attacks, reference.reportedEffects.incendiaries.payload.attacks);
  assert.equal(SINKING_BLAST.radius, reference.reportedEffects.incendiaries.payload.blastRadius);
});

test('paid University research enforces age and prerequisite, survives saving, and grants charge to existing and future Fire Ships', () => {
  for (const owner of [1, 2] as const) {
    const { g, p, university } = field(owner), ship = unit(g, 'fireGalley', owner, 40.5, 40.5); ship.hp = 70;
    p.age = 2; assert.match(g.research(university.id, 'siphons', owner)!, /Castle Age/); p.age = 4;
    assert.match(g.research(university.id, 'incendiaries', owner)!, /Siphons/);
    assert.equal(g.research(university.id, 'siphons', owner), null); assert.deepEqual(p.resources, { food: 9900, wood: 10000, gold: 9825, stone: 10000 });
    step(g, 20); const loaded = Game.deserialize(g.serialize()); step(loaded, 25.1);
    const first = loaded.get(ship.id) as Unit; assert.equal(first.charge, 1); assert.equal(first.hp, 70); assert.equal(first.kind, 'fireGalley');
    assert.ok(loaded.state.players[owner].techs.includes('siphons')); assert.equal(loaded.research(university.id, 'incendiaries', owner), null);
    const next = unit(loaded, 'fireShip', owner, 45.5, 40.5); assert.equal(next.charge, 1);
    step(loaded, 50.1); assert.ok(loaded.state.players[owner].techs.includes('incendiaries'));
    assert.deepEqual(loaded.state.players[owner].resources, { food: 9700, wood: 10000, gold: 9500, stone: 10000 });
  }
});

test('a charge launches one persistent explosive projectile, preserves normal damage and applies armor-based enemy splash', () => {
  for (const owner of [1, 2] as const) {
    const { g, p } = field(owner), enemy: Owner = owner === 1 ? 2 : 1;
    g.completeResearch(owner, 'siphons'); const source = unit(g, 'fireShip', owner, 40.5, 40.5);
    const target = unit(g, 'fishingShip', enemy, 42.5, 40.5), neighbor = unit(g, 'fishingShip', enemy, 42.6, 40.8), friend = unit(g, 'fishingShip', owner, 42.3, 40.8), distant = unit(g, 'fishingShip', enemy, 46.5, 40.5);
    const normal = attackDamage(source, target, g.state), blast = classDamage(SIPHON_BURST.attacks, combatStats(target, g.state.players[enemy]).armors);
    g.command([source.id], target, target.id, false, false, undefined, owner); g.tick(.1); g.setOrder(source, { type: 'idle' });
    assert.equal(source.charge, 0); assert.equal(g.state.projectiles.length, 1); assert.equal(target.hp, target.maxHp - normal);
    assert.equal(neighbor.hp, neighbor.maxHp); assert.equal(g.state.projectiles[0].visual, 'fire');
    g.updateFog(); const loaded = Game.deserialize(g.serialize());
    for (let i = 0; i < 12; i++) {
      g.tick(.1); loaded.tick(.1);
      // Loading deliberately clears short-lived visual cues, not flying shots.
      const { effects: originalEffects, ...original } = g.state, { effects: restoredEffects, ...restored } = loaded.state;
      for (const key of Object.keys(original) as (keyof typeof original)[]) assert.deepEqual(restored[key], original[key], key);
    }
    assert.deepEqual(loaded.state, g.state);
    assert.equal(g.state.projectiles.length, 0); assert.equal(target.hp, target.maxHp - normal - blast); assert.equal(neighbor.hp, neighbor.maxHp - blast);
    assert.equal(friend.hp, friend.maxHp); assert.equal(distant.hp, distant.maxHp); assert.ok(source.charge! > 0 && source.charge! < 1);
    assert.equal(unitCharge(source.kind, p)!.maximum, 1);
  }
});

test('all Fire Ship tiers retain charge against buildings and refill a spent gauge after 25 simulation seconds', () => {
  for (const kind of ['fireGalley', 'fireShip', 'fastFireShip'] as const) {
    const { g } = field(); g.completeResearch(1, 'siphons'); const source = unit(g, kind, 1, 40.5, 40.5), dock = g.addBuilding('dock', 2, 43.5, 40.5);
    g.rebuildGrid(); g.command([source.id], dock, dock.id); step(g, 2);
    assert.ok(dock.hp < dock.maxHp); assert.equal(source.charge, 1); assert.equal(g.state.projectiles.length, 0);
    g.setOrder(source, { type: 'idle' }); source.charge = 0; step(g, 24.9); assert.ok(source.charge < 1); step(g, .1); assert.equal(source.charge, 1);
  }
});

test('ship upgrades and Greek Fire retain a partial gauge without changing its bonus projectile or recharge rate', () => {
  const { g, p } = field(1, 'byzantines'); g.completeResearch(1, 'siphons'); const u = unit(g, 'fireGalley', 1, 40.5, 40.5); u.charge = .4; u.hp = 80;
  g.setOrder(u, { type: 'move', x: 60, y: 60 }); const order = { ...u.order };
  g.completeResearch(1, 'warGalley'); assert.equal(u.kind, 'fireShip'); assert.equal(u.charge, .4); assert.equal(u.hp, 90); assert.deepEqual(u.order, order);
  g.completeResearch(1, 'galleon'); assert.equal(u.kind, 'fastFireShip'); assert.equal(u.charge, .4); assert.equal(u.hp, 110);
  const range = unitStats(u.kind, p).range; g.completeResearch(1, 'greekFire'); assert.equal(unitStats(u.kind, p).range, range + 1);
  step(g, 5); assert.ok(Math.abs(u.charge! - .6) < 1e-9); assert.equal((Game.deserialize(g.serialize()).get(u.id) as Unit).charge, u.charge);
});

test('real conversion preserves charge only for a recipient with Siphons and saves never retain an ineligible gauge', () => {
  for (const researched of [false, true]) {
    const { g, p } = field(1, 'teutons'); g.completeResearch(2, 'siphons'); if (researched) g.completeResearch(1, 'siphons');
    const target = unit(g, 'fireShip', 2, 40.5, 40.5); target.charge = .2;
    g.state.terrain[40 * g.state.size + 45] = 0; const monk = unit(g, 'monk', 1, 45.5, 40.5); g.rebuildGrid(); g.command([monk.id], target, target.id);
    until(g, () => target.owner === 1);
    if (researched) assert.ok(Math.abs(target.charge! - Math.min(1, .2 + g.state.time / 25)) < 1e-8); else assert.equal(target.charge, undefined);
    assert.equal(unitCharge(target.kind, p) !== undefined, researched); assert.doesNotThrow(() => Game.deserialize(g.serialize()));
  }
});

test('combat sinking detonates only after research, uses armor classes and footprint distance, and spares allies and distant targets', () => {
  for (const researched of [false, true]) {
    const { g } = field(); if (researched) { g.completeResearch(1, 'siphons'); g.completeResearch(1, 'incendiaries'); }
    const ship = unit(g, 'fireShip', 1, 40.5, 40.5); ship.hp = 1;
    const target = unit(g, 'fishingShip', 2, 42.5, 40.5), friend = unit(g, 'fishingShip', 1, 41.5, 42.5), far = unit(g, 'fishingShip', 2, 46.5, 40.5);
    const dock = g.addBuilding('dock', 2, 40.5, 44.5), killer = unit(g, 'archer', 2, 37.5, 40.5);
    g.rebuildGrid(); const dockDamage = classDamage(SINKING_BLAST.attacks, combatStats(dock, g.state.players[2]).armors);
    g.command([killer.id], ship, ship.id, false, false, undefined, 2); until(g, () => ship.hp <= 0);
    assert.equal(target.hp, target.maxHp - (researched ? 9 : 0)); assert.equal(dock.hp, dock.maxHp - (researched ? dockDamage : 0));
    assert.equal(friend.hp, friend.maxHp); assert.equal(far.hp, far.maxHp); assert.equal(g.state.players[1].lost, 1); assert.equal(g.state.players[2].kills, 1);
    g.setOrder(killer, { type: 'idle' }); const hp = target.hp; step(g, 2); assert.equal(target.hp, hp);
  }
});

test('explicit deletion and chained sinking apply each payload once and preserve the resolved outcome through saving', () => {
  const { g } = field(); g.state.players[2].civilization = 'goths';
  for (const owner of [1, 2] as const) { g.completeResearch(owner, 'siphons'); g.completeResearch(owner, 'incendiaries'); }
  const first = unit(g, 'fireShip', 1, 40.5, 40.5), enemy = unit(g, 'fireShip', 2, 42.5, 40.5), last = unit(g, 'fireShip', 1, 44.5, 40.5), fish = unit(g, 'fishingShip', 2, 46.5, 40.5);
  first.hp = enemy.hp = last.hp = 1; g.deleteEntity(first.id); assert.ok(enemy.hp <= 0 && last.hp <= 0); assert.equal(fish.hp, fish.maxHp - 9);
  g.deleteEntity(first.id); assert.equal(fish.hp, fish.maxHp - 9); g.tick(.1);
  assert.equal(g.units(1).length, 0); assert.equal(g.units(2).filter(u => isFireShip(u.kind)).length, 0);
  const loaded = Game.deserialize(g.serialize()); step(loaded, 3); assert.equal((loaded.get(fish.id) as Unit).hp, fish.hp);
  assert.equal(g.state.players[1].kills, 1); assert.equal(g.state.players[2].kills, 1);
});

test('saves reject malformed charge and views keep a researched gauge private for either player', () => {
  for (const owner of [1, 2] as const) {
    const { g } = field(owner); g.completeResearch(owner, 'siphons'); const ship = unit(g, 'fireShip', owner, 40.5, 40.5); ship.charge = .3;
    assert.equal(playerView(g.state, owner).units.find(u => u.id === ship.id)!.charge, .3);
    assert.equal(playerView(g.state, owner === 1 ? 2 : 1).units.find(u => u.id === ship.id)!.charge, undefined);
    const raw = JSON.parse(g.serialize());
    for (const bad of [-1, 1.01, 'full', null]) { const s = structuredClone(raw); s.units[0].charge = bad; assert.throws(() => Game.deserialize(JSON.stringify(s)), /damaged/); }
    const noTech = structuredClone(raw); noTech.players[owner].techs = []; assert.throws(() => Game.deserialize(JSON.stringify(noTech)), /damaged/);
    const missing = structuredClone(raw); delete missing.units[0].charge; assert.equal((Game.deserialize(JSON.stringify(missing)).get(ship.id) as Unit).charge, 1);
  }
});

test('naval AI pays for Siphons and then Incendiaries for an existing Gothic Fire Ship fleet', () => {
  const { g, p, university } = field(2); unit(g, 'fireShip', 2, 40.5, 40.5);
  for (const tech of ['careening', 'clinkerConstruction', 'dryDock', 'carvelHull', 'shipwright'] as Tech[]) g.completeResearch(2, tech);
  g.state.ai.nextThink = 0; updateAI(g); assert.equal(university.queue[0].kind, 'siphons'); step(g, 45.1); assert.ok(p.techs.includes('siphons'));
  g.state.ai.nextThink = 0; updateAI(g); assert.equal(university.queue[0].kind, 'incendiaries'); step(g, 50.1); assert.ok(p.techs.includes('incendiaries'));
});
