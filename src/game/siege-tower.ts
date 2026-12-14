import type { Building, Order, Point } from './types';

type Unload = Extract<Order, { type: 'unload' }>;
export const isTowerWall = (b: Building) => (b.kind === 'wall' || b.kind === 'palisade') && b.hp > 0 && b.progress === 1;
const centered = (p: Point) => Number.isInteger(p.x - .5) && Number.isInteger(p.y - .5);

/** One clear tile on either side of a single wall. Gates and stacked walls need their own geometry. */
export function validTowerUnload(order: Unload): boolean {
  const dx = Math.abs(order.x - order.land.x), dy = Math.abs(order.y - order.land.y);
  return centered(order) && centered(order.land) && (dx === 0 && dy === 0 || dx === 2 && dy === 0 || dx === 0 && dy === 2);
}
export function towerCrossings(wall: Building, size: number, grid: Uint8Array): Unload[] {
  if (!isTowerWall(wall) || !centered(wall)) return [];
  const clear = (p: Point) => p.x > 0 && p.y > 0 && p.x < size - 1 && p.y < size - 1 && !grid[Math.floor(p.y) * size + Math.floor(p.x)];
  return [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]): Unload => ({
    type: 'unload', x: wall.x - dx, y: wall.y - dy, land: { x: wall.x + dx, y: wall.y + dy },
  })).filter(o => clear(o) && clear(o.land));
}
