import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game } from '../src/game/engine';
import { BUILDINGS } from '../src/game/data';
import { attackDamage, buildingStats } from '../src/game/rules';
import type { BuildingKind, Tech, UnitKind } from '../src/game/types';
const ref = JSON.parse(readFileSync(new URL('./fixtures/de-defense-effects.json', import.meta.url), 'utf8'));
const naval = JSON.parse(readFileSync(new URL('./fixtures/de-naval-reference.json', import.meta.url), 'utf8'));
const field = () => {
  const g = new Game(803); g.state.ai.nextThink = g.state.ai.nextRaid = 1e9;
  g.state.nodes = []; g.state.units = []; g.state.terrain.fill(0); g.state.fog.fill(2);
  for (let y = 0; y < g.state.size; y++) for (let x = 40; x < 60; x++) g.state.terrain[y * g.state.size + x] = 2;
  g.rebuildGrid(); return g;
};

test('defense bonuses match the pinned DE attack classes and Heated Shot targets only ship bonus damage', () => {
  const g = field(), p = g.state.players[1];
  const variants: [BuildingKind, number, Tech[]][] = [['tower', 79, []], ['tower', 234, ['guardTower']], ['tower', 235, ['guardTower', 'keep']], ['bombardTower', 236, []], ['castle', 82, []], ['townCenter', 109, []]];
  const multiply = ref.heatedShot.fx.find((x: number[]) => x[0] === 5 && x[2] === 52 && x[3] === 9)[4];
  assert.equal(Math.floor(multiply / 256), 16); assert.equal(multiply % 256, 225);
  const added = ref.heatedShot.fx.find((x: number[]) => x[0] === 4 && x[2] === 3 && x[3] === 9)[4];
  assert.equal(Math.floor(added / 256), 16); assert.equal(added % 256, 4);
  for (const [kind, id, techs] of variants) {
    p.techs = [...techs]; const b = buildingStats(kind, p), attacks = ref.buildings[id].Attacks;
    for (const [name, cls] of [['ship', 16], ['spearman', 27], ['camel', 30]] as const) assert.equal(b.bonuses[name] ?? 0, attacks.find((a: any) => a.Class === cls)?.Amount ?? 0, `${kind} ${id} ${name}`);
    p.techs.push('heatedShot'); const upgraded = buildingStats(kind, p);
    assert.equal(upgraded.attack, b.attack); assert.equal(upgraded.range, b.range);
    const ship = attacks.find((a: any) => a.Class === 16);
    const expected = !ship ? 0 : kind === 'castle' ? ship.Amount + added % 256 : Math.floor(ship.Amount * (multiply % 256) / 100);
    assert.equal(upgraded.bonuses.ship ?? 0, expected, `${kind} ${id}`);
  }
  for (const armors of Object.values(ref.shipArmors) as any[][]) assert.equal(armors.find(a => a.Class === 16).Amount, 0, 'current ship roster has zero ship-class armor');
});

test('ship, spearman and camel counters are separate from base pierce damage and blacksmith upgrades', () => {
  const g = field(), p = g.state.players[1], tower = g.addBuilding('tower', 1, 37.5, 40.5), castle = g.addBuilding('castle', 1, 32, 40);
  const ship = g.addUnit('galley', 2, 42.5, 40.5), spear = g.addUnit('spearman', 2, 30, 30), camel = g.addUnit('camel', 2, 30, 32), knight = g.addUnit('knight', 2, 30, 34);
  assert.equal(attackDamage(tower, ship, g.state), 7); assert.equal(attackDamage(tower, spear, g.state), 7); assert.equal(attackDamage(tower, camel, g.state), 6);
  const land = attackDamage(tower, knight, g.state); g.completeResearch(1, 'heatedShot');
  assert.equal(attackDamage(tower, ship, g.state), 13); assert.equal(attackDamage(tower, knight, g.state), land); assert.equal(attackDamage(castle, ship, g.state), 12);
  for (const [kind, raw] of Object.entries(naval.units) as [UnitKind, any][]) {
    const target = g.addUnit(kind, 2, 45, 40);
    assert.equal(attackDamage(tower, target, g.state), Math.max(0, 5 - raw.PierceArmor) + 11, `${kind} receives the ship bonus, including fishing, transport and trade ships`);
  }
  assert.equal(attackDamage(tower, g.addUnit('tradeCart', 2, 30, 36), g.state), 5, 'land traders receive no ship bonus');
  g.completeResearch(1, 'fletching'); g.completeResearch(1, 'bodkinArrow');
  assert.equal(attackDamage(tower, ship, g.state), 15, 'pierce armor is subtracted before adding the ship-class damage');
  g.completeResearch(1, 'guardTower'); assert.equal(buildingStats('tower', p).bonuses.ship, 15);
  g.completeResearch(1, 'keep'); assert.equal(buildingStats('tower', p).bonuses.ship, 18);
  const bombard = g.addBuilding('bombardTower', 1, 37.5, 45.5); assert.equal(buildingStats('bombardTower', p).bonuses.ship, 90); assert.equal(attackDamage(bombard, ship, g.state), 207);
  const tc = g.addBuilding('townCenter', 1, 30, 48); assert.equal(buildingStats('townCenter', p).bonuses.ship, undefined); assert.equal(attackDamage(tc, ship, g.state), 4);
});

test('tower fires the corrected ship damage in simulation and retains research through save/load', () => {
  const g = field(), tower = g.addBuilding('tower', 1, 37.5, 40.5), ship = g.addUnit('galley', 2, 42.5, 40.5);
  ship.stance = 'noAttack'; g.state.fog.fill(2); g.command([tower.id], ship, ship.id); g.tick(.1);
  assert.equal(ship.hp, ship.maxHp); assert.equal(g.state.projectiles[0].target, ship.id);
  for (let i = 0; i < 8; i++) g.tick(.1);
  assert.equal(ship.hp, ship.maxHp - 7);
  g.completeResearch(1, 'heatedShot'); tower.cooldown = 0; g.tick(.1);
  for (let i = 0; i < 8; i++) g.tick(.1);
  assert.equal(ship.hp, ship.maxHp - 20);
  const loaded = Game.deserialize(g.serialize()), restored = loaded.get(tower.id)!; if (restored.entity !== 'building') assert.fail();
  restored.cooldown = 0; loaded.tick(.1); for (let i = 0; i < 8; i++) loaded.tick(.1); assert.equal(loaded.get(ship.id)!.hp, ship.maxHp - 33);
});

test('Town Center construction follows foundation 621, not the completed unit 109 train-time field', () => {
  assert.equal(ref.townCenterFoundation.StackUnitID, 109);
  assert.equal(ref.buildings[109].TrainTime, 100);
  assert.equal(ref.townCenterFoundation.TrainTime, 150);
  assert.equal(ref.exportedTownCenter.buildTime, 150);
  assert.equal(BUILDINGS.townCenter.buildTime, 150);
});
