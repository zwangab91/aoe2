import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game } from '../src/game/engine';
import { BUILDINGS, TECHS, UNITS } from '../src/game/data';
import { UNIT_COMBAT } from '../src/game/combat-classes';
import { updateAI } from '../src/game/opponent';
import { attackDamage, buildingRequirement, productionRate, relicGoldRate, researchTime, resolvedUnit, standardVictoryDuration, techRequirement, unitRequirement, unitStats } from '../src/game/rules';
import { playerView } from '../src/network/view';
import type { Building, Owner, Tech, Unit, UnitKind } from '../src/game/types';

const ref = JSON.parse(readFileSync(new URL('./fixtures/de-huns-reference.json', import.meta.url), 'utf8'));
const step = (g: Game, seconds: number) => { for (let i = 0; i < Math.round(seconds * 10); i++) g.tick(.1); };
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-7, `${a} != ${b}`);
function field(owner: Owner = 1, standard = false) {
  const g = new Game(803, 'standard', { civilization: owner === 1 ? 'huns' : 'britons', enemyCivilization: owner === 2 ? 'huns' : 'britons', victory: standard ? 'standard' : 'conquest' });
  g.aiEnabled = false; g.state.ai.nextThink = g.state.ai.nextRaid = g.state.fogTimer = 1e9;
  g.state.units = []; g.state.buildings = []; g.state.nodes = []; g.state.terrain.fill(0); g.state.fog.fill(2); g.state.opponentView.fog.fill(2);
  for (const seat of [1, 2] as const) { g.addBuilding('townCenter', seat, seat === 1 ? 8 : 88, 8); g.state.players[seat].resources = { food: 10000, wood: 10000, gold: 10000, stone: 10000 }; }
  g.rebuildGrid(); return g;
}
function relic(g: Game, monastery: Building) { const id = g.state.nextId++; g.state.nodes.push({ entity: 'resource', id, kind: 'relic', resource: 'gold', x: monastery.x, y: monastery.y, amount: 0, variant: 0 }); monastery.relics.push(id); return id; }

test('current Huns records include both Tarkan producers, all supported availability and exact attack/armor classes', () => {
  const g = field(), p = g.state.players[1]; p.age = 4; p.techs = Object.keys(TECHS) as Tech[];
  assert.equal(ref.primarySource.gameUpdate, 188329); assert.match(ref.civilizationHelp, /Do not need houses/); assert.match(ref.civilizationHelp, /Nomadic maps/);
  for (const [kind, r] of Object.entries(ref.units) as [UnitKind, any][]) {
    const d = UNITS[kind]; assert.deepEqual([d.hp, d.attack, d.speed, d.armor, d.pierceArmor, d.cooldown, d.trainTime], [r.HP, r.Attack, r.Speed, r.MeleeArmor, r.PierceArmor, r.ReloadTime, r.TrainTime]);
    assert.deepEqual(d.cost, Object.fromEntries(Object.entries(r.Cost).map(([k, v]) => [k.toLowerCase(), v])));
    assert.deepEqual(UNIT_COMBAT[kind as 'tarkan' | 'eliteTarkan'].attacks, Object.fromEntries(r.Attacks.map((a: any) => [a.Class, a.Amount])));
    assert.deepEqual(UNIT_COMBAT[kind as 'tarkan' | 'eliteTarkan'].armors, Object.fromEntries(r.Armours.map((a: any) => [a.Class, a.Amount])));
    assert.equal(unitRequirement(kind, p, 'castle'), null); assert.equal(unitRequirement(kind, p, 'stable'), null);
  }
  for (const [kind, r] of Object.entries(ref.techs) as [Tech, any][]) { assert.deepEqual(TECHS[kind].cost, Object.fromEntries(Object.entries(r.Cost).map(([k, v]) => [k.toLowerCase(), v]))); assert.equal(TECHS[kind].time, r.ResearchTime); }
  for (const [kind, available] of Object.entries(ref.availability.units)) assert.equal(unitRequirement(kind as UnitKind, p) === null, available, kind);
  for (const [kind, available] of Object.entries(ref.availability.techs)) assert.equal(techRequirement(kind as Tech, 1, g.state) !== 'Unavailable to this civilization.', available, kind);
  assert.equal(Object.keys(ref.availability.units).length, Object.values(UNITS).filter(u => !u.scenarioOnly).length);
  assert.equal(Object.keys(ref.availability.techs).length, Object.values(TECHS).filter(t => !t.legacy).length);
  assert.equal(ref.producerAliases[886].HP, UNITS.tarkan.hp); assert.equal(ref.producerAliases[887].TrainTime, UNITS.eliteTarkan.trainTime);
  assert.equal(unitRequirement('dromon', p, 'dock'), null); assert.match(unitRequirement('fastFireShip', p)!, /Unavailable/);
  assert.match(buildingRequirement('house', 1, g.state)!, /Unavailable/); assert.ok(buildingRequirement('bombardTower', 1, g.state));
});

