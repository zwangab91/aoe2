import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/game/engine';
import { BUILDINGS } from '../src/game/data';
import { findPath } from '../src/game/pathfinding';

function advance(game: Game, seconds: number) { for (let i = 0; i < seconds * 20; i++) game.tick(.05); }
function playerTown(game: Game) { return game.buildings(1).find(b => b.kind === 'townCenter')!; }

test('seeded scenarios are reproducible and entity IDs stay unique', () => {
  const a = new Game(53), b = new Game(53), c = new Game(54);
  assert.equal(a.serialize(), b.serialize());
  assert.notDeepEqual(a.state.nodes, c.state.nodes);
  for (let i = 0; i < 1400; i++) a.addUnit('villager', 1, 10.5, 10.5);
  const entities = [...a.state.nodes, ...a.state.units, ...a.state.buildings];
  assert.equal(new Set(entities.map(e => e.id)).size, entities.length);
});

test('villagers travel, gather, deposit, and resume their job', () => {
  const game = new Game();
  const villager = game.units(1).find(u => u.kind === 'villager')!;
  const berries = game.state.nodes.filter(n => n.kind === 'berries').sort((a, b) => Math.hypot(a.x - villager.x, a.y - villager.y) - Math.hypot(b.x - villager.x, b.y - villager.y))[0];
  const before = game.state.players[1].resources.food;
  game.command([villager.id], berries, berries.id);
  advance(game, 60);
  assert.ok(game.state.players[1].resources.food >= before + 20, 'food must be delivered to the stockpile');
  assert.ok(berries.amount < 225);
  assert.ok(['gather', 'return'].includes(villager.order.type));
});

test('training charges once, completes, and respects reserved housing', () => {
  const game = new Game(), town = playerTown(game);
  const before = game.population(1);
  assert.equal(game.train(town.id, 'villager'), null);
  assert.equal(game.state.players[1].resources.food, 200);
  advance(game, 13);
  assert.equal(game.population(1), before + 1);
  game.state.players[1].resources.food = 5000;
  while (game.population(1) < game.capacity(1) - 1) game.addUnit('villager', 1, 14, 33);
  assert.equal(game.train(town.id, 'villager'), null);
  assert.match(game.train(town.id, 'villager')!, /Population/);
  assert.equal(game.cancelProduction(town.id, 0), true);
  assert.equal(game.train(town.id, 'villager'), null);
});

test('valid construction consumes resources and raises capacity on completion only', () => {
  const game = new Game();
  const worker = game.units(1).find(u => u.kind === 'villager')!;
  const cap = game.capacity(1), wood = game.state.players[1].resources.wood;
  const result = game.place('house', 16, 35, [worker.id]);
  assert.notEqual(typeof result, 'string');
  if (typeof result === 'string') return;
  assert.equal(game.capacity(1), cap);
  assert.equal(game.state.players[1].resources.wood, wood - BUILDINGS.house.cost.wood!);
  advance(game, 30);
  assert.equal(result.progress, 1);
  assert.equal(game.capacity(1), cap + 5);
  assert.match(game.place('house', 16, 35, [worker.id]) as string, /obstructed|occupied/);
});

test('age research unlocks buildings and duplicate research cannot charge twice', () => {
  const game = new Game(), town = playerTown(game);
  game.state.players[1].resources.food = 1000;
  assert.match(game.canPlace('stable', 17.5, 35.5)!, /Feudal/);
  assert.equal(game.research(town.id, 'feudal'), null);
  assert.match(game.research(town.id, 'feudal')!, /already/);
  assert.equal(game.state.players[1].resources.food, 650);
  advance(game, 36);
  assert.equal(game.state.players[1].age, 2);
  assert.equal(game.canPlace('stable', 17.5, 35.5), null);
});

test('A* routes around obstacles without cutting diagonally through walls', () => {
  const grid = new Uint8Array(100);
  for (let y = 0; y < 9; y++) grid[y * 10 + 4] = 1;
  const path = findPath(10, grid, { x: 1.5, y: 1.5 }, { x: 8.5, y: 1.5 });
  assert.ok(path.length > 15);
  assert.ok(path.some(p => p.y === 9.5));
  assert.deepEqual(path.at(-1), { x: 8.5, y: 1.5 });
  let prev = { x: 1.5, y: 1.5 };
  for (const p of path) {
    assert.equal(grid[Math.floor(p.y) * 10 + Math.floor(p.x)], 0);
    if (p.x !== prev.x && p.y !== prev.y) {
      assert.equal(grid[Math.floor(prev.y) * 10 + Math.floor(p.x)], 0);
      assert.equal(grid[Math.floor(p.y) * 10 + Math.floor(prev.x)], 0);
    }
    prev = p;
  }
});

