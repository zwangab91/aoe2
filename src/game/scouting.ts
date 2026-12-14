import { BUILDINGS, UNITS } from './data';
import type { Game } from './engine';
import { isShip, unitStats } from './rules';
import { buildingMemories, fogFor } from './visibility';
import type { BuildingMemory, Point, Unit } from './types';

export type KnownTarget = BuildingMemory | Pick<Unit, 'entity' | 'id' | 'kind' | 'owner' | 'x' | 'y'>;

/** Enemy buildings are observations; moving enemies must be in current sight. */
export function knownTargets(game: Game): KnownTarget[] {
  const buildings = buildingMemories(game.state, 2);
  const units = game.units(1).filter(u => !u.garrisonedIn && game.isVisible(u, 2)).map(u => ({ entity: u.entity, id: u.id, kind: u.kind, owner: u.owner, x: u.x, y: u.y }));
  return [...buildings, ...units].sort((a, b) => {
    const priority = (e: KnownTarget) => e.kind === 'townCenter' ? 0 : e.entity === 'memory' ? 1 : 2;
    return priority(a) - priority(b) || a.id - b.id;
  });
}

/** Attack-move needs walkable ground, not the occupied center of a building. */
export function approachTarget(game: Game, unit: Unit, target: KnownTarget): Point | null {
  if (target.entity === 'unit') { const point = game.openPoint(target, unit.owner); return game.canReach(unit, point) ? point : null; }
  const half = BUILDINGS[target.kind].size / 2, points: Point[] = [];
  for (let y = Math.floor(target.y - half) - 1; y <= target.y + half; y++) for (let x = Math.floor(target.x - half) - 1; x <= target.x + half; x++) {
    if (x >= Math.floor(target.x-half) && x < target.x+half && y >= Math.floor(target.y-half) && y < target.y+half) continue;
    if (x < 1 || y < 1 || x >= game.state.size - 1 || y >= game.state.size - 1 || game.gridFor(unit)[y * game.state.size + x]) continue;
    points.push({ x: x + .5, y: y + .5 });
  }
  points.sort((a, b) => Math.hypot(a.x-unit.x, a.y-unit.y) - Math.hypot(b.x-unit.x, b.y-unit.y));
  return points.find(point => game.canReach(unit, point)) ?? null;
}

/** Choose reachable explored ground bordering darkness, without enemy coordinates. */
export function explorationTarget(game: Game, unit: Unit): Point | null {
  const { size } = game.state, fog = fogFor(game.state, unit.owner), grid = game.gridFor(unit);
  const seen = new Uint8Array(size * size), queue = new Int32Array(size * size);
  const first = Math.floor(unit.y) * size + Math.floor(unit.x);
  let head = 0, tail = 1, best = -Infinity, target: Point | null = null;
  queue[0] = first; seen[first] = 1;
  const radius = Math.ceil(unitStats(unit.kind, game.state.players[unit.owner]).vision ?? 6);
  while (head < tail) {
    const index = queue[head++], x = index % size, y = Math.floor(index / size);
    let frontier = false;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const nx = x + dx, ny = y + dy, next = ny * size + nx;
      if (nx < 1 || ny < 1 || nx >= size - 1 || ny >= size - 1) continue;
      if (!fog[next]) { frontier = true; continue; }
      if (seen[next] || grid[next] || dx && dy && (grid[y * size + nx] || grid[ny * size + x])) continue;
      seen[next] = 1; queue[tail++] = next;
    }
    if (!frontier || grid[index] || Math.hypot(x + .5 - unit.x, y + .5 - unit.y) < 1) continue;
    let gain = 0;
    for (let dy = -radius; dy <= radius; dy += 2) for (let dx = -radius; dx <= radius; dx += 2) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < size && ny < size && dx * dx + dy * dy < radius * radius && !fog[ny * size + nx]) gain++;
    }
    const distance = Math.hypot(x + .5 - unit.x, y + .5 - unit.y);
    const score = gain / (4 + distance) - Math.hypot(x - size / 2, y - size / 2) / size * 2;
    if (gain && score > best) { best = score; target = { x: x + .5, y: y + .5 }; }
  }
  return target;
}

export function explore(game: Game, unit: Unit, attack = false): boolean {
  const target = explorationTarget(game, unit);
  if (!target) return false;
  game.setOrder(unit, { type: attack ? 'attackMove' : 'move', x: target.x, y: target.y }); return true;
}

