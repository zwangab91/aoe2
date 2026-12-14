import { animalLineClear } from './deer';
import { findPath } from './pathfinding';
import type { Point, ResourceNode } from './types';

// Navigation policy belongs to this engine; it does not reproduce native steering.
export const ANIMAL_ROUTE_RETRY = 1;
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

export function stopHerd(node: ResourceNode) {
  node.destination = null;
  delete node.herdQueue;
  delete node.animalRoute;
  if (node.sheepMotion) node.sheepMotion.moving = false;
}

export function commandHerd(node: ResourceNode, point: Point, queued: boolean) {
  if (queued && node.destination) {
    const queue = node.herdQueue ??= [];
    if (queue.length < 100) queue.push({ ...point });
    return;
  }
  stopHerd(node);
  node.destination = { ...point };
}

/** Cached land routes, with safe direct travel when the complete segment is clear. */
export function moveAnimal(node: ResourceNode, goal: Point, speed: number, dt: number, size: number, blocked: Uint8Array, range = .15): boolean {
  const before = { x: node.x, y: node.y };
  if (node.sheepMotion) node.sheepMotion.moving = false;
  if (distance(node, goal) <= range + 1e-8) { delete node.animalRoute; return true; }
  const route = node.animalRoute ??= { goal: { ...goal }, path: [], retry: 0 };
  route.retry = Math.max(0, route.retry - dt);
  if (distance(route.goal, goal) > .5) { route.goal = { ...goal }; route.path = []; route.retry = 0; }
  let remaining = speed * dt;
  if (animalLineClear(size, blocked, node, goal)) {
    const d = distance(node, goal), amount = Math.min(remaining, d - range);
    node.x += (goal.x - node.x) / d * amount;
    node.y += (goal.y - node.y) / d * amount;
    route.path = []; route.retry = 0;
  } else {
    if (!route.path.length && !route.retry) {
      route.goal = { ...goal };
      route.path = findPath(size, blocked, node, goal, range);
      if (!route.path.length) route.retry = ANIMAL_ROUTE_RETRY;
    }
    while (remaining > 1e-8 && route.path.length) {
      const next = route.path[0], d = distance(node, next), amount = Math.min(d, remaining);
      const point = d > 1e-8 ? { x: node.x + (next.x - node.x) / d * amount, y: node.y + (next.y - node.y) / d * amount } : { ...next };
      if (!animalLineClear(size, blocked, node, point)) { route.path = []; route.retry = ANIMAL_ROUTE_RETRY; break; }
      node.x = point.x; node.y = point.y; remaining -= amount;
      if (d <= amount + 1e-8) route.path.shift();
    }
  }
  if (node.kind === 'sheep' && distance(node, before) > 1e-8) node.sheepMotion = { facing: Math.atan2(node.y - before.y, node.x - before.x), moving: true };
  if (distance(node, goal) <= range + 1e-8) { delete node.animalRoute; if (node.sheepMotion) node.sheepMotion.moving = false; return true; }
  return false;
}
