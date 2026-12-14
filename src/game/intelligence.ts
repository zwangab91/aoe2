import type { GameState, Owner, Point } from './types';

export const TREASON_GOLD = 400;
// Current DE help specifies only a temporary reveal. Duration and blink cadence
// are provisional browser policies, pending a native capture.
export const TREASON_SECONDS = 10;

export function spiesGold(state: GameState, owner: Owner): number {
  if (state.observedIntelligence) return owner === 1 ? state.observedIntelligence.spiesGold ?? 200 : 0;
  return 200 * state.units.filter(u => u.owner !== owner && u.kind === 'villager' && u.hp > 0).length;
}

export function treasonSignals(state: GameState, owner: Owner): Point[] {
  if (state.options.mode !== 'regicide' || (state.players[owner].treasonUntil ?? 0) <= state.time) return [];
  if (state.observedIntelligence) return owner === 1 ? state.observedIntelligence.kingSignals : [];
  return state.units.filter(u => u.kind === 'king' && u.owner !== owner && u.hp > 0).map(king => {
    let host = king.garrisonedIn, point: Point = king;
    const seen = new Set<number>();
    while (host !== null && !seen.has(host)) {
      seen.add(host);
      const carrier = [...state.units, ...state.buildings].find(e => e.id === host && e.hp > 0);
      if (!carrier) break;
      point = carrier; host = carrier.entity === 'unit' ? carrier.garrisonedIn : null;
    }
    return { x: point.x, y: point.y };
  });
}

/** Expose only a usable research quote and active King coordinates, never cargo. */
export function intelligenceView(state: GameState, owner: Owner) {
  const p = state.players[owner], available = state.options.mode !== 'regicide' && p.age === 4 && !p.techs.includes('spies') && state.buildings.some(b => b.owner === owner && b.kind === 'castle' && b.hp > 0 && b.progress === 1);
  return { spiesGold: available ? spiesGold(state, owner) : null, kingSignals: treasonSignals(state, owner) };
}
