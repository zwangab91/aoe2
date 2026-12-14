import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game } from '../src/game/engine';
import { TECHS, UNITS } from '../src/game/data';
import { attackDamage, buildingRequirement, carryCapacity, combatStats, productionRate, unitRequirement, unitStats } from '../src/game/rules';
import { updateAI } from '../src/game/opponent';
import { updateScout } from '../src/game/scouting';
import type { MatchOptions, Owner, ResourceNode, Unit, UnitKind } from '../src/game/types';

const ref = JSON.parse(readFileSync(new URL('./fixtures/de-aztecs-reference.json', import.meta.url), 'utf8'));
const step = (g: Game, seconds: number) => { for (let i = 0; i < Math.round(seconds * 10); i++) g.tick(.1); };
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-7, `${a} != ${b}`);
function field() {
  const g = new Game(803, 'standard', { civilization: 'aztecs', enemyCivilization: 'aztecs' });
  g.aiEnabled = false; g.state.units = []; g.state.nodes = []; g.state.terrain.fill(0);
  g.state.fog.fill(2); g.state.opponentView.fog.fill(2); g.state.fogTimer = 1e9;
  for (const owner of [1, 2] as Owner[]) {
    g.state.players[owner].resources = { food: 10000, wood: 10000, gold: 10000, stone: 10000 };
    g.addBuilding('house', owner, 25, 25 + owner * 3); g.addBuilding('house', owner, 29, 25 + owner * 3);
  }
  g.rebuildGrid(); return g;
}
function defeat(g: Game, killer: Unit, kind: UnitKind) {
  const target = g.addUnit(kind, killer.owner === 1 ? 2 : 1, killer.x + .4, killer.y);
  target.hp = 1; target.stance = 'noAttack'; killer.cooldown = 0;
  g.setOrder(killer, { type: 'attack', target: target.id }); step(g, .1);
  assert.ok(target.hp <= 0, `${kind} must actually die`); return target;
}

test('Aztec reference separates current unit and tree data from older effects and secondary Jaguar stack evidence', () => {
  assert.equal(ref.primarySource.gameUpdate, 188329); assert.equal(ref.olderSource.gameUpdate, 147949);
  assert.match(ref.civilizationHelp, /15% faster/); assert.match(ref.unitHelp.jaguarWarrior, /defeating military units/);
  assert.equal(ref.jaguarAbilitySource.attackPerKill, 1); assert.equal(ref.jaguarAbilitySource.maximumAttack, 4);
  assert.ok(ref.olderCivilizationCommands.some((c: any) => c.B === 6 && Number(c.D) === .869565));
  assert.ok(ref.olderEffects['488'].EffectCommands.some((c: any) => c.A === 191 && Number(c.D) === 1.33));
  assert.equal(ref.tree.length, 7); assert.ok(ref.limitations.some((l: string) => /Catapult Galleon/.test(l)));
});

test('both Aztec seats start with Eagles and receive 50 gold exactly once across modes and saved games', () => {
  const modes: [Partial<MatchOptions>, number, UnitKind][] = [[{}, 150, 'eagleScout'], [{ start: 'settlement' }, 250, 'eagleScout'], [{ mode: 'regicide' }, 150, 'eagleScout'], [{ mode: 'deathMatch' }, 10050, 'eliteEagleWarrior']];
  for (const [options, gold, scout] of modes) {
    const g = new Game(803, 'standard', { ...options, civilization: 'aztecs', enemyCivilization: 'aztecs' });
    for (const owner of [1, 2] as Owner[]) {
      assert.equal(g.state.players[owner].resources.gold, gold); assert.equal(g.units(owner).filter(u => u.kind === scout).length, 1);
      assert.ok(!g.units(owner).some(u => u.kind === 'scout'));
      assert.equal(Game.deserialize(g.serialize()).state.players[owner].resources.gold, gold);
      g.completeResearch(owner, 'townWatch'); assert.equal(g.state.players[owner].resources.gold, gold);
    }
  }
  assert.equal(new Game().state.players[1].resources.gold, 100);
});