test('both Huns seats start without houses at their configured ceiling and subtract wood once in every supported opening', () => {
  for (const owner of [1, 2] as const) for (const [mode, start, wood] of [['randomMap', 'standard', 100], ['randomMap', 'settlement', 400], ['deathMatch', 'standard', 19900], ['regicide', 'standard', 100]] as const) {
    const g = new Game(803, 'standard', { mode, start, populationLimit: 50, civilization: owner === 1 ? 'huns' : 'britons', enemyCivilization: owner === 2 ? 'huns' : 'britons' });
    assert.equal(g.capacity(owner), 50); assert.equal(g.state.players[owner].resources.wood, wood); assert.equal(g.buildings(owner).filter(b => b.kind === 'house').length, 0);
    const worker = g.units(owner).find(u => u.kind === 'villager')!; assert.match(g.place('house', worker.x + 5, worker.y + 5, [worker.id], owner) as string, /Unavailable/);
    const restored = Game.deserialize(g.serialize()); assert.equal(restored.capacity(owner), 50); assert.equal(restored.state.players[owner].resources.wood, wood);
  }
});

test('Huns production still waits at the population ceiling and resumes after a loss without constructing housing', () => {
  const g = field(), p = g.state.players[1], town = g.buildings(1)[0]; g.state.options.populationLimit = 25;
  for (let i = 0; i < 25; i++) { const u = g.addUnit('villager', 1, 20 + i % 5, 20 + Math.floor(i / 5)); u.stance = 'noAttack'; }
  assert.equal(g.train(town.id, 'villager'), null); step(g, 30); assert.equal(g.population(1), 25); assert.equal(town.queue[0].elapsed, 0);
  g.deleteEntity(g.units(1)[0].id); step(g, 25.1); assert.equal(g.population(1), 25); assert.equal(town.queue.length, 0); assert.equal(p.resources.food, 9950);
  g.deleteEntity(town.id); step(g, .1); assert.equal(g.capacity(1), 25); assert.equal(g.state.status, 'playing');
});

test('cavalry-archer discounts retain paid refunds across age changes and Stable training and research use the Huns work rate', () => {
  const g = field(), p = g.state.players[1]; g.completeResearch(1, 'castleAge'); const range = g.addBuilding('archery', 1, 30, 30), stable = g.addBuilding('stable', 1, 40, 40), castle = g.addBuilding('castle', 1, 50, 50);
  assert.deepEqual(g.cost('unit', 'cavalryArcher'), { wood: 36, gold: 54 }); assert.deepEqual(g.cost('unit', 'knight'), UNITS.knight.cost);
  assert.equal(g.train(range.id, 'cavalryArcher'), null); const paid = { ...p.resources }; step(g, 3); g.completeResearch(1, 'imperialAge');
  assert.deepEqual(g.cost('unit', 'cavalryArcher'), { wood: 32, gold: 48 }); assert.equal(g.cancelProduction(range.id, 0), true); assert.equal(p.resources.wood, paid.wood + 36); assert.equal(p.resources.gold, paid.gold + 54);
  assert.equal(g.research(stable.id, 'bloodlines'), null); near(stable.queue[0].duration, TECHS.bloodlines.time / 1.2); step(g, 10);
  const s = Game.deserialize(g.serialize()), q = (s.get(stable.id) as Building).queue[0]; near(q.elapsed, 10); near(q.duration, researchTime('bloodlines', p)); step(s, 32); assert.ok(s.state.players[1].techs.includes('bloodlines'));
  g.cancelProduction(stable.id, 0); assert.equal(g.train(stable.id, 'knight'), null); near(stable.queue[0].duration, UNITS.knight.trainTime / 1.2);
  assert.equal(g.train(castle.id, 'tarkan'), null); near(castle.queue[0].duration, 14); g.completeResearch(1, 'conscription'); near(stable.queue[0].duration, UNITS.knight.trainTime / (1.2 * 1.33));
  near(productionRate('stable', p, 'tech'), 1.2); near(productionRate('castle', p, 'tech'), 1);
});

