import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game } from '../src/game/engine';
import { TECHS, UNITS } from '../src/game/data';
import { garrisonProfile, techRequirement, unitStats } from '../src/game/rules';
import { updateAI } from '../src/game/opponent';
import type { Age, Civilization, Owner, ResourceNode, Unit, UnitKind } from '../src/game/types';

const ref = JSON.parse(readFileSync(new URL('./fixtures/de-celts-reference.json', import.meta.url), 'utf8'));
const land = JSON.parse(readFileSync(new URL('./fixtures/de-land-reference.json', import.meta.url), 'utf8'));
const step = (g: Game, seconds: number) => { for (let i = 0; i < Math.round(seconds * 10); i++) g.tick(.1); };
const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-7, `${actual} != ${expected}`);
function field(civilization: Civilization = 'celts') {
  const g = new Game(803, 'standard', { civilization });
  g.state.units = []; g.state.nodes = []; g.state.terrain.fill(0);
  g.state.fog.fill(2); g.state.opponentView.fog.fill(2); g.state.fogTimer = 1e9;
  g.state.ai.nextThink = g.state.ai.nextRaid = 1e9;
  g.state.players[1].resources = { food: 10000, wood: 10000, gold: 10000, stone: 10000 };
  g.addBuilding('house', 1, 25, 25); g.addBuilding('house', 1, 29, 25); g.rebuildGrid();
  return g;
}

test('Celt source boundaries retain the current infantry bonus and older Stronghold/Furor effect scope', () => {
  assert.equal(ref.primarySource.gameUpdate, 188329); assert.equal(ref.olderSource.gameUpdate, 147949);
  assert.match(ref.civilizationHelp, /5\/10\/15\/20/);
  assert.equal(ref.units.woadRaider.HP, 70); assert.equal(ref.units.eliteWoadRaider.Attack, 15);
  assert.equal(ref.castleHealingTask.WorkValue1, 30); assert.equal(ref.castleHealingTask.WorkRange, 7);
  const ids = ref.olderEffects['239'].EffectCommands.map((e: any) => e.A);
  const records = { ...land.units, siegeTower: JSON.parse(readFileSync(new URL('./fixtures/de-siege-tower-reference.json',import.meta.url),'utf8')).unit };
  for (const [kind, u] of Object.entries(UNITS)) if (u.building === 'siegeWorkshop') assert.ok(ids.includes(records[kind].ID), kind);
  assert.ok(!ids.includes(42) && !ids.includes(440), 'Trebuchets and Petards are outside the extracted HP effect');
  assert.match(ref.limitations.join(' '), /stacking.*unvalidated/);
});

test('Celt infantry movement scales with all four ages while villagers and cavalry keep normal speed', () => {
  for (const age of [1, 2, 3, 4] as Age[]) {
    const g = field(), p = g.state.players[1]; p.age = age;
    const u = g.addUnit('woadRaider', 1, 40.5, 40.5); u.stance = 'noAttack';
    g.setOrder(u, { type: 'move', x: 65.5, y: 40.5 }); step(g, .5);
    near(u.x - 40.5, .585 * (1 + .05 * age)); near(u.y, 40.5);
    near(unitStats('spearman', p).speed, UNITS.spearman.speed * (1 + .05 * age));
    assert.equal(unitStats('villager', p).speed, UNITS.villager.speed);
    assert.equal(unitStats('knight', p).speed, UNITS.knight.speed);
    assert.equal(techRequirement('squires', 1, g.state), 'Unavailable to this civilization.');
  }
});

