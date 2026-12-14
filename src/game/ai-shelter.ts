import { UNITS } from './data';
import type { Game } from './engine';
import type { Point, Unit } from './types';

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
// Original AI policies; these are not measured native DE alarm thresholds.
const TOWN_RADIUS = 25, WORKER_RADIUS = 8, QUIET_TIME = 12;

export function shelterEconomy(game: Game, seen: Unit[]) {
  const towns = game.buildings(2).filter(b => b.kind === 'townCenter' && b.progress === 1);
  const alarms = game.state.ai.shelterUntil ?? {};
  const workers = game.units(2).filter(u => u.kind === 'villager');
  const bookmarked = (id: number) => workers.some(u => u.shelter?.bell === id);
  for (const id of Object.keys(alarms)) if (!towns.some(b => b.id === Number(id) && (b.bellRinging || bookmarked(b.id)))) delete alarms[id];
  for (const town of towns) {
    // Do not take ownership of a manually rung bell from an imported save.
    if (town.bellRinging && alarms[town.id] === undefined) continue;
    const threats = seen.filter(u => distance(u, town) <= TOWN_RADIUS);
    const endangered = new Set(workers.filter(u => !u.garrisonedIn && !u.shelter && !['garrison', 'board'].includes(u.order.type) && distance(u, town) <= TOWN_RADIUS && threats.some(t => distance(u, t) <= Math.max(WORKER_RADIUS, UNITS[t.kind].range + 2))).map(u => u.id));
    if (alarms[town.id] === undefined) {
      if (!endangered.size || game.townBell(town.id, 2, endangered)) continue;
      alarms[town.id] = game.state.time + QUIET_TIME;
    } else if (threats.length) {
      alarms[town.id] = game.state.time + QUIET_TIME;
      // New workers and newly available vacancies can join an existing alarm.
      // A renewed threat also stops a pending return through blocked exits.
      if (!town.bellRinging) game.townBell(town.id, 2, endangered);
      else game.recallVillagers(town.id, 2, endangered);
    } else if (game.state.time >= alarms[town.id]) {
      if (town.bellRinging) game.townBell(town.id, 2);
      if (!bookmarked(town.id)) delete alarms[town.id];
    }
  }
  if (Object.keys(alarms).length) game.state.ai.shelterUntil = alarms;
  else delete game.state.ai.shelterUntil;
}
