import { UNITS } from './data';
import { isShip, resolvedUnit, unitRequirement, unitStats } from './rules';
import type { Game } from './engine';
import type { BuildingKind, Tech, Unit, UnitKind } from './types';

/** Deliberate AI policies, not a recreation of the native DE AI script. */
const BASE_RADIUS = 20, DEFENDER_RADIUS = 24, COUNTER_LIMIT = 16;
const family = (kind: UnitKind) => UNITS[kind].base ?? kind;
const combatant = (u: Unit) => !u.garrisonedIn && !isShip(u.kind) && UNITS[u.kind].attack > 0 && !['villager', 'king', 'animal', 'trade'].includes(UNITS[u.kind].class);

export function visibleMilitary(game: Game): Unit[] {
  // No enemy resources, research, orders or remembered moving-unit positions.
  return game.units(1).filter(u => combatant(u) && game.isVisible(u, 2));
}

export function baseThreats(game: Game, seen: Unit[]): Unit[] {
  const bases = game.buildings(2).filter(b => b.progress === 1 && ['townCenter', 'mill', 'lumberCamp', 'miningCamp', 'market'].includes(b.kind));
  return seen.filter(u => bases.some(b => Math.hypot(u.x - b.x, u.y - b.y) <= BASE_RADIUS));
}

/** Include paid queues so several producers cannot buy the same missing slot. */
function ownedLine(game: Game, kind: UnitKind): number {
  return game.units(2).filter(u => family(u.kind) === kind).length + game.buildings(2).reduce((n, b) => n + b.queue.filter(q => q.type === 'unit' && family(q.kind as UnitKind) === kind).length, 0);
}

function counterLine(building: BuildingKind, seen: Unit[]): { kind: UnitKind; wanted: number; techs: Tech[] } | null {
  const cavalry = seen.filter(u => ['cavalry', 'camel'].includes(UNITS[u.kind].class)).length;
  const archers = seen.filter(u => ['archer', 'cavalryArcher'].includes(UNITS[u.kind].class)).length;
  if (building === 'barracks' && cavalry) return { kind: 'spearman', wanted: Math.min(COUNTER_LIMIT, Math.ceil(cavalry * 1.5)), techs: ['pikeman', 'halberdier'] };
  if (building === 'stable' && cavalry) return { kind: 'camel', wanted: Math.min(COUNTER_LIMIT, Math.ceil(cavalry * .75)), techs: ['heavyCamel'] };
  if (building === 'archery' && archers) return { kind: 'skirmisher', wanted: Math.min(COUNTER_LIMIT, Math.ceil(archers * 1.25)), techs: ['eliteSkirmisher'] };
  return null;
}

export function counterUnit(game: Game, building: BuildingKind, seen: Unit[]): UnitKind | null {
  const plan = counterLine(building, seen), p = game.state.players[2];
  if (!plan || ownedLine(game, plan.kind) >= plan.wanted) return null;
  const kind = resolvedUnit(plan.kind, p);
  return unitRequirement(kind, p, building) ? null : kind;
}

export function counterResearch(game: Game, building: BuildingKind, seen: Unit[]): Tech[] {
  const plan = counterLine(building, seen);
  return plan && ownedLine(game, plan.kind) > 0 ? plan.techs : [];
}

/** Rally idle local soldiers without stealing workers, scouts, cargo or active orders. */
export function defendBase(game: Game, threats: Unit[]): Set<number> {
  const reserved = new Set<number>();
  if (!threats.length) return reserved;
  for (const u of game.units(2)) {
    if (!combatant(u) || u.id === game.state.ai.scout || u.orders.length || u.order.type === 'board' || u.cargo.length) continue;
    const nearby = threats.filter(t => Math.hypot(t.x - u.x, t.y - u.y) <= DEFENDER_RADIUS).sort((a, b) => Math.hypot(a.x - u.x, a.y - u.y) - Math.hypot(b.x - u.x, b.y - u.y) || a.id - b.id);
    if (!nearby.length) continue;
    reserved.add(u.id);
    if (u.order.type !== 'idle' || u.autoCombat) continue;
    const target = nearby.find(t => game.canReach(u, t, unitStats(u.kind, game.state.players[2]).range));
    if (target) game.setOrder(u, { type: 'attackMove', x: target.x, y: target.y });
  }
  return reserved;
}