test('paid Eagle production and both upgrades use the Barracks, preserve damage and continue after saving', () => {
  const g = field(), p = g.state.players[1], b = g.addBuilding('barracks', 1, 40, 40);
  assert.equal(g.train(b.id, 'eagleScout'), 'Requires Feudal Age.');
  g.completeResearch(1, 'feudal'); assert.equal(g.train(b.id, 'eagleScout'), null);
  near(b.queue[0].duration, 40); assert.deepEqual(b.queue[0].paidCost, { food: 20, gold: 50 }); step(g, 40);
  const eagle = g.units(1)[0]; assert.equal(eagle.kind, 'eagleScout'); eagle.hp -= 10;
  g.completeResearch(1, 'castleAge'); assert.equal(g.research(b.id, 'eagleWarrior'), null); step(g, 50);
  assert.equal(eagle.kind, 'eagleWarrior'); assert.equal(eagle.hp, 45); assert.equal(eagle.maxHp, 55);
  assert.equal(g.train(b.id, 'eagleScout'), null); near(b.queue[0].duration, 35 / 1.15); step(g, 31);
  g.completeResearch(1, 'imperialAge'); assert.equal(g.research(b.id, 'eliteEagleWarrior'), null); step(g, 50);
  assert.equal(eagle.kind, 'eliteEagleWarrior'); assert.equal(eagle.hp, 50);
  assert.equal(g.train(b.id, 'eagleScout'), null); const duration = b.queue[0].duration;
  const loaded = Game.deserialize(g.serialize()); step(loaded, duration + .2);
  assert.equal(loaded.units(1).filter(u => u.kind === 'eliteEagleWarrior').length, 3);
  assert.match(unitRequirement('eagleScout', { ...p, civilization: 'britons' })!, /Unavailable/);
  assert.equal(g.train(g.addBuilding('castle', 1, 50, 40).id, 'eagleScout'), 'Select the correct production building.');
});

test('Aztec military production accelerates combat units, but not workers, Monks, transports or technology research', () => {
  const g = field(), p = g.state.players[1]; p.age = 3;
  for (const kind of ['militia', 'skirmisher', 'jaguarWarrior', 'ram', 'trebuchet', 'galley', 'fireGalley', 'demolitionRaft'] as UnitKind[]) near(productionRate(UNITS[kind].building, p, 'unit', kind), 1.15);
  for (const kind of ['villager', 'monk', 'fishingShip', 'transportShip', 'tradeCart', 'tradeCog'] as UnitKind[]) near(productionRate(UNITS[kind].building, p, 'unit', kind), 1);
  const b = g.addBuilding('barracks', 1, 40, 40); assert.equal(g.research(b.id, 'eagleWarrior'), null); near(b.queue[0].duration, 50);
  p.techs.push('conscription'); near(productionRate('barracks', p, 'unit', 'eagleWarrior'), 1.15 * 1.33); near(productionRate('barracks', p, 'tech'), 1);
});

test('Aztec workers carry extra resources and deposited relics pay 33 percent more gold without changing fishing capacity', () => {
  const g = field(), p = g.state.players[1];
  const source = (kind: ResourceNode['kind']) => ({ kind } as ResourceNode);
  for (const kind of ['tree', 'gold', 'stone', 'berries', 'sheep'] as ResourceNode['kind'][]) assert.equal(carryCapacity(p, source(kind)), 13);
  assert.equal(carryCapacity(p, source('boar')), 38); assert.equal(carryCapacity(p, source('deer')), 38);
  assert.equal(carryCapacity(p, source('deepFish'), 'fishingShip'), 15);
  const worker = g.addUnit('villager', 1, 25, 51.5), tree: ResourceNode = { entity: 'resource', id: g.state.nextId++, kind: 'tree', resource: 'wood', x: 25.4, y: 51.5, amount: 100, variant: 0 };
  g.state.nodes.push(tree); g.setOrder(worker, { type: 'gather', target: tree.id }); step(g, 35);
  assert.equal(p.resources.wood, 10013); assert.ok(tree.amount < 87); // A full carry is delivered beside the TC.
  const a = g.addBuilding('monastery', 1, 38, 40), b = g.addBuilding('monastery', 2, 52, 40);
  a.relics = [900001]; b.relics = [900002]; g.state.players[2].civilization = 'britons';
  const goldA = p.resources.gold, goldB = g.state.players[2].resources.gold; step(g, 10);
  near(p.resources.gold - goldA, 6.65); near(g.state.players[2].resources.gold - goldB, 5);
});

