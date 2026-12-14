import { readFileSync, writeFileSync } from 'node:fs';
const ref = JSON.parse(readFileSync(new URL('../tests/fixtures/de-garrison-reference.json', import.meta.url), 'utf8'));
const records = Object.entries(ref.buildings).map(([kind, r]) => [kind, {
  base: ref.counts[kind][0], max: ref.counts[kind][1], reload: r.ReloadTime, minRange: r.MinRange,
  heal: Number(r.GarrisonHealRate), spawn: r.ProjectileSpawningArea.slice(0, 2).map(Number),
}]);
writeFileSync(new URL('../src/game/garrison-data.ts', import.meta.url), `// Generated offline by scripts/update-garrison-data.mjs.
// Reload/minimum range: DE 188329. Healing/spawning: DE 147949.
// Arrow defaults/caps and DPS formula: pre-DE mechanics notes; current-build comparison pending.
import type { BuildingKind } from './types';
export type GarrisonProfileKey = Extract<BuildingKind, 'townCenter' | 'tower' | 'castle' | 'bombardTower' | 'monastery'> | 'guardTower' | 'keep';
export interface GarrisonProfile { base: number; max: number; reload: number; minRange: number; heal: number; spawn: [number, number]; }
export const GARRISON_PROFILES: Record<GarrisonProfileKey, GarrisonProfile> = {
${records.map(([k, v]) => `  ${k}: ${JSON.stringify(v)},`).join('\n')}
};
export const VILLAGER_GARRISON_DPS = ${ref.villagerDps};
export const HERBAL_MEDICINE_MULTIPLIER = ${ref.herbalMedicineMultiplier};
`);