/** Discovered shores without an existing land scouting party can receive one. */
export function explorationLanding(game: Game, ship: Unit, home: Point): Point | null {
  const { size } = game.state, fog = fogFor(game.state, ship.owner);
  const land = game.gridFor({ kind: 'villager', owner: ship.owner }), water = game.gridFor(ship);
  // An unloaded party explores its own known land component. Repeatedly
  // ferrying more troops there can strand the entire army on a small island.
  // Enemy positions and unexplored tiles do not seed this search.
  const starts = [game.openPoint(home, ship.owner), ...game.units(ship.owner).filter(u => !u.garrisonedIn && !isShip(u.kind) && u.kind !== 'villager' && UNITS[u.kind].attack > 0)];
  const connected = new Uint8Array(size * size), queue: number[] = [];
  for (const start of starts) {
    const i = Math.floor(start.y) * size + Math.floor(start.x);
    if (!connected[i] && fog[i] && !land[i]) { connected[i] = 1; queue.push(i); }
  }
  for (let i = 0; i < queue.length; i++) {
    const index = queue[i], x = index % size, y = Math.floor(index / size);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy, next = ny * size + nx;
      if (nx < 1 || ny < 1 || nx >= size - 1 || ny >= size - 1 || connected[next] || !fog[next] || land[next]) continue;
      connected[next] = 1; queue.push(next);
    }
  }
  const shores: { land: Point; water: Point; distance: number }[] = [];
  for (let y = 1; y < size - 1; y++) for (let x = 1; x < size - 1; x++) {
    const i = y * size + x;
    // Do not ferry an army to a merely disconnected pocket of its home coast.
    // This distance preference uses the known home location, not enemy data.
    if (!fog[i] || land[i] || connected[i] || !water[i] || Math.hypot(x + .5 - home.x, y + .5 - home.y) < size / 3) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const next = (y + dy) * size + x + dx;
      if (fog[next] && !water[next]) shores.push({ land: { x: x + .5, y: y + .5 }, water: { x: x + dx + .5, y: y + dy + .5 }, distance: Math.hypot(x - ship.x, y - ship.y) });
    }
  }
  shores.sort((a, b) => a.distance - b.distance);
  return shores.find(s => game.canReach(ship, s.water))?.land ?? null;
}

export function updateScout(game: Game): void {
  let scout = game.units(2).find(u => u.id === game.state.ai.scout && !u.garrisonedIn);
  if (!scout) {
    const candidates = game.units(2).filter(u => !u.garrisonedIn && !isShip(u.kind) && (UNITS[u.kind].attack > 0 || u.kind === 'horse') && !['villager', 'siege'].includes(UNITS[u.kind].class) && u.order.type !== 'board');
    scout = candidates.find(u => ['horse', 'scout', 'lightCavalry', 'hussar', 'eagleScout', 'eagleWarrior', 'eliteEagleWarrior'].includes(u.kind)) ?? candidates.find(u => u.order.type === 'idle');
    game.state.ai.scout = scout?.id ?? null;
  }
  if (!scout) return;
  scout.stance = 'defensive';
  // Defend against an observed pursuer instead of letting it kill a moving
  // scout. This does not select distant workers or an undiscovered base.
  if (game.state.time - scout.lastHit < 3 && scout.order.type !== 'attack') {
    const threat = game.units(1).filter(u => game.isVisible(u, 2) && !u.garrisonedIn && UNITS[u.kind].attack > 0 && Math.hypot(u.x-scout!.x, u.y-scout!.y) < 5).sort((a, b) => Math.hypot(a.x-scout!.x, a.y-scout!.y) - Math.hypot(b.x-scout!.x, b.y-scout!.y))[0];
    if (threat) {
      if (scout.kind === 'horse') {
        const length = Math.hypot(scout.x - threat.x, scout.y - threat.y) || 1;
        const point = game.openPoint({ x: Math.max(1, Math.min(game.state.size - 2, scout.x + (scout.x - threat.x) / length * 5)), y: Math.max(1, Math.min(game.state.size - 2, scout.y + (scout.y - threat.y) / length * 5)) }, scout.owner);
        if (game.canReach(scout, point)) game.setOrder(scout, { type: 'move', ...point });
      } else game.setOrder(scout, { type: 'attack', target: threat.id });
      return;
    }
  }
  const stuck = scout.order.type === 'move' && !scout.path.length && scout.pathTimer > 0;
  if (scout.order.type === 'idle' || stuck) explore(game, scout);
}