test('Celt lumberjacks gather 15% more actual wood with or without available lumber upgrades', () => {
  for (const upgraded of [false, true]) {
    const amounts: number[] = [];
    for (const civ of ['britons', 'celts'] as const) {
      const g = field(civ), p = g.state.players[1], u = g.addUnit('villager', 1, 40, 40);
      if (upgraded) { g.completeResearch(1, 'doubleBitAxe'); g.completeResearch(1, 'bowSaw'); }
      const tree: ResourceNode = { entity: 'resource', id: g.state.nextId++, kind: 'tree', resource: 'wood', x: 40.5, y: 40, amount: 100, variant: 0 };
      g.state.nodes.push(tree); g.rebuildGrid(); g.command([u.id], tree, tree.id); step(g, 10);
      near(tree.amount + u.carrying, 100); assert.equal(p.resources.wood, 10000); amounts.push(u.carrying);
    }
    near(amounts[1], amounts[0] * 1.15);
  }
});

test('paid Woad production, elite upgrade, queued troops and orders survive saving without erasing damage', () => {
  const g = field(), p = g.state.players[1], castle = g.addBuilding('castle', 1, 40, 40);
  p.age = 2; assert.match(g.train(castle.id, 'woadRaider')!, /Castle Age/); p.age = 3;
  assert.equal(g.train(castle.id, 'woadRaider'), null); assert.equal(p.resources.food, 9930); assert.equal(p.resources.gold, 9975);
  step(g, 9.9); assert.equal(g.units(1).length, 0); step(g, .1);
  const u = g.units(1)[0]; assert.equal(u.kind, 'woadRaider'); u.hp -= 9; u.stance = 'noAttack';
  assert.match(g.research(castle.id, 'eliteWoadRaider')!, /Imperial Age/); p.age = 4;
  assert.equal(g.research(castle.id, 'eliteWoadRaider'), null); assert.equal(g.train(castle.id, 'woadRaider'), null);
  step(g, 44.9); assert.equal(u.kind, 'woadRaider'); step(g, .1);
  assert.equal(u.kind, 'eliteWoadRaider'); assert.equal(u.maxHp, 85); assert.equal(u.hp, 76);
  const loaded = Game.deserialize(g.serialize()); step(loaded, 10.1);
  assert.equal(loaded.units(1).filter(u => u.kind === 'eliteWoadRaider').length, 2);
  loaded.command([u.id], { x: 48, y: 40 }); step(loaded, 1);
  assert.equal((loaded.get(u.id) as Unit).order.type, 'move'); assert.equal((loaded.get(u.id) as Unit).hp, 76);
  assert.equal(loaded.state.players[1].civilization, 'celts');
});

test('Celt Siege Workshops complete paid troops and upgrades 20% faster and refund the charged cost', () => {
  const g = field(), p = g.state.players[1], workshop = g.addBuilding('siegeWorkshop', 1, 40, 40); p.age = 4;
  const before = { ...p.resources };
  assert.equal(g.train(workshop.id, 'ram'), null); near(workshop.queue[0].duration, 30);
  step(g, 5); assert.equal(g.cancelProduction(workshop.id, 0), true); assert.deepEqual(p.resources, before);
  assert.equal(g.train(workshop.id, 'ram'), null); step(g, 29.9); assert.equal(g.units(1).length, 0); step(g, .1);
  const ram = g.units(1)[0]; assert.equal(ram.kind, 'ram');
  assert.equal(g.research(workshop.id, 'cappedRam'), null); near(workshop.queue[0].duration, 50 / 1.2);
  step(g, 41.6); assert.equal(ram.kind, 'ram'); step(g, .1); assert.equal(ram.kind, 'cappedRam');
  assert.equal(p.resources.wood, 9840); assert.equal(p.resources.gold, 9925); assert.equal(p.resources.food, 9700);
});