test('saved games restore simulation state and reject malformed input', () => {
  const game = new Game();
  game.train(playerTown(game).id, 'villager');
  advance(game, 7);
  const loaded = Game.deserialize(game.serialize());
  assert.equal(loaded.population(1), game.population(1));
  assert.deepEqual(loaded.state.players, game.state.players);
  assert.deepEqual(loaded.state.buildings, game.state.buildings);
  advance(game, 10); advance(loaded, 10);
  assert.deepEqual(loaded.state.units, game.state.units);
  assert.throws(() => Game.deserialize('{'), /valid JSON/);
  assert.throws(() => Game.deserialize('{"version":99}'), /incompatible/);
  const broken = JSON.parse(game.serialize());
  broken.units[0].path = [{ x: 1e30, y: null }];
  assert.throws(() => Game.deserialize(JSON.stringify(broken)), /damaged/);
});

test('enemy builds a functioning economy and sends a war party', () => {
  const game = new Game(803, 'veteran');
  advance(game, 165);
  assert.ok(game.state.players[2].gathered.food > 100);
  assert.ok(game.state.players[2].gathered.wood > 50);
  assert.ok(game.state.ai.raids > 0);
  assert.ok(game.state.events.some(e => e.text.includes('war party')));
});

test('victory and defeat are terminal and require the appropriate strongholds', () => {
  const game = new Game();
  game.buildings(2).find(b => b.kind === 'castle')!.hp = 0;
  game.tick(.05);
  assert.equal(game.state.status, 'playing');
  game.buildings(2).find(b => b.kind === 'townCenter')!.hp = 0;
  game.tick(.05);
  assert.equal(game.state.status, 'victory');
  const endedAt = game.state.time;
  advance(game, 3);
  assert.equal(game.state.time, endedAt);
  const defeat = new Game();
  playerTown(defeat).hp = 0;
  defeat.tick(.05);
  assert.equal(defeat.state.status, 'defeat');
});

test('a combined army crosses the river and wins through real combat', () => {
  const game = new Game(803, 'relaxed');
  // A controlled siege fixture isolates pathfinding, targeting, defensive fire,
  // armor, damage, destruction, and victory without random production timing.
  game.state.units = game.state.units.filter(u => u.owner === 1 && u.kind === 'villager');
  game.state.buildings = game.state.buildings.filter(b => b.owner === 1 || b.kind === 'townCenter' || b.kind === 'castle');
  game.state.ai.nextThink = 1e9;
  game.state.ai.nextRaid = 1e9;
  game.rebuildGrid();
  const army = [];
  for (let i = 0; i < 12; i++) army.push(game.addUnit('knight', 1, 24.5 + i % 3, 26.5 + Math.floor(i / 3)));
  for (let i = 0; i < 5; i++) army.push(game.addUnit('ram', 1, 23.5, 26.5 + i));
  const target = game.buildings(2).find(b => b.kind === 'townCenter')!;
  game.command(army.map(u => u.id), target, undefined, true);
  let crossed = false;
  for (let i = 0; i < 7000 && game.state.status === 'playing'; i++) {
    game.tick(.05);
    crossed ||= game.units(1).some(u => u.kind !== 'villager' && u.x > 33);
  }
  assert.ok(crossed, 'units must navigate an actual river crossing');
  assert.ok(game.state.players[1].kills >= 2, 'both strongholds must be destroyed by damage');
  assert.equal(game.state.status, 'victory');
  assert.ok(game.state.players[1].lost > 0, 'enemy defensive fire must inflict real losses');
});

test('initial units are on walkable tiles across varied seeds', () => {
  for (const seed of [1, 53, 803, 49351, 999999]) {
    const game = new Game(seed);
    for (const unit of game.state.units) assert.equal(game.blocked[Math.floor(unit.y) * game.state.size + Math.floor(unit.x)], 0, `${unit.kind} starts inside an obstacle for seed ${seed}`);
  }
});
