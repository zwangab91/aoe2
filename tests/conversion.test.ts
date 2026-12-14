import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game } from '../src/game/engine';
import { conversionTime } from '../src/game/conversion';
import { TECHS } from '../src/game/data';
import { unitStats } from '../src/game/rules';
import { updateAI } from '../src/game/opponent';
import type { Building, Civilization, Owner, Tech, Unit, UnitKind } from '../src/game/types';

const ref = JSON.parse(readFileSync(new URL('./fixtures/de-conversion-reference.json', import.meta.url), 'utf8'));
const step = (g: Game, seconds: number) => { for (let i = 0; i < Math.round(seconds * 10); i++) g.tick(.1); };
const near = (a: number, b: number) => assert.ok(Math.abs(a-b) < 1e-7, `${a} != ${b}`);
function field(civilization: Civilization = 'britons', enemyCivilization: Civilization = 'franks') {
  const g = new Game(803, 'standard', { civilization, enemyCivilization });
  g.aiEnabled = false; g.state.units = []; g.state.nodes = []; g.state.terrain.fill(0);
  g.state.fog.fill(2); g.state.opponentView.fog.fill(2); g.state.fogTimer = 1e9; g.state.ai.nextThink = g.state.ai.nextRaid = 1e9;
  for (const p of Object.values(g.state.players)) { p.age = 3; p.resources = { food: 10000, wood: 10000, gold: 10000, stone: 10000 }; }
  g.addBuilding('house', 1, 25, 25); g.rebuildGrid(); return g;
}
function fixture(kind: UnitKind = 'militia', owner: Owner = 1) {
  const g = field(), monk = g.addUnit('monk', owner, 40, 40), target = g.addUnit(kind, owner === 1 ? 2 : 1, 46, 40); target.stance = 'noAttack';
  return { g, monk, target };
}
function setFraction(g: Game, monk: Unit, target: Unit | Building, n: number) { g.state.seed = (n + 61 - (monk.id * 13 + target.id * 7) % 61) % 61; }
function convert(g: Game, monk: Unit, target: Unit | Building) {
  g.setOrder(monk, { type: 'convert', target: target.id }); const start = g.state.time, owner = target.owner;
  while (target.hp > 0 && target.owner === owner && g.state.time - start < 40) g.tick(.1);
  return g.state.time - start;
}

test('Monastery fixture pins current prices, Faith prerequisite and explicitly older resistance operators', () => {
  assert.equal(ref.primarySource.gameUpdate, 188329); assert.equal(ref.olderSource.gameUpdate, 147949);
  assert.equal(ref.tree.find((n: any) => n.node_id === 45).link_id, 46);
  assert.deepEqual(ref.effects['45'].EffectCommands.map((c: any) => [c.A, c.D]), [[178, 4], [179, 4]]);
  assert.deepEqual(ref.effects['46'].EffectCommands.map((c: any) => [c.A, c.D]), [[178, 1], [179, 1]]);
  assert.equal(ref.unitModifiers.eagleScout.ConversionChanceMod, 2); assert.equal(ref.model.sourceChanceModifiersApplied, false);
  assert.equal(ref.availability.britons.heresy, false); assert.equal(ref.availability.goths.heresy, false);
});

test('paid Devotion gates Faith and all eleven Aztec Monastery technologies contribute HP once', () => {
  const g = field('aztecs'), p = g.state.players[1], b = g.addBuilding('monastery', 1, 40, 35), monk = g.addUnit('monk', 1, 40, 40);
  monk.hp = 20; g.completeResearch(1, 'imperialAge');
  assert.equal(g.research(b.id, 'faith'), 'Requires Devotion.'); assert.equal(g.research(b.id, 'devotion'), null);
  assert.deepEqual(b.queue[0].paidCost, { food: 100, gold: 200 }); assert.equal(b.queue[0].duration, 40);
  assert.equal(g.research(b.id, 'faith'), 'Requires Devotion.'); step(g, 40);
  assert.equal(monk.maxHp, 35); assert.equal(monk.hp, 25);
  assert.equal(g.research(b.id, 'faith'), null); assert.equal(g.research(b.id, 'heresy'), null);
  assert.equal(b.queue[0].duration, 60); assert.deepEqual(b.queue[1].paidCost, { gold: 1000 }); step(g, 120);
  assert.equal(monk.maxHp, 45); assert.equal(monk.hp, 35); assert.equal(p.resources.food, 9350); assert.equal(p.resources.gold, 8050);
  const monastery = (Object.keys(TECHS) as Tech[]).filter(t => TECHS[t].building === 'monastery'); assert.equal(monastery.length, 11);
  for (const t of monastery) g.completeResearch(1, t); assert.equal(monk.maxHp, 100); assert.equal(monk.hp, 90);
  for (const t of monastery) g.completeResearch(1, t); assert.equal(monk.maxHp, 100);
  assert.equal(unitStats('monk', p).hp, 100); assert.equal(Game.deserialize(g.serialize()).units(1)[0].maxHp, 100);
  for (const civilization of ['britons', 'goths'] as Civilization[]) {
    const unavailable = field(civilization), temple = unavailable.addBuilding('monastery', 1, 40, 40);
    assert.equal(unavailable.research(temple.id, 'heresy'), 'Unavailable to this civilization.'); assert.equal(unavailable.research(temple.id, 'devotion'), null);
  }
});

