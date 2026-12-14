import { UNIT_RADII } from './ranged-data';
import type { GameState, Point, Projectile, UnitKind } from './types';

// Simulation-owned PRNG: firing and saves reproduce the same scatter sequence.
export function randomShot(state: Pick<GameState, 'randomState'>): number {
  state.randomState = (state.randomState + 0x6d2b79f5) >>> 0;
  let t = state.randomState;
  t = Math.imul(t ^ t >>> 15, t | 1);
  t ^= t + Math.imul(t ^ t >>> 7, t | 61);
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
}
export function interceptPoint(origin: Point, target: Point, velocity: Point, speed: number): Point {
  const x = target.x - origin.x, y = target.y - origin.y;
  const a = velocity.x ** 2 + velocity.y ** 2 - speed ** 2, b = 2 * (x * velocity.x + y * velocity.y), c = x * x + y * y;
  const discriminant = b * b - 4 * a * c;
  if (discriminant < 0) return { ...target };
  const roots = Math.abs(a) < 1e-9 ? [-c / b] : [(-b - Math.sqrt(discriminant)) / (2 * a), (-b + Math.sqrt(discriminant)) / (2 * a)];
  const time = Math.min(...roots.filter(t => Number.isFinite(t) && t >= 0));
  return Number.isFinite(time) ? { x: target.x + velocity.x * time, y: target.y + velocity.y * time } : { ...target };
}
export const unitRadius = (kind: UnitKind) => kind === 'horse' ? .3 : kind === 'king' || kind === 'commander' ? .25 : UNIT_RADII[kind];
export function projectilePosition(shot: Projectile): Point {
  const t = Math.min(1, shot.elapsed / shot.duration);
  return { x: shot.x + (shot.tx - shot.x) * t, y: shot.y + (shot.ty - shot.y) * t };
}

/** Sweep the entire tick segment so a fast bolt cannot skip a small hitbox. */
export function segmentHitsCircle(from: Point, to: Point, center: Point, radius: number): boolean {
  const dx = to.x - from.x, dy = to.y - from.y, length2 = dx * dx + dy * dy;
  const t = length2 ? Math.max(0, Math.min(1, ((center.x - from.x) * dx + (center.y - from.y) * dy) / length2)) : 0;
  return (from.x + dx * t - center.x) ** 2 + (from.y + dy * t - center.y) ** 2 <= radius ** 2 + 1e-10;
}

/** A building footprint expanded by a circular projectile, including rounded corners. */
export function segmentHitsBox(from: Point, to: Point, center: Point, half: number, radius: number): boolean {
  const rectangle = (hx: number, hy: number) => {
    let enter = 0, leave = 1;
    for (const [start, delta, extent] of [[from.x - center.x, to.x - from.x, hx], [from.y - center.y, to.y - from.y, hy]]) {
      if (Math.abs(delta) < 1e-12) { if (Math.abs(start) > extent) return false; continue; }
      const a = (-extent - start) / delta, b = (extent - start) / delta;
      enter = Math.max(enter, Math.min(a, b)); leave = Math.min(leave, Math.max(a, b));
      if (enter > leave) return false;
    }
    return true;
  };
  if (rectangle(half + radius, half) || rectangle(half, half + radius)) return true;
  return [-half, half].some(x => [-half, half].some(y => segmentHitsCircle(from, to, { x: center.x + x, y: center.y + y }, radius)));
}
