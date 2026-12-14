import type { Building, Point } from './types';
import type { Game } from './engine';

/** RMS nomad_resources adds the first Town Center's cost to normal stockpiles. */
export const NOMAD_RESOURCES = { wood: 275, stone: 100 };

/** Separate older-reference profile: the Horse is not Scout Cavalry. */
export const HORSE_COMBAT = { attacks: {}, armors: { 3: 0, 4: 0, 8: 0, 31: 0 } };

export function completeNomadTown(game: Game, town: Building) {
  const player = game.state.players[town.owner], opening = player.nomadOpening;
  if (town.kind !== 'townCenter' || !opening || opening.settled) return;
  opening.settled = true;
  if (player.civilization === 'huns') opening.horsePending = { x: town.x, y: town.y };
}

/** Blocked exits retain the earned bonus; no duplicate appears after reloading. */
export function updateNomadBonus(game: Game) {
  for (const owner of [1, 2] as const) {
    const opening = game.state.players[owner].nomadOpening;
    if (!opening?.horsePending) continue;
    const point = game.spawnPoint({ ...opening.horsePending, kind: 'townCenter', owner, rally: null }, 'horse');
    if (!point) continue;
    game.addUnit('horse', owner, point.x, point.y); opening.horsePending = null;
    game.notify('Your scouting Horse is ready.', 'success', point, owner);
  }
}

/** Original bounded start layout; this does not execute the native Nomad RMS. */
export const nomadVillagers = (base: Point): Point[] => [
  { x: Math.floor(base.x) - 6.5, y: Math.floor(base.y) - 3.5 },
  { x: Math.floor(base.x) + 6.5, y: Math.floor(base.y) - 2.5 },
  { x: Math.floor(base.x) + .5, y: Math.floor(base.y) + 6.5 },
];
