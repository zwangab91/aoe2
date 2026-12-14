import { readFileSync, writeFileSync } from 'node:fs';
const ref = JSON.parse(readFileSync(new URL('../tests/fixtures/de-projectile-reference.json', import.meta.url), 'utf8'));
const profile = (kind, accuracy, delay) => {
  // Newer units absent from the 147949 extraction retain explicit assumptions.
  if (ref.provisionalWeapons?.[kind]) return { accuracy, delay, minRange: ref.rangedUnits[kind].MinRange, ...ref.provisionalWeapons[kind] };
  const launcher = ref.launchers[ref.provisionalFlight[kind] ?? kind];
  const id = launcher.ProjectileUnitID < 0 ? launcher.SecondaryProjectileUnit : launcher.ProjectileUnitID, p = ref.projectiles[id];
  const visual = /scorpion/i.test(kind) ? 'bolt' : /Axeman/.test(kind) ? 'axe' : kind === 'handCannoneer' || /[cC]onquistador/.test(kind) ? 'bullet'
    : kind === 'dromon' ? 'fire' : /[cC]annon|bombardTower/.test(kind) ? 'cannon' : /mangonel|[oO]nager|trebuchet/.test(kind) ? 'stone' : 'arrow';
  return { accuracy, delay, minRange: ref.rangedUnits[kind]?.MinRange ?? 0, speed: Number(p.Speed), dispersion: Number(launcher.AccuracyDispersion), radius: Number(p.CollisionSize.x),
    arc: Number(p.Projectile.ProjectileArc), ballistics: ref.ballistics.EffectCommands.some(c => c.A === id && c.C === 19 && c.Type === 0 && c.D === 1),
    piercing: Object.hasOwn(ref.piercingUnits, kind), blastScale: Number(ref.blastUnits[kind]?.BlastDamage ?? 1), visual };
};
const table = (name, type, entries) => `export const ${name}: ${type} = {\n${entries.map(([k, v]) => `  ${k}: ${JSON.stringify(v)},`).join('\n')}\n};\n`;
writeFileSync(new URL('../src/game/ranged-data.ts', import.meta.url), `// Generated offline by scripts/update-ranged-data.mjs.
// Accuracy/delay: DE 188329. Flight: DE 147949. Collision export: build unrecorded.
// Mounted crossbowmen provisionally reuse cavalry-archer flight parameters.
// Hulk/Catapult Galleon speeds are corroborated by an extraction of unrecorded build; flight geometry is provisional.
import type { BuildingKind, UnitKind } from './types';
export type ProjectileVisual = 'arrow' | 'bolt' | 'axe' | 'stone' | 'cannon' | 'bullet' | 'fire';
export interface RangedWeapon { accuracy: number; delay: number; minRange: number; speed: number; dispersion: number; radius: number; arc: number; ballistics: boolean; piercing: boolean; blastScale: number; visual: ProjectileVisual; }
${table('UNIT_WEAPONS', 'Partial<Record<UnitKind, RangedWeapon>>', Object.entries(ref.rangedUnits).map(([k, v]) => [k, profile(k, v.AccuracyPercent, v.AttackDelaySeconds)]))}
${table('BUILDING_WEAPONS', 'Partial<Record<BuildingKind, RangedWeapon>>', Object.entries(ref.buildingAccuracy).map(([k, accuracy]) => [k, profile(k, accuracy, 0)]))}
${table('UNIT_RADII', "Record<Exclude<UnitKind, 'horse' | 'king' | 'commander'>, number>", Object.entries(ref.unitRadii).map(([k, v]) => [k, v.radius]))}
// Dromon: DE 147949 count/spawn. Hulk: corroborated count, chosen spawn area. Native release geometry is unverified.
${table('UNIT_VOLLEYS', 'Partial<Record<UnitKind, { count: number; spawn: [number, number] }>>', [...Object.entries(ref.unitVolleys).map(([k, v]) => [k, { count: v.TotalProjectiles, spawn: v.ProjectileSpawningArea.slice(0, 2).map(Number) }]), ...Object.entries(ref.provisionalVolleys ?? {})])}`);