test('paid Monastery technologies add Aztec Monk HP once, to surviving and newly trained Monks', () => {
  const g = field(), p = g.state.players[1]; p.age = 3;
  const b = g.addBuilding('monastery', 1, 40, 40), monk = g.addUnit('monk', 1, 45, 40); monk.hp = 20;
  assert.equal(g.research(b.id, 'sanctity'), null); step(g, 60);
  assert.equal(monk.maxHp, 50); assert.equal(monk.hp, 40);
  assert.equal(g.research(b.id, 'fervor'), null); step(g, 50);
  assert.equal(monk.maxHp, 55); assert.equal(monk.hp, 45);
  g.completeResearch(1, 'fervor'); assert.equal(monk.maxHp, 55);
  assert.equal(g.train(b.id, 'monk'), null); near(b.queue[0].duration, 51); step(g, 51);
  assert.equal(g.units(1)[1].hp, 55); assert.equal(Game.deserialize(g.serialize()).units(1)[0].maxHp, 55);
  assert.equal(unitStats('monk', { ...p, civilization: 'britons' }).hp, 45);
});

test('Atlatl and Garland Wars change actual damage and reach only for their intended classes', () => {
  const g = field(), p = g.state.players[1]; p.age = 3;
  const castle = g.addBuilding('castle', 1, 34, 35), skirm = g.addUnit('skirmisher', 1, 40, 40), archer = g.addUnit('archer', 1, 40, 45);
  const victim = g.addUnit('villager', 2, 44, 40); victim.stance = 'noAttack';
  const before = attackDamage(skirm, victim, g.state); assert.equal(g.research(castle.id, 'atlatl'), null); step(g, 40);
  assert.equal(unitStats('skirmisher', p).range, 5); assert.equal(unitStats('eliteSkirmisher', p).vision, 8);
  assert.equal(attackDamage(skirm, victim, g.state), before + 1); assert.equal(unitStats('archer', p).attack, 4);
  const jag = g.addUnit('jaguarWarrior', 1, 45, 45), eagle = g.addUnit('eagleWarrior', 1, 46, 45), spear = g.addUnit('spearman', 1, 47, 45);
  const damage = [jag, eagle, spear, archer].map(u => attackDamage(u, victim, g.state));
  g.completeResearch(1, 'imperialAge'); assert.equal(g.research(castle.id, 'garlandWars'), null); step(g, 60);
  assert.deepEqual([jag, eagle, spear, archer].map((u, i) => attackDamage(u, victim, g.state) - damage[i]), [4, 4, 4, 0]);
});

test('Eagle armor classes give militia their counter bonus and age modifiers stay separate from Warrior upgrades', () => {
  const g = field(), p = g.state.players[1], e = g.addUnit('eagleScout', 1, 40, 40), sword = g.addUnit('manAtArms', 2, 42, 40);
  assert.equal(attackDamage(sword, e, g.state), 9); assert.equal(unitStats(e.kind, p).vision, 5);
  g.completeResearch(1, 'feudal'); assert.equal(unitStats(e.kind, p).vision, 6); assert.equal(unitStats(e.kind, p).attack, 4);
  g.completeResearch(1, 'castleAge'); assert.equal(unitStats(e.kind, p).attack, 7);
  assert.equal(combatStats(e, p).attacks[8], 2); near(productionRate('barracks', p, 'unit', 'eagleScout'), 1.15 / .7);
  g.completeResearch(1, 'eagleWarrior'); assert.equal(e.kind, 'eagleWarrior'); assert.equal(unitStats(e.kind, p).attack, 7); assert.equal(combatStats(e, p).attacks[8], 3);
});

