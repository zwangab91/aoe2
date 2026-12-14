import type { BuildingKind } from './types';

// HP / melee armor / pierce armor in Dark, Feudal, Castle and Imperial Age.
// Age variants and automatic effects: DE 147949, HSZemi/aoe2dat c0cec9b.
// Newer base data stays in BUILDINGS; see de-building-reference.json for scope.
type Stats = [hp: number, armor: number, pierceArmor: number];
const camp: [Stats, Stats, Stats, Stats] = [[600, 0, 7], [800, 1, 8], [1000, 2, 9], [1000, 3, 10]];
const military: [Stats, Stats, Stats, Stats] = [[1500, 1, 8], [1500, 1, 8], [1800, 2, 9], [2100, 3, 10]];
export const BUILDING_AGES: Partial<Record<BuildingKind, [Stats, Stats, Stats, Stats]>> = {
  townCenter: [[2400, 3, 5], [2400, 4, 6], [2400, 5, 7], [2400, 6, 8]],
  house: [[550, -2, 7], [750, -1, 8], [900, 1, 9], [900, 3, 10]],
  barracks: [[1200, 0, 7], [1500, 1, 8], [1800, 2, 9], [2100, 3, 10]],
  archery: military, stable: military,
  mill: camp, lumberCamp: camp, miningCamp: camp,
  dock: [[1800, 0, 7], [1800, 1, 8], [1800, 2, 9], [1800, 3, 10]],
  blacksmith: [[1800, 0, 7], [1800, 1, 8], [2100, 2, 9], [2100, 3, 10]],
  market: [[1800, 1, 8], [1800, 1, 8], [2100, 2, 9], [2100, 3, 10]],
  monastery: [[2100, 0, 7], [2100, 1, 8], [2100, 2, 9], [2100, 3, 10]],
  // Automatic technology 712 selects unit 150 (1800 HP) instead of raw unit 49.
  siegeWorkshop: [[1800, 2, 9], [1800, 2, 9], [1800, 2, 9], [2100, 3, 10]],
  university: [[2100, 2, 9], [2100, 2, 9], [2100, 2, 9], [2100, 3, 10]],
  tower: [[850, 1, 7], [850, 1, 7], [1020, 1, 7], [1020, 1, 7]],
  palisade: [[150, 2, 5], [250, 2, 5], [250, 2, 5], [250, 2, 5]],
  wall: [[1080, 8, 10], [1080, 8, 10], [1800, 8, 10], [1800, 8, 10]],
  palisadeGate: [[240, 0, 0], [400, 0, 0], [400, 0, 0], [400, 0, 0]],
  gate: [[1650, 0, 0], [1650, 0, 0], [2750, 0, 0], [2750, 0, 0]],
};
