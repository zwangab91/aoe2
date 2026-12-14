import { UNITS } from './data';
import { findPath } from './pathfinding';
import type { Point, ResourceNode, Unit } from './types';

// Supplementary DE 147949 extraction; the primary 188329 tree omits wildlife.
export const DEER = { hp: 5, food: 140, speed: .737, sight: 2, decay: .25 } as const;
// Explicit engine policy, not values established by the extracted native tasks.
export const DEER_BEHAVIOR = { flightDistance: 4, returnDelay: 10, retryDelay: 1 } as const;
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Check every crossed cell, including both sides of a diagonal corner. */
export function animalLineClear(size: number, blocked: Uint8Array, a: Point, b: Point): boolean {
  const clear = (x: number, y: number) => x >= 0 && y >= 0 && x < size && y < size && !blocked[y * size + x];
  const steps = Math.max(1, Math.ceil(distance(a, b) * 10));
  let px = Math.floor(a.x), py = Math.floor(a.y);
  for (let i = 1; i <= steps; i++) {
    const x = Math.floor(a.x + (b.x - a.x) * i / steps), y = Math.floor(a.y + (b.y - a.y) * i / steps);
    if (!clear(x, y) || x !== px && y !== py && (!clear(x, py) || !clear(px, y))) return false;
    px = x; py = y;
  }
  return true;
}

function escapePoint(n: ResourceNode, threat: Unit, size: number, blocked: Uint8Array): Point | null {
  const direction = distance(n, threat) < .001 ? n.id % 8 * Math.PI / 4 : Math.atan2(n.y - threat.y, n.x - threat.x);
  for (const length of [DEER_BEHAVIOR.flightDistance, 3, 2, 1, .5]) for (const turn of [0, Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2]) {
    const point = { x: n.x + Math.cos(direction + turn) * length, y: n.y + Math.sin(direction + turn) * length };
    if (distance(point, threat) > distance(n, threat) && animalLineClear(size, blocked, n, point)) return point;
  }
  return null;
}

/** Neutral deer react to either player's living land units, including a hunter's hit. */
export function updateDeer(n: ResourceNode, units: Unit[], size: number, blocked: Uint8Array, dt: number) {
  const state = n.deer ??= { home: { x: n.x, y: n.y }, mode: 'idle', rest: 0, path: [], retry: 0 };
  state.retry = Math.max(0, state.retry - dt);
  const eligible = (u: Unit) => u.hp > 0 && !u.garrisonedIn && UNITS[u.kind].domain !== 'water';
  const attacker = n.target == null ? undefined : units.find(u => u.id === n.target && eligible(u));
  n.target = null; // A surviving hunting hit is a one-shot alarm, not a permanent chase target.
  let threat = attacker;
  let closest: number = DEER.sight;
  if (!threat) for (const u of units) {
    const d = distance(n, u);
    if (eligible(u) && (d < closest || d === closest && (!threat || u.id < threat.id))) { threat = u; closest = d; }
  }
  if (threat) {
    state.rest = 0;
    if (attacker || (state.mode !== 'flee' || !n.destination) && !state.retry) {
      n.destination = escapePoint(n, threat, size, blocked);
      state.mode = 'flee'; state.path = n.destination ? [{ ...n.destination }] : [];
      state.retry = n.destination ? 0 : DEER_BEHAVIOR.retryDelay;
    }
  } else if (!n.destination) {
    state.rest = Math.min(DEER_BEHAVIOR.returnDelay, state.rest + dt);
    if (state.rest >= DEER_BEHAVIOR.returnDelay && distance(n, state.home) > .15 && !state.retry) {
      n.destination = { ...state.home }; state.mode = 'return'; state.path = [];
    }
  }
  if (!n.destination) return;
  if (state.mode === 'return' && !state.path.length && !state.retry) {
    state.path = findPath(size, blocked, n, n.destination, .15);
    if (!state.path.length && distance(n, n.destination) > .15) state.retry = DEER_BEHAVIOR.retryDelay;
  }
  let remaining = DEER.speed * dt;
  while (remaining > 1e-8 && state.path.length) {
    const next = state.path[0], d = distance(n, next), amount = Math.min(d, remaining);
    const point = d > 1e-8 ? { x: n.x + (next.x - n.x) / d * amount, y: n.y + (next.y - n.y) / d * amount } : { ...next };
    if (!animalLineClear(size, blocked, n, point)) {
      state.path = []; state.retry = DEER_BEHAVIOR.retryDelay;
      if (state.mode === 'flee') n.destination = null;
      break;
    }
    n.x = point.x; n.y = point.y; remaining -= amount;
    if (d <= amount + 1e-8) state.path.shift();
  }
  if (!state.path.length && distance(n, n.destination ?? n) <= .15) {
    n.destination = null; state.mode = 'idle'; state.rest = 0;
  }
}