test('Scout and Eagle timing bounds resist conversion on both seats without claiming native probabilities', () => {
  for (const owner of [1, 2] as Owner[]) for (const kind of ['scout', 'lightCavalry', 'hussar', 'eagleScout', 'eagleWarrior', 'eliteEagleWarrior'] as UnitKind[]) for (const [fraction, seconds] of [[0, 7], [60, 11]]) {
    const { g, monk, target } = fixture(kind, owner); setFraction(g, monk, target, fraction);
    near(conversionTime(monk, target, g.state), seconds); near(convert(g, monk, target), seconds); assert.equal(target.owner, owner);
  }
  for (const [fraction, seconds] of [[0, 4], [60, 10]]) {
    const { g, monk, target } = fixture('knight'); setFraction(g, monk, target, fraction); near(convert(g, monk, target), seconds);
  }
});

test('Devotion and Faith add the sourced minimum/maximum changes, with Inquisition applied by the caster', () => {
  const { g, monk, target } = fixture('eagleWarrior'); setFraction(g, monk, target, 30);
  near(conversionTime(monk, target, g.state), 9);
  g.completeResearch(2, 'devotion'); near(conversionTime(monk, target, g.state), 10);
  g.completeResearch(2, 'faith'); near(conversionTime(monk, target, g.state), 14);
  g.completeResearch(1, 'inquisition'); near(conversionTime(monk, target, g.state), 13);
  g.setOrder(monk, { type: 'convert', target: target.id }); step(g, 12.9); assert.equal(target.owner, 2); step(g, .1); assert.equal(target.owner, 1);
});

test('Heresy kills the intended defender, consumes converter faith and credits only one death', () => {
  for (const owner of [1, 2] as Owner[]) {
    const { g, monk, target } = fixture('militia', owner), enemy = target.owner; g.completeResearch(enemy, 'heresy'); setFraction(g, monk, target, 0);
    g.setOrder(monk, { type: 'convert', target: target.id }); step(g, 3.9); assert.equal(target.owner, enemy); assert.equal(target.hp, 40);
    step(g, .1); assert.equal(target.owner, enemy); assert.equal(g.get(target.id), undefined); assert.equal(monk.faith, 0);
    assert.equal(g.state.players[owner].kills, 1); assert.equal(g.state.players[enemy].lost, 1); assert.equal(monk.order.type, 'idle');
    step(g, 1); assert.equal(g.state.players[owner].kills, 1); assert.equal(g.state.players[enemy].lost, 1);
    assert.doesNotThrow(() => Game.deserialize(g.serialize()));
  }
});

test('attacker Heresy permits a normal capture, and only the current defender ability controls a reconversion', () => {
  const { g, monk, target } = fixture(); g.completeResearch(1, 'heresy'); convert(g, monk, target); assert.equal(target.owner, 1); assert.ok(target.hp > 0);
  const rival = g.addUnit('monk', 2, 49, 40); target.stance = 'noAttack'; convert(g, rival, target);
  assert.equal(target.owner, 1); assert.equal(g.get(target.id), undefined); assert.equal(g.state.players[1].lost, 1);
});

test('Heresy spends group faith normally, while Theocracy protects assisting Monks', () => {
  for (const theocracy of [false, true]) {
    const { g, monk, target } = fixture(), helper = g.addUnit('monk', 1, 40, 41); g.completeResearch(2, 'heresy'); if (theocracy) g.completeResearch(1, 'theocracy');
    setFraction(g, monk, target, 0); g.setOrder(monk, { type: 'convert', target: target.id }); g.setOrder(helper, { type: 'convert', target: target.id }); step(g, 4);
    assert.equal(g.get(target.id), undefined); assert.equal(monk.faith, 0); assert.ok(theocracy ? helper.faith === 100 : helper.faith < 1);
  }
});

