import { UNITS } from './data';
import type { Building, GameState, Unit } from './types';

/**
 * Partial conversion model. Current tech-tree data supplies eligibility/prices;
 * DE 147949 supplies additive minimum/maximum resistance operators. The
 * existing deterministic game-second window is retained: native intervals,
 * attempt probabilities and ConversionChanceMod still need validation.
 */
export function conversionTime(caster: Unit, target: Unit | Building, state: GameState): number {
  const attacker = state.players[caster.owner], defender = state.players[target.owner];
  const building = target.entity === 'building';
  const resistant = !building && ['scout', 'eagleScout'].includes(UNITS[target.kind].base ?? target.kind);
  const resistance = Number(defender.techs.includes('devotion')) + 4 * Number(defender.techs.includes('faith'));
  const inquisition = attacker.techs.includes('inquisition') ? building ? 5 : 1 : 0;
  const teuton = !building && defender.civilization === 'teutons';
  const minimum = Math.max(1, (building ? 8 : 4) + resistance + (resistant ? 3 : 0) + (teuton ? 3 : 0) - inquisition);
  const maximum = Math.max(minimum, (building ? 20 : 10) + resistance + (resistant ? 1 : 0) + (teuton ? 1 : 0) - inquisition);
  const fraction = ((caster.id * 13 + target.id * 7 + state.seed) >>> 0) % 61 / 60;
  return minimum + (maximum - minimum) * fraction;
}
