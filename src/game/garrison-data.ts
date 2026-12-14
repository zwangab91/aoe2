// Generated offline by scripts/update-garrison-data.mjs.
// Reload/minimum range: DE 188329. Healing/spawning: DE 147949.
// Arrow defaults/caps and DPS formula: pre-DE mechanics notes; current-build comparison pending.
import type { BuildingKind } from './types';
export type GarrisonProfileKey = Extract<BuildingKind, 'townCenter' | 'tower' | 'castle' | 'bombardTower' | 'monastery'> | 'guardTower' | 'keep';
export interface GarrisonProfile { base: number; max: number; reload: number; minRange: number; heal: number; spawn: [number, number]; }
export const GARRISON_PROFILES: Record<GarrisonProfileKey, GarrisonProfile> = {
  townCenter: {"base":0,"max":10,"reload":2,"minRange":0,"heal":0.1,"spawn":[0.5,0.5]},
  tower: {"base":1,"max":5,"reload":2,"minRange":1,"heal":0.1,"spawn":[1,0.5]},
  guardTower: {"base":1,"max":5,"reload":2,"minRange":1,"heal":0.1,"spawn":[1,0.5]},
  keep: {"base":1,"max":5,"reload":2,"minRange":1,"heal":0.1,"spawn":[1,0.5]},
  castle: {"base":5,"max":20,"reload":2,"minRange":1,"heal":0.2,"spawn":[0.5,0.5]},
  bombardTower: {"base":1,"max":4,"reload":6,"minRange":1,"heal":0.1,"spawn":[0,0]},
  monastery: {"base":0,"max":0,"reload":0,"minRange":0,"heal":1.5,"spawn":[0,0]},
};
export const VILLAGER_GARRISON_DPS = 2.5;
export const HERBAL_MEDICINE_MULTIPLIER = 6;
