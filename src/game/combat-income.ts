import { UNITS } from './data';
import type { Building, Unit } from './types';

// Supplementary DE 185872 task 151 × resource 297. Applying this per
// combat second is provisional: native animation/tick timing is not captured.
// Keep the rate separate from damage, kills and Logistica collateral hits.
export const VARANGIAN_COMBAT_GOLD_RATE = .015908999368548393 * 50;
export function combatGoldRate(attacker: Unit, target: Unit | Building): number {
  return (UNITS[attacker.kind].base ?? attacker.kind) === 'varangianGuard'
    && target.entity === 'unit' && target.hp > 0 && target.owner !== attacker.owner
    ? VARANGIAN_COMBAT_GOLD_RATE : 0;
}