test('Celt siege reload applies to actual attacks and excludes infantry, Petards and ships', () => {
  for (const civ of ['britons', 'celts'] as const) {
    const g = field(civ), p = g.state.players[1], ram = g.addUnit('ram', 1, 40, 40), house = g.addBuilding('house', 2, 41.5, 40);
    g.rebuildGrid(); g.setOrder(ram, { type: 'attack', target: house.id }); step(g, .1);
    assert.ok(house.hp < house.maxHp); near(ram.cooldown, civ === 'celts' ? 4 : 5);
    const kinds: UnitKind[] = ['mangonel', 'scorpion', 'bombardCannon', 'trebuchet', 'petard', 'woadRaider', 'galley', 'dromon'];
    for (const kind of kinds) near(unitStats(kind, p).cooldown, UNITS[kind].cooldown * (civ === 'celts' && ['mangonel', 'scorpion', 'bombardCannon', 'trebuchet'].includes(kind) ? .8 : 1));
  }
});

test('Furor Celtica upgrades only Workshop siege, including converted units, preserving lost HP through save and upgrades', () => {
  const g = field(), p = g.state.players[1], castle = g.addBuilding('castle', 1, 30, 40); p.age = 4;
  const ram = g.addUnit('ram', 1, 40, 40), cannon = g.addUnit('bombardCannon', 1, 40, 43), treb = g.addUnit('trebuchet', 1, 40, 46), petard = g.addUnit('petard', 1, 40, 49);
  ram.hp -= 13; cannon.hp -= 11;
  assert.equal(g.research(castle.id, 'furorCeltica'), null); assert.equal(p.resources.food, 9250); assert.equal(p.resources.gold, 9550);
  step(g, 49.9); assert.equal(ram.maxHp, 175); step(g, .1);
  near(ram.maxHp, 245); near(ram.hp, 232); near(cannon.maxHp, 112); near(cannon.hp, 101);
  assert.equal(treb.maxHp, UNITS.trebuchet.hp); assert.equal(petard.maxHp, UNITS.petard.hp);
  const loaded = Game.deserialize(g.serialize()); loaded.completeResearch(1, 'cappedRam'); loaded.completeResearch(1, 'siegeRam');
  const upgraded = loaded.get(ram.id) as Unit; near(upgraded.maxHp, 378); near(upgraded.hp, 365);
  const fresh = loaded.addUnit('siegeRam', 1, 44, 40); near(fresh.hp, 378);
});

test('Stronghold changes Castle and Watch Tower volleys without mutating another player or Town Centers', () => {
  const g = field(), p = g.state.players[1]; p.age = 3;
  const castle = g.addBuilding('castle', 1, 35, 40), tower = g.addBuilding('tower', 1, 45, 40);
  g.addBuilding('wall', 2, 40, 40); g.addBuilding('wall', 2, 50, 40); g.rebuildGrid();
  assert.equal(g.research(castle.id, 'stronghold'), null); step(g, 30);
  castle.cooldown = tower.cooldown = 0; step(g, .1);
  near(castle.cooldown, 1.5); near(tower.cooldown, 1.5);
  assert.equal(garrisonProfile('castle', g.state.players[2])!.reload, 2);
  assert.equal(garrisonProfile('townCenter', p)!.reload, 2); assert.equal(garrisonProfile('bombardTower', p)!.reload, 6);
  for (const tech of ['guardTower', 'keep'] as const) { g.completeResearch(1, tech); near(garrisonProfile('tower', p)!.reload, 1.5); }
});

test('Stronghold healing is bounded, affects living friendly infantry, and does not stack between Castles', () => {
  const g = field(); g.addBuilding('castle', 1, 40, 40); g.addBuilding('castle', 1, 40, 35);
  const inside = g.addUnit('woadRaider', 1, 46, 38), spear = g.addUnit('spearman', 1, 46, 39), outside = g.addUnit('woadRaider', 1, 48, 40), knight = g.addUnit('knight', 1, 46, 40), enemy = g.addUnit('woadRaider', 2, 46, 41);
  for (const u of [inside, spear, outside, knight, enemy]) { u.hp = 10; u.stance = 'noAttack'; }
  // Suppress combat so these assertions measure only the healing aura.
  for (const b of g.state.buildings) b.cooldown = 1e9;
  step(g, 1); near(inside.hp, 10); g.completeResearch(1, 'stronghold'); step(g, 10);
  near(inside.hp, 15); near(spear.hp, 15); near(outside.hp, 10); near(knight.hp, 10); near(enemy.hp, 10);
  inside.hp = inside.maxHp - .1; step(g, 1); assert.equal(inside.hp, inside.maxHp);
  const saved = Game.deserialize(g.serialize()); step(saved, 10); near((saved.get(spear.id) as Unit).hp, 20.5);
  for (const b of saved.buildings(1)) if (b.kind === 'castle') b.hp = 0;
  step(saved, 1); near((saved.get(spear.id) as Unit).hp, 20.5);
});

