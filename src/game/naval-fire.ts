import { UNITS } from './units';
import type { Player, UnitKind } from './types';

// Current research/tree records plus separately pinned DE 185872 effect notes.
// Evidence and unmeasured native behavior: de-fire-technology-reference.json.
export const SIPHON_BURST = {
  attacks: { 2: 0, 4: 2, 11: 1, 16: 0, 60: 1 },
  maximum: 1, rechargeTime: 25, speed: 3, arc: .45, blastRadius: .5,
};
export const SINKING_BLAST = { attacks: { 4: 10, 60: 5 }, radius: 3 };
export const isFireShip = (kind: UnitKind) => ['fireGalley', 'fireShip', 'fastFireShip'].includes(kind);
export const hasSinkingBlast = (kind: UnitKind, player: Player) => isFireShip(kind) && player.techs.includes('incendiaries');
export function unitCharge(kind: UnitKind, player: Player): { maximum: number; rechargeTime: number } | undefined {
  return UNITS[kind]?.charge ?? (isFireShip(kind) && player.techs.includes('siphons') ? SIPHON_BURST : undefined);
}