test('both seats pay for Marauders, train from Stables and retain damaged Tarkans and paid queues through Elite research and saving', () => {
  for (const owner of [1, 2] as const) {
    const g = field(owner), p = g.state.players[owner]; g.completeResearch(owner, 'castleAge'); const castle = g.addBuilding('castle', owner, 35, 35), stable = g.addBuilding('stable', owner, 45, 45);
    assert.match(g.train(stable.id, 'tarkan')!, /Marauders/); assert.equal(g.train(castle.id, 'tarkan'), null); step(g, 14.1); const first = g.units(owner)[0]; first.hp -= 25; first.stance = 'noAttack';
    assert.equal(g.research(castle.id, 'marauders'), null); step(g, 20); let s = Game.deserialize(g.serialize()); step(s, 20.1);
    assert.equal(s.train(stable.id, 'tarkan'), null); near((s.get(stable.id) as Building).queue[0].duration, 14 / 1.2); step(s, 12); assert.equal(s.units(owner).filter(u => u.kind === 'tarkan').length, 2);
    s.completeResearch(owner, 'imperialAge'); assert.equal(s.research(castle.id, 'eliteTarkan'), null); step(s, 40); assert.equal(s.train(stable.id, 'tarkan'), null); step(s, 5.1);
    assert.equal(resolvedUnit((s.get(stable.id) as Building).queue[0].kind as UnitKind, s.state.players[owner]), 'eliteTarkan'); assert.equal((s.get(first.id) as Unit).kind, 'eliteTarkan'); assert.equal(s.get(first.id)!.hp, 125); assert.equal(s.get(first.id)!.maxHp, 150);
    s = Game.deserialize(s.serialize()); step(s, 7); assert.equal(s.units(owner).filter(u => u.kind === 'eliteTarkan').length, 3); assert.deepEqual(s.state.players[owner].resources, { food: 8820, wood: 9700, gold: 9120, stone: 10000 });
    assert.equal(p.civilization, 'huns'); assert.match(s.research(castle.id, 'marauders')!, /already/i);
  }
});

test('Tarkans receive cavalry upgrades and actual building bonuses while spears and camels retain their counters', () => {
  const g = field(), p = g.state.players[1]; const tarkan = g.addUnit('tarkan', 1, 40, 40), knight = g.addUnit('knight', 1, 42, 40), castle = g.addBuilding('castle', 2, 40, 45), spear = g.addUnit('spearman', 2, 41, 40), camel = g.addUnit('camel', 2, 42, 41);
  assert.ok(attackDamage(tarkan, castle, g.state) > attackDamage(knight, castle, g.state) * 3); assert.ok(attackDamage(spear, tarkan, g.state) >= 17); assert.ok(attackDamage(camel, tarkan, g.state) > UNITS.camel.attack);
  g.completeResearch(1, 'bloodlines'); g.completeResearch(1, 'husbandry'); g.completeResearch(1, 'plateBardingArmor'); g.completeResearch(1, 'blastFurnace');
  const d = unitStats('tarkan', p); assert.equal(d.hp, 120); near(d.speed, 1.4 * 1.1); assert.equal(d.armor, 2); assert.equal(d.pierceArmor, 5); assert.equal(d.attack, 10);
  castle.hp = 20; tarkan.stance = 'noAttack'; g.rebuildGrid(); g.command([tarkan.id], castle, castle.id); step(g, 5); assert.equal(g.get(castle.id), undefined);
});

test('Huns Trebuchets use 50-percent source accuracy and deterministic saved scatter without upgrading other weapons', () => {
  const g = field(), p = g.state.players[1]; assert.equal(unitStats('trebuchet', p).accuracy, 50); assert.equal(unitStats('trebuchet', g.state.players[2]).accuracy, 15); assert.equal(unitStats('cavalryArcher', p).accuracy, 50);
  const treb = g.addUnit('trebuchet', 1, 40, 40); treb.packed = false; treb.stance = 'noAttack'; const target = g.addUnit('knight', 2, 48, 40); target.hp = target.maxHp = 10000; target.stance = 'noAttack';
  g.rebuildGrid(); g.command([treb.id], target, target.id); g.updateFog(); const s = Game.deserialize(g.serialize());
  for (let i = 0; i < 200; i++) { g.tick(.1); s.tick(.1); assert.deepEqual(s.state.projectiles, g.state.projectiles); assert.equal(s.state.randomState, g.state.randomState); }
  assert.equal(s.get(target.id)!.hp, g.get(target.id)!.hp); assert.equal(ref.olderEffects[448].EffectCommands.find((c: any) => c.Type === 4 && c.A === 42 && c.C === 11).D, 35);
});