test('Jaguar attack stacks require military killing blows, cap at four and survive research, saves and conversion', () => {
  const g = field(), p = g.state.players[1]; p.age = 3;
  const jag = g.addUnit('jaguarWarrior', 1, 40, 40), other = g.addUnit('jaguarWarrior', 1, 48, 40);
  for (const kind of ['villager', 'fishingShip', 'tradeCart', 'tradeCog'] as UnitKind[]) defeat(g, jag, kind);
  assert.equal(jag.militaryKills, 0);
  const house = g.addBuilding('house', 2, 41, 40); house.hp = 1; jag.cooldown = 0; g.setOrder(jag, { type: 'attack', target: house.id }); step(g, .1);
  assert.ok(house.hp <= 0); assert.equal(jag.militaryKills, 0);
  for (const [i, kind] of (['militia', 'monk', 'transportShip', 'king', 'galley'] as UnitKind[]).entries()) {
    defeat(g, jag, kind); assert.equal(jag.militaryKills, Math.min(4, i + 1)); assert.equal(other.militaryKills, 0);
  }
  assert.equal(unitStats(jag.kind, p, jag).attack, 19); assert.equal(unitStats(jag.kind, p, other).attack, 15);
  jag.hp -= 7; g.completeResearch(1, 'imperialAge'); g.completeResearch(1, 'eliteJaguarWarrior');
  assert.equal(jag.hp, 68); assert.equal(unitStats(jag.kind, p, jag).attack, 23);
  const loaded = Game.deserialize(g.serialize()), saved = loaded.get(jag.id) as Unit; assert.equal(saved.militaryKills, 4);
  loaded.state.players[2].civilization = 'britons'; const monk = loaded.addUnit('monk', 2, 44, 40); for (const u of loaded.units(1)) { u.stance = 'noAttack'; loaded.setOrder(u, { type: 'idle' }); }
  loaded.aiEnabled = false; loaded.updateFog(); loaded.setOrder(monk, { type: 'convert', target: saved.id }); step(loaded, 12);
  assert.equal(saved.owner, 2); assert.equal(saved.militaryKills, 4); assert.equal(unitStats(saved.kind, loaded.state.players[2], saved).attack, 23);
});

test('old saves default Jaguar stacks to zero and invalid stack values cannot become combat overrides', () => {
  const g = field(), unit = g.addUnit('jaguarWarrior', 1, 40, 40); unit.militaryKills = 3;
  const raw = JSON.parse(g.serialize()); delete raw.units[0].militaryKills;
  assert.equal(Game.deserialize(JSON.stringify(raw)).units(1)[0].militaryKills, 0);
  for (const invalid of [-1, 5, 1.5, '4', null]) { raw.units[0].militaryKills = invalid; assert.throws(() => Game.deserialize(JSON.stringify(raw)), /damaged|incompatible/); }
  raw.units[0].militaryKills = 1; raw.units[0].kind = 'militia'; assert.throws(() => Game.deserialize(JSON.stringify(raw)), /damaged|incompatible/);
});

test('Aztec AI scouts with Eagles, builds past the unavailable Stable and upgrades its Barracks line', () => {
  const actual = new Game(803, 'standard', { enemyCivilization: 'aztecs' }); updateScout(actual);
  assert.equal((actual.get(actual.state.ai.scout!) as Unit).kind, 'eagleScout');
  const g = field(), p = g.state.players[2]; p.age = 2;
  for (const [i, kind] of (['lumberCamp', 'mill', 'miningCamp', 'barracks', 'archery', 'blacksmith'] as const).entries()) g.addBuilding(kind, 2, 10 + i * 6, 10);
  g.addUnit('villager', 2, 70, 53); g.rebuildGrid(); updateAI(g);
  assert.match(buildingRequirement('stable', 2, g.state)!, /Unavailable/);
  assert.ok(g.buildings(2).some(b => b.kind === 'market' && b.progress < 1)); assert.ok(!g.buildings(2).some(b => b.kind === 'stable'));
  const b = g.buildings(2).find(b => b.kind === 'barracks')!; b.queue = []; p.research = []; p.age = 3; updateAI(g);
  assert.equal(b.queue[0]?.kind, 'eagleWarrior'); step(g, 50); b.queue = []; g.completeResearch(2, 'arson'); g.completeResearch(2, 'pikeman'); updateAI(g);
  assert.equal(b.queue[0]?.kind, 'eagleWarrior'); assert.equal(b.queue[0]?.type, 'unit');
  assert.equal(g.units(2).some(u => u.kind === 'scout'), false);
});