test('Heresy research completing during a saved conversion prevents capture without changing its prior progress', () => {
  const { g, monk, target } = fixture(), b = g.addBuilding('monastery', 2, 50, 50); setFraction(g, monk, target, 0);
  assert.equal(g.research(b.id, 'heresy'), null); b.queue[0].elapsed = 58; g.setOrder(monk, { type: 'convert', target: target.id }); step(g, 1);
  const loaded = Game.deserialize(g.serialize()); loaded.aiEnabled = false;
  near((loaded.get(monk.id) as Unit).work, 1); step(loaded, 2.9); assert.ok(loaded.state.players[2].techs.includes('heresy')); assert.ok(loaded.get(target.id));
  step(loaded, .1); assert.equal(loaded.get(target.id), undefined); assert.equal(loaded.state.players[2].resources.gold, 9000);
  assert.equal(loaded.state.players[2].lost, 1); assert.equal((loaded.get(monk.id) as Unit).faith, 0);
});

test('Heresy leaves building conversion governed by Redemption, and building resistance retains its separate window', () => {
  const g = field(), monk = g.addUnit('monk', 1, 44, 40), target = g.addBuilding('outpost', 2, 45, 40); g.completeResearch(2, 'heresy');
  g.setOrder(monk, { type: 'convert', target: target.id }); step(g, 1); assert.equal(target.owner, 2); assert.equal(monk.order.type, 'idle');
  g.completeResearch(1, 'redemption'); setFraction(g, monk, target, 0); near(conversionTime(monk, target, g.state), 8); near(convert(g, monk, target), 8);
  assert.equal(target.owner, 1); assert.ok(target.hp > 0); assert.equal(g.state.players[2].lost, 0);
});

test('a Heretic Monk drops its relic and a dying ram releases its original infantry through normal cleanup', () => {
  const { g, monk, target } = fixture('monk'); g.completeResearch(1, 'atonement'); g.completeResearch(2, 'heresy');
  const relic = { entity: 'resource' as const, id: g.state.nextId++, kind: 'relic' as const, resource: 'gold' as const, x: target.x, y: target.y, amount: 0, variant: 0 };
  g.state.nodes.push(relic); target.relicId = relic.id; convert(g, monk, target); assert.equal(relic.amount, 1); assert.equal(g.get(target.id), undefined);
  const ram = g.addUnit('ram', 2, 46, 40), passenger = g.addUnit('militia', 2, 46, 40); passenger.stance = 'noAttack'; passenger.garrisonedIn = ram.id; ram.cargo = [passenger.id];
  monk.faith = 100; g.completeResearch(1, 'redemption'); convert(g, monk, ram);
  assert.equal(g.get(ram.id), undefined); assert.equal(passenger.owner, 2); assert.equal(passenger.garrisonedIn, null); assert.ok(passenger.hp > 0);
  assert.doesNotThrow(() => Game.deserialize(g.serialize()));
});

test('a Heretic transport and its passengers sink without leaving saved cargo references', () => {
  const g = field(); for (let y = 35; y < 45; y++) for (let x = 44; x < 50; x++) g.state.terrain[y * g.state.size + x] = 2;
  const monk = g.addUnit('monk', 1, 40, 40), ship = g.addUnit('transportShip', 2, 45, 40), passenger = g.addUnit('militia', 2, 45, 40);
  passenger.garrisonedIn = ship.id; ship.cargo = [passenger.id]; g.completeResearch(2, 'heresy'); g.rebuildGrid(); convert(g, monk, ship);
  assert.equal(g.get(ship.id), undefined); assert.equal(g.get(passenger.id), undefined); assert.equal(g.state.players[2].lost, 2);
  assert.doesNotThrow(() => Game.deserialize(g.serialize()));
});

test('the computer trains healers before Monastery upgrades and respects Heresy availability', () => {
  for (const civilization of ['aztecs', 'spanish', 'goths'] as Civilization[]) {
    const g = field('britons', civilization), p = g.state.players[2], temple = g.addBuilding('monastery', 2, 55, 55); g.rebuildGrid();
    updateAI(g); assert.equal(temple.queue[0]?.kind, civilization === 'spanish' ? 'missionary' : 'monk'); step(g, 52); updateAI(g);
    assert.equal(temple.queue[0]?.kind, 'sanctity'); step(g, 60);
    p.age = 4; for (const t of ['fervor', 'devotion', 'blockPrinting', 'illumination', 'theocracy', 'faith'] as const) g.completeResearch(2, t);
    updateAI(g); assert.equal(temple.queue[0]?.kind, civilization === 'goths' ? 'monk' : 'heresy');
  }
});