test('Atheism halves only enemy relic gold including the Aztec multiplier and survives saving and loss of its Castle', () => {
  for (const owner of [1, 2] as const) {
    const g = field(owner), other = owner === 1 ? 2 : 1; g.state.players[other].civilization = 'aztecs'; g.completeResearch(owner, 'imperialAge'); const castle = g.addBuilding('castle', owner, 35, 35);
    const ownMonastery = g.addBuilding('monastery', owner, 40, 40), enemyMonastery = g.addBuilding('monastery', other, 55, 55); relic(g, ownMonastery); relic(g, enemyMonastery);
    assert.equal(g.research(castle.id, 'atheism'), null); step(g, 59.9); const before = g.state.players[other].resources.gold; step(g, .2); assert.ok(g.state.players[owner].techs.includes('atheism')); assert.ok(g.state.players[other].resources.gold > before);
    near(relicGoldRate(g.state, owner), .5); near(relicGoldRate(g.state, other), .5 * 1.33 * .5); g.deleteEntity(castle.id, owner); step(g, .1);
    const s = Game.deserialize(g.serialize()), own = s.state.players[owner].resources.gold, enemy = s.state.players[other].resources.gold; step(s, 20); near(s.state.players[owner].resources.gold - own, 10); near(s.state.players[other].resources.gold - enemy, 6.65);
    assert.equal(s.state.players[owner].resources.food, 9500); assert.equal(s.state.players[owner].resources.wood, 9700);
  }
});

test('Atheism extends active Wonder and relic victory progress for either holder under the documented global non-stacking policy', () => {
  for (const holder of [1, 2] as const) for (const kind of ['wonder', 'relic'] as const) {
    const g = field(1, true); g.completeResearch(1, 'imperialAge'); const castle = g.addBuilding('castle', 1, 35, 35);
    if (kind === 'wonder') g.addBuilding('wonder', holder, 50, 50); else relic(g, g.addBuilding('monastery', holder, 50, 50));
    g.state.victoryTimers[holder][kind] = 999.8; assert.equal(g.research(castle.id, 'atheism'), null); castle.queue[0].elapsed = 59.9; step(g, .2);
    assert.equal(g.state.status, 'playing'); assert.equal(standardVictoryDuration(g.state), 1500); near(g.state.victoryTimers[holder][kind], 1000);
    const s = Game.deserialize(g.serialize()); s.state.players[2].civilization = 'huns'; s.completeResearch(2, 'atheism'); assert.equal(standardVictoryDuration(s.state), 1500);
    s.state.victoryTimers[holder][kind] = 1499.8; step(s, .3); assert.equal(s.state.status, holder === 1 ? 'victory' : 'defeat');
  }
});

test('private snapshots expose only an active objective duration and offline saves discard that display override', () => {
  const g = field(2, true); g.completeResearch(2, 'atheism'); assert.equal(playerView(g.state, 1).observedVictoryDuration, undefined);
  g.addBuilding('wonder', 1, 40, 40); step(g, .1);
  for (const owner of [1, 2] as const) { const view = playerView(g.state, owner); assert.equal(view.observedVictoryDuration, 1500); assert.deepEqual(view.players[2].techs, []); assert.deepEqual(view.players[2].resources, { food: 0, wood: 0, gold: 0, stone: 0 }); }
  const monastery = g.addBuilding('monastery', 1, 55, 55); relic(g, monastery); assert.equal(playerView(g.state, 1).observedRelicGoldRate, .25); assert.equal(playerView(g.state, 2).observedRelicGoldRate, undefined);
  const raw = JSON.parse(g.serialize()); raw.observedRelicGoldRate = 999; raw.observedVictoryDuration = 1; const s = Game.deserialize(JSON.stringify(raw)); assert.equal(s.state.observedVictoryDuration, undefined); assert.equal(s.state.observedRelicGoldRate, undefined); assert.equal(standardVictoryDuration(s.state), 1500);
});

test('Huns AI uses house-free capacity and researches Marauders before training Tarkans at a Stable', () => {
  const g = field(2), p = g.state.players[2]; g.completeResearch(2, 'castleAge'); const castle = g.addBuilding('castle', 2, 45, 45), stable = g.addBuilding('stable', 2, 55, 55);
  for (const t of ['bloodlines', 'husbandry', 'lightCavalry'] as const) g.completeResearch(2, t);
  updateAI(g); assert.equal(castle.queue[0].kind, 'marauders'); assert.equal(g.buildings(2).some(b => b.kind === 'house'), false); step(g, 40.1); stable.queue = []; updateAI(g);
  assert.equal(stable.queue[0].kind, 'tarkan'); near(stable.queue[0].duration, 14 / 1.2); step(g, 12); assert.ok(g.units(2).some(u => u.kind === 'tarkan')); assert.ok(p.techs.includes('marauders'));
});
