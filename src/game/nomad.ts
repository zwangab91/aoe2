import type { Point } from './types';

/** RMS nomad_resources adds the first Town Center's cost to normal stockpiles. */
export const NOMAD_RESOURCES = { wood: 275, stone: 100 };

/** Original bounded start layout; this does not execute the native Nomad RMS. */
export const nomadVillagers = (base: Point): Point[] => [
  { x: Math.floor(base.x) - 6.5, y: Math.floor(base.y) - 3.5 },
  { x: Math.floor(base.x) + 6.5, y: Math.floor(base.y) - 2.5 },
  { x: Math.floor(base.x) + .5, y: Math.floor(base.y) + 6.5 },
];
