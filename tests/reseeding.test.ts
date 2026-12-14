import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/game/engine';
import { BUILDINGS } from '../src/game/data';
import type { Building, Owner, Unit } from '../src/game/types';

const step = (g: Game, seconds: number) => { for (let i = 0; i < Math.round(seconds * 10); i++) g.tick(.1); };
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-7, `${a} != ${b}`);
function field(kind: 'farm' | 'fishTrap', owner: Owner = 1) {
  const g = new Game(803, 'standard', { civilization: 'britons', enemyCivilization: 'britons' });
  g.state.units = []; g.state.nodes = []; g.state.buildings = []; g.state.terrain.fill(kind === 'fishTrap' ? 2 : 0);
  g.state.fog.fill(2); g.state.opponentView.fog.fill(2); g.state.fogTimer = 1e9; g.state.ai.nextThink = g.state.ai.nextRaid = 1e9;
  g.addBuilding('townCenter', 1, 5, 5); g.addBuilding('townCenter', 2, 90, 90);
  g.addBuilding(kind === 'farm' ? 'mill' : 'dock', owner, 32, 40.5);
  const farm = g.addBuilding(kind, owner, 42, 40.5); farm.amount = 0; farm.autoReseed = true;
  const worker = g.addUnit(kind === 'farm' ? 'villager' : 'fishingShip', owner, 40.5, 40.5);
  const price = BUILDINGS[kind].cost.wood!;
  for (const p of Object.values(g.state.players)) p.resources = { food: 10000, wood: 10000, gold: 10000, stone: 10000 };
  g.state.players[owner].resources.wood = price - 1; g.rebuildGrid(); g.setOrder(worker, { type: 'gather', target: farm.id });
  return { g, farm, worker, price };
}

test('empty farms and fish traps wait for their own wood without repeated empty delivery trips', () => {
  for (const kind of ['farm', 'fishTrap'] as const) for (const owner of [1, 2] as const) {
    const { g, farm, worker, price } = field(kind, owner), p = g.state.players[owner]; step(g, 5);
    const position = { x: worker.x, y: worker.y };
    for (let i = 0; i < 200; i++) {
      g.tick(.1); assert.equal(worker.order.type, 'gather'); near(worker.x, position.x); near(worker.y, position.y);
    }
    near(worker.carrying, 0); near(p.resources.wood, price - 1); near(p.gathered.food, 0); near(farm.amount, 0);
    p.resources.wood++; step(g, .1);
    assert.equal(worker.order.type, 'build'); near(p.resources.wood, 0); near(farm.progress, 0);
    assert.equal(farm.amount, kind === 'farm' ? 175 : 715);
    step(g, BUILDINGS[kind].buildTime + 10);
    near(farm.progress, 1); assert.equal(worker.order.type, 'gather'); assert.ok(worker.carrying > 0);
    near(p.resources.wood, 0); near(g.state.players[owner === 1 ? 2 : 1].resources.wood, 10000);
  }
});

test('waiting workers deliver their last food once and resume a saved farm or trap when wood arrives', () => {
  for (const kind of ['farm', 'fishTrap'] as const) {
    const { g, farm, worker, price } = field(kind); worker.carrying = 3.25; worker.carryKind = 'food';
    let returns = 0, previous = worker.order.type;
    for (let i = 0; i < 1000; i++) { g.tick(.1); if (worker.order.type === 'return' && previous !== 'return') returns++; previous = worker.order.type; }
    assert.equal(returns, 1); near(worker.carrying, 0); near(g.state.players[1].resources.food, 10003.25); near(g.state.players[1].gathered.food, 3.25);
    assert.equal(worker.order.type, 'gather');
    const loaded = Game.deserialize(g.serialize());
    for (const game of [g, loaded]) {
      if (kind === 'farm') game.completeResearch(1, 'horseCollar');
      game.state.players[1].resources.wood = price; step(game, .1);
      const savedFarm = game.get(farm.id) as Building, savedWorker = game.get(worker.id) as Unit;
      near(savedFarm.amount, kind === 'farm' ? 250 : 715); near(game.state.players[1].resources.wood, 0); assert.equal(savedWorker.order.type, 'build');
      step(game, BUILDINGS[kind].buildTime + 10); assert.ok(savedWorker.carrying > 0); near(game.state.players[1].resources.food, 10003.25);
    }
  }
});

test('manual orders, disabled reseeding and destroyed sources release waiting workers without charging wood', () => {
  for (const action of ['move', 'disable', 'destroy'] as const) {
    const { g, farm, worker, price } = field('farm'); step(g, 5);
    if (action === 'move') g.command([worker.id], { x: 50.5, y: 40.5 });
    if (action === 'disable') farm.autoReseed = false;
    if (action === 'destroy') farm.hp = 0;
    step(g, 25); g.state.players[1].resources.wood = price; step(g, 25);
    near(g.state.players[1].resources.wood, price); assert.equal(worker.order.type, 'idle');
    if (action !== 'destroy') { near(farm.amount, 0); near(farm.progress, 1); }
  }
});