test('Celt livestock protection uses the owning side’s living unit sight and ends when the guard leaves', () => {
  for (const owner of [1, 2] as Owner[]) {
    const g = field(), rival: Owner = owner === 1 ? 2 : 1;
    g.state.players[owner].civilization = 'celts'; g.state.players[rival].civilization = 'britons';
    const guard = g.addUnit('woadRaider', owner, 40, 40), thief = g.addUnit('villager', rival, 42.5, 40);
    guard.stance = thief.stance = 'noAttack';
    const sheep: ResourceNode = { entity: 'resource', id: g.state.nextId++, kind: 'sheep', resource: 'food', x: 42.8, y: 40, amount: 100, variant: 0, hp: 7, owner };
    g.state.nodes.push(sheep); step(g, .1); assert.equal(sheep.owner, owner, 'closer rival cannot steal protected sheep');
    const saved = Game.deserialize(g.serialize()), animal = saved.get(sheep.id) as ResourceNode;
    step(saved, .1); assert.equal(animal.owner, owner);
    (saved.get(guard.id) as Unit).x = 35; step(saved, .1); assert.equal(animal.owner, rival);
    sheep.owner = owner; guard.hp = 0; step(g, .1); assert.equal(sheep.owner, rival, 'dead guards provide no protection');
  }
  const g = field(), guard = g.addUnit('woadRaider', 1, 40, 40), thief = g.addUnit('villager', 2, 42.5, 40);
  guard.stance = thief.stance = 'noAttack';
  const sheep: ResourceNode = { entity: 'resource', id: g.state.nextId++, kind: 'sheep', resource: 'food', x: 42.8, y: 40, amount: 100, variant: 0, hp: 7, owner: 0 };
  g.state.nodes.push(sheep); step(g, .1); assert.equal(sheep.owner, 2, 'sight does not grant ownership of neutral livestock');
});

test('a Celt computer researches its unique technologies and trains Woad Raiders in Castle and Imperial Ages', () => {
  const g = field(), p = g.state.players[2]; p.civilization = 'celts'; p.age = 3;
  p.resources = { food: 10000, wood: 10000, gold: 10000, stone: 10000 };
  const castle = g.addBuilding('castle', 2, 65, 30); g.rebuildGrid(); updateAI(g);
  assert.equal(castle.queue[0]?.kind, 'stronghold'); step(g, 30); updateAI(g);
  assert.equal(castle.queue[0]?.kind, 'woadRaider'); step(g, 10);
  assert.ok(g.units(2).some(u => u.kind === 'woadRaider'));
  p.age = 4; g.completeResearch(2, 'conscription'); updateAI(g);
  assert.equal(castle.queue[0]?.kind, 'eliteWoadRaider'); step(g, TECHS.eliteWoadRaider.time); updateAI(g);
  assert.equal(castle.queue[0]?.kind, 'furorCeltica'); step(g, TECHS.furorCeltica.time);
  g.addUnit('trebuchet', 2, 70, 30); g.addUnit('trebuchet', 2, 70, 33); updateAI(g);
  assert.equal(castle.queue[0]?.kind, 'eliteWoadRaider'); assert.equal(castle.queue[0]?.type, 'unit');
});
